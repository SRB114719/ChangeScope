from __future__ import annotations

import sys
from dataclasses import dataclass, field

from app.analysis.ast_extractor import ImportInfo
from app.analysis.scanner import PythonFileMetadata


@dataclass(frozen=True)
class ResolvedImport:
    """An import statement resolved to an internal module within the scanned repository."""

    source_module: str
    target_module: str
    imported_name: str
    line_number: int
    is_relative: bool
    raw_statement: str


@dataclass(frozen=True)
class ExternalImport:
    """An import pointing to the Python standard library or a third-party package."""

    source_module: str
    relative_path: str
    target: str
    category: str  # "stdlib" | "third_party"
    line_number: int
    raw_statement: str


@dataclass(frozen=True)
class UnresolvedImport:
    """An import that could not be statically resolved to a known internal or external target."""

    source_module: str
    relative_path: str
    target: str
    reason: str
    line_number: int
    raw_statement: str


@dataclass(frozen=True)
class ImportResolutionResult:
    """Categorised import resolution outputs for a repository."""

    resolved: list[ResolvedImport] = field(default_factory=list)
    external: list[ExternalImport] = field(default_factory=list)
    unresolved: list[UnresolvedImport] = field(default_factory=list)


class ImportResolver:
    """Resolves extracted AST imports against the scanned repository module index."""

    def __init__(self, files: list[PythonFileMetadata]) -> None:
        self._module_index: dict[str, PythonFileMetadata] = {
            file_meta.module_name: file_meta for file_meta in files
        }
        self._internal_roots: set[str] = set()
        for file_meta in files:
            top_level = file_meta.module_name.split(".")[0]
            self._internal_roots.add(top_level)
            if file_meta.package:
                self._internal_roots.add(file_meta.package.split(".")[0])

        self._stdlib_modules: frozenset[str] = frozenset(sys.stdlib_module_names)

    def resolve_module_imports(
        self,
        source_file: PythonFileMetadata,
        imports: list[ImportInfo],
    ) -> ImportResolutionResult:
        resolved: list[ResolvedImport] = []
        external: list[ExternalImport] = []
        unresolved: list[UnresolvedImport] = []

        for imp in imports:
            if imp.kind == "import":
                self._resolve_plain_import(source_file, imp, resolved, external, unresolved)
            elif imp.level > 0:
                self._resolve_relative_import(source_file, imp, resolved, unresolved)
            else:
                self._resolve_absolute_from_import(source_file, imp, resolved, external, unresolved)

        return ImportResolutionResult(
            resolved=resolved,
            external=external,
            unresolved=unresolved,
        )

    def _find_longest_internal_match(self, dotted_name: str) -> str | None:
        parts = dotted_name.split(".")
        for end in range(len(parts), 0, -1):
            candidate = ".".join(parts[:end])
            if candidate in self._module_index:
                return candidate
        return None

    def _resolve_plain_import(
        self,
        source_file: PythonFileMetadata,
        imp: ImportInfo,
        resolved: list[ResolvedImport],
        external: list[ExternalImport],
        unresolved: list[UnresolvedImport],
    ) -> None:
        target_name = imp.name
        internal_match = self._find_longest_internal_match(target_name)
        if internal_match is not None:
            resolved.append(
                ResolvedImport(
                    source_module=source_file.module_name,
                    target_module=internal_match,
                    imported_name=target_name,
                    line_number=imp.line_number,
                    is_relative=False,
                    raw_statement=imp.raw_statement,
                )
            )
            return

        root_pkg = target_name.split(".")[0]
        if root_pkg in self._stdlib_modules:
            external.append(
                ExternalImport(
                    source_module=source_file.module_name,
                    relative_path=source_file.relative_path,
                    target=target_name,
                    category="stdlib",
                    line_number=imp.line_number,
                    raw_statement=imp.raw_statement,
                )
            )
            return

        if root_pkg in self._internal_roots:
            unresolved.append(
                UnresolvedImport(
                    source_module=source_file.module_name,
                    relative_path=source_file.relative_path,
                    target=target_name,
                    reason="Internal module not found in repository",
                    line_number=imp.line_number,
                    raw_statement=imp.raw_statement,
                )
            )
            return

        external.append(
            ExternalImport(
                source_module=source_file.module_name,
                relative_path=source_file.relative_path,
                target=target_name,
                category="third_party",
                line_number=imp.line_number,
                raw_statement=imp.raw_statement,
            )
        )

    def _resolve_absolute_from_import(
        self,
        source_file: PythonFileMetadata,
        imp: ImportInfo,
        resolved: list[ResolvedImport],
        external: list[ExternalImport],
        unresolved: list[UnresolvedImport],
    ) -> None:
        base_module = imp.module or ""
        if not base_module:
            unresolved.append(
                UnresolvedImport(
                    source_module=source_file.module_name,
                    relative_path=source_file.relative_path,
                    target=imp.name,
                    reason="Empty module in from-import statement",
                    line_number=imp.line_number,
                    raw_statement=imp.raw_statement,
                )
            )
            return

        # Check if `from pkg import submod` points directly to an internal submodule.
        if imp.name != "*":
            combined = f"{base_module}.{imp.name}"
            if combined in self._module_index:
                resolved.append(
                    ResolvedImport(
                        source_module=source_file.module_name,
                        target_module=combined,
                        imported_name=imp.name,
                        line_number=imp.line_number,
                        is_relative=False,
                        raw_statement=imp.raw_statement,
                    )
                )
                return

        # Otherwise check if `base_module` itself is an internal module.
        if base_module in self._module_index:
            resolved.append(
                ResolvedImport(
                    source_module=source_file.module_name,
                    target_module=base_module,
                    imported_name=imp.name,
                    line_number=imp.line_number,
                    is_relative=False,
                    raw_statement=imp.raw_statement,
                )
            )
            return

        root_pkg = base_module.split(".")[0]
        if root_pkg in self._stdlib_modules:
            external.append(
                ExternalImport(
                    source_module=source_file.module_name,
                    relative_path=source_file.relative_path,
                    target=base_module,
                    category="stdlib",
                    line_number=imp.line_number,
                    raw_statement=imp.raw_statement,
                )
            )
            return

        if root_pkg in self._internal_roots:
            unresolved.append(
                UnresolvedImport(
                    source_module=source_file.module_name,
                    relative_path=source_file.relative_path,
                    target=f"{base_module}.{imp.name}" if imp.name != "*" else base_module,
                    reason="Internal module not found in repository",
                    line_number=imp.line_number,
                    raw_statement=imp.raw_statement,
                )
            )
            return

        external.append(
            ExternalImport(
                source_module=source_file.module_name,
                relative_path=source_file.relative_path,
                target=base_module,
                category="third_party",
                line_number=imp.line_number,
                raw_statement=imp.raw_statement,
            )
        )

    def _resolve_relative_import(
        self,
        source_file: PythonFileMetadata,
        imp: ImportInfo,
        resolved: list[ResolvedImport],
        unresolved: list[UnresolvedImport],
    ) -> None:
        display_target = f"{'.' * imp.level}{imp.module or ''}"
        if imp.name:
            display_target = f"{display_target}.{imp.name}" if imp.module else f"{display_target}{imp.name}"

        if not source_file.package:
            unresolved.append(
                UnresolvedImport(
                    source_module=source_file.module_name,
                    relative_path=source_file.relative_path,
                    target=display_target,
                    reason="Relative import in module outside a Python package",
                    line_number=imp.line_number,
                    raw_statement=imp.raw_statement,
                )
            )
            return

        package_parts = source_file.package.split(".")
        up_levels = imp.level - 1
        if up_levels > len(package_parts):
            unresolved.append(
                UnresolvedImport(
                    source_module=source_file.module_name,
                    relative_path=source_file.relative_path,
                    target=display_target,
                    reason="Relative import escapes top-level package boundary",
                    line_number=imp.line_number,
                    raw_statement=imp.raw_statement,
                )
            )
            return

        anchor_parts = package_parts[: len(package_parts) - up_levels]
        module_parts = imp.module.split(".") if imp.module else []
        base_parts = anchor_parts + module_parts

        # Candidate 1: `from . import submod` or `from .pkg import submod`
        if imp.name != "*":
            submod_candidate = ".".join(base_parts + [imp.name])
            if submod_candidate in self._module_index:
                resolved.append(
                    ResolvedImport(
                        source_module=source_file.module_name,
                        target_module=submod_candidate,
                        imported_name=imp.name,
                        line_number=imp.line_number,
                        is_relative=True,
                        raw_statement=imp.raw_statement,
                    )
                )
                return

        # Candidate 2: `from .submod import symbol` or `from . import symbol` (from __init__.py)
        if base_parts:
            base_candidate = ".".join(base_parts)
            if base_candidate in self._module_index:
                resolved.append(
                    ResolvedImport(
                        source_module=source_file.module_name,
                        target_module=base_candidate,
                        imported_name=imp.name,
                        line_number=imp.line_number,
                        is_relative=True,
                        raw_statement=imp.raw_statement,
                    )
                )
                return

        unresolved.append(
            UnresolvedImport(
                source_module=source_file.module_name,
                relative_path=source_file.relative_path,
                target=display_target,
                reason="Relative target module not found in repository",
                line_number=imp.line_number,
                raw_statement=imp.raw_statement,
            )
        )
