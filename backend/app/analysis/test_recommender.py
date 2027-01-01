from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal

from app.analysis.git_analyzer import GitMetadata
from app.analysis.graph_builder import (
    NodeType,
    build_dependency_graph_from_scan,
    make_module_id,
)
from app.analysis.impact_analyzer import (
    AffectedComponent,
    ImpactLevel,
    analyze_repository_impact,
)
from app.analysis.scanner import ScanConfig, scan_repository
from app.analysis.test_discovery import (
    DiscoveredTest,
    DiscoveredTestFile,
    TestDefinitionType,
    TestFramework,
    discover_tests,
)
from app.analysis.test_mapper import TestCodeMapping, map_tests_to_code

RecommendationCategory = Literal[
    "Directly relevant",
    "Related",
    "Potentially relevant",
]

_CATEGORY_RANK: dict[RecommendationCategory, int] = {
    "Directly relevant": 0,
    "Related": 1,
    "Potentially relevant": 2,
}


@dataclass(frozen=True)
class RecommendedTest:
    """A deduplicated regression test recommendation with explicit evidence."""

    test_id: str
    name: str
    qualified_name: str
    test_type: TestDefinitionType
    framework: TestFramework
    relative_path: str
    line_number: int
    category: RecommendationCategory
    reasons: list[str] = field(default_factory=list)
    associated_changed_components: list[str] = field(default_factory=list)
    associated_affected_components: list[str] = field(default_factory=list)
    associated_node_ids: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class UnmappedComponent:
    """A changed or affected production component with no discovered static test mapping."""

    node_id: str
    node_type: NodeType
    qualified_name: str
    relative_path: str
    line_number: int | None
    impact_level: ImpactLevel
    reason: str


@dataclass(frozen=True)
class TestImpactSummary:
    """Summary statistics for M6 test impact intelligence."""

    repository_path: str
    repository_name: str
    total_test_files: int
    total_tests: int
    total_test_classes: int
    total_test_functions: int
    total_mappings: int
    recommended_test_count: int
    directly_relevant_count: int
    related_count: int
    potentially_relevant_count: int
    unmapped_component_count: int


@dataclass(frozen=True)
class TestImpactResult:
    """Complete structured M6 test impact intelligence report."""

    git_info: GitMetadata
    summary: TestImpactSummary
    test_files: list[DiscoveredTestFile]
    tests: list[DiscoveredTest]
    mappings: list[TestCodeMapping]
    recommended_tests: list[RecommendedTest]
    unmapped_components: list[UnmappedComponent]
    limitations: list[str]
    warnings: list[str]


def _classify_recommendation(
    mapping: TestCodeMapping,
    component: AffectedComponent,
) -> RecommendationCategory:
    """Assign a transparent static recommendation category from evidence type and impact level."""
    if mapping.evidence_strength == "heuristic":
        return "Potentially relevant"

    if mapping.evidence_type == "symbol_reference":
        if component.impact_level in {"Changed", "Direct"}:
            return "Directly relevant"
        return "Related"

    # Module-level import linkage: never overstate as direct symbol-level validation.
    if component.impact_level in {"Changed", "Direct"}:
        return "Related"
    return "Potentially relevant"


