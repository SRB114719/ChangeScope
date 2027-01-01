from dataclasses import asdict

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field

from app.analysis.scanner import (
    InvalidRepositoryPathError,
    RepositoryAccessError,
    RepositoryNotFoundError,
    ScanConfig,
    scan_repository,
)

router = APIRouter(prefix="/repositories", tags=["repositories"])


class RepositoryScanRequest(BaseModel):
    """Input payload for scanning a local Python repository."""

    path: str = Field(..., description="Absolute or local filesystem path to the repository root.")
    extra_excluded_dirs: list[str] = Field(
        default_factory=list,
        description="Optional additional directory names to exclude during scanning.",
    )


class PythonFileResponse(BaseModel):
    """Metadata describing a single discovered Python source file."""

    relative_path: str = Field(..., description="POSIX-style path relative to the repository root.")
    module_name: str = Field(..., description="Derived Python dotted module name.")
    package: str | None = Field(
        default=None,
        description="Dotted Python package name if the file belongs to a package, else null.",
    )
    is_package_init: bool = Field(..., description="True when the file is a package __init__.py.")
    size_bytes: int = Field(..., ge=0, description="File size in bytes.")
    line_count: int = Field(..., ge=0, description="Total number of lines in the file.")


class RepositorySummaryResponse(BaseModel):
    """Aggregate summary of discovered Python files and packages."""

    repository_path: str = Field(..., description="Resolved absolute path of the scanned root.")
    repository_name: str = Field(..., description="Name of the repository root directory.")
    total_files: int = Field(..., ge=0, description="Total number of discovered Python files.")
    total_packages: int = Field(..., ge=0, description="Total number of discovered Python packages.")
    total_lines: int = Field(..., ge=0, description="Sum of lines across all discovered files.")
    total_size_bytes: int = Field(..., ge=0, description="Sum of file sizes in bytes.")
    packages: list[str] = Field(default_factory=list, description="Sorted list of package names.")
    warnings: list[str] = Field(
        default_factory=list,
        description="Non-fatal warnings encountered during traversal (e.g. skipped paths).",
    )


class RepositoryScanResponse(BaseModel):
    """Structured response returned by the repository scanner endpoint."""

    summary: RepositorySummaryResponse
    files: list[PythonFileResponse]


@router.post(
    "/scan",
    response_model=RepositoryScanResponse,
    summary="Scan a local Python repository",
    description="Recursively discovers Python packages and modules in a local repository root.",
)
def scan_repository_endpoint(payload: RepositoryScanRequest) -> RepositoryScanResponse:
    """Scan a local directory and return discovered Python package and module metadata."""
    config = ScanConfig().with_extra_excluded_dirs(payload.extra_excluded_dirs)

    try:
        result = scan_repository(payload.path, config=config)
    except RepositoryNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except InvalidRepositoryPathError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except RepositoryAccessError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc

    return RepositoryScanResponse(
        summary=RepositorySummaryResponse(**asdict(result.summary)),
        files=[PythonFileResponse(**asdict(file_meta)) for file_meta in result.files],
    )
