import React, { useState, useEffect, useRef, useMemo } from 'react';
import type { CharacterBlock, CharacterCategory, GridCell, PackingState, PlacedPackedCharacter } from '../types/cad';
import { getCellKey, parseCellKey, getShiftedCell, normalizeDotsToOrigin } from '../utils/blockUtils';
import { exportDotPatternJson } from '../utils/storage';
import { buildDilationOffsets, computeBorderZone } from '../utils/equationPacking';

interface Point { x: number; y: number; }

interface PlacedCharacter {
  characterId: string;
  name: string;
  origin: GridCell;
  dots: Set<string>;
}

interface PackingStepProps {
  characters: CharacterBlock[];
  resolvedDots: Set<string>;
  equationUnitDots?: string[][]; // dots of each equation placed on the Main Canvas (one array per instance)
  panelWidth: number;
  panelHeight: number;
  unitSpacing?: number;
  onUpdateUnitSpacing?: (spacing: number) => void;
  packingState?: PackingState;
  onUpdatePackingState?: (state: PackingState) => void;
  registerExportCallback?: (cb: () => void) => void;
}


// --- Seeded PRNG & Blue Noise Generator ---
function mulberry32(a: number) {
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

function generateBlueNoiseTile(seed: number): Float32Array {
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

// Shuffle function using custom PRNG
function shuffleArray<T>(array: T[], rng: () => number) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const temp = array[i];
    array[i] = array[j];
    array[j] = temp;
  }
}

const SectionHeader: React.FC<{ title: string; description: string }> = ({ title, description }) => (
  <div style={{ marginBottom: '20px' }}>
    <h2 style={{ fontSize: '18px', fontWeight: 700, margin: '0 0 4px 0', display: 'flex', alignItems: 'center', gap: '8px' }}>
      {title}
    </h2>
    <p style={{ fontSize: '11px', color: '#64748b', margin: 0 }}>
      {description}
    </p>
  </div>
);

