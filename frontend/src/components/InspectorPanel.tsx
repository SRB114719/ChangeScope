import type { PythonFileMetadata, RepositoryScanResponse } from '../types/repository';

interface InspectorPanelProps {
  scanResult: RepositoryScanResponse | null;
  selectedFile: PythonFileMetadata | null;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function InspectorPanel({ scanResult, selectedFile }: InspectorPanelProps) {
  return (
    <aside className="cs-panel cs-panel--right" aria-label="Context and analysis">
      <div className="cs-panel-header">
        <h2 className="cs-panel-title">Context &amp; Analysis</h2>
      </div>
      <div className="cs-panel-body">
        {!scanResult ? (
          <p className="cs-empty-note">
            Scan a repository to inspect discovered packages and Python file metadata. Dependency
            and change-impact analysis will be added in future milestones.
          </p>
        ) : (
          <div className="cs-inspector-sections">
            <section className="cs-inspector-section">
              <h3 className="cs-section-heading">Repository Summary</h3>
              <dl className="cs-meta-list">
                <div className="cs-meta-row">
                  <dt>Root</dt>
                  <dd className="cs-mono-wrap">{scanResult.summary.repository_path}</dd>
                </div>
                <div className="cs-meta-row">
                  <dt>Total Size</dt>
                  <dd>{formatBytes(scanResult.summary.total_size_bytes)}</dd>
                </div>
                <div className="cs-meta-row">
                  <dt>Packages</dt>
                  <dd>
                    {scanResult.summary.packages.length > 0
                      ? scanResult.summary.packages.join(', ')
                      : 'None'}
                  </dd>
                </div>
              </dl>
            </section>

            {selectedFile && (
              <section className="cs-inspector-section">
                <h3 className="cs-section-heading">Selected File</h3>
                <dl className="cs-meta-list">
                  <div className="cs-meta-row">
                    <dt>Path</dt>
                    <dd className="cs-mono-wrap">{selectedFile.relative_path}</dd>
                  </div>
                  <div className="cs-meta-row">
                    <dt>Module</dt>
                    <dd className="cs-mono-wrap">{selectedFile.module_name}</dd>
                  </div>
                  <div className="cs-meta-row">
                    <dt>Package</dt>
                    <dd className="cs-mono-wrap">{selectedFile.package ?? 'Standalone'}</dd>
                  </div>
                  <div className="cs-meta-row">
                    <dt>Lines</dt>
                    <dd>{selectedFile.line_count}</dd>
                  </div>
                  <div className="cs-meta-row">
                    <dt>Size</dt>
                    <dd>{formatBytes(selectedFile.size_bytes)}</dd>
                  </div>
                </dl>
              </section>
            )}

            {scanResult.summary.warnings.length > 0 && (
              <section className="cs-inspector-section">
                <h3 className="cs-section-heading">Warnings</h3>
                <ul className="cs-warning-list">
                  {scanResult.summary.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
