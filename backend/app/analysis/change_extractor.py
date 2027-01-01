from __future__ import annotations

import ast
import copy
from dataclasses import dataclass, field
from typing import Literal

from app.analysis.git_analyzer import ChangedLineRange, GitChangedFile

SymbolType = Literal["Class", "Function", "Method"]
SymbolChangeType = Literal["added", "modified", "deleted", "renamed"]
MatchingCertainty = Literal["certain", "uncertain"]


@dataclass(frozen=True)
class _ParsedSymbol:
    name: str
    qualified_name: str
    parent_scope: str | None
    symbol_type: SymbolType
    line_start: int
    line_end: int
    full_ast_fingerprint: str
    body_ast_fingerprint: str


@dataclass(frozen=True)
class ChangedSymbol:
    """A Python class, function, or method identified as changed between revisions."""

    relative_path: str
    module_name: str | None
    symbol_type: SymbolType
    name: str
    qualified_name: str
    previous_qualified_name: str | None
    change_type: SymbolChangeType
    matching_certainty: MatchingCertainty
    old_line_start: int | None
    old_line_end: int | None
    new_line_start: int | None
    new_line_end: int | None
    evidence: str


@dataclass(frozen=True)
class UncertainAnalysisCase:
    """Explicit record of an analysis case that could not be resolved with certainty."""

    relative_path: str
    symbol_name: str | None
    category: str
    message: str


@dataclass(frozen=True)
class ChangedFileAnalysis:
    """Combined Git diff and AST change extraction result for a single file."""

    relative_path: str
    previous_path: str | None
    module_name: str | None
    change_type: str  # "added" | "modified" | "deleted" | "renamed"
    is_python: bool
    changed_line_ranges: list[ChangedLineRange] = field(default_factory=list)
    changed_symbols: list[ChangedSymbol] = field(default_factory=list)
    has_module_level_changes: bool = False
    uncertain_cases: list[UncertainAnalysisCase] = field(default_factory=list)


def _body_fingerprint(node: ast.AST) -> str:
    """Compute a structural AST fingerprint ignoring the symbol's own name and line numbers."""
    cloned = copy.deepcopy(node)
    if isinstance(cloned, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
        cloned.name = "__SYM__"
    return ast.dump(cloned, include_attributes=False)


def _extract_symbols_from_source(source: str, filename: str) -> tuple[dict[str, _ParsedSymbol], str | None]:
    """Parse Python source into a map of qualified_name -> _ParsedSymbol."""
    try:
        tree = ast.parse(source, filename=filename)
    except SyntaxError as exc:
        line_info = f" (line {exc.lineno})" if exc.lineno else ""
        return {}, f"SyntaxError{line_info}: {exc.msg}"

    symbols: dict[str, _ParsedSymbol] = {}

    def visit_class(class_node: ast.ClassDef, parent_qual: str | None) -> None:
        qual = f"{parent_qual}.{class_node.name}" if parent_qual else class_node.name
        line_end = getattr(class_node, "end_lineno", None) or class_node.lineno
        symbols[qual] = _ParsedSymbol(
            name=class_node.name,
            qualified_name=qual,
            parent_scope=parent_qual,
            symbol_type="Class",
            line_start=class_node.lineno,
            line_end=line_end,
            full_ast_fingerprint=ast.dump(class_node, include_attributes=False),
            body_ast_fingerprint=_body_fingerprint(class_node),
        )
        for stmt in class_node.body:
            if isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef)):
                method_qual = f"{qual}.{stmt.name}"
                method_end = getattr(stmt, "end_lineno", None) or stmt.lineno
                symbols[method_qual] = _ParsedSymbol(
                    name=stmt.name,
                    qualified_name=method_qual,
                    parent_scope=qual,
                    symbol_type="Method",
                    line_start=stmt.lineno,
                    line_end=method_end,
                    full_ast_fingerprint=ast.dump(stmt, include_attributes=False),
                    body_ast_fingerprint=_body_fingerprint(stmt),
                )
            elif isinstance(stmt, ast.ClassDef):
                visit_class(stmt, qual)

    for stmt in tree.body:
        if isinstance(stmt, ast.ClassDef):
            visit_class(stmt, None)
        elif isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef)):
            func_end = getattr(stmt, "end_lineno", None) or stmt.lineno
            symbols[stmt.name] = _ParsedSymbol(
                name=stmt.name,
                qualified_name=stmt.name,
                parent_scope=None,
                symbol_type="Function",
                line_start=stmt.lineno,
                line_end=func_end,
                full_ast_fingerprint=ast.dump(stmt, include_attributes=False),
                body_ast_fingerprint=_body_fingerprint(stmt),
            )

    return symbols, None


