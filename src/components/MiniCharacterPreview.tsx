import React from 'react';
import type { CharacterBlock } from '../types/cad';
import { parseCellKey } from '../utils/blockUtils';

interface MiniCharacterPreviewProps {
  character: CharacterBlock;
  size?: number; // canvas size in px
}

export const MiniCharacterPreview: React.FC<MiniCharacterPreviewProps> = ({ character, size = 64 }) => {
  if (!character || !character.dots || character.dots.length === 0) {
    return (
      <div className="mini-preview-empty" style={{ width: size, height: size }}>
        <span>(empty)</span>
      </div>
    );
  }

  const cells = character.dots.map(parseCellKey);
  let minC = Infinity, maxC = -Infinity, minR = Infinity, maxR = -Infinity;
  cells.forEach(c => {
    if (c.col < minC) minC = c.col;
    if (c.col > maxC) maxC = c.col;
    if (c.row < minR) minR = c.row;
    if (c.row > maxR) maxR = c.row;
  });

  const widthCols = Math.max(1, maxC - minC + 1);
  const heightRows = Math.max(1, maxR - minR + 1);

  // Padding inside preview SVG
  const padding = 10;
  const availableW = size - padding * 2;
  const availableH = size - padding * 2;

  // Spacing calculation for hex grid
  const cellSpacingX = availableW / Math.max(2, widthCols);
  const cellSpacingY = availableH / Math.max(2, heightRows);
  const dotRadius = Math.max(1.5, Math.min(cellSpacingX, cellSpacingY) * 0.35);

  return (
    <svg className="mini-preview-svg" width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <rect width={size} height={size} rx="8" fill="#f8fafc" stroke="#e2e8f0" strokeWidth="1" />
      <g transform={`translate(${padding}, ${padding})`}>
        {cells.map((cell, idx) => {
          const relC = cell.col - minC;
          const relR = cell.row - minR;
          // Staggered offset for odd rows
          const hexOffset = (cell.row % 2 !== 0) ? (cellSpacingX * 0.4) : 0;
          const cx = relC * cellSpacingX + cellSpacingX / 2 + hexOffset;
          const cy = relR * cellSpacingY + cellSpacingY / 2;

          return (
            <circle
              key={idx}
              cx={cx}
              cy={cy}
              r={dotRadius}
              fill="#0f172a"
            />
          );
        })}
      </g>
    </svg>
  );
};
