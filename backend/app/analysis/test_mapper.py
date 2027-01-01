from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

from app.analysis.ast_extractor import extract_module_ast
from app.analysis.graph_builder import (
    DependencyGraphResult,
    GraphNode,
    NodeType,
    make_module_id,
)
from app.analysis.import_resolver import ImportResolver
from app.analysis.scanner import PythonFileMetadata, RepositoryScanResult
from app.analysis.test_discovery import DiscoveredTest, TestDiscoveryResult

EvidenceType = Literal[
    "symbol_reference",
    "module_import",
    "naming_heuristic",
]
EvidenceStrength = Literal["direct", "module", "heuristic"]


@dataclass(frozen=True)
class TestCodeMapping:
    """Evidence-backed static relationship between a discovered test and a production component."""

    test_id: str
    test_qualified_name: str
    test_relative_path: str
    test_line_number: int
    component_node_id: str
    component_type: NodeType
    component_qualified_name: str
    component_relative_path: str
    evidence_type: EvidenceType
    evidence_strength: EvidenceStrength
    evidence: str


@dataclass(frozen=True)
class TestMappingResult:
    """All discovered test-to-code mappings and mapping limitations."""

    mappings: list[TestCodeMapping] = field(default_factory=list)
    test_module_names: frozenset[str] = frozenset()
    limitations: list[str] = field(default_factory=list)


def _stem_without_test_affix(relative_path: str) -> str:
    stem = Path(relative_path).stem.lower()
    if stem.startswith("test_"):
        return stem[5:]
    if stem.endswith("_test"):
        return stem[:-5]
    return stem