def _ranges_overlap(start_a: int, end_a: int, start_b: int, end_b: int) -> bool:
    return start_a <= end_b and start_b <= end_a


def _diff_intersects_new_span(
    ranges: list[ChangedLineRange], line_start: int, line_end: int
) -> bool:
    for r in ranges:
        if r.new_count == 0:
            # Pure deletion at line r.new_start
            if line_start <= r.new_start <= line_end:
                return True
        else:
            if _ranges_overlap(r.new_start, r.new_start + r.new_count - 1, line_start, line_end):
                return True
    return False


def _has_module_level_diff(
    ranges: list[ChangedLineRange],
    new_symbols: dict[str, _ParsedSymbol],
) -> bool:
    """Return True if any changed new-file line falls outside all top-level definitions."""
    top_spans = [
        (sym.line_start, sym.line_end)
        for sym in new_symbols.values()
        if sym.parent_scope is None
    ]
    for r in ranges:
        start = r.new_start
        end = r.new_start + max(r.new_count, 1) - 1
        covered = any(span_start <= start and end <= span_end for span_start, span_end in top_spans)
        if not covered:
            return True
    return False


def extract_file_changes(
    git_file: GitChangedFile,
    module_name: str | None,
) -> ChangedFileAnalysis:
    """Compare old and new Python ASTs for a Git-changed file without relying solely on line overlap."""
    if not git_file.is_python:
        return ChangedFileAnalysis(
            relative_path=git_file.relative_path,
            previous_path=git_file.previous_path,
            module_name=module_name,
            change_type=git_file.change_type,
            is_python=False,
            changed_line_ranges=git_file.changed_line_ranges,
        )

    uncertain_cases: list[UncertainAnalysisCase] = []
    changed_symbols: list[ChangedSymbol] = []

    old_symbols: dict[str, _ParsedSymbol] = {}
    new_symbols: dict[str, _ParsedSymbol] = {}

    if git_file.old_content is not None:
        old_symbols, old_err = _extract_symbols_from_source(
            git_file.old_content, git_file.previous_path or git_file.relative_path
        )
        if old_err:
            uncertain_cases.append(
                UncertainAnalysisCase(
                    relative_path=git_file.relative_path,
                    symbol_name=None,
                    category="parse_error",
                    message=(
                        f"Baseline version failed to parse ({old_err}); "
                        "symbol-level diff is uncertain, falling back to module-level impact."
                    ),
                )
            )
            return ChangedFileAnalysis(
                relative_path=git_file.relative_path,
                previous_path=git_file.previous_path,
                module_name=module_name,
                change_type=git_file.change_type,
                is_python=True,
                changed_line_ranges=git_file.changed_line_ranges,
                has_module_level_changes=True,
                uncertain_cases=uncertain_cases,
            )

    if git_file.new_content is not None:
        new_symbols, new_err = _extract_symbols_from_source(
            git_file.new_content, git_file.relative_path
        )
        if new_err:
            uncertain_cases.append(
                UncertainAnalysisCase(
                    relative_path=git_file.relative_path,
                    symbol_name=None,
                    category="parse_error",
                    message=(
                        f"Current version failed to parse ({new_err}); "
                        "symbol-level diff is uncertain, falling back to module-level impact."
                    ),
                )
            )
            return ChangedFileAnalysis(
                relative_path=git_file.relative_path,
                previous_path=git_file.previous_path,
                module_name=module_name,
                change_type=git_file.change_type,
                is_python=True,
                changed_line_ranges=git_file.changed_line_ranges,
                has_module_level_changes=True,
                uncertain_cases=uncertain_cases,
            )

    old_keys = set(old_symbols.keys())
    new_keys = set(new_symbols.keys())

    common_keys = sorted(old_keys & new_keys)
    only_old_keys = sorted(old_keys - new_keys)
    only_new_keys = sorted(new_keys - old_keys)

    # 1. Compare symbols present in both revisions using AST fingerprints (accounts for line shifts!).
    for key in common_keys:
        old_sym = old_symbols[key]
        new_sym = new_symbols[key]
        if old_sym.symbol_type != new_sym.symbol_type:
            changed_symbols.append(
                ChangedSymbol(
                    relative_path=git_file.relative_path,
                    module_name=module_name,
                    symbol_type=new_sym.symbol_type,
                    name=new_sym.name,
                    qualified_name=new_sym.qualified_name,
                    previous_qualified_name=old_sym.qualified_name,
                    change_type="modified",
                    matching_certainty="uncertain",
                    old_line_start=old_sym.line_start,
                    old_line_end=old_sym.line_end,
                    new_line_start=new_sym.line_start,
                    new_line_end=new_sym.line_end,
                    evidence=(
                        f"Definition kind changed from {old_sym.symbol_type} to "
                        f"{new_sym.symbol_type}."
                    ),
                )
            )
            uncertain_cases.append(
                UncertainAnalysisCase(
                    relative_path=git_file.relative_path,
                    symbol_name=new_sym.qualified_name,
                    category="symbol_kind_changed",
                    message=(
                        f"Symbol '{new_sym.qualified_name}' changed kind from "
                        f"{old_sym.symbol_type} to {new_sym.symbol_type}."
                    ),
                )
            )
            continue

        if old_sym.full_ast_fingerprint != new_sym.full_ast_fingerprint:
            changed_symbols.append(
                ChangedSymbol(
                    relative_path=git_file.relative_path,
                    module_name=module_name,
                    symbol_type=new_sym.symbol_type,
                    name=new_sym.name,
                    qualified_name=new_sym.qualified_name,
                    previous_qualified_name=old_sym.qualified_name,
                    change_type="modified",
                    matching_certainty="certain",
                    old_line_start=old_sym.line_start,
                    old_line_end=old_sym.line_end,
                    new_line_start=new_sym.line_start,
                    new_line_end=new_sym.line_end,
                    evidence=(
                        f"AST structure changed (lines {new_sym.line_start}–{new_sym.line_end})."
                    ),
                )
            )
        elif (
            old_sym.line_start == new_sym.line_start
            and _diff_intersects_new_span(
                git_file.changed_line_ranges, new_sym.line_start, new_sym.line_end
            )
        ):
            # Diff touched lines inside the definition without altering AST (e.g. comments/formatting).
            uncertain_cases.append(
                UncertainAnalysisCase(
                    relative_path=git_file.relative_path,
                    symbol_name=new_sym.qualified_name,
                    category="non_structural_edit",
                    message=(
                        f"Diff hunks intersect '{new_sym.qualified_name}' "
                        f"(lines {new_sym.line_start}–{new_sym.line_end}) with no AST structural "
                        "change (likely comments or formatting)."
                    ),
                )
            )

    # 2. Match potential renames among deleted and added definitions by normalized body AST.
    matched_old: set[str] = set()
    matched_new: set[str] = set()

    for old_key in only_old_keys:
        old_sym = old_symbols[old_key]
        candidates = [
            new_symbols[nk]
            for nk in only_new_keys
            if nk not in matched_new
            and new_symbols[nk].symbol_type == old_sym.symbol_type
            and new_symbols[nk].parent_scope == old_sym.parent_scope
            and new_symbols[nk].body_ast_fingerprint == old_sym.body_ast_fingerprint
        ]
        if len(candidates) == 1:
            new_sym = candidates[0]
            matched_old.add(old_key)
            matched_new.add(new_sym.qualified_name)
            changed_symbols.append(
                ChangedSymbol(
                    relative_path=git_file.relative_path,
                    module_name=module_name,
                    symbol_type=new_sym.symbol_type,
                    name=new_sym.name,
                    qualified_name=new_sym.qualified_name,
                    previous_qualified_name=old_sym.qualified_name,
                    change_type="renamed",
                    matching_certainty="certain",
                    old_line_start=old_sym.line_start,
                    old_line_end=old_sym.line_end,
                    new_line_start=new_sym.line_start,
                    new_line_end=new_sym.line_end,
                    evidence=(
                        f"Renamed from '{old_sym.qualified_name}' to '{new_sym.qualified_name}' "
                        "with identical body AST."
                    ),
                )
            )
        elif len(candidates) > 1:
            uncertain_cases.append(
                UncertainAnalysisCase(
                    relative_path=git_file.relative_path,
                    symbol_name=old_sym.qualified_name,
                    category="ambiguous_rename",
                    message=(
                        f"Deleted symbol '{old_sym.qualified_name}' matched multiple added "
                        "definitions with identical AST bodies; rename matching is uncertain."
                    ),
                )
            )

    # Flag remaining deleted + added pairs in the same scope as potentially renamed (uncertain).
    remaining_old = [k for k in only_old_keys if k not in matched_old]
    remaining_new = [k for k in only_new_keys if k not in matched_new]

    old_by_scope: dict[tuple[str | None, SymbolType], list[_ParsedSymbol]] = {}
    for k in remaining_old:
        sym = old_symbols[k]
        old_by_scope.setdefault((sym.parent_scope, sym.symbol_type), []).append(sym)

    new_by_scope: dict[tuple[str | None, SymbolType], list[_ParsedSymbol]] = {}
    for k in remaining_new:
        sym = new_symbols[k]
        new_by_scope.setdefault((sym.parent_scope, sym.symbol_type), []).append(sym)

    uncertain_scopes: set[tuple[str | None, SymbolType]] = set()
    if git_file.change_type in {"modified", "renamed"}:
        for scope_key in sorted(set(old_by_scope.keys()) & set(new_by_scope.keys()), key=str):
            uncertain_scopes.add(scope_key)
            old_names = ", ".join(s.qualified_name for s in old_by_scope[scope_key])
            new_names = ", ".join(s.qualified_name for s in new_by_scope[scope_key])
            uncertain_cases.append(
                UncertainAnalysisCase(
                    relative_path=git_file.relative_path,
                    symbol_name=None,
                    category="uncertain_symbol_match",
                    message=(
                        f"Removed {scope_key[1].lower()}(s) [{old_names}] and added "
                        f"[{new_names}] in the same scope with different bodies; cannot confirm "
                        "whether this is a rename+edit or independent delete+add."
                    ),
                )
            )

    # 3. Record remaining deleted symbols.
    for old_key in remaining_old:
        old_sym = old_symbols[old_key]
        certainty: MatchingCertainty = (
            "uncertain" if (old_sym.parent_scope, old_sym.symbol_type) in uncertain_scopes else "certain"
        )
        changed_symbols.append(
            ChangedSymbol(
                relative_path=git_file.relative_path,
                module_name=module_name,
                symbol_type=old_sym.symbol_type,
                name=old_sym.name,
                qualified_name=old_sym.qualified_name,
                previous_qualified_name=old_sym.qualified_name,
                change_type="deleted",
                matching_certainty=certainty,
                old_line_start=old_sym.line_start,
                old_line_end=old_sym.line_end,
                new_line_start=None,
                new_line_end=None,
                evidence=(
                    f"Definition removed (previously lines {old_sym.line_start}–{old_sym.line_end})."
                ),
            )
        )

    # 4. Record remaining added symbols.
    for new_key in remaining_new:
        new_sym = new_symbols[new_key]
        certainty = (
            "uncertain" if (new_sym.parent_scope, new_sym.symbol_type) in uncertain_scopes else "certain"
        )
        changed_symbols.append(
            ChangedSymbol(
                relative_path=git_file.relative_path,
                module_name=module_name,
                symbol_type=new_sym.symbol_type,
                name=new_sym.name,
                qualified_name=new_sym.qualified_name,
                previous_qualified_name=None,
                change_type="added",
                matching_certainty=certainty,
                old_line_start=None,
                old_line_end=None,
                new_line_start=new_sym.line_start,
                new_line_end=new_sym.line_end,
                evidence=(
                    f"New definition added (lines {new_sym.line_start}–{new_sym.line_end})."
                ),
            )
        )

    changed_symbols.sort(key=lambda item: (item.qualified_name, item.change_type))

    has_module_level_changes = False
    if git_file.change_type in {"added", "deleted", "renamed"}:
        has_module_level_changes = True
    elif git_file.changed_line_ranges:
        has_module_level_changes = _has_module_level_diff(
            git_file.changed_line_ranges, new_symbols
        )

    return ChangedFileAnalysis(
        relative_path=git_file.relative_path,
        previous_path=git_file.previous_path,
        module_name=module_name,
        change_type=git_file.change_type,
        is_python=True,
        changed_line_ranges=git_file.changed_line_ranges,
        changed_symbols=changed_symbols,
        has_module_level_changes=has_module_level_changes,
        uncertain_cases=uncertain_cases,
    )
