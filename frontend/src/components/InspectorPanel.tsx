import type { DependencyGraphResponse, GraphEdge, GraphNode } from '../types/graph';
import type { AffectedComponent, ImpactAnalysisResponse } from '../types/impact';
import type { PythonFileMetadata, RepositoryScanResponse } from '../types/repository';

interface InspectorPanelProps {
  scanResult: RepositoryScanResponse | null;
  selectedFile: PythonFileMetadata | null;
  graphResult: DependencyGraphResponse | null;
  impactResult: ImpactAnalysisResponse | null;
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
  impactResult,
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

  const selectedImpact: AffectedComponent | null =
    selectedNodeId && impactResult
      ? (impactResult.affected_components.find((c) => c.node_id === selectedNodeId) ?? null)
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
            Scan a repository, generate its dependency graph, and run Git change impact analysis to
            inspect affected components and dependency paths.
          </p>
        ) : selectedNode ? (
          <div className="cs-inspector-sections">
            {selectedImpact && (
              <section className="cs-inspector-section">
                <div className="cs-inspector-header-row">
                  <h3 className="cs-section-heading">Impact Analysis</h3>
                  <span
                    className={`cs-impact-tag cs-impact-tag--${selectedImpact.impact_level.toLowerCase()}`}
                  >
                    {selectedImpact.impact_level}
                  </span>
                </div>
                <p className="cs-impact-reason">{selectedImpact.reason}</p>

                {selectedImpact.dependency_paths.length > 0 && (
                  <div className="cs-paths-block">
                    <span className="cs-field-label">
                      Dependency Path{selectedImpact.dependency_paths.length === 1 ? '' : 's'}
                    </span>
                    <div className="cs-path-list">
                      {selectedImpact.dependency_paths.map((path, idx) => (
                        <div key={idx} className="cs-path-chain">
                          {path.map((step, stepIdx) => (
                            <span key={`${step.node_id}-${stepIdx}`} className="cs-path-step">
                              {stepIdx > 0 && (
                                <span className="cs-path-arrow">
                                  {' '}
                                  —{step.relationship_from_previous ?? 'DEP'}→{' '}
                                </span>
                              )}
                              <button
                                type="button"
                                className="cs-path-node-btn"
                                onClick={() => onSelectNode(step.node_id)}
                              >
                                {step.qualified_name}
                              </button>
                            </span>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}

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
            {impactResult && (
              <section className="cs-inspector-section">
                <h3 className="cs-section-heading">Git Change Impact Report</h3>
                <dl className="cs-meta-list">
                  <div className="cs-meta-row">
                    <dt>Git Revision</dt>
                    <dd className="cs-mono-wrap">
                      {impactResult.git_info.current_branch ?? 'detached'} ·{' '}
                      {impactResult.git_info.baseline_ref ?? 'none'} →{' '}
                      {impactResult.git_info.target_ref ?? 'WORKING_TREE'}
                    </dd>
                  </div>
                  <div className="cs-meta-row">
                    <dt>Changed Files</dt>
                    <dd>
                      {impactResult.summary.changed_python_files} Python /{' '}
                      {impactResult.summary.total_changed_files} total (
                      {impactResult.summary.added_files} added, {impactResult.summary.modified_files}{' '}
                      mod, {impactResult.summary.deleted_files} del,{' '}
                      {impactResult.summary.renamed_files} ren)
                    </dd>
                  </div>
                  <div className="cs-meta-row">
                    <dt>Changed Definitions</dt>
                    <dd>
                      {impactResult.summary.changed_symbols} total (
                      {impactResult.summary.added_definitions} added,{' '}
                      {impactResult.summary.modified_definitions} mod,{' '}
                      {impactResult.summary.deleted_definitions} del)
                    </dd>
                  </div>
                </dl>

                {impactResult.uncertain_cases.length > 0 && (
                  <div className="cs-paths-block">
                    <span className="cs-field-label">
                      Uncertain Analysis Cases ({impactResult.uncertain_cases.length})
                    </span>
                    <ul className="cs-warning-list">
                      {impactResult.uncertain_cases.slice(0, 8).map((item, idx) => (
                        <li key={`${item.relative_path}-${item.category}-${idx}`}>
                          <code>{item.relative_path}</code>: {item.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>
            )}

            {graphResult ? (
              <section className="cs-inspector-section">
                <h3 className="cs-section-heading">Dependency Graph</h3>
                <p className="cs-empty-note">
                  Select any node or edge on the canvas to inspect its source location,
                  dependencies, and impact path.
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
              </section>
            ) : null}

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
                    <dt>Lines / Size</dt>
                    <dd>
                      {selectedFile.line_count} lines · {formatBytes(selectedFile.size_bytes)}
                    </dd>
                  </div>
                </dl>
              </section>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
