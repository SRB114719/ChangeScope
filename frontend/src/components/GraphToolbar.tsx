import type { DependencyGraphResponse, GraphNodeType } from '../types/graph';
import type { ImpactAnalysisResponse } from '../types/impact';

const NODE_TYPES: GraphNodeType[] = ['Module', 'Class', 'Function', 'Method'];

interface GraphToolbarProps {
  graphResult: DependencyGraphResponse;
  visibleNodeCount: number;
  visibleEdgeCount: number;
  visibleTypes: ReadonlySet<GraphNodeType>;
  onToggleType: (type: GraphNodeType) => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  hasSelection: boolean;
  canFocus: boolean;
  focusMode: boolean;
  onToggleFocusMode: () => void;
  onClearSelection: () => void;
  onResetView: () => void;
  impactResult: ImpactAnalysisResponse | null;
  onClearImpact: () => void;
}

function getTypeCount(graphResult: DependencyGraphResponse, type: GraphNodeType): number {
  switch (type) {
    case 'Module':
      return graphResult.summary.module_count;
    case 'Class':
      return graphResult.summary.class_count;
    case 'Function':
      return graphResult.summary.function_count;
    case 'Method':
      return graphResult.summary.method_count;
  }
}

export function GraphToolbar({
  graphResult,
  visibleNodeCount,
  visibleEdgeCount,
  visibleTypes,
  onToggleType,
  searchQuery,
  onSearchChange,
  hasSelection,
  canFocus,
  focusMode,
  onToggleFocusMode,
  onClearSelection,
  onResetView,
  impactResult,
  onClearImpact,
}: GraphToolbarProps) {
  return (
    <div className="cs-graph-toolbar" role="toolbar" aria-label="Graph controls">
      <div className="cs-graph-toolbar-row">
        <div className="cs-search-box">
          <input
            type="text"
            className="cs-search-input"
            placeholder="Search node or qualified name…"
            aria-label="Search graph nodes"
            value={searchQuery}
            onChange={(event) => onSearchChange(event.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              className="cs-search-clear"
              aria-label="Clear search"
              onClick={() => onSearchChange('')}
            >
              ×
            </button>
          )}
        </div>

        <div className="cs-filter-group" role="group" aria-label="Filter by node type">
          {NODE_TYPES.map((type) => {
            const active = visibleTypes.has(type);
            const count = getTypeCount(graphResult, type);
            return (
              <button
                key={type}
                type="button"
                className={`cs-filter-pill cs-filter-pill--${type.toLowerCase()} ${
                  active ? 'cs-filter-pill--active' : ''
                }`}
                aria-pressed={active}
                onClick={() => onToggleType(type)}
              >
                <span className="cs-filter-dot" aria-hidden="true" />
                <span>{type}</span>
                <span className="cs-filter-count">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="cs-toolbar-actions">
          {impactResult && (
            <button
              type="button"
              className="cs-tool-btn cs-tool-btn--impact"
              onClick={onClearImpact}
              title="Clear change impact highlighting and return to normal graph view"
            >
              Clear Impact
            </button>
          )}

          <button
            type="button"
            className={`cs-tool-btn ${focusMode ? 'cs-tool-btn--active' : ''}`}
            disabled={!canFocus && !focusMode}
            onClick={onToggleFocusMode}
            title={
              focusMode
                ? 'Return to complete graph'
                : 'Show selected node and immediate neighbours'
            }
          >
            {focusMode ? 'Exit Focus' : 'Focus'}
          </button>

          {hasSelection && (
            <button type="button" className="cs-tool-btn" onClick={onClearSelection}>
              Clear
            </button>
          )}

          <button
            type="button"
            className="cs-tool-btn"
            onClick={onResetView}
            title="Reset layout and fit graph to view"
          >
            Reset View
          </button>
        </div>
      </div>

      <div className="cs-graph-toolbar-meta">
        <span>
          Showing <strong>{visibleNodeCount}</strong> / {graphResult.summary.total_nodes} nodes ·{' '}
          <strong>{visibleEdgeCount}</strong> / {graphResult.summary.total_edges} edges
          {impactResult && (
            <span className="cs-impact-toolbar-summary">
              {' '}
              · Impact: {impactResult.summary.changed_component_count} changed,{' '}
              {impactResult.summary.direct_affected_count} direct,{' '}
              {impactResult.summary.indirect_affected_count} indirect
            </span>
          )}
        </span>
        <span className="cs-edge-legend" aria-label="Relationship legend">
          <span className="cs-legend-item">
            <span className="cs-legend-line cs-legend-line--imports" /> IMPORTS
          </span>
          <span className="cs-legend-item">
            <span className="cs-legend-line cs-legend-line--defines" /> DEFINES
          </span>
          <span className="cs-legend-item">
            <span className="cs-legend-line cs-legend-line--contains" /> CONTAINS
          </span>
        </span>
      </div>
    </div>
  );
}
