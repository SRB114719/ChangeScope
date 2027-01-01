import { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import type { DependencyFlowNode } from '../graph/transform';
import type { GraphNodeType } from '../types/graph';
import type { ImpactLevel } from '../types/impact';

const TYPE_CLASS_MAP: Record<GraphNodeType, string> = {
  Module: 'cs-node--module',
  Class: 'cs-node--class',
  Function: 'cs-node--function',
  Method: 'cs-node--method',
};

const IMPACT_CLASS_MAP: Record<ImpactLevel, string> = {
  Changed: 'cs-node--impact-changed',
  Direct: 'cs-node--impact-direct',
  Indirect: 'cs-node--impact-indirect',
};

function DependencyNodeComponent({ data }: NodeProps<DependencyFlowNode>) {
  const {
    graphNode,
    isSelected,
    isNeighbor,
    isDimmed,
    incomingCount,
    outgoingCount,
    impactLevel,
    testStatus,
  } = data;

  const secondaryLabel =
    graphNode.type === 'Module'
      ? graphNode.relative_path
      : `${graphNode.module}${graphNode.line_number ? `:${graphNode.line_number}` : ''}`;

  const classNames = [
    'cs-node',
    TYPE_CLASS_MAP[graphNode.type],
    impactLevel ? IMPACT_CLASS_MAP[impactLevel] : '',
    testStatus === 'unmapped' ? 'cs-node--test-gap' : '',
    isSelected ? 'cs-node--selected' : '',
    isNeighbor ? 'cs-node--neighbor' : '',
    isDimmed ? 'cs-node--dimmed' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classNames} title={graphNode.qualified_name}>
      <Handle type="target" position={Position.Left} className="cs-node-handle" />
      <div className="cs-node-header">
        <span className="cs-node-type">{graphNode.type}</span>
        <span className="cs-node-badges">
          {testStatus === 'mapped' && (
            <span className="cs-node-test-dot cs-node-test-dot--mapped" title="Has mapped tests" />
          )}
          {testStatus === 'unmapped' && (
            <span className="cs-node-test-dot cs-node-test-dot--gap" title="No mapped tests discovered" />
          )}
          {impactLevel ? (
            <span
              className={`cs-node-impact-pill cs-node-impact-pill--${impactLevel.toLowerCase()}`}
            >
              {impactLevel}
            </span>
          ) : (
            (incomingCount > 0 || outgoingCount > 0) && (
              <span className="cs-node-degree" aria-label="Incoming and outgoing relationships">
                {incomingCount}↓ {outgoingCount}↑
              </span>
            )
          )}
        </span>
      </div>
      <div className="cs-node-label">{graphNode.name}</div>
      <div className="cs-node-sublabel">{secondaryLabel}</div>
      <Handle type="source" position={Position.Right} className="cs-node-handle" />
    </div>
  );
}

export const DependencyNode = memo(DependencyNodeComponent);
