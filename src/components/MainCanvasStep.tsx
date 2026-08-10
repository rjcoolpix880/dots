import React, { useState, useMemo, useEffect } from 'react';
import type { CharacterBlock, EquationBlock, GridCell, MainCanvasState, PlacedEquationInstance } from '../types/cad';
import { flattenEquation, flattenMainCanvas } from '../utils/blockUtils';
import CanvasGrid from '../CanvasGrid';

interface MainCanvasStepProps {
  characters: CharacterBlock[];
  equations: EquationBlock[];
  mainCanvasState: MainCanvasState;
  onUpdateMainCanvas: (newState: MainCanvasState) => void;
  onExportLaserJson: () => void;
  onExportProjectJson: () => void;
  onImportProjectJson: () => void;
  panelWidth: number;
  panelHeight: number;
  unitSpacing?: number;
  onUpdatePanelBounds: (width: number, height: number) => void;
  onUpdateUnitSpacing?: (spacing: number) => void;
}

export const MainCanvasStep: React.FC<MainCanvasStepProps> = ({
  characters,
  equations,
  mainCanvasState,
  onUpdateMainCanvas,
  panelWidth,
  panelHeight,
  unitSpacing = 32,
  onUpdatePanelBounds,
  onUpdateUnitSpacing
}) => {
  // Fast Lookup Maps
  const charactersMap = useMemo(() => {
    const map = new Map<string, CharacterBlock>();
    characters.forEach(c => map.set(c.id, c));
    return map;
  }, [characters]);

  const equationsMap = useMemo(() => {
    const map = new Map<string, EquationBlock>();
    equations.forEach(eq => map.set(eq.id, eq));
    return map;
  }, [equations]);

  // Dot display settings (Diameter in px)
  const [onDotSize, setOnDotSize] = useState(24);
  const [offDotSize, setOffDotSize] = useState(8);
  const [randomPercent, setRandomPercent] = useState(0);
  const [randomSeed, setRandomSeed] = useState(1);


  // Panel boundary settings (passed from props)
  const [showPanelOutline, setShowPanelOutline] = useState(true);
  const [renderBlocksBlack, setRenderBlocksBlack] = useState(false);

  // Active floating equation stamp & block selection
  const [activeStampEquation, setActiveStampEquation] = useState<EquationBlock | null>(null);
  const [selectedBlockIds, setSelectedBlockIds] = useState<Set<string>>(new Set());

  // Collapsible Settings State
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  // Search in Equation Palette
  const [searchEquation, setSearchEquation] = useState('');

  // Placed equation block metadata & resolved dots for CanvasGrid
  const placedBlocks = useMemo(() => {
    return mainCanvasState.equationInstances.map(inst => {
      const eqBlock = equationsMap.get(inst.equationId);
      const dots = eqBlock ? flattenEquation(eqBlock, charactersMap, inst.origin) : new Set<string>();
      return {
        instanceId: inst.instanceId,
        origin: inst.origin,
        dots
      };
    });
  }, [mainCanvasState.equationInstances, equationsMap, charactersMap]);

  // Set of all dots originating from CAD equation blocks (Dark Green)
  const blockDots = useMemo(() => {
    const result = new Set<string>();
    placedBlocks.forEach(b => {
      b.dots.forEach(key => result.add(key));
    });
    return result;
  }, [placedBlocks]);

  // Flattened dots for full panel
  const flattenedDots = useMemo(() => {
    return flattenMainCanvas(mainCanvasState, equationsMap, charactersMap);
  }, [mainCanvasState, equationsMap, charactersMap]);

  // Handle CAD block movement
  const handleBlocksMove = (moves: { instanceId: string; newOrigin: GridCell }[]) => {
    const movesMap = new Map(moves.map(m => [m.instanceId, m.newOrigin]));
    onUpdateMainCanvas({
      ...mainCanvasState,
      equationInstances: mainCanvasState.equationInstances.map(inst => {
        const newOrigin = movesMap.get(inst.instanceId);
        return newOrigin ? { ...inst, origin: newOrigin } : inst;
      })
    });
  };

  // Handle CAD block deletion
  const handleBlocksDelete = (instanceIds: Set<string>) => {
    onUpdateMainCanvas({
      ...mainCanvasState,
      equationInstances: mainCanvasState.equationInstances.filter(inst => !instanceIds.has(inst.instanceId))
    });
    setSelectedBlockIds(prev => {
      const next = new Set(prev);
      instanceIds.forEach(id => next.delete(id));
      return next;
    });
  };

  // Filter out block dots when updating manual dots so block dots remain immutable
  const handleDotsChange = (newAllDots: Set<string>) => {
    const newManual: string[] = [];
    newAllDots.forEach(key => {
      if (!blockDots.has(key)) {
        newManual.push(key);
      }
    });
    onUpdateMainCanvas({
      ...mainCanvasState,
      manualDots: newManual
    });
  };

  // Handle floating stamp placement for equations
  const handleStampEquationAtOrigin = (originCell: GridCell) => {
    if (!activeStampEquation) return;
    const newInstance: PlacedEquationInstance = {
      instanceId: 'eq_inst_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      equationId: activeStampEquation.id,
      origin: originCell
    };

    onUpdateMainCanvas({
      ...mainCanvasState,
      equationInstances: [...mainCanvasState.equationInstances, newInstance]
    });
  };

  const activeStampDots = useMemo(() => {
    if (!activeStampEquation) return null;
    const dotsSet = flattenEquation(activeStampEquation, charactersMap, { col: 100, row: 100 }, { col: 100, row: 100 });
    return {
      dots: Array.from(dotsSet),
      referenceCell: { col: 100, row: 100 }
    };
  }, [activeStampEquation, charactersMap]);

  // Handle Escape key to stop stamping block
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && activeStampEquation) {
        setActiveStampEquation(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeStampEquation]);

  const filteredEquations = useMemo(() => {
    return equations.filter(eq => eq.name.toLowerCase().includes(searchEquation.toLowerCase()));
  }, [equations, searchEquation]);

  return (
    <div className="step-container main-canvas-step">
      {/* Main Workspace: Canvas */}
      <main className="step-workspace">
        <div className="editor-toolbar">
          <div className="toolbar-stats">
            <span>Placed CAD Equation Blocks: <strong style={{ color: '#15803d' }}>{mainCanvasState.equationInstances.length}</strong></span>
            <span>Total Panel Dots: <strong>{flattenedDots.size}</strong></span>
          </div>

          <div className="toolbar-actions">
            {activeStampEquation && (
              <span className="active-stamp-badge">
                📍 Stamping: <strong>{activeStampEquation.name}</strong>
                <button className="cancel-stamp-btn" onClick={() => setActiveStampEquation(null)}>✕ Stop</button>
              </span>
            )}
          </div>
        </div>

        {/* Placed Equation Blocks Tray */}
        {mainCanvasState.equationInstances.length > 0 && (
          <div className="placed-blocks-bar">
            <span className="tray-label">Placed Equation Blocks (Dark Green - Drag to Move, Del to Remove):</span>
            <div className="placed-blocks-list">
              {mainCanvasState.equationInstances.map((inst) => {
                const eqBlock = equationsMap.get(inst.equationId);
                const isSelected = selectedBlockIds.has(inst.instanceId);
                return (
                  <div
                    key={inst.instanceId}
                    className={`placed-block-tag block-green ${isSelected ? 'selected-tag' : ''}`}
                    onClick={(e) => {
                      if (e.shiftKey || e.ctrlKey || e.metaKey) {
                        setSelectedBlockIds(prev => {
                          const next = new Set(prev);
                          if (next.has(inst.instanceId)) next.delete(inst.instanceId);
                          else next.add(inst.instanceId);
                          return next;
                        });
                      } else {
                        setSelectedBlockIds(new Set([inst.instanceId]));
                      }
                    }}
                  >
                    <span>{eqBlock ? eqBlock.name : 'Unknown Equation'} @ ({inst.origin.col},{inst.origin.row})</span>
                    <button className="remove-tag-btn" onClick={(e) => {
                      e.stopPropagation();
                      handleBlocksDelete(new Set([inst.instanceId]));
                    }}>✕</button>
                  </div>
                );
              })}
            </div>
            <button className="btn outline-xs danger" onClick={() => onUpdateMainCanvas({ ...mainCanvasState, equationInstances: [] })}>
              Clear Panel
            </button>
          </div>
        )}

        <div className="canvas-wrapper">
          <CanvasGrid
            onDotSize={onDotSize}
            offDotSize={offDotSize}
            randomPercent={randomPercent}
            randomSeed={randomSeed}
            unitSpacing={unitSpacing}
            panelBounds={{ width: panelWidth, height: panelHeight, visible: showPanelOutline }}
            stampBlockPattern={activeStampDots}
            onStampPlace={handleStampEquationAtOrigin}
            onCancelStamp={() => setActiveStampEquation(null)}
            blockDots={blockDots}
            placedBlocks={placedBlocks}
            selectedBlockIds={selectedBlockIds}
            onSelectBlocks={setSelectedBlockIds}
            onBlocksMove={handleBlocksMove}
            onBlocksDelete={handleBlocksDelete}
            renderBlocksBlack={renderBlocksBlack}
            onDotsChange={handleDotsChange}
            onPatternCopied={() => {}}
            importPayload={{ dots: Array.from(flattenedDots) }}
          />
        </div>
      </main>

      {/* Right Sidebar: Panel Settings & Equation Stamp Palette */}
      <aside className="step-palette">
        {/* Collapsible Panel Settings Section */}
        <div className="palette-header collapsible-header" onClick={() => setIsSettingsOpen(!isSettingsOpen)}>
          <h3 className="collapsible-title">
            ⚙️ Panel Settings & Options
            <span className="collapse-icon">{isSettingsOpen ? '▲' : '▼'}</span>
          </h3>
        </div>

        {isSettingsOpen && (
          <div className="collapsible-content">
            <div className="setting-group panel-size-box">
              <label>📐 Panel Physical Dimensions (Uniform Units e.g. Inches):</label>
              <div className="input-row">
                <div className="field-half">
                  <span>Width:</span>
                  <input
                    type="number"
                    min="10"
                    max="500"
                    value={panelWidth}
                    onChange={e => onUpdatePanelBounds(Math.max(1, Number(e.target.value)), panelHeight)}
                    className="number-input"
                  />
                  <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>
                    {panelWidth} grid cols
                  </div>
                </div>
                <div className="field-half">
                  <span>Height:</span>
                  <input
                    type="number"
                    min="10"
                    max="500"
                    value={panelHeight}
                    onChange={e => onUpdatePanelBounds(panelWidth, Math.max(1, Number(e.target.value)))}
                    className="number-input"
                  />
                  <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>
                    {Math.round(panelHeight / (Math.sqrt(3) / 2))} hex rows
                  </div>
                </div>
              </div>

              <div className="setting-group" style={{ marginTop: '12px', marginBottom: '0' }}>
                <label style={{ fontSize: '11px', fontWeight: 600, display: 'block', marginBottom: '4px' }}>
                  📏 Global Unit Spacing (Dot Pitch): {unitSpacing}px
                </label>
                <input
                  type="number"
                  min="5"
                  max="100"
                  value={unitSpacing}
                  onChange={e => onUpdateUnitSpacing && onUpdateUnitSpacing(Math.max(1, Number(e.target.value)))}
                  className="number-input"
                  style={{ width: '100%' }}
                />
              </div>

              <div style={{ fontSize: '11px', color: '#0369a1', background: '#f0f9ff', border: '1px solid #bae6fd', padding: '6px 8px', borderRadius: '6px', marginTop: '8px', lineHeight: '1.4' }}>
                💡 <strong>Height Auto-Compensation:</strong> Height of {panelHeight} units automatically generates {Math.round(panelHeight / (Math.sqrt(3) / 2))} hex rows so dots cover the full physical height in 60° triangular spacing ($Y = \sin(60^\circ) \times X$).
              </div>


              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={showPanelOutline}
                  onChange={e => setShowPanelOutline(e.target.checked)}
                />
                Show Panel Light Grey Outline
              </label>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={renderBlocksBlack}
                  onChange={e => setRenderBlocksBlack(e.target.checked)}
                />
                Render Placed Blocks as Black Dots (Preview Graphic)
              </label>
            </div>

            <div className="setting-group">
              <label>ON Dot Diameter: {onDotSize}px</label>
              <input type="range" min="8" max="60" value={onDotSize} onChange={e => setOnDotSize(Number(e.target.value))} />
            </div>

            <div className="setting-group">
              <label>OFF Dot Diameter: {offDotSize}px</label>
              <input type="range" min="2" max="20" step="1" value={offDotSize} onChange={e => setOffDotSize(Number(e.target.value))} />
            </div>


            <div className="setting-group">
              <label>Blue Noise Randomizer: {randomPercent}%</label>
              <input type="range" min="0" max="100" value={randomPercent} onChange={e => setRandomPercent(Number(e.target.value))} />
            </div>

            <div className="setting-group">
              <label>Random Seed: {randomSeed}</label>
              <input type="range" min="1" max="1000" value={randomSeed} onChange={e => setRandomSeed(Number(e.target.value))} />
            </div>
            <hr />
          </div>
        )}

        {/* Equation Stamp Palette Section */}
        <div className="palette-header">
          <h3>Equation Stamp Palette</h3>
          <p className="palette-help">Click an equation block to activate floating grid stamp</p>
        </div>

        <div className="sidebar-search">
          <input
            type="text"
            placeholder="Search equations..."
            value={searchEquation}
            onChange={e => setSearchEquation(e.target.value)}
            className="search-input"
          />
        </div>

        <div className="palette-grid">
          {filteredEquations.map(eq => {
            const isActive = activeStampEquation?.id === eq.id;
            return (
              <div
                key={eq.id}
                className={`palette-card equation-palette-card ${isActive ? 'active-stamp' : ''}`}
                onClick={() => {
                  if (isActive) setActiveStampEquation(null);
                  else setActiveStampEquation(eq);
                }}
              >
                <div className="card-title-row">
                  <span className="card-name">{eq.name}</span>
                  <span className="category-badge">{eq.category}</span>
                </div>
                <span className="card-meta">
                  {eq.characterInstances.length} blocks • {eq.manualDots.length} manual dots
                </span>
                <button className={`btn stamp-btn ${isActive ? 'primary' : ''}`}>
                  {isActive ? 'Active Stamp' : '+ Select Stamp'}
                </button>
              </div>
            );
          })}
          {filteredEquations.length === 0 && (
            <div className="empty-state">No equations created yet. Create one in Step 2.</div>
          )}
        </div>
      </aside>
    </div>
  );
};
