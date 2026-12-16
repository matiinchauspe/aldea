/** Zero imports: aldea's web client bundles this file, so no node builtin can leak in. */

export const BAR_CELLS = 15;
export const TOKENS_PER_CELL = 20_000;

function clampCell(cell: number): number {
  return Math.max(0, Math.min(BAR_CELLS, cell));
}

export interface ContextTrack {
  cells: number;
  thresholdCell: number;
  beforeFilled: number;
  beforeEmpty: number;
  overFilled: number;
  overEmpty: number;
  flagged: boolean;
  hasSample: boolean;
}

export function computeContextTrack(tokens: number | undefined, thresholdTokens: number): ContextTrack {
  const thresholdCell = clampCell(Math.round(thresholdTokens / TOKENS_PER_CELL));
  const afterCells = BAR_CELLS - thresholdCell;
  const filledCell = tokens === undefined ? 0 : clampCell(Math.round(tokens / TOKENS_PER_CELL));

  const beforeFilled = Math.min(filledCell, thresholdCell);
  const overFilled = Math.min(Math.max(filledCell - thresholdCell, 0), afterCells);

  return {
    cells: BAR_CELLS,
    thresholdCell,
    beforeFilled,
    beforeEmpty: thresholdCell - beforeFilled,
    overFilled,
    overEmpty: afterCells - overFilled,
    flagged: tokens !== undefined && tokens >= thresholdTokens,
    hasSample: tokens !== undefined,
  };
}
