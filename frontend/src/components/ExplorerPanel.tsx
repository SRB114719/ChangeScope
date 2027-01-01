import type { FormEvent } from 'react';
import type { ImpactAnalysisResponse } from '../types/impact';
import type { RepositoryScanResponse } from '../types/repository';
import type { RecommendationCategory, TestImpactResponse } from '../types/testImpact';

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
  onSelectNode: (nodeId: string) => void;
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
  onSelectNode,
}: ExplorerPanelProps) {
  const isBusy = isScanning || isGeneratingGraph || isAnalyzingImpact || isAnalyzingTests;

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
            disabled={isBusy}
          />
          <button type="submit" className="cs-button" disabled={isBusy}>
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
              disabled={isBusy}
            >
              {isGeneratingGraph ? 'Generating Graph…' : 'Generate Dependency Graph'}
            </button>

            {graphError && (
              <div className="cs-alert cs-alert--error" role="alert">
                {graphError}
              </div>
            )}

            <div className="cs-impact-box">
              <div className="cs-impact-box-header">
                <span className="cs-field-label">Git Impact &amp; Tests</span>
                {(impactResult || testImpactResult) && (
                  <button
                    type="button"
                    className="cs-link-btn"
                    onClick={onClearImpact}
                    disabled={isBusy}
                  >
                    Clear
                  </button>
                )}
              </div>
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
              <div className="cs-action-stack">
                <button
                  type="button"
                  className="cs-button cs-button--impact"
                  onClick={onAnalyzeImpact}
                  disabled={isBusy}
                >
                  {isAnalyzingImpact ? 'Analyzing Changes…' : 'Analyze Git Changes'}
                </button>
                <button
                  type="button"
                  className="cs-button cs-button--tests"
                  onClick={onAnalyzeTestImpact}
                  disabled={isBusy}
                >
                  {isAnalyzingTests ? 'Analyzing Tests…' : 'Recommend Tests'}
                </button>
              </div>

              {impactError && (
                <div className="cs-alert cs-alert--error" role="alert">
                  {impactError}
                </div>
              )}

              {testImpactError && (
                <div className="cs-alert cs-alert--error" role="alert">
                  {testImpactError}
                </div>
              )}

              {impactResult && (
                <div className="cs-impact-summary-block">
                  <div className="cs-stats-grid">
                    <div className="cs-stat cs-stat--changed">
                      <span className="cs-stat-value">
                        {impactResult.summary.changed_component_count}
                      </span>
                      <span className="cs-stat-label">Changed</span>
                    </div>
                    <div className="cs-stat cs-stat--direct">
                      <span className="cs-stat-value">
                        {impactResult.summary.direct_affected_count}
                      </span>
                      <span className="cs-stat-label">Direct</span>
                    </div>
                    <div className="cs-stat cs-stat--indirect">
                      <span className="cs-stat-value">
                        {impactResult.summary.indirect_affected_count}
                      </span>
                      <span className="cs-stat-label">Indirect</span>
                    </div>
                  </div>

                  {impactResult.affected_components.length === 0 ? (
                    <p className="cs-empty-note">
                      {impactResult.summary.total_changed_files === 0
                        ? 'No Git differences detected between baseline and target.'
                        : 'No changed or affected Python components found.'}
                    </p>
                  ) : (
                    <ul className="cs-impact-list" aria-label="Affected components">
                      {impactResult.affected_components.slice(0, 20).map((comp) => (
                        <li key={comp.node_id}>
                          <button
                            type="button"
                            className={`cs-impact-item ${
                              comp.node_id === selectedNodeId ? 'cs-file-item--selected' : ''
                            }`}
                            onClick={() => onSelectNode(comp.node_id)}
                            title={comp.reason}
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

              {testImpactResult && (
                <div className="cs-impact-summary-block">
                  <span className="cs-field-label">Recommended Tests</span>
                  <div className="cs-stats-grid">
                    <div className="cs-stat">
                      <span className="cs-stat-value">{testImpactResult.summary.total_tests}</span>
                      <span className="cs-stat-label">Tests</span>
                    </div>
                    <div className="cs-stat cs-stat--tests">
                      <span className="cs-stat-value">
                        {testImpactResult.summary.recommended_test_count}
                      </span>
                      <span className="cs-stat-label">Recs</span>
                    </div>
                    <div className="cs-stat cs-stat--changed">
                      <span className="cs-stat-value">
                        {testImpactResult.summary.unmapped_component_count}
                      </span>
                      <span className="cs-stat-label">Gaps</span>
                    </div>
                  </div>

                  {testImpactResult.recommended_tests.length === 0 ? (
                    <p className="cs-empty-note">No regression tests recommended for current diff.</p>
                  ) : (
                    <ul className="cs-impact-list" aria-label="Recommended regression tests">
                      {testImpactResult.recommended_tests.slice(0, 20).map((rec) => (
                        <li key={rec.test_id}>
                          <button
                            type="button"
                            className={`cs-impact-item ${
                              rec.test_id === selectedTestId ? 'cs-file-item--selected' : ''
                            }`}
                            onClick={() => onSelectTest(rec.test_id)}
                            title={`${rec.relative_path}:${rec.line_number}`}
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
                  )}

                  {testImpactResult.unmapped_components.length > 0 && (
                    <>
                      <span className="cs-field-label">
                        Unmapped Components ({testImpactResult.unmapped_components.length})
                      </span>
                      <ul className="cs-impact-list" aria-label="Components without mapped tests">
                        {testImpactResult.unmapped_components.slice(0, 12).map((gap) => (
                          <li key={gap.node_id}>
                            <button
                              type="button"
                              className={`cs-impact-item ${
                                gap.node_id === selectedNodeId ? 'cs-file-item--selected' : ''
                              }`}
                              onClick={() => onSelectNode(gap.node_id)}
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
            Enter a local Python repository path above to discover its packages, modules, and
            analyse Git &amp; test impact.
          </p>
        )}
      </div>
    </aside>
  );
}
