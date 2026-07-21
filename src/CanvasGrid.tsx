import { useEffect, useRef, useState, useMemo } from 'react';

// --- Constants & Types ---
const GRID_COLS = 500;
const GRID_ROWS = 500;
const BASE_SPACING = 30; // base distance between dot centers horizontally
const SPACING_X = BASE_SPACING;
const SPACING_Y = BASE_SPACING * (Math.sqrt(3) / 2);

interface Point { x: number; y: number; }
interface GridCell { col: number; row: number; }
interface CopiedPattern {
  referenceCell: GridCell;
  dots: { dx: number; dy: number }[]; // delta from referenceCell
}

interface CanvasGridProps {
  onDotSize: number;
  offDotSize: number;
  randomPercent: number;
  randomSeed: number;
  onPatternCopied: (hasPattern: boolean) => void;
  triggerCopy?: number;
  triggerPaste?: number;
  triggerInvertPaste?: number;
  triggerUndo?: number;
  triggerRedo?: number;
  triggerClear?: number;
  triggerExport?: number;
  importPayload?: { dots: string[]; id: number } | null;
  onUndoRedoStateChange?: (canUndo: boolean, canRedo: boolean) => void;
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
  onDotSize,
  offDotSize,
  randomPercent,
  randomSeed,
  onPatternCopied,
  triggerCopy,
  triggerPaste,
  triggerInvertPaste,
  triggerUndo,
  triggerRedo,
  triggerClear,
  triggerExport,
  importPayload,
  onUndoRedoStateChange
}: CanvasGridProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // State for rendering and interaction
  const [onDots, setOnDots] = useState<Set<string>>(new Set());
  const [transform, setTransform] = useState({ x: 0, y: 0, scale: 1 });
  
  // Interaction refs to avoid unnecessary re-renders during drag
  const isPanning = useRef(false);
  const isSelecting = useRef(false);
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
    setOnDots(previousState);
    setSelectedDots(new Set());
    notifyUndoRedo();
  };

  const handleRedo = () => {
    if (futureRef.current.length === 0) return;
    const nextState = futureRef.current.pop()!;
    pastRef.current.push(new Set(onDots));
    setOnDots(nextState);
    setSelectedDots(new Set());
    notifyUndoRedo();
  };
  
  // Blue Noise tile memoized by randomSeed
  const blueNoiseTile = useMemo(() => {
    return generateBlueNoiseTile(randomSeed);
  }, [randomSeed]);

  // Ref to always hold the latest draw function to avoid stale closures
  const drawRef = useRef<() => void>(() => {});

  // --- External Triggers (Copy, Paste, Undo, Redo, Clear, Export, Import) ---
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
      setOnDots(new Set());
      setSelectedDots(new Set());
      setIsPasting(false);
      setIsInvertedPaste(false);
      copiedPattern.current = null;
      onPatternCopied(false);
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

  // Handle actual import data when parent provides it
  useEffect(() => {
    if (importPayload && importPayload.dots) {
      try {
        pushHistory(onDots);
        const newDots = new Set<string>(importPayload.dots);
        setOnDots(newDots);
        setSelectedDots(new Set());

        // Auto-center camera view on imported pattern
        if (newDots.size > 0) {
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

          const scaleX = (canvasWidth * 0.8) / patternWidth;
          const scaleY = (canvasHeight * 0.8) / patternHeight;
          const targetScale = Math.min(1.5, Math.max(0.2, Math.min(scaleX, scaleY)));

          setTransform({
            x: canvasWidth / 2 - centerWorldX * targetScale,
            y: canvasHeight / 2 - centerWorldY * targetScale,
            scale: targetScale
          });
        }
      } catch (e) {
        console.error("Invalid import data", e);
      }
    }
  }, [importPayload]);


  // --- Coordinate Math ---
  const getShiftedCell = (target: GridCell, ref: GridCell, dx: number, dy: number): GridCell => {
    const originalRow = ref.row + dy;
    let correction = 0;
    
    // Hex grid (60-degree offset) correction logic:
    // When moving a pattern from an even row to an odd row (or vice versa), 
    // the staggered nature of the grid requires us to shift the column index of alternating rows
    // so that the geometric shape is perfectly preserved.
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
    
    // Find reference cell (e.g., top-left-most selected dot)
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
    onPatternCopied(true);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    
    lastMouse.current = { x, y };
    selectionModifiers.current = { shift: e.shiftKey, alt: e.altKey };

    if (e.button === 2 || e.button === 1 || (e.button === 0 && isSpacePressed.current)) {
      // Right click, middle click, or Space+left click = Pan
      isPanning.current = true;
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    } else if (e.button === 0) {
      if (isPasting && copiedPattern.current && hoverCell.current) {
        // Paste action
        pushHistory(onDots);
        const target = hoverCell.current;
        const newDots = new Set(onDots);
        copiedPattern.current.dots.forEach(d => {
          const shifted = getShiftedCell(target, copiedPattern.current!.referenceCell, d.dx, d.dy);
          const key = getCellKey(shifted.col, shifted.row);
          if (shifted.col >= 0 && shifted.col < GRID_COLS && shifted.row >= 0 && shifted.row < GRID_ROWS) {
            if (isInvertedPaste) {
              newDots.delete(key);
            } else {
              newDots.add(key);
            }
          }
        });
        setOnDots(newDots);
        setIsPasting(false);
        setIsInvertedPaste(false);
      } else {
        // Left click
        const world = getScreenToWorld(x, y);
        const cell = getWorldToCell(world.x, world.y);
        const key = getCellKey(cell.col, cell.row);
        
        if (selectedDots.size > 0 && selectedDots.has(key) && !e.shiftKey && !e.altKey) {
          // Initialize dragging selection (move selected dots)
          dragInitialDots.current = new Set(onDots);
          isDraggingSelection.current = true;
          hoverCell.current = cell;
          
          const dotsArray = Array.from(selectedDots).map(parseCellKey);
          const patternDots = dotsArray.map(c => ({
            dx: c.col - cell.col,
            dy: c.row - cell.row
          }));
          
          dragPattern.current = { referenceCell: cell, dots: patternDots };
          
          // Remove selected dots from grid temporarily while dragging
          const newDots = new Set(onDots);
          selectedDots.forEach(k => newDots.delete(k));
          setOnDots(newDots);
          
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
        } else {
          // Box Select (normal, Shift-Add, or Alt-Subtract)
          isSelecting.current = true;
          selectionStart.current = { x, y };
          selectionEnd.current = { x, y };
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
        }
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
    } else if (isSelecting.current) {
      selectionEnd.current = { x, y };
      requestAnimationFrame(() => drawRef.current()); // force re-render for selection box
    } else if (isDraggingSelection.current && dragPattern.current) {
      const world = getScreenToWorld(x, y);
      const cell = getWorldToCell(world.x, world.y);
      if (!hoverCell.current || hoverCell.current.col !== cell.col || hoverCell.current.row !== cell.row) {
        hoverCell.current = cell;
        requestAnimationFrame(() => drawRef.current());
      }
    } else {
      // Hovering (for pasting)
      const world = getScreenToWorld(x, y);
      const cell = getWorldToCell(world.x, world.y);
      
      if (!hoverCell.current || hoverCell.current.col !== cell.col || hoverCell.current.row !== cell.row) {
        hoverCell.current = cell;
        if (isPasting) requestAnimationFrame(() => drawRef.current());
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    isPanning.current = false;
    
    if (isDraggingSelection.current && dragPattern.current && hoverCell.current) {
      isDraggingSelection.current = false;
      if (dragInitialDots.current) {
        pushHistory(dragInitialDots.current);
        dragInitialDots.current = null;
      }
      const target = hoverCell.current;
      const newDots = new Set(onDots);
      const newSelected = new Set<string>();
      
      dragPattern.current.dots.forEach(d => {
        const shifted = getShiftedCell(target, dragPattern.current!.referenceCell, d.dx, d.dy);
        const key = getCellKey(shifted.col, shifted.row);
        if (shifted.col >= 0 && shifted.col < GRID_COLS && shifted.row >= 0 && shifted.row < GRID_ROWS) {
          newDots.add(key);
          newSelected.add(key);
        }
      });
      
      setOnDots(newDots);
      setSelectedDots(newSelected);
      dragPattern.current = null;
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      requestAnimationFrame(() => drawRef.current());
      return; // Exit early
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
            
            if (isShift) {
              // Add to selection if ON dot
              if (onDots.has(key)) {
                setSelectedDots(prev => {
                  const next = new Set(prev);
                  next.add(key);
                  return next;
                });
              }
            } else if (isAlt) {
              // Remove from selection
              setSelectedDots(prev => {
                const next = new Set(prev);
                next.delete(key);
                return next;
              });
            } else {
              // Normal single click toggle dot state and clear selection
              pushHistory(onDots);
              const newDots = new Set(onDots);
              if (newDots.has(key)) newDots.delete(key);
              else newDots.add(key);
              setOnDots(newDots);
              setSelectedDots(new Set());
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
          
          const boxSelected = new Set<string>();
          // Only iterate through "ON" dots to see if they are in the box
          onDots.forEach(key => {
            const cell = parseCellKey(key);
            const world = getCellToWorld(cell.col, cell.row);
            if (world.x >= tl.x && world.x <= br.x && world.y >= tl.y && world.y <= br.y) {
              boxSelected.add(key);
            }
          });

          if (isShift) {
            // Additive box selection
            setSelectedDots(prev => {
              const next = new Set(prev);
              boxSelected.forEach(k => next.add(k));
              return next;
            });
          } else if (isAlt) {
            // Subtractive box selection
            setSelectedDots(prev => {
              const next = new Set(prev);
              boxSelected.forEach(k => next.delete(k));
              return next;
            });
          } else {
            // Replace selection
            setSelectedDots(boxSelected);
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
    
    // Limit zoom to prevent floating point issues or losing the grid
    let newScale = transform.scale * delta;
    newScale = Math.max(0.05, Math.min(newScale, 10));

    // Math to keep the mouse point stationary during zoom
    const targetX = (mouseX - transform.x) / transform.scale;
    const targetY = (mouseY - transform.y) / transform.scale;

    setTransform({
      x: mouseX - targetX * newScale,
      y: mouseY - targetY * newScale,
      scale: newScale
    });
  };

  // Keyboard events for Copy/Paste, Undo/Redo & Space pan
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if typing in an input
      if (document.activeElement?.tagName === 'INPUT') return;

      if (e.code === 'Space') {
        isSpacePressed.current = true;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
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
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedDots.size > 0) {
          pushHistory(onDots);
          const newDots = new Set(onDots);
          selectedDots.forEach(key => newDots.delete(key));
          setOnDots(newDots);
          setSelectedDots(new Set());
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT') return;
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
  }, [selectedDots, onDots, isPasting]);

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

    // Calculate visible bounds to cull rendering
    const tl = getScreenToWorld(0, 0);
    const br = getScreenToWorld(width, height);
    
    // Add margin for culling so dots on the edge don't pop in/out abruptly
    const paddingX = Math.max(onDotSize, offDotSize) / transform.scale + SPACING_X;
    const paddingY = Math.max(onDotSize, offDotSize) / transform.scale + SPACING_Y;

    const startRow = Math.max(0, Math.floor((tl.y - paddingY) / SPACING_Y));
    const endRow = Math.min(GRID_ROWS - 1, Math.ceil((br.y + paddingY) / SPACING_Y));
    
    const startCol = Math.max(0, Math.floor((tl.x - paddingX) / SPACING_X));
    const endCol = Math.min(GRID_COLS - 1, Math.ceil((br.x + paddingX) / SPACING_X));

    // 1 & 2. Draw Grid Dots (with non-destructive size-variation Randomizer overlay)
    const threshold = randomPercent / 100;
    const maxShift = Math.max(0, (onDotSize - offDotSize) / 2);

    for (let row = startRow; row <= endRow; row++) {
      const tileR = ((row % TILE_SIZE) + TILE_SIZE) % TILE_SIZE;
      
      for (let col = startCol; col <= endCol; col++) {
        const key = getCellKey(col, row);
        const baseIsOn = onDots.has(key);
        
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
        const isSelected = selectedDots.has(key);

        if (baseIsOn) {
          const renderSize = Math.max(1, onDotSize - sizeShift);
          ctx.fillStyle = isSelected ? '#3b82f6' : '#000000';
          ctx.beginPath();
          ctx.arc(world.x, world.y, renderSize, 0, Math.PI * 2);
          ctx.fill();

          if (isSelected) {
            ctx.strokeStyle = '#3b82f6';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(world.x, world.y, renderSize + 4, 0, Math.PI * 2);
            ctx.stroke();
          }
        } else {
          const renderSize = Math.max(0.5, offDotSize + sizeShift);
          ctx.fillStyle = isSelected ? '#3b82f6' : '#1a1a1a';
          ctx.beginPath();
          ctx.arc(world.x, world.y, renderSize, 0, Math.PI * 2);
          ctx.fill();

          if (isSelected) {
            ctx.strokeStyle = '#3b82f6';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(world.x, world.y, renderSize + 4, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }
    }

    // 3. Draw Pasting or Dragging Ghost
    if ((isPasting && copiedPattern.current) || (isDraggingSelection.current && dragPattern.current)) {
      const activePattern = isPasting ? copiedPattern.current : dragPattern.current;
      if (activePattern && hoverCell.current) {
        ctx.globalAlpha = 0.6;
        ctx.fillStyle = isPasting
          ? (isInvertedPaste ? '#ef4444' : '#10b981') // Red for eraser/invert, green for stamp
          : '#3b82f6'; // Blue for drag
        const target = hoverCell.current;
        activePattern.dots.forEach(d => {
          const shifted = getShiftedCell(target, activePattern.referenceCell, d.dx, d.dy);
          if (shifted.col >= 0 && shifted.col < GRID_COLS && shifted.row >= 0 && shifted.row < GRID_ROWS) {
            const world = getCellToWorld(shifted.col, shifted.row);
            ctx.beginPath();
            ctx.arc(world.x, world.y, onDotSize, 0, Math.PI * 2);
            ctx.fill();

            // Inner circle ring for invert paste eraser mode
            if (isPasting && isInvertedPaste) {
              ctx.strokeStyle = '#ffffff';
              ctx.lineWidth = 1.5;
              ctx.beginPath();
              ctx.arc(world.x, world.y, Math.max(1, onDotSize - 3), 0, Math.PI * 2);
              ctx.stroke();
            }
          }
        });
        ctx.globalAlpha = 1.0;
      }
    }

    ctx.restore();

    // 4. Draw Selection Box (Screen Space)
    if (isSelecting.current && selectionStart.current && selectionEnd.current) {
      const minX = Math.min(selectionStart.current.x, selectionEnd.current.x);
      const minY = Math.min(selectionStart.current.y, selectionEnd.current.y);
      const w = Math.abs(selectionEnd.current.x - selectionStart.current.x);
      const h = Math.abs(selectionEnd.current.y - selectionStart.current.y);
      
      if (selectionModifiers.current.alt) {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.2)'; // Red for subtractive selection
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.8)';
      } else if (selectionModifiers.current.shift) {
        ctx.fillStyle = 'rgba(16, 185, 129, 0.2)'; // Green for additive selection
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.8)';
      } else {
        ctx.fillStyle = 'rgba(59, 130, 246, 0.2)'; // Blue for new selection
        ctx.strokeStyle = 'rgba(59, 130, 246, 0.8)';
      }
      ctx.lineWidth = 1;
      ctx.fillRect(minX, minY, w, h);
      ctx.strokeRect(minX, minY, w, h);
    }
  };
  
  drawRef.current = draw; // Update the ref on every render

  // Re-draw whenever state changes that affects rendering
  useEffect(() => {
    draw();
  }, [transform, onDots, selectedDots, isPasting, isInvertedPaste, onDotSize, offDotSize, randomPercent, randomSeed, blueNoiseTile]);

  // Handle resize
  useEffect(() => {
    const handleResize = () => {
      if (canvasRef.current) {
        canvasRef.current.width = window.innerWidth;
        canvasRef.current.height = window.innerHeight;
        draw();
      }
    };
    
    window.addEventListener('resize', handleResize);
    handleResize(); // Initial setup
    
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return (
    <>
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
