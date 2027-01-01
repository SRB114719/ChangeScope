import { useCallback, useState } from 'react';
import {
  analyzeRepositoryImpact,
  analyzeTestImpact,
  generateDependencyGraph,
  scanRepository,
} from '../services/api';
import type { DependencyGraphResponse, GraphNodeType } from '../types/graph';
import type { ImpactAnalysisResponse } from '../types/impact';
import type { PythonFileMetadata, RepositoryScanResponse } from '../types/repository';
import type { TestImpactResponse } from '../types/testImpact';
import { TopBar } from './TopBar';
import { ExplorerPanel } from './ExplorerPanel';
import { GraphCanvas } from './GraphCanvas';
import { InspectorPanel, type InspectorTab } from './InspectorPanel';

const ALL_NODE_TYPES: GraphNodeType[] = ['Module', 'Class', 'Function', 'Method'];

export function AppShell() {
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('overview');

  const [repoPath, setRepoPath] = useState('');
  const [scanResult, setScanResult] = useState<RepositoryScanResponse | null>(null);
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [graphResult, setGraphResult] = useState<DependencyGraphResponse | null>(null);
  const [isGeneratingGraph, setIsGeneratingGraph] = useState(false);
  const [graphError, setGraphError] = useState<string | null>(null);

  const [baseRef, setBaseRef] = useState('');
  const [targetRef, setTargetRef] = useState('');
  const [impactResult, setImpactResult] = useState<ImpactAnalysisResponse | null>(null);
  const [isAnalyzingImpact, setIsAnalyzingImpact] = useState(false);
  const [impactError, setImpactError] = useState<string | null>(null);

  const [testImpactResult, setTestImpactResult] = useState<TestImpactResponse | null>(null);
  const [isAnalyzingTests, setIsAnalyzingTests] = useState(false);
  const [testImpactError, setTestImpactError] = useState<string | null>(null);
  const [selectedTestId, setSelectedTestId] = useState<string | null>(null);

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
    setSelectedTestId(null);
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
    setImpactResult(null);
    setImpactError(null);
    setTestImpactResult(null);
    setTestImpactError(null);
    resetGraphViewState();

    try {
      const result = await scanRepository(trimmed);
      setScanResult(result);
      setSelectedFilePath(result.files[0]?.relative_path ?? null);
      setInspectorTab('overview');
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

  const handleAnalyzeImpact = async () => {
    if (!scanResult) {
      return;
    }

    setIsAnalyzingImpact(true);
    setImpactError(null);

    try {
      const targetPath = scanResult.summary.repository_path;
      const [impact, graph] = await Promise.all([
        analyzeRepositoryImpact(targetPath, baseRef, targetRef),
        graphResult ? Promise.resolve(graphResult) : generateDependencyGraph(targetPath),
      ]);
      if (!graphResult) {
        setGraphResult(graph);
      }
      setImpactResult(impact);
      setSelectedNodeId(null);
      setSelectedEdgeId(null);
      setSelectedTestId(null);
      setFocusMode(false);
      setInspectorTab('impact');
    } catch (err) {
      setImpactResult(null);
      setImpactError(
        err instanceof Error ? err.message : 'Unable to run Git change impact analysis.',
      );
    } finally {
      setIsAnalyzingImpact(false);
    }
  };

  const handleAnalyzeTestImpact = async () => {
    if (!scanResult) {
      return;
    }

    setIsAnalyzingTests(true);
    setTestImpactError(null);

    try {
      const targetPath = scanResult.summary.repository_path;
      const [testImpact, impact, graph] = await Promise.all([
        analyzeTestImpact(targetPath, baseRef, targetRef),
        impactResult
          ? Promise.resolve(impactResult)
          : analyzeRepositoryImpact(targetPath, baseRef, targetRef),
        graphResult ? Promise.resolve(graphResult) : generateDependencyGraph(targetPath),
      ]);
      if (!graphResult) {
        setGraphResult(graph);
      }
      if (!impactResult) {
        setImpactResult(impact);
      }
      setTestImpactResult(testImpact);
      setSelectedNodeId(null);
      setSelectedEdgeId(null);
      setSelectedTestId(null);
      setFocusMode(false);
      setInspectorTab('tests');
    } catch (err) {
      setTestImpactResult(null);
      setTestImpactError(
        err instanceof Error ? err.message : 'Unable to run test impact analysis.',
      );
    } finally {
      setIsAnalyzingTests(false);
    }
  };

  const handleClearImpact = useCallback(() => {
    setImpactResult(null);
    setImpactError(null);
    setTestImpactResult(null);
    setTestImpactError(null);
    setSelectedTestId(null);
  }, []);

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
            setSelectedTestId(null);
          }
        }
      }
      setInspectorTab('overview');
    },
    [graphResult, scanResult],
  );

  const handleSelectNode = useCallback((nodeId: string | null) => {
    setSelectedNodeId(nodeId);
    setSelectedEdgeId(null);
    setSelectedTestId(null);
    if (!nodeId) {
      setFocusMode(false);
    }
  }, []);

  const handleSelectAffectedNode = useCallback((nodeId: string) => {
    setSelectedNodeId(nodeId);
    setSelectedEdgeId(null);
    setSelectedTestId(null);
    setInspectorTab('impact');
    setRightCollapsed(false);
  }, []);

  const handleSelectGapNode = useCallback((nodeId: string) => {
    setSelectedNodeId(nodeId);
    setSelectedEdgeId(null);
    setSelectedTestId(null);
    setInspectorTab('tests');
    setRightCollapsed(false);
  }, []);

  const handleSelectEdge = useCallback((edgeId: string | null) => {
    setSelectedEdgeId(edgeId);
    if (edgeId) {
      setSelectedNodeId(null);
      setSelectedTestId(null);
      setFocusMode(false);
      setInspectorTab('dependencies');
    }
  }, []);

  const handleSelectTest = useCallback((testId: string | null) => {
    setSelectedTestId(testId);
    if (testId) {
      setSelectedEdgeId(null);
      setInspectorTab('tests');
      setRightCollapsed(false);
    }
  }, []);

  const handleClearSelection = useCallback(() => {
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setSelectedTestId(null);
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

  const workspaceClassName = [
    'cs-workspace',
    leftCollapsed ? 'cs-workspace--left-collapsed' : '',
    rightCollapsed ? 'cs-workspace--right-collapsed' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="cs-shell">
      <TopBar
        repositoryName={scanResult?.summary.repository_name ?? null}
        leftCollapsed={leftCollapsed}
        rightCollapsed={rightCollapsed}
        onToggleLeft={() => setLeftCollapsed((prev) => !prev)}
        onToggleRight={() => setRightCollapsed((prev) => !prev)}
      />
      <main className={workspaceClassName}>
        <ExplorerPanel
          isCollapsed={leftCollapsed}
          onCollapse={() => setLeftCollapsed(true)}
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
          baseRef={baseRef}
          targetRef={targetRef}
          onBaseRefChange={setBaseRef}
          onTargetRefChange={setTargetRef}
          onAnalyzeImpact={handleAnalyzeImpact}
          onClearImpact={handleClearImpact}
          isAnalyzingImpact={isAnalyzingImpact}
          impactError={impactError}
          impactResult={impactResult}
          onAnalyzeTestImpact={handleAnalyzeTestImpact}
          isAnalyzingTests={isAnalyzingTests}
          testImpactError={testImpactError}
          testImpactResult={testImpactResult}
          selectedTestId={selectedTestId}
          onSelectTest={handleSelectTest}
          selectedNodeId={selectedNodeId}
          onSelectAffectedNode={handleSelectAffectedNode}
          onSelectGapNode={handleSelectGapNode}
        />
        <GraphCanvas
          scanResult={scanResult}
          isScanning={isScanning}
          graphResult={graphResult}
          isGeneratingGraph={isGeneratingGraph}
          graphError={graphError}
          impactResult={impactResult}
          isAnalyzingImpact={isAnalyzingImpact}
          onClearImpact={handleClearImpact}
          testImpactResult={testImpactResult}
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
          leftCollapsed={leftCollapsed}
          rightCollapsed={rightCollapsed}
        />
        <InspectorPanel
          isCollapsed={rightCollapsed}
          onCollapse={() => setRightCollapsed(true)}
          activeTab={inspectorTab}
          onTabChange={setInspectorTab}
          scanResult={scanResult}
          selectedFile={selectedFile}
          graphResult={graphResult}
          impactResult={impactResult}
          testImpactResult={testImpactResult}
          selectedNodeId={selectedNodeId}
          selectedEdgeId={selectedEdgeId}
          selectedTestId={selectedTestId}
          onSelectNode={handleSelectNode}
          onSelectTest={handleSelectTest}
          onClearSelection={handleClearSelection}
        />
      </main>
    </div>
  );
}
