import type { ProjectState } from '../types/cad';
import { INITIAL_PRESET_CHARACTERS } from './presetData';
import { DEFAULT_PROJECT_STATE } from './defaultProject';

const STORAGE_KEY = 'aitools_dots_project_v2';
const CURRENT_VERSION = '1.0.0';

export function createInitialProjectState(): ProjectState {
  const embedded = (window as unknown as { __EMBEDDED_PROJECT_DATA__?: ProjectState }).__EMBEDDED_PROJECT_DATA__;
  const state: ProjectState = JSON.parse(JSON.stringify(embedded ?? DEFAULT_PROJECT_STATE));
  state.version = CURRENT_VERSION;
  return state;
}


export function loadProjectFromStorage(): ProjectState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ProjectState;
      if (parsed && Array.isArray(parsed.characters)) {
        // Replace preset characters with updated skewed templates
        const presetMap = new Map(INITIAL_PRESET_CHARACTERS.map(p => [p.id, p]));
        parsed.characters = parsed.characters.map(char => {
          if (presetMap.has(char.id)) {
            return presetMap.get(char.id)!;
          }
          return char;
        });
        // Ensure any missing preset characters are added
        const existingIds = new Set(parsed.characters.map(c => c.id));
        INITIAL_PRESET_CHARACTERS.forEach(preset => {
          if (!existingIds.has(preset.id)) {
            parsed.characters.push(preset);
          }
        });
        if (!parsed.equations) {
          parsed.equations = JSON.parse(JSON.stringify(DEFAULT_PROJECT_STATE.equations));
        }
        if (!parsed.mainCanvas) {
          parsed.mainCanvas = JSON.parse(JSON.stringify(DEFAULT_PROJECT_STATE.mainCanvas));
        }
        if (!parsed.packingState) {
          parsed.packingState = JSON.parse(JSON.stringify(DEFAULT_PROJECT_STATE.packingState));
        }
        return parsed;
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

export function exportProjectJson(state: ProjectState, filename = 'dots-equation-project.dots.json'): void {
  const data = JSON.stringify(state, null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

import { generateLaserRowMatrix } from './blockUtils';

export function exportDotPatternJson(
  dotsInput: string[] | Set<string> | Map<string, number> | Record<string, number>,
  filename = 'hex-grid-pattern.json',
  defaultOnSize = 24,
  unitSpacing = 32
): void {
  const exportData = generateLaserRowMatrix(dotsInput, defaultOnSize, unitSpacing);
  const data = JSON.stringify(exportData, null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}



export function importProjectJson(file: File): Promise<ProjectState> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const json = JSON.parse(e.target?.result as string);
        if (json && Array.isArray(json.characters) && Array.isArray(json.equations)) {
          resolve(json as ProjectState);
        } else {
          reject(new Error('Invalid project file format. Missing characters or equations array.'));
        }
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = (err) => reject(err);
    reader.readAsText(file);
  });
}
