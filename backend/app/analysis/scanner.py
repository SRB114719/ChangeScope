from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path


DEFAULT_EXCLUDED_DIRS: frozenset[str] = frozenset(
    {
        ".git",
        ".hg",
        ".svn",
        ".venv",
        "venv",
        "env",
        "node_modules",
        "__pycache__",
        ".pytest_cache",
        ".mypy_cache",
        ".ruff_cache",
        ".tox",
        ".eggs",
        "dist",
        "build",
    }
)

DEFAULT_EXCLUDED_DIR_SUFFIXES: tuple[str, ...] = (".egg-info",)

DEFAULT_EXCLUDED_FILE_SUFFIXES: tuple[str, ...] = (
    ".pyc",
    ".pyo",
    ".pyd",
    ".so",
    ".dll",
)

DEFAULT_INCLUDED_EXTENSIONS: frozenset[str] = frozenset({".py"})
DEFAULT_MAX_FILE_SIZE_BYTES: int = 2 * 1024 * 1024  # 2 MiB guard against oversized generated files


class RepositoryScanError(Exception):
    """Base exception for repository scanning failures."""


class InvalidRepositoryPathError(RepositoryScanError):
    """Raised when the provided repository path is malformed or not a directory."""


class RepositoryNotFoundError(RepositoryScanError):
    """Raised when the provided repository path does not exist."""


class RepositoryAccessError(RepositoryScanError):
    """Raised when the repository root cannot be accessed."""


@dataclass(frozen=True)
class ScanConfig:
    """Centralised configuration controlling repository file discovery and exclusions."""

    excluded_dirs: frozenset[str] = DEFAULT_EXCLUDED_DIRS
    excluded_dir_suffixes: tuple[str, ...] = DEFAULT_EXCLUDED_DIR_SUFFIXES
    excluded_file_suffixes: tuple[str, ...] = DEFAULT_EXCLUDED_FILE_SUFFIXES
    included_extensions: frozenset[str] = DEFAULT_INCLUDED_EXTENSIONS
    max_file_size_bytes: int = DEFAULT_MAX_FILE_SIZE_BYTES

    def with_extra_excluded_dirs(self, extra_dirs: list[str] | tuple[str, ...]) -> ScanConfig:
        cleaned = {entry.strip() for entry in extra_dirs if entry and entry.strip()}
        if not cleaned:
            return self
        return ScanConfig(
            excluded_dirs=self.excluded_dirs | cleaned,
            excluded_dir_suffixes=self.excluded_dir_suffixes,
            excluded_file_suffixes=self.excluded_file_suffixes,
            included_extensions=self.included_extensions,
            max_file_size_bytes=self.max_file_size_bytes,
        )

    def is_dir_excluded(self, dir_name: str) -> bool:
        if dir_name in self.excluded_dirs:
            return True
        return dir_name.endswith(self.excluded_dir_suffixes)

    def is_python_file(self, file_name: str) -> bool:
        lower_name = file_name.lower()
        if lower_name.endswith(self.excluded_file_suffixes):
            return False
        _, ext = os.path.splitext(lower_name)
        return ext in self.included_extensions


@dataclass(frozen=True)
class PythonFileMetadata:
    """Metadata extracted for a discovered Python source file."""

    relative_path: str
    module_name: str
    package: str | None
    is_package_init: bool
    size_bytes: int
    line_count: int


@dataclass(frozen=True)
class RepositorySummary:
    """Aggregate summary of a scanned repository."""

    repository_path: str
    repository_name: str
    total_files: int
    total_packages: int
    total_lines: int
    total_size_bytes: int
    packages: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class RepositoryScanResult:
    """Complete result of scanning a local Python repository."""

    summary: RepositorySummary
    files: list[PythonFileMetadata]


def validate_repository_root(raw_path: str) -> Path:
    """Validate and resolve the supplied repository root path safely."""
    if not raw_path or not raw_path.strip():
        raise InvalidRepositoryPathError("Repository path must not be empty.")

    if "\x00" in raw_path:
        raise InvalidRepositoryPathError("Repository path contains invalid null characters.")

    candidate = Path(raw_path.strip()).expanduser()

    try:
        resolved = candidate.resolve(strict=False)
    except OSError as exc:
        raise InvalidRepositoryPathError(f"Invalid repository path: {exc}") from exc

    try:
        exists = resolved.exists()
    except PermissionError as exc:
        raise RepositoryAccessError(f"Permission denied accessing path: {resolved}") from exc
    except OSError as exc:
        raise InvalidRepositoryPathError(f"Unable to inspect path: {exc}") from exc

    if not exists:
        raise RepositoryNotFoundError(f"Repository path does not exist: {resolved}")

    if not resolved.is_dir():
        raise InvalidRepositoryPathError(f"Repository path is not a directory: {resolved}")

    try:
        with os.scandir(resolved) as entries:
            next(entries, None)
    except PermissionError as exc:
        raise RepositoryAccessError(f"Permission denied reading directory: {resolved}") from exc
    except OSError as exc:
        raise RepositoryAccessError(f"Unable to read directory: {exc}") from exc

    return resolved


