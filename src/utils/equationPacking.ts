import type { CharacterBlock, EquationBlock, GridCell } from '../types/cad';
import { flattenEquation, getCellKey, parseCellKey } from './blockUtils';

/** Settings for packing equation blocks into the main canvas panel. */
export interface EquationPackingSettings {
  borderDots: number;          // Empty dots required between any two equations (1 = same as Step 4 packing)
  sameEquationSpacing?: number; // Empty dots required between two copies of the SAME equation (0 = off)
  edgeMargin: number;          // Empty dots kept inside the panel edge
  forceInside: boolean;        // true = every dot must land inside the panel; false = may overhang edges after inside pass
  seed: number;
  maxUsesPerEquation: number;  // 0 = unlimited (counts hand-placed copies too)
  selectedEquationIds?: string[]; // undefined = all equations selected
}

export const DEFAULT_EQUATION_PACKING: EquationPackingSettings = {
  borderDots: 2,
  sameEquationSpacing: 12,
  edgeMargin: 0,
  forceInside: true,
  seed: 1,
  maxUsesPerEquation: 3
};

export interface PanelCellBounds {
  minCol: number;
  maxCol: number;
  minRow: number;
  maxRow: number;
}

/**
 * Panel cells on the 500×500 main canvas, centered.
 * The first row is always odd so the hex stagger starts the same way at every panel height
 * (the CAD side reads rows by index).
 */
export const getMainPanelCellBounds = (panelWidth: number, panelHeight: number, gridSize = 500): PanelCellBounds => {
  const cols = Math.max(1, Math.round(panelWidth));
  const rows = Math.max(1, Math.round(panelHeight / (Math.sqrt(3) / 2)));
  const minCol = Math.max(0, Math.round((gridSize - cols) / 2));
  let minRow = Math.max(0, Math.round((gridSize - rows) / 2));
  if (minRow > 0 && minRow % 2 === 0) minRow -= 1;
  return { minCol, maxCol: minCol + cols - 1, minRow, maxRow: minRow + rows - 1 };
};

// Staggered hex neighbors (even rows shifted left), same convention as Step 4 packing
const getHexNeighbors = (col: number, row: number): GridCell[] => {
  const n: GridCell[] = [{ col: col - 1, row }, { col: col + 1, row }];
  if (row % 2 === 0) {
    n.push({ col: col - 1, row: row - 1 }, { col, row: row - 1 }, { col: col - 1, row: row + 1 }, { col, row: row + 1 });
  } else {
    n.push({ col, row: row - 1 }, { col: col + 1, row: row - 1 }, { col, row: row + 1 }, { col: col + 1, row: row + 1 });
  }
  return n;
};

/** Offsets of every cell within `radius` hex steps of a center cell on an even (0) or odd (1) row. */
export const buildDilationOffsets = (radius: number, parity: 0 | 1): Int32Array => {
  const base = { col: 0, row: 1000 + parity };
  const seen = new Set<string>([getCellKey(base.col, base.row)]);
  let frontier: GridCell[] = [base];
  for (let i = 0; i < radius; i++) {
    const next: GridCell[] = [];
    frontier.forEach(cell => {
      getHexNeighbors(cell.col, cell.row).forEach(nb => {
        const k = getCellKey(nb.col, nb.row);
        if (!seen.has(k)) {
          seen.add(k);
          next.push(nb);
        }
      });
    });
    frontier = next;
  }
  const out: number[] = [];
  seen.forEach(k => {
    const { col, row } = parseCellKey(k);
    out.push(col - base.col, row - base.row);
  });
  return Int32Array.from(out);
};

interface Template {
  offsets: Int32Array; // dc,dr pairs relative to the instance origin
  minDc: number; maxDc: number; minDr: number; maxDr: number;
}

interface EqTemplates {
  eq: EquationBlock;
  dotCount: number;
  byParity: [Template, Template];
}

/** Dot offsets for an equation whose origin sits on an even (0) or odd (1) row. */
const buildTemplate = (eq: EquationBlock, charactersMap: Map<string, CharacterBlock>, parity: 0 | 1): Template => {
  const origin = { col: 250, row: 250 + parity };
  const dots = flattenEquation(eq, charactersMap, origin);
  const arr: number[] = [];
  let minDc = Infinity, maxDc = -Infinity, minDr = Infinity, maxDr = -Infinity;
  dots.forEach(k => {
    const { col, row } = parseCellKey(k);
    const dc = col - origin.col;
    const dr = row - origin.row;
    arr.push(dc, dr);
    if (dc < minDc) minDc = dc;
    if (dc > maxDc) maxDc = dc;
    if (dr < minDr) minDr = dr;
    if (dr > maxDr) maxDr = dr;
  });
  return { offsets: Int32Array.from(arr), minDc, maxDc, minDr, maxDr };
};

