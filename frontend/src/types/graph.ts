export type GraphNodeType = 'Module' | 'Class' | 'Function' | 'Method';
export type GraphRelationshipType = 'IMPORTS' | 'DEFINES' | 'CONTAINS';

export interface GraphNode {
  id: string;
  type: GraphNodeType;
  name: string;
  qualified_name: string;
  module: string;
  relative_path: string;
  line_number: number | null;
  package: string | null;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  relationship: GraphRelationshipType;
  line_number: number | null;
  line_numbers: number[];
  imported_names: string[];
}

export interface ExternalImport {
  source_module: string;
  relative_path: string;
  target: string;
  category: 'stdlib' | 'third_party';
  line_number: number;
  raw_statement: string;
}

export interface UnresolvedImport {
  source_module: string;
  relative_path: string;
  target: string;
  reason: string;
  line_number: number;
  raw_statement: string;
}

export interface GraphSummary {
  repository_path: string;
  repository_name: string;
  total_nodes: number;
  total_edges: number;
  module_count: number;
  class_count: number;
  function_count: number;
  method_count: number;
  imports_edge_count: number;
  defines_edge_count: number;
  contains_edge_count: number;
  external_import_count: number;
  unresolved_import_count: number;
  warnings: string[];
}

export interface DependencyGraphResponse {
  summary: GraphSummary;
  nodes: GraphNode[];
  edges: GraphEdge[];
  external_imports: ExternalImport[];
  unresolved_imports: UnresolvedImport[];
}
