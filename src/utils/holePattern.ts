import type { CharacterBlock, EquationBlock, PackingState, PlacedPackedCharacter, ProjectState } from '../types/cad';
import type { LaserExportMatrix } from './blockUtils';
import type { PanelCellBounds } from './equationPacking';
import { flattenEquation, flattenMainCanvas, generateLaserRowMatrix, getCellKey, parseCellKey } from './blockUtils';
import { computeBorderZone, getMainPanelCellBounds } from './equationPacking';

/**
 * Everything that decides the final hole sizes on the panel.
 * Step 4 draws with these functions and Save Project writes with them, so the screen and the file cannot disagree.
 */

export const DEFAULT_PACKING_STATE: PackingState = {
  onDotSize: 24,
  offDotSize: 8,
  packedDotSize: 18,
  randomPercent: 0,
  randomSeed: 1,
  packingSeed: 1,
  fadeEnabled: false,
  fadeStart: 20, // % from bottom
  fadeEnd: 80,
  fadeSmoothness: 30, // noise amplitude %
  fadeSeed: 42,
  fadeSoftness: 0,
  fadeEquationUnits: false,
  fadeLetterUnits: false,
  eqFadeStart: 20,
  eqFadeEnd: 80,
  letterFadeStart: 20,
  letterFadeEnd: 80,
  previewEnabled: false,
  previewPanelColor: '#8c4a2f', // Corten steel
  previewHoleColor: '#ffffff',
  selectedCategories: ['letters_upper', 'letters_lower', 'greek', 'numbers'],
  packingBorder: 1,
  packedWithBorder: 1,
  packedCharacters: []
};

