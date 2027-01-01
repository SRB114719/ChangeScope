import { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import type { DependencyFlowNode } from '../graph/transform';
import type { GraphNodeType } from '../types/graph';

const TYPE_CLASS_MAP: Record<GraphNodeType, string> = {
  Module: 'cs-node--module',
  Class: 'cs-node--class',
  Function: 'cs-node--function',
  Method: 'cs-node--method',
};

function DependencyNodeComponent({ data }: NodeProps<DependencyFlowNode>) {
  const { graphNode, isSelected, isNeighbor, isDimmed, incomingCount, outgoingCount } = data;
  const secondaryLabel =
    graphNode.type === 'Module'
      ? graphNode.relative_path
      : `${graphNode.module}${graphNode.line_number ? `:${graphNode.line_number}` : ''}`;

  const classNames = [
    'cs-node',
    TYPE_CLASS_MAP[graphNode.type],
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
        {(incomingCount > 0 || outgoingCount > 0) && (
          <span className="cs-node-degree" aria-label="Incoming and outgoing relationships">
            {incomingCount}↓ {outgoingCount}↑
          </span>
        )}
      </div>
      <div className="cs-node-label">{graphNode.name}</div>
      <div className="cs-node-sublabel">{secondaryLabel}</div>
      <Handle type="source" position={Position.Right} className="cs-node-handle" />
    </div>
  );
}

export const DependencyNode = memo(DependencyNodeComponent);
