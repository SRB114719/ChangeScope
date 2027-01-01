from dataclasses import asdict
from typing import Literal

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field

from app.analysis.git_analyzer import (
    GitAnalysisError,
    InvalidGitReferenceError,
    NotAGitRepositoryError,
)
from app.analysis.scanner import (
    InvalidRepositoryPathError,
    RepositoryAccessError,
    RepositoryNotFoundError,
    ScanConfig,
)
from app.analysis.test_recommender import analyze_test_impact
from app.api.impact import GitMetadataResponse

router = APIRouter(prefix="/repositories", tags=["repositories"])


class TestImpactRequest(BaseModel):
    """Input payload for running M6 test impact intelligence."""

    path: str = Field(..., description="Absolute or local filesystem path to the Git repository.")
    base_ref: str | None = Field(
        default=None,
        description="Optional baseline Git commit or reference (blank = uncommitted vs HEAD).",
    )
    target_ref: str | None = Field(
        default=None,
        description="Optional target Git commit or reference when comparing two references.",
    )
    extra_excluded_dirs: list[str] = Field(
        default_factory=list,
        description="Optional additional directory names to exclude during scanning.",
    )


class DiscoveredTestFileResponse(BaseModel):
    relative_path: str
    module_name: str
    test_count: int = Field(..., ge=0)
    test_classes: list[str] = Field(default_factory=list)
    test_functions: list[str] = Field(default_factory=list)
    parse_error: str | None = None


class DiscoveredTestResponse(BaseModel):
    test_id: str
    name: str
    qualified_name: str
    test_type: Literal["function", "method"]
    framework: Literal["pytest", "unittest"]
    class_name: str | None = None
    module_name: str
    relative_path: str
    line_number: int


class TestCodeMappingResponse(BaseModel):
    test_id: str
    test_qualified_name: str
    test_relative_path: str
    test_line_number: int
    component_node_id: str
    component_type: Literal["Module", "Class", "Function", "Method"]
    component_qualified_name: str
    component_relative_path: str
    evidence_type: Literal["symbol_reference", "module_import", "naming_heuristic"]
    evidence_strength: Literal["direct", "module", "heuristic"]
    evidence: str


class RecommendedTestResponse(BaseModel):
    test_id: str
    name: str
    qualified_name: str
    test_type: Literal["function", "method"]
    framework: Literal["pytest", "unittest"]
    relative_path: str
    line_number: int
    category: Literal["Directly relevant", "Related", "Potentially relevant"]
    reasons: list[str] = Field(default_factory=list)
    associated_changed_components: list[str] = Field(default_factory=list)
    associated_affected_components: list[str] = Field(default_factory=list)
    associated_node_ids: list[str] = Field(default_factory=list)


class UnmappedComponentResponse(BaseModel):
    node_id: str
    node_type: Literal["Module", "Class", "Function", "Method"]
    qualified_name: str
    relative_path: str
    line_number: int | None = None
    impact_level: Literal["Changed", "Direct", "Indirect"]
    reason: str


class TestImpactSummaryResponse(BaseModel):
    repository_path: str
    repository_name: str
    total_test_files: int = Field(..., ge=0)
    total_tests: int = Field(..., ge=0)
    total_test_classes: int = Field(..., ge=0)
    total_test_functions: int = Field(..., ge=0)
    total_mappings: int = Field(..., ge=0)
    recommended_test_count: int = Field(..., ge=0)
    directly_relevant_count: int = Field(..., ge=0)
    related_count: int = Field(..., ge=0)
    potentially_relevant_count: int = Field(..., ge=0)
    unmapped_component_count: int = Field(..., ge=0)


class TestImpactResponse(BaseModel):
    """Structured M6 test impact intelligence report."""

    git_info: GitMetadataResponse
    summary: TestImpactSummaryResponse
    test_files: list[DiscoveredTestFileResponse]
    tests: list[DiscoveredTestResponse]
    mappings: list[TestCodeMappingResponse]
    recommended_tests: list[RecommendedTestResponse]
    unmapped_components: list[UnmappedComponentResponse]
    limitations: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


@router.post(
    "/test-impact",
    response_model=TestImpactResponse,
    summary="Recommend regression tests and identify testing gaps for Git changes",
    description=(
        "Discovers pytest/unittest tests, maps them statically to production components, "
        "and combines those mappings with M5 Git change impact analysis to recommend "
        "targeted regression tests and highlight unmapped components."
    ),
)
def analyze_test_impact_endpoint(payload: TestImpactRequest) -> TestImpactResponse:
    """Run M6 test impact intelligence for a local Git repository."""
    config = ScanConfig().with_extra_excluded_dirs(payload.extra_excluded_dirs)

    try:
        result = analyze_test_impact(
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

    return TestImpactResponse(
        git_info=GitMetadataResponse(**asdict(result.git_info)),
        summary=TestImpactSummaryResponse(**asdict(result.summary)),
        test_files=[DiscoveredTestFileResponse(**asdict(tf)) for tf in result.test_files],
        tests=[
            DiscoveredTestResponse(
                test_id=t.test_id,
                name=t.name,
                qualified_name=t.qualified_name,
                test_type=t.test_type,
                framework=t.framework,
                class_name=t.class_name,
                module_name=t.module_name,
                relative_path=t.relative_path,
                line_number=t.line_number,
            )
            for t in result.tests
        ],
        mappings=[TestCodeMappingResponse(**asdict(m)) for m in result.mappings],
        recommended_tests=[
            RecommendedTestResponse(**asdict(r)) for r in result.recommended_tests
        ],
        unmapped_components=[
            UnmappedComponentResponse(**asdict(u)) for u in result.unmapped_components
        ],
        limitations=result.limitations,
        warnings=result.warnings,
    )