// --- Seeded PRNG & Blue Noise Generator ---
export function mulberry32(a: number) {
  return function() {
    let t = (a += 0x6D2B79F5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Stable deterministic PRNG for a grid cell based on coordinates and a seed
function getCellRng(col: number, row: number, seed: number): number {
  const h = Math.imul(col, 374761393) ^ Math.imul(row, 668265263) ^ Math.imul(seed, 1023);
  let t = (h + 0x6D2B79F5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const TILE_SIZE = 64;

export function generateBlueNoiseTile(seed: number): Float32Array {
  const total = TILE_SIZE * TILE_SIZE;
  const matrix = new Float32Array(total);
  const minDistSq = new Float32Array(total).fill(Infinity);
  
  const rng = mulberry32(seed);

  const unplaced: number[] = [];
  for (let i = 0; i < total; i++) unplaced.push(i);

  const getToroidalDistSq = (r1: number, c1: number, r2: number, c2: number) => {
    let dr = Math.abs(r1 - r2);
    if (dr > TILE_SIZE / 2) dr = TILE_SIZE - dr;
    let dc = Math.abs(c1 - c2);
    if (dc > TILE_SIZE / 2) dc -= TILE_SIZE;
    return dr * dr + dc * dc;
  };

  const firstIdx = Math.floor(rng() * unplaced.length);
  let currentIdx = unplaced[firstIdx];
  unplaced.splice(firstIdx, 1);

  const CANDIDATE_COUNT = 32;

  for (let k = 0; k < total; k++) {
    const rK = Math.floor(currentIdx / TILE_SIZE);
    const cK = currentIdx % TILE_SIZE;

    matrix[currentIdx] = (k + 0.5) / total;
    minDistSq[currentIdx] = -1;

    for (let i = 0; i < unplaced.length; i++) {
      const uIdx = unplaced[i];
      const rU = Math.floor(uIdx / TILE_SIZE);
      const cU = uIdx % TILE_SIZE;
      const dSq = getToroidalDistSq(rU, cU, rK, cK);
      if (dSq < minDistSq[uIdx]) {
        minDistSq[uIdx] = dSq;
      }
    }

    if (unplaced.length === 0) break;

    let bestCandidateUnplacedIdx = 0;
    let maxMinDist = -1;

    const numCandidates = Math.min(CANDIDATE_COUNT, unplaced.length);
    for (let c = 0; c < numCandidates; c++) {
      const randIdx = Math.floor(rng() * unplaced.length);
      const candidateCell = unplaced[randIdx];
      const dSq = minDistSq[candidateCell];

      if (dSq > maxMinDist) {
        maxMinDist = dSq;
        bestCandidateUnplacedIdx = randIdx;
      }
    }

    currentIdx = unplaced[bestCandidateUnplacedIdx];
    unplaced.splice(bestCandidateUnplacedIdx, 1);
  }

  return matrix;
}

export interface FadeResult {
  onSet: Set<string>;
  /** For blended cells only: how far the dot size sits toward its current state (1 = unchanged). */
  flipAmount: Map<string, number>;
}

/** Dots that land inside the panel. */
export const cropDotsToPanel = (dots: Set<string>, panel: PanelCellBounds): Set<string> => {
  const set = new Set<string>();
  dots.forEach(key => {
    const { col, row } = parseCellKey(key);
    if (col >= panel.minCol && col <= panel.maxCol && row >= panel.minRow && row <= panel.maxRow) set.add(key);
  });
  return set;
};

/**
 * Packed letters that still have room next to the current equations.
 * Letters that an equation has since been moved onto are left out; every other letter stays exactly where it was packed.
 */
export const getActivePackedCharacters = (
  letters: PlacedPackedCharacter[],
  panelDots: Set<string>,
  border: number
): PlacedPackedCharacter[] => {
  if (letters.length === 0) return letters;
  const zone = computeBorderZone(panelDots, border);
  return letters.filter(l => !l.dots.some(k => panelDots.has(k) || zone.has(k)));
};

/** Final ON dots (equations + packed letters + fade). */
export const computeFade = (params: {
  panel: PanelCellBounds;
  settings: PackingState;
  panelDots: Set<string>;
  packedDots: Set<string>;
  packedLetters: PlacedPackedCharacter[];
  equationUnitDots: string[][];
}): FadeResult => {
  const { panel: bbox, settings, panelDots, packedDots, packedLetters, equationUnitDots } = params;
  const { fadeEnabled, fadeStart, fadeEnd, fadeSmoothness, fadeSeed } = settings;
  const fadeSoftness = settings.fadeSoftness ?? 0;
  const eqFadeStart = settings.eqFadeStart ?? fadeStart;
  const eqFadeEnd = settings.eqFadeEnd ?? fadeEnd;
  const letterFadeStart = settings.letterFadeStart ?? fadeStart;
  const letterFadeEnd = settings.letterFadeEnd ?? fadeEnd;

  const baselineSet = new Set<string>(panelDots);
  packedDots.forEach(key => baselineSet.add(key));
  const flipAmount = new Map<string, number>();
  if (!fadeEnabled) return { onSet: baselineSet, flipAmount };

  const fadedSet = new Set<string>();
  const heightInRows = bbox.maxRow - bbox.minRow;
  const s = fadeStart / 100;
  const e = fadeEnd / 100;
  const smoothness = fadeSmoothness / 100;

  const flipProbability = (noisyDist: number, start = s, end = e) => {
    let p = 0;
    if (end > start) {
      p = (noisyDist - start) / (end - start);
    } else {
      p = noisyDist >= start ? 1 : 0;
    }
    return Math.max(0, Math.min(1, p));
  };

  // Whole-unit flipping: every dot of an equation / packed letter shares one flip decision,
  // made at the unit's center row so the unit follows the same gradient as the background.
  const unitDecision = new Map<string, { p: number; flip: boolean }>();
  const addUnits = (units: string[][], salt: number, start: number, end: number) => {
    units.forEach(unitDots => {
      const inside = unitDots.filter(k => {
        const { col, row } = parseCellKey(k);
        return col >= bbox.minCol && col <= bbox.maxCol && row >= bbox.minRow && row <= bbox.maxRow;
      });
      if (inside.length === 0) return;
      let minC = Infinity, minR = Infinity, sumR = 0, sumC = 0;
      inside.forEach(k => {
        const { col, row } = parseCellKey(k);
        sumR += row; sumC += col;
        if (row < minR || (row === minR && col < minC)) { minR = row; minC = col; }
      });
      const cRow = sumR / inside.length;
      const cCol = Math.round(sumC / inside.length);
      const yPct = heightInRows > 0 ? (cRow - bbox.minRow) / heightInRows : 0;
      const noise = (getCellRng(cCol, Math.round(cRow), fadeSeed) - 0.5) * smoothness;
      const p = flipProbability((1 - yPct) + noise, start / 100, end / 100);
      const flip = getCellRng(minC, minR, fadeSeed + salt) < p;
      const decision = { p, flip };
      inside.forEach(k => unitDecision.set(k, decision));
    });
  };
  if (settings.fadeEquationUnits) addUnits(equationUnitDots, 7000, eqFadeStart, eqFadeEnd);
  if (settings.fadeLetterUnits) addUnits(packedLetters.map(pc => pc.dots), 9000, letterFadeStart, letterFadeEnd);

  for (let r = bbox.minRow; r <= bbox.maxRow; r++) {
    const y_pct = heightInRows > 0 ? (r - bbox.minRow) / heightInRows : 0;
    const dist = 1 - y_pct; // 1 at top, 0 at bottom

    for (let c = bbox.minCol; c <= bbox.maxCol; c++) {
      const key = getCellKey(c, r);
      const originallyOn = baselineSet.has(key);

      // Generate stable random value for this cell
      const randVal = getCellRng(c, r, fadeSeed);

      // Apply noise to distance
      const noise = (randVal - 0.5) * smoothness;
      const noisyDist = dist + noise;

      // Calculate flip probability (unit dots use their unit's shared decision)
      const unit = unitDecision.get(key);
      const p = unit ? unit.p : flipProbability(noisyDist);

      // Use a second derived random value for flipping to avoid correlation with the noise
      const randVal2 = getCellRng(c, r, fadeSeed + 5000);

      const shouldFlip = unit ? unit.flip : randVal2 < p;
      const isOn = shouldFlip ? !originallyOn : originallyOn;

      if (isOn) {
        fadedSet.add(key);
      }

      // Fade size blend (background dots only; equations and packed letters are never blended).
      // On each side of the fade midpoint, the odd-one-out dots move toward the surrounding size:
      // - below the midpoint (p < 0.5): the few FLIPPED dots (big in a small field) shrink back
      // - above the midpoint (p > 0.5): the few UNFLIPPED dots (small in a big field) grow
      // No effect at the midpoint; strongest at the ends of the fade.
      // Stored value = how far the dot sits toward its current state (1 = unchanged).
      const isMinority = p < 0.5 ? shouldFlip : p > 0.5 ? !shouldFlip : false;
      if (fadeSoftness > 0 && !originallyOn && isMinority) {
        const strength = Math.abs(p - 0.5) * 2;
        flipAmount.set(key, 1 - fadeSoftness * strength);
      }
    }
  }
  return { onSet: fadedSet, flipAmount };
};

export interface HoleInfo {
  isOn: boolean;
  isOriginalDot: boolean;
  isPackedDot: boolean;
  size: number; // hole diameter in px
}

/** Returns a lookup giving the final state and diameter of any hole on the panel. */
export const createHoleLookup = (params: {
  settings: PackingState;
  fade: FadeResult;
  panelDots: Set<string>;
  packedDots: Set<string>;
  blueNoiseTile: Float32Array | null; // only needed when randomPercent > 0
}) => {
  const { settings, fade, panelDots, packedDots, blueNoiseTile } = params;
  const { onDotSize, offDotSize, packedDotSize } = settings;
  const threshold = settings.randomPercent / 100;
  const maxShift = Math.max(0, (onDotSize - offDotSize) / 2);

  const getStateDotSize = (on: boolean, isOriginalDot: boolean, isPackedDot: boolean, sizeShift: number): number => {
    if (on) {
      if (isPackedDot && !isOriginalDot) {
        const minAllowed = Math.min(onDotSize, offDotSize);
        const maxAllowed = Math.max(onDotSize, offDotSize);
        return Math.max(minAllowed, Math.min(maxAllowed, packedDotSize - sizeShift));
      }
      return Math.max(1, onDotSize - sizeShift);
    }
    const baseSize = isPackedDot ? onDotSize - (packedDotSize - offDotSize) : offDotSize;
    return Math.max(0.5, baseSize + sizeShift);
  };

  return (col: number, row: number): HoleInfo => {
    const key = getCellKey(col, row);
    const isOn = fade.onSet.has(key);
    const isOriginalDot = panelDots.has(key);
    const isPackedDot = packedDots.has(key);

    // Blue noise randomized sizing
    let sizeShift = 0;
    if (threshold > 0 && blueNoiseTile) {
      const tileR = ((row % TILE_SIZE) + TILE_SIZE) % TILE_SIZE;
      const tileC = ((col % TILE_SIZE) + TILE_SIZE) % TILE_SIZE;
      const bnVal = blueNoiseTile[tileR * TILE_SIZE + tileC];
      if (bnVal < threshold) sizeShift = (bnVal / threshold) * maxShift;
    }

    let size = getStateDotSize(isOn, isOriginalDot, isPackedDot, sizeShift);
    // Fade size blend: the dot sits part way between its other state and its current state
    const t = fade.flipAmount.get(key);
    if (t !== undefined) {
      const original = getStateDotSize(!isOn, isOriginalDot, isPackedDot, sizeShift);
      size = original + (size - original) * t;
    }
    return { isOn, isOriginalDot, isPackedDot, size };
  };
};

/** Final hole diameters for the whole panel, in the row format the Grasshopper script reads. */
export const computeHoleMatrix = (project: ProjectState): LaserExportMatrix => {
  const charactersMap = new Map<string, CharacterBlock>(project.characters.map(c => [c.id, c]));
  const equationsMap = new Map<string, EquationBlock>(project.equations.map(e => [e.id, e]));
  const settings = { ...DEFAULT_PACKING_STATE, ...project.packingState };
  const panel = getMainPanelCellBounds(project.panelWidth, project.panelHeight);

  const panelDots = cropDotsToPanel(flattenMainCanvas(project.mainCanvas, equationsMap, charactersMap), panel);
  const packedLetters = getActivePackedCharacters(settings.packedCharacters, panelDots, settings.packedWithBorder);
  const packedDots = new Set(packedLetters.flatMap(l => l.dots));
  const equationUnitDots = project.mainCanvas.equationInstances.flatMap(inst => {
    const eq = equationsMap.get(inst.equationId);
    return eq ? [Array.from(flattenEquation(eq, charactersMap, inst.origin))] : [];
  });

  const fade = computeFade({ panel, settings, panelDots, packedDots, packedLetters, equationUnitDots });
  const getHole = createHoleLookup({
    settings, fade, panelDots, packedDots,
    blueNoiseTile: settings.randomPercent > 0 ? generateBlueNoiseTile(settings.randomSeed) : null
  });

  const sizes = new Map<string, number>();
  for (let r = panel.minRow; r <= panel.maxRow; r++) {
    for (let c = panel.minCol; c <= panel.maxCol; c++) {
      sizes.set(getCellKey(c, r), Number(getHole(c, r).size.toFixed(2)));
    }
  }
  return generateLaserRowMatrix(sizes, settings.onDotSize, project.unitSpacing);
};
