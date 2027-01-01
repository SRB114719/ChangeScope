import type { DependencyGraphResponse, GraphEdge, GraphNode } from '../types/graph';
import type { AffectedComponent, ImpactAnalysisResponse } from '../types/impact';
import type { PythonFileMetadata, RepositoryScanResponse } from '../types/repository';
import type {
  RecommendationCategory,
  RecommendedTest,
  TestImpactResponse,
} from '../types/testImpact';

export type InspectorTab = 'overview' | 'dependencies' | 'impact' | 'tests';

interface InspectorPanelProps {
  isCollapsed: boolean;
  onCollapse: () => void;
  activeTab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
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

const CATEGORIES_ORDER: RecommendationCategory[] = [
  'Directly relevant',
  'Related',
  'Potentially relevant',
];

export function InspectorPanel({
  isCollapsed,
  onCollapse,
  activeTab,
  onTabChange,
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
  if (isCollapsed) {
    return null;
  }

  const nodesById = new Map<string, GraphNode>(
    (graphResult?.nodes ?? []).map((node) => [node.id, node]),
  );

  const selectedTest: RecommendedTest | null =
    selectedTestId && testImpactResult
      ? (testImpactResult.recommended_tests.find((t) => t.test_id === selectedTestId) ?? null)
      : null;

  const selectedNode: GraphNode | null =
    selectedNodeId && graphResult ? (nodesById.get(selectedNodeId) ?? null) : null;

  const selectedEdge: GraphEdge | null =
    selectedEdgeId && graphResult
      ? (graphResult.edges.find((edge) => edge.id === selectedEdgeId) ?? null)
      : null;

  const selectedImpact: AffectedComponent | null =
    selectedNode && impactResult
      ? (impactResult.affected_components.find((c) => c.node_id === selectedNode.id) ?? null)
      : null;

  const incomingEdges: GraphEdge[] =
    selectedNode && graphResult
      ? graphResult.edges.filter((edge) => edge.target === selectedNode.id)
      : [];

  const outgoingEdges: GraphEdge[] =
    selectedNode && graphResult
      ? graphResult.edges.filter((edge) => edge.source === selectedNode.id)
      : [];

  const relatedChangedFile =
    selectedNode && impactResult
      ? (impactResult.changed_files.find(
          (f) => f.relative_path === selectedNode.relative_path,
        ) ?? null)
      : null;

  const relatedChangedSymbols =
    selectedNode && impactResult
      ? impactResult.changed_symbols.filter(
          (sym) =>
            sym.relative_path === selectedNode.relative_path &&
            (selectedNode.type === 'Module' ||
              `${selectedNode.module}.${sym.qualified_name}` === selectedNode.qualified_name ||
              sym.qualified_name === selectedNode.name),
        )
      : [];

  const mappedTestsForNode =
    selectedNode && testImpactResult
      ? testImpactResult.mappings.filter((m) => m.component_node_id === selectedNode.id)
      : [];

  const recommendedTestsForNode: RecommendedTest[] =
    selectedNode && testImpactResult
      ? testImpactResult.recommended_tests.filter((rec) =>
          rec.associated_node_ids.includes(selectedNode.id),
        )
      : [];

  const unmappedGapForNode =
    selectedNode && testImpactResult
      ? (testImpactResult.unmapped_components.find((u) => u.node_id === selectedNode.id) ?? null)
      : null;

  const hasAnySelection = Boolean(selectedNode || selectedEdge || selectedTest);

  // Context banner info
  let contextLabel = scanResult ? scanResult.summary.repository_name : 'No Repository Loaded';
  let contextSub = scanResult ? 'Repository Overview' : 'Scan a repository to begin';
  let contextBadge: { text: string; className: string } | null = null;

  if (selectedTest && activeTab === 'tests') {
    contextLabel = selectedTest.qualified_name;
    contextSub = `${selectedTest.relative_path}:${selectedTest.line_number}`;
    contextBadge = {
      text: selectedTest.framework,
      className: categoryBadgeClass(selectedTest.category),
    };
  } else if (selectedNode) {
    contextLabel = selectedNode.name;
    contextSub = selectedNode.qualified_name;
    contextBadge = {
      text: selectedNode.type,
      className: `cs-type-badge--${selectedNode.type.toLowerCase()}`,
    };
  } else if (selectedEdge) {
    contextLabel = `${selectedEdge.relationship} Edge`;
    contextSub = `${nodesById.get(selectedEdge.source)?.name ?? selectedEdge.source} → ${
      nodesById.get(selectedEdge.target)?.name ?? selectedEdge.target
    }`;
    contextBadge = {
      text: selectedEdge.relationship,
      className: 'cs-type-badge--edge',
    };
  } else if (selectedFile) {
    contextLabel = selectedFile.relative_path;
    contextSub = selectedFile.module_name;
    contextBadge = { text: 'File', className: 'cs-type-badge--module' };
  }

  const depCountBadge = selectedNode
    ? incomingEdges.length + outgoingEdges.length
    : (graphResult?.summary.total_edges ?? null);
  const impactCountBadge = selectedNode
    ? selectedImpact
      ? 1
      : 0
    : (impactResult?.summary.total_affected_components ?? null);
  const testCountBadge = selectedNode
    ? recommendedTestsForNode.length || mappedTestsForNode.length
    : (testImpactResult?.summary.recommended_test_count ?? null);

  return (
    <aside className="cs-panel cs-panel--right" aria-label="Context inspector">
      <div className="cs-panel-header">
        <h2 className="cs-panel-title">Context Inspector</h2>
        <div className="cs-panel-header-actions">
          {hasAnySelection && (
            <button type="button" className="cs-tool-btn" onClick={onClearSelection}>
              Clear
            </button>
          )}
          <button
            type="button"
            className="cs-icon-btn"
            onClick={onCollapse}
            aria-label="Collapse inspector sidebar"
            title="Collapse Inspector"
          >
            »
          </button>
        </div>
      </div>

      {/* Persistent Active Context Banner */}
      <div className="cs-context-banner">
        <div className="cs-context-banner-top">
          <span className="cs-context-name cs-truncate" title={contextLabel}>
            {contextLabel}
          </span>
          {contextBadge && (
            <span className={`cs-type-badge ${contextBadge.className}`}>{contextBadge.text}</span>
          )}
        </div>
        <div className="cs-context-sub cs-truncate" title={contextSub}>
          {contextSub}
        </div>
      </div>

      {/* Four-Tab Navigation */}
      <div className="cs-tab-bar" role="tablist" aria-label="Inspector views">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'overview'}
          className={`cs-tab-btn ${activeTab === 'overview' ? 'cs-tab-btn--active' : ''}`}
          onClick={() => onTabChange('overview')}
        >
          Overview
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'dependencies'}
          className={`cs-tab-btn ${activeTab === 'dependencies' ? 'cs-tab-btn--active' : ''}`}
          onClick={() => onTabChange('dependencies')}
        >
          Deps
          {depCountBadge !== null && depCountBadge > 0 && (
            <span className="cs-tab-count">{depCountBadge}</span>
          )}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'impact'}
          className={`cs-tab-btn ${activeTab === 'impact' ? 'cs-tab-btn--active' : ''}`}
          onClick={() => onTabChange('impact')}
        >
          Impact
          {impactCountBadge !== null && impactCountBadge > 0 && (
            <span className="cs-tab-count">{impactCountBadge}</span>
          )}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'tests'}
          className={`cs-tab-btn ${activeTab === 'tests' ? 'cs-tab-btn--active' : ''}`}
          onClick={() => onTabChange('tests')}
        >
          Tests
          {testCountBadge !== null && testCountBadge > 0 && (
            <span className="cs-tab-count">{testCountBadge}</span>
          )}
        </button>
      </div>

      {/* Tab Body */}
      <div className="cs-panel-body" role="tabpanel">
        {!scanResult ? (
          <p className="cs-empty-note">
            Scan a local Python repository in the Explorer to inspect modules, dependencies, Git
            impact, and test intelligence.
          </p>
        ) : activeTab === 'overview' ? (
          <div className="cs-inspector-sections">
            {selectedNode ? (
              <section className="cs-inspector-section">
                <h3 className="cs-section-heading">Component Metadata</h3>
                <dl className="cs-meta-list">
                  <div className="cs-meta-row">
                    <dt>Name</dt>
                    <dd className="cs-mono-wrap">{selectedNode.name}</dd>
                  </div>
                  <div className="cs-meta-row">
                    <dt>Node Type</dt>
                    <dd>{selectedNode.type}</dd>
                  </div>
                  <div className="cs-meta-row">
                    <dt>Qualified Name</dt>
                    <dd className="cs-mono-wrap">{selectedNode.qualified_name}</dd>
                  </div>
                  <div className="cs-meta-row">
                    <dt>Source Location</dt>
                    <dd className="cs-mono-wrap">
                      {selectedNode.relative_path}
                      {selectedNode.line_number ? `:${selectedNode.line_number}` : ''}
                    </dd>
                  </div>
                  <div className="cs-meta-row">
                    <dt>Module / Package</dt>
                    <dd className="cs-mono-wrap">
                      {selectedNode.module}
                      {selectedNode.package ? ` (${selectedNode.package})` : ' (standalone)'}
                    </dd>
                  </div>
                  <div className="cs-meta-row">
                    <dt>Graph Degree</dt>
                    <dd>
                      {incomingEdges.length} incoming · {outgoingEdges.length} outgoing
                    </dd>
                  </div>
                </dl>
              </section>
            ) : selectedEdge ? (
              <section className="cs-inspector-section">
                <h3 className="cs-section-heading">Relationship Summary</h3>
                <dl className="cs-meta-list">
                  <div className="cs-meta-row">
                    <dt>Relationship</dt>
                    <dd>{selectedEdge.relationship}</dd>
                  </div>
                  <div className="cs-meta-row">
                    <dt>Source</dt>
                    <dd className="cs-mono-wrap">
                      {nodesById.get(selectedEdge.source)?.qualified_name ?? selectedEdge.source}
                    </dd>
                  </div>
                  <div className="cs-meta-row">
                    <dt>Target</dt>
                    <dd className="cs-mono-wrap">
                      {nodesById.get(selectedEdge.target)?.qualified_name ?? selectedEdge.target}
                    </dd>
                  </div>
                  {selectedEdge.line_numbers.length > 0 && (
                    <div className="cs-meta-row">
                      <dt>Source Line{selectedEdge.line_numbers.length === 1 ? '' : 's'}</dt>
                      <dd className="cs-mono-wrap">{selectedEdge.line_numbers.join(', ')}</dd>
                    </div>
                  )}
                </dl>
              </section>
            ) : (
              <>
                <section className="cs-inspector-section">
                  <h3 className="cs-section-heading">Repository Overview</h3>
                  <dl className="cs-meta-list">
                    <div className="cs-meta-row">
                      <dt>Root Path</dt>
                      <dd className="cs-mono-wrap">{scanResult.summary.repository_path}</dd>
                    </div>
                    <div className="cs-meta-row">
                      <dt>Source Volume</dt>
                      <dd>
                        {scanResult.summary.total_files} Python files ·{' '}
                        {scanResult.summary.total_lines} lines ·{' '}
                        {formatBytes(scanResult.summary.total_size_bytes)}
                      </dd>
                    </div>
                    <div className="cs-meta-row">
                      <dt>Packages ({scanResult.summary.total_packages})</dt>
                      <dd className="cs-mono-wrap">
                        {scanResult.summary.packages.length > 0
                          ? scanResult.summary.packages.join(', ')
                          : 'None'}
                      </dd>
                    </div>
                    {graphResult && (
                      <div className="cs-meta-row">
                        <dt>Dependency Graph</dt>
                        <dd>
                          {graphResult.summary.total_nodes} nodes ·{' '}
                          {graphResult.summary.total_edges} edges
                        </dd>
                      </div>
                    )}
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
                        <dt>Size / Lines</dt>
                        <dd>
                          {selectedFile.line_count} lines · {formatBytes(selectedFile.size_bytes)}
                        </dd>
                      </div>
                    </dl>
                  </section>
                )}

                {(graphResult?.summary.warnings ?? scanResult.summary.warnings).length > 0 && (
                  <section className="cs-inspector-section">
                    <h3 className="cs-section-heading">Scanner Warnings</h3>
                    <ul className="cs-warning-list">
                      {(graphResult?.summary.warnings ?? scanResult.summary.warnings).map((w) => (
                        <li key={w}>{w}</li>
                      ))}
                    </ul>
                  </section>
                )}
              </>
            )}
          </div>
        ) : activeTab === 'dependencies' ? (
          <div className="cs-inspector-sections">
            {!graphResult ? (
              <p className="cs-empty-note">
                Generate the dependency graph to inspect incoming, outgoing, and external
                relationships.
              </p>
            ) : selectedNode ? (
              <>
                <section className="cs-inspector-section">
                  <h3 className="cs-section-heading">
                    Incoming Dependencies ({incomingEdges.length})
                  </h3>
                  {incomingEdges.length === 0 ? (
                    <p className="cs-empty-note">No incoming relationships for this component.</p>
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
                  <h3 className="cs-section-heading">
                    Outgoing Dependencies ({outgoingEdges.length})
                  </h3>
                  {outgoingEdges.length === 0 ? (
                    <p className="cs-empty-note">No outgoing relationships for this component.</p>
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

                {selectedImpact && selectedImpact.dependency_paths.length > 0 && (
                  <section className="cs-inspector-section">
                    <h3 className="cs-section-heading">
                      Active Impact Path{selectedImpact.dependency_paths.length === 1 ? '' : 's'}
                    </h3>
                    <div className="cs-path-list">
                      {selectedImpact.dependency_paths.map((path, idx) => (
                        <div key={idx} className="cs-path-chain">
                          {path.map((step, stepIdx) => (
                            <span key={`${step.node_id}-${stepIdx}`}>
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
                  </section>
                )}
              </>
            ) : selectedEdge ? (
              <section className="cs-inspector-section">
                <h3 className="cs-section-heading">Selected Relationship</h3>
                <dl className="cs-meta-list">
                  <div className="cs-meta-row">
                    <dt>Type</dt>
                    <dd>{selectedEdge.relationship}</dd>
                  </div>
                  <div className="cs-meta-row">
                    <dt>Source Node</dt>
                    <dd>
                      <button
                        type="button"
                        className="cs-dep-item"
                        onClick={() => onSelectNode(selectedEdge.source)}
                      >
                        <span className="cs-dep-name">
                          {nodesById.get(selectedEdge.source)?.qualified_name ??
                            selectedEdge.source}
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
                          {nodesById.get(selectedEdge.target)?.qualified_name ??
                            selectedEdge.target}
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
            ) : (
              <>
                <section className="cs-inspector-section">
                  <h3 className="cs-section-heading">Relationship Breakdown</h3>
                  <p className="cs-empty-note">
                    Select any node on the graph to inspect its incoming and outgoing dependencies.
                  </p>
                  <dl className="cs-meta-list">
                    <div className="cs-meta-row">
                      <dt>Internal Edges</dt>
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

                {graphResult.unresolved_imports.length > 0 && (
                  <section className="cs-inspector-section">
                    <h3 className="cs-section-heading">
                      Unresolved Imports ({graphResult.unresolved_imports.length})
                    </h3>
                    <ul className="cs-warning-list">
                      {graphResult.unresolved_imports.slice(0, 12).map((item) => (
                        <li key={`${item.relative_path}:${item.line_number}:${item.target}`}>
                          <code>{item.target}</code> ({item.relative_path}:{item.line_number}) —{' '}
                          {item.reason}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </>
            )}
          </div>
        ) : activeTab === 'impact' ? (
          <div className="cs-inspector-sections">
            {!impactResult ? (
              <p className="cs-empty-note">
                Run <strong>Analyze Git Changes</strong> in the Explorer to trace changed
                components, impact classification, and dependency paths.
              </p>
            ) : selectedNode ? (
              selectedImpact ? (
                <>
                  <section className="cs-inspector-section">
                    <div className="cs-inspector-header-row">
                      <h3 className="cs-section-heading">Impact Status</h3>
                      <span
                        className={`cs-impact-tag cs-impact-tag--${selectedImpact.impact_level.toLowerCase()}`}
                      >
                        {selectedImpact.impact_level}
                      </span>
                    </div>
                    <p className="cs-impact-reason">{selectedImpact.reason}</p>
                  </section>

                  {selectedImpact.dependency_paths.length > 0 && (
                    <section className="cs-inspector-section">
                      <h3 className="cs-section-heading">
                        Dependency Path{selectedImpact.dependency_paths.length === 1 ? '' : 's'}
                      </h3>
                      <div className="cs-path-list">
                        {selectedImpact.dependency_paths.map((path, idx) => (
                          <div key={idx} className="cs-path-chain">
                            {path.map((step, stepIdx) => (
                              <span key={`${step.node_id}-${stepIdx}`}>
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
                    </section>
                  )}

                  {(relatedChangedFile || relatedChangedSymbols.length > 0) && (
                    <section className="cs-inspector-section">
                      <h3 className="cs-section-heading">Change Evidence</h3>
                      <dl className="cs-meta-list">
                        {relatedChangedFile && (
                          <div className="cs-meta-row">
                            <dt>File Status</dt>
                            <dd className="cs-mono-wrap">
                              {relatedChangedFile.change_type} ({relatedChangedFile.relative_path})
                            </dd>
                          </div>
                        )}
                        {relatedChangedSymbols.map((sym) => (
                          <div
                            key={`${sym.qualified_name}-${sym.change_type}`}
                            className="cs-meta-row"
                          >
                            <dt>
                              {sym.symbol_type} · {sym.change_type} ({sym.matching_certainty})
                            </dt>
                            <dd>{sym.evidence}</dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                  )}
                </>
              ) : (
                <p className="cs-empty-note">
                  <code>{selectedNode.qualified_name}</code> is not directly changed or reached by
                  reverse dependencies from the current Git diff.
                </p>
              )
            ) : (
              <>
                <section className="cs-inspector-section">
                  <h3 className="cs-section-heading">Git Diff Summary</h3>
                  <dl className="cs-meta-list">
                    <div className="cs-meta-row">
                      <dt>Revision</dt>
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
                        {impactResult.summary.added_files}A · {impactResult.summary.modified_files}
                        M · {impactResult.summary.deleted_files}D ·{' '}
                        {impactResult.summary.renamed_files}R)
                      </dd>
                    </div>
                    <div className="cs-meta-row">
                      <dt>Changed Definitions</dt>
                      <dd>
                        {impactResult.summary.changed_symbols} total (
                        {impactResult.summary.added_definitions} added ·{' '}
                        {impactResult.summary.modified_definitions} modified ·{' '}
                        {impactResult.summary.deleted_definitions} deleted)
                      </dd>
                    </div>
                  </dl>
                </section>

                {impactResult.changed_symbols.length > 0 && (
                  <section className="cs-inspector-section">
                    <h3 className="cs-section-heading">
                      Changed Definitions ({impactResult.changed_symbols.length})
                    </h3>
                    <ul className="cs-evidence-list">
                      {impactResult.changed_symbols.slice(0, 12).map((sym) => (
                        <li
                          key={`${sym.relative_path}:${sym.qualified_name}:${sym.change_type}`}
                        >
                          <code>{sym.qualified_name}</code> ({sym.change_type}) — {sym.evidence}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {impactResult.uncertain_cases.length > 0 && (
                  <section className="cs-inspector-section">
                    <h3 className="cs-section-heading">
                      Uncertain Cases ({impactResult.uncertain_cases.length})
                    </h3>
                    <ul className="cs-warning-list">
                      {impactResult.uncertain_cases.slice(0, 10).map((item, idx) => (
                        <li key={`${item.relative_path}-${item.category}-${idx}`}>
                          <code>{item.relative_path}</code>: {item.message}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </>
            )}
          </div>
        ) : (
          /* TESTS TAB */
          <div className="cs-inspector-sections">
            {!testImpactResult ? (
              <p className="cs-empty-note">
                Run <strong>Recommend Tests</strong> in the Explorer to discover tests, static
                mappings, and unmapped testing gaps.
              </p>
            ) : selectedTest ? (
              <>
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
              </>
            ) : selectedNode ? (
              <>
                {unmappedGapForNode && (
                  <section className="cs-inspector-section">
                    <div className="cs-inspector-header-row">
                      <h3 className="cs-section-heading">Testing Gap</h3>
                      <span className="cs-impact-tag cs-impact-tag--changed">Unmapped</span>
                    </div>
                    <p className="cs-impact-reason">{unmappedGapForNode.reason}</p>
                  </section>
                )}

                {CATEGORIES_ORDER.map((category) => {
                  const items = recommendedTestsForNode.filter((r) => r.category === category);
                  if (items.length === 0) {
                    return null;
                  }
                  return (
                    <section key={category} className="cs-inspector-section">
                      <div className="cs-inspector-header-row">
                        <h3 className="cs-section-heading">
                          {category} ({items.length})
                        </h3>
                        <span className={`cs-impact-tag ${categoryBadgeClass(category)}`}>
                          {category}
                        </span>
                      </div>
                      <ul className="cs-dep-list">
                        {items.map((rec) => (
                          <li key={rec.test_id}>
                            <button
                              type="button"
                              className="cs-dep-item"
                              onClick={() => onSelectTest(rec.test_id)}
                              title={`${rec.relative_path}:${rec.line_number}`}
                            >
                              <span className="cs-dep-name">{rec.qualified_name}</span>
                              <span className="cs-dep-rel">:{rec.line_number}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </section>
                  );
                })}

                <section className="cs-inspector-section">
                  <h3 className="cs-section-heading">
                    Static Test Mappings ({mappedTestsForNode.length})
                  </h3>
                  {mappedTestsForNode.length === 0 ? (
                    <p className="cs-empty-note">
                      No direct static test-to-code mappings discovered for this component.
                    </p>
                  ) : (
                    <ul className="cs-evidence-list">
                      {mappedTestsForNode.map((m) => (
                        <li key={`${m.test_id}-${m.evidence_type}`}>
                          <strong>{m.test_qualified_name}</strong> ({m.evidence_strength}):{' '}
                          {m.evidence}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </>
            ) : (
              <>
                <section className="cs-inspector-section">
                  <h3 className="cs-section-heading">Test Suite Summary</h3>
                  <dl className="cs-meta-list">
                    <div className="cs-meta-row">
                      <dt>Discovered</dt>
                      <dd>
                        {testImpactResult.summary.total_tests} tests across{' '}
                        {testImpactResult.summary.total_test_files} file(s) ·{' '}
                        {testImpactResult.summary.total_mappings} static mappings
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
                  </dl>
                </section>

                {CATEGORIES_ORDER.map((category) => {
                  const items = testImpactResult.recommended_tests.filter(
                    (r) => r.category === category,
                  );
                  if (items.length === 0) {
                    return null;
                  }
                  return (
                    <section key={category} className="cs-inspector-section">
                      <h3 className="cs-section-heading">
                        {category} ({items.length})
                      </h3>
                      <ul className="cs-dep-list">
                        {items.map((rec) => (
                          <li key={rec.test_id}>
                            <button
                              type="button"
                              className="cs-dep-item"
                              onClick={() => onSelectTest(rec.test_id)}
                              title={rec.reasons[0] ?? rec.qualified_name}
                            >
                              <span className="cs-dep-name">{rec.qualified_name}</span>
                              <span className="cs-dep-rel">{rec.relative_path}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </section>
                  );
                })}

                {testImpactResult.unmapped_components.length > 0 && (
                  <section className="cs-inspector-section">
                    <h3 className="cs-section-heading">
                      Unmapped Testing Gaps ({testImpactResult.unmapped_components.length})
                    </h3>
                    <ul className="cs-dep-list">
                      {testImpactResult.unmapped_components.map((gap) => (
                        <li key={gap.node_id}>
                          <button
                            type="button"
                            className="cs-dep-item"
                            onClick={() => onSelectNode(gap.node_id)}
                            title={gap.reason}
                          >
                            <span className="cs-dep-name">{gap.qualified_name}</span>
                            <span className="cs-dep-rel">{gap.impact_level}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {testImpactResult.limitations.length > 0 && (
                  <section className="cs-inspector-section">
                    <h3 className="cs-section-heading">Analysis Limitations</h3>
                    <ul className="cs-warning-list">
                      {testImpactResult.limitations.map((lim) => (
                        <li key={lim}>{lim}</li>
                      ))}
                    </ul>
                  </section>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
