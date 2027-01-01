import { useEffect, useState, type FormEvent } from 'react';
import type { ImpactAnalysisResponse } from '../types/impact';
import type { RepositoryScanResponse } from '../types/repository';
import type { RecommendationCategory, TestImpactResponse } from '../types/testImpact';

interface ExplorerPanelProps {
  isCollapsed: boolean;
  onCollapse: () => void;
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
  baseRef: string;
  targetRef: string;
  onBaseRefChange: (value: string) => void;
  onTargetRefChange: (value: string) => void;
  onAnalyzeImpact: () => void;
  onClearImpact: () => void;
  isAnalyzingImpact: boolean;
  impactError: string | null;
  impactResult: ImpactAnalysisResponse | null;
  onAnalyzeTestImpact: () => void;
  isAnalyzingTests: boolean;
  testImpactError: string | null;
  testImpactResult: TestImpactResponse | null;
  selectedTestId: string | null;
  onSelectTest: (testId: string) => void;
  selectedNodeId: string | null;
  onSelectAffectedNode: (nodeId: string) => void;
  onSelectGapNode: (nodeId: string) => void;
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

function shortCategoryLabel(category: RecommendationCategory): string {
  if (category === 'Directly relevant') {
    return 'Direct';
  }
  if (category === 'Related') {
    return 'Related';
  }
  return 'Potential';
}

export function ExplorerPanel({
  isCollapsed,
  onCollapse,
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
  baseRef,
  targetRef,
  onBaseRefChange,
  onTargetRefChange,
  onAnalyzeImpact,
  onClearImpact,
  isAnalyzingImpact,
  impactError,
  impactResult,
  onAnalyzeTestImpact,
  isAnalyzingTests,
  testImpactError,
  testImpactResult,
  selectedTestId,
  onSelectTest,
  selectedNodeId,
  onSelectAffectedNode,
  onSelectGapNode,
}: ExplorerPanelProps) {
  const [repoOpen, setRepoOpen] = useState(true);
  const [changeOpen, setChangeOpen] = useState(false);
  const [testsOpen, setTestsOpen] = useState(false);

  // Progressively reveal workflow sections once a repository is loaded.
  useEffect(() => {
    if (scanResult) {
      setChangeOpen(true);
      setTestsOpen(true);
    } else {
      setChangeOpen(false);
      setTestsOpen(false);
    }
  }, [scanResult]);

  useEffect(() => {
    if (impactResult) {
      setChangeOpen(true);
    }
  }, [impactResult]);

  useEffect(() => {
    if (testImpactResult) {
      setTestsOpen(true);
    }
  }, [testImpactResult]);

  const isBusy = isScanning || isGeneratingGraph || isAnalyzingImpact || isAnalyzingTests;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onScan();
  };

  if (isCollapsed) {
    return null;
  }

