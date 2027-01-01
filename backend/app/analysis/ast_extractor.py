from __future__ import annotations

import ast
from dataclasses import dataclass, field
from pathlib import Path


@dataclass(frozen=True)
class MethodDefInfo:
    """Method defined inside a Python class."""

    name: str
    qualified_name: str
    class_qualified_name: str
    line_number: int
    is_async: bool = False


@dataclass(frozen=True)
class ClassDefInfo:
    """Class defined in a Python module."""

    name: str
    qualified_name: str
    parent_class_qualified_name: str | None
    line_number: int
    methods: tuple[MethodDefInfo, ...] = ()


@dataclass(frozen=True)
class FunctionDefInfo:
    """Top-level function defined in a Python module."""

    name: str
    qualified_name: str
    line_number: int
    is_async: bool = False


@dataclass(frozen=True)
class ImportInfo:
    """Single import entry extracted from an import or from-import statement."""

    kind: str  # "import" | "from"
    module: str | None
    name: str
    alias: str | None
    level: int
    line_number: int
    raw_statement: str


@dataclass(frozen=True)
class ModuleASTInfo:
    """Structured static-analysis extraction for a single Python module."""

    module_name: str
    relative_path: str
    classes: list[ClassDefInfo] = field(default_factory=list)
    functions: list[FunctionDefInfo] = field(default_factory=list)
    imports: list[ImportInfo] = field(default_factory=list)
    parse_error: str | None = None


def _format_from_statement(module: str | None, name: str, level: int, alias: str | None) -> str:
    prefix = "." * level + (module or "")
    suffix = f" as {alias}" if alias else ""
    return f"from {prefix} import {name}{suffix}"


def _format_import_statement(name: str, alias: str | None) -> str:
    suffix = f" as {alias}" if alias else ""
    return f"import {name}{suffix}"


def _collect_imports(tree: ast.AST) -> list[ImportInfo]:
    """Collect all import and from-import statements across the module AST."""
    imports: list[ImportInfo] = []

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                imports.append(
                    ImportInfo(
                        kind="import",
                        module=None,
                        name=alias.name,
                        alias=alias.asname,
                        level=0,
                        line_number=node.lineno,
                        raw_statement=_format_import_statement(alias.name, alias.asname),
                    )
                )
        elif isinstance(node, ast.ImportFrom):
            for alias in node.names:
                imports.append(
                    ImportInfo(
                        kind="from",
                        module=node.module,
                        name=alias.name,
                        alias=alias.asname,
                        level=node.level,
                        line_number=node.lineno,
                        raw_statement=_format_from_statement(
                            node.module, alias.name, node.level, alias.asname
                        ),
                    )
                )

    imports.sort(key=lambda item: (item.line_number, item.kind, item.module or "", item.name))
    return imports


def _extract_class(
    class_node: ast.ClassDef,
    parent_qualname: str | None,
    classes_out: list[ClassDefInfo],
) -> None:
    """Extract a class, its methods, and any nested classes."""
    qualname = f"{parent_qualname}.{class_node.name}" if parent_qualname else class_node.name
    methods: list[MethodDefInfo] = []

    for stmt in class_node.body:
        if isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef)):
            methods.append(
                MethodDefInfo(
                    name=stmt.name,
                    qualified_name=f"{qualname}.{stmt.name}",
                    class_qualified_name=qualname,
                    line_number=stmt.lineno,
                    is_async=isinstance(stmt, ast.AsyncFunctionDef),
                )
            )
        elif isinstance(stmt, ast.ClassDef):
            _extract_class(stmt, qualname, classes_out)

    methods.sort(key=lambda item: (item.line_number, item.name))
    classes_out.append(
        ClassDefInfo(
            name=class_node.name,
            qualified_name=qualname,
            parent_class_qualified_name=parent_qualname,
            line_number=class_node.lineno,
            methods=tuple(methods),
        )
    )


def extract_module_ast(
    file_path: Path, module_name: str, relative_path: str
) -> ModuleASTInfo:
    """Parse a Python source file with the standard-library ast module."""
    try:
        source = file_path.read_text(encoding="utf-8", errors="replace")
    except OSError as exc:
        return ModuleASTInfo(
            module_name=module_name,
            relative_path=relative_path,
            parse_error=f"Unable to read file: {exc}",
        )

    try:
        tree = ast.parse(source, filename=relative_path)
    except SyntaxError as exc:
        line_info = f" (line {exc.lineno})" if exc.lineno else ""
        return ModuleASTInfo(
            module_name=module_name,
            relative_path=relative_path,
            parse_error=f"SyntaxError{line_info}: {exc.msg}",
        )

    classes: list[ClassDefInfo] = []
    functions: list[FunctionDefInfo] = []

    for stmt in tree.body:
        if isinstance(stmt, ast.ClassDef):
            _extract_class(stmt, None, classes)
        elif isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef)):
            functions.append(
                FunctionDefInfo(
                    name=stmt.name,
                    qualified_name=stmt.name,
                    line_number=stmt.lineno,
                    is_async=isinstance(stmt, ast.AsyncFunctionDef),
                )
            )

    classes.sort(key=lambda item: (item.line_number, item.qualified_name))
    functions.sort(key=lambda item: (item.line_number, item.qualified_name))
    imports = _collect_imports(tree)

    return ModuleASTInfo(
        module_name=module_name,
        relative_path=relative_path,
        classes=classes,
        functions=functions,
        imports=imports,
    )
