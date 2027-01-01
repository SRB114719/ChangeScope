export function InspectorPanel() {
  return (
    <aside className="cs-panel cs-panel--right" aria-label="Context and analysis">
      <div className="cs-panel-header">
        <h2 className="cs-panel-title">Context &amp; Analysis</h2>
      </div>
      <div className="cs-panel-body">
        <p className="cs-empty-note">
          Select a component once a dependency graph is loaded to inspect affected modules and
          recommended regression tests.
        </p>
      </div>
    </aside>
  );
}