function mulberry32(a: number) {
  return function () {
    let t = (a += 0x6D2B79F5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: T[], rng: () => number) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
  }
}

/** True when the equation can never fit inside the panel (minus edge margin), even on an empty panel. */
export const equationTooLargeForPanel = (
  eq: EquationBlock,
  charactersMap: Map<string, CharacterBlock>,
  panel: PanelCellBounds,
  edgeMargin: number
): boolean => {
  const t = buildTemplate(eq, charactersMap, 0);
  if (t.offsets.length === 0) return true;
  const innerCols = panel.maxCol - panel.minCol + 1 - edgeMargin * 2;
  const innerRows = panel.maxRow - panel.minRow + 1 - edgeMargin * 2;
  // +1 col slack for hex stagger
  return (t.maxDc - t.minDc + 1) > innerCols + 1 || (t.maxDr - t.minDr + 1) > innerRows;
};

export interface PackEquationsResult {
  placements: { equationId: string; origin: GridCell }[];
  unplacedIds: string[]; // selected equations that ended with 0 placements
}

export const packEquations = (params: {
  equations: EquationBlock[];              // equations allowed to be packed
  charactersMap: Map<string, CharacterBlock>;
  obstacleDots: Set<string>;               // existing ON dots on the main canvas (kept clear by borderDots)
  existingInstances?: { equationId: string; dots: Set<string> }[]; // hand-placed equations (count toward max uses / same-equation spacing)
  panel: PanelCellBounds;
  settings: EquationPackingSettings;
  gridSize?: number;
}): PackEquationsResult => {
  const { equations, charactersMap, obstacleDots, panel, settings } = params;
  const G = params.gridSize ?? 500;
  const border = Math.max(0, Math.floor(settings.borderDots));
  const margin = Math.max(0, Math.floor(settings.edgeMargin));
  const maxUses = Math.max(0, Math.floor(settings.maxUsesPerEquation));
  const sameSpacing = Math.max(0, Math.floor(settings.sameEquationSpacing ?? 0));
  const useSameZones = sameSpacing > border;
  const rng = mulberry32(settings.seed);

  const inner = {
    minCol: panel.minCol + margin,
    maxCol: panel.maxCol - margin,
    minRow: panel.minRow + margin,
    maxRow: panel.maxRow - margin
  };

  const dilation: [Int32Array, Int32Array] = [buildDilationOffsets(border, 0), buildDilationOffsets(border, 1)];
  const blocked = new Uint8Array(G * G);

  const blockAround = (col: number, row: number) => {
    const offs = dilation[row & 1];
    for (let i = 0; i < offs.length; i += 2) {
      const c = col + offs[i];
      const r = row + offs[i + 1];
      if (c >= 0 && c < G && r >= 0 && r < G) blocked[r * G + c] = 1;
    }
  };

  obstacleDots.forEach(k => {
    const { col, row } = parseCellKey(k);
    blockAround(col, row);
  });

  // Per-equation exclusion zones so copies of the same equation stay `sameSpacing` dots apart
  const sameDilation: [Int32Array, Int32Array] | null = useSameZones
    ? [buildDilationOffsets(sameSpacing, 0), buildDilationOffsets(sameSpacing, 1)]
    : null;
  const sameZones = new Map<string, Uint8Array>();
  const markSameZone = (equationId: string, col: number, row: number) => {
    if (!sameDilation) return;
    let zone = sameZones.get(equationId);
    if (!zone) { zone = new Uint8Array(G * G); sameZones.set(equationId, zone); }
    const offs = sameDilation[row & 1];
    for (let i = 0; i < offs.length; i += 2) {
      const c = col + offs[i];
      const r = row + offs[i + 1];
      if (c >= 0 && c < G && r >= 0 && r < G) zone[r * G + c] = 1;
    }
  };

  const templates: EqTemplates[] = equations
    .map(eq => {
      const even = buildTemplate(eq, charactersMap, 0);
      const odd = buildTemplate(eq, charactersMap, 1);
      return { eq, dotCount: even.offsets.length / 2, byParity: [even, odd] as [Template, Template] };
    })
    .filter(t => t.dotCount > 0);

  if (templates.length === 0) return { placements: [], unplacedIds: equations.map(e => e.id) };

  // Candidate origins: panel expanded by the largest template extent so overhanging placements are reachable
  let ext = 0;
  templates.forEach(t => t.byParity.forEach(p => {
    ext = Math.max(ext, Math.abs(p.minDc), Math.abs(p.maxDc), Math.abs(p.minDr), Math.abs(p.maxDr));
  }));
  const oMinC = Math.max(0, panel.minCol - ext), oMaxC = Math.min(G - 1, panel.maxCol + ext);
  const oMinR = Math.max(0, panel.minRow - ext), oMaxR = Math.min(G - 1, panel.maxRow + ext);
  const origins: number[] = [];
  for (let r = oMinR; r <= oMaxR; r++) {
    for (let c = oMinC; c <= oMaxC; c++) origins.push(r * G + c);
  }

  const uses = new Map<string, number>();
  (params.existingInstances ?? []).forEach(inst => {
    uses.set(inst.equationId, (uses.get(inst.equationId) ?? 0) + 1);
    inst.dots.forEach(k => {
      const { col, row } = parseCellKey(k);
      markSameZone(inst.equationId, col, row);
    });
  });
  const placements: { equationId: string; origin: GridCell }[] = [];

  // mode 'inside': every dot within inner bounds. mode 'overhang': at least half the dots inside the panel.
  const fits = (t: EqTemplates, c: number, r: number, mode: 'inside' | 'overhang'): boolean => {
    const tp = t.byParity[r & 1];
    if (mode === 'inside') {
      if (c + tp.minDc < inner.minCol || c + tp.maxDc > inner.maxCol) return false;
      if (r + tp.minDr < inner.minRow || r + tp.maxDr > inner.maxRow) return false;
    } else {
      if (c + tp.maxDc < panel.minCol || c + tp.minDc > panel.maxCol) return false;
      if (r + tp.maxDr < panel.minRow || r + tp.minDr > panel.maxRow) return false;
    }
    const offs = tp.offsets;
    const zone = sameZones.get(t.eq.id);
    let insideCount = 0;
    for (let i = 0; i < offs.length; i += 2) {
      const cc = c + offs[i];
      const rr = r + offs[i + 1];
      if (cc < 0 || cc >= G || rr < 0 || rr >= G) return false;
      const idx = rr * G + cc;
      if (blocked[idx]) return false;
      if (zone && zone[idx]) return false;
      if (cc >= panel.minCol && cc <= panel.maxCol && rr >= panel.minRow && rr <= panel.maxRow) insideCount++;
    }
    return mode === 'inside' || insideCount * 2 >= t.dotCount;
  };

  const place = (t: EqTemplates, c: number, r: number) => {
    const offs = t.byParity[r & 1].offsets;
    for (let i = 0; i < offs.length; i += 2) {
      blockAround(c + offs[i], r + offs[i + 1]);
      markSameZone(t.eq.id, c + offs[i], r + offs[i + 1]);
    }
    placements.push({ equationId: t.eq.id, origin: { col: c, row: r } });
    uses.set(t.eq.id, (uses.get(t.eq.id) ?? 0) + 1);
  };

  const canUseMore = (t: EqTemplates) => maxUses === 0 || (uses.get(t.eq.id) ?? 0) < maxUses;

  const runMode = (mode: 'inside' | 'overhang') => {
    // Phase 1 — coverage: try to place every selected equation at least once, largest first
    const bySize = [...templates];
    shuffle(bySize, rng);
    bySize.sort((a, b) => b.dotCount - a.dotCount);
    for (const t of bySize) {
      if ((uses.get(t.eq.id) ?? 0) > 0 || !canUseMore(t)) continue;
      const order = [...origins];
      shuffle(order, rng);
      for (const o of order) {
        const c = o % G, r = (o - c) / G;
        if (fits(t, c, r, mode)) { place(t, c, r); break; }
      }
    }

    // Phase 2 — fill: sweep random origins, preferring the least-used equations so usage stays balanced
    const order = [...origins];
    shuffle(order, rng);
    for (const o of order) {
      const c = o % G, r = (o - c) / G;
      const candidates = templates.filter(canUseMore);
      if (candidates.length === 0) break;
      shuffle(candidates, rng);
      candidates.sort((a, b) => (uses.get(a.eq.id) ?? 0) - (uses.get(b.eq.id) ?? 0));
      for (const t of candidates) {
        if (fits(t, c, r, mode)) { place(t, c, r); break; }
      }
    }
  };

  runMode('inside');
  if (!settings.forceInside) runMode('overhang');

  const unplacedIds = equations.filter(e => !uses.get(e.id)).map(e => e.id);
  return { placements, unplacedIds };
};

/** OFF cells within `radius` hex steps of any ON dot — the "keep clear" border zone used by packing. */
export const computeBorderZone = (dots: Set<string>, radius: number): Set<string> => {
  const zone = new Set<string>();
  if (radius <= 0) return zone;
  const dil: [Int32Array, Int32Array] = [buildDilationOffsets(radius, 0), buildDilationOffsets(radius, 1)];
  dots.forEach(k => {
    const { col, row } = parseCellKey(k);
    const offs = dil[row & 1];
    for (let i = 0; i < offs.length; i += 2) {
      const nk = getCellKey(col + offs[i], row + offs[i + 1]);
      if (!dots.has(nk)) zone.add(nk);
    }
  });
  return zone;
};
