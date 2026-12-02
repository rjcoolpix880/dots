import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import type { AppStep } from './components/HeaderNav';
import { HeaderNav } from './components/HeaderNav';
import { CharacterStep } from './components/CharacterStep';
import { EquationStep } from './components/EquationStep';
import { MainCanvasStep } from './components/MainCanvasStep';
import { PackingStep } from './components/PackingStep';
import type { CharacterBlock, EquationBlock, MainCanvasState, PackingState, ProjectState } from './types/cad';
import { createInitialProjectState, exportDotPatternJson, exportProjectJson, importProjectJson, loadProjectFromStorage, saveProjectToStorage } from './utils/storage';
import { flattenEquation, flattenMainCanvas } from './utils/blockUtils';
import { DEFAULT_EQUATION_PACKING } from './utils/equationPacking';
import type { EquationPackingSettings } from './utils/equationPacking';
import './App.css';

export default function App() {
  const [projectState, setProjectState] = useState<ProjectState>(() => loadProjectFromStorage());
  const [activeStep, setActiveStep] = useState<AppStep>('step1_characters');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const packingExportRef = useRef<(() => void) | null>(null);

  // Auto-save project to localStorage on state changes
  useEffect(() => {
    saveProjectToStorage(projectState);
  }, [projectState]);

  // Fast Lookup Maps
  const charactersMap = useMemo(() => {
    const map = new Map<string, CharacterBlock>();
    projectState.characters.forEach(c => map.set(c.id, c));
    return map;
  }, [projectState.characters]);

  const equationsMap = useMemo(() => {
    const map = new Map<string, EquationBlock>();
    projectState.equations.forEach(eq => map.set(eq.id, eq));
    return map;
  }, [projectState.equations]);

  // Total resolved ON dots on Main Canvas
  const resolvedDots = useMemo(() => {
    return flattenMainCanvas(projectState.mainCanvas, equationsMap, charactersMap);
  }, [projectState.mainCanvas, equationsMap, charactersMap]);

  // Dots of each placed equation instance (used by Step 4 to fade equations as whole units)
  const equationUnitDots = useMemo(() => {
    return projectState.mainCanvas.equationInstances.flatMap(inst => {
      const eq = equationsMap.get(inst.equationId);
      return eq ? [Array.from(flattenEquation(eq, charactersMap, inst.origin))] : [];
    });
  }, [projectState.mainCanvas.equationInstances, equationsMap, charactersMap]);

  // Character CRUD
  const handleSaveCharacter = (char: CharacterBlock) => {
    setProjectState(prev => {
      const idx = prev.characters.findIndex(c => c.id === char.id);
      let updatedChars: CharacterBlock[];
      if (idx >= 0) {
        updatedChars = [...prev.characters];
        updatedChars[idx] = char;
      } else {
        updatedChars = [...prev.characters, char];
      }
      return { ...prev, characters: updatedChars };
    });
  };

  const handleDeleteCharacter = (charId: string) => {
    setProjectState(prev => ({
      ...prev,
      characters: prev.characters.filter(c => c.id !== charId)
    }));
  };

  const handleDuplicateCharacter = (char: CharacterBlock) => {
    const dup: CharacterBlock = {
      ...char,
      id: 'char_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      name: `${char.name}_copy`
    };
    handleSaveCharacter(dup);
  };

  // Equation CRUD
  const handleSaveEquation = (eq: EquationBlock) => {
    setProjectState(prev => {
      const idx = prev.equations.findIndex(e => e.id === eq.id);
      let updatedEqs: EquationBlock[];
      if (idx >= 0) {
        updatedEqs = [...prev.equations];
        updatedEqs[idx] = eq;
      } else {
        updatedEqs = [...prev.equations, eq];
      }
      return { ...prev, equations: updatedEqs };
    });
  };

  const handleDeleteEquation = (eqId: string) => {
    setProjectState(prev => ({
      ...prev,
      equations: prev.equations.filter(e => e.id !== eqId)
    }));
  };

  const handleDuplicateEquation = (eq: EquationBlock) => {
    const dup: EquationBlock = {
      ...eq,
      id: 'eq_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      name: `${eq.name}_copy`
    };
    handleSaveEquation(dup);
  };

  // Main Canvas State Update
  const handleUpdateMainCanvas = (newCanvasState: MainCanvasState) => {
    setProjectState(prev => ({
      ...prev,
      mainCanvas: newCanvasState
    }));
  };

  const handleUpdatePanelBounds = (width: number, height: number) => {
    setProjectState(prev => ({
      ...prev,
      panelWidth: width,
      panelHeight: height
    }));
  };

  const handleUpdateUnitSpacing = (spacing: number) => {
    setProjectState(prev => ({
      ...prev,
      unitSpacing: spacing
    }));
  };

  const handleUpdatePackingState = useCallback((newPackingState: PackingState) => {
    setProjectState(prev => ({
      ...prev,
      packingState: newPackingState
    }));
  }, []);

  const handleUpdateEquationPacking = useCallback((settings: EquationPackingSettings) => {
    setProjectState(prev => ({
      ...prev,
      equationPacking: settings
    }));
  }, []);

  const registerPackingExportCallback = useCallback((cb: () => void) => {
    packingExportRef.current = cb;
  }, []);

  // Global Export / Import
  const handleExportLaserJson = () => {
    if (activeStep === 'step4_packing' && packingExportRef.current) {
      packingExportRef.current();
    } else {
      exportDotPatternJson(Array.from(resolvedDots), 'hex-grid-pattern.json', 24, projectState.unitSpacing ?? 32);
    }
  };

  const handleExportProjectJson = () => {
    exportProjectJson(projectState);
  };

  const handleImportProjectClick = () => {
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      try {
        const loadedState = await importProjectJson(file);
        setProjectState(loadedState);
        alert('CAD Project imported successfully!');
      } catch (err) {
        console.error('Import failed', err);
        alert('Failed to import project file. Make sure it is a valid .dots.json file.');
      }
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleResetPresets = () => {
    if (confirm('Reset to default preset characters and clear custom equations?')) {
      setProjectState(createInitialProjectState());
    }
  };

  return (
    <div className="app-container">
      {/* Top Header Navigation */}
      <HeaderNav
        activeStep={activeStep}
        onSelectStep={setActiveStep}
        projectState={projectState}
        resolvedDotsCount={resolvedDots.size}
        onExportLaserJson={handleExportLaserJson}
        onExportProjectJson={handleExportProjectJson}
        onImportProjectJson={handleImportProjectClick}
        onResetPresets={handleResetPresets}
      />

      {/* Hidden file input for CAD Project import */}
      <input
        type="file"
        ref={fileInputRef}
        accept=".json,.dots.json"
        onChange={handleFileChange}
        className="hidden-input"
      />

      {/* Step Views */}
      {activeStep === 'step1_characters' && (
        <CharacterStep
          characters={projectState.characters}
          onSaveCharacter={handleSaveCharacter}
          onDeleteCharacter={handleDeleteCharacter}
          onDuplicateCharacter={handleDuplicateCharacter}
        />
      )}

      {activeStep === 'step2_equations' && (
        <EquationStep
          characters={projectState.characters}
          equations={projectState.equations}
          onSaveEquation={handleSaveEquation}
          onDeleteEquation={handleDeleteEquation}
          onDuplicateEquation={handleDuplicateEquation}
        />
      )}

      {activeStep === 'step3_main' && (
        <MainCanvasStep
          characters={projectState.characters}
          equations={projectState.equations}
          mainCanvasState={projectState.mainCanvas}
          onUpdateMainCanvas={handleUpdateMainCanvas}
          onExportLaserJson={handleExportLaserJson}
          onExportProjectJson={handleExportProjectJson}
          onImportProjectJson={handleImportProjectClick}
          panelWidth={projectState.panelWidth ?? 96}
          panelHeight={projectState.panelHeight ?? 280}
          unitSpacing={projectState.unitSpacing ?? 32}
          onUpdatePanelBounds={handleUpdatePanelBounds}
          onUpdateUnitSpacing={handleUpdateUnitSpacing}
          equationPacking={{ ...DEFAULT_EQUATION_PACKING, ...projectState.equationPacking }}
          onUpdateEquationPacking={handleUpdateEquationPacking}
        />
      )}

      {activeStep === 'step4_packing' && (
        <PackingStep
          characters={projectState.characters}
          resolvedDots={resolvedDots}
          equationUnitDots={equationUnitDots}
          panelWidth={projectState.panelWidth ?? 96}
          panelHeight={projectState.panelHeight ?? 280}
          unitSpacing={projectState.unitSpacing ?? 32}
          onUpdateUnitSpacing={handleUpdateUnitSpacing}
          packingState={projectState.packingState}
          onUpdatePackingState={handleUpdatePackingState}
          registerExportCallback={registerPackingExportCallback}
        />
      )}

    </div>
  );
}


