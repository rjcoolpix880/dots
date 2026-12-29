import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import type { AppStep } from './components/HeaderNav';
import { HeaderNav } from './components/HeaderNav';
import { CharacterStep } from './components/CharacterStep';
import { EquationStep } from './components/EquationStep';
import { MainCanvasStep } from './components/MainCanvasStep';
import { PackingStep } from './components/PackingStep';
import type { CharacterBlock, EquationBlock, MainCanvasState, PackingState, ProjectState } from './types/cad';
import { createInitialProjectState, exportProjectJson, loadProjectFromStorage, parseProject, saveProjectToStorage } from './utils/storage';
import { ViewContext } from './utils/viewState';
import type { EditorKind, ViewContextValue, ViewSettings } from './utils/viewState';
import { flattenEquation, flattenMainCanvas } from './utils/blockUtils';
import type { EquationPackingSettings } from './utils/equationPacking';
import './App.css';

export default function App() {
  const [projectState, setProjectState] = useState<ProjectState>(() => loadProjectFromStorage());
  // Changes whenever a whole project is loaded, so every step starts fresh from the loaded values
  const [loadId, setLoadId] = useState(0);

  const fileInputRef = useRef<HTMLInputElement>(null);
  // Pan/zoom changes on every mouse move, so it is kept out of React state and merged in when saving
  const camerasRef = useRef(projectState.cameras);
  const unsavedEditsRef = useRef<Partial<Record<EditorKind, string>>>({});

  const projectRef = useRef(projectState);
  useEffect(() => {
    projectRef.current = projectState;
  }, [projectState]);
  const getFullProject = useCallback((): ProjectState => ({ ...projectRef.current, cameras: camerasRef.current }), []);

  // Auto-save to localStorage shortly after a change, and when the page closes
  useEffect(() => {
    const timer = setTimeout(() => saveProjectToStorage(getFullProject()), 400);
    return () => clearTimeout(timer);
  }, [projectState, getFullProject]);
  useEffect(() => {
    const flush = () => saveProjectToStorage(getFullProject());
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, [getFullProject]);

  const setView = useCallback(<K extends keyof ViewSettings>(key: K, value: ViewSettings[K]) => {
    setProjectState(prev => ({ ...prev, view: { ...prev.view, [key]: value } }));
  }, []);

  const viewContext = useMemo<ViewContextValue>(() => ({
    view: projectState.view,
    setView,
    getCamera: key => camerasRef.current[key],
    setCamera: (key, camera) => { camerasRef.current = { ...camerasRef.current, [key]: camera }; },
    reportUnsavedEdit: (kind, name) => {
      if (name === null) delete unsavedEditsRef.current[kind];
      else unsavedEditsRef.current[kind] = name;
    }
  }), [projectState.view, setView]);

  const activeStep = projectState.view.activeStep as AppStep;

  const replaceProject = (next: ProjectState) => {
    camerasRef.current = next.cameras;
    setProjectState(next);
    setLoadId(id => id + 1);
  };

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
    // Let Step 4 re-center on the resized panel
    const { packing: _packing, ...otherCameras } = camerasRef.current;
    camerasRef.current = otherCameras;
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

  // Project save / open
  const handleExportProjectJson = () => {
    const edits = Object.entries(unsavedEditsRef.current).map(([kind, name]) => `the ${kind} "${name}"`);
    if (edits.length > 0 && !confirm(
      `Your latest changes to ${edits.join(' and ')} have not been saved to the library, so they will not be in the project file.\n\nSave the project without them?`
    )) return;
    exportProjectJson(getFullProject());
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
        const { state, holeCount, mismatchedHoles } = parseProject(await file.text());
        replaceProject(state);
        if (holeCount === null) {
          alert('Project opened. This is an older file without saved hole sizes. Save it once to add them.');
        } else if (mismatchedHoles > 0) {
          alert(`Warning: ${mismatchedHoles.toLocaleString()} of ${holeCount.toLocaleString()} holes do not match the sizes saved in this file. Check the panel before fabricating.`);
        } else {
          alert(`Project opened. All ${holeCount.toLocaleString()} holes match the saved file.`);
        }
      } catch (err) {
        console.error('Import failed', err);
        alert('Failed to import project file. Make sure it is a valid .dots.json file.');
      }
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleResetPresets = () => {
    if (confirm('Reset to the default project? This replaces everything on screen.')) {
      replaceProject(createInitialProjectState());
    }
  };

  return (
    <ViewContext.Provider value={viewContext}>
    <div className="app-container">
      {/* Top Header Navigation */}
      <HeaderNav
        activeStep={activeStep}
        onSelectStep={step => setView('activeStep', step)}
        projectState={projectState}
        resolvedDotsCount={resolvedDots.size}
        onRenamePanel={name => setProjectState(prev => ({ ...prev, panelName: name }))}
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
          key={loadId}
          characters={projectState.characters}
          onSaveCharacter={handleSaveCharacter}
          onDeleteCharacter={handleDeleteCharacter}
          onDuplicateCharacter={handleDuplicateCharacter}
        />
      )}

      {activeStep === 'step2_equations' && (
        <EquationStep
          key={loadId}
          characters={projectState.characters}
          equations={projectState.equations}
          onSaveEquation={handleSaveEquation}
          onDeleteEquation={handleDeleteEquation}
          onDuplicateEquation={handleDuplicateEquation}
        />
      )}

      {activeStep === 'step3_main' && (
        <MainCanvasStep
          key={loadId}
          characters={projectState.characters}
          equations={projectState.equations}
          mainCanvasState={projectState.mainCanvas}
          onUpdateMainCanvas={handleUpdateMainCanvas}
          panelWidth={projectState.panelWidth}
          panelHeight={projectState.panelHeight}
          unitSpacing={projectState.unitSpacing}
          onUpdatePanelBounds={handleUpdatePanelBounds}
          onUpdateUnitSpacing={handleUpdateUnitSpacing}
          equationPacking={projectState.equationPacking}
          onUpdateEquationPacking={handleUpdateEquationPacking}
        />
      )}

      {activeStep === 'step4_packing' && (
        <PackingStep
          key={loadId}
          characters={projectState.characters}
          resolvedDots={resolvedDots}
          equationUnitDots={equationUnitDots}
          panelWidth={projectState.panelWidth}
          panelHeight={projectState.panelHeight}
          unitSpacing={projectState.unitSpacing}
          onUpdateUnitSpacing={handleUpdateUnitSpacing}
          packingState={projectState.packingState}
          onUpdatePackingState={handleUpdatePackingState}
        />
      )}

    </div>
    </ViewContext.Provider>
  );
}


