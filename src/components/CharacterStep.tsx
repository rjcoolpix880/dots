import React, { useState, useMemo } from 'react';
import type { CharacterBlock, CharacterCategory, CharacterSize } from '../types/cad';
import { MiniCharacterPreview } from './MiniCharacterPreview';
import { useUnsavedEdit, useViewState } from '../utils/viewState';
import CanvasGrid from '../CanvasGrid';
import { computeCharacterBoundingBox } from '../utils/blockUtils';

interface CharacterStepProps {
  characters: CharacterBlock[];
  onSaveCharacter: (character: CharacterBlock) => void;
  onDeleteCharacter: (characterId: string) => void;
  onDuplicateCharacter: (character: CharacterBlock) => void;
}

export const CharacterStep: React.FC<CharacterStepProps> = ({
  characters,
  onSaveCharacter,
  onDeleteCharacter,
  onDuplicateCharacter
}) => {
  // Currently editing character state
  const [selectedId, setSelectedId] = useViewState('characters.selectedId');
  const [editingCharacter, setEditingCharacter] = useState<CharacterBlock>(() => {
    return characters.length > 0 ? characters.find(c => c.id === selectedId) ?? characters[0] : {
      id: 'custom_' + Date.now(),
      name: 'New Char',
      size: 'med',
      category: 'custom',
      dots: [],
      width: 5,
      height: 7
    };
  });

  const [charName, setCharName] = useState(editingCharacter.name);
  const [charSize, setCharSize] = useState<CharacterSize>(editingCharacter.size);
  const [charCategory, setCharCategory] = useState<CharacterCategory>(editingCharacter.category);
  const [currentDots, setCurrentDots] = useState<Set<string>>(new Set(editingCharacter.dots));
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  // Filters for character library
  const [searchQuery, setSearchQuery] = useViewState('characters.search');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useViewState('characters.category');
  const [selectedSizeFilter, setSelectedSizeFilter] = useViewState('characters.size');

  // Trigger states for CanvasGrid inside character editor
  const [triggerUndo, setTriggerUndo] = useState(0);
  const [triggerRedo, setTriggerRedo] = useState(0);
  const [triggerClear, setTriggerClear] = useState(0);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [importPayload, setImportPayload] = useState<{ dots: string[]; id: number } | null>(() => ({ dots: editingCharacter.dots, id: 0 }));

  const isDirty = useMemo(() => (
    charName !== editingCharacter.name
    || charSize !== editingCharacter.size
    || charCategory !== editingCharacter.category
    || currentDots.size !== new Set(editingCharacter.dots).size
    || editingCharacter.dots.some(k => !currentDots.has(k))
  ), [editingCharacter, charName, charSize, charCategory, currentDots]);
  useUnsavedEdit('character', charName, isDirty);

  // Sync state when choosing a character from the library list
  const handleSelectCharacter = (char: CharacterBlock) => {
    setEditingCharacter(char);
    setSelectedId(char.id);
    setCharName(char.name);
    setCharSize(char.size);
    setCharCategory(char.category);
    setCurrentDots(new Set(char.dots));
    setImportPayload({ dots: char.dots, id: Date.now() });
    setSaveNotice(null);
  };

  const handleCreateNew = () => {
    const newChar: CharacterBlock = {
      id: 'custom_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      name: 'New_Symbol',
      size: 'med',
      category: 'custom',
      dots: [],
      width: 5,
      height: 7
    };
    handleSelectCharacter(newChar);
  };

  const handleSaveCurrent = () => {
    const dotsArray = Array.from(currentDots);
    const bbox = computeCharacterBoundingBox(dotsArray);

    const updatedChar: CharacterBlock = {
      ...editingCharacter,
      name: charName.trim() || 'Unnamed',
      size: charSize,
      category: charCategory,
      dots: dotsArray,
      width: bbox.width,
      height: bbox.height
    };

    onSaveCharacter(updatedChar);
    setEditingCharacter(updatedChar);

    // Show temporary feedback toast
    setSaveNotice(`Saved character "${updatedChar.name}"!`);
    setTimeout(() => setSaveNotice(null), 3000);
  };

  // Filtered library list
  const filteredCharacters = useMemo(() => {
    return characters.filter(c => {
      const matchesSearch = c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                            c.category.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesCategory = selectedCategoryFilter === 'all' || c.category === selectedCategoryFilter;
      const matchesSize = selectedSizeFilter === 'all' || c.size === selectedSizeFilter;
      return matchesSearch && matchesCategory && matchesSize;
    });
  }, [characters, searchQuery, selectedCategoryFilter, selectedSizeFilter]);

  const bbox = computeCharacterBoundingBox(Array.from(currentDots));

  return (
    <div className="step-container character-step">
      {/* Sidebar: Character Library */}
      <aside className="step-sidebar">
        <div className="sidebar-header">
          <h3>Character Library</h3>
          <button className="btn primary-sm" onClick={handleCreateNew}>
            + New Character
          </button>
        </div>

        <div className="sidebar-search">
          <input
            type="text"
            placeholder="Search characters..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="search-input"
          />
        </div>

        <div className="filter-group">
          <label>Category:</label>
          <div className="filter-pills">
            {['all', 'numbers', 'letters_upper', 'letters_lower', 'greek', 'operators', 'custom'].map(cat => (
              <button
                key={cat}
                className={`pill-btn ${selectedCategoryFilter === cat ? 'active' : ''}`}
                onClick={() => setSelectedCategoryFilter(cat)}
              >
                {cat.replace('letters_', '').replace('custom', 'Custom')}
              </button>
            ))}
          </div>
        </div>

        <div className="filter-group">
          <label>Size:</label>
          <div className="filter-pills">
            {['all', 'sm', 'med', 'lg'].map(sz => (
              <button
                key={sz}
                className={`pill-btn ${selectedSizeFilter === sz ? 'active' : ''}`}
                onClick={() => setSelectedSizeFilter(sz)}
              >
                {sz.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        <div className="library-grid">
          {filteredCharacters.map(char => {
            const isSelected = char.id === editingCharacter.id;
            return (
              <div
                key={char.id}
                className={`library-card ${isSelected ? 'selected' : ''}`}
                onClick={() => handleSelectCharacter(char)}
              >
                <div className="card-preview">
                  <MiniCharacterPreview character={char} size={56} />
                </div>
                <div className="card-info">
                  <div className="card-title-row">
                    <span className="card-name">{char.name}</span>
                    <span className={`size-badge ${char.size}`}>{char.size}</span>
                  </div>
                  <span className="card-meta">{char.dots.length} dots • {char.width}x{char.height}</span>
                </div>
                <div className="card-actions" onClick={e => e.stopPropagation()}>
                  <button className="icon-btn" title="Duplicate" onClick={() => onDuplicateCharacter(char)}>
                    📋
                  </button>
                  <button className="icon-btn danger" title="Delete" onClick={() => {
                    if (confirm(`Delete character "${char.name}"?`)) onDeleteCharacter(char.id);
                  }}>
                    🗑
                  </button>
                </div>
              </div>
            );
          })}
          {filteredCharacters.length === 0 && (
            <div className="empty-state">No matching characters found.</div>
          )}
        </div>
      </aside>

      {/* Main Workspace: Character Canvas & Property Bar */}
      <main className="step-workspace">
        <div className="editor-toolbar">
          <div className="toolbar-field">
            <label>Name:</label>
            <input
              type="text"
              value={charName}
              onChange={e => setCharName(e.target.value)}
              className="text-input"
            />
          </div>

          <div className="toolbar-field">
            <label>Size:</label>
            <select
              value={charSize}
              onChange={e => setCharSize(e.target.value as CharacterSize)}
              className="select-input"
            >
              <option value="sm">Small (~3x5 - subscript/superscript)</option>
              <option value="med">Medium (~5x7 - standard)</option>
              <option value="lg">Large (~7x10 - prominent)</option>
            </select>
          </div>

          <div className="toolbar-field">
            <label>Category:</label>
            <select
              value={charCategory}
              onChange={e => setCharCategory(e.target.value as CharacterCategory)}
              className="select-input"
            >
              <option value="letters_upper">Uppercase Letters (A-Z)</option>
              <option value="letters_lower">Lowercase Letters (a-z)</option>
              <option value="greek">Greek Symbols (α, β, π, θ)</option>
              <option value="numbers">Numbers (0-9)</option>
              <option value="operators">Operators & Symbols</option>
              <option value="custom">Custom</option>
            </select>
          </div>

          <div className="toolbar-stats">
            <span>Grid: <strong>20×20</strong></span>
            <span>Dots: <strong>{currentDots.size}</strong></span>
            <span>Size: <strong>{bbox.width}×{bbox.height}</strong></span>
          </div>

          <div className="toolbar-actions">
            {saveNotice && (
              <span className="save-toast">{saveNotice}</span>
            )}
            <button className="btn outline-sm" disabled={!canUndo} onClick={() => setTriggerUndo(p => p + 1)}>
              Undo ↩
            </button>
            <button className="btn outline-sm" disabled={!canRedo} onClick={() => setTriggerRedo(p => p + 1)}>
              Redo ↪
            </button>
            <button className="btn outline-sm danger" onClick={() => setTriggerClear(p => p + 1)}>
              Clear
            </button>
            <button className="btn primary" onClick={handleSaveCurrent}>
              💾 Save Character
            </button>
          </div>
        </div>

        <div className="canvas-wrapper">
          <CanvasGrid
            cameraKey="characters"
            onDotSize={24}
            offDotSize={8}
            randomPercent={0}
            randomSeed={1}
            gridCols={20}
            gridRows={20}
            baselineLines={{ col: 10, row: 10, visible: true }}
            onDotsChange={setCurrentDots}
            onPatternCopied={() => {}}
            triggerUndo={triggerUndo}
            triggerRedo={triggerRedo}
            triggerClear={triggerClear}
            importPayload={importPayload}
            onUndoRedoStateChange={(u, r) => { setCanUndo(u); setCanRedo(r); }}
          />
        </div>
      </main>
    </div>
  );
};
