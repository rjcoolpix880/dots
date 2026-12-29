import { useEffect, useRef, useState, useMemo } from 'react';
import { getMainPanelCellBounds } from './utils/equationPacking';
import { fitCamera, useViewContext } from './utils/viewState';

// --- Constants & Types ---


interface Point { x: number; y: number; }
interface GridCell { col: number; row: number; }
interface CopiedPattern {
  referenceCell: GridCell;
  dots: { dx: number; dy: number }[];
}

export interface PlacedBlockInfo {
  instanceId: string;
  origin: GridCell;
  dots: Set<string>;
}

interface CanvasGridProps {
  cameraKey: string; // name this canvas's pan/zoom is saved under
  onDotSize: number;
  offDotSize: number;
  randomPercent: number;
  randomSeed: number;
  unitSpacing?: number;
  onPatternCopied?: (hasPattern: boolean) => void;
  triggerCopy?: number;
  triggerPaste?: number;
  triggerInvertPaste?: number;
  triggerUndo?: number;
  triggerRedo?: number;
  triggerClear?: number;
  triggerExport?: number;
  importPayload?: { dots: string[]; id?: number; resetCamera?: boolean } | null;
  onUndoRedoStateChange?: (canUndo: boolean, canRedo: boolean) => void;

  // Sync callbacks
  onDotsChange?: (dots: Set<string>) => void;

  // Grid dimensions & baseline bounds
  gridCols?: number; // default 500
  gridRows?: number; // default 500
  baselineLines?: { col: number; row: number; visible: boolean };
  panelBounds?: { width: number; height: number; visible: boolean };

  // Floating Stamp Mode
  stampBlockPattern?: { dots: string[]; referenceCell?: GridCell } | null;
  onStampPlace?: (originCell: GridCell) => void;
  onCancelStamp?: () => void;

  // Dark Green CAD Block Dots & Block Management
  blockDots?: Set<string>;
  placedBlocks?: PlacedBlockInfo[];
  selectedBlockId?: string | null;
  selectedBlockIds?: Set<string>;
  onSelectBlock?: (instanceId: string | null) => void;
  onSelectBlocks?: (instanceIds: Set<string>) => void;
  onBlockMove?: (instanceId: string, newOrigin: GridCell) => void;
  onBlocksMove?: (moves: { instanceId: string; newOrigin: GridCell }[]) => void;
  onBlockDelete?: (instanceId: string) => void;
  onBlocksDelete?: (instanceIds: Set<string>) => void;
  renderBlocksBlack?: boolean;