export const PackingStep: React.FC<PackingStepProps> = ({
  characters,
  resolvedDots,
  equationUnitDots = [],
  panelWidth,
  panelHeight,
  unitSpacing = 32,
  onUpdateUnitSpacing,
  packingState,
  onUpdatePackingState,
  registerExportCallback
}) => {
  const BASE_SPACING = Math.max(1, unitSpacing);
  const SPACING_X = BASE_SPACING;
  const SPACING_Y = BASE_SPACING * (Math.sqrt(3) / 2);

  const canvasRef = useRef<HTMLCanvasElement>(null);


  // States
  const [debugMode, setDebugMode] = useState<boolean>(false);
  const [statsOpen, setStatsOpen] = useState<boolean>(false);
  // Material preview (panel + hole colors)
  const [previewEnabled, setPreviewEnabled] = useState<boolean>(packingState?.previewEnabled ?? false);
  const [previewPanelColor, setPreviewPanelColor] = useState<string>(packingState?.previewPanelColor ?? '#8c4a2f'); // Corten steel
  const [previewHoleColor, setPreviewHoleColor] = useState<string>(packingState?.previewHoleColor ?? '#ffffff');
  const [selectedCategories, setSelectedCategories] = useState<Set<CharacterCategory>>(
    () => new Set(packingState?.selectedCategories ?? ['letters_upper', 'letters_lower', 'greek', 'numbers'])
  );

  // Replicated slider states
  const [onDotSize, setOnDotSize] = useState<number>(packingState?.onDotSize ?? 24);
  const [offDotSize, setOffDotSize] = useState<number>(packingState?.offDotSize ?? 8);
  const [packedDotSize, setPackedDotSize] = useState<number>(packingState?.packedDotSize ?? 18); // Diameter of packed letters


  const [randomPercent, setRandomPercent] = useState<number>(packingState?.randomPercent ?? 0);
  const [randomSeed, setRandomSeed] = useState<number>(packingState?.randomSeed ?? 1); // Seed for random sizing
  const [packingSeed, setPackingSeed] = useState<number>(packingState?.packingSeed ?? 1); // Seed for letter packing
  const [packingBorder, setPackingBorder] = useState<number>(packingState?.packingBorder ?? 1); // Empty dots around packed letters

  // Gradient Random Fade States
  const [fadeEnabled, setFadeEnabled] = useState<boolean>(packingState?.fadeEnabled ?? false);
  const [fadeStart, setFadeStart] = useState<number>(packingState?.fadeStart ?? 20); // % from bottom
  const [fadeEnd, setFadeEnd] = useState<number>(packingState?.fadeEnd ?? 80); // % from bottom
  const [fadeSmoothness, setFadeSmoothness] = useState<number>(packingState?.fadeSmoothness ?? 30); // noise amplitude %
  const [fadeSeed, setFadeSeed] = useState<number>(packingState?.fadeSeed ?? 42);
  // Separate fade ranges (% from bottom) for whole-unit flipping
  const [eqFadeStart, setEqFadeStart] = useState<number>(packingState?.eqFadeStart ?? packingState?.fadeStart ?? 20);
  const [eqFadeEnd, setEqFadeEnd] = useState<number>(packingState?.eqFadeEnd ?? packingState?.fadeEnd ?? 80);
  const [letterFadeStart, setLetterFadeStart] = useState<number>(packingState?.letterFadeStart ?? packingState?.fadeStart ?? 20);
  const [letterFadeEnd, setLetterFadeEnd] = useState<number>(packingState?.letterFadeEnd ?? packingState?.fadeEnd ?? 80);
  const [fadeEquationUnits, setFadeEquationUnits] = useState<boolean>(packingState?.fadeEquationUnits ?? false);
  const [fadeLetterUnits, setFadeLetterUnits] = useState<boolean>(packingState?.fadeLetterUnits ?? false);
  const [fadeSoftness, setFadeSoftness] = useState<number>(packingState?.fadeSoftness ?? 0); // 0 = hard flip, 1 = flipped dot size follows the gradient
  
  // Placed character states populated explicitly on button click or loaded from packingState
  const [packedCharacters, setPackedCharacters] = useState<PlacedCharacter[]>(() => {
    if (packingState?.packedCharacters && packingState.packedCharacters.length > 0) {
      return packingState.packedCharacters.map((p: PlacedPackedCharacter) => ({
        characterId: p.characterId,
        name: p.name,
        origin: p.origin,
        dots: new Set(p.dots)
      }));
    }
    return [];
  });
  const [packedBufferDots, setPackedBufferDots] = useState<Set<string>>(() => {
    return new Set(packingState?.packedBufferDots ?? []);
  });


  // Canvas Pan & Zoom
  const [transform, setTransform] = useState({ x: 0, y: 0, scale: 1 });
  const isPanning = useRef(false);
  const lastMouse = useRef<Point>({ x: 0, y: 0 });

  // Calculate the bounding box based strictly on physical panel dimensions (Width x Height in uniform units)
  const bbox = useMemo(() => {
    const GRID_COLS = 500;
    const GRID_ROWS = 500;
    const gridColsCount = Math.max(1, Math.round(panelWidth));
    const gridRowsCount = Math.max(1, Math.round(panelHeight / (Math.sqrt(3) / 2)));

    const minCol = Math.max(0, Math.round((GRID_COLS - gridColsCount) / 2));
    const maxCol = minCol + gridColsCount - 1;
    const minRow = Math.max(0, Math.round((GRID_ROWS - gridRowsCount) / 2));
    const maxRow = minRow + gridRowsCount - 1;
    return {
      minCol,
      maxCol,
      minRow,
      maxRow,
      width: panelWidth,
      height: panelHeight,
      gridColsCount,
      gridRowsCount
    };
  }, [panelWidth, panelHeight]);


  // Extract original canvas dots inside panel boundaries
  const croppedOriginalDots = useMemo(() => {
    const set = new Set<string>();
    if (!bbox) return set;
    resolvedDots.forEach(key => {
      const { col, row } = parseCellKey(key);
      if (col >= bbox.minCol && col <= bbox.maxCol && row >= bbox.minRow && row <= bbox.maxRow) {
        set.add(key);
      }
    });
    return set;
  }, [bbox, resolvedDots]);

  // Extract initial buffer (packingBorder dots wide) around original dots
  const initialBufferDots = useMemo(() => {
    return computeBorderZone(croppedOriginalDots, packingBorder);
  }, [croppedOriginalDots, packingBorder]);

  // Total packed dots set
  const packedDotsSet = useMemo(() => {
    const set = new Set<string>();
    packedCharacters.forEach(p => {
      p.dots.forEach(key => set.add(key));
    });
    return set;
  }, [packedCharacters]);

  // Combined final ON dots (Original cropped + Packed + Fade effect if enabled)
  // flipAmount: for flipped cells only, how far the dot size moves from its original size (1 = full flip)
  const fadeResult = useMemo(() => {
    const baselineSet = new Set<string>(croppedOriginalDots);
    packedDotsSet.forEach(key => baselineSet.add(key));
    const flipAmount = new Map<string, number>();

    if (!fadeEnabled || !bbox) {
      return { onSet: baselineSet, flipAmount };
    }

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
    if (fadeEquationUnits) addUnits(equationUnitDots, 7000, eqFadeStart, eqFadeEnd);
    if (fadeLetterUnits) addUnits(packedCharacters.map(pc => Array.from(pc.dots)), 9000, letterFadeStart, letterFadeEnd);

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
  }, [croppedOriginalDots, packedDotsSet, fadeEnabled, fadeStart, fadeEnd, fadeSmoothness, fadeSeed, fadeSoftness, bbox,
      fadeEquationUnits, fadeLetterUnits, equationUnitDots, packedCharacters,
      eqFadeStart, eqFadeEnd, letterFadeStart, letterFadeEnd]);

  const finalOnDots = fadeResult.onSet;
  const fadeFlipAmounts = fadeResult.flipAmount;

  // Hole diameter for a cell in a given ON/OFF state (shared by drawing and laser export)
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

  // Final size; when fade size blend applies, the dot sits part way between its other state and its current state
  const getFinalDotSize = (key: string, isOn: boolean, isOriginalDot: boolean, isPackedDot: boolean, sizeShift: number): number => {
    const target = getStateDotSize(isOn, isOriginalDot, isPackedDot, sizeShift);
    const t = fadeFlipAmounts.get(key);
    if (t === undefined) return target;
    const original = getStateDotSize(!isOn, isOriginalDot, isPackedDot, sizeShift);
    return original + (target - original) * t;
  };

  const effectiveBufferDots = useMemo(() => {
    return packedCharacters.length > 0 ? packedBufferDots : initialBufferDots;
  }, [packedCharacters, packedBufferDots, initialBufferDots]);

  // Run the packing algorithm explicitly on user trigger
  const runPacking = () => {
    if (!bbox) return;

    const rng = mulberry32(packingSeed);
    const borderOffsets = [buildDilationOffsets(packingBorder, 0), buildDilationOffsets(packingBorder, 1)];

    // Initialize blocked cells and buffers from original cropped canvas dots + their neighbors
    const blocked = new Set<string>();
    const bufferDots = new Set<string>(initialBufferDots);

    croppedOriginalDots.forEach(key => blocked.add(key));
    initialBufferDots.forEach(key => blocked.add(key));

    // Filter and group characters by category and size
    const candidates = characters.filter(c => selectedCategories.has(c.category));
    const lgChars = candidates.filter(c => c.size === 'lg');
    const medChars = candidates.filter(c => c.size === 'med');
    const smChars = candidates.filter(c => c.size === 'sm');

    const placed: PlacedCharacter[] = [];

    // Gather grid cells
    const cells: GridCell[] = [];
    for (let r = bbox.minRow; r <= bbox.maxRow; r++) {
      for (let c = bbox.minCol; c <= bbox.maxCol; c++) {
        cells.push({ col: c, row: r });
      }
    }

    const packPass = (sizeList: CharacterBlock[]) => {
      if (sizeList.length === 0) return;
      const shuffledCells = [...cells];
      shuffleArray(shuffledCells, rng);

      for (const cell of shuffledCells) {
        if (blocked.has(getCellKey(cell.col, cell.row))) continue;

        const shuffledChars = [...sizeList];
        shuffleArray(shuffledChars, rng);

        for (const char of shuffledChars) {
          if (!char.dots || char.dots.length === 0) continue;
          
          const { normalizedDots } = normalizeDotsToOrigin(char.dots);
          let canPlace = true;
          const tempResolvedDots = new Set<string>();

          for (const dotKey of normalizedDots) {
            const { col: dc, row: dr } = parseCellKey(dotKey);
            const shifted = getShiftedCell(cell, { col: 0, row: 0 }, dc, dr);

            if (
              shifted.col < bbox.minCol ||
              shifted.col > bbox.maxCol ||
              shifted.row < bbox.minRow ||
              shifted.row > bbox.maxRow
            ) {
              canPlace = false;
              break;
            }

            const shiftedKey = getCellKey(shifted.col, shifted.row);
            if (blocked.has(shiftedKey)) {
              canPlace = false;
              break;
            }
            tempResolvedDots.add(shiftedKey);
          }

          if (canPlace) {
            placed.push({
              characterId: char.id,
              name: char.name,
              origin: cell,
              dots: tempResolvedDots
            });

            tempResolvedDots.forEach(key => {
              blocked.add(key);
              const { col, row } = parseCellKey(key);
              const offs = borderOffsets[row & 1];
              for (let i = 0; i < offs.length; i += 2) {
                const nKey = getCellKey(col + offs[i], row + offs[i + 1]);
                if (nKey === key) continue;
                blocked.add(nKey);
                bufferDots.add(nKey);
              }
            });

            break;
          }
        }
      }
    };

    packPass(lgChars);
    packPass(medChars);
    packPass(smChars);

    setPackedCharacters(placed);
    setPackedBufferDots(bufferDots);
  };

  // Clear packed text blocks when the underlying canvas dots change
  useEffect(() => {
    setPackedCharacters([]);
    setPackedBufferDots(new Set());
  }, [resolvedDots, bbox]);

  const blueNoiseTile = useMemo(() => {
    return generateBlueNoiseTile(randomSeed);
  }, [randomSeed]);

  // Coordinate Conversion helper for drawing
  const getCellToWorld = (col: number, row: number): Point => {
    const offset = (row % 2 !== 0) ? (SPACING_X / 2) : 0;
    return {
      x: col * SPACING_X + offset,
      y: row * SPACING_Y
    };
  };

  // Center Canvas on Bounding Box
  const centerCanvasOnBbox = () => {
    if (!bbox || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const width = canvas.width;
    const height = canvas.height;

    const minWorld = getCellToWorld(bbox.minCol, bbox.minRow);
    const maxWorld = getCellToWorld(bbox.maxCol, bbox.maxRow);

    const wWidth = maxWorld.x - minWorld.x + SPACING_X * 2;
    const wHeight = maxWorld.y - minWorld.y + SPACING_Y * 2;

    const scaleX = (width * 0.8) / wWidth;
    const scaleY = (height * 0.8) / wHeight;
    const scale = Math.min(2.0, Math.max(0.01, Math.min(scaleX, scaleY)));

    const centerWorldX = (minWorld.x + maxWorld.x) / 2;
    const centerWorldY = (minWorld.y + maxWorld.y) / 2;

    setTransform({
      x: width / 2 - centerWorldX * scale,
      y: height / 2 - centerWorldY * scale,
      scale: scale
    });
  };

  // Run on mount or when bounding box details change
  useEffect(() => {
    if (bbox && canvasRef.current) {
      canvasRef.current.width = canvasRef.current.parentElement?.clientWidth || window.innerWidth - 300;
      canvasRef.current.height = canvasRef.current.parentElement?.clientHeight || window.innerHeight - 60;
      centerCanvasOnBbox();
    }
  }, [bbox]);

  // Adjust canvas dimension on window resize
  useEffect(() => {
    const handleResize = () => {
      if (canvasRef.current) {
        canvasRef.current.width = canvasRef.current.parentElement?.clientWidth || window.innerWidth - 300;
        canvasRef.current.height = canvasRef.current.parentElement?.clientHeight || window.innerHeight - 60;
        draw();
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [transform, debugMode, packedCharacters, packedBufferDots, finalOnDots, onDotSize, offDotSize, randomPercent, blueNoiseTile]);

  // Canvas interaction handlers for Panning & Zooming
  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.button === 0) {
      isPanning.current = true;
      lastMouse.current = { x: e.clientX, y: e.clientY };
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (isPanning.current) {
      const dx = e.clientX - lastMouse.current.x;
      const dy = e.clientY - lastMouse.current.y;
      setTransform(prev => ({
        ...prev,
        x: prev.x + dx,
        y: prev.y + dy
      }));
      lastMouse.current = { x: e.clientX, y: e.clientY };
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (isPanning.current) {
      isPanning.current = false;
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    }
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    const zoomSpeed = 0.1;
    const delta = e.deltaY > 0 ? 1 - zoomSpeed : 1 + zoomSpeed;
    let newScale = transform.scale * delta;
    newScale = Math.max(0.01, Math.min(newScale, 8));

    const targetX = (mouseX - transform.x) / transform.scale;
    const targetY = (mouseY - transform.y) / transform.scale;

    setTransform({
      x: mouseX - targetX * newScale,
      y: mouseY - targetY * newScale,
      scale: newScale
    });
  };

  // Draw loop
  const draw = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.translate(transform.x, transform.y);
    ctx.scale(transform.scale, transform.scale);

    if (!bbox) {
      ctx.restore();
      return;
    }

    // Only draw dots inside the panel boundary set on the Main Canvas
    const startCol = bbox.minCol;
    const endCol = bbox.maxCol;
    const startRow = bbox.minRow;
    const endRow = bbox.maxRow;

    // Material preview: panel colored sheet with every dot rendered as a hole
    const isPreview = previewEnabled && !debugMode;
    if (isPreview) {
      // Span even rows (no offset) and odd rows (shifted right by half a pitch)
      const left = bbox.minCol * SPACING_X - SPACING_X / 2;
      const right = bbox.maxCol * SPACING_X + SPACING_X;
      const top = bbox.minRow * SPACING_Y - SPACING_Y / 2;
      const bottom = bbox.maxRow * SPACING_Y + SPACING_Y / 2;
      ctx.fillStyle = previewPanelColor;
      ctx.fillRect(left, top, right - left, bottom - top);
    }

    // Drawing calculations
    const threshold = randomPercent / 100;
    const maxShift = Math.max(0, (onDotSize - offDotSize) / 2);

    for (let r = startRow; r <= endRow; r++) {
      const tileR = ((r % TILE_SIZE) + TILE_SIZE) % TILE_SIZE;
      
      for (let c = startCol; c <= endCol; c++) {
        const key = getCellKey(c, r);
        const isOn = finalOnDots.has(key);
        const isOriginalDot = croppedOriginalDots.has(key);
        const isPackedDot = packedDotsSet.has(key);
        const isBufferDot = effectiveBufferDots.has(key);

        // Apply blue noise randomized sizing
        let sizeShift = 0;
        if (threshold > 0) {
          const tileC = ((c % TILE_SIZE) + TILE_SIZE) % TILE_SIZE;
          const bnVal = blueNoiseTile[tileR * TILE_SIZE + tileC];
          if (bnVal < threshold) {
            const v = bnVal / threshold;
            sizeShift = v * maxShift;
          }
        }

        const world = getCellToWorld(c, r);

        // Grid boundaries check: highlight bounding box in debug mode
        const inBbox = (c >= bbox.minCol && c <= bbox.maxCol && r >= bbox.minRow && r <= bbox.maxRow);

        const renderSize = getFinalDotSize(key, isOn, isOriginalDot, isPackedDot, sizeShift);

        if (isOn) {
          if (debugMode) {
            if (isOriginalDot) {
              ctx.fillStyle = '#15803d'; // Green for equations
            } else if (isPackedDot) {
              ctx.fillStyle = '#ef4444'; // Red for packed characters
            } else {
              ctx.fillStyle = '#3b82f6'; // Blue for flipped ON dots
            }
          } else {
            ctx.fillStyle = isPreview ? previewHoleColor : '#000000'; // All black in normal mode
          }

          ctx.beginPath();
          ctx.arc(world.x, world.y, renderSize / 2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Off Dots / Spaces
          if (debugMode && isBufferDot && inBbox) {
            ctx.fillStyle = '#d1d5db'; // Light Grey for spacing buffers in debug mode
            ctx.beginPath();
            ctx.arc(world.x, world.y, (renderSize / 2) + 1, 0, Math.PI * 2);
            ctx.fill();
          } else if (debugMode && isPackedDot) {
            ctx.fillStyle = '#fca5a5'; // Light Red for flipped-to-OFF packed dots in debug mode
            ctx.beginPath();
            ctx.arc(world.x, world.y, renderSize / 2, 0, Math.PI * 2);
            ctx.fill();
          } else {
            // Standard OFF dot - colored dark charcoal like Main Canvas to make blue noise visible
            ctx.fillStyle = isPreview ? previewHoleColor : '#1a1a1a';
            ctx.beginPath();
            ctx.arc(world.x, world.y, renderSize / 2, 0, Math.PI * 2);
            ctx.fill();
          }
        }

      }
    }

    // Draw bounding box outline in debug mode
    if (debugMode) {
      const minWorld = getCellToWorld(bbox.minCol, bbox.minRow);
      const maxWorld = getCellToWorld(bbox.maxCol, bbox.maxRow);

      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 5]);
      ctx.strokeRect(
        minWorld.x - SPACING_X / 2,
        minWorld.y - SPACING_Y / 2,
        maxWorld.x - minWorld.x + SPACING_X,
        maxWorld.y - minWorld.y + SPACING_Y
      );
      ctx.setLineDash([]);

      ctx.font = '11px Inter, sans-serif';
      ctx.fillStyle = '#ef4444';
      ctx.fillText(
        `PACKING BOUNDS: ${bbox.width} × ${bbox.height} Units`,
        minWorld.x - SPACING_X / 2,
        minWorld.y - SPACING_Y / 2 - 6
      );
    }

    ctx.restore();
  };

  // Re-draw on changes
  useEffect(() => {
    draw();
  }, [
    transform, debugMode, croppedOriginalDots, packedCharacters, packedBufferDots, initialBufferDots, finalOnDots, fadeFlipAmounts, onDotSize, offDotSize, packedDotSize,
    randomPercent, blueNoiseTile, bbox, previewEnabled, previewPanelColor, previewHoleColor
  ]);

  const handleCategoryToggle = (category: CharacterCategory) => {
    setSelectedCategories(prev => {
      const next = new Set(prev);
      if (next.has(category)) {
        if (next.size > 1) next.delete(category); // Keep at least one selected
      } else {
        next.add(category);
      }
      return next;
    });
  };

  const handleExportLaser = () => {
    if (!bbox) return;

    const dotSizesMap = new Map<string, number>();
    const threshold = randomPercent / 100;
    const maxShift = Math.max(0, (onDotSize - offDotSize) / 2);

    for (let r = bbox.minRow; r <= bbox.maxRow; r++) {
      const tileR = ((r % TILE_SIZE) + TILE_SIZE) % TILE_SIZE;

      for (let c = bbox.minCol; c <= bbox.maxCol; c++) {
        const key = getCellKey(c, r);
        const isOn = finalOnDots.has(key);
        const isOriginalDot = croppedOriginalDots.has(key);
        const isPackedDot = packedDotsSet.has(key);

        let sizeShift = 0;
        if (threshold > 0) {
          const tileC = ((c % TILE_SIZE) + TILE_SIZE) % TILE_SIZE;
          const bnVal = blueNoiseTile[tileR * TILE_SIZE + tileC];
          if (bnVal < threshold) {
            const v = bnVal / threshold;
            sizeShift = v * maxShift;
          }
        }

        const renderSize = getFinalDotSize(key, isOn, isOriginalDot, isPackedDot, sizeShift);

        dotSizesMap.set(key, Number(renderSize.toFixed(2)));
      }
    }

    exportDotPatternJson(dotSizesMap, 'packed-hex-grid-pattern.json', onDotSize, BASE_SPACING);
  };


  // Sync packing state changes up to App projectState
  useEffect(() => {
    if (onUpdatePackingState) {
      onUpdatePackingState({
        onDotSize,
        offDotSize,
        packedDotSize,
        randomPercent,
        randomSeed,
        packingSeed,
        fadeEnabled,
        fadeStart,
        fadeEnd,
        fadeSmoothness,
        fadeSeed,
        fadeSoftness,
        fadeEquationUnits,
        fadeLetterUnits,
        eqFadeStart,
        eqFadeEnd,
        letterFadeStart,
        letterFadeEnd,
        previewEnabled,
        previewPanelColor,
        previewHoleColor,
        selectedCategories: Array.from(selectedCategories),
        packingBorder,
        packedCharacters: packedCharacters.map(p => ({
          characterId: p.characterId,
          name: p.name,
          origin: p.origin,
          dots: Array.from(p.dots)
        })),
        packedBufferDots: Array.from(packedBufferDots)
      });
    }
  }, [
    onDotSize,
    offDotSize,
    packedDotSize,
    randomPercent,
    randomSeed,
    packingSeed,
    fadeEnabled,
    fadeStart,
    fadeEnd,
    fadeSmoothness,
    fadeSeed,
    fadeSoftness,
    fadeEquationUnits,
    fadeLetterUnits,
    eqFadeStart,
    eqFadeEnd,
    letterFadeStart,
    letterFadeEnd,
    previewEnabled,
    previewPanelColor,
    previewHoleColor,
    selectedCategories,
    packingBorder,
    packedCharacters,
    packedBufferDots
  ]);

  // Register export callback so top HeaderNav export button works on Step 4
  useEffect(() => {
    if (registerExportCallback) {
      registerExportCallback(handleExportLaser);
    }
  }, [registerExportCallback, handleExportLaser]);



  return (
    <div className="step-container packing-step">
      <main className="step-workspace packing-canvas-wrapper" style={{ position: 'relative', flex: 1, height: '100%' }}>
        <div style={{ position: 'absolute', top: '10px', left: '10px', zIndex: 10, background: 'rgba(255,255,255,0.9)', backdropFilter: 'blur(8px)', borderRadius: '10px', padding: '6px 8px', boxShadow: '0 2px 8px rgba(0,0,0,0.08)', fontSize: '12px', display: 'flex', flexDirection: 'column', gap: '6px', maxWidth: '320px' }}>
          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
            <button className="btn outline-sm" onClick={() => setStatsOpen(o => !o)} title={statsOpen ? 'Hide stats' : 'Show stats'}>
              {statsOpen ? '◂ Stats' : 'Stats ▸'}
            </button>
            <button className="btn outline-sm" onClick={centerCanvasOnBbox}>🔍 Reset View</button>
          </div>
          {statsOpen && (
            <div className="toolbar-stats" style={{ display: 'flex', flexDirection: 'column', gap: '4px', padding: '2px 4px 4px' }}>
              <span>Crop Boundary: <strong>{bbox.width} × {bbox.height} units ({bbox.gridColsCount} cols × {bbox.gridRowsCount} rows)</strong></span>
              <span>Original Dots: <strong style={{ color: '#15803d' }}>{croppedOriginalDots.size}</strong></span>
              <span>Packed Characters: <strong style={{ color: '#ef4444' }}>{packedCharacters.length}</strong></span>
              <span>Total Dots: <strong>{finalOnDots.size}</strong></span>
            </div>
          )}
        </div>
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onWheel={handleWheel}
          onContextMenu={(e) => e.preventDefault()}
          style={{ display: 'block', cursor: isPanning.current ? 'grabbing' : 'grab' }}
        />
      </main>

      <aside className="step-palette packing-sidebar" style={{ width: '300px', display: 'flex', flexDirection: 'column', borderLeft: '1px solid #cbd5e1', padding: '20px', overflowY: 'auto', background: '#f8fafc' }}>
        {!bbox && (
          <SectionHeader title="Space Packing" description="Fill white space in the bounding box with character blocks without touching." />
        )}

        {bbox && (
          <>
            {/* Dot Sizes */}
            <SectionHeader title="Dot Sizes" description="Set the dot pitch and the ON, OFF, and packed dot diameters." />

            <div className="setting-group" style={{ marginBottom: '16px' }}>
              <label style={{ fontSize: '11px', fontWeight: 600, display: 'block', marginBottom: '4px' }}>📏 Global Unit Spacing (Dot Pitch): {BASE_SPACING}px</label>
              <input
                type="number"
                min="5"
                max="100"
                value={BASE_SPACING}
                onChange={e => onUpdateUnitSpacing && onUpdateUnitSpacing(Math.max(1, Number(e.target.value)))}
                style={{ width: '100%', padding: '6px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px' }}
              />
            </div>

            <div className="setting-group" style={{ marginBottom: '16px' }}>
              <label style={{ fontSize: '11px', fontWeight: 600, display: 'block', marginBottom: '4px' }}>ON Dot Diameter: {onDotSize}px</label>
              <input type="range" min="8" max="60" value={onDotSize} onChange={e => setOnDotSize(Number(e.target.value))} style={{ width: '100%' }} />
            </div>


            <div className="setting-group" style={{ marginBottom: '16px' }}>
              <label style={{ fontSize: '11px', fontWeight: 600, display: 'block', marginBottom: '4px' }}>OFF Dot Diameter: {offDotSize}px</label>
              <input type="range" min="2" max="20" step="1" value={offDotSize} onChange={e => setOffDotSize(Number(e.target.value))} style={{ width: '100%' }} />
            </div>

            <div className="setting-group" style={{ marginBottom: '16px' }}>
              <label style={{ fontSize: '11px', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Packed Dot Diameter: {packedDotSize}px</label>
              <input type="range" min="8" max="60" value={packedDotSize} onChange={e => setPackedDotSize(Number(e.target.value))} style={{ width: '100%' }} />
            </div>

            <hr style={{ border: 0, borderTop: '1px solid #cbd5e1', margin: '20px 0' }} />

            {/* Random Sizing */}
            <SectionHeader title="Random" description="Randomly vary dot sizes using a blue-noise pattern." />

            <div className="setting-group" style={{ marginBottom: '16px' }}>
              <label style={{ fontSize: '11px', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Random Noise: {randomPercent}%</label>
              <input type="range" min="0" max="100" value={randomPercent} onChange={e => setRandomPercent(Number(e.target.value))} style={{ width: '100%' }} />
            </div>

            <div className="setting-group" style={{ marginBottom: '16px' }}>
              <label style={{ fontSize: '11px', fontWeight: 600, display: 'block', marginBottom: '4px' }}>Random Noise Seed: {randomSeed}</label>
              <input type="range" min="1" max="1000" value={randomSeed} onChange={e => setRandomSeed(Number(e.target.value))} style={{ width: '100%' }} />
            </div>

            <hr style={{ border: 0, borderTop: '1px solid #cbd5e1', margin: '20px 0' }} />

            {/* Space Packing */}
            <SectionHeader title="Space Packing" description="Fill white space in the bounding box with character blocks without touching." />

            {/* Quick Actions */}
            <div className="setting-group" style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '20px' }}>
              <button 
                className="btn primary" 
                style={{ width: '100%', justifyContent: 'center', background: '#3b82f6' }} 
                onClick={runPacking}
              >
                {packedCharacters.length > 0 ? 'Repack Space' : 'Run Space Packing'}
              </button>

              <button 
                className="btn outline" 
                style={{ width: '100%', justifyContent: 'center', background: 'transparent', border: '1px solid #cbd5e1', color: '#dc2626' }} 
                onClick={() => {
                  setPackedCharacters([]);
                  setPackedBufferDots(new Set());
                }}
              >
                Clear Packed Letters
              </button>
            </div>

            {/* Character Categories */}
            <div className="setting-group" style={{ marginBottom: '20px' }}>
              <label style={{ fontSize: '12px', fontWeight: 600, display: 'block', marginBottom: '8px', color: '#334155' }}>
                Pack Character Set:
              </label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {([
                  { id: 'letters_upper', label: 'Uppercase Letters' },
                  { id: 'letters_lower', label: 'Lowercase Letters' },
                  { id: 'greek', label: 'Greek Symbols' },
                  { id: 'numbers', label: 'Numbers' },
                  { id: 'operators', label: 'Math Operators' }
                ] as { id: CharacterCategory; label: string }[]).map(cat => (
                  <label key={cat.id} className="ios-switch-container">
                    <span>{cat.label}</span>
                    <span className="ios-switch">
                      <input
                        type="checkbox"
                        checked={selectedCategories.has(cat.id)}
                        onChange={() => handleCategoryToggle(cat.id)}
                      />
                      <span className="ios-switch-slider"></span>
                    </span>
                  </label>
                ))}
              </div>
            </div>

            {/* Border between packed dots */}
            <div className="setting-group" style={{ marginBottom: '20px' }}>
              <label style={{ fontSize: '11px', fontWeight: 600, display: 'block', marginBottom: '4px', color: '#334155' }}>
                Border Between Packed Dots: {packingBorder} dot{packingBorder === 1 ? '' : 's'}
              </label>
              <input
                type="range"
                min="0"
                max="10"
                value={packingBorder}
                onChange={e => setPackingBorder(Number(e.target.value))}
                style={{ width: '100%' }}
              />
            </div>

            {/* Text Packing Seed (moved up to packing area) */}
            <div className="setting-group" style={{ marginBottom: '20px' }}>
              <label style={{ fontSize: '11px', fontWeight: 600, display: 'block', marginBottom: '4px', color: '#334155' }}>
                Text Packing Seed: {packingSeed}
              </label>
              <input 
                type="range" 
                min="1" 
                max="1000" 
                value={packingSeed} 
                onChange={e => setPackingSeed(Number(e.target.value))} 
                style={{ width: '100%' }} 
              />
            </div>

            <hr style={{ border: 0, borderTop: '1px solid #cbd5e1', margin: '20px 0' }} />

            {/* Gradient Fade Controls */}
            <SectionHeader title="Gradient Fade" description="Randomly flip dots ON along a vertical gradient." />

            <div style={{ marginBottom: '20px' }}>
              <label className="ios-switch-container" style={{ fontWeight: 600, marginBottom: '12px', color: '#0f172a' }}>
                <span>Enable Random Fade</span>
                <span className="ios-switch">
                  <input
                    type="checkbox"
                    checked={fadeEnabled}
                    onChange={e => setFadeEnabled(e.target.checked)}
                  />
                  <span className="ios-switch-slider"></span>
                </span>
              </label>

              {fadeEnabled && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', paddingLeft: '4px' }}>
                  <div style={{ fontSize: '10px', color: '#64748b', fontStyle: 'italic', marginBottom: '-4px' }}>
                    * Position runs from 0% (bottom of panel) to 100% (top of panel).
                  </div>

                  <div className="setting-group" style={{ marginBottom: '0' }}>
                    <label style={{ fontSize: '11px', fontWeight: 600, display: 'block', marginBottom: '4px', color: '#334155' }}>
                      Fade Start: {fadeStart}%
                    </label>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={fadeStart}
                      onChange={e => setFadeStart(Number(e.target.value))}
                      style={{ width: '100%' }}
                    />
                  </div>

                  <div className="setting-group" style={{ marginBottom: '0' }}>
                    <label style={{ fontSize: '11px', fontWeight: 600, display: 'block', marginBottom: '4px', color: '#334155' }}>
                      Fade End: {fadeEnd}%
                    </label>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={fadeEnd}
                      onChange={e => setFadeEnd(Number(e.target.value))}
                      style={{ width: '100%' }}
                    />
                  </div>

                  <div className="setting-group" style={{ marginBottom: '0' }}>
                    <label style={{ fontSize: '11px', fontWeight: 600, display: 'block', marginBottom: '4px', color: '#334155' }}>
                      Fade Smoothness: {fadeSmoothness}%
                    </label>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={fadeSmoothness}
                      onChange={e => setFadeSmoothness(Number(e.target.value))}
                      style={{ width: '100%' }}
                    />
                  </div>

                  <div className="setting-group" style={{ marginBottom: '0' }}>
                    <label style={{ fontSize: '11px', fontWeight: 600, display: 'block', marginBottom: '4px', color: '#334155' }}>
                      Fade Seed: {fadeSeed}
                    </label>
                    <input
                      type="range"
                      min="1"
                      max="1000"
                      value={fadeSeed}
                      onChange={e => setFadeSeed(Number(e.target.value))}
                      style={{ width: '100%' }}
                    />
                  </div>

                  <label className="ios-switch-container" style={{ fontSize: '12px' }}>
                    <span>Flip equations as whole units</span>
                    <span className="ios-switch">
                      <input type="checkbox" checked={fadeEquationUnits} onChange={e => setFadeEquationUnits(e.target.checked)} />
                      <span className="ios-switch-slider"></span>
                    </span>
                  </label>
                  {fadeEquationUnits && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', paddingLeft: '10px', borderLeft: '2px solid #e2e8f0', marginTop: '-6px' }}>
                      <div className="setting-group" style={{ marginBottom: '0' }}>
                        <label style={{ fontSize: '11px', fontWeight: 600, display: 'block', marginBottom: '4px', color: '#334155' }}>
                          Equation Fade Start: {eqFadeStart}%
                        </label>
                        <input type="range" min="0" max="100" value={eqFadeStart} onChange={e => setEqFadeStart(Number(e.target.value))} style={{ width: '100%' }} />
                      </div>
                      <div className="setting-group" style={{ marginBottom: '0' }}>
                        <label style={{ fontSize: '11px', fontWeight: 600, display: 'block', marginBottom: '4px', color: '#334155' }}>
                          Equation Fade End: {eqFadeEnd}%
                        </label>
                        <input type="range" min="0" max="100" value={eqFadeEnd} onChange={e => setEqFadeEnd(Number(e.target.value))} style={{ width: '100%' }} />
                      </div>
                    </div>
                  )}

                  <label className="ios-switch-container" style={{ fontSize: '12px' }}>
                    <span>Flip packed letters as whole units</span>
                    <span className="ios-switch">
                      <input type="checkbox" checked={fadeLetterUnits} onChange={e => setFadeLetterUnits(e.target.checked)} />
                      <span className="ios-switch-slider"></span>
                    </span>
                  </label>
                  {fadeLetterUnits && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', paddingLeft: '10px', borderLeft: '2px solid #e2e8f0', marginTop: '-6px' }}>
                      <div className="setting-group" style={{ marginBottom: '0' }}>
                        <label style={{ fontSize: '11px', fontWeight: 600, display: 'block', marginBottom: '4px', color: '#334155' }}>
                          Letter Fade Start: {letterFadeStart}%
                        </label>
                        <input type="range" min="0" max="100" value={letterFadeStart} onChange={e => setLetterFadeStart(Number(e.target.value))} style={{ width: '100%' }} />
                      </div>
                      <div className="setting-group" style={{ marginBottom: '0' }}>
                        <label style={{ fontSize: '11px', fontWeight: 600, display: 'block', marginBottom: '4px', color: '#334155' }}>
                          Letter Fade End: {letterFadeEnd}%
                        </label>
                        <input type="range" min="0" max="100" value={letterFadeEnd} onChange={e => setLetterFadeEnd(Number(e.target.value))} style={{ width: '100%' }} />
                      </div>
                    </div>
                  )}
                  {(fadeEquationUnits || fadeLetterUnits) && (
                    <div style={{ fontSize: '10px', color: '#64748b', marginTop: '-8px' }}>
                      Each whole equation/letter flips together based on where its center sits within its own fade range above. The background still uses the main Fade Start/End.
                    </div>
                  )}

                  <div className="setting-group" style={{ marginBottom: '0' }}>
                    <label style={{ fontSize: '11px', fontWeight: 600, display: 'block', marginBottom: '4px', color: '#334155' }}>
                      Fade Size Blend: {fadeSoftness.toFixed(2)}
                    </label>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={fadeSoftness}
                      onChange={e => setFadeSoftness(Number(e.target.value))}
                      style={{ width: '100%' }}
                    />
                    <div style={{ fontSize: '10px', color: '#64748b', marginTop: '2px' }}>
                      0 = flipped dots fully swap size. Higher = flipped dots resize gradually along the fade.
                    </div>
                  </div>
                </div>
              )}
            </div>

            <hr style={{ border: 0, borderTop: '1px solid #cbd5e1', margin: '20px 0' }} />

            <button 
              className="btn primary-sm" 
              style={{ width: '100%', justifyContent: 'center', padding: '10px 14px', background: '#15803d' }} 
              onClick={handleExportLaser}
            >
              Export Packed Laser JSON
            </button>

            <hr style={{ border: 0, borderTop: '1px solid #cbd5e1', margin: '20px 0' }} />

            {/* Debug Mode Toggle */}
            <div className="setting-group" style={{ marginBottom: '20px' }}>
              <label className="ios-switch-container">
                <span style={{ fontWeight: 600 }}>Debug Mode</span>
                <span className="ios-switch">
                  <input
                    type="checkbox"
                    checked={debugMode}
                    onChange={e => setDebugMode(e.target.checked)}
                  />
                  <span className="ios-switch-slider"></span>
                </span>
              </label>
            </div>

            {/* Legend for Debug Mode */}
            {debugMode && (
              <div style={{ background: '#f1f5f9', borderRadius: '8px', padding: '12px', marginBottom: '20px', fontSize: '11px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <span style={{ fontWeight: 600, color: '#334155' }}>Color Legend:</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <div style={{ width: '12px', height: '12px', borderRadius: '50%', background: '#15803d' }}></div>
                  <span>Original Dots (Equation Blocks)</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <div style={{ width: '12px', height: '12px', borderRadius: '50%', background: '#ef4444' }}></div>
                  <span>Packed Letters (Random)</span>
                </div>
                {fadeEnabled && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <div style={{ width: '12px', height: '12px', borderRadius: '50%', background: '#3b82f6' }}></div>
                    <span>Flipped ON Dots (Fade Effect)</span>
                  </div>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <div style={{ width: '12px', height: '12px', borderRadius: '50%', background: '#d1d5db' }}></div>
                  <span>Buffer Boundary (No Placement)</span>
                </div>
              </div>
            )}

            <hr style={{ border: 0, borderTop: '1px solid #cbd5e1', margin: '20px 0' }} />

            {/* Material Preview */}
            <SectionHeader title="Preview" description="See the panel in its material colors, with every dot shown as a hole." />

            <div className="setting-group" style={{ marginBottom: '16px' }}>
              <label className="ios-switch-container">
                <span style={{ fontWeight: 600 }}>Material Preview</span>
                <span className="ios-switch">
                  <input
                    type="checkbox"
                    checked={previewEnabled}
                    onChange={e => setPreviewEnabled(e.target.checked)}
                  />
                  <span className="ios-switch-slider"></span>
                </span>
              </label>
              {previewEnabled && debugMode && (
                <div style={{ fontSize: '10px', color: '#64748b', fontStyle: 'italic', marginTop: '6px' }}>
                  * Turn off Debug Mode to see the preview.
                </div>
              )}
            </div>

            {previewEnabled && (
              <div style={{ display: 'flex', gap: '12px', marginBottom: '20px' }}>
                <label style={{ flex: 1, fontSize: '11px', fontWeight: 600, color: '#334155', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  Panel Color
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <input type="color" value={previewPanelColor} onChange={e => setPreviewPanelColor(e.target.value)} style={{ width: '36px', height: '26px', padding: 0, border: '1px solid #cbd5e1', borderRadius: '4px', background: 'none', cursor: 'pointer' }} />
                    <span style={{ fontWeight: 400, color: '#64748b' }}>{previewPanelColor}</span>
                  </span>
                </label>
                <label style={{ flex: 1, fontSize: '11px', fontWeight: 600, color: '#334155', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  Hole Color
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <input type="color" value={previewHoleColor} onChange={e => setPreviewHoleColor(e.target.value)} style={{ width: '36px', height: '26px', padding: 0, border: '1px solid #cbd5e1', borderRadius: '4px', background: 'none', cursor: 'pointer' }} />
                    <span style={{ fontWeight: 400, color: '#64748b' }}>{previewHoleColor}</span>
                  </span>
                </label>
              </div>
            )}
          </>
        )}
      </aside>
    </div>
  );
};
