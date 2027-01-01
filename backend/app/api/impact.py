from dataclasses import asdict
from typing import Literal

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field

from app.analysis.git_analyzer import (
    GitAnalysisError,
    InvalidGitReferenceError,
    NotAGitRepositoryError,
)
from app.analysis.impact_analyzer import analyze_repository_impact
from app.analysis.scanner import (
    InvalidRepositoryPathError,
    RepositoryAccessError,
    RepositoryNotFoundError,
    ScanConfig,
)

router = APIRouter(prefix="/repositories", tags=["repositories"])


class ImpactAnalysisRequest(BaseModel):
    """Input payload for running Git change impact analysis."""

    path: str = Field(..., description="Absolute or local filesystem path to the Git repository.")
    base_ref: str | None = Field(
        default=None,
        description=(
            "Optional baseline Git commit or reference. Leave unset to analyse uncommitted "
            "working-tree changes against HEAD."
        ),
    )
    target_ref: str | None = Field(
        default=None,
        description=(
            "Optional target Git commit or reference when comparing two references "
            "(defaults to HEAD if base_ref is provided)."
        ),
    )
    extra_excluded_dirs: list[str] = Field(
        default_factory=list,
        description="Optional additional directory names to exclude during scanning.",
    )


class GitMetadataResponse(BaseModel):
    is_git_repository: bool
    current_branch: str | None = None
    head_commit: str | None = None
    has_commits: bool
    mode: Literal["working_tree", "ref_range"]
    baseline_ref: str | None = None
    target_ref: str | None = None


class ChangedLineRangeResponse(BaseModel):
    old_start: int
    old_count: int
    new_start: int
    new_count: int


class ChangedSymbolResponse(BaseModel):
    relative_path: str
    module_name: str | None = None
    symbol_type: Literal["Class", "Function", "Method"]
    name: str
    qualified_name: str
    previous_qualified_name: str | None = None
    change_type: Literal["added", "modified", "deleted", "renamed"]
    matching_certainty: Literal["certain", "uncertain"]
    old_line_start: int | None = None
    old_line_end: int | None = None
    new_line_start: int | None = None
    new_line_end: int | None = None
    evidence: str


class UncertainAnalysisCaseResponse(BaseModel):
    relative_path: str
    symbol_name: str | None = None
    category: str
    message: str


class ChangedFileResponse(BaseModel):
    relative_path: str
    previous_path: str | None = None
    module_name: str | None = None
    change_type: Literal["added", "modified", "deleted", "renamed"]
    is_python: bool
    changed_line_ranges: list[ChangedLineRangeResponse] = Field(default_factory=list)
    changed_symbols: list[ChangedSymbolResponse] = Field(default_factory=list)
    has_module_level_changes: bool = False
    uncertain_cases: list[UncertainAnalysisCaseResponse] = Field(default_factory=list)


class DependencyPathStepResponse(BaseModel):
    node_id: str
    qualified_name: str
    node_type: Literal["Module", "Class", "Function", "Method"]
    relationship_from_previous: str | None = None
    line_numbers: list[int] = Field(default_factory=list)


class AffectedComponentResponse(BaseModel):
    node_id: str
    node_type: Literal["Module", "Class", "Function", "Method"]
    name: str
    qualified_name: str
    module: str
    relative_path: str
    line_number: int | None = None
    impact_level: Literal["Changed", "Direct", "Indirect"]
    min_depth: int = Field(..., ge=0)
    reason: str
    dependency_paths: list[list[DependencyPathStepResponse]] = Field(default_factory=list)


class ImpactSummaryResponse(BaseModel):
    repository_path: str
    repository_name: str
    total_changed_files: int = Field(..., ge=0)
    changed_python_files: int = Field(..., ge=0)
    added_files: int = Field(..., ge=0)
    modified_files: int = Field(..., ge=0)
    deleted_files: int = Field(..., ge=0)
    renamed_files: int = Field(..., ge=0)
    changed_symbols: int = Field(..., ge=0)
    added_definitions: int = Field(..., ge=0)
    modified_definitions: int = Field(..., ge=0)
    deleted_definitions: int = Field(..., ge=0)
    renamed_definitions: int = Field(..., ge=0)
    total_affected_components: int = Field(..., ge=0)
    changed_component_count: int = Field(..., ge=0)
    direct_affected_count: int = Field(..., ge=0)
    indirect_affected_count: int = Field(..., ge=0)
    uncertain_case_count: int = Field(..., ge=0)


class ImpactAnalysisResponse(BaseModel):
    """Structured evidence-backed Git change impact analysis report."""

    git_info: GitMetadataResponse
    summary: ImpactSummaryResponse
    changed_files: list[ChangedFileResponse]
    changed_symbols: list[ChangedSymbolResponse]
    affected_components: list[AffectedComponentResponse]
    uncertain_cases: list[UncertainAnalysisCaseResponse]
    warnings: list[str] = Field(default_factory=list)


@router.post(
    "/impact",
    response_model=ImpactAnalysisResponse,
    summary="Analyse Git change impact on a Python repository",
    description=(
        "Detects uncommitted changes against HEAD or diffs two Git references, extracts "
        "AST-level definition changes, and traces direct and transitive dependants through "
        "the M3 dependency graph."
    ),
)
def analyze_impact_endpoint(payload: ImpactAnalysisRequest) -> ImpactAnalysisResponse:
    """Run Git change impact analysis for a local repository."""
    config = ScanConfig().with_extra_excluded_dirs(payload.extra_excluded_dirs)

    try:
        result = analyze_repository_impact(
            payload.path,
            base_ref=payload.base_ref,
            target_ref=payload.target_ref,
            config=config,
        )
    except RepositoryNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except (
        InvalidRepositoryPathError,
        NotAGitRepositoryError,
        InvalidGitReferenceError,
    ) as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except RepositoryAccessError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except GitAnalysisError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(exc)
        ) from exc

    return ImpactAnalysisResponse(
        git_info=GitMetadataResponse(**asdict(result.git_info)),
        summary=ImpactSummaryResponse(**asdict(result.summary)),
        changed_files=[ChangedFileResponse(**asdict(item)) for item in result.changed_files],
        changed_symbols=[ChangedSymbolResponse(**asdict(item)) for item in result.changed_symbols],
        affected_components=[
            AffectedComponentResponse(**asdict(item)) for item in result.affected_components
        ],
        uncertain_cases=[
            UncertainAnalysisCaseResponse(**asdict(item)) for item in result.uncertain_cases
        ],
        warnings=result.warnings,
    )
