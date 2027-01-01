import { TopBar } from './TopBar';
import { ExplorerPanel } from './ExplorerPanel';
import { GraphCanvas } from './GraphCanvas';
import { InspectorPanel } from './InspectorPanel';

export function AppShell() {
  return (
    <div className="cs-shell">
      <TopBar />
      <main className="cs-workspace">
        <ExplorerPanel />
        <GraphCanvas />
        <InspectorPanel />
      </main>
    </div>
  );
}
