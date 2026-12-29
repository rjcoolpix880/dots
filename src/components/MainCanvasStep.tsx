import React, { useState, useMemo, useEffect } from 'react';
import type { CharacterBlock, EquationBlock, GridCell, MainCanvasState, PlacedEquationInstance } from '../types/cad';
import { flattenEquation, flattenMainCanvas } from '../utils/blockUtils';
import { computeBorderZone, equationTooLargeForPanel, getMainPanelCellBounds, packEquations } from '../utils/equationPacking';
import type { EquationPackingSettings } from '../utils/equationPacking';
import { useViewState } from '../utils/viewState';
import CanvasGrid from '../CanvasGrid';

interface MainCanvasStepProps {
  characters: CharacterBlock[];
  equations: EquationBlock[];
  mainCanvasState: MainCanvasState;
  onUpdateMainCanvas: (newState: MainCanvasState) => void;
  panelWidth: number;
  panelHeight: number;
  unitSpacing?: number;
  onUpdatePanelBounds: (width: number, height: number) => void;
  onUpdateUnitSpacing?: (spacing: number) => void;
  equationPacking: EquationPackingSettings;
  onUpdateEquationPacking: (settings: EquationPackingSettings) => void;
}

// --- Step 4 (Space Packing) styled sidebar helpers ---
const hrStyle: React.CSSProperties = { border: 0, borderTop: '1px solid #cbd5e1', margin: '20px 0', width: '100%' };

const SectionHeader: React.FC<{ title: string; description: string }> = ({ title, description }) => (
  <div style={{ marginBottom: '20px' }}>
    <h2 style={{ fontSize: '18px', fontWeight: 700, margin: '0 0 4px 0' }}>{title}</h2>
    <p style={{ fontSize: '11px', color: '#64748b', margin: 0 }}>{description}</p>
  </div>
);

const SliderSetting: React.FC<{
  label: string;
  min: number;
  max: number;
  value: number;
  disabled?: boolean;
  hint?: string;
  onChange: (value: number) => void;
}> = ({ label, min, max, value, disabled, hint, onChange }) => (
  <div className="setting-group" style={{ marginBottom: '16px', opacity: disabled ? 0.5 : 1 }}>
    <label style={{ fontSize: '11px', fontWeight: 600, display: 'block', marginBottom: '4px', color: '#334155' }}>{label}</label>
    <input
      type="range"
      min={min}
      max={max}
      value={value}
      disabled={disabled}
      onChange={e => onChange(Number(e.target.value))}
      style={{ width: '100%' }}
    />
    {hint && <div style={{ fontSize: '10px', color: '#64748b', marginTop: '2px' }}>{hint}</div>}
  </div>
);