  return (
    <aside className="cs-panel cs-panel--left" aria-label="Repository explorer">
      <div className="cs-panel-header">
        <h2 className="cs-panel-title">Explorer</h2>
        <button
          type="button"
          className="cs-icon-btn"
          onClick={onCollapse}
          aria-label="Collapse explorer sidebar"
          title="Collapse Explorer"
        >
          «
        </button>
      </div>

      <div className="cs-accordion-stack">
        {/* SECTION A: REPOSITORY */}
        <section className="cs-accordion" aria-label="Repository section">
          <button
            type="button"
            className="cs-accordion-trigger"
            aria-expanded={repoOpen}
            onClick={() => setRepoOpen((prev) => !prev)}
          >
            <span className="cs-accordion-heading">
              <span className={`cs-chevron ${repoOpen ? 'cs-chevron--open' : ''}`} aria-hidden="true">
                ▸
              </span>
              <span>Repository</span>
            </span>
            {scanResult && (
              <span className="cs-accordion-meta">{scanResult.summary.total_files} files</span>
            )}
          </button>

          {repoOpen && (
            <div className="cs-accordion-body">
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
                  disabled={isBusy}
                />
                <div className="cs-action-stack">
                  <button type="submit" className="cs-button" disabled={isBusy}>
                    {isScanning ? 'Scanning…' : 'Scan Repository'}
                  </button>
                  {scanResult && (
                    <button
                      type="button"
                      className="cs-button cs-button--secondary"
                      onClick={onGenerateGraph}
                      disabled={isBusy}
                    >
                      {isGeneratingGraph ? 'Generating Graph…' : 'Generate Dependency Graph'}
                    </button>
                  )}
                </div>
              </form>

              {error && (
                <div className="cs-alert cs-alert--error" role="alert">
                  {error}
                </div>
              )}

              {graphError && (
                <div className="cs-alert cs-alert--error" role="alert">
                  {graphError}
                </div>
              )}

              {isScanning && (
                <p className="cs-status-note">Discovering Python packages and modules…</p>
              )}

              {!isScanning && scanResult && (
                <div className="cs-section-content">
                  <div className="cs-inline-summary" title={scanResult.summary.repository_path}>
                    <span>{scanResult.summary.total_files} files</span>
                    <span>·</span>
                    <span>
                      {scanResult.summary.total_packages} pkg
                      {scanResult.summary.total_packages === 1 ? '' : 's'}
                    </span>
                    <span>·</span>
                    <span>{scanResult.summary.total_lines} lines</span>
                  </div>

                  {scanResult.files.length === 0 ? (
                    <p className="cs-empty-note">No Python source files found.</p>
                  ) : (
                    <ul
                      className="cs-file-list cs-scroll-list"
                      aria-label="Discovered Python files"
                    >
                      {scanResult.files.map((file) => {
                        const isSelected = file.relative_path === selectedFilePath;
                        return (
                          <li key={file.relative_path}>
                            <button
                              type="button"
                              className={`cs-file-item ${
                                isSelected ? 'cs-file-item--selected' : ''
                              }`}
                              onClick={() => onSelectFile(file.relative_path)}
                              title={`${file.relative_path} (${file.module_name}, ${file.line_count} lines)`}
                            >
                              <span className="cs-file-path cs-truncate">{file.relative_path}</span>
                              <span className="cs-file-meta cs-truncate">
                                {file.module_name} · {file.line_count}L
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
                  Enter a local Python repository path to index modules and build its dependency
                  graph.
                </p>
              )}
            </div>
          )}
        </section>

        {/* SECTION B: CHANGE ANALYSIS */}
        <section className="cs-accordion" aria-label="Change analysis section">
          <button
            type="button"
            className="cs-accordion-trigger"
            aria-expanded={changeOpen}
            onClick={() => setChangeOpen((prev) => !prev)}
          >
            <span className="cs-accordion-heading">
              <span
                className={`cs-chevron ${changeOpen ? 'cs-chevron--open' : ''}`}
                aria-hidden="true"
              >
                ▸
              </span>
              <span>Change Analysis</span>
            </span>
            {impactResult && (
              <span className="cs-accordion-meta cs-accordion-meta--impact">
                {impactResult.summary.changed_component_count}C ·{' '}
                {impactResult.summary.direct_affected_count}D ·{' '}
                {impactResult.summary.indirect_affected_count}I
              </span>
            )}
          </button>

          {changeOpen && (
            <div className="cs-accordion-body">
              {!scanResult ? (
                <p className="cs-empty-note">
                  Scan a Git repository first to inspect uncommitted or branch changes.
                </p>
              ) : (
                <div className="cs-section-content">
                  <div className="cs-ref-inputs">
                    <input
                      type="text"
                      className="cs-input cs-input--compact"
                      placeholder="Base ref (blank = HEAD)"
                      aria-label="Baseline Git reference"
                      value={baseRef}
                      onChange={(event) => onBaseRefChange(event.target.value)}
                      disabled={isBusy}
                    />
                    <input
                      type="text"
                      className="cs-input cs-input--compact"
                      placeholder="Target ref (optional)"
                      aria-label="Target Git reference"
                      value={targetRef}
                      onChange={(event) => onTargetRefChange(event.target.value)}
                      disabled={isBusy}
                    />
                  </div>

                  <div className="cs-action-row">
                    <button
                      type="button"
                      className="cs-button cs-button--impact cs-button--grow"
                      onClick={onAnalyzeImpact}
                      disabled={isBusy}
                    >
                      {isAnalyzingImpact ? 'Analyzing…' : 'Analyze Git Changes'}
                    </button>
                    {impactResult && (
                      <button
                        type="button"
                        className="cs-tool-btn"
                        onClick={onClearImpact}
                        disabled={isBusy}
                        title="Clear impact highlighting"
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  {impactError && (
                    <div className="cs-alert cs-alert--error" role="alert">
                      {impactError}
                    </div>
                  )}

                  {impactResult && (
                    <div className="cs-impact-summary-block">
                      <div className="cs-inline-summary">
                        <span className="cs-text-changed">
                          {impactResult.summary.changed_component_count} changed
                        </span>
                        <span>·</span>
                        <span className="cs-text-direct">
                          {impactResult.summary.direct_affected_count} direct
                        </span>
                        <span>·</span>
                        <span className="cs-text-indirect">
                          {impactResult.summary.indirect_affected_count} indirect
                        </span>
                      </div>

                      {impactResult.affected_components.length === 0 ? (
                        <p className="cs-empty-note">
                          {impactResult.summary.total_changed_files === 0
                            ? 'No Git differences detected between baseline and target.'
                            : 'No changed or affected Python components found.'}
                        </p>
                      ) : (
                        <ul
                          className="cs-impact-list cs-scroll-list"
                          aria-label="Affected components"
                        >
                          {impactResult.affected_components.map((comp) => (
                            <li key={comp.node_id}>
                              <button
                                type="button"
                                className={`cs-impact-item ${
                                  comp.node_id === selectedNodeId ? 'cs-file-item--selected' : ''
                                }`}
                                onClick={() => onSelectAffectedNode(comp.node_id)}
                                title={`${comp.qualified_name} — ${comp.reason}`}
                              >
                                <span className="cs-dep-name">{comp.qualified_name}</span>
                                <span
                                  className={`cs-impact-tag cs-impact-tag--${comp.impact_level.toLowerCase()}`}
                                >
                                  {comp.impact_level}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        {/* SECTION C: TEST INTELLIGENCE */}
        <section className="cs-accordion" aria-label="Test intelligence section">
          <button
            type="button"
            className="cs-accordion-trigger"
            aria-expanded={testsOpen}
            onClick={() => setTestsOpen((prev) => !prev)}
          >
            <span className="cs-accordion-heading">
              <span
                className={`cs-chevron ${testsOpen ? 'cs-chevron--open' : ''}`}
                aria-hidden="true"
              >
                ▸
              </span>
              <span>Test Intelligence</span>
            </span>
            {testImpactResult && (
              <span className="cs-accordion-meta cs-accordion-meta--tests">
                {testImpactResult.summary.recommended_test_count} recs ·{' '}
                {testImpactResult.summary.unmapped_component_count} gaps
              </span>
            )}
          </button>

          {testsOpen && (
            <div className="cs-accordion-body">
              {!scanResult ? (
                <p className="cs-empty-note">
                  Scan a repository first to discover tests and recommend regression suites.
                </p>
              ) : (
                <div className="cs-section-content">
                  <button
                    type="button"
                    className="cs-button cs-button--tests"
                    onClick={onAnalyzeTestImpact}
                    disabled={isBusy}
                  >
                    {isAnalyzingTests ? 'Analyzing Tests…' : 'Recommend Tests'}
                  </button>

                  {testImpactError && (
                    <div className="cs-alert cs-alert--error" role="alert">
                      {testImpactError}
                    </div>
                  )}

                  {testImpactResult && (
                    <div className="cs-impact-summary-block">
                      <div className="cs-inline-summary">
                        <span>{testImpactResult.summary.total_tests} tests</span>
                        <span>·</span>
                        <span className="cs-text-tests">
                          {testImpactResult.summary.recommended_test_count} recs
                        </span>
                        <span>·</span>
                        <span className="cs-text-changed">
                          {testImpactResult.summary.unmapped_component_count} gaps
                        </span>
                      </div>

                      {testImpactResult.recommended_tests.length === 0 ? (
                        <p className="cs-empty-note">
                          No regression tests recommended for the current diff.
                        </p>
                      ) : (
                        <>
                          <span className="cs-sub-heading">Recommended Tests</span>
                          <ul
                            className="cs-impact-list cs-scroll-list"
                            aria-label="Recommended regression tests"
                          >
                            {testImpactResult.recommended_tests.map((rec) => (
                              <li key={rec.test_id}>
                                <button
                                  type="button"
                                  className={`cs-impact-item ${
                                    rec.test_id === selectedTestId ? 'cs-file-item--selected' : ''
                                  }`}
                                  onClick={() => onSelectTest(rec.test_id)}
                                  title={`${rec.qualified_name} (${rec.relative_path}:${rec.line_number})`}
                                >
                                  <span className="cs-dep-name">{rec.qualified_name}</span>
                                  <span
                                    className={`cs-impact-tag ${categoryBadgeClass(rec.category)}`}
                                  >
                                    {shortCategoryLabel(rec.category)}
                                  </span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        </>
                      )}

                      {testImpactResult.unmapped_components.length > 0 && (
                        <>
                          <span className="cs-sub-heading">
                            Unmapped Testing Gaps ({testImpactResult.unmapped_components.length})
                          </span>
                          <ul
                            className="cs-impact-list cs-scroll-list cs-scroll-list--short"
                            aria-label="Components without mapped tests"
                          >
                            {testImpactResult.unmapped_components.map((gap) => (
                              <li key={gap.node_id}>
                                <button
                                  type="button"
                                  className={`cs-impact-item ${
                                    gap.node_id === selectedNodeId ? 'cs-file-item--selected' : ''
                                  }`}
                                  onClick={() => onSelectGapNode(gap.node_id)}
                                  title={gap.reason}
                                >
                                  <span className="cs-dep-name">{gap.qualified_name}</span>
                                  <span className="cs-impact-tag cs-impact-tag--changed">Gap</span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </aside>
  );
}
