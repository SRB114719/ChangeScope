interface TopBarProps {
  repositoryName: string | null;
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  onToggleLeft: () => void;
  onToggleRight: () => void;
}

export function TopBar({
  repositoryName,
  leftCollapsed,
  rightCollapsed,
  onToggleLeft,
  onToggleRight,
}: TopBarProps) {
  return (
    <header className="cs-topbar">
      <div className="cs-topbar-left">
        <div className="cs-brand">
          <span className="cs-brand-mark" aria-hidden="true" />
          <span className="cs-brand-name">ChangeScope</span>
          <span className="cs-brand-tag">v1.0</span>
        </div>
        <div className="cs-topbar-divider" aria-hidden="true" />
        <div className="cs-topbar-meta" title={repositoryName ?? undefined}>
          {repositoryName ? repositoryName : 'Developer Intelligence Platform'}
        </div>
      </div>

      <div className="cs-topbar-controls" role="group" aria-label="Workspace panels">
        <button
          type="button"
          className={`cs-panel-toggle ${!leftCollapsed ? 'cs-panel-toggle--active' : ''}`}
          aria-pressed={!leftCollapsed}
          onClick={onToggleLeft}
          title={leftCollapsed ? 'Expand Explorer sidebar' : 'Collapse Explorer sidebar'}
        >
          Explorer
        </button>
        <button
          type="button"
          className={`cs-panel-toggle ${!rightCollapsed ? 'cs-panel-toggle--active' : ''}`}
          aria-pressed={!rightCollapsed}
          onClick={onToggleRight}
          title={rightCollapsed ? 'Expand Inspector sidebar' : 'Collapse Inspector sidebar'}
        >
          Inspector
        </button>
      </div>
    </header>
  );
}
