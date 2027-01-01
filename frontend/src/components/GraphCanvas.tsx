import { Background, BackgroundVariant, Controls, ReactFlow } from '@xyflow/react';
import type { RepositoryScanResponse } from '../types/repository';

interface GraphCanvasProps {
  scanResult: RepositoryScanResponse | null;
  isScanning: boolean;
}

export function GraphCanvas({ scanResult, isScanning }: GraphCanvasProps) {
  let heading = 'Dependency Graph Canvas';
  let description =
    'Interactive graph viewport powered by React Flow. Code dependency nodes and impact edges will render here once dependency graph generation is implemented in M3.';

  if (isScanning) {
    heading = 'Scanning Repository…';
    description = 'Indexing Python files and package structure.';
  } else if (scanResult) {
    heading = `${scanResult.summary.repository_name} — ${scanResult.summary.total_files} Python file${
      scanResult.summary.total_files === 1 ? '' : 's'
    } discovered`;
    description =
      'Repository scan complete. Dependency graph generation and change-impact analysis are scheduled for upcoming milestones.';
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
