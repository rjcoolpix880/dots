import type { CharacterBlock, EquationBlock, GridCell, MainCanvasState } from '../types/cad';

export const getCellKey = (col: number, row: number): string => `${col},${row}`;

export const parseCellKey = (key: string): GridCell => {
  const [c, r] = key.split(',');
  return { col: parseInt(c, 10), row: parseInt(r, 10) };
};

export const CHAR_BASELINE_ORIGIN: GridCell = { col: 10, row: 10 };
export const EQ_BASELINE_ORIGIN: GridCell = { col: 100, row: 100 };
export const MAIN_CANVAS_CENTER_ORIGIN: GridCell = { col: 250, row: 250 };

/**
 * Calculates hex-grid staggered row correction when moving or placing dots relative to an origin.
 */
export const getShiftedCell = (target: GridCell, ref: GridCell, dx: number, dy: number): GridCell => {
  const originalRow = ref.row + dy;
  let correction = 0;
  
  if (ref.row % 2 === 0 && target.row % 2 !== 0 && originalRow % 2 !== 0) correction = 1;
  if (ref.row % 2 !== 0 && target.row % 2 === 0 && originalRow % 2 === 0) correction = -1;
  
  return {
    col: target.col + dx + correction,
    row: target.row + dy
  };
};

/**
 * Resolves a character block placed at a given target origin into absolute dot keys on the destination grid.
 * By default, aligns character's baseline origin (10, 10) onto targetOrigin.
 */
export const flattenCharacter = (
  character: CharacterBlock,
  targetOrigin: GridCell,
  refOrigin: GridCell = CHAR_BASELINE_ORIGIN
): Set<string> => {
  const result = new Set<string>();
  if (!character || !character.dots) return result;

  character.dots.forEach(dotKey => {
    const cell = parseCellKey(dotKey);
    const dx = cell.col - refOrigin.col;
    const dy = cell.row - refOrigin.row;
    const shifted = getShiftedCell(targetOrigin, refOrigin, dx, dy);
    result.add(getCellKey(shifted.col, shifted.row));
  });

  return result;
};

/**
 * Resolves an equation block into absolute dot keys on the destination grid.
 * By default, aligns equation's center baseline origin (100, 100) onto targetOrigin.
 */
export const flattenEquation = (
  equation: EquationBlock,
  charactersMap: Map<string, CharacterBlock>,
  targetOrigin: GridCell = EQ_BASELINE_ORIGIN,
  refOrigin: GridCell = EQ_BASELINE_ORIGIN
): Set<string> => {
  const result = new Set<string>();
  if (!equation) return result;

  // 1. Resolve character block instances placed in this equation
  if (equation.characterInstances) {
    equation.characterInstances.forEach(charInst => {
      const charBlock = charactersMap.get(charInst.characterId);
      if (charBlock) {
        // Offset character instance relative to equation refOrigin (100, 100)
        const dx = charInst.origin.col - refOrigin.col;
        const dy = charInst.origin.row - refOrigin.row;
        const absoluteCharOrigin = getShiftedCell(targetOrigin, refOrigin, dx, dy);
        const charDots = flattenCharacter(charBlock, absoluteCharOrigin, CHAR_BASELINE_ORIGIN);
        charDots.forEach(key => result.add(key));
      }
    });
  }

  // 2. Add manual dots in this equation
  if (equation.manualDots) {
    equation.manualDots.forEach(manualDotKey => {
      const cell = parseCellKey(manualDotKey);
      const dx = cell.col - refOrigin.col;
      const dy = cell.row - refOrigin.row;
      const shifted = getShiftedCell(targetOrigin, refOrigin, dx, dy);
      result.add(getCellKey(shifted.col, shifted.row));
    });
  }

  return result;
};

/**
 * Resolves the entire Main Canvas state into a single set of absolute ON dot keys for rendering & export.
 */
export const flattenMainCanvas = (
  mainCanvas: MainCanvasState,
  equationsMap: Map<string, EquationBlock>,
  charactersMap: Map<string, CharacterBlock>
): Set<string> => {
  const result = new Set<string>();
  if (!mainCanvas) return result;

  // 1. Resolve equation instances on main canvas
  if (mainCanvas.equationInstances) {
    mainCanvas.equationInstances.forEach(eqInst => {
      const eqBlock = equationsMap.get(eqInst.equationId);
      if (eqBlock) {
        const eqDots = flattenEquation(eqBlock, charactersMap, eqInst.origin, EQ_BASELINE_ORIGIN);
        eqDots.forEach(key => result.add(key));
      }
    });
  }

  // 2. Resolve direct character instances on main canvas (if any)
  if (mainCanvas.characterInstances) {
    mainCanvas.characterInstances.forEach(charInst => {
      const charBlock = charactersMap.get(charInst.characterId);
      if (charBlock) {
        const charDots = flattenCharacter(charBlock, charInst.origin, CHAR_BASELINE_ORIGIN);
        charDots.forEach(key => result.add(key));
      }
    });
  }

  // 3. Resolve direct manual dots on main canvas
  if (mainCanvas.manualDots) {
    mainCanvas.manualDots.forEach(key => result.add(key));
  }

  return result;
};

