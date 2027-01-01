import type { DependencyGraphResponse, GraphEdge, GraphNode } from '../types/graph';
import type { AffectedComponent, ImpactAnalysisResponse } from '../types/impact';
import type { PythonFileMetadata, RepositoryScanResponse } from '../types/repository';
import type {
  RecommendationCategory,
  RecommendedTest,
  TestImpactResponse,
} from '../types/testImpact';

interface InspectorPanelProps {
  scanResult: RepositoryScanResponse | null;
  selectedFile: PythonFileMetadata | null;
  graphResult: DependencyGraphResponse | null;
  impactResult: ImpactAnalysisResponse | null;
  testImpactResult: TestImpactResponse | null;
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  selectedTestId: string | null;
  onSelectNode: (nodeId: string | null) => void;
  onSelectTest: (testId: string | null) => void;
  onClearSelection: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function categoryBadgeClass(category: RecommendationCategory): string {
  if (category === 'Directly relevant') {
    return 'cs-rec-tag--direct';
  }
  if (category === 'Related') {
    return 'cs-rec-tag--related';
  }
  return 'cs-rec-tag--potential';
}

export function InspectorPanel({
  scanResult,
  selectedFile,
  graphResult,
  impactResult,
  testImpactResult,
  selectedNodeId,
  selectedEdgeId,
  selectedTestId,
  onSelectNode,
  onSelectTest,
  onClearSelection,
}: InspectorPanelProps) {
  const nodesById = new Map<string, GraphNode>(
    (graphResult?.nodes ?? []).map((node) => [node.id, node]),
  );

  const selectedTest: RecommendedTest | null =
    selectedTestId && testImpactResult
      ? (testImpactResult.recommended_tests.find((t) => t.test_id === selectedTestId) ?? null)
      : null;

  const selectedNode: GraphNode | null =
    !selectedTest && selectedNodeId && graphResult
      ? (nodesById.get(selectedNodeId) ?? null)
      : null;

  const selectedEdge: GraphEdge | null =
    !selectedTest && selectedEdgeId && graphResult
      ? (graphResult.edges.find((edge) => edge.id === selectedEdgeId) ?? null)
      : null;

  const selectedImpact: AffectedComponent | null =
    selectedNodeId && impactResult
      ? (impactResult.affected_components.find((c) => c.node_id === selectedNodeId) ?? null)
      : null;

  const mappedTestsForNode =
    selectedNode && testImpactResult
      ? testImpactResult.mappings.filter((m) => m.component_node_id === selectedNode.id)
      : [];

  const isNodeUnmappedGap =
    selectedNode && testImpactResult
      ? testImpactResult.unmapped_components.some((u) => u.node_id === selectedNode.id)
      : false;

  const incomingEdges: GraphEdge[] =
    selectedNode && graphResult
      ? graphResult.edges.filter((edge) => edge.target === selectedNode.id)
      : [];

  const outgoingEdges: GraphEdge[] =
    selectedNode && graphResult
      ? graphResult.edges.filter((edge) => edge.source === selectedNode.id)
      : [];

  const hasAnySelection = Boolean(selectedTest || selectedNode || selectedEdge);

  return (
    <aside className="cs-panel cs-panel--right" aria-label="Context and analysis">
      <div className="cs-panel-header">
        <h2 className="cs-panel-title">Context &amp; Analysis</h2>
        {hasAnySelection && (
          <button type="button" className="cs-tool-btn" onClick={onClearSelection}>
            Clear
          </button>
        )}
      </div>
      <div className="cs-panel-body">
        {!scanResult ? (
          <p className="cs-empty-note">
            Scan a repository, generate its dependency graph, and run Git &amp; test impact
            analysis to inspect affected components and recommended regression tests.
          </p>
        ) : selectedTest ? (
          <div className="cs-inspector-sections">
            <section className="cs-inspector-section">
              <div className="cs-inspector-header-row">
                <h3 className="cs-section-heading">Recommended Test</h3>
                <span className={`cs-impact-tag ${categoryBadgeClass(selectedTest.category)}`}>
                  {selectedTest.category}
                </span>
              </div>
              <dl className="cs-meta-list">
                <div className="cs-meta-row">
                  <dt>Test</dt>
                  <dd className="cs-mono-wrap">{selectedTest.qualified_name}</dd>
                </div>
                <div className="cs-meta-row">
                  <dt>Source Location</dt>
                  <dd className="cs-mono-wrap">
                    {selectedTest.relative_path}:{selectedTest.line_number}
                  </dd>
                </div>
                <div className="cs-meta-row">
                  <dt>Framework / Kind</dt>
                  <dd>
                    {selectedTest.framework} · {selectedTest.test_type}
                  </dd>
                </div>
              </dl>
            </section>

            <section className="cs-inspector-section">
              <h3 className="cs-section-heading">Recommendation Evidence</h3>
              <ul className="cs-evidence-list">
                {selectedTest.reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            </section>

            <section className="cs-inspector-section">
              <h3 className="cs-section-heading">
                Associated Components ({selectedTest.associated_node_ids.length})
              </h3>
              <ul className="cs-dep-list">
                {selectedTest.associated_node_ids.map((nodeId) => {
                  const node = nodesById.get(nodeId);
                  return (
                    <li key={nodeId}>
                      <button
                        type="button"
                        className="cs-dep-item"
                        onClick={() => onSelectNode(nodeId)}
                      >
                        <span className="cs-dep-name">
                          {node?.qualified_name ?? nodeId}
                        </span>
                        <span className="cs-dep-rel">{node?.type ?? 'Node'}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>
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

            {testImpactResult && (
              <section className="cs-inspector-section">
                <div className="cs-inspector-header-row">
                  <h3 className="cs-section-heading">Test Intelligence</h3>
                  {isNodeUnmappedGap ? (
                    <span className="cs-impact-tag cs-impact-tag--changed">No Mapped Tests</span>
                  ) : mappedTestsForNode.length > 0 ? (
                    <span className="cs-impact-tag cs-rec-tag--direct">
                      {mappedTestsForNode.length} Mapped
                    </span>
                  ) : null}
                </div>
                {mappedTestsForNode.length > 0 ? (
                  <ul className="cs-dep-list">
                    {mappedTestsForNode.slice(0, 10).map((m) => (
                      <li key={`${m.test_id}-${m.evidence_type}`}>
                        <button
                          type="button"
                          className="cs-dep-item"
                          onClick={() => onSelectTest(m.test_id)}
                          title={m.evidence}
                        >
                          <span className="cs-dep-name">{m.test_qualified_name}</span>
                          <span className="cs-dep-rel">{m.evidence_strength}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="cs-empty-note">
                    No static test mapping discovered for this component.
                  </p>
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
            {testImpactResult && (
              <section className="cs-inspector-section">
                <h3 className="cs-section-heading">Test Impact Intelligence</h3>
                <dl className="cs-meta-list">
                  <div className="cs-meta-row">
                    <dt>Discovered Tests</dt>
                    <dd>
                      {testImpactResult.summary.total_tests} tests across{' '}
                      {testImpactResult.summary.total_test_files} file(s) (
                      {testImpactResult.summary.total_mappings} static mappings)
                    </dd>
                  </div>
                  <div className="cs-meta-row">
                    <dt>Recommendations</dt>
                    <dd>
                      {testImpactResult.summary.directly_relevant_count} directly relevant ·{' '}
                      {testImpactResult.summary.related_count} related ·{' '}
                      {testImpactResult.summary.potentially_relevant_count} potentially relevant
                    </dd>
                  </div>
                  <div className="cs-meta-row">
                    <dt>Testing Gaps</dt>
                    <dd>
                      {testImpactResult.summary.unmapped_component_count} affected component(s)
                      without mapped tests
                    </dd>
                  </div>
                </dl>
                {testImpactResult.limitations.length > 0 && (
                  <div className="cs-paths-block">
                    <span className="cs-field-label">Analysis Limitations</span>
                    <ul className="cs-warning-list">
                      {testImpactResult.limitations.map((lim) => (
                        <li key={lim}>{lim}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>
            )}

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
                      {impactResult.summary.total_changed_files} total
                    </dd>
                  </div>
                </dl>
              </section>
            )}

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