export const MainCanvasStep: React.FC<MainCanvasStepProps> = ({
  characters,
  equations,
  mainCanvasState,
  onUpdateMainCanvas,
  panelWidth,
  panelHeight,
  unitSpacing = 32,
  onUpdatePanelBounds,
  onUpdateUnitSpacing,
  equationPacking,
  onUpdateEquationPacking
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
  const [onDotSize, setOnDotSize] = useViewState('main.onDotSize');
  const [offDotSize, setOffDotSize] = useViewState('main.offDotSize');
  const [randomPercent, setRandomPercent] = useViewState('main.randomPercent');
  const [randomSeed, setRandomSeed] = useViewState('main.randomSeed');


  // Panel boundary settings (passed from props)
  const [showPanelOutline, setShowPanelOutline] = useViewState('main.showPanelOutline');
  // Visual debug toggles
  const [showBorderZones, setShowBorderZones] = useViewState('main.showBorderZones');
  const [colorByEquation, setColorByEquation] = useViewState('main.colorByEquation');

  // Active floating equation stamp & block selection
  const [activeStampEquation, setActiveStampEquation] = useState<EquationBlock | null>(null);
  const [selectedBlockIds, setSelectedBlockIds] = useState<Set<string>>(new Set());

  // Collapsible Settings State
  const [isSettingsOpen, setIsSettingsOpen] = useViewState('main.settingsOpen');

  // Search in Equation Palette
  const [searchEquation, setSearchEquation] = useViewState('main.search');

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

  // ---- Equation usage counts (manual + packed) ----
  const usageCounts = useMemo(() => {
    const counts = new Map<string, { total: number; packed: number }>();
    mainCanvasState.equationInstances.forEach(inst => {
      const c = counts.get(inst.equationId) ?? { total: 0, packed: 0 };
      c.total++;
      if (inst.packed) c.packed++;
      counts.set(inst.equationId, c);
    });
    return counts;
  }, [mainCanvasState.equationInstances]);

  // ---- Equation Packing ----
  const panelCells = useMemo(() => getMainPanelCellBounds(panelWidth, panelHeight), [panelWidth, panelHeight]);

  const selectedPackIds = useMemo(() => {
    return new Set(equationPacking.selectedEquationIds ?? equations.map(e => e.id));
  }, [equationPacking.selectedEquationIds, equations]);

  const updatePacking = (patch: Partial<EquationPackingSettings>) => {
    onUpdateEquationPacking({ ...equationPacking, ...patch });
  };

  const togglePackEquation = (id: string) => {
    const next = new Set(selectedPackIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    updatePacking({ selectedEquationIds: equations.filter(e => next.has(e.id)).map(e => e.id) });
  };

  const tooLargeIds = useMemo(() => {
    const margin = equationPacking.forceInside ? equationPacking.edgeMargin : 0;
    const set = new Set<string>();
    equations.forEach(eq => {
      if (equationTooLargeForPanel(eq, charactersMap, panelCells, margin)) set.add(eq.id);
    });
    return set;
  }, [equations, charactersMap, panelCells, equationPacking.edgeMargin, equationPacking.forceInside]);

  const [packStatus, setPackStatus] = useState<string | null>(null);
  const packedCount = useMemo(
    () => mainCanvasState.equationInstances.filter(i => i.packed).length,
    [mainCanvasState.equationInstances]
  );

  const handleRunEquationPacking = () => {
    const keptInstances = mainCanvasState.equationInstances.filter(i => !i.packed);
    const baseState: MainCanvasState = { ...mainCanvasState, equationInstances: keptInstances };
    const obstacleDots = flattenMainCanvas(baseState, equationsMap, charactersMap);
    const toPack = equations.filter(e => selectedPackIds.has(e.id));
    if (toPack.length === 0) {
      setPackStatus('Select at least one equation to pack.');
      return;
    }
    const t0 = performance.now();
    const existingInstances = keptInstances.flatMap(inst => {
      const eq = equationsMap.get(inst.equationId);
      return eq ? [{ equationId: inst.equationId, dots: flattenEquation(eq, charactersMap, inst.origin) }] : [];
    });
    const result = packEquations({ equations: toPack, charactersMap, obstacleDots, existingInstances, panel: panelCells, settings: equationPacking });
    const ms = Math.round(performance.now() - t0);
    const stamp = Date.now();
    const newInstances: PlacedEquationInstance[] = result.placements.map((p, i) => ({
      instanceId: `eq_pack_${stamp}_${i}`,
      equationId: p.equationId,
      origin: p.origin,
      packed: true
    }));
    onUpdateMainCanvas({ ...baseState, equationInstances: [...keptInstances, ...newInstances] });
    setSelectedBlockIds(new Set());
    const missed = result.unplacedIds.length;
    setPackStatus(
      `Packed ${newInstances.length} equation${newInstances.length === 1 ? '' : 's'} in ${ms} ms` +
      (missed > 0 ? ` • ${missed} selected did not fit` : '')
    );
  };

  const handleClearPackedEquations = () => {
    onUpdateMainCanvas({
      ...mainCanvasState,
      equationInstances: mainCanvasState.equationInstances.filter(i => !i.packed)
    });
    setSelectedBlockIds(new Set());
    setPackStatus(null);
  };

  // Stable, distinct color per equation (by its order in the equation library)
  const equationColors = useMemo(() => {
    const map = new Map<string, string>();
    equations.forEach((eq, i) => {
      const hue = Math.round((i * 137.508) % 360);
      const light = i % 2 === 0 ? 42 : 55;
      map.set(eq.id, `hsl(${hue}, 78%, ${light}%)`);
    });
    return map;
  }, [equations]);

  const equationDotColors = useMemo(() => {
    const map = new Map<string, string>();
    if (!colorByEquation) return map;
    mainCanvasState.equationInstances.forEach((inst, i) => {
      const color = equationColors.get(inst.equationId);
      if (!color) return;
      placedBlocks[i]?.dots.forEach(k => map.set(k, color));
    });
    return map;
  }, [colorByEquation, mainCanvasState.equationInstances, placedBlocks, equationColors]);

  const borderZoneDots = useMemo(() => {
    if (!showBorderZones) return new Set<string>();
    return computeBorderZone(flattenedDots, equationPacking.borderDots);
  }, [showBorderZones, flattenedDots, equationPacking.borderDots]);

  return (
    <div className="step-container main-canvas-step">
      {/* Left Sidebar: Equation Stamp Library (same layout as Step 2) */}
      <aside className="step-sidebar">
        <div className="sidebar-header">
          <h3>Equation Stamps</h3>
        </div>
        <p className="palette-help" style={{ marginTop: '-6px' }}>
          Click an equation to activate the floating grid stamp. The number is how many times it's placed on the panel.
        </p>

        <div className="sidebar-search">
          <input
            type="text"
            placeholder="Search equations..."
            value={searchEquation}
            onChange={e => setSearchEquation(e.target.value)}
            className="search-input"
          />
        </div>

        <div className="library-grid">
          {filteredEquations.map(eq => {
            const isActive = activeStampEquation?.id === eq.id;
            const usage = usageCounts.get(eq.id);
            const count = usage?.total ?? 0;
            return (
              <div
                key={eq.id}
                className={`library-card ${isActive ? 'selected' : ''}`}
                onClick={() => {
                  if (isActive) setActiveStampEquation(null);
                  else setActiveStampEquation(eq);
                }}
                title={eq.name}
              >
                <div className="card-info">
                  <div className="card-title-row">
                    {colorByEquation && (
                      <span className="eq-color-swatch" style={{ background: equationColors.get(eq.id) }} />
                    )}
                    <span className="card-name">{eq.name}</span>
                    <span className="category-badge">{eq.category}</span>
                  </div>
                  <span className="card-meta">
                    {eq.characterInstances.length} blocks • {eq.manualDots.length} manual dots
                  </span>
                </div>
                <span
                  className={`usage-count ${count > 0 ? 'used' : ''}`}
                  title={count === 0 ? 'Not placed on panel' : `Placed ${count}× (${usage?.packed ?? 0} by packing)`}
                >
                  {count}
                </span>
              </div>
            );
          })}
          {filteredEquations.length === 0 && (
            <div className="empty-state">No equations created yet. Create one in Step 2.</div>
          )}
        </div>
      </aside>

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

        <div className="canvas-wrapper">
          <CanvasGrid
            cameraKey="main"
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
            renderBlocksBlack
            disableManualDots
            dotColorOverrides={colorByEquation ? equationDotColors : undefined}
            highlightDots={showBorderZones ? borderZoneDots : undefined}
            onDotsChange={handleDotsChange}
            onPatternCopied={() => {}}
            importPayload={{ dots: Array.from(flattenedDots) }}
          />
        </div>
      </main>

      {/* Right Sidebar: Panel Settings & Equation Stamp Palette */}
      <aside className="step-palette" style={{ width: '300px', gap: 0, borderLeft: '1px solid #cbd5e1', padding: '20px', background: '#f8fafc' }}>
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

        {/* Equation Packing Section (styled to match Step 4 Space Packing) */}
        <hr style={hrStyle} />
        <SectionHeader title="Equation Packing" description="Fill open panel space with the selected equations, keeping a dot border between them." />

        <SliderSetting
          label={`Border Between Equations: ${equationPacking.borderDots} dot${equationPacking.borderDots === 1 ? '' : 's'}`}
          min={0} max={10} value={equationPacking.borderDots}
          onChange={v => updatePacking({ borderDots: v })}
        />

        <SliderSetting
          label={`Same-Equation Spacing: ${equationPacking.sameEquationSpacing ?? 0 ? `${equationPacking.sameEquationSpacing} dots` : 'off'}`}
          min={0} max={20} value={equationPacking.sameEquationSpacing ?? 0}
          hint="Minimum gap between copies of the same equation."
          onChange={v => updatePacking({ sameEquationSpacing: v })}
        />

        <SliderSetting
          label={`Max Times Each Equation Is Used: ${equationPacking.maxUsesPerEquation === 0 ? 'no limit' : equationPacking.maxUsesPerEquation}`}
          min={0} max={20} value={Math.min(20, equationPacking.maxUsesPerEquation)}
          onChange={v => updatePacking({ maxUsesPerEquation: v })}
        />

        <div className="setting-group" style={{ marginBottom: '16px' }}>
          <label className="ios-switch-container">
            <span style={{ fontSize: '12px' }}>Keep equations fully inside panel</span>
            <span className="ios-switch">
              <input
                type="checkbox"
                checked={equationPacking.forceInside}
                onChange={e => updatePacking({ forceInside: e.target.checked })}
              />
              <span className="ios-switch-slider"></span>
            </span>
          </label>
          {!equationPacking.forceInside && (
            <div style={{ fontSize: '10px', color: '#64748b', fontStyle: 'italic', marginTop: '6px' }}>
              * Fills fully-inside spots first, then lets equations hang off the edges (at least half their dots inside).
            </div>
          )}
        </div>

        <SliderSetting
          label={`Edge Margin: ${equationPacking.edgeMargin} dot${equationPacking.edgeMargin === 1 ? '' : 's'}`}
          min={0} max={10} value={Math.min(10, equationPacking.edgeMargin)}
          disabled={!equationPacking.forceInside}
          onChange={v => updatePacking({ edgeMargin: v })}
        />

        <SliderSetting
          label={`Equation Packing Seed: ${equationPacking.seed}`}
          min={1} max={1000} value={equationPacking.seed}
          onChange={v => updatePacking({ seed: v })}
        />

        <div className="setting-group" style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '12px' }}>
          <button
            className="btn primary"
            style={{ width: '100%', justifyContent: 'center', background: '#3b82f6' }}
            onClick={handleRunEquationPacking}
          >
            {packedCount > 0 ? 'Repack Equations' : 'Run Equation Packing'}
          </button>
          <button
            className="btn outline"
            style={{ width: '100%', justifyContent: 'center', background: 'transparent', border: '1px solid #cbd5e1', color: '#dc2626' }}
            disabled={packedCount === 0}
            onClick={handleClearPackedEquations}
          >
            Clear Packed Equations
          </button>
        </div>
        {(packStatus || packedCount > 0) && (
          <div className="pack-status" style={{ marginBottom: '4px' }}>{packStatus ?? `${packedCount} packed equations on panel`}</div>
        )}

        <hr style={hrStyle} />

        {/* Visual Debug */}
        <SectionHeader title="Visual Debug" description="Preview the packing border and see how often each equation repeats." />

        <div className="setting-group" style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '16px' }}>
          <label className="ios-switch-container">
            <span style={{ fontSize: '12px' }}>Show border zones</span>
            <span className="ios-switch">
              <input type="checkbox" checked={showBorderZones} onChange={e => setShowBorderZones(e.target.checked)} />
              <span className="ios-switch-slider"></span>
            </span>
          </label>
          <label className="ios-switch-container">
            <span style={{ fontSize: '12px' }}>Color each equation</span>
            <span className="ios-switch">
              <input type="checkbox" checked={colorByEquation} onChange={e => setColorByEquation(e.target.checked)} />
              <span className="ios-switch-slider"></span>
            </span>
          </label>
        </div>

        {showBorderZones && (
          <div style={{ background: '#f1f5f9', borderRadius: '8px', padding: '12px', marginBottom: '16px', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{ width: '12px', height: '12px', borderRadius: '50%', background: '#d1d5db', flexShrink: 0 }}></div>
            <span>Buffer Boundary ({equationPacking.borderDots}-dot border, no placement)</span>
          </div>
        )}

        <hr style={hrStyle} />

        {/* Equation selection */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
          <label style={{ fontSize: '12px', fontWeight: 600, color: '#334155' }}>
            Pack Equation Set ({selectedPackIds.size}/{equations.length}):
          </label>
          <span style={{ display: 'flex', gap: '4px' }}>
            <button className="pill-btn" onClick={() => updatePacking({ selectedEquationIds: equations.map(e => e.id) })}>All</button>
            <button className="pill-btn" onClick={() => updatePacking({ selectedEquationIds: [] })}>None</button>
          </span>
        </div>

        <div className="pack-select-list">
          {equations.map(eq => (
            <label key={eq.id} className="pack-select-item" title={eq.name}>
              <input
                type="checkbox"
                checked={selectedPackIds.has(eq.id)}
                onChange={() => togglePackEquation(eq.id)}
              />
              {colorByEquation && <span className="eq-color-swatch" style={{ background: equationColors.get(eq.id), marginTop: '2px' }} />}
              <span className="pack-select-name">{eq.name}</span>
              <span className={`usage-count small ${(usageCounts.get(eq.id)?.total ?? 0) > 0 ? 'used' : ''}`}>{usageCounts.get(eq.id)?.total ?? 0}</span>
              {tooLargeIds.has(eq.id) && <span className="too-large-badge" title="Too large to fit inside the panel">too big</span>}
            </label>
          ))}
        </div>
      </aside>
    </div>
  );
};
