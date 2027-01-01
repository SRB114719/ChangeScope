import { MarkerType, type Edge, type Node } from '@xyflow/react';
import type {
  DependencyGraphResponse,
  GraphEdge,
  GraphNode,
  GraphNodeType,
  GraphRelationshipType,
} from '../types/graph';
import { computeDeterministicLayout, type NodePosition } from './layout';

export interface DependencyNodeData extends Record<string, unknown> {
  graphNode: GraphNode;
  isSelected: boolean;
  isNeighbor: boolean;
  isDimmed: boolean;
  incomingCount: number;
  outgoingCount: number;
}

export interface DependencyEdgeData extends Record<string, unknown> {
  graphEdge: GraphEdge;
  isHighlighted: boolean;
  isDimmed: boolean;
}

export type DependencyFlowNode = Node<DependencyNodeData, 'dependencyNode'>;
export type DependencyFlowEdge = Edge<DependencyEdgeData>;

export interface GraphFilterOptions {
  visibleTypes: ReadonlySet<GraphNodeType>;
  searchQuery: string;
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  focusMode: boolean;
}

export interface TransformedGraph {
  flowNodes: DependencyFlowNode[];
  flowEdges: DependencyFlowEdge[];
  visibleNodes: GraphNode[];
  visibleEdges: GraphEdge[];
  layoutPositions: Map<string, NodePosition>;
}

const EDGE_STYLE_BY_RELATIONSHIP: Record<
  GraphRelationshipType,
  { stroke: string; highlightStroke: string; strokeDasharray?: string; strokeWidth: number }
> = {
  IMPORTS: {
    stroke: '#3b82b6',
    highlightStroke: '#38bdf8',
    strokeWidth: 1.6,
  },
  DEFINES: {
    stroke: '#645c9e',
    highlightStroke: '#a78bfa',
    strokeDasharray: '5 4',
    strokeWidth: 1.35,
  },
  CONTAINS: {
    stroke: '#4e5d7e',
    highlightStroke: '#8b5cf6',
    strokeDasharray: '2 3',
    strokeWidth: 1.25,
  },
};

export function filterBackendGraph(
  graph: DependencyGraphResponse,
  options: GraphFilterOptions,
): { visibleNodes: GraphNode[]; visibleEdges: GraphEdge[] } {
  const normalizedQuery = options.searchQuery.trim().toLowerCase();

  // Step 1: Apply node-type filter and search filter.
  let candidateNodes = graph.nodes.filter((node) => {
    if (!options.visibleTypes.has(node.type)) {
      return false;
    }
    if (!normalizedQuery) {
      return true;
    }
    return (
      node.name.toLowerCase().includes(normalizedQuery) ||
      node.qualified_name.toLowerCase().includes(normalizedQuery)
    );
  });

  // Step 2: If focus mode is enabled with an active node selection, narrow to selected + 1-hop neighbours.
  if (options.focusMode && options.selectedNodeId) {
    const selectedId = options.selectedNodeId;
    const neighborIds = new Set<string>([selectedId]);
    for (const edge of graph.edges) {
      if (edge.source === selectedId) {
        neighborIds.add(edge.target);
      } else if (edge.target === selectedId) {
        neighborIds.add(edge.source);
      }
    }

    const candidateById = new Map(candidateNodes.map((n) => [n.id, n]));
    const focusedNodes: GraphNode[] = [];

    for (const node of graph.nodes) {
      if (!neighborIds.has(node.id)) {
        continue;
      }
      if (node.id === selectedId || candidateById.has(node.id)) {
        focusedNodes.push(node);
      }
    }
    candidateNodes = focusedNodes;
  }

  const visibleNodeIds = new Set(candidateNodes.map((node) => node.id));
  const visibleEdges = graph.edges.filter(
    (edge) => visibleNodeIds.has(edge.source) && visibleNodeIds.has(edge.target),
  );

  return { visibleNodes: candidateNodes, visibleEdges };
}

