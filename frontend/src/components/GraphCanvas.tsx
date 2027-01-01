import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  applyNodeChanges,
  useReactFlow,
  type NodeChange,
} from '@xyflow/react';
import {
  buildReactFlowGraph,
  type DependencyFlowEdge,
  type DependencyFlowNode,
} from '../graph/transform';
import type { NodePosition } from '../graph/layout';
import type { DependencyGraphResponse, GraphNodeType } from '../types/graph';
import type { RepositoryScanResponse } from '../types/repository';
import { DependencyNode } from './DependencyNode';
import { GraphToolbar } from './GraphToolbar';

const NODE_TYPES_REGISTRY = {
  dependencyNode: DependencyNode,
};

const MINIMAP_COLORS: Record<GraphNodeType, string> = {
  Module: '#38bdf8',
  Class: '#a78bfa',
  Function: '#60a5fa',
  Method: '#8b5cf6',
};

interface GraphCanvasProps {
  scanResult: RepositoryScanResponse | null;
  isScanning: boolean;
  graphResult: DependencyGraphResponse | null;
  isGeneratingGraph: boolean;
  graphError: string | null;
  visibleTypes: ReadonlySet<GraphNodeType>;
  onToggleType: (type: GraphNodeType) => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  onSelectNode: (nodeId: string | null) => void;
  onSelectEdge: (edgeId: string | null) => void;
  focusMode: boolean;
  onToggleFocusMode: () => void;
  onResetFilters: () => void;
}

