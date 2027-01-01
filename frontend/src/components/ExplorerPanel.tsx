export function ExplorerPanel() {
  return (
    <aside className="cs-panel cs-panel--left" aria-label="Repository explorer">
      <div className="cs-panel-header">
        <h2 className="cs-panel-title">Repository Explorer</h2>
      </div>
      <div className="cs-panel-body">
        <p className="cs-empty-note">
          No repository loaded. Repository indexing and file navigation will be connected in a
          subsequent milestone.
        </p>
      </div>
    </aside>
  );
}
