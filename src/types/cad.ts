import type { EquationPackingSettings } from '../utils/equationPacking';
import type { ViewSettings } from '../utils/viewState';

export type CharacterSize = 'sm' | 'med' | 'lg';
export type CharacterCategory = 'letters_upper' | 'letters_lower' | 'greek' | 'numbers' | 'operators' | 'custom';

export interface GridCell {
  col: number;
  row: number;
}

export interface CharacterBlock {
  id: string;
  name: string;
  size: CharacterSize;
  category: CharacterCategory;
  dots: string[]; // Relative cell keys e.g. "0,0", "1,0" relative to bounding box top-left
  width: number; // Approximate width in grid cols
  height: number; // Approximate height in grid rows
}

export interface PlacedCharacterInstance {
  instanceId: string;
  characterId: string;
  origin: GridCell; // Grid location where the top-left of this character is placed
}

export interface EquationBlock {
  id: string;
  name: string;
  category: string;
  characterInstances: PlacedCharacterInstance[];
  manualDots: string[]; // Cell keys relative to equation origin (0,0) for fraction lines, brackets, etc.
  width: number;
  height: number;
}

export interface PlacedEquationInstance {
  instanceId: string;
  equationId: string;
  origin: GridCell; // Grid location where the top-left of this equation is placed
  packed?: boolean; // true when placed by the equation packing tool (cleared/replaced on repack)
}

export interface MainCanvasState {
  equationInstances: PlacedEquationInstance[];
  characterInstances: PlacedCharacterInstance[];
  manualDots: string[]; // Grid keys for manual dots placed directly on main canvas
}

export interface PlacedPackedCharacter {
  characterId: string;
  name: string;
  origin: GridCell;
  dots: string[]; // Absolute cell keys e.g. "205,165"
}

export interface PackingState {
  onDotSize: number;
  offDotSize: number;
  packedDotSize: number;
  randomPercent: number;
  randomSeed: number;
  packingSeed: number;
  fadeEnabled: boolean;
  fadeStart: number;
  fadeEnd: number;
  fadeSmoothness: number;
  fadeSeed: number;
  previewEnabled?: boolean;
  previewPanelColor?: string;
  previewHoleColor?: string;
  fadeEquationUnits?: boolean; // fade flips each Main Canvas equation as one unit
  fadeLetterUnits?: boolean;   // fade flips each packed letter as one unit
  eqFadeStart?: number;        // % from bottom where whole-equation flipping starts
  eqFadeEnd?: number;
  letterFadeStart?: number;    // % from bottom where whole-letter flipping starts
  letterFadeEnd?: number;
  fadeSoftness?: number; // 0 = hard flip; up to 1 = flipped dots blend size along the gradient
  selectedCategories: CharacterCategory[];
  packingBorder?: number; // empty dots kept between packed characters and everything else (default 1)
  packedWithBorder: number; // packingBorder value used the last time letters were packed
  packedCharacters: PlacedPackedCharacter[];
}

/** Pan/zoom of one canvas, with the canvas size it was saved at so other window sizes can re-center it. */
export interface SavedCamera {
  x: number;
  y: number;
  scale: number;
  canvasWidth: number;
  canvasHeight: number;
}

export interface ProjectState {
  version: string;
  characters: CharacterBlock[];
  equations: EquationBlock[];
  mainCanvas: MainCanvasState;
  panelName: string;
  panelWidth: number;
  panelHeight: number;
  unitSpacing: number;
  packingState: PackingState;
  equationPacking: EquationPackingSettings;
  view: ViewSettings; // on-screen switches, filters and the open tab
  cameras: Record<string, SavedCamera>; // pan/zoom per canvas
}


