import React, { useState, useMemo, useEffect } from 'react';
import type { CharacterBlock, EquationBlock, GridCell, PlacedCharacterInstance } from '../types/cad';
import { flattenCharacter, flattenEquation } from '../utils/blockUtils';
import { MiniCharacterPreview } from './MiniCharacterPreview';
import { useUnsavedEdit, useViewState } from '../utils/viewState';
import CanvasGrid from '../CanvasGrid';

interface EquationStepProps {
  characters: CharacterBlock[];
  equations: EquationBlock[];
  onSaveEquation: (equation: EquationBlock) => void;
  onDeleteEquation: (equationId: string) => void;
  onDuplicateEquation: (equation: EquationBlock) => void;
}

export const EquationStep: React.FC<EquationStepProps> = ({
  characters,
  equations,
  onSaveEquation,
  onDeleteEquation,
  onDuplicateEquation
}) => {
  // Fast Lookup Map for characters
  const charactersMap = useMemo(() => {
    const map = new Map<string, CharacterBlock>();
    characters.forEach(c => map.set(c.id, c));
    return map;
  }, [characters]);

  // Currently editing equation
  const [selectedId, setSelectedId] = useViewState('equations.selectedId');
  const [editingEquation, setEditingEquation] = useState<EquationBlock>(() => {
    return equations.length > 0 ? equations.find(eq => eq.id === selectedId) ?? equations[0] : {
      id: 'eq_' + Date.now(),
      name: 'New Equation',
      category: 'physics',
      characterInstances: [],
      manualDots: [],
      width: 40,
      height: 20
    };
  });

  const [eqName, setEqName] = useState(editingEquation.name);
  const [eqCategory, setEqCategory] = useState(editingEquation.category);
  const [characterInstances, setCharacterInstances] = useState<PlacedCharacterInstance[]>(editingEquation.characterInstances);
  const [manualDots, setManualDots] = useState<Set<string>>(new Set(editingEquation.manualDots));

  // Active floating character stamp
  const [activeStampChar, setActiveStampChar] = useState<CharacterBlock | null>(null);
  const [selectedBlockIds, setSelectedBlockIds] = useState<Set<string>>(new Set());

  // Search & Filter
  const [searchEquationQuery, setSearchEquationQuery] = useViewState('equations.search');
  const [searchCharQuery, setSearchCharQuery] = useViewState('equations.charSearch');
  const [selectedCharCategory, setSelectedCharCategory] = useViewState('equations.charCategory');
  const [selectedCharSize, setSelectedCharSize] = useViewState('equations.charSize');

  const isDirty = useMemo(() => {
    const savedDots = editingEquation.manualDots || [];
    return eqName !== editingEquation.name
      || eqCategory !== editingEquation.category
      || JSON.stringify(characterInstances) !== JSON.stringify(editingEquation.characterInstances || [])
      || manualDots.size !== new Set(savedDots).size
      || savedDots.some(k => !manualDots.has(k));
  }, [editingEquation, eqName, eqCategory, characterInstances, manualDots]);
  useUnsavedEdit('equation', eqName, isDirty);

  const handleSelectEquation = (eq: EquationBlock) => {
    setEditingEquation(eq);
    setSelectedId(eq.id);
    setEqName(eq.name);
    setEqCategory(eq.category);
    setCharacterInstances(eq.characterInstances || []);
    setManualDots(new Set(eq.manualDots || []));
    setActiveStampChar(null);
    setSelectedBlockIds(new Set());
  };

  const handleCreateNewEquation = () => {
    const newEq: EquationBlock = {
      id: 'eq_' + Date.now(),
      name: 'New Equation',
      category: 'custom',
      characterInstances: [],
      manualDots: [],
      width: 40,
      height: 20
    };
    handleSelectEquation(newEq);
  };

  const handleSaveEquation = () => {
    const updatedEq: EquationBlock = {
      ...editingEquation,
      name: eqName || 'Unnamed Equation',
      category: eqCategory,
      characterInstances,
      manualDots: Array.from(manualDots),
      width: 50,
      height: 25
    };

    onSaveEquation(updatedEq);
    setEditingEquation(updatedEq);
    alert(`Equation "${updatedEq.name}" saved!`);
  };

  // Placed character block metadata & resolved dots for CanvasGrid
  const placedBlocks = useMemo(() => {
    return characterInstances.map(inst => {
      const charBlock = charactersMap.get(inst.characterId);
      const dots = charBlock ? flattenCharacter(charBlock, inst.origin) : new Set<string>();
      return {
        instanceId: inst.instanceId,
        origin: inst.origin,
        dots
      };
    });
  }, [characterInstances, charactersMap]);

  // Set of all dots originating from CAD character blocks (Dark Green)
  const blockDots = useMemo(() => {
    const result = new Set<string>();
    placedBlocks.forEach(b => {
      b.dots.forEach(key => result.add(key));
    });
    return result;
  }, [placedBlocks]);

  // Flattened dots (block dots + manual dots)
  const flattenedDots = useMemo(() => {
    const tempEq: EquationBlock = {
      ...editingEquation,
      characterInstances,
      manualDots: Array.from(manualDots)
    };
    return flattenEquation(tempEq, charactersMap);
  }, [editingEquation, characterInstances, manualDots, charactersMap]);

  // Handle CAD block movement
  const handleBlocksMove = (moves: { instanceId: string; newOrigin: GridCell }[]) => {
    const movesMap = new Map(moves.map(m => [m.instanceId, m.newOrigin]));
    setCharacterInstances(prev => prev.map(inst => {
      const newOrigin = movesMap.get(inst.instanceId);
      return newOrigin ? { ...inst, origin: newOrigin } : inst;
    }));
  };

  // Handle CAD block deletion
  const handleBlocksDelete = (instanceIds: Set<string>) => {
    setCharacterInstances(prev => prev.filter(inst => !instanceIds.has(inst.instanceId)));
    setSelectedBlockIds(prev => {
      const next = new Set(prev);
      instanceIds.forEach(id => next.delete(id));
      return next;
    });
  };

  // Filter out block dots when updating manual dots so block dots remain immutable
  const handleDotsChange = (newAllDots: Set<string>) => {
    const newManual = new Set<string>();
    newAllDots.forEach(key => {
      if (!blockDots.has(key)) {
        newManual.add(key);
      }
    });
    setManualDots(newManual);
  };

  // Handle stamping a floating character instance
  const handleStampAtOrigin = (originCell: GridCell) => {
    if (!activeStampChar) return;
    const newInstance: PlacedCharacterInstance = {
      instanceId: 'inst_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      characterId: activeStampChar.id,
      origin: originCell
    };
    setCharacterInstances(prev => [...prev, newInstance]);
  };

  // Handle Escape key to stop stamping character block
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && activeStampChar) {
        setActiveStampChar(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeStampChar]);

  const filteredEquations = useMemo(() => {
    return equations.filter(eq => eq.name.toLowerCase().includes(searchEquationQuery.toLowerCase()));
  }, [equations, searchEquationQuery]);

  const filteredCharacters = useMemo(() => {
    return characters.filter(c => {
      const matchSearch = c.name.toLowerCase().includes(searchCharQuery.toLowerCase());
      const matchCat = selectedCharCategory === 'all' || c.category === selectedCharCategory;
      const matchSize = selectedCharSize === 'all' || c.size === selectedCharSize;
      return matchSearch && matchCat && matchSize;
    });
  }, [characters, searchCharQuery, selectedCharCategory, selectedCharSize]);

  return (
    <div className="step-container equation-step">
      {/* Left Sidebar: Equations Library */}
      <aside className="step-sidebar">
        <div className="sidebar-header">
          <h3>Equations Library</h3>
          <button className="btn primary-sm" onClick={handleCreateNewEquation}>
            + New Equation
          </button>
        </div>

        <div className="sidebar-search">
          <input
            type="text"
            placeholder="Search equations..."
            value={searchEquationQuery}
            onChange={e => setSearchEquationQuery(e.target.value)}
            className="search-input"
          />
        </div>

        <div className="library-grid">
          {filteredEquations.map(eq => {
            const isSelected = eq.id === editingEquation.id;
            return (
              <div
                key={eq.id}
                className={`library-card ${isSelected ? 'selected' : ''}`}
                onClick={() => handleSelectEquation(eq)}
              >
                <div className="card-info">
                  <div className="card-title-row">
                    <span className="card-name">{eq.name}</span>
                    <span className="category-badge">{eq.category}</span>
                  </div>
                  <span className="card-meta">
                    {eq.characterInstances.length} blocks • {eq.manualDots.length} manual dots
                  </span>
                </div>
                <div className="card-actions" onClick={e => e.stopPropagation()}>
                  <button className="icon-btn" title="Duplicate" onClick={() => onDuplicateEquation(eq)}>
                    📋
                  </button>
                  <button className="icon-btn danger" title="Delete" onClick={() => {
                    if (confirm(`Delete equation "${eq.name}"?`)) onDeleteEquation(eq.id);
                  }}>
                    🗑
                  </button>
                </div>
              </div>
            );
          })}
          {filteredEquations.length === 0 && (
            <div className="empty-state">No equations yet. Click "+ New Equation".</div>
          )}
        </div>
      </aside>

      {/* Main Workspace: Equation Builder Canvas */}
      <main className="step-workspace">
        <div className="editor-toolbar">
          <div className="toolbar-field">
            <label>Equation Name:</label>
            <input
              type="text"
              value={eqName}
              onChange={e => setEqName(e.target.value)}
              className="text-input"
            />
          </div>

          <div className="toolbar-field">
            <label>Category:</label>
            <input
              type="text"
              value={eqCategory}
              onChange={e => setEqCategory(e.target.value)}
              className="text-input"
              placeholder="e.g. physics, math"
            />
          </div>

          <div className="toolbar-stats">
            <span>Grid: <strong>200×200</strong></span>
            <span>CAD Blocks: <strong style={{ color: '#15803d' }}>{characterInstances.length}</strong></span>
            <span>Manual Dots: <strong>{manualDots.size}</strong></span>
          </div>

          <div className="toolbar-actions">
            {activeStampChar && (
              <span className="active-stamp-badge">
                📍 Stamping: <strong>{activeStampChar.name}</strong>
                <button className="cancel-stamp-btn" onClick={() => setActiveStampChar(null)}>✕ Stop</button>
              </span>
            )}
            <button className="btn primary" onClick={handleSaveEquation}>
              💾 Save Equation
            </button>
          </div>
        </div>

        {/* Placed Character Blocks Tray */}
        {characterInstances.length > 0 && (
          <div className="placed-blocks-bar">
            <span className="tray-label">Placed CAD Blocks (Dark Green - Drag to Move, Del to Remove):</span>
            <div className="placed-blocks-list">
              {characterInstances.map((inst) => {
                const charBlock = charactersMap.get(inst.characterId);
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
                    <span>{charBlock ? charBlock.name : 'Unknown'} @ ({inst.origin.col},{inst.origin.row})</span>
                    <button className="remove-tag-btn" onClick={(e) => {
                      e.stopPropagation();
                      handleBlocksDelete(new Set([inst.instanceId]));
                    }}>✕</button>
                  </div>
                );
              })}
            </div>
            <button className="btn outline-xs danger" onClick={() => setCharacterInstances([])}>Clear All Blocks</button>
          </div>
        )}

        <div className="canvas-wrapper">
          <CanvasGrid
            cameraKey="equations"
            onDotSize={24}
            offDotSize={8}
            randomPercent={0}
            randomSeed={1}
            gridCols={200}
            gridRows={200}
            baselineLines={{ col: 100, row: 100, visible: true }}
            stampBlockPattern={activeStampChar ? { dots: activeStampChar.dots, referenceCell: { col: 10, row: 10 } } : null}
            onStampPlace={handleStampAtOrigin}
            onCancelStamp={() => setActiveStampChar(null)}
            blockDots={blockDots}
            placedBlocks={placedBlocks}
            selectedBlockIds={selectedBlockIds}
            onSelectBlocks={setSelectedBlockIds}
            onBlocksMove={handleBlocksMove}
            onBlocksDelete={handleBlocksDelete}
            onDotsChange={handleDotsChange}
            onPatternCopied={() => {}}
            importPayload={{ dots: Array.from(flattenedDots) }}
          />
        </div>
      </main>

      {/* Right Sidebar: Character Stamp Palette */}
      <aside className="step-palette">
        <div className="palette-header">
          <h3>Character Stamp Palette</h3>
          <p className="palette-help">Click a character block to activate floating grid stamp</p>
        </div>

        <div className="sidebar-search">
          <input
            type="text"
            placeholder="Search character blocks..."
            value={searchCharQuery}
            onChange={e => setSearchCharQuery(e.target.value)}
            className="search-input"
          />
        </div>

        <div className="filter-group" style={{ padding: '0 12px 4px' }}>
          <label>Category:</label>
          <div className="filter-pills">
            {['all', 'numbers', 'letters_upper', 'letters_lower', 'greek', 'operators'].map(cat => (
              <button
                key={cat}
                className={`pill-btn ${selectedCharCategory === cat ? 'active' : ''}`}
                onClick={() => setSelectedCharCategory(cat)}
              >
                {cat.replace('letters_', '')}
              </button>
            ))}
          </div>
        </div>

        <div className="filter-group" style={{ padding: '0 12px 10px' }}>
          <label>Size:</label>
          <div className="filter-pills">
            {['all', 'sm', 'med', 'lg'].map(sz => (
              <button
                key={sz}
                className={`pill-btn ${selectedCharSize === sz ? 'active' : ''}`}
                onClick={() => setSelectedCharSize(sz)}
              >
                {sz.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        <div className="palette-grid">
          {filteredCharacters.map(char => {
            const isActive = activeStampChar?.id === char.id;
            return (
              <div
                key={char.id}
                className={`palette-card ${isActive ? 'active-stamp' : ''}`}
                onClick={() => {
                  if (isActive) {
                    setActiveStampChar(null);
                  } else {
                    setActiveStampChar(char);
                  }
                }}
              >
                <MiniCharacterPreview character={char} size={48} />
                <span className="palette-card-name">{char.name}</span>
                <span className={`size-badge ${char.size}`}>{char.size}</span>
                <button className={`btn stamp-btn ${isActive ? 'primary' : ''}`}>
                  {isActive ? 'Active Stamp' : '+ Select Stamp'}
                </button>
              </div>
            );
          })}
        </div>
      </aside>
    </div>
  );
};