def map_tests_to_code(
    scan_result: RepositoryScanResult,
    graph_result: DependencyGraphResult,
    discovery: TestDiscoveryResult,
) -> TestMappingResult:
    """
    Build evidence-backed static mappings between discovered tests and production components.
    Keeps direct symbol-level evidence, module-level import evidence, and naming heuristics
    strictly separated.
    """
    root = Path(scan_result.summary.repository_path)
    test_module_names = frozenset(tf.module_name for tf in discovery.test_files)
    file_by_module: dict[str, PythonFileMetadata] = {
        f.module_name: f for f in scan_result.files
    }
    nodes_by_id: dict[str, GraphNode] = {node.id: node for node in graph_result.nodes}

    # Index production symbols by (module_name, symbol_name) -> GraphNode
    prod_symbols_by_mod: dict[str, dict[str, GraphNode]] = {}
    prod_module_nodes: dict[str, GraphNode] = {}

    for node in graph_result.nodes:
        if node.module in test_module_names:
            continue
        if node.type == "Module":
            prod_module_nodes[node.module] = node
        elif node.type in {"Class", "Function"}:
            prod_symbols_by_mod.setdefault(node.module, {})[node.name] = node

    # Group discovered tests by test module
    tests_by_module: dict[str, list[DiscoveredTest]] = {}
    for test in discovery.tests:
        tests_by_module.setdefault(test.module_name, []).append(test)

    resolver = ImportResolver(scan_result.files)
    mappings_by_key: dict[tuple[str, str, EvidenceType], TestCodeMapping] = {}
    limitations: list[str] = list(discovery.limitations)

    def add_mapping(mapping: TestCodeMapping) -> None:
        key = (mapping.test_id, mapping.component_node_id, mapping.evidence_type)
        if key not in mappings_by_key:
            mappings_by_key[key] = mapping

    for test_file in discovery.test_files:
        if test_file.parse_error:
            continue

        file_meta = file_by_module.get(test_file.module_name)
        file_tests = tests_by_module.get(test_file.module_name, [])
        if not file_meta or not file_tests:
            continue

        ast_info = extract_module_ast(
            file_path=root / Path(file_meta.relative_path),
            module_name=file_meta.module_name,
            relative_path=file_meta.relative_path,
        )
        if ast_info.parse_error:
            continue

        resolution = resolver.resolve_module_imports(file_meta, ast_info.imports)

        # Build local binding tables for this test file:
        # 1. imported_symbol_bindings: local_name -> (target_module, GraphNode, line_number)
        # 2. imported_module_aliases: local_alias -> (target_module, line_number)
        # 3. imported_prod_modules: target_module -> first import line_number
        imported_symbol_bindings: dict[str, tuple[str, GraphNode, int]] = {}
        imported_module_aliases: dict[str, tuple[str, int]] = {}
        imported_prod_modules: dict[str, int] = {}

        # Match resolved imports back to AST import alias info by line and imported_name
        ast_imports_by_line: dict[tuple[int, str], str | None] = {}
        for imp in ast_info.imports:
            ast_imports_by_line[(imp.line_number, imp.name)] = imp.alias

        for res in resolution.resolved:
            if res.target_module in test_module_names:
                continue
            if res.target_module not in prod_module_nodes:
                continue

            imported_prod_modules.setdefault(res.target_module, res.line_number)
            local_alias = ast_imports_by_line.get((res.line_number, res.imported_name))

            # Check if `from mod import Symbol [as alias]` binds a known Class or Function
            mod_symbols = prod_symbols_by_mod.get(res.target_module, {})
            if res.imported_name in mod_symbols:
                sym_node = mod_symbols[res.imported_name]
                bound_name = local_alias or res.imported_name
                imported_symbol_bindings[bound_name] = (
                    res.target_module,
                    sym_node,
                    res.line_number,
                )
            else:
                # Module import: `import pkg.mod [as alias]` or `from pkg import mod [as alias]`
                if local_alias:
                    imported_module_aliases[local_alias] = (res.target_module, res.line_number)
                else:
                    imported_module_aliases[res.target_module] = (
                        res.target_module,
                        res.line_number,
                    )
                    short_mod = res.target_module.split(".")[-1]
                    imported_module_aliases.setdefault(
                        short_mod, (res.target_module, res.line_number)
                    )

        for test in file_tests:
            ref_set = set(test.referenced_names)
            directly_linked_modules: set[str] = set()

            # 1. Direct symbol-level references via `from mod import Symbol`
            for bound_name, (target_mod, sym_node, imp_line) in imported_symbol_bindings.items():
                if bound_name in ref_set:
                    directly_linked_modules.add(target_mod)
                    add_mapping(
                        TestCodeMapping(
                            test_id=test.test_id,
                            test_qualified_name=test.qualified_name,
                            test_relative_path=test.relative_path,
                            test_line_number=test.line_number,
                            component_node_id=sym_node.id,
                            component_type=sym_node.type,
                            component_qualified_name=sym_node.qualified_name,
                            component_relative_path=sym_node.relative_path,
                            evidence_type="symbol_reference",
                            evidence_strength="direct",
                            evidence=(
                                f"Test '{test.qualified_name}' directly references imported "
                                f"{sym_node.type.lower()} '{sym_node.qualified_name}' "
                                f"(imported on line {imp_line})."
                            ),
                        )
                    )
                    # Also check if a method on an imported class is referenced (e.g., Order.total)
                    if sym_node.type == "Class":
                        prefix = f"{bound_name}."
                        for ref in ref_set:
                            if ref.startswith(prefix):
                                method_name = ref[len(prefix) :].split(".")[0]
                                method_id = f"method:{sym_node.qualified_name}.{method_name}"
                                method_node = nodes_by_id.get(method_id)
                                if method_node:
                                    add_mapping(
                                        TestCodeMapping(
                                            test_id=test.test_id,
                                            test_qualified_name=test.qualified_name,
                                            test_relative_path=test.relative_path,
                                            test_line_number=test.line_number,
                                            component_node_id=method_node.id,
                                            component_type=method_node.type,
                                            component_qualified_name=method_node.qualified_name,
                                            component_relative_path=method_node.relative_path,
                                            evidence_type="symbol_reference",
                                            evidence_strength="direct",
                                            evidence=(
                                                f"Test '{test.qualified_name}' directly references "
                                                f"method '{method_node.qualified_name}'."
                                            ),
                                        )
                                    )

            # 2. Direct symbol references via module alias (`mod.func` or `pkg.mod.Class`)
            for mod_alias, (target_mod, imp_line) in imported_module_aliases.items():
                prefix = f"{mod_alias}."
                mod_symbols = prod_symbols_by_mod.get(target_mod, {})
                for ref in ref_set:
                    if not ref.startswith(prefix):
                        continue
                    attr_name = ref[len(prefix) :].split(".")[0]
                    sym_node = mod_symbols.get(attr_name)
                    if sym_node:
                        directly_linked_modules.add(target_mod)
                        add_mapping(
                            TestCodeMapping(
                                test_id=test.test_id,
                                test_qualified_name=test.qualified_name,
                                test_relative_path=test.relative_path,
                                test_line_number=test.line_number,
                                component_node_id=sym_node.id,
                                component_type=sym_node.type,
                                component_qualified_name=sym_node.qualified_name,
                                component_relative_path=sym_node.relative_path,
                                evidence_type="symbol_reference",
                                evidence_strength="direct",
                                evidence=(
                                    f"Test '{test.qualified_name}' references "
                                    f"'{mod_alias}.{attr_name}' resolving to "
                                    f"'{sym_node.qualified_name}' (imported on line {imp_line})."
                                ),
                            )
                        )

            # 3. Module-level import mappings (explicitly kept separate from symbol-level evidence).
            for target_mod, imp_line in sorted(imported_prod_modules.items()):
                mod_node = prod_module_nodes[target_mod]
                if target_mod in directly_linked_modules:
                    evidence = (
                        f"Test '{test.qualified_name}' references symbols from imported module "
                        f"'{target_mod}' (line {imp_line})."
                    )
                    strength: EvidenceStrength = "direct"
                else:
                    evidence = (
                        f"Test file '{test.relative_path}' imports module '{target_mod}' "
                        f"(line {imp_line}); module-level import alone does not prove this "
                        "specific test validates every symbol in the module."
                    )
                    strength = "module"

                add_mapping(
                    TestCodeMapping(
                        test_id=test.test_id,
                        test_qualified_name=test.qualified_name,
                        test_relative_path=test.relative_path,
                        test_line_number=test.line_number,
                        component_node_id=make_module_id(target_mod),
                        component_type=mod_node.type,
                        component_qualified_name=mod_node.qualified_name,
                        component_relative_path=mod_node.relative_path,
                        evidence_type="module_import",
                        evidence_strength=strength,
                        evidence=evidence,
                    )
                )

            # 4. Weak naming heuristic fallback ONLY when the test file has no direct production imports.
            if not imported_prod_modules:
                target_stem = _stem_without_test_affix(test.relative_path)
                if target_stem:
                    for mod_name, mod_node in sorted(prod_module_nodes.items()):
                        if mod_name.split(".")[-1].lower() == target_stem:
                            add_mapping(
                                TestCodeMapping(
                                    test_id=test.test_id,
                                    test_qualified_name=test.qualified_name,
                                    test_relative_path=test.relative_path,
                                    test_line_number=test.line_number,
                                    component_node_id=mod_node.id,
                                    component_type=mod_node.type,
                                    component_qualified_name=mod_node.qualified_name,
                                    component_relative_path=mod_node.relative_path,
                                    evidence_type="naming_heuristic",
                                    evidence_strength="heuristic",
                                    evidence=(
                                        f"Filename heuristic: '{test.relative_path}' mirrors "
                                        f"module '{mod_name}' with no static import detected."
                                    ),
                                )
                            )

    mappings = sorted(
        mappings_by_key.values(),
        key=lambda item: (
            item.test_relative_path,
            item.test_line_number,
            item.test_qualified_name,
            item.component_node_id,
            item.evidence_type,
        ),
    )

    return TestMappingResult(
        mappings=mappings,
        test_module_names=test_module_names,
        limitations=limitations,
    )
