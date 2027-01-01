from __future__ import annotations

from collections import deque
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

from app.analysis.change_extractor import (
    ChangedFileAnalysis,
    ChangedSymbol,
    UncertainAnalysisCase,
    extract_file_changes,
)
from app.analysis.git_analyzer import GitMetadata, extract_git_diff
from app.analysis.graph_builder import (
    DependencyGraphResult,
    GraphEdge,
    GraphNode,
    NodeType,
    build_dependency_graph_from_scan,
    make_class_id,
    make_function_id,
    make_method_id,
    make_module_id,
)
from app.analysis.scanner import RepositoryScanResult, ScanConfig, scan_repository

ImpactLevel = Literal["Changed", "Direct", "Indirect"]

_MAX_PATHS_PER_NODE = 5
_MAX_TRAVERSAL_DEPTH = 12


@dataclass(frozen=True)
class DependencyPathStep:
    """Single node step along a dependency path explaining why a component may be affected."""

    node_id: str
    qualified_name: str
    node_type: NodeType
    relationship_from_previous: str | None = None
    line_numbers: list[int] = field(default_factory=list)


@dataclass(frozen=True)
class AffectedComponent:
    """A changed or potentially affected component with evidence and dependency paths."""

    node_id: str
    node_type: NodeType
    name: str
    qualified_name: str
    module: str
    relative_path: str
    line_number: int | None
    impact_level: ImpactLevel
    min_depth: int
    reason: str
    dependency_paths: list[list[DependencyPathStep]] = field(default_factory=list)


@dataclass(frozen=True)
class ImpactSummary:
    """Aggregate summary statistics for a Git change impact report."""

    repository_path: str
    repository_name: str
    total_changed_files: int
    changed_python_files: int
    added_files: int
    modified_files: int
    deleted_files: int
    renamed_files: int
    changed_symbols: int
    added_definitions: int
    modified_definitions: int
    deleted_definitions: int
    renamed_definitions: int
    total_affected_components: int
    changed_component_count: int
    direct_affected_count: int
    indirect_affected_count: int
    uncertain_case_count: int


@dataclass(frozen=True)
class ImpactAnalysisResult:
    """Complete evidence-backed change impact analysis report."""

    git_info: GitMetadata
    summary: ImpactSummary
    changed_files: list[ChangedFileAnalysis]
    changed_symbols: list[ChangedSymbol]
    affected_components: list[AffectedComponent]
    uncertain_cases: list[UncertainAnalysisCase]
    warnings: list[str]


def _derive_fallback_module_name(relative_path: str) -> str:
    """Fallback dotted module name for deleted files no longer present on disk."""
    p = Path(relative_path)
    if p.name == "__init__.py":
        parts = list(p.parent.parts)
        return ".".join(parts) if parts else "__init__"
    return ".".join(p.with_suffix("").parts)


def _find_simple_paths(
    start_ids: list[str],
    reverse_adj: dict[str, list[tuple[str, GraphEdge]]],
    nodes_by_id: dict[str, GraphNode],
) -> tuple[dict[str, int], dict[str, list[list[DependencyPathStep]]]]:
    """
    Traverse reverse dependencies from changed anchor nodes.
    Uses bounded BFS to prevent infinite loops on cycles and collect up to _MAX_PATHS_PER_NODE
    simple paths per affected node.
    """
    min_depth: dict[str, int] = {}
    paths_by_node: dict[str, list[list[DependencyPathStep]]] = {}

    queue: deque[tuple[str, list[DependencyPathStep], set[str]]] = deque()

    for start_id in sorted(set(start_ids)):
        start_node = nodes_by_id.get(start_id)
        if not start_node:
            continue
        initial_step = DependencyPathStep(
            node_id=start_node.id,
            qualified_name=start_node.qualified_name,
            node_type=start_node.type,
            relationship_from_previous=None,
            line_numbers=[],
        )
        min_depth[start_id] = 0
        paths_by_node[start_id] = [[initial_step]]
        queue.append((start_id, [initial_step], {start_id}))

    while queue:
        current_id, current_path, visited_in_path = queue.popleft()
        depth = len(current_path) - 1
        if depth >= _MAX_TRAVERSAL_DEPTH:
            continue

        for next_id, edge in reverse_adj.get(current_id, []):
            if next_id in visited_in_path:
                continue  # Cycle guard: never revisit a node already on this path.

            next_node = nodes_by_id.get(next_id)
            if not next_node:
                continue

            next_depth = depth + 1
            existing_paths = paths_by_node.setdefault(next_id, [])
            if len(existing_paths) >= _MAX_PATHS_PER_NODE:
                continue

            # Record shortest depth seen for classification.
            if next_id not in min_depth or next_depth < min_depth[next_id]:
                min_depth[next_id] = next_depth

            # Don't expand excessively deeper paths once a node already has shorter paths.
            if next_depth > min_depth[next_id] + 2:
                continue

            next_step = DependencyPathStep(
                node_id=next_node.id,
                qualified_name=next_node.qualified_name,
                node_type=next_node.type,
                relationship_from_previous=edge.relationship,
                line_numbers=list(edge.line_numbers),
            )
            new_path = [*current_path, next_step]

            # Avoid duplicate identical node-id sequences.
            new_sig = tuple(step.node_id for step in new_path)
            if any(tuple(s.node_id for s in p) == new_sig for p in existing_paths):
                continue

            existing_paths.append(new_path)
            queue.append((next_id, new_path, visited_in_path | {next_id}))

    return min_depth, paths_by_node


