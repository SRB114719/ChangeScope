from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

import networkx as nx

from app.analysis.ast_extractor import extract_module_ast
from app.analysis.import_resolver import (
    ExternalImport,
    ImportResolver,
    UnresolvedImport,
)
from app.analysis.scanner import (
    RepositoryScanResult,
    ScanConfig,
    scan_repository,
)

NodeType = Literal["Module", "Class", "Function", "Method"]
RelationshipType = Literal["IMPORTS", "DEFINES", "CONTAINS"]


@dataclass(frozen=True)
class GraphNode:
    """Typed node in the ChangeScope dependency graph."""

    id: str
    type: NodeType
    name: str
    qualified_name: str
    module: str
    relative_path: str
    line_number: int | None
    package: str | None = None


@dataclass(frozen=True)
class GraphEdge:
    """Typed directed relationship between two graph nodes."""

    id: str
    source: str
    target: str
    relationship: RelationshipType
    line_number: int | None = None
    line_numbers: list[int] = field(default_factory=list)
    imported_names: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class GraphSummary:
    """Summary statistics for a generated dependency graph."""

    repository_path: str
    repository_name: str
    total_nodes: int
    total_edges: int
    module_count: int
    class_count: int
    function_count: int
    method_count: int
    imports_edge_count: int
    defines_edge_count: int
    contains_edge_count: int
    external_import_count: int
    unresolved_import_count: int
    warnings: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class DependencyGraphResult:
    """Complete serialisable output of the M3 dependency graph engine."""

    summary: GraphSummary
    nodes: list[GraphNode]
    edges: list[GraphEdge]
    external_imports: list[ExternalImport]
    unresolved_imports: list[UnresolvedImport]


def make_module_id(module_name: str) -> str:
    return f"module:{module_name}"


def make_class_id(module_name: str, class_qualname: str) -> str:
    return f"class:{module_name}.{class_qualname}"


def make_function_id(module_name: str, function_name: str) -> str:
    return f"function:{module_name}.{function_name}"


def make_method_id(module_name: str, method_qualname: str) -> str:
    return f"method:{module_name}.{method_qualname}"


def make_edge_id(source: str, relationship: RelationshipType, target: str) -> str:
    return f"{source}--{relationship}-->{target}"


def _add_unique_node(graph: nx.MultiDiGraph, node: GraphNode) -> None:
    if node.id not in graph:
        graph.add_node(node.id, node=node)


def _add_or_merge_edge(
    graph: nx.MultiDiGraph,
    source: str,
    target: str,
    relationship: RelationshipType,
    line_number: int | None = None,
    imported_name: str | None = None,
) -> None:
    """Add a directed edge keyed by relationship, merging source metadata on duplicates."""
    if graph.has_edge(source, target, key=relationship):
        edge_data = graph.edges[source, target, relationship]
        if line_number is not None and line_number not in edge_data["line_numbers"]:
            edge_data["line_numbers"].append(line_number)
            edge_data["line_numbers"].sort()
            edge_data["line_number"] = edge_data["line_numbers"][0]
        if imported_name and imported_name not in edge_data["imported_names"]:
            edge_data["imported_names"].append(imported_name)
            edge_data["imported_names"].sort()
        return

    line_numbers = [line_number] if line_number is not None else []
    imported_names = [imported_name] if imported_name else []
    graph.add_edge(
        source,
        target,
        key=relationship,
        relationship=relationship,
        line_number=line_number,
        line_numbers=line_numbers,
        imported_names=imported_names,
    )


