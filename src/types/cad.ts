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
  selectedCategories: CharacterCategory[];
  packedCharacters?: PlacedPackedCharacter[];
  packedBufferDots?: string[];
}

export interface ProjectState {
  version: string;
  characters: CharacterBlock[];
  equations: EquationBlock[];
  mainCanvas: MainCanvasState;
  panelWidth?: number;
  panelHeight?: number;
  unitSpacing?: number;
  packingState?: PackingState;
}


