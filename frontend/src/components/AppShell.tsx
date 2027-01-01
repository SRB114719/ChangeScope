import { useState } from 'react';
import { generateDependencyGraph, scanRepository } from '../services/api';
import type { DependencyGraphResponse } from '../types/graph';
import type { PythonFileMetadata, RepositoryScanResponse } from '../types/repository';
import { TopBar } from './TopBar';
import { ExplorerPanel } from './ExplorerPanel';
import { GraphCanvas } from './GraphCanvas';
import { InspectorPanel } from './InspectorPanel';

export function AppShell() {
  const [repoPath, setRepoPath] = useState('');
  const [scanResult, setScanResult] = useState<RepositoryScanResponse | null>(null);
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [graphResult, setGraphResult] = useState<DependencyGraphResponse | null>(null);
  const [isGeneratingGraph, setIsGeneratingGraph] = useState(false);
  const [graphError, setGraphError] = useState<string | null>(null);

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
          onSelectFile={setSelectedFilePath}
          onGenerateGraph={handleGenerateGraph}
          isGeneratingGraph={isGeneratingGraph}
          graphError={graphError}
        />
        <GraphCanvas
          scanResult={scanResult}
          isScanning={isScanning}
          graphResult={graphResult}
          isGeneratingGraph={isGeneratingGraph}
        />
        <InspectorPanel
          scanResult={scanResult}
          selectedFile={selectedFile}
          graphResult={graphResult}
        />
      </main>
    </div>
  );
}