def build_dependency_graph_from_scan(scan_result: RepositoryScanResult) -> DependencyGraphResult:
    """Construct a directed NetworkX dependency graph from an M2 repository scan result."""
    graph: nx.MultiDiGraph = nx.MultiDiGraph()
    root = Path(scan_result.summary.repository_path)
    warnings = list(scan_result.summary.warnings)

    module_files = scan_result.files
    resolver = ImportResolver(module_files)
    module_names = {file_meta.module_name for file_meta in module_files}

    # 1. Register all Module nodes and package -> submodule CONTAINS edges.
    for file_meta in module_files:
        mod_id = make_module_id(file_meta.module_name)
        short_name = file_meta.module_name.split(".")[-1]
        _add_unique_node(
            graph,
            GraphNode(
                id=mod_id,
                type="Module",
                name=short_name,
                qualified_name=file_meta.module_name,
                module=file_meta.module_name,
                relative_path=file_meta.relative_path,
                line_number=1 if file_meta.line_count > 0 else None,
                package=file_meta.package,
            ),
        )

    for file_meta in module_files:
        if "." in file_meta.module_name:
            parent_module = file_meta.module_name.rsplit(".", 1)[0]
            if parent_module in module_names:
                _add_or_merge_edge(
                    graph,
                    source=make_module_id(parent_module),
                    target=make_module_id(file_meta.module_name),
                    relationship="CONTAINS",
                )

    external_imports: list[ExternalImport] = []
    unresolved_imports: list[UnresolvedImport] = []

    # 2. Parse each Python file with AST, add Class/Function/Method nodes, and resolve imports.
    for file_meta in module_files:
        mod_id = make_module_id(file_meta.module_name)
        file_path = root / Path(file_meta.relative_path)
        ast_info = extract_module_ast(
            file_path=file_path,
            module_name=file_meta.module_name,
            relative_path=file_meta.relative_path,
        )

        if ast_info.parse_error:
            warnings.append(f"{file_meta.relative_path}: {ast_info.parse_error}")
            continue

        # Classes & Methods
        for cls in ast_info.classes:
            cls_id = make_class_id(file_meta.module_name, cls.qualified_name)
            _add_unique_node(
                graph,
                GraphNode(
                    id=cls_id,
                    type="Class",
                    name=cls.name,
                    qualified_name=f"{file_meta.module_name}.{cls.qualified_name}",
                    module=file_meta.module_name,
                    relative_path=file_meta.relative_path,
                    line_number=cls.line_number,
                    package=file_meta.package,
                ),
            )

            if cls.parent_class_qualified_name is None:
                _add_or_merge_edge(
                    graph,
                    source=mod_id,
                    target=cls_id,
                    relationship="DEFINES",
                    line_number=cls.line_number,
                )
            else:
                parent_cls_id = make_class_id(
                    file_meta.module_name, cls.parent_class_qualified_name
                )
                _add_or_merge_edge(
                    graph,
                    source=parent_cls_id,
                    target=cls_id,
                    relationship="CONTAINS",
                    line_number=cls.line_number,
                )

            for method in cls.methods:
                method_id = make_method_id(file_meta.module_name, method.qualified_name)
                _add_unique_node(
                    graph,
                    GraphNode(
                        id=method_id,
                        type="Method",
                        name=method.name,
                        qualified_name=f"{file_meta.module_name}.{method.qualified_name}",
                        module=file_meta.module_name,
                        relative_path=file_meta.relative_path,
                        line_number=method.line_number,
                        package=file_meta.package,
                    ),
                )
                _add_or_merge_edge(
                    graph,
                    source=cls_id,
                    target=method_id,
                    relationship="CONTAINS",
                    line_number=method.line_number,
                )

        # Top-level functions
        for func in ast_info.functions:
            func_id = make_function_id(file_meta.module_name, func.qualified_name)
            _add_unique_node(
                graph,
                GraphNode(
                    id=func_id,
                    type="Function",
                    name=func.name,
                    qualified_name=f"{file_meta.module_name}.{func.qualified_name}",
                    module=file_meta.module_name,
                    relative_path=file_meta.relative_path,
                    line_number=func.line_number,
                    package=file_meta.package,
                ),
            )
            _add_or_merge_edge(
                graph,
                source=mod_id,
                target=func_id,
                relationship="DEFINES",
                line_number=func.line_number,
            )

        # Imports
        resolution = resolver.resolve_module_imports(file_meta, ast_info.imports)
        for resolved_imp in resolution.resolved:
            if resolved_imp.source_module == resolved_imp.target_module:
                continue
            target_id = make_module_id(resolved_imp.target_module)
            if target_id in graph:
                _add_or_merge_edge(
                    graph,
                    source=mod_id,
                    target=target_id,
                    relationship="IMPORTS",
                    line_number=resolved_imp.line_number,
                    imported_name=resolved_imp.imported_name,
                )

        external_imports.extend(resolution.external)
        unresolved_imports.extend(resolution.unresolved)

    # 3. Deterministic serialisation from NetworkX graph.
    nodes: list[GraphNode] = sorted(
        (data["node"] for _, data in graph.nodes(data=True)),
        key=lambda item: item.id,
    )

    edges: list[GraphEdge] = []
    for source, target, key, data in graph.edges(keys=True, data=True):
        rel: RelationshipType = key
        edges.append(
            GraphEdge(
                id=make_edge_id(source, rel, target),
                source=source,
                target=target,
                relationship=rel,
                line_number=data.get("line_number"),
                line_numbers=list(data.get("line_numbers", [])),
                imported_names=list(data.get("imported_names", [])),
            )
        )
    edges.sort(key=lambda item: (item.source, item.relationship, item.target))

    external_imports.sort(
        key=lambda item: (item.relative_path, item.line_number, item.target, item.category)
    )
    unresolved_imports.sort(
        key=lambda item: (item.relative_path, item.line_number, item.target, item.reason)
    )

    module_count = sum(1 for node in nodes if node.type == "Module")
    class_count = sum(1 for node in nodes if node.type == "Class")
    function_count = sum(1 for node in nodes if node.type == "Function")
    method_count = sum(1 for node in nodes if node.type == "Method")

    imports_edge_count = sum(1 for edge in edges if edge.relationship == "IMPORTS")
    defines_edge_count = sum(1 for edge in edges if edge.relationship == "DEFINES")
    contains_edge_count = sum(1 for edge in edges if edge.relationship == "CONTAINS")

    summary = GraphSummary(
        repository_path=scan_result.summary.repository_path,
        repository_name=scan_result.summary.repository_name,
        total_nodes=len(nodes),
        total_edges=len(edges),
        module_count=module_count,
        class_count=class_count,
        function_count=function_count,
        method_count=method_count,
        imports_edge_count=imports_edge_count,
        defines_edge_count=defines_edge_count,
        contains_edge_count=contains_edge_count,
        external_import_count=len(external_imports),
        unresolved_import_count=len(unresolved_imports),
        warnings=warnings,
    )

    return DependencyGraphResult(
        summary=summary,
        nodes=nodes,
        edges=edges,
        external_imports=external_imports,
        unresolved_imports=unresolved_imports,
    )


def build_dependency_graph(
    raw_path: str, config: ScanConfig | None = None
) -> DependencyGraphResult:
    """Scan a repository with M2 and build its M3 directed dependency graph."""
    scan_result = scan_repository(raw_path, config=config)
    return build_dependency_graph_from_scan(scan_result)