function GraphCanvasInner({
  scanResult,
  isScanning,
  graphResult,
  isGeneratingGraph,
  graphError,
  visibleTypes,
  onToggleType,
  searchQuery,
  onSearchChange,
  selectedNodeId,
  selectedEdgeId,
  onSelectNode,
  onSelectEdge,
  focusMode,
  onToggleFocusMode,
  onResetFilters,
}: GraphCanvasProps) {
  const { fitView } = useReactFlow();
  const draggedPositionsRef = useRef<Map<string, NodePosition>>(new Map());
  const [layoutVersion, setLayoutVersion] = useState(0);

  // Reset manual node positions whenever a brand new graph is loaded.
  useEffect(() => {
    draggedPositionsRef.current = new Map();
  }, [graphResult]);

  // Build transformed React Flow nodes & edges.
  const transformed = useMemo(() => {
    if (!graphResult) {
      return null;
    }
    return buildReactFlowGraph(
      graphResult,
      {
        visibleTypes,
        searchQuery,
        selectedNodeId,
        selectedEdgeId,
        focusMode,
      },
      draggedPositionsRef.current,
    );
    // layoutVersion intentionally triggers re-layout when user clicks Reset View.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    graphResult,
    visibleTypes,
    searchQuery,
    selectedNodeId,
    selectedEdgeId,
    focusMode,
    layoutVersion,
  ]);

  const [nodes, setNodes] = useState<DependencyFlowNode[]>([]);
  const [edges, setEdges] = useState<DependencyFlowEdge[]>([]);

  useEffect(() => {
    if (!transformed) {
      setNodes([]);
      setEdges([]);
      return;
    }
    setNodes(transformed.flowNodes);
    setEdges(transformed.flowEdges);
  }, [transformed]);

  // Fit view smoothly when a new graph is loaded, focus mode changes, or view is reset.
  useEffect(() => {
    if (!transformed || transformed.flowNodes.length === 0) {
      return;
    }
    const timer = window.setTimeout(() => {
      void fitView({ padding: 0.18, duration: 220, maxZoom: 1.25 });
    }, 30);
    return () => window.clearTimeout(timer);
  }, [graphResult, focusMode, layoutVersion, fitView, transformed?.flowNodes.length]);

  const handleNodesChange = useCallback((changes: NodeChange<DependencyFlowNode>[]) => {
    setNodes((prev) => {
      const next = applyNodeChanges(changes, prev);
      for (const change of changes) {
        if (change.type === 'position' && change.position) {
          draggedPositionsRef.current.set(change.id, {
            x: change.position.x,
            y: change.position.y,
          });
        }
      }
      return next;
    });
  }, []);

  const handleNodeClick = useCallback(
    (_event: React.MouseEvent, node: DependencyFlowNode) => {
      onSelectNode(node.id);
    },
    [onSelectNode],
  );

  const handleEdgeClick = useCallback(
    (_event: React.MouseEvent, edge: DependencyFlowEdge) => {
      onSelectEdge(edge.id);
    },
    [onSelectEdge],
  );

  const handlePaneClick = useCallback(() => {
    onSelectNode(null);
    onSelectEdge(null);
  }, [onSelectNode, onSelectEdge]);

  const handleClearSelection = useCallback(() => {
    onSelectNode(null);
    onSelectEdge(null);
  }, [onSelectNode, onSelectEdge]);

  const handleResetView = useCallback(() => {
    draggedPositionsRef.current = new Map();
    setLayoutVersion((v) => v + 1);
  }, []);

  const showGraph = Boolean(graphResult && !isScanning && !isGeneratingGraph);
  const hasNodes = Boolean(transformed && transformed.flowNodes.length > 0);
  const isEmptyRepositoryGraph = Boolean(graphResult && graphResult.nodes.length === 0);
  const isFilteredEmpty = Boolean(
    showGraph && !isEmptyRepositoryGraph && transformed && transformed.flowNodes.length === 0,
  );

  let overlayHeading = 'Dependency Graph Canvas';
  let overlayDescription =
    'Scan a local Python repository and generate its dependency graph to explore modules, classes, functions, methods, and import relationships.';

  if (isScanning) {
    overlayHeading = 'Scanning Repository…';
    overlayDescription = 'Discovering Python files and package structure.';
  } else if (isGeneratingGraph) {
    overlayHeading = 'Generating Dependency Graph…';
    overlayDescription = 'Parsing Python AST definitions and resolving internal imports.';
  } else if (graphError) {
    overlayHeading = 'Graph Generation Failed';
    overlayDescription = graphError;
  } else if (isEmptyRepositoryGraph) {
    overlayHeading = 'No Python Graph Nodes Found';
    overlayDescription =
      'This repository contains no discoverable Python modules, classes, functions, or methods.';
  } else if (scanResult && !graphResult) {
    overlayHeading = `${scanResult.summary.repository_name} — ${scanResult.summary.total_files} Python file${
      scanResult.summary.total_files === 1 ? '' : 's'
    } scanned`;
    overlayDescription =
      'Click "Generate Dependency Graph" in the Repository Explorer to visualise code dependencies.';
  }

  return (
    <section className="cs-canvas-stage" aria-label="Dependency graph canvas">
      {showGraph && graphResult && (
        <GraphToolbar
          graphResult={graphResult}
          visibleNodeCount={transformed?.visibleNodes.length ?? 0}
          visibleEdgeCount={transformed?.visibleEdges.length ?? 0}
          visibleTypes={visibleTypes}
          onToggleType={onToggleType}
          searchQuery={searchQuery}
          onSearchChange={onSearchChange}
          hasSelection={Boolean(selectedNodeId || selectedEdgeId)}
          canFocus={Boolean(selectedNodeId)}
          focusMode={focusMode}
          onToggleFocusMode={onToggleFocusMode}
          onClearSelection={handleClearSelection}
          onResetView={handleResetView}
        />
      )}

      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES_REGISTRY}
        onNodesChange={handleNodesChange}
        onNodeClick={handleNodeClick}
        onEdgeClick={handleEdgeClick}
        onPaneClick={handlePaneClick}
        minZoom={0.15}
        maxZoom={2.2}
        nodesConnectable={false}
        elementsSelectable={true}
        proOptions={{ hideAttribution: true }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={24}
          size={1.2}
          color="var(--grid-dot)"
        />
        <Controls showInteractive={false} />
        {hasNodes && (
          <MiniMap
            pannable
            zoomable
            nodeColor={(node) => {
              const flowNode = node as DependencyFlowNode;
              const nodeType = flowNode.data?.graphNode?.type;
              return nodeType ? MINIMAP_COLORS[nodeType] : '#60a5fa';
            }}
            maskColor="rgba(7, 11, 20, 0.72)"
          />
        )}
      </ReactFlow>

      {(!showGraph || isEmptyRepositoryGraph) && (
        <div className="cs-canvas-overlay">
          <div className={`cs-canvas-card ${graphError ? 'cs-canvas-card--error' : ''}`}>
            <h2>{overlayHeading}</h2>
            <p>{overlayDescription}</p>
          </div>
        </div>
      )}

      {isFilteredEmpty && (
        <div className="cs-canvas-overlay cs-canvas-overlay--interactive">
          <div className="cs-canvas-card">
            <h2>No Matching Nodes</h2>
            <p>Current search or node-type filters hide all nodes in this graph.</p>
            <button
              type="button"
              className="cs-button cs-button--compact"
              onClick={onResetFilters}
            >
              Reset Filters
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

export function GraphCanvas(props: GraphCanvasProps) {
  return (
    <ReactFlowProvider>
      <GraphCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
