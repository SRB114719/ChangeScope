import { useCallback, useState } from 'react';
import { generateDependencyGraph, scanRepository } from '../services/api';
import type { DependencyGraphResponse, GraphNodeType } from '../types/graph';
import type { PythonFileMetadata, RepositoryScanResponse } from '../types/repository';
import { TopBar } from './TopBar';
import { ExplorerPanel } from './ExplorerPanel';
import { GraphCanvas } from './GraphCanvas';
import { InspectorPanel } from './InspectorPanel';

const ALL_NODE_TYPES: GraphNodeType[] = ['Module', 'Class', 'Function', 'Method'];

export function AppShell() {
  const [repoPath, setRepoPath] = useState('');
  const [scanResult, setScanResult] = useState<RepositoryScanResponse | null>(null);
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [graphResult, setGraphResult] = useState<DependencyGraphResponse | null>(null);
  const [isGeneratingGraph, setIsGeneratingGraph] = useState(false);
  const [graphError, setGraphError] = useState<string | null>(null);

  const [visibleTypes, setVisibleTypes] = useState<Set<GraphNodeType>>(
    () => new Set(ALL_NODE_TYPES),
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [focusMode, setFocusMode] = useState(false);

  const resetGraphViewState = useCallback(() => {
    setVisibleTypes(new Set(ALL_NODE_TYPES));
    setSearchQuery('');
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setFocusMode(false);
  }, []);

  const handleScan = async () => {
    const trimmed = repoPath.trim();
    if (!trimmed) {
      setError('Enter a local repository path to scan.');
      return;
    }

    setIsScanning(true);
    setError(null);
    setGraphResult(null);
    setGraphError(null);
    resetGraphViewState();

    try {
      const result = await scanRepository(trimmed);
      setScanResult(result);
      setSelectedFilePath(result.files[0]?.relative_path ?? null);
    } catch (err) {
      setScanResult(null);
      setSelectedFilePath(null);
      setError(err instanceof Error ? err.message : 'Unable to scan repository.');
    } finally {
      setIsScanning(false);
    }
  };

  const handleGenerateGraph = async () => {
    if (!scanResult) {
      return;
    }

    setIsGeneratingGraph(true);
    setGraphError(null);
    resetGraphViewState();

    try {
      const result = await generateDependencyGraph(scanResult.summary.repository_path);
      setGraphResult(result);
    } catch (err) {
      setGraphResult(null);
      setGraphError(
        err instanceof Error ? err.message : 'Unable to generate dependency graph.',
      );
    } finally {
      setIsGeneratingGraph(false);
    }
  };

  const handleSelectFile = useCallback(
    (relativePath: string) => {
      setSelectedFilePath(relativePath);
      if (graphResult && scanResult) {
        const file = scanResult.files.find((item) => item.relative_path === relativePath);
        if (file) {
          const moduleNodeId = `module:${file.module_name}`;
          const exists = graphResult.nodes.some((node) => node.id === moduleNodeId);
          if (exists) {
            setSelectedNodeId(moduleNodeId);
            setSelectedEdgeId(null);
          }
        }
      }
    },
    [graphResult, scanResult],
  );

  const handleSelectNode = useCallback((nodeId: string | null) => {
    setSelectedNodeId(nodeId);
    setSelectedEdgeId(null);
    if (!nodeId) {
      setFocusMode(false);
    }
  }, []);

  const handleSelectEdge = useCallback((edgeId: string | null) => {
    setSelectedEdgeId(edgeId);
    if (edgeId) {
      setSelectedNodeId(null);
      setFocusMode(false);
    }
  }, []);

  const handleClearSelection = useCallback(() => {
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setFocusMode(false);
  }, []);

  const handleToggleType = useCallback((type: GraphNodeType) => {
    setVisibleTypes((prev) => {
      const next = new Set(prev);
      if (next.has(type)) {
        next.delete(type);
      } else {
        next.add(type);
      }
      return next;
    });
  }, []);

  const handleToggleFocusMode = useCallback(() => {
    setFocusMode((prev) => {
      if (!prev && !selectedNodeId) {
        return false;
      }
      return !prev;
    });
  }, [selectedNodeId]);

  const handleResetFilters = useCallback(() => {
    setVisibleTypes(new Set(ALL_NODE_TYPES));
    setSearchQuery('');
    setFocusMode(false);
  }, []);

  const selectedFile: PythonFileMetadata | null =
    scanResult?.files.find((file) => file.relative_path === selectedFilePath) ?? null;

  return (
    <div className="cs-shell">
      <TopBar repositoryName={scanResult?.summary.repository_name ?? null} />
      <main className="cs-workspace">
        <ExplorerPanel
          repoPath={repoPath}
          onRepoPathChange={setRepoPath}
          onScan={handleScan}
          isScanning={isScanning}
          error={error}
          scanResult={scanResult}
          selectedFilePath={selectedFilePath}
          onSelectFile={handleSelectFile}
          onGenerateGraph={handleGenerateGraph}
          isGeneratingGraph={isGeneratingGraph}
          graphError={graphError}
        />
        <GraphCanvas
          scanResult={scanResult}
          isScanning={isScanning}
          graphResult={graphResult}
          isGeneratingGraph={isGeneratingGraph}
          graphError={graphError}
          visibleTypes={visibleTypes}
          onToggleType={handleToggleType}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          selectedNodeId={selectedNodeId}
          selectedEdgeId={selectedEdgeId}
          onSelectNode={handleSelectNode}
          onSelectEdge={handleSelectEdge}
          focusMode={focusMode}
          onToggleFocusMode={handleToggleFocusMode}
          onResetFilters={handleResetFilters}
        />
        <InspectorPanel
          scanResult={scanResult}
          selectedFile={selectedFile}
          graphResult={graphResult}
          selectedNodeId={selectedNodeId}
          selectedEdgeId={selectedEdgeId}
          onSelectNode={handleSelectNode}
          onClearSelection={handleClearSelection}
        />
      </main>
    </div>
  );
}
