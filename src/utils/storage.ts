import type { PackingState, ProjectState } from '../types/cad';
import type { LaserExportMatrix } from './blockUtils';
import { getCellKey } from './blockUtils';
import { DEFAULT_PROJECT_STATE } from './defaultProject';
import { DEFAULT_EQUATION_PACKING, computeBorderZone, getMainPanelCellBounds } from './equationPacking';
import { DEFAULT_PACKING_STATE, computeHoleMatrix, cropDotsToPanel } from './holePattern';
import { flattenMainCanvas } from './blockUtils';
import { DEFAULT_VIEW } from './viewState';

const STORAGE_KEY = 'aitools_dots_project_v2';
const CURRENT_VERSION = '2.0';

// Projects saved before the panel size was always written used these
const LEGACY_PANEL_WIDTH = 96;
const LEGACY_PANEL_HEIGHT = 280;

type LooseProject = Partial<Omit<ProjectState, 'packingState'>> & { packingState?: Partial<PackingState> };

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value));

/** Fills in anything an older file does not contain. Values that are in the file are never changed. */
export function normalizeProject(raw: LooseProject): ProjectState {
  const characters = raw.characters ?? [];
  const equations = raw.equations ?? [];
  const mainCanvas = { equationInstances: [], characterInstances: [], manualDots: [], ...raw.mainCanvas };
  const panelWidth = raw.panelWidth ?? LEGACY_PANEL_WIDTH;
  const panelHeight = raw.panelHeight ?? LEGACY_PANEL_HEIGHT;

  const saved = raw.packingState ?? {};
  const packingState: PackingState = {
    ...DEFAULT_PACKING_STATE,
    ...saved,
    eqFadeStart: saved.eqFadeStart ?? saved.fadeStart ?? DEFAULT_PACKING_STATE.eqFadeStart,
    eqFadeEnd: saved.eqFadeEnd ?? saved.fadeEnd ?? DEFAULT_PACKING_STATE.eqFadeEnd,
    letterFadeStart: saved.letterFadeStart ?? saved.fadeStart ?? DEFAULT_PACKING_STATE.letterFadeStart,
    letterFadeEnd: saved.letterFadeEnd ?? saved.fadeEnd ?? DEFAULT_PACKING_STATE.letterFadeEnd
  };
  delete (packingState as PackingState & { packedBufferDots?: string[] }).packedBufferDots; // recalculated when drawn

  if (saved.packedWithBorder === undefined) {
    // Older files don't say which border the letters were packed with. If the current border setting
    // would push letters out, it was changed after packing, so fall back to the smallest one.
    const border = packingState.packingBorder ?? 1;
    const dots = cropDotsToPanel(
      flattenMainCanvas(mainCanvas, new Map(equations.map(e => [e.id, e])), new Map(characters.map(c => [c.id, c]))),
      getMainPanelCellBounds(panelWidth, panelHeight)
    );
    const zone = computeBorderZone(dots, border);
    const conflict = packingState.packedCharacters.some(l => l.dots.some(k => zone.has(k)));
    packingState.packedWithBorder = conflict ? Math.min(1, border) : border;
  }

  return {
    version: CURRENT_VERSION,
    panelName: raw.panelName ?? '',
    characters,
    equations,
    mainCanvas,
    panelWidth,
    panelHeight,
    unitSpacing: raw.unitSpacing ?? 32,
    packingState,
    equationPacking: { ...DEFAULT_EQUATION_PACKING, ...raw.equationPacking },
    view: { ...DEFAULT_VIEW, ...raw.view },
    cameras: { ...raw.cameras }
  };
}

export function createInitialProjectState(): ProjectState {
  const embedded = (window as unknown as { __EMBEDDED_PROJECT_DATA__?: LooseProject }).__EMBEDDED_PROJECT_DATA__;
  return normalizeProject(clone(embedded ?? DEFAULT_PROJECT_STATE));
}

export function loadProjectFromStorage(): ProjectState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LooseProject;
      if (parsed && Array.isArray(parsed.characters)) {
        return normalizeProject({
          ...parsed,
          equations: parsed.equations ?? clone(DEFAULT_PROJECT_STATE.equations),
          mainCanvas: parsed.mainCanvas ?? clone(DEFAULT_PROJECT_STATE.mainCanvas)
        });
      }
    }
  } catch (err) {
    console.error('Failed to load project from localStorage:', err);
  }
  return createInitialProjectState();
}

export function saveProjectToStorage(state: ProjectState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.error('Failed to save project to localStorage:', err);
  }
}

/**
 * The project file: the final hole sizes read by the Grasshopper script (spacingX … rows),
 * followed by the full project state. Lists are written one item per line.
 */
export function serializeProject(state: ProjectState): string {
  const { version, panelName, ...project } = state;
  const { version: _matrixVersion, ...holes } = computeHoleMatrix(state);
  const fields = Object.entries({ version, panelName, ...holes, ...project }).map(([key, value]) => {
    const text = Array.isArray(value) && value.length > 0
      ? `[\n${value.map(item => '    ' + JSON.stringify(item)).join(',\n')}\n  ]`
      : JSON.stringify(value);
    return `  ${JSON.stringify(key)}: ${text}`;
  });
  return `{\n${fields.join(',\n')}\n}\n`;
}

export interface ParsedProject {
  state: ProjectState;
  /** Holes on the panel, or null when the file predates saved hole sizes. */
  holeCount: number | null;
  /** Holes whose recalculated size does not match the size saved in the file. */
  mismatchedHoles: number;
}

export function parseProject(text: string): ParsedProject {
  const json = JSON.parse(text) as LooseProject & Partial<LaserExportMatrix>;
  if (!json || !Array.isArray(json.characters) || !Array.isArray(json.equations)) {
    throw new Error('Invalid project file format. Missing characters or equations array.');
  }
  const state = normalizeProject(json);
  if (!Array.isArray(json.rows)) return { state, holeCount: null, mismatchedHoles: 0 };

  const toMap = (m: Pick<LaserExportMatrix, 'minCol' | 'minRow' | 'rows'>) => {
    const map = new Map<string, number>();
    m.rows.forEach((row, r) => row.forEach((size, c) => map.set(getCellKey(m.minCol + c, m.minRow + r), size)));
    return map;
  };
  const saved = toMap({ minCol: json.minCol ?? 0, minRow: json.minRow ?? 0, rows: json.rows });
  const recalculated = toMap(computeHoleMatrix(state));
  let mismatchedHoles = 0;
  new Set([...saved.keys(), ...recalculated.keys()]).forEach(key => {
    if (saved.get(key) !== recalculated.get(key)) mismatchedHoles++;
  });
  return { state, holeCount: recalculated.size, mismatchedHoles };
}

export function exportProjectJson(state: ProjectState): void {
  const name = state.panelName.trim().replace(/[<>:"/\\|?*]/g, '-') || 'dots-equation-project';
  const blob = new Blob([serializeProject(state)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name}.dots.json`;
  a.click();
  URL.revokeObjectURL(url);
}
