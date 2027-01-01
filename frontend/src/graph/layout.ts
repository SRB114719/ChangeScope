import dagre from '@dagrejs/dagre';
import type { GraphEdge, GraphNode } from '../types/graph';

export const NODE_WIDTH = 228;
export const NODE_HEIGHT = 64;

export interface NodePosition {
  x: number;
  y: number;
}

/**
 * Compute a deterministic left-to-right layered layout using Dagre.
 * Handles connected graphs, disconnected components, isolated nodes, and empty graphs.
 */
export function computeDeterministicLayout(
  nodes: GraphNode[],
  edges: GraphEdge[],
): Map<string, NodePosition> {
  const positions = new Map<string, NodePosition>();
  if (nodes.length === 0) {
    return positions;
  }

  const dagreGraph = new dagre.graphlib.Graph({ multigraph: true });
  dagreGraph.setDefaultEdgeLabel(() => ({}));
  dagreGraph.setGraph({
    rankdir: 'LR',
    align: 'UL',
    nodesep: 38,
    ranksep: 92,
    edgesep: 18,
    marginx: 32,
    marginy: 32,
  });

  const sortedNodes = [...nodes].sort((a, b) => a.id.localeCompare(b.id));
  const nodeIds = new Set<string>();

  for (const node of sortedNodes) {
    nodeIds.add(node.id);
    dagreGraph.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  }

  const sortedEdges = [...edges].sort((a, b) => a.id.localeCompare(b.id));
  for (const edge of sortedEdges) {
    if (nodeIds.has(edge.source) && nodeIds.has(edge.target) && edge.source !== edge.target) {
      dagreGraph.setEdge(edge.source, edge.target, {}, edge.id);
    }
  }

  dagre.layout(dagreGraph);

  for (const node of sortedNodes) {
    const layoutNode = dagreGraph.node(node.id);
    if (layoutNode && Number.isFinite(layoutNode.x) && Number.isFinite(layoutNode.y)) {
      positions.set(node.id, {
        x: Math.round(layoutNode.x - NODE_WIDTH / 2),
        y: Math.round(layoutNode.y - NODE_HEIGHT / 2),
      });
    } else {
      positions.set(node.id, { x: 0, y: 0 });
    }
  }

  return positions;
}