export function buildReactFlowGraph(
  graph: DependencyGraphResponse,
  options: GraphFilterOptions,
  existingPositions?: Map<string, NodePosition>,
): TransformedGraph {
  const { visibleNodes, visibleEdges } = filterBackendGraph(graph, options);

  // Compute incoming/outgoing counts across the full graph for accurate node badges.
  const incomingCounts = new Map<string, number>();
  const outgoingCounts = new Map<string, number>();
  for (const edge of graph.edges) {
    outgoingCounts.set(edge.source, (outgoingCounts.get(edge.source) ?? 0) + 1);
    incomingCounts.set(edge.target, (incomingCounts.get(edge.target) ?? 0) + 1);
  }

  // Determine highlight sets based on current node or edge selection.
  const highlightedNodeIds = new Set<string>();
  const highlightedEdgeIds = new Set<string>();
  const hasSelection = Boolean(options.selectedNodeId || options.selectedEdgeId);

  if (options.selectedNodeId) {
    highlightedNodeIds.add(options.selectedNodeId);
    for (const edge of visibleEdges) {
      if (edge.source === options.selectedNodeId || edge.target === options.selectedNodeId) {
        highlightedEdgeIds.add(edge.id);
        highlightedNodeIds.add(edge.source);
        highlightedNodeIds.add(edge.target);
      }
    }
  } else if (options.selectedEdgeId) {
    const activeEdge = visibleEdges.find((edge) => edge.id === options.selectedEdgeId);
    if (activeEdge) {
      highlightedEdgeIds.add(activeEdge.id);
      highlightedNodeIds.add(activeEdge.source);
      highlightedNodeIds.add(activeEdge.target);
    }
  }

  const computedLayout = computeDeterministicLayout(visibleNodes, visibleEdges);

  const flowNodes: DependencyFlowNode[] = visibleNodes.map((node) => {
    const isSelected = node.id === options.selectedNodeId;
    const isNeighbor = !isSelected && highlightedNodeIds.has(node.id);
    const isDimmed = hasSelection && !highlightedNodeIds.has(node.id);
    const position = existingPositions?.get(node.id) ?? computedLayout.get(node.id) ?? { x: 0, y: 0 };

    return {
      id: node.id,
      type: 'dependencyNode',
      position,
      selected: isSelected,
      data: {
        graphNode: node,
        isSelected,
        isNeighbor,
        isDimmed,
        incomingCount: incomingCounts.get(node.id) ?? 0,
        outgoingCount: outgoingCounts.get(node.id) ?? 0,
      },
    };
  });

  const flowEdges: DependencyFlowEdge[] = visibleEdges.map((edge) => {
    const isHighlighted = highlightedEdgeIds.has(edge.id);
    const isDimmed = hasSelection && !isHighlighted;
    const styleConfig = EDGE_STYLE_BY_RELATIONSHIP[edge.relationship];
    const stroke = isHighlighted ? styleConfig.highlightStroke : styleConfig.stroke;

    return {
      id: edge.id,
      source: edge.source,
      target: edge.target,
      type: 'smoothstep',
      selected: edge.id === options.selectedEdgeId,
      animated: isHighlighted && edge.relationship === 'IMPORTS',
      zIndex: isHighlighted ? 10 : 1,
      style: {
        stroke,
        strokeWidth: isHighlighted ? styleConfig.strokeWidth + 0.8 : styleConfig.strokeWidth,
        strokeDasharray: styleConfig.strokeDasharray,
        opacity: isDimmed ? 0.16 : isHighlighted ? 1 : 0.72,
        transition: 'opacity 140ms ease, stroke 140ms ease',
      },
      markerEnd: {
        type: MarkerType.ArrowClosed,
        width: 14,
        height: 14,
        color: stroke,
      },
      data: {
        graphEdge: edge,
        isHighlighted,
        isDimmed,
      },
    };
  });

  return {
    flowNodes,
    flowEdges,
    visibleNodes,
    visibleEdges,
    layoutPositions: computedLayout,
  };
}
