import type { DependencyGraphResponse, GraphEdge, GraphNode } from '../types/graph';
import type { PythonFileMetadata, RepositoryScanResponse } from '../types/repository';

interface InspectorPanelProps {
  scanResult: RepositoryScanResponse | null;
  selectedFile: PythonFileMetadata | null;
  graphResult: DependencyGraphResponse | null;
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  onSelectNode: (nodeId: string | null) => void;
  onClearSelection: () => void;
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
  selectedNodeId,
  selectedEdgeId,
  onSelectNode,
  onClearSelection,
}: InspectorPanelProps) {
  const nodesById = new Map<string, GraphNode>(
    (graphResult?.nodes ?? []).map((node) => [node.id, node]),
  );

  const selectedNode: GraphNode | null =
    selectedNodeId && graphResult ? (nodesById.get(selectedNodeId) ?? null) : null;

  const selectedEdge: GraphEdge | null =
    selectedEdgeId && graphResult
      ? (graphResult.edges.find((edge) => edge.id === selectedEdgeId) ?? null)
      : null;

  const incomingEdges: GraphEdge[] =
    selectedNode && graphResult
      ? graphResult.edges.filter((edge) => edge.target === selectedNode.id)
      : [];

  const outgoingEdges: GraphEdge[] =
    selectedNode && graphResult
      ? graphResult.edges.filter((edge) => edge.source === selectedNode.id)
      : [];

  return (
    <aside className="cs-panel cs-panel--right" aria-label="Context and analysis">
      <div className="cs-panel-header">
        <h2 className="cs-panel-title">Context &amp; Analysis</h2>
        {(selectedNode || selectedEdge) && (
          <button type="button" className="cs-tool-btn" onClick={onClearSelection}>
            Clear
          </button>
        )}
      </div>
      <div className="cs-panel-body">
        {!scanResult ? (
          <p className="cs-empty-note">
            Scan a repository and generate its dependency graph to inspect modules, classes,
            functions, methods, and code relationships.
          </p>
        ) : selectedNode ? (
          <div className="cs-inspector-sections">
            <section className="cs-inspector-section">
              <div className="cs-inspector-header-row">
                <h3 className="cs-section-heading">Selected Node</h3>
                <span
                  className={`cs-type-badge cs-type-badge--${selectedNode.type.toLowerCase()}`}
                >
                  {selectedNode.type}
                </span>
              </div>
              <dl className="cs-meta-list">
                <div className="cs-meta-row">
                  <dt>Name</dt>
                  <dd className="cs-mono-wrap">{selectedNode.name}</dd>
                </div>
                <div className="cs-meta-row">
                  <dt>Qualified Name</dt>
                  <dd className="cs-mono-wrap">{selectedNode.qualified_name}</dd>
                </div>
                <div className="cs-meta-row">
                  <dt>Source File</dt>
                  <dd className="cs-mono-wrap">{selectedNode.relative_path}</dd>
                </div>
                <div className="cs-meta-row">
                  <dt>Source Line</dt>
                  <dd>{selectedNode.line_number ?? '—'}</dd>
                </div>
                <div className="cs-meta-row">
                  <dt>Module / Package</dt>
                  <dd className="cs-mono-wrap">
                    {selectedNode.module}
                    {selectedNode.package ? ` (${selectedNode.package})` : ' (standalone)'}
                  </dd>
                </div>
              </dl>
            </section>

            <section className="cs-inspector-section">
              <h3 className="cs-section-heading">Relationships</h3>
              <div className="cs-stats-grid cs-stats-grid--two">
                <div className="cs-stat">
                  <span className="cs-stat-value">{incomingEdges.length}</span>
                  <span className="cs-stat-label">Incoming</span>
                </div>
                <div className="cs-stat">
                  <span className="cs-stat-value">{outgoingEdges.length}</span>
                  <span className="cs-stat-label">Outgoing</span>
                </div>
              </div>
            </section>

            <section className="cs-inspector-section">
              <h3 className="cs-section-heading">Incoming Dependencies ({incomingEdges.length})</h3>
              {incomingEdges.length === 0 ? (
                <p className="cs-empty-note">No incoming relationships.</p>
              ) : (
                <ul className="cs-dep-list">
                  {incomingEdges.map((edge) => {
                    const sourceNode = nodesById.get(edge.source);
                    return (
                      <li key={edge.id}>
                        <button
                          type="button"
                          className="cs-dep-item"
                          onClick={() => onSelectNode(edge.source)}
                          title={sourceNode?.qualified_name ?? edge.source}
                        >
                          <span className="cs-dep-name">
                            {sourceNode?.qualified_name ?? edge.source}
                          </span>
                          <span className="cs-dep-rel">{edge.relationship}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className="cs-inspector-section">
              <h3 className="cs-section-heading">Outgoing Dependencies ({outgoingEdges.length})</h3>
              {outgoingEdges.length === 0 ? (
                <p className="cs-empty-note">No outgoing relationships.</p>
              ) : (
                <ul className="cs-dep-list">
                  {outgoingEdges.map((edge) => {
                    const targetNode = nodesById.get(edge.target);
                    return (
                      <li key={edge.id}>
                        <button
                          type="button"
                          className="cs-dep-item"
                          onClick={() => onSelectNode(edge.target)}
                          title={targetNode?.qualified_name ?? edge.target}
                        >
                          <span className="cs-dep-name">
                            {targetNode?.qualified_name ?? edge.target}
                          </span>
                          <span className="cs-dep-rel">{edge.relationship}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        ) : selectedEdge ? (
          <div className="cs-inspector-sections">
            <section className="cs-inspector-section">
              <div className="cs-inspector-header-row">
                <h3 className="cs-section-heading">Selected Relationship</h3>
                <span className="cs-type-badge cs-type-badge--edge">
                  {selectedEdge.relationship}
                </span>
              </div>
              <dl className="cs-meta-list">
                <div className="cs-meta-row">
                  <dt>Source Node</dt>
                  <dd>
                    <button
                      type="button"
                      className="cs-dep-item"
                      onClick={() => onSelectNode(selectedEdge.source)}
                    >
                      <span className="cs-dep-name">
                        {nodesById.get(selectedEdge.source)?.qualified_name ?? selectedEdge.source}
                      </span>
                      <span className="cs-dep-rel">
                        {nodesById.get(selectedEdge.source)?.type ?? 'Node'}
                      </span>
                    </button>
                  </dd>
                </div>
                <div className="cs-meta-row">
                  <dt>Target Node</dt>
                  <dd>
                    <button
                      type="button"
                      className="cs-dep-item"
                      onClick={() => onSelectNode(selectedEdge.target)}
                    >
                      <span className="cs-dep-name">
                        {nodesById.get(selectedEdge.target)?.qualified_name ?? selectedEdge.target}
                      </span>
                      <span className="cs-dep-rel">
                        {nodesById.get(selectedEdge.target)?.type ?? 'Node'}
                      </span>
                    </button>
                  </dd>
                </div>
                {selectedEdge.line_numbers.length > 0 && (
                  <div className="cs-meta-row">
                    <dt>Source Line{selectedEdge.line_numbers.length === 1 ? '' : 's'}</dt>
                    <dd className="cs-mono-wrap">{selectedEdge.line_numbers.join(', ')}</dd>
                  </div>
                )}
                {selectedEdge.imported_names.length > 0 && (
                  <div className="cs-meta-row">
                    <dt>Imported Symbols</dt>
                    <dd className="cs-mono-wrap">{selectedEdge.imported_names.join(', ')}</dd>
                  </div>
                )}
              </dl>
            </section>
          </div>
        ) : (
          <div className="cs-inspector-sections">
            {graphResult ? (
              <section className="cs-inspector-section">
                <h3 className="cs-section-heading">Dependency Graph</h3>
                <p className="cs-empty-note">
                  Select any node or edge on the canvas to inspect its source location and
                  dependencies.
                </p>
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
            ) : null}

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
