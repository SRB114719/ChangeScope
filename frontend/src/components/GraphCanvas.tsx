import { Background, BackgroundVariant, Controls, ReactFlow } from '@xyflow/react';

export function GraphCanvas() {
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
          <h2>Dependency Graph Canvas</h2>
          <p>
            Interactive graph viewport powered by React Flow. Code dependency nodes and impact
            edges will render here once repository analysis is implemented.
          </p>
        </div>
      </div>
    </section>
  );
}
