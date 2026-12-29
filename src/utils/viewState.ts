import { createContext, useCallback, useContext, useEffect } from 'react';
import type { SavedCamera } from '../types/cad';

/** On-screen settings that are not part of the pattern itself but are saved with the project. */
export const DEFAULT_VIEW = {
  activeStep: 'step1_characters',

  'characters.selectedId': '',
  'characters.search': '',
  'characters.category': 'all',
  'characters.size': 'all',

  'equations.selectedId': '',
  'equations.search': '',
  'equations.charSearch': '',
  'equations.charCategory': 'all',
  'equations.charSize': 'all',

  'main.onDotSize': 24,
  'main.offDotSize': 8,
  'main.randomPercent': 0,
  'main.randomSeed': 1,
  'main.showPanelOutline': true,
  'main.showBorderZones': false,
  'main.colorByEquation': false,
  'main.settingsOpen': false,
  'main.search': '',

  'packing.debugMode': false,
  'packing.statsOpen': false
};

export type ViewSettings = typeof DEFAULT_VIEW;
export type EditorKind = 'character' | 'equation';

export interface ViewContextValue {
  view: ViewSettings;
  setView: <K extends keyof ViewSettings>(key: K, value: ViewSettings[K]) => void;
  getCamera: (key: string) => SavedCamera | undefined;
  setCamera: (key: string, camera: SavedCamera) => void;
  /** Tells the app about edits not yet saved to the library (null = none). */
  reportUnsavedEdit: (kind: EditorKind, name: string | null) => void;
}

export const ViewContext = createContext<ViewContextValue | null>(null);

export const useViewContext = (): ViewContextValue => {
  const ctx = useContext(ViewContext);
  if (!ctx) throw new Error('ViewContext is missing');
  return ctx;
};

/** Like useState, but the value lives in the project and is saved with it. */
export const useViewState = <K extends keyof ViewSettings>(key: K): [ViewSettings[K], (value: ViewSettings[K]) => void] => {
  const { view, setView } = useViewContext();
  const set = useCallback((value: ViewSettings[K]) => setView(key, value), [setView, key]);
  return [view[key], set];
};

/** Reports an unsaved library edit while it exists, and clears it when the editor closes. */
export const useUnsavedEdit = (kind: EditorKind, name: string, dirty: boolean) => {
  const { reportUnsavedEdit } = useViewContext();
  useEffect(() => {
    reportUnsavedEdit(kind, dirty ? name || 'Unnamed' : null);
    return () => reportUnsavedEdit(kind, null);
  }, [reportUnsavedEdit, kind, name, dirty]);
};

/** Pan/zoom for the current canvas size: identical at the saved size, re-centered at any other. */
export const fitCamera = (camera: SavedCamera, canvasWidth: number, canvasHeight: number) => ({
  x: camera.x + (canvasWidth - camera.canvasWidth) / 2,
  y: camera.y + (canvasHeight - camera.canvasHeight) / 2,
  scale: camera.scale
});
