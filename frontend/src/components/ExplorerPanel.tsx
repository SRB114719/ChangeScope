import type { FormEvent } from 'react';
import type { RepositoryScanResponse } from '../types/repository';

interface ExplorerPanelProps {
  repoPath: string;
  onRepoPathChange: (value: string) => void;
  onScan: () => void;
  isScanning: boolean;
  error: string | null;
  scanResult: RepositoryScanResponse | null;
  selectedFilePath: string | null;
  onSelectFile: (relativePath: string) => void;
  onGenerateGraph: () => void;
  isGeneratingGraph: boolean;
  graphError: string | null;
}

export function ExplorerPanel({
  repoPath,
  onRepoPathChange,
  onScan,
  isScanning,
  error,
  scanResult,
  selectedFilePath,
  onSelectFile,
  onGenerateGraph,
  isGeneratingGraph,
  graphError,
}: ExplorerPanelProps) {
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onScan();
  };

  return (
    <aside className="cs-panel cs-panel--left" aria-label="Repository explorer">
      <div className="cs-panel-header">
        <h2 className="cs-panel-title">Repository Explorer</h2>
      </div>
      <div className="cs-panel-body">
        <form className="cs-scan-form" onSubmit={handleSubmit}>
          <label className="cs-field-label" htmlFor="repo-path-input">
            Local Repository Path
          </label>
          <input
            id="repo-path-input"
            type="text"
            className="cs-input"
            placeholder="C:\path\to\python-repo"
            value={repoPath}
            onChange={(event) => onRepoPathChange(event.target.value)}
            disabled={isScanning || isGeneratingGraph}
          />
          <button
            type="submit"
            className="cs-button"
            disabled={isScanning || isGeneratingGraph}
          >
            {isScanning ? 'Scanning…' : 'Scan Repository'}
          </button>
        </form>

        {error && (
          <div className="cs-alert cs-alert--error" role="alert">
            {error}
          </div>
        )}

        {isScanning && (
          <p className="cs-status-note">Discovering Python packages and modules…</p>
        )}

        {!isScanning && scanResult && (
          <div className="cs-explorer-results">
            <button
              type="button"
              className="cs-button cs-button--secondary"
              onClick={onGenerateGraph}
              disabled={isGeneratingGraph}
            >
              {isGeneratingGraph ? 'Generating Graph…' : 'Generate Dependency Graph'}
            </button>

            {graphError && (
              <div className="cs-alert cs-alert--error" role="alert">
                {graphError}
              </div>
            )}

            <div className="cs-stats-grid">
              <div className="cs-stat">
                <span className="cs-stat-value">{scanResult.summary.total_files}</span>
                <span className="cs-stat-label">Files</span>
              </div>
              <div className="cs-stat">
                <span className="cs-stat-value">{scanResult.summary.total_packages}</span>
                <span className="cs-stat-label">Packages</span>
              </div>
              <div className="cs-stat">
                <span className="cs-stat-value">{scanResult.summary.total_lines}</span>
                <span className="cs-stat-label">Lines</span>
              </div>
            </div>

            {scanResult.files.length === 0 ? (
              <p className="cs-empty-note">No Python source files were found in this repository.</p>
            ) : (
              <ul className="cs-file-list" aria-label="Discovered Python files">
                {scanResult.files.map((file) => {
                  const isSelected = file.relative_path === selectedFilePath;
                  return (
                    <li key={file.relative_path}>
                      <button
                        type="button"
                        className={`cs-file-item ${isSelected ? 'cs-file-item--selected' : ''}`}
                        onClick={() => onSelectFile(file.relative_path)}
                      >
                        <span className="cs-file-path">{file.relative_path}</span>
                        <span className="cs-file-meta">
                          {file.module_name} · {file.line_count} lines
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {!isScanning && !scanResult && !error && (
          <p className="cs-empty-note">
            Enter a local Python repository path above to discover its packages, modules, and file
            metadata.
          </p>
        )}
      </div>
    </aside>
  );
}
