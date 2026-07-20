import { useEffect, useRef, useState } from 'react';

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
  onPatternCopied: (hasPattern: boolean) => void;
  triggerCopy?: number;
  triggerPaste?: number;
  triggerClear?: number;
  triggerExport?: number;
  importData?: string[];
}

export default function CanvasGrid({
  onDotSize,
  offDotSize,
  onPatternCopied,
  triggerCopy,
  triggerPaste,
  triggerClear,
  triggerExport,
  importData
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
  const hoverCell = useRef<GridCell | null>(null);
  
  // Dragging selection state
  const isDraggingSelection = useRef(false);
  const dragPattern = useRef<CopiedPattern | null>(null);
  
  // Ref to always hold the latest draw function to avoid stale closures
  const drawRef = useRef<() => void>(() => {});

  // --- External Triggers (Copy, Paste, Clear, Export, Import) ---
  useEffect(() => {
    if (triggerCopy) handleCopy();
  }, [triggerCopy]);

  useEffect(() => {
    if (triggerPaste && copiedPattern.current) {
      setIsPasting(true);
    }
  }, [triggerPaste]);

  useEffect(() => {
    if (triggerClear) {
      setOnDots(new Set());
      setSelectedDots(new Set());
      setIsPasting(false);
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
    if (importData && importData.length > 0) {
      try {
         const newDots = new Set<string>(importData);
         setOnDots(newDots);
         setSelectedDots(new Set());
      } catch (e) {
        console.error("Invalid import data");
      }
    }
  }, [importData]);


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

    if (e.button === 2 || e.button === 1 || (e.button === 0 && e.shiftKey)) {
      // Right click, middle click, or shift+left click = Pan
      isPanning.current = true;
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    } else if (e.button === 0) {
      if (isPasting && copiedPattern.current && hoverCell.current) {
        // Paste action
        const target = hoverCell.current;
        const newDots = new Set(onDots);
        copiedPattern.current.dots.forEach(d => {
          const shifted = getShiftedCell(target, copiedPattern.current!.referenceCell, d.dx, d.dy);
          const key = getCellKey(shifted.col, shifted.row);
          if (shifted.col >= 0 && shifted.col < GRID_COLS && shifted.row >= 0 && shifted.row < GRID_ROWS) {
            newDots.add(key);
          }
        });
        setOnDots(newDots);
        setIsPasting(false);
      } else {
        // Left click
        const world = getScreenToWorld(x, y);
        const cell = getWorldToCell(world.x, world.y);
        const key = getCellKey(cell.col, cell.row);
        
        if (selectedDots.size > 0 && selectedDots.has(key)) {
          // Initialize dragging selection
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
          // Box Select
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
        
        if (dx < 5 && dy < 5) {
          // Treat as a click toggle if movement was minimal
          const world = getScreenToWorld(selectionEnd.current.x, selectionEnd.current.y);
          const cell = getWorldToCell(world.x, world.y);
          if (cell.col >= 0 && cell.col < GRID_COLS && cell.row >= 0 && cell.row < GRID_ROWS) {
            const key = getCellKey(cell.col, cell.row);
            const newDots = new Set(onDots);
            if (newDots.has(key)) newDots.delete(key);
            else newDots.add(key);
            setOnDots(newDots);
            // Clear selection on single click
            setSelectedDots(new Set());
          }
        } else {
          // Perform box selection
          const minScreenX = Math.min(selectionStart.current.x, selectionEnd.current.x);
          const maxScreenX = Math.max(selectionStart.current.x, selectionEnd.current.x);
          const minScreenY = Math.min(selectionStart.current.y, selectionEnd.current.y);
          const maxScreenY = Math.max(selectionStart.current.y, selectionEnd.current.y);
          
          const tl = getScreenToWorld(minScreenX, minScreenY);
          const br = getScreenToWorld(maxScreenX, maxScreenY);
          
          const newSelected = new Set<string>();
          // Only iterate through "ON" dots to see if they are in the box
          onDots.forEach(key => {
            const cell = parseCellKey(key);
            const world = getCellToWorld(cell.col, cell.row);
            if (world.x >= tl.x && world.x <= br.x && world.y >= tl.y && world.y <= br.y) {
              newSelected.add(key);
            }
          });
          setSelectedDots(newSelected);
        }
      }
      selectionStart.current = null;
      selectionEnd.current = null;
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      
      // If we clicked outside the grid and no state update occurred, force a redraw
      // to clear the selection box. Otherwise, let useEffect handle the redraw.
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

  // Keyboard events for Copy/Paste
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if typing in an input
      if (document.activeElement?.tagName === 'INPUT') return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        handleCopy();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
        if (copiedPattern.current) {
          setIsPasting(true);
        }
      } else if (e.key === 'Escape') {
        setIsPasting(false);
        setSelectedDots(new Set());
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedDots.size > 0) {
          const newDots = new Set(onDots);
          selectedDots.forEach(key => newDots.delete(key));
          setOnDots(newDots);
          setSelectedDots(new Set());
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedDots, onDots]);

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

    // 1. Draw OFF dots (only visible ones)
    ctx.fillStyle = '#1a1a1a'; // Dark, almost black dots
    for (let row = startRow; row <= endRow; row++) {
      for (let col = startCol; col <= endCol; col++) {
        const key = getCellKey(col, row);
        if (!onDots.has(key)) {
          const world = getCellToWorld(col, row);
          ctx.beginPath();
          ctx.arc(world.x, world.y, offDotSize, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // 2. Draw ON dots (all of them that are visible)
    onDots.forEach(key => {
      const cell = parseCellKey(key);
      if (cell.col >= startCol && cell.col <= endCol && cell.row >= startRow && cell.row <= endRow) {
        const world = getCellToWorld(cell.col, cell.row);
        
        ctx.fillStyle = selectedDots.has(key) ? '#3b82f6' : '#000000'; // Blue if selected, else black
        ctx.beginPath();
        ctx.arc(world.x, world.y, onDotSize, 0, Math.PI * 2);
        ctx.fill();

        if (selectedDots.has(key)) {
           // Ring around selected dots
           ctx.strokeStyle = '#3b82f6';
           ctx.lineWidth = 2;
           ctx.beginPath();
           ctx.arc(world.x, world.y, onDotSize + 4, 0, Math.PI * 2);
           ctx.stroke();
        }
      }
    });

    // 3. Draw Pasting or Dragging Ghost
    if ((isPasting && copiedPattern.current) || (isDraggingSelection.current && dragPattern.current)) {
      const activePattern = isPasting ? copiedPattern.current : dragPattern.current;
      if (activePattern && hoverCell.current) {
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = isPasting ? '#10b981' : '#3b82f6'; // Green for paste, blue for drag
        const target = hoverCell.current;
        activePattern.dots.forEach(d => {
          const shifted = getShiftedCell(target, activePattern.referenceCell, d.dx, d.dy);
          if (shifted.col >= 0 && shifted.col < GRID_COLS && shifted.row >= 0 && shifted.row < GRID_ROWS) {
            const world = getCellToWorld(shifted.col, shifted.row);
            ctx.beginPath();
            ctx.arc(world.x, world.y, onDotSize, 0, Math.PI * 2);
            ctx.fill();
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
      
      ctx.fillStyle = 'rgba(59, 130, 246, 0.2)'; // Tailwind blue-500 transparent
      ctx.strokeStyle = 'rgba(59, 130, 246, 0.8)';
      ctx.lineWidth = 1;
      ctx.fillRect(minX, minY, w, h);
      ctx.strokeRect(minX, minY, w, h);
    }
  };
  
  drawRef.current = draw; // Update the ref on every render

  // Re-draw whenever state changes that affects rendering
  useEffect(() => {
    draw();
  }, [transform, onDots, selectedDots, isPasting, onDotSize, offDotSize]);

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
    <canvas
      ref={canvasRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onWheel={handleWheel}
      onContextMenu={(e) => e.preventDefault()}
      className="absolute top-0 left-0 w-full h-full cursor-crosshair touch-none bg-white"
    />
  );
}
