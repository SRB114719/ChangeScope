import { Background, BackgroundVariant, Controls, ReactFlow } from '@xyflow/react';
import type { DependencyGraphResponse } from '../types/graph';
import type { RepositoryScanResponse } from '../types/repository';

interface GraphCanvasProps {
  scanResult: RepositoryScanResponse | null;
  isScanning: boolean;
  graphResult: DependencyGraphResponse | null;
  isGeneratingGraph: boolean;
}

export function GraphCanvas({
  scanResult,
  isScanning,
  graphResult,
  isGeneratingGraph,
}: GraphCanvasProps) {
  let heading = 'Dependency Graph Canvas';
  let description =
    'Interactive graph viewport powered by React Flow. Scan a repository and generate its dependency graph to inspect structure statistics; full interactive visualisation arrives in M4.';

  if (isScanning) {
    heading = 'Scanning Repository…';
    description = 'Indexing Python files and package structure.';
  } else if (isGeneratingGraph) {
    heading = 'Building Dependency Graph…';
    description = 'Parsing Python AST definitions and resolving internal imports.';
  } else if (graphResult) {
    const { summary } = graphResult;
    heading = `${summary.repository_name} — ${summary.total_nodes} nodes, ${summary.total_edges} edges`;
    description =
      'Static dependency graph constructed. Interactive React Flow node and edge rendering will be implemented in M4.';
  } else if (scanResult) {
    heading = `${scanResult.summary.repository_name} — ${scanResult.summary.total_files} Python file${
      scanResult.summary.total_files === 1 ? '' : 's'
    } discovered`;
    description =
      'Repository scan complete. Click "Generate Dependency Graph" in the left panel to run static AST analysis.';
  }

  return (
    <section className="cs-canvas-stage" aria-label="Dependency graph canvas">
      <ReactFlow nodes={[]} edges={[]} proOptions={{ hideAttribution: true }}>
        <Background
          variant={BackgroundVariant.Dots}
          gap={24}
          size={1.2}
          color="var(--grid-dot)"
        />
        <Controls showInteractive={false} />
      </ReactFlow>
      <div className="cs-canvas-overlay">
        <div className="cs-canvas-card">
          <h2>{heading}</h2>
          <p>{description}</p>
        </div>
      </div>
    </section>
  );
}
