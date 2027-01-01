from __future__ import annotations

import ast
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

from app.analysis.scanner import PythonFileMetadata, RepositoryScanResult

TestDefinitionType = Literal["function", "method"]
TestFramework = Literal["pytest", "unittest"]


@dataclass(frozen=True)
class DiscoveredTest:
    """A single discovered pytest or unittest test function or method."""

    test_id: str
    name: str
    qualified_name: str
    test_type: TestDefinitionType
    framework: TestFramework
    class_name: str | None
    module_name: str
    relative_path: str
    line_number: int
    referenced_names: tuple[str, ...] = ()


@dataclass(frozen=True)
class DiscoveredTestFile:
    """Summary of a discovered Python test file."""

    relative_path: str
    module_name: str
    test_count: int
    test_classes: list[str] = field(default_factory=list)
    test_functions: list[str] = field(default_factory=list)
    parse_error: str | None = None


@dataclass(frozen=True)
class TestDiscoveryResult:
    """Structured output of static test discovery over a scanned repository."""

    test_files: list[DiscoveredTestFile] = field(default_factory=list)
    tests: list[DiscoveredTest] = field(default_factory=list)
    limitations: list[str] = field(default_factory=list)


def is_test_filename(relative_path: str) -> bool:
    """Return True if the file matches pytest/unittest naming conventions."""
    filename = Path(relative_path).name.lower()
    if not filename.endswith(".py"):
        return False
    return filename.startswith("test_") or filename.endswith("_test.py")


def _extract_attr_chain(node: ast.AST) -> str | None:
    """Convert nested Attribute/Name AST nodes (e.g. pkg.mod.func) into a dotted string."""
    parts: list[str] = []
    current: ast.AST = node
    while isinstance(current, ast.Attribute):
        parts.append(current.attr)
        current = current.value
    if isinstance(current, ast.Name):
        parts.append(current.id)
        parts.reverse()
        return ".".join(parts)
    return None


def _collect_referenced_names(func_node: ast.AST) -> tuple[str, ...]:
    """Collect identifier and dotted attribute references used inside a test body."""
    refs: set[str] = set()
    for node in ast.walk(func_node):
        if isinstance(node, ast.Name) and isinstance(node.ctx, ast.Load):
            refs.add(node.id)
        elif isinstance(node, ast.Attribute) and isinstance(node.ctx, ast.Load):
            chain = _extract_attr_chain(node)
            if chain:
                refs.add(chain)
                # Also record the root identifier and intermediate prefixes.
                parts = chain.split(".")
                for i in range(1, len(parts)):
                    refs.add(".".join(parts[:i]))
    return tuple(sorted(refs))


def _is_unittest_testcase_subclass(class_node: ast.ClassDef) -> bool:
    """Return True if a class inherits from unittest.TestCase or *TestCase."""
    for base in class_node.bases:
        chain = _extract_attr_chain(base)
        if not chain:
            continue
        last_part = chain.split(".")[-1]
        if last_part == "TestCase" or last_part.endswith("TestCase"):
            return True
    return False


def _has_init_or_dataclass(class_node: ast.ClassDef) -> bool:
    """Return True if a class defines __init__ or uses @dataclass (ignored by pytest)."""
    for decorator in class_node.decorator_list:
        chain = _extract_attr_chain(decorator.func if isinstance(decorator, ast.Call) else decorator)
        if chain and chain.split(".")[-1] == "dataclass":
            return True
    return any(
        isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef)) and child.name == "__init__"
        for child in class_node.body
    )


def make_test_id(module_name: str, qualified_name: str) -> str:
    return f"test:{module_name}.{qualified_name}"