/**
 * Computes bounding box (cols, rows) for a character block's dots.
 */
export const computeCharacterBoundingBox = (dots: string[]): { width: number; height: number; minCol: number; minRow: number } => {
  if (dots.length === 0) return { width: 1, height: 1, minCol: 0, minRow: 0 };
  let minCol = Infinity, maxCol = -Infinity;
  let minRow = Infinity, maxRow = -Infinity;

  dots.forEach(key => {
    const { col, row } = parseCellKey(key);
    if (col < minCol) minCol = col;
    if (col > maxCol) maxCol = col;
    if (row < minRow) minRow = row;
    if (row > maxRow) maxRow = row;
  });

  return {
    width: Math.max(1, maxCol - minCol + 1),
    height: Math.max(1, maxRow - minRow + 1),
    minCol,
    minRow
  };
};

/**
 * Normalizes dots of a character so top-left dot starts at (0,0).
 */
export const normalizeDotsToOrigin = (dots: string[]): { normalizedDots: string[]; width: number; height: number } => {
  if (dots.length === 0) return { normalizedDots: [], width: 1, height: 1 };
  const bbox = computeCharacterBoundingBox(dots);

  const normalizedDots = dots.map(key => {
    const { col, row } = parseCellKey(key);
    return getCellKey(col - bbox.minCol, row - bbox.minRow);
  });

  return {
    normalizedDots,
    width: bbox.width,
    height: bbox.height
  };
};

export interface LaserExportMatrix {
  version: string;
  spacingX: number;
  spacingY: number;
  minCol: number;
  maxCol: number;
  minRow: number;
  maxRow: number;
  rowCount: number;
  colCount: number;
  rows: number[][];
}

/**
 * Converts dot coordinates and sizes into a 2D row-indexed matrix of hole sizes in pixels for CAD/Grasshopper import.
 */
export const generateLaserRowMatrix = (
  dotsInput: string[] | Set<string> | Map<string, number> | Record<string, number>,
  defaultOnSize: number = 24,
  unitSpacing: number = 32
): LaserExportMatrix => {
  const sizeMap = new Map<string, number>();

  if (dotsInput instanceof Map) {
    dotsInput.forEach((val, key) => sizeMap.set(key, val));
  } else if (Array.isArray(dotsInput) || dotsInput instanceof Set) {
    dotsInput.forEach(key => sizeMap.set(key, defaultOnSize));
  } else if (typeof dotsInput === 'object' && dotsInput !== null) {
    Object.entries(dotsInput).forEach(([k, v]) => sizeMap.set(k, Number(v)));
  }

  const BASE_SPACING = Math.max(1, unitSpacing);
  const SPACING_X = BASE_SPACING;
  const SPACING_Y = BASE_SPACING * (Math.sqrt(3) / 2);


  if (sizeMap.size === 0) {
    return {
      version: '2.0',
      spacingX: SPACING_X,
      spacingY: SPACING_Y,
      minCol: 0,
      maxCol: 0,
      minRow: 0,
      maxRow: 0,
      rowCount: 0,
      colCount: 0,
      rows: []
    };
  }

  let minCol = Infinity, maxCol = -Infinity;
  let minRow = Infinity, maxRow = -Infinity;

  sizeMap.forEach((_, key) => {
    const { col, row } = parseCellKey(key);
    if (col < minCol) minCol = col;
    if (col > maxCol) maxCol = col;
    if (row < minRow) minRow = row;
    if (row > maxRow) maxRow = row;
  });

  const rowCount = maxRow - minRow + 1;
  const colCount = maxCol - minCol + 1;

  const rows: number[][] = Array.from({ length: rowCount }, () => new Array(colCount).fill(0));

  sizeMap.forEach((size, key) => {
    const { col, row } = parseCellKey(key);
    const rIdx = row - minRow;
    const cIdx = col - minCol;
    if (rIdx >= 0 && rIdx < rowCount && cIdx >= 0 && cIdx < colCount) {
      rows[rIdx][cIdx] = size;
    }
  });

  return {
    version: '2.0',
    spacingX: SPACING_X,
    spacingY: SPACING_Y,
    minCol,
    maxCol,
    minRow,
    maxRow,
    rowCount,
    colCount,
    rows
  };
};

