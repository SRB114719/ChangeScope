from dataclasses import asdict
from typing import Literal

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field

from app.analysis.graph_builder import build_dependency_graph
from app.analysis.scanner import (
    InvalidRepositoryPathError,
    RepositoryAccessError,
    RepositoryNotFoundError,
    ScanConfig,
)

router = APIRouter(prefix="/repositories", tags=["repositories"])


class DependencyGraphRequest(BaseModel):
    """Input payload for generating a repository dependency graph."""

    path: str = Field(..., description="Absolute or local filesystem path to the repository root.")
    extra_excluded_dirs: list[str] = Field(
        default_factory=list,
        description="Optional additional directory names to exclude during scanning.",
    )


class GraphNodeResponse(BaseModel):
    """Typed node in the dependency graph."""

    id: str
    type: Literal["Module", "Class", "Function", "Method"]
    name: str
    qualified_name: str
    module: str
    relative_path: str
    line_number: int | None = None
    package: str | None = None


class GraphEdgeResponse(BaseModel):
    """Typed directed relationship between two graph nodes."""

    id: str
    source: str
    target: str
    relationship: Literal["IMPORTS", "DEFINES", "CONTAINS"]
    line_number: int | None = None
    line_numbers: list[int] = Field(default_factory=list)
    imported_names: list[str] = Field(default_factory=list)


class ExternalImportResponse(BaseModel):
    """Detected import targeting Python stdlib or a third-party package."""

    source_module: str
    relative_path: str
    target: str
    category: Literal["stdlib", "third_party"]
    line_number: int
    raw_statement: str


class UnresolvedImportResponse(BaseModel):
    """Import that could not be statically resolved within the repository."""

    source_module: str
    relative_path: str
    target: str
    reason: str
    line_number: int
    raw_statement: str


class GraphSummaryResponse(BaseModel):
    """Aggregate summary statistics for the generated dependency graph."""

    repository_path: str
    repository_name: str
    total_nodes: int = Field(..., ge=0)
    total_edges: int = Field(..., ge=0)
    module_count: int = Field(..., ge=0)
    class_count: int = Field(..., ge=0)
    function_count: int = Field(..., ge=0)
    method_count: int = Field(..., ge=0)
    imports_edge_count: int = Field(..., ge=0)
    defines_edge_count: int = Field(..., ge=0)
    contains_edge_count: int = Field(..., ge=0)
    external_import_count: int = Field(..., ge=0)
    unresolved_import_count: int = Field(..., ge=0)
    warnings: list[str] = Field(default_factory=list)


class DependencyGraphResponse(BaseModel):
    """Structured dependency graph response for a scanned Python repository."""

    summary: GraphSummaryResponse
    nodes: list[GraphNodeResponse]
    edges: list[GraphEdgeResponse]
    external_imports: list[ExternalImportResponse]
    unresolved_imports: list[UnresolvedImportResponse]


@router.post(
    "/graph",
    response_model=DependencyGraphResponse,
    summary="Generate a Python dependency graph",
    description=(
        "Scans a local Python repository, parses modules with Python's AST, resolves "
        "internal imports, and returns a directed dependency graph with summary statistics."
    ),
)
def generate_dependency_graph_endpoint(
    payload: DependencyGraphRequest,
) -> DependencyGraphResponse:
    """Scan a repository and return its static dependency graph."""
    config = ScanConfig().with_extra_excluded_dirs(payload.extra_excluded_dirs)

    try:
        result = build_dependency_graph(payload.path, config=config)
    except RepositoryNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except InvalidRepositoryPathError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except RepositoryAccessError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc

    return DependencyGraphResponse(
        summary=GraphSummaryResponse(**asdict(result.summary)),
        nodes=[GraphNodeResponse(**asdict(node)) for node in result.nodes],
        edges=[GraphEdgeResponse(**asdict(edge)) for edge in result.edges],
        external_imports=[
            ExternalImportResponse(**asdict(item)) for item in result.external_imports
        ],
        unresolved_imports=[
            UnresolvedImportResponse(**asdict(item)) for item in result.unresolved_imports
        ],
    )
