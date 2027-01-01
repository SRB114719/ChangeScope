import type { DependencyGraphResponse } from '../types/graph';
import type { PythonFileMetadata, RepositoryScanResponse } from '../types/repository';

interface InspectorPanelProps {
  scanResult: RepositoryScanResponse | null;
  selectedFile: PythonFileMetadata | null;
  graphResult: DependencyGraphResponse | null;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function InspectorPanel({
  scanResult,
  selectedFile,
  graphResult,
}: InspectorPanelProps) {
  return (
    <aside className="cs-panel cs-panel--right" aria-label="Context and analysis">
      <div className="cs-panel-header">
        <h2 className="cs-panel-title">Context &amp; Analysis</h2>
      </div>
      <div className="cs-panel-body">
        {!scanResult ? (
          <p className="cs-empty-note">
            Scan a repository to inspect discovered packages, Python file metadata, and static
            dependency graph statistics.
          </p>
        ) : (
          <div className="cs-inspector-sections">
            {graphResult && (
              <section className="cs-inspector-section">
                <h3 className="cs-section-heading">Dependency Graph</h3>
                <div className="cs-stats-grid cs-stats-grid--two">
                  <div className="cs-stat">
                    <span className="cs-stat-value">{graphResult.summary.module_count}</span>
                    <span className="cs-stat-label">Modules</span>
                  </div>
                  <div className="cs-stat">
                    <span className="cs-stat-value">{graphResult.summary.class_count}</span>
                    <span className="cs-stat-label">Classes</span>
                  </div>
                  <div className="cs-stat">
                    <span className="cs-stat-value">
                      {graphResult.summary.function_count + graphResult.summary.method_count}
                    </span>
                    <span className="cs-stat-label">Funcs &amp; Methods</span>
                  </div>
                  <div className="cs-stat">
                    <span className="cs-stat-value">{graphResult.summary.imports_edge_count}</span>
                    <span className="cs-stat-label">Import Edges</span>
                  </div>
                </div>
                <dl className="cs-meta-list">
                  <div className="cs-meta-row">
                    <dt>Total Nodes / Edges</dt>
                    <dd>
                      {graphResult.summary.total_nodes} nodes · {graphResult.summary.total_edges}{' '}
                      edges
                    </dd>
                  </div>
                  <div className="cs-meta-row">
                    <dt>Relationships</dt>
                    <dd>
                      {graphResult.summary.imports_edge_count} IMPORTS ·{' '}
                      {graphResult.summary.defines_edge_count} DEFINES ·{' '}
                      {graphResult.summary.contains_edge_count} CONTAINS
                    </dd>
                  </div>
                  <div className="cs-meta-row">
                    <dt>External / Unresolved Imports</dt>
                    <dd>
                      {graphResult.summary.external_import_count} external ·{' '}
                      {graphResult.summary.unresolved_import_count} unresolved
                    </dd>
                  </div>
                </dl>
              </section>
            )}

            {graphResult && graphResult.unresolved_imports.length > 0 && (
              <section className="cs-inspector-section">
                <h3 className="cs-section-heading">Unresolved Imports</h3>
                <ul className="cs-warning-list">
                  {graphResult.unresolved_imports.slice(0, 10).map((item) => (
                    <li key={`${item.relative_path}:${item.line_number}:${item.target}`}>
                      <code>{item.target}</code> ({item.relative_path}:{item.line_number}) —{' '}
                      {item.reason}
                    </li>
                  ))}
                </ul>
              </section>
            )}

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

            {(graphResult?.summary.warnings ?? scanResult.summary.warnings).length > 0 && (
              <section className="cs-inspector-section">
                <h3 className="cs-section-heading">Warnings</h3>
                <ul className="cs-warning-list">
                  {(graphResult?.summary.warnings ?? scanResult.summary.warnings).map((warning) => (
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