  // Optional rendering overlays / behavior switches
  disableManualDots?: boolean;              // single clicks no longer toggle manual dots
  dotColorOverrides?: Map<string, string>;  // per-cell ON dot color (e.g. color by equation)
  highlightDots?: Set<string>;              // OFF cells to tint (e.g. packing border zones)
  highlightColor?: string;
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

export default function CanvasGrid({
  cameraKey,
  onDotSize,
  offDotSize,
  randomPercent,
  randomSeed,
  unitSpacing = 32,
  onPatternCopied,
  triggerCopy,
  triggerPaste,
  triggerInvertPaste,
  triggerUndo,
  triggerRedo,
  triggerClear,
  triggerExport,
  importPayload,
  onUndoRedoStateChange,
  onDotsChange,
  gridCols = 500,
  gridRows = 500,
  baselineLines,
  panelBounds,
  stampBlockPattern,
  onStampPlace,
  onCancelStamp,
  blockDots,
  placedBlocks = [],
  selectedBlockId = null,
  selectedBlockIds,
  onSelectBlock,
  onSelectBlocks,
  onBlockMove,
  onBlocksMove,
  onBlockDelete,
  onBlocksDelete,
  renderBlocksBlack = false,
  disableManualDots = false,
  dotColorOverrides,
  highlightDots,
  highlightColor = '#d1d5db'
}: CanvasGridProps) {
  const BASE_SPACING = Math.max(1, unitSpacing);
  const SPACING_X = BASE_SPACING;
  const SPACING_Y = BASE_SPACING * (Math.sqrt(3) / 2);

  const canvasRef = useRef<HTMLCanvasElement>(null);

  const GRID_COLS = gridCols;
  const GRID_ROWS = gridRows;

  // Effective selected block IDs
  const effectiveSelectedBlockIds = useMemo(() => {
    if (selectedBlockIds && selectedBlockIds.size > 0) return selectedBlockIds;
    if (selectedBlockId) return new Set([selectedBlockId]);
    return new Set<string>();
  }, [selectedBlockIds, selectedBlockId]);

  const notifySelectBlocks = (ids: Set<string>) => {
    if (onSelectBlocks) {
      onSelectBlocks(ids);
    } else if (onSelectBlock) {
      onSelectBlock(ids.size > 0 ? Array.from(ids)[0] : null);
    }
  };

  const notifyBlocksMove = (moves: { instanceId: string; newOrigin: GridCell }[]) => {
    if (onBlocksMove) {
      onBlocksMove(moves);
    } else if (onBlockMove) {
      moves.forEach(m => onBlockMove(m.instanceId, m.newOrigin));
    }
  };

  const notifyDeleteBlocks = (ids: Set<string>) => {
    if (onBlocksDelete) {
      onBlocksDelete(ids);
    } else if (onBlockDelete) {
      ids.forEach(id => onBlockDelete(id));
    }
  };

  // State for rendering and interaction
  const [onDots, setOnDots] = useState<Set<string>>(new Set());
  const { getCamera, setCamera } = useViewContext();
  const [transform, setTransform] = useState(() => {
    const saved = getCamera(cameraKey);
    return saved ? fitCamera(saved, window.innerWidth, window.innerHeight) : { x: 0, y: 0, scale: 1 };
  });

  // Remember pan/zoom so it is saved with the project
  useEffect(() => {
    if (transform.x === 0 && transform.y === 0 && transform.scale === 1) return;
    setCamera(cameraKey, { ...transform, canvasWidth: window.innerWidth, canvasHeight: window.innerHeight });
  }, [transform, cameraKey, setCamera]);
  
  // Interaction refs
  const isPanning = useRef(false);
  const isSelecting = useRef(false);

  // Combined Drag refs for multi-block + manual dot dragging
  const isDraggingCombined = useRef(false);
  const dragStartCell = useRef<GridCell | null>(null);
  const initialBlockOrigins = useRef<Map<string, GridCell>>(new Map());
  const initialManualDots = useRef<GridCell[]>([]);

  const lastMouse = useRef<Point>({ x: 0, y: 0 });
  const selectionStart = useRef<Point | null>(null);
  const selectionEnd = useRef<Point | null>(null);
  
  // Selection & Copy/Paste state
  const [selectedDots, setSelectedDots] = useState<Set<string>>(new Set());
  const copiedPattern = useRef<CopiedPattern | null>(null);
  const [isPasting, setIsPasting] = useState(false);
  const [isInvertedPaste, setIsInvertedPaste] = useState(false);
  const hoverCell = useRef<GridCell | null>(null);
  
  // Dragging selection state
  const isDraggingSelection = useRef(false);
  const dragPattern = useRef<CopiedPattern | null>(null);
  const selectionModifiers = useRef<{ shift: boolean; alt: boolean }>({ shift: false, alt: false });
  const isSpacePressed = useRef(false);

  // History state & refs for Undo/Redo
  const MAX_HISTORY = 50;
  const pastRef = useRef<Set<string>[]>([]);
  const futureRef = useRef<Set<string>[]>([]);
  const dragInitialDots = useRef<Set<string> | null>(null);

  const updateDotsState = (newDots: Set<string>) => {
    setOnDots(newDots);
    if (onDotsChange) onDotsChange(newDots);
  };

  const notifyUndoRedo = () => {
    if (onUndoRedoStateChange) {
      onUndoRedoStateChange(pastRef.current.length > 0, futureRef.current.length > 0);
    }
  };

  const pushHistory = (stateToRecord: Set<string>) => {
    pastRef.current.push(new Set(stateToRecord));
    if (pastRef.current.length > MAX_HISTORY) {
      pastRef.current.shift();
    }
    futureRef.current = [];
    notifyUndoRedo();
  };

  const handleUndo = () => {
    if (pastRef.current.length === 0) return;
    const previousState = pastRef.current.pop()!;
    futureRef.current.push(new Set(onDots));
    updateDotsState(previousState);
    setSelectedDots(new Set());
    notifyUndoRedo();
  };

  const handleRedo = () => {
    if (futureRef.current.length === 0) return;
    const nextState = futureRef.current.pop()!;
    pastRef.current.push(new Set(onDots));
    updateDotsState(nextState);
    setSelectedDots(new Set());
    notifyUndoRedo();
  };
  
  const blueNoiseTile = useMemo(() => {
    return generateBlueNoiseTile(randomSeed);
  }, [randomSeed]);

  const drawRef = useRef<() => void>(() => {});

  // --- External Triggers ---
  useEffect(() => {
    if (triggerCopy) handleCopy();
  }, [triggerCopy]);

  useEffect(() => {
    if (triggerPaste && copiedPattern.current) {
      setIsPasting(true);
      setIsInvertedPaste(false);
    }
  }, [triggerPaste]);

  useEffect(() => {
    if (triggerInvertPaste && copiedPattern.current) {
      setIsPasting(true);
      setIsInvertedPaste(true);
    }
  }, [triggerInvertPaste]);

  useEffect(() => {
    if (triggerUndo) handleUndo();
  }, [triggerUndo]);

  useEffect(() => {
    if (triggerRedo) handleRedo();
  }, [triggerRedo]);

  useEffect(() => {
    if (triggerClear) {
      pushHistory(onDots);
      updateDotsState(new Set());
      setSelectedDots(new Set());
      setIsPasting(false);
      setIsInvertedPaste(false);
      copiedPattern.current = null;
      if (onPatternCopied) onPatternCopied(false);
    }
  }, [triggerClear]);

  useEffect(() => {
    if (triggerExport) {
      const data = JSON.stringify(Array.from(onDots));
      const blob = new Blob([data], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'hex-grid-pattern.json';
      a.click();
      URL.revokeObjectURL(url);
    }
  }, [triggerExport]);

  // Track last rendered dots string to detect real updates live without resetting camera
  const lastDotsStrRef = useRef<string>('');

  // Handle dot pattern updates from parent steps
  useEffect(() => {
    if (importPayload && importPayload.dots) {
      const dotsStr = importPayload.dots.join(';');
      if (dotsStr !== lastDotsStrRef.current) {
        lastDotsStrRef.current = dotsStr;
        const newDots = new Set<string>(importPayload.dots);
        setOnDots(newDots);

        // ONLY auto-center camera if explicitly requested (e.g. on initial load or explicit file import)
        if (importPayload.resetCamera || (transform.scale === 1 && transform.x === 0 && transform.y === 0 && newDots.size > 0)) {
          let minCol = Infinity, maxCol = -Infinity;
          let minRow = Infinity, maxRow = -Infinity;

          newDots.forEach(key => {
            const cell = parseCellKey(key);
            if (cell.col < minCol) minCol = cell.col;
            if (cell.col > maxCol) maxCol = cell.col;
            if (cell.row < minRow) minRow = cell.row;
            if (cell.row > maxRow) maxRow = cell.row;
          });

          const minWorldX = minCol * SPACING_X;
          const maxWorldX = maxCol * SPACING_X;
          const minWorldY = minRow * SPACING_Y;
          const maxWorldY = maxRow * SPACING_Y;

          const patternWidth = Math.max(SPACING_X, maxWorldX - minWorldX + SPACING_X * 2);
          const patternHeight = Math.max(SPACING_Y, maxWorldY - minWorldY + SPACING_Y * 2);

          const centerWorldX = (minWorldX + maxWorldX) / 2;
          const centerWorldY = (minWorldY + maxWorldY) / 2;

          const canvasWidth = window.innerWidth || 1000;
          const canvasHeight = window.innerHeight || 800;

          const scaleX = (canvasWidth * 0.7) / patternWidth;
          const scaleY = (canvasHeight * 0.7) / patternHeight;
          const targetScale = Math.min(1.8, Math.max(0.15, Math.min(scaleX, scaleY)));

          setTransform({
            x: canvasWidth / 2 - centerWorldX * targetScale,
            y: canvasHeight / 2 - centerWorldY * targetScale,
            scale: targetScale
          });
        }
      }
    }
  }, [importPayload, gridCols, gridRows]);


  // --- Coordinate Math ---
  const getShiftedCell = (target: GridCell, ref: GridCell, dx: number, dy: number): GridCell => {
    const originalRow = ref.row + dy;
    let correction = 0;
    
    if (ref.row % 2 === 0 && target.row % 2 !== 0 && originalRow % 2 !== 0) correction = 1;
    if (ref.row % 2 !== 0 && target.row % 2 === 0 && originalRow % 2 === 0) correction = -1;
    
    return {
      col: target.col + dx + correction,
      row: target.row + dy
    };
  };

  const getScreenToWorld = (screenX: number, screenY: number) => {
    return {
      x: (screenX - transform.x) / transform.scale,
      y: (screenY - transform.y) / transform.scale
    };
  };

  const getWorldToCell = (worldX: number, worldY: number): GridCell => {
    const row = Math.round(worldY / SPACING_Y);
    const offset = (row % 2 !== 0) ? (SPACING_X / 2) : 0;
    const col = Math.round((worldX - offset) / SPACING_X);
    return { col, row };
  };

  const getCellToWorld = (col: number, row: number): Point => {
    const offset = (row % 2 !== 0) ? (SPACING_X / 2) : 0;
    return {
      x: col * SPACING_X + offset,
      y: row * SPACING_Y
    };
  };

  const getCellKey = (col: number, row: number) => `${col},${row}`;
  const parseCellKey = (key: string): GridCell => {
    const [c, r] = key.split(',');
    return { col: parseInt(c, 10), row: parseInt(r, 10) };
  };

  // --- Interaction Handlers ---
  const handleCopy = () => {
    if (selectedDots.size === 0) return;
    
    let minRow = Infinity;
    let minCol = Infinity;
    const dotsArray = Array.from(selectedDots).map(parseCellKey);
    
    dotsArray.forEach(cell => {
      if (cell.row < minRow) {
        minRow = cell.row;
        minCol = cell.col;
      } else if (cell.row === minRow && cell.col < minCol) {
        minCol = cell.col;
      }
    });

    const refCell = { col: minCol, row: minRow };
    const patternDots = dotsArray.map(cell => ({
      dx: cell.col - refCell.col,
      dy: cell.row - refCell.row
    }));

    copiedPattern.current = { referenceCell: refCell, dots: patternDots };
    if (onPatternCopied) onPatternCopied(true);
  };

  const startCombinedDrag = (e: React.PointerEvent, startCell: GridCell, activeBlockIdsOverride?: Set<string>) => {
    const activeBlockIds = activeBlockIdsOverride || effectiveSelectedBlockIds;

    isDraggingCombined.current = true;
    dragStartCell.current = startCell;
    dragInitialDots.current = new Set(onDots);

    // Record initial block origins
    const initialOriginsMap = new Map<string, GridCell>();
    activeBlockIds.forEach(id => {
      const blk = placedBlocks.find(b => b.instanceId === id);
      if (blk) initialOriginsMap.set(id, { ...blk.origin });
    });
    initialBlockOrigins.current = initialOriginsMap;

    // Record initial manual dots (only manual dots in selectedDots)
    const initialManualList: GridCell[] = [];
    selectedDots.forEach(k => {
      if (!blockDots || !blockDots.has(k)) {
        initialManualList.push(parseCellKey(k));
      }
    });
    initialManualDots.current = initialManualList;

    if (initialManualList.length > 0) {
      const patternDots = initialManualList.map(c => ({
        dx: c.col - startCell.col,
        dy: c.row - startCell.row
      }));
      dragPattern.current = { referenceCell: startCell, dots: patternDots };

      // Temporarily remove initial manual dots from onDots during drag
      const newDots = new Set(onDots);
      initialManualList.forEach(c => newDots.delete(getCellKey(c.col, c.row)));
      updateDotsState(newDots);
    } else {
      dragPattern.current = null;
    }

    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    
    lastMouse.current = { x, y };
    selectionModifiers.current = { shift: e.shiftKey, alt: e.altKey };

    if (e.button === 2 || e.button === 1 || (e.button === 0 && isSpacePressed.current)) {
      // Pan
      isPanning.current = true;
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    } else if (e.button === 0) {
      const world = getScreenToWorld(x, y);
      const cell = getWorldToCell(world.x, world.y);
      const key = getCellKey(cell.col, cell.row);

      // 1. Floating stamp mode placement
      if (stampBlockPattern && onStampPlace && hoverCell.current) {
        onStampPlace(hoverCell.current);
        return;
      }

      // 2. Check if user clicked on an existing CAD block instance or selected manual dot
      const hitBlock = placedBlocks.find(b => b.dots.has(key));
      const isManualDot = onDots.has(key) && (!blockDots || !blockDots.has(key));
      const isSelectedManualDot = isManualDot && selectedDots.has(key);
      const isSelectedBlock = hitBlock && effectiveSelectedBlockIds.has(hitBlock.instanceId);

      const isHitOnSelection = isSelectedBlock || isSelectedManualDot;

      if (isHitOnSelection && !e.shiftKey && !e.altKey) {
        startCombinedDrag(e, cell);
        return;
      }

      // 3. Click on a CAD block instance
      if (hitBlock) {
        let nextSelectedBlockIds: Set<string>;
        if (e.shiftKey) {
          nextSelectedBlockIds = new Set(effectiveSelectedBlockIds);
          if (nextSelectedBlockIds.has(hitBlock.instanceId)) {
            nextSelectedBlockIds.delete(hitBlock.instanceId);
          } else {
            nextSelectedBlockIds.add(hitBlock.instanceId);
          }
        } else if (e.altKey) {
          nextSelectedBlockIds = new Set(effectiveSelectedBlockIds);
          nextSelectedBlockIds.delete(hitBlock.instanceId);
        } else {
          nextSelectedBlockIds = new Set([hitBlock.instanceId]);
          setSelectedDots(new Set()); // clear manual dots selection when selecting single block
        }

        notifySelectBlocks(nextSelectedBlockIds);

        if (!e.shiftKey && !e.altKey) {
          startCombinedDrag(e, cell, nextSelectedBlockIds);
        } else {
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
        }
        return;
      }

      // 4. Paste Action
      if (isPasting && copiedPattern.current && hoverCell.current) {
        pushHistory(onDots);
        const target = hoverCell.current;
        const newDots = new Set(onDots);
        copiedPattern.current.dots.forEach(d => {
          const shifted = getShiftedCell(target, copiedPattern.current!.referenceCell, d.dx, d.dy);
          const k = getCellKey(shifted.col, shifted.row);
          if (shifted.col >= 0 && shifted.col < GRID_COLS && shifted.row >= 0 && shifted.row < GRID_ROWS) {
            if (isInvertedPaste) {
              newDots.delete(k);
            } else {
              newDots.add(k);
            }
          }
        });
        updateDotsState(newDots);
        setIsPasting(false);
        setIsInvertedPaste(false);
      } else {
        // 5. Start selection or manual dot drag
        if (!e.shiftKey && !e.altKey) {
          notifySelectBlocks(new Set()); // clear block selection when clicking outside without shift/alt
        }
        isSelecting.current = true;
        selectionStart.current = { x, y };
        selectionEnd.current = { x, y };
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (isPanning.current) {
      const dx = x - lastMouse.current.x;
      const dy = y - lastMouse.current.y;
      setTransform(prev => ({ ...prev, x: prev.x + dx, y: prev.y + dy }));
      lastMouse.current = { x, y };
    } else if (isDraggingCombined.current && dragStartCell.current) {
      const world = getScreenToWorld(x, y);
      const cell = getWorldToCell(world.x, world.y);

      // Move blocks live!
      if (initialBlockOrigins.current.size > 0) {
        const moves: { instanceId: string; newOrigin: GridCell }[] = [];
        initialBlockOrigins.current.forEach((initialOrigin, instanceId) => {
          const dx = initialOrigin.col - dragStartCell.current!.col;
          const dy = initialOrigin.row - dragStartCell.current!.row;
          const newOrigin = getShiftedCell(cell, dragStartCell.current!, dx, dy);
          moves.push({ instanceId, newOrigin });
        });
        notifyBlocksMove(moves);
      }

      if (!hoverCell.current || hoverCell.current.col !== cell.col || hoverCell.current.row !== cell.row) {
        hoverCell.current = cell;
        requestAnimationFrame(() => drawRef.current());
      }
    } else if (isSelecting.current) {
      selectionEnd.current = { x, y };
      requestAnimationFrame(() => drawRef.current());
    } else if (isDraggingSelection.current && dragPattern.current) {
      const world = getScreenToWorld(x, y);
      const cell = getWorldToCell(world.x, world.y);
      if (!hoverCell.current || hoverCell.current.col !== cell.col || hoverCell.current.row !== cell.row) {
        hoverCell.current = cell;
        requestAnimationFrame(() => drawRef.current());
      }
    } else {
      const world = getScreenToWorld(x, y);
      const cell = getWorldToCell(world.x, world.y);
      
      if (!hoverCell.current || hoverCell.current.col !== cell.col || hoverCell.current.row !== cell.row) {
        hoverCell.current = cell;
        if (isPasting || stampBlockPattern) requestAnimationFrame(() => drawRef.current());
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    isPanning.current = false;

    if (isDraggingCombined.current && dragStartCell.current) {
      isDraggingCombined.current = false;
      const targetCell = hoverCell.current || dragStartCell.current;

      if (dragInitialDots.current) {
        pushHistory(dragInitialDots.current);
        dragInitialDots.current = null;
      }

      if (dragPattern.current && initialManualDots.current.length > 0) {
        const newDots = new Set(onDots);
        const newSelectedDots = new Set<string>();

        dragPattern.current.dots.forEach(d => {
          const shifted = getShiftedCell(targetCell, dragPattern.current!.referenceCell, d.dx, d.dy);
          const key = getCellKey(shifted.col, shifted.row);
          if (shifted.col >= 0 && shifted.col < GRID_COLS && shifted.row >= 0 && shifted.row < GRID_ROWS) {
            newDots.add(key);
            newSelectedDots.add(key);
          }
        });

        updateDotsState(newDots);
        setSelectedDots(newSelectedDots);
      }

      dragPattern.current = null;
      initialBlockOrigins.current.clear();
      initialManualDots.current = [];
      dragStartCell.current = null;

      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      requestAnimationFrame(() => drawRef.current());
      return;
    }
    
    if (isSelecting.current) {
      isSelecting.current = false;
      
      if (selectionStart.current && selectionEnd.current) {
        const dx = Math.abs(selectionEnd.current.x - selectionStart.current.x);
        const dy = Math.abs(selectionEnd.current.y - selectionStart.current.y);
        const isShift = selectionModifiers.current.shift;
        const isAlt = selectionModifiers.current.alt;
        
        if (dx < 5 && dy < 5) {
          // Single click
          const world = getScreenToWorld(selectionEnd.current.x, selectionEnd.current.y);
          const cell = getWorldToCell(world.x, world.y);
          if (cell.col >= 0 && cell.col < GRID_COLS && cell.row >= 0 && cell.row < GRID_ROWS) {
            const key = getCellKey(cell.col, cell.row);
            const isBlockHit = blockDots ? blockDots.has(key) : false;

            if (!isBlockHit) {
              if (isShift) {
                if (onDots.has(key)) {
                  setSelectedDots(prev => {
                    const next = new Set(prev);
                    next.add(key);
                    return next;
                  });
                }
              } else if (isAlt) {
                setSelectedDots(prev => {
                  const next = new Set(prev);
                  next.delete(key);
                  return next;
                });
              } else if (disableManualDots) {
                // Manual dot editing turned off: a plain click just clears selection
                setSelectedDots(new Set());
                notifySelectBlocks(new Set());
              } else {
                // Single click toggle manual dot
                pushHistory(onDots);
                const newDots = new Set(onDots);
                if (newDots.has(key)) newDots.delete(key);
                else newDots.add(key);
                updateDotsState(newDots);
                setSelectedDots(new Set());
                notifySelectBlocks(new Set());
              }
            }
          }
        } else {
          // Box selection
          const minScreenX = Math.min(selectionStart.current.x, selectionEnd.current.x);
          const maxScreenX = Math.max(selectionStart.current.x, selectionEnd.current.x);
          const minScreenY = Math.min(selectionStart.current.y, selectionEnd.current.y);
          const maxScreenY = Math.max(selectionStart.current.y, selectionEnd.current.y);
          
          const tl = getScreenToWorld(minScreenX, minScreenY);
          const br = getScreenToWorld(maxScreenX, maxScreenY);
          
          const boxSelectedManualDots = new Set<string>();
          const boxSelectedBlockIds = new Set<string>();

          onDots.forEach(key => {
            const cell = parseCellKey(key);
            const world = getCellToWorld(cell.col, cell.row);
            if (world.x >= tl.x && world.x <= br.x && world.y >= tl.y && world.y <= br.y) {
              if (blockDots && blockDots.has(key)) {
                const parentBlock = placedBlocks.find(b => b.dots.has(key));
                if (parentBlock) {
                  boxSelectedBlockIds.add(parentBlock.instanceId);
                }
              } else {
                boxSelectedManualDots.add(key);
              }
            }
          });

          if (isShift) {
            setSelectedDots(prev => {
              const next = new Set(prev);
              boxSelectedManualDots.forEach(k => next.add(k));
              return next;
            });
            const mergedBlockIds = new Set(effectiveSelectedBlockIds);
            boxSelectedBlockIds.forEach(id => mergedBlockIds.add(id));
            notifySelectBlocks(mergedBlockIds);
          } else if (isAlt) {
            setSelectedDots(prev => {
              const next = new Set(prev);
              boxSelectedManualDots.forEach(k => next.delete(k));
              return next;
            });
            const remainingBlockIds = new Set(effectiveSelectedBlockIds);
            boxSelectedBlockIds.forEach(id => remainingBlockIds.delete(id));
            notifySelectBlocks(remainingBlockIds);
          } else {
            setSelectedDots(boxSelectedManualDots);
            notifySelectBlocks(boxSelectedBlockIds);
          }
        }
      }
      selectionStart.current = null;
      selectionEnd.current = null;
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      
      requestAnimationFrame(() => drawRef.current());
    }
  };

  const handleWheel = (e: React.WheelEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    const zoomSpeed = 0.1;
    const delta = e.deltaY > 0 ? 1 - zoomSpeed : 1 + zoomSpeed;
    
    let newScale = transform.scale * delta;
    newScale = Math.max(0.05, Math.min(newScale, 10));

    const targetX = (mouseX - transform.x) / transform.scale;
    const targetY = (mouseY - transform.y) / transform.scale;

    setTransform({
      x: mouseX - targetX * newScale,
      y: mouseY - targetY * newScale,
      scale: newScale
    });
  };

  // Keyboard events
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'SELECT') return;

      if (e.code === 'Space') {
        isSpacePressed.current = true;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        handleCopy();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
        if (copiedPattern.current) {
          setIsPasting(true);
          setIsInvertedPaste(false);
        }
      } else if (e.key.toLowerCase() === 'i') {
        if (copiedPattern.current) {
          if (!isPasting) {
            setIsPasting(true);
            setIsInvertedPaste(true);
          } else {
            setIsInvertedPaste(prev => !prev);
          }
        }
      } else if (e.key === 'Escape') {
        setIsPasting(false);
        setIsInvertedPaste(false);
        setSelectedDots(new Set());
        notifySelectBlocks(new Set());
        if (onCancelStamp) onCancelStamp();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (effectiveSelectedBlockIds.size > 0) {
          notifyDeleteBlocks(effectiveSelectedBlockIds);
          notifySelectBlocks(new Set());
        }

        if (selectedDots.size > 0) {
          pushHistory(onDots);
          const newDots = new Set(onDots);
          selectedDots.forEach(key => newDots.delete(key));
          updateDotsState(newDots);
          setSelectedDots(new Set());
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'SELECT') return;
      if (e.code === 'Space') {
        isSpacePressed.current = false;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [selectedDots, onDots, isPasting, effectiveSelectedBlockIds, onBlocksDelete, onBlockDelete, onSelectBlocks, onSelectBlock]);

  // --- Render Loop ---
  const draw = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = canvas;
    ctx.clearRect(0, 0, width, height);

    ctx.save();
    ctx.translate(transform.x, transform.y);
    ctx.scale(transform.scale, transform.scale);

    const tl = getScreenToWorld(0, 0);
    const br = getScreenToWorld(width, height);
    
    const paddingX = Math.max(onDotSize, offDotSize) / transform.scale + SPACING_X;
    const paddingY = Math.max(onDotSize, offDotSize) / transform.scale + SPACING_Y;

    const startRow = Math.max(0, Math.floor((tl.y - paddingY) / SPACING_Y));
    const endRow = Math.min(GRID_ROWS - 1, Math.ceil((br.y + paddingY) / SPACING_Y));
    
    const startCol = Math.max(0, Math.floor((tl.x - paddingX) / SPACING_X));
    const endCol = Math.min(GRID_COLS - 1, Math.ceil((br.x + paddingX) / SPACING_X));

    // 0. Draw Baseline Lines
    if (baselineLines && baselineLines.visible) {
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);

      if (baselineLines.row >= 0 && baselineLines.row < GRID_ROWS) {
        const yPos = baselineLines.row * SPACING_Y;
        ctx.beginPath();
        ctx.moveTo(0, yPos);
        ctx.lineTo(GRID_COLS * SPACING_X, yPos);
        ctx.stroke();
      }

      if (baselineLines.col >= 0 && baselineLines.col < GRID_COLS) {
        const xPos = baselineLines.col * SPACING_X;
        ctx.beginPath();
        ctx.moveTo(xPos, 0);
        ctx.lineTo(xPos, GRID_ROWS * SPACING_Y);
        ctx.stroke();
      }

      ctx.setLineDash([]);

      const intersectPos = getCellToWorld(baselineLines.col, baselineLines.row);
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(intersectPos.x, intersectPos.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // 0b. Draw Panel Boundary Outline
    if (panelBounds && panelBounds.visible) {
      const pWidth = panelBounds.width;
      const pHeight = panelBounds.height;
      const { minCol: startC, maxCol: endC, minRow: startR, maxRow: endR } = getMainPanelCellBounds(pWidth, pHeight, GRID_COLS);

      const topLeftWorld = getCellToWorld(startC, startR);
      const botRightWorld = getCellToWorld(endC, endR);

      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 2;
      ctx.strokeRect(
        topLeftWorld.x - SPACING_X / 2,
        topLeftWorld.y - SPACING_Y / 2,
        botRightWorld.x - topLeftWorld.x + SPACING_X,
        botRightWorld.y - topLeftWorld.y + SPACING_Y
      );

      ctx.font = '12px Inter, sans-serif';
      ctx.fillStyle = '#64748b';
      ctx.fillText(
        `PANEL BOUNDS: ${pWidth} × ${pHeight} units (${endC - startC + 1} cols × ${endR - startR + 1} rows)`,
        topLeftWorld.x - SPACING_X / 2 + 6,
        topLeftWorld.y - SPACING_Y / 2 - 8
      );
    }


    // 1 & 2. Draw Grid Dots
    const threshold = randomPercent / 100;
    const maxShift = Math.max(0, (onDotSize - offDotSize) / 2);

    for (let row = startRow; row <= endRow; row++) {
      const tileR = ((row % TILE_SIZE) + TILE_SIZE) % TILE_SIZE;
      
      for (let col = startCol; col <= endCol; col++) {
        const key = getCellKey(col, row);
        const baseIsOn = onDots.has(key);
        const isBlockDot = blockDots ? blockDots.has(key) : false;

        let isSelectedBlockDot = false;
        if (isBlockDot && effectiveSelectedBlockIds.size > 0) {
          const parentBlock = placedBlocks.find(b => b.dots.has(key));
          if (parentBlock && effectiveSelectedBlockIds.has(parentBlock.instanceId)) {
            isSelectedBlockDot = true;
          }
        }

        const isSelected = selectedDots.has(key) || isSelectedBlockDot;
        
        let sizeShift = 0;
        if (threshold > 0) {
          const tileC = ((col % TILE_SIZE) + TILE_SIZE) % TILE_SIZE;
          const bnVal = blueNoiseTile[tileR * TILE_SIZE + tileC];
          if (bnVal < threshold) {
            const v = bnVal / threshold;
            sizeShift = v * maxShift;
          }
        }

        const world = getCellToWorld(col, row);

        if (baseIsOn) {
          const renderSize = Math.max(1, onDotSize - sizeShift);

          if (isSelected) {
            ctx.fillStyle = '#3b82f6';
          } else if (dotColorOverrides && dotColorOverrides.has(key)) {
            ctx.fillStyle = dotColorOverrides.get(key)!;
          } else if (isBlockDot) {
            ctx.fillStyle = renderBlocksBlack ? '#000000' : '#15803d'; // Black or Dark Green for linked CAD block dots
          } else {
            ctx.fillStyle = '#000000'; // Black for manual dots
          }

          ctx.beginPath();
          ctx.arc(world.x, world.y, renderSize / 2, 0, Math.PI * 2);
          ctx.fill();

          if (isSelected) {
            ctx.strokeStyle = '#3b82f6';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(world.x, world.y, (renderSize / 2) + 4, 0, Math.PI * 2);
            ctx.stroke();
          }
        } else {
          const renderSize = Math.max(0.5, offDotSize + sizeShift);
          // Highlighted cells (packing buffer) replace the dark OFF dot with a light grey one, like Step 4 debug mode
          const isHighlighted = !isSelected && !!highlightDots && highlightDots.has(key);
          ctx.fillStyle = isSelected ? '#3b82f6' : isHighlighted ? highlightColor : '#1a1a1a';
          ctx.beginPath();
          ctx.arc(world.x, world.y, isHighlighted ? (renderSize / 2) + 1 : renderSize / 2, 0, Math.PI * 2);
          ctx.fill();

          if (isSelected) {
            ctx.strokeStyle = '#3b82f6';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(world.x, world.y, (renderSize / 2) + 4, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }
    }

    // 2b. Draw Selected CAD Block Bounding Box Highlight(s)
    if (effectiveSelectedBlockIds.size > 0 && placedBlocks.length > 0) {
      effectiveSelectedBlockIds.forEach(id => {
        const activeBlock = placedBlocks.find(b => b.instanceId === id);
        if (activeBlock && activeBlock.dots.size > 0) {
          let minC = Infinity, maxC = -Infinity, minR = Infinity, maxR = -Infinity;
          activeBlock.dots.forEach(key => {
            const cell = parseCellKey(key);
            if (cell.col < minC) minC = cell.col;
            if (cell.col > maxC) maxC = cell.col;
            if (cell.row < minR) minR = cell.row;
            if (cell.row > maxR) maxR = cell.row;
          });

          const tlWorld = getCellToWorld(minC, minR);
          const brWorld = getCellToWorld(maxC, maxR);
          const pad = onDotSize + 4;

          ctx.strokeStyle = '#15803d';
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 4]);
          ctx.strokeRect(
            tlWorld.x - pad,
            tlWorld.y - pad,
            brWorld.x - tlWorld.x + pad * 2,
            brWorld.y - tlWorld.y + pad * 2
          );
          ctx.setLineDash([]);
        }
      });
    }

    // 3. Draw Pasting or Dragging or Stamp Floating Preview Ghost
    if (stampBlockPattern && hoverCell.current) {
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = '#15803d';
      const target = hoverCell.current;
      const refCell = stampBlockPattern.referenceCell || { col: 0, row: 0 };

      stampBlockPattern.dots.forEach(dotKey => {
        const cell = parseCellKey(dotKey);
        const dx = cell.col - refCell.col;
        const dy = cell.row - refCell.row;
        const shifted = getShiftedCell(target, refCell, dx, dy);

        if (shifted.col >= 0 && shifted.col < GRID_COLS && shifted.row >= 0 && shifted.row < GRID_ROWS) {
          const world = getCellToWorld(shifted.col, shifted.row);
          ctx.beginPath();
          ctx.arc(world.x, world.y, onDotSize / 2, 0, Math.PI * 2);
          ctx.fill();
        }
      });
      ctx.globalAlpha = 1.0;
    } else if ((isPasting && copiedPattern.current) || (isDraggingCombined.current && dragPattern.current) || (isDraggingSelection.current && dragPattern.current)) {
      const activePattern = isPasting ? copiedPattern.current : dragPattern.current;
      if (activePattern && hoverCell.current) {
        ctx.globalAlpha = 0.6;
        ctx.fillStyle = isPasting
          ? (isInvertedPaste ? '#ef4444' : '#10b981')
          : '#3b82f6';
        const target = hoverCell.current;
        activePattern.dots.forEach(d => {
          const shifted = getShiftedCell(target, activePattern.referenceCell, d.dx, d.dy);
          if (shifted.col >= 0 && shifted.col < GRID_COLS && shifted.row >= 0 && shifted.row < GRID_ROWS) {
            const world = getCellToWorld(shifted.col, shifted.row);
            ctx.beginPath();
            ctx.arc(world.x, world.y, onDotSize / 2, 0, Math.PI * 2);
            ctx.fill();

            if (isPasting && isInvertedPaste) {
              ctx.strokeStyle = '#ffffff';
              ctx.lineWidth = 1.5;
              ctx.beginPath();
              ctx.arc(world.x, world.y, Math.max(0.5, (onDotSize / 2) - 1.5), 0, Math.PI * 2);
              ctx.stroke();
            }
          }
        });
        ctx.globalAlpha = 1.0;
      }
    }

    ctx.restore();

    // 4. Draw Selection Box
    if (isSelecting.current && selectionStart.current && selectionEnd.current) {
      const minX = Math.min(selectionStart.current.x, selectionEnd.current.x);
      const minY = Math.min(selectionStart.current.y, selectionEnd.current.y);
      const w = Math.abs(selectionEnd.current.x - selectionStart.current.x);
      const h = Math.abs(selectionEnd.current.y - selectionStart.current.y);
      
      if (selectionModifiers.current.alt) {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.2)';
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.8)';
      } else if (selectionModifiers.current.shift) {
        ctx.fillStyle = 'rgba(16, 185, 129, 0.2)';
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.8)';
      } else {
        ctx.fillStyle = 'rgba(59, 130, 246, 0.2)';
        ctx.strokeStyle = 'rgba(59, 130, 246, 0.8)';
      }
      ctx.lineWidth = 1;
      ctx.fillRect(minX, minY, w, h);
      ctx.strokeRect(minX, minY, w, h);
    }
  };
  
  drawRef.current = draw;

  useEffect(() => {
    draw();
  }, [
    transform, onDots, selectedDots, isPasting, isInvertedPaste, onDotSize, offDotSize,
    randomPercent, randomSeed, blueNoiseTile, gridCols, gridRows, baselineLines, panelBounds,
    stampBlockPattern, blockDots, placedBlocks, effectiveSelectedBlockIds, renderBlocksBlack,
    dotColorOverrides, highlightDots, highlightColor
  ]);

  useEffect(() => {
    const handleResize = () => {
      if (canvasRef.current) {
        canvasRef.current.width = window.innerWidth;
        canvasRef.current.height = window.innerHeight;
        draw();
      }
    };
    
    window.addEventListener('resize', handleResize);
    handleResize();
    
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return (
    <>
      {stampBlockPattern && (
        <div className="paste-banner normal">
          <span>📍 STAMP MODE: Click anywhere on grid to place block</span>
          <span className="sub-text">Press <kbd>Esc</kbd> or click Cancel Stamp to stop</span>
        </div>
      )}
      {isPasting && (
        <div className={`paste-banner ${isInvertedPaste ? 'invert' : 'normal'}`}>
          <span>
            {isInvertedPaste ? '❌ INVERT PASTE (ERASER MODE)' : '📋 PASTE MODE (STAMP)'}
          </span>
          <span className="sub-text">
            Press <kbd>i</kbd> to toggle ({isInvertedPaste ? 'Stamp Mode' : 'Eraser Mode'}) • <kbd>Esc</kbd> to cancel
          </span>
        </div>
      )}
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onWheel={handleWheel}
        onContextMenu={(e) => e.preventDefault()}
        className="absolute top-0 left-0 w-full h-full cursor-crosshair touch-none bg-white"
      />
    </>
  );
}
