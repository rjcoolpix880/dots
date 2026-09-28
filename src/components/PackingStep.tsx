import React, { useState, useEffect, useRef, useMemo } from 'react';
import type { CharacterBlock, CharacterCategory, GridCell, PackingState, PlacedPackedCharacter } from '../types/cad';
import { getCellKey, parseCellKey, getShiftedCell, normalizeDotsToOrigin } from '../utils/blockUtils';
import { exportDotPatternJson } from '../utils/storage';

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

// Staggered hex neighbors helper
const getHexNeighbors = (col: number, row: number): GridCell[] => {
  const neighbors: GridCell[] = [
    { col: col - 1, row },
    { col: col + 1, row }
  ];
  if (row % 2 === 0) {
    neighbors.push(
      { col: col - 1, row: row - 1 },
      { col: col,     row: row - 1 },
      { col: col - 1, row: row + 1 },
      { col: col,     row: row + 1 }
    );
  } else {
    neighbors.push(
      { col: col,     row: row - 1 },
      { col: col + 1, row: row - 1 },
      { col: col,     row: row + 1 },
      { col: col + 1, row: row + 1 }
    );
  }
  return neighbors;
};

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

  // Gradient Random Fade States
  const [fadeEnabled, setFadeEnabled] = useState<boolean>(packingState?.fadeEnabled ?? false);
  const [fadeStart, setFadeStart] = useState<number>(packingState?.fadeStart ?? 20); // % from bottom
  const [fadeEnd, setFadeEnd] = useState<number>(packingState?.fadeEnd ?? 80); // % from bottom
  const [fadeSmoothness, setFadeSmoothness] = useState<number>(packingState?.fadeSmoothness ?? 30); // noise amplitude %
  const [fadeSeed, setFadeSeed] = useState<number>(packingState?.fadeSeed ?? 42);
  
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

  // Extract initial 1-pixel buffer neighbors for original dots
  const initialBufferDots = useMemo(() => {
    const set = new Set<string>();
    croppedOriginalDots.forEach(key => {
      const { col, row } = parseCellKey(key);
      const neighbors = getHexNeighbors(col, row);
      neighbors.forEach(nbr => {
        const nKey = getCellKey(nbr.col, nbr.row);
        if (!croppedOriginalDots.has(nKey)) {
          set.add(nKey);
        }
      });
    });
    return set;
  }, [croppedOriginalDots]);

  // Total packed dots set
  const packedDotsSet = useMemo(() => {
    const set = new Set<string>();
    packedCharacters.forEach(p => {
      p.dots.forEach(key => set.add(key));
    });
    return set;
  }, [packedCharacters]);

  // Combined final ON dots (Original cropped + Packed + Fade effect if enabled)
  const finalOnDots = useMemo(() => {
    const baselineSet = new Set<string>(croppedOriginalDots);
    packedDotsSet.forEach(key => baselineSet.add(key));

    if (!fadeEnabled || !bbox) {
      return baselineSet;
    }

    const fadedSet = new Set<string>();
    const heightInRows = bbox.maxRow - bbox.minRow;
    const s = fadeStart / 100;
    const e = fadeEnd / 100;
    const smoothness = fadeSmoothness / 100;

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

        // Calculate flip probability
        let p = 0;
        if (e > s) {
          p = (noisyDist - s) / (e - s);
        } else {
          p = noisyDist >= s ? 1 : 0;
        }
        p = Math.max(0, Math.min(1, p));

        // Use a second derived random value for flipping to avoid correlation with the noise
        const randVal2 = getCellRng(c, r, fadeSeed + 5000);

        const shouldFlip = randVal2 < p;
        const isOn = shouldFlip ? !originallyOn : originallyOn;

        if (isOn) {
          fadedSet.add(key);
        }
      }
    }
    return fadedSet;
  }, [croppedOriginalDots, packedDotsSet, fadeEnabled, fadeStart, fadeEnd, fadeSmoothness, fadeSeed, bbox]);

  const effectiveBufferDots = useMemo(() => {
    return packedCharacters.length > 0 ? packedBufferDots : initialBufferDots;
  }, [packedCharacters, packedBufferDots, initialBufferDots]);

  // Run the packing algorithm explicitly on user trigger
  const runPacking = () => {
    if (!bbox) return;

    const rng = mulberry32(packingSeed);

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
              const neighbors = getHexNeighbors(col, row);
              neighbors.forEach(nbr => {
                const nKey = getCellKey(nbr.col, nbr.row);
                blocked.add(nKey);
                bufferDots.add(nKey);
              });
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
    const scale = Math.min(2.0, Math.max(0.2, Math.min(scaleX, scaleY)));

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
    newScale = Math.max(0.1, Math.min(newScale, 8));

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

    // Determine what range to draw (render bounding box area + padding around it)
    const padding = 5;
    const startCol = bbox.minCol - padding;
    const endCol = bbox.maxCol + padding;
    const startRow = bbox.minRow - padding;
    const endRow = bbox.maxRow + padding;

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

        if (isOn) {
          let renderSize = 12;
          if (isOriginalDot) {
            renderSize = Math.max(1, onDotSize - sizeShift);
          } else if (isPackedDot) {
            renderSize = packedDotSize - sizeShift;
            const minAllowed = Math.min(onDotSize, offDotSize);
            const maxAllowed = Math.max(onDotSize, offDotSize);
            renderSize = Math.max(minAllowed, Math.min(maxAllowed, renderSize));
          } else {
            // Flipped from OFF to ON
            renderSize = Math.max(1, onDotSize - sizeShift);
          }

          if (debugMode) {
            if (isOriginalDot) {
              ctx.fillStyle = '#15803d'; // Green for equations
            } else if (isPackedDot) {
              ctx.fillStyle = '#ef4444'; // Red for packed characters
            } else {
              ctx.fillStyle = '#3b82f6'; // Blue for flipped ON dots
            }
          } else {
            ctx.fillStyle = '#000000'; // All black in normal mode
          }

          ctx.beginPath();
          ctx.arc(world.x, world.y, renderSize / 2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Off Dots / Spaces
          let baseSize = offDotSize;
          if (isPackedDot) {
            baseSize = onDotSize - (packedDotSize - offDotSize);
          }
          const renderSize = Math.max(0.5, baseSize + sizeShift);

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
            ctx.fillStyle = '#1a1a1a';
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
    transform, debugMode, croppedOriginalDots, packedCharacters, packedBufferDots, initialBufferDots, finalOnDots, onDotSize, offDotSize, packedDotSize,
    randomPercent, blueNoiseTile, bbox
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

        let renderSize = 0;
        if (isOn) {
          if (isOriginalDot) {
            renderSize = Math.max(1, onDotSize - sizeShift);
          } else if (isPackedDot) {
            renderSize = packedDotSize - sizeShift;
            const minAllowed = Math.min(onDotSize, offDotSize);
            const maxAllowed = Math.max(onDotSize, offDotSize);
            renderSize = Math.max(minAllowed, Math.min(maxAllowed, renderSize));
          } else {
            renderSize = Math.max(1, onDotSize - sizeShift);
          }
        } else {
          // Off Dots / Spaces
          let baseSize = offDotSize;
          if (isPackedDot) {
            baseSize = onDotSize - (packedDotSize - offDotSize);
          }
          renderSize = Math.max(0.5, baseSize + sizeShift);
        }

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
        selectedCategories: Array.from(selectedCategories),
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
    selectedCategories,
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
        <div className="editor-toolbar" style={{ position: 'absolute', top: '10px', left: '10px', right: '10px', zIndex: 10, background: 'rgba(255,255,255,0.85)', backdropFilter: 'blur(8px)', borderRadius: '12px', padding: '10px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', boxShadow: '0 2px 8px rgba(0,0,0,0.05)' }}>
          <div className="toolbar-stats" style={{ display: 'flex', gap: '20px', fontSize: '13px' }}>
            <span>Crop Boundary: <strong>{bbox.width} × {bbox.height} units ({bbox.gridColsCount} cols × {bbox.gridRowsCount} rows)</strong></span>
            <span>Original Dots: <strong style={{ color: '#15803d' }}>{croppedOriginalDots.size}</strong></span>
            <span>Packed Characters: <strong style={{ color: '#ef4444' }}>{packedCharacters.length}</strong></span>
            <span>Total Dots: <strong>{finalOnDots.size}</strong></span>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button className="btn outline-sm" onClick={centerCanvasOnBbox}>🔍 Reset View</button>
          </div>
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
          </>
        )}
      </aside>
    </div>
  );
};