def _build_reason(
    node: GraphNode,
    impact_level: ImpactLevel,
    paths: list[list[DependencyPathStep]],
    changed_file_reasons: dict[str, str],
) -> str:
    if impact_level == "Changed":
        return changed_file_reasons.get(
            node.id,
            f"Directly modified in '{node.relative_path}'.",
        )

    if not paths or len(paths[0]) < 2:
        return "Connected to a changed component in the dependency graph."

    primary = paths[0]
    origin = primary[0]
    last_step = primary[-1]
    line_suffix = (
        f" (line {', '.join(str(ln) for ln in last_step.line_numbers)})"
        if last_step.line_numbers
        else ""
    )

    if impact_level == "Direct":
        return (
            f"Directly depends on changed {origin.node_type.lower()} "
            f"'{origin.qualified_name}' via {last_step.relationship_from_previous}{line_suffix}."
        )

    via_names = " -> ".join(step.qualified_name for step in primary[:-1])
    return (
        f"Potentially affected transitively from changed {origin.node_type.lower()} "
        f"'{origin.qualified_name}' via {via_names} "
        f"({last_step.relationship_from_previous}{line_suffix})."
    )


def analyze_repository_impact(
    raw_path: str,
    base_ref: str | None = None,
    target_ref: str | None = None,
    config: ScanConfig | None = None,
    scan_result: RepositoryScanResult | None = None,
    graph_result: DependencyGraphResult | None = None,
) -> ImpactAnalysisResult:
    """Run Git diff extraction, AST change analysis, and M3 dependency impact traversal."""
    git_diff = extract_git_diff(raw_path, base_ref=base_ref, target_ref=target_ref)
    active_scan = scan_result if scan_result is not None else scan_repository(raw_path, config=config)
    active_graph: DependencyGraphResult = (
        graph_result
        if graph_result is not None
        else build_dependency_graph_from_scan(active_scan)
    )

    file_to_module: dict[str, str] = {
        file_meta.relative_path: file_meta.module_name for file_meta in active_scan.files
    }
    nodes_by_id: dict[str, GraphNode] = {node.id: node for node in active_graph.nodes}

    warnings = list(git_diff.warnings)
    for w in active_graph.summary.warnings:
        if w not in warnings:
            warnings.append(w)

    changed_file_analyses: list[ChangedFileAnalysis] = []
    all_changed_symbols: list[ChangedSymbol] = []
    uncertain_cases: list[UncertainAnalysisCase] = []

    changed_node_ids: set[str] = set()
    changed_module_anchors: set[str] = set()
    changed_reasons: dict[str, str] = {}

    for git_file in git_diff.changed_files:
        module_name: str | None = None
        if git_file.is_python:
            module_name = file_to_module.get(git_file.relative_path)
            if module_name is None and git_file.change_type == "deleted":
                module_name = _derive_fallback_module_name(git_file.relative_path)

        file_analysis = extract_file_changes(git_file, module_name=module_name)
        changed_file_analyses.append(file_analysis)
        all_changed_symbols.extend(file_analysis.changed_symbols)
        uncertain_cases.extend(file_analysis.uncertain_cases)

        if not git_file.is_python:
            continue

        # Map changed Python files and symbols to M3 graph nodes.
        if module_name:
            mod_id = make_module_id(module_name)
            if mod_id in nodes_by_id:
                changed_node_ids.add(mod_id)
                changed_module_anchors.add(mod_id)
                changed_reasons[mod_id] = (
                    f"Module '{module_name}' was {git_file.change_type} "
                    f"in '{git_file.relative_path}'."
                )
            elif git_file.change_type == "deleted":
                # Deleted files are not present in the current working tree graph.
                # Check if any current module has an unresolved import referencing this deleted module.
                referencing_modules = sorted(
                    {
                        u.source_module
                        for u in active_graph.unresolved_imports
                        if u.target == module_name
                        or u.target.startswith(f"{module_name}.")
                        or u.target.endswith(f".{module_name.split('.')[-1]}")
                    }
                )
                uncertain_cases.append(
                    UncertainAnalysisCase(
                        relative_path=git_file.relative_path,
                        symbol_name=module_name,
                        category="deleted_module",
                        message=(
                            f"Deleted module '{module_name}' is no longer present in the current "
                            "dependency graph; dependants were checked via unresolved imports."
                        ),
                    )
                )
                for ref_mod in referencing_modules:
                    ref_mod_id = make_module_id(ref_mod)
                    if ref_mod_id in nodes_by_id:
                        changed_module_anchors.add(ref_mod_id)
                        changed_reasons.setdefault(
                            ref_mod_id,
                            f"Contains an unresolved import referencing deleted module '{module_name}'.",
                        )

            for sym in file_analysis.changed_symbols:
                if sym.change_type == "deleted":
                    continue
                if sym.symbol_type == "Class":
                    sym_id = make_class_id(module_name, sym.qualified_name)
                elif sym.symbol_type == "Function":
                    sym_id = make_function_id(module_name, sym.qualified_name)
                else:
                    sym_id = make_method_id(module_name, sym.qualified_name)

                if sym_id in nodes_by_id:
                    changed_node_ids.add(sym_id)
                    changed_reasons[sym_id] = (
                        f"{sym.symbol_type} '{sym.qualified_name}' was {sym.change_type}: "
                        f"{sym.evidence}"
                    )

    # Build reverse dependency adjacency:
    # 1. IMPORTS: if A imports B (A -> B), then B -> A in reverse dependency direction.
    # 2. DEFINES / CONTAINS: if affected dependant module A defines Class/Func/Method,
    #    propagate downward from affected dependant modules so contained symbols are visible
    #    as Indirectly affected (without polluting changed modules' untouched symbols as Direct).
    reverse_import_adj: dict[str, list[tuple[str, GraphEdge]]] = {}
    member_adj: dict[str, list[tuple[str, GraphEdge]]] = {}

    for edge in active_graph.edges:
        if edge.relationship == "IMPORTS":
            reverse_import_adj.setdefault(edge.target, []).append((edge.source, edge))
        elif edge.relationship in {"DEFINES", "CONTAINS"}:
            # Only propagate to Class/Function/Method definitions inside an affected module.
            target_node = nodes_by_id.get(edge.target)
            if target_node and target_node.type in {"Class", "Function", "Method"}:
                member_adj.setdefault(edge.source, []).append((edge.target, edge))

    for adj in (reverse_import_adj, member_adj):
        for key in adj:
            adj[key].sort(key=lambda item: (item[0], item[1].id))

    # Step A: Trace reverse IMPORTS dependencies starting from changed module anchors.
    import_depths, import_paths = _find_simple_paths(
        start_ids=sorted(changed_module_anchors),
        reverse_adj=reverse_import_adj,
        nodes_by_id=nodes_by_id,
    )

    # Step B: Build deduplicated affected components map.
    affected_by_id: dict[str, AffectedComponent] = {}

    # 1. Directly changed nodes (Modules, Classes, Functions, Methods).
    for node_id in sorted(changed_node_ids):
        node = nodes_by_id.get(node_id)
        if not node:
            continue
        step = DependencyPathStep(
            node_id=node.id,
            qualified_name=node.qualified_name,
            node_type=node.type,
            relationship_from_previous=None,
            line_numbers=[node.line_number] if node.line_number else [],
        )
        affected_by_id[node.id] = AffectedComponent(
            node_id=node.id,
            node_type=node.type,
            name=node.name,
            qualified_name=node.qualified_name,
            module=node.module,
            relative_path=node.relative_path,
            line_number=node.line_number,
            impact_level="Changed",
            min_depth=0,
            reason=_build_reason(node, "Changed", [[step]], changed_reasons),
            dependency_paths=[[step]],
        )

    # 2. Reverse-IMPORT dependant modules (depth 1 -> Direct, depth >= 2 -> Indirect).
    dependant_module_ids: list[str] = []
    for node_id, depth in sorted(import_depths.items()):
        if node_id in affected_by_id:
            continue
        node = nodes_by_id.get(node_id)
        if not node:
            continue
        level: ImpactLevel = "Direct" if depth == 1 else "Indirect"
        paths = import_paths.get(node_id, [])
        affected_by_id[node_id] = AffectedComponent(
            node_id=node.id,
            node_type=node.type,
            name=node.name,
            qualified_name=node.qualified_name,
            module=node.module,
            relative_path=node.relative_path,
            line_number=node.line_number,
            impact_level=level,
            min_depth=depth,
            reason=_build_reason(node, level, paths, changed_reasons),
            dependency_paths=paths,
        )
        dependant_module_ids.append(node_id)

    # 3. Classes, Functions, and Methods defined inside dependant modules (Indirect).
    for mod_id in sorted(dependant_module_ids):
        mod_component = affected_by_id[mod_id]
        mod_paths = mod_component.dependency_paths
        queue_members: deque[tuple[str, int, list[list[DependencyPathStep]]]] = deque(
            [(mod_id, mod_component.min_depth, mod_paths)]
        )
        seen_members: set[str] = {mod_id}

        while queue_members:
            curr_id, curr_depth, curr_paths = queue_members.popleft()
            for child_id, edge in member_adj.get(curr_id, []):
                if child_id in seen_members or child_id in affected_by_id:
                    continue
                seen_members.add(child_id)
                child_node = nodes_by_id.get(child_id)
                if not child_node:
                    continue
                child_step = DependencyPathStep(
                    node_id=child_node.id,
                    qualified_name=child_node.qualified_name,
                    node_type=child_node.type,
                    relationship_from_previous=edge.relationship,
                    line_numbers=list(edge.line_numbers),
                )
                child_paths = [[*path, child_step] for path in curr_paths[:_MAX_PATHS_PER_NODE]]
                child_depth = curr_depth + 1
                affected_by_id[child_id] = AffectedComponent(
                    node_id=child_node.id,
                    node_type=child_node.type,
                    name=child_node.name,
                    qualified_name=child_node.qualified_name,
                    module=child_node.module,
                    relative_path=child_node.relative_path,
                    line_number=child_node.line_number,
                    impact_level="Indirect",
                    min_depth=child_depth,
                    reason=_build_reason(child_node, "Indirect", child_paths, changed_reasons),
                    dependency_paths=child_paths,
                )
                queue_members.append((child_id, child_depth, child_paths))

    level_order = {"Changed": 0, "Direct": 1, "Indirect": 2}
    affected_components = sorted(
        affected_by_id.values(),
        key=lambda item: (level_order[item.impact_level], item.min_depth, item.node_id),
    )

    changed_python_files = [f for f in changed_file_analyses if f.is_python]
    summary = ImpactSummary(
        repository_path=active_scan.summary.repository_path,
        repository_name=active_scan.summary.repository_name,
        total_changed_files=len(changed_file_analyses),
        changed_python_files=len(changed_python_files),
        added_files=sum(1 for f in changed_file_analyses if f.change_type == "added"),
        modified_files=sum(1 for f in changed_file_analyses if f.change_type == "modified"),
        deleted_files=sum(1 for f in changed_file_analyses if f.change_type == "deleted"),
        renamed_files=sum(1 for f in changed_file_analyses if f.change_type == "renamed"),
        changed_symbols=len(all_changed_symbols),
        added_definitions=sum(1 for s in all_changed_symbols if s.change_type == "added"),
        modified_definitions=sum(1 for s in all_changed_symbols if s.change_type == "modified"),
        deleted_definitions=sum(1 for s in all_changed_symbols if s.change_type == "deleted"),
        renamed_definitions=sum(1 for s in all_changed_symbols if s.change_type == "renamed"),
        total_affected_components=len(affected_components),
        changed_component_count=sum(1 for c in affected_components if c.impact_level == "Changed"),
        direct_affected_count=sum(1 for c in affected_components if c.impact_level == "Direct"),
        indirect_affected_count=sum(1 for c in affected_components if c.impact_level == "Indirect"),
        uncertain_case_count=len(uncertain_cases),
    )

    return ImpactAnalysisResult(
        git_info=git_diff.git_info,
        summary=summary,
        changed_files=changed_file_analyses,
        changed_symbols=all_changed_symbols,
        affected_components=affected_components,
        uncertain_cases=uncertain_cases,
        warnings=warnings,
    )
