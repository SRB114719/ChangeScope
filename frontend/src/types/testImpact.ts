import type { GraphNodeType } from './graph';
import type { GitMetadata, ImpactLevel } from './impact';

export type RecommendationCategory =
  | 'Directly relevant'
  | 'Related'
  | 'Potentially relevant';

export interface DiscoveredTestFile {
  relative_path: string;
  module_name: string;
  test_count: number;
  test_classes: string[];
  test_functions: string[];
  parse_error: string | null;
}

export interface DiscoveredTest {
  test_id: string;
  name: string;
  qualified_name: string;
  test_type: 'function' | 'method';
  framework: 'pytest' | 'unittest';
  class_name: string | null;
  module_name: string;
  relative_path: string;
  line_number: number;
}

export interface TestCodeMapping {
  test_id: string;
  test_qualified_name: string;
  test_relative_path: string;
  test_line_number: number;
  component_node_id: string;
  component_type: GraphNodeType;
  component_qualified_name: string;
  component_relative_path: string;
  evidence_type: 'symbol_reference' | 'module_import' | 'naming_heuristic';
  evidence_strength: 'direct' | 'module' | 'heuristic';
  evidence: string;
}

export interface RecommendedTest {
  test_id: string;
  name: string;
  qualified_name: string;
  test_type: 'function' | 'method';
  framework: 'pytest' | 'unittest';
  relative_path: string;
  line_number: number;
  category: RecommendationCategory;
  reasons: string[];
  associated_changed_components: string[];
  associated_affected_components: string[];
  associated_node_ids: string[];
}

export interface UnmappedComponent {
  node_id: string;
  node_type: GraphNodeType;
  qualified_name: string;
  relative_path: string;
  line_number: number | null;
  impact_level: ImpactLevel;
  reason: string;
}

export interface TestImpactSummary {
  repository_path: string;
  repository_name: string;
  total_test_files: number;
  total_tests: number;
  total_test_classes: number;
  total_test_functions: number;
  total_mappings: number;
  recommended_test_count: number;
  directly_relevant_count: number;
  related_count: number;
  potentially_relevant_count: number;
  unmapped_component_count: number;
}

export interface TestImpactResponse {
  git_info: GitMetadata;
  summary: TestImpactSummary;
  test_files: DiscoveredTestFile[];
  tests: DiscoveredTest[];
  mappings: TestCodeMapping[];
  recommended_tests: RecommendedTest[];
  unmapped_components: UnmappedComponent[];
  limitations: string[];
  warnings: string[];
}