def _is_within_root(target: Path, root: Path) -> bool:
    """Return True if target resolves inside root (preventing traversal escapes)."""
    try:
        resolved_target = target.resolve(strict=True)
    except OSError:
        return False
    return resolved_target.is_relative_to(root)


def _count_lines(file_path: Path) -> int:
    """Count lines in a text file safely using UTF-8 with replacement fallback."""
    with file_path.open("r", encoding="utf-8", errors="replace") as handle:
        content = handle.read()
    if not content:
        return 0
    return len(content.splitlines())


def _resolve_package_and_module(
    relative_path: Path, package_dirs: set[Path]
) -> tuple[str | None, str, bool]:
    """Derive Python package and dotted module name from directory structure."""
    is_package_init = relative_path.name == "__init__.py"
    parent_rel = relative_path.parent

    # Walk upward from the file's parent directory while each directory is a Python package.
    package_parts: list[str] = []
    current = parent_rel
    while current != Path(".") and current in package_dirs:
        package_parts.append(current.name)
        current = current.parent
    package_parts.reverse()

    if package_parts:
        package_name = ".".join(package_parts)
        if is_package_init:
            module_name = package_name
        else:
            module_name = f"{package_name}.{relative_path.stem}"
        return package_name, module_name, is_package_init

    # Standalone module outside any Python package directory.
    if is_package_init:
        return None, "__init__", True

    rel_parts = list(relative_path.with_suffix("").parts)
    return None, ".".join(rel_parts), False


def scan_repository(
    raw_path: str, config: ScanConfig | None = None
) -> RepositoryScanResult:
    """Recursively scan a local repository for Python packages and modules."""
    active_config = config or ScanConfig()
    root = validate_repository_root(raw_path)

    warnings: list[str] = []
    discovered_paths: list[tuple[Path, Path]] = []
    package_dirs: set[Path] = set()

    def handle_walk_error(err: OSError) -> None:
        location = getattr(err, "filename", None) or str(root)
        warnings.append(f"Skipped inaccessible path: {location}")

    for current_root, dir_names, file_names in os.walk(
        root, topdown=True, followlinks=False, onerror=handle_walk_error
    ):
        current_path = Path(current_root)

        # Prune excluded directories and symlinks in-place before descending.
        kept_dirs: list[str] = []
        for dir_name in sorted(dir_names):
            if active_config.is_dir_excluded(dir_name):
                continue
            subdir_path = current_path / dir_name
            if subdir_path.is_symlink():
                if not _is_within_root(subdir_path, root):
                    warnings.append(
                        f"Skipped symlink outside repository root: {subdir_path.relative_to(root).as_posix()}"
                    )
                continue
            kept_dirs.append(dir_name)
        dir_names[:] = kept_dirs

        rel_dir = current_path.relative_to(root)
        if "__init__.py" in file_names and rel_dir != Path("."):
            init_candidate = current_path / "__init__.py"
            if not init_candidate.is_symlink() or _is_within_root(init_candidate, root):
                package_dirs.add(rel_dir)

        for file_name in sorted(file_names):
            if not active_config.is_python_file(file_name):
                continue

            file_path = current_path / file_name
            rel_file_path = file_path.relative_to(root)

            if not _is_within_root(file_path, root):
                warnings.append(
                    f"Skipped file outside repository root: {rel_file_path.as_posix()}"
                )
                continue

            discovered_paths.append((file_path, rel_file_path))

    files: list[PythonFileMetadata] = []
    packages_found: set[str] = set()
    total_lines = 0
    total_size_bytes = 0

    for file_path, rel_file_path in sorted(
        discovered_paths, key=lambda item: item[1].as_posix()
    ):
        try:
            size_bytes = file_path.stat().st_size
            if size_bytes > active_config.max_file_size_bytes:
                warnings.append(
                    f"Skipped oversized file ({size_bytes} bytes > "
                    f"{active_config.max_file_size_bytes} byte limit): {rel_file_path.as_posix()}"
                )
                continue
            line_count = _count_lines(file_path)
        except OSError:
            warnings.append(f"Skipped unreadable file: {rel_file_path.as_posix()}")
            continue

        package_name, module_name, is_package_init = _resolve_package_and_module(
            rel_file_path, package_dirs
        )
        if package_name is not None:
            packages_found.add(package_name)

        total_lines += line_count
        total_size_bytes += size_bytes

        files.append(
            PythonFileMetadata(
                relative_path=rel_file_path.as_posix(),
                module_name=module_name,
                package=package_name,
                is_package_init=is_package_init,
                size_bytes=size_bytes,
                line_count=line_count,
            )
        )

    summary = RepositorySummary(
        repository_path=str(root),
        repository_name=root.name or str(root),
        total_files=len(files),
        total_packages=len(packages_found),
        total_lines=total_lines,
        total_size_bytes=total_size_bytes,
        packages=sorted(packages_found),
        warnings=warnings,
    )

    return RepositoryScanResult(summary=summary, files=files)
