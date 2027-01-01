import { useState } from 'react';
import { scanRepository } from '../services/api';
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

  const handleScan = async () => {
    const trimmed = repoPath.trim();
    if (!trimmed) {
      setError('Enter a local repository path to scan.');
      return;
    }

    setIsScanning(true);
    setError(null);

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
        />
        <GraphCanvas scanResult={scanResult} isScanning={isScanning} />
        <InspectorPanel scanResult={scanResult} selectedFile={selectedFile} />
      </main>
    </div>
  );
}
