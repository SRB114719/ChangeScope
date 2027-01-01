import type { GraphNodeType } from './graph';

export type ImpactLevel = 'Changed' | 'Direct' | 'Indirect';

export interface GitMetadata {
  is_git_repository: boolean;
  current_branch: string | null;
  head_commit: string | null;
  has_commits: boolean;
  mode: 'working_tree' | 'ref_range';
  baseline_ref: string | null;
  target_ref: string | null;
}

export interface ChangedLineRange {
  old_start: number;
  old_count: number;
  new_start: number;
  new_count: number;
}

export interface ChangedSymbol {
  relative_path: string;
  module_name: string | null;
  symbol_type: 'Class' | 'Function' | 'Method';
  name: string;
  qualified_name: string;
  previous_qualified_name: string | null;
  change_type: 'added' | 'modified' | 'deleted' | 'renamed';
  matching_certainty: 'certain' | 'uncertain';
  old_line_start: number | null;
  old_line_end: number | null;
  new_line_start: number | null;
  new_line_end: number | null;
  evidence: string;
}

export interface UncertainAnalysisCase {
  relative_path: string;
  symbol_name: string | null;
  category: string;
  message: string;
}

export interface ChangedFileReport {
  relative_path: string;
  previous_path: string | null;
  module_name: string | null;
  change_type: 'added' | 'modified' | 'deleted' | 'renamed';
  is_python: boolean;
  changed_line_ranges: ChangedLineRange[];
  changed_symbols: ChangedSymbol[];
  has_module_level_changes: boolean;
  uncertain_cases: UncertainAnalysisCase[];
}

export interface DependencyPathStep {
  node_id: string;
  qualified_name: string;
  node_type: GraphNodeType;
  relationship_from_previous: string | null;
  line_numbers: number[];
}

export interface AffectedComponent {
  node_id: string;
  node_type: GraphNodeType;
  name: string;
  qualified_name: string;
  module: string;
  relative_path: string;
  line_number: number | null;
  impact_level: ImpactLevel;
  min_depth: number;
  reason: string;
  dependency_paths: DependencyPathStep[][];
}

export interface ImpactSummary {
  repository_path: string;
  repository_name: string;
  total_changed_files: number;
  changed_python_files: number;
  added_files: number;
  modified_files: number;
  deleted_files: number;
  renamed_files: number;
  changed_symbols: number;
  added_definitions: number;
  modified_definitions: number;
  deleted_definitions: number;
  renamed_definitions: number;
  total_affected_components: number;
  changed_component_count: number;
  direct_affected_count: number;
  indirect_affected_count: number;
  uncertain_case_count: number;
}

export interface ImpactAnalysisResponse {
  git_info: GitMetadata;
  summary: ImpactSummary;
  changed_files: ChangedFileReport[];
  changed_symbols: ChangedSymbol[];
  affected_components: AffectedComponent[];
  uncertain_cases: UncertainAnalysisCase[];
  warnings: string[];
}