def analyze_test_impact(
    raw_path: str,
    base_ref: str | None = None,
    target_ref: str | None = None,
    config: ScanConfig | None = None,
) -> TestImpactResult:
    """
    Combine M2 scanning, M3 dependency graph, M5 Git change impact, and M6 test discovery/mapping
    to recommend targeted regression tests and highlight potential testing gaps.
    """
    scan_result = scan_repository(raw_path, config=config)
    graph_result = build_dependency_graph_from_scan(scan_result)
    impact_result = analyze_repository_impact(
        raw_path,
        base_ref=base_ref,
        target_ref=target_ref,
        config=config,
        scan_result=scan_result,
        graph_result=graph_result,
    )

    discovery = discover_tests(scan_result)
    mapping_result = map_tests_to_code(scan_result, graph_result, discovery)

    tests_by_id: dict[str, DiscoveredTest] = {t.test_id: t for t in discovery.tests}
    test_module_names = mapping_result.test_module_names

    # Index mappings by component_node_id for fast lookup
    mappings_by_component: dict[str, list[TestCodeMapping]] = {}
    for m in mapping_result.mappings:
        mappings_by_component.setdefault(m.component_node_id, []).append(m)

    # Filter M5 affected components to production components (excluding test modules themselves)
    prod_affected: list[AffectedComponent] = [
        comp
        for comp in impact_result.affected_components
        if comp.module not in test_module_names
    ]

    # Mutable accumulator keyed by test_id to guarantee zero duplicate recommendations
    rec_acc: dict[str, dict[str, object]] = {}

    def record_recommendation(
        test: DiscoveredTest,
        category: RecommendationCategory,
        reason: str,
        component: AffectedComponent,
    ) -> None:
        entry = rec_acc.get(test.test_id)
        if entry is None:
            entry = {
                "test": test,
                "category": category,
                "reasons": [],
                "changed": set(),
                "affected": set(),
                "node_ids": set(),
            }
            rec_acc[test.test_id] = entry

        current_cat: RecommendationCategory = entry["category"]  # type: ignore[assignment]
        if _CATEGORY_RANK[category] < _CATEGORY_RANK[current_cat]:
            entry["category"] = category

        reasons: list[str] = entry["reasons"]  # type: ignore[assignment]
        if reason not in reasons:
            reasons.append(reason)

        node_ids: set[str] = entry["node_ids"]  # type: ignore[assignment]
        node_ids.add(component.node_id)

        if component.impact_level == "Changed":
            changed_set: set[str] = entry["changed"]  # type: ignore[assignment]
            changed_set.add(component.qualified_name)
        else:
            affected_set: set[str] = entry["affected"]  # type: ignore[assignment]
            affected_set.add(component.qualified_name)

    unmapped_components: list[UnmappedComponent] = []

    for comp in prod_affected:
        direct_mappings = mappings_by_component.get(comp.node_id, [])

        # For Class/Function/Method components, also check module-level mappings on their enclosing module
        module_fallback_mappings: list[TestCodeMapping] = []
        if comp.node_type != "Module":
            enclosing_mod_id = make_module_id(comp.module)
            module_fallback_mappings = mappings_by_component.get(enclosing_mod_id, [])

        has_any_mapping = bool(direct_mappings or module_fallback_mappings)

        for m in direct_mappings:
            test = tests_by_id.get(m.test_id)
            if not test:
                continue
            category = _classify_recommendation(m, comp)
            reason = (
                f"[{comp.impact_level}] {comp.qualified_name}: {m.evidence}"
            )
            record_recommendation(test, category, reason, comp)

        # If a Class/Function/Method has no direct symbol mapping, associate module-level tests
        # only as Related / Potentially relevant (never overstating direct symbol validation).
        if not direct_mappings and module_fallback_mappings:
            for m in module_fallback_mappings:
                test = tests_by_id.get(m.test_id)
                if not test:
                    continue
                category: RecommendationCategory = (
                    "Potentially relevant"
                    if m.evidence_strength == "heuristic" or comp.impact_level == "Indirect"
                    else "Related"
                )
                reason = (
                    f"[{comp.impact_level}] {comp.qualified_name} (via enclosing module "
                    f"'{comp.module}'): {m.evidence}"
                )
                record_recommendation(test, category, reason, comp)

        if not has_any_mapping:
            unmapped_components.append(
                UnmappedComponent(
                    node_id=comp.node_id,
                    node_type=comp.node_type,
                    qualified_name=comp.qualified_name,
                    relative_path=comp.relative_path,
                    line_number=comp.line_number,
                    impact_level=comp.impact_level,
                    reason=(
                        f"No static test-to-code mapping discovered for {comp.impact_level.lower()} "
                        f"{comp.node_type.lower()} '{comp.qualified_name}'."
                    ),
                )
            )

    recommended_tests: list[RecommendedTest] = []
    for entry in rec_acc.values():
        test: DiscoveredTest = entry["test"]  # type: ignore[assignment]
        category = entry["category"]  # type: ignore[assignment]
        recommended_tests.append(
            RecommendedTest(
                test_id=test.test_id,
                name=test.name,
                qualified_name=test.qualified_name,
                test_type=test.test_type,
                framework=test.framework,
                relative_path=test.relative_path,
                line_number=test.line_number,
                category=category,
                reasons=list(entry["reasons"]),  # type: ignore[arg-type]
                associated_changed_components=sorted(entry["changed"]),  # type: ignore[arg-type]
                associated_affected_components=sorted(entry["affected"]),  # type: ignore[arg-type]
                associated_node_ids=sorted(entry["node_ids"]),  # type: ignore[arg-type]
            )
        )

    recommended_tests.sort(
        key=lambda item: (
            _CATEGORY_RANK[item.category],
            item.relative_path,
            item.line_number,
            item.qualified_name,
        )
    )

    limitations = list(mapping_result.limitations)
    limitations.append(
        "Static AST analysis does not execute tests or measure runtime coverage; dynamic imports, "
        "pytest fixtures, and indirect dependency injection may not be fully captured."
    )
    if not discovery.test_files:
        limitations.append("No Python test files matching pytest or unittest conventions were discovered.")

    # Deduplicate limitations while preserving order
    unique_limitations = list(dict.fromkeys(limitations))

    total_test_classes = sum(len(tf.test_classes) for tf in discovery.test_files)
    total_test_functions = sum(len(tf.test_functions) for tf in discovery.test_files)

    summary = TestImpactSummary(
        repository_path=scan_result.summary.repository_path,
        repository_name=scan_result.summary.repository_name,
        total_test_files=len(discovery.test_files),
        total_tests=len(discovery.tests),
        total_test_classes=total_test_classes,
        total_test_functions=total_test_functions,
        total_mappings=len(mapping_result.mappings),
        recommended_test_count=len(recommended_tests),
        directly_relevant_count=sum(
            1 for r in recommended_tests if r.category == "Directly relevant"
        ),
        related_count=sum(1 for r in recommended_tests if r.category == "Related"),
        potentially_relevant_count=sum(
            1 for r in recommended_tests if r.category == "Potentially relevant"
        ),
        unmapped_component_count=len(unmapped_components),
    )

    return TestImpactResult(
        git_info=impact_result.git_info,
        summary=summary,
        test_files=discovery.test_files,
        tests=discovery.tests,
        mappings=mapping_result.mappings,
        recommended_tests=recommended_tests,
        unmapped_components=unmapped_components,
        limitations=unique_limitations,
        warnings=list(impact_result.warnings),
    )