def discover_tests(scan_result: RepositoryScanResult) -> TestDiscoveryResult:
    """Discover pytest and unittest test files, classes, functions, and methods."""
    root = Path(scan_result.summary.repository_path)
    test_files: list[DiscoveredTestFile] = []
    tests: list[DiscoveredTest] = []
    limitations: list[str] = []

    for file_meta in scan_result.files:
        file_path = root / Path(file_meta.relative_path)
        matches_filename = is_test_filename(file_meta.relative_path)

        try:
            source = file_path.read_text(encoding="utf-8", errors="replace")
        except OSError as exc:
            if matches_filename:
                msg = f"Unable to read test file: {exc}"
                test_files.append(
                    DiscoveredTestFile(
                        relative_path=file_meta.relative_path,
                        module_name=file_meta.module_name,
                        test_count=0,
                        parse_error=msg,
                    )
                )
                limitations.append(f"{file_meta.relative_path}: {msg}")
            continue

        try:
            tree = ast.parse(source, filename=file_meta.relative_path)
        except SyntaxError as exc:
            if matches_filename:
                line_info = f" (line {exc.lineno})" if exc.lineno else ""
                msg = f"SyntaxError{line_info}: {exc.msg}"
                test_files.append(
                    DiscoveredTestFile(
                        relative_path=file_meta.relative_path,
                        module_name=file_meta.module_name,
                        test_count=0,
                        parse_error=msg,
                    )
                )
                limitations.append(f"{file_meta.relative_path}: {msg}")
            continue

        file_tests: list[DiscoveredTest] = []
        file_test_classes: list[str] = []
        file_test_functions: list[str] = []
        has_unittest_class = False

        for stmt in tree.body:
            if isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef)):
                if matches_filename and stmt.name.startswith("test_"):
                    file_test_functions.append(stmt.name)
                    file_tests.append(
                        DiscoveredTest(
                            test_id=make_test_id(file_meta.module_name, stmt.name),
                            name=stmt.name,
                            qualified_name=stmt.name,
                            test_type="function",
                            framework="pytest",
                            class_name=None,
                            module_name=file_meta.module_name,
                            relative_path=file_meta.relative_path,
                            line_number=stmt.lineno,
                            referenced_names=_collect_referenced_names(stmt),
                        )
                    )
            elif isinstance(stmt, ast.ClassDef):
                is_unittest = _is_unittest_testcase_subclass(stmt)
                is_pytest_class = (
                    matches_filename
                    and stmt.name.startswith("Test")
                    and not _has_init_or_dataclass(stmt)
                )
                if not (is_unittest or is_pytest_class):
                    continue

                if is_unittest:
                    has_unittest_class = True

                method_nodes = [
                    child
                    for child in stmt.body
                    if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef))
                    and child.name.startswith("test_")
                ]

                if method_nodes or is_unittest:
                    file_test_classes.append(stmt.name)

                framework: TestFramework = "unittest" if is_unittest else "pytest"
                for method in method_nodes:
                    qual = f"{stmt.name}.{method.name}"
                    file_tests.append(
                        DiscoveredTest(
                            test_id=make_test_id(file_meta.module_name, qual),
                            name=method.name,
                            qualified_name=qual,
                            test_type="method",
                            framework=framework,
                            class_name=stmt.name,
                            module_name=file_meta.module_name,
                            relative_path=file_meta.relative_path,
                            line_number=method.lineno,
                            referenced_names=_collect_referenced_names(method),
                        )
                    )

        if has_unittest_class or (matches_filename and len(file_tests) > 0):
            file_tests.sort(key=lambda item: (item.line_number, item.qualified_name))
            test_files.append(
                DiscoveredTestFile(
                    relative_path=file_meta.relative_path,
                    module_name=file_meta.module_name,
                    test_count=len(file_tests),
                    test_classes=sorted(file_test_classes),
                    test_functions=sorted(file_test_functions),
                )
            )
            tests.extend(file_tests)

    test_files.sort(key=lambda item: item.relative_path)
    tests.sort(key=lambda item: (item.relative_path, item.line_number, item.qualified_name))

    return TestDiscoveryResult(
        test_files=test_files,
        tests=tests,
        limitations=limitations,
    )
