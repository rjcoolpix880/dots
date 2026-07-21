import { useState, useRef } from 'react';
import CanvasGrid from './CanvasGrid';
import './App.css'; // if exists, but we'll put all styles in index.css

export default function App() {
  const [onDotSize, setOnDotSize] = useState(12);
  const [offDotSize, setOffDotSize] = useState(4);
  const [randomPercent, setRandomPercent] = useState(0);
  const [randomSeed, setRandomSeed] = useState(1);
  
  const [showSettings, setShowSettings] = useState(true);
  const [hasCopiedPattern, setHasCopiedPattern] = useState(false);

  // Undo/Redo state & triggers
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [triggerUndo, setTriggerUndo] = useState(0);
  const [triggerRedo, setTriggerRedo] = useState(0);
  
  // Triggers for CanvasGrid
  const [triggerCopy, setTriggerCopy] = useState(0);
  const [triggerPaste, setTriggerPaste] = useState(0);
  const [triggerInvertPaste, setTriggerInvertPaste] = useState(0);
  const [triggerClear, setTriggerClear] = useState(0);
  const [triggerExport, setTriggerExport] = useState(0);
  
  const [importPayload, setImportPayload] = useState<{ dots: string[]; id: number } | null>(null);
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleImportClick = () => {
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          const json = JSON.parse(event.target?.result as string);
          if (Array.isArray(json)) {
            setImportPayload({ dots: json, id: Date.now() });
          } else {
            alert("Invalid file format. Expected an array of dot keys.");
          }
        } catch (err) {
          console.error("Invalid file format", err);
          alert("Invalid file format. Please upload a valid JSON file exported from this app.");
        }
      };
      reader.readAsText(file);
    }
    // reset input value so selecting the same file again triggers onChange
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="app-container">
      <CanvasGrid 
        onDotSize={onDotSize} 
        offDotSize={offDotSize}
        randomPercent={randomPercent}
        randomSeed={randomSeed}
        onPatternCopied={setHasCopiedPattern}
        triggerCopy={triggerCopy}
        triggerPaste={triggerPaste}
        triggerInvertPaste={triggerInvertPaste}
        triggerUndo={triggerUndo}
        triggerRedo={triggerRedo}
        triggerClear={triggerClear}
        triggerExport={triggerExport}
        importPayload={importPayload}
        onUndoRedoStateChange={(u, r) => { setCanUndo(u); setCanRedo(r); }}
      />
      
      {/* Hidden file input */}
      <input type="file" ref={fileInputRef} accept=".json" onChange={handleFileChange} className="hidden-input" />
      
      {/* UI Overlay */}
      <div className={`settings-panel ${showSettings ? 'open' : 'closed'}`}>
        <div className="panel-header" onClick={() => setShowSettings(!showSettings)}>
          <h2>Settings & Tools</h2>
          <button className="toggle-btn">{showSettings ? '▼' : '▲'}</button>
        </div>
        
        {showSettings && (
          <div className="panel-content">
            <div className="setting-group">
              <label>ON Dot Size: {onDotSize}px</label>
              <input type="range" min="4" max="30" value={onDotSize} onChange={e => setOnDotSize(Number(e.target.value))} />
            </div>
            <div className="setting-group">
              <label>OFF Dot Size: {offDotSize}px</label>
              <input type="range" min="1" max="10" step="0.5" value={offDotSize} onChange={e => setOffDotSize(Number(e.target.value))} />
            </div>
            
            <hr />

            <div className="setting-group">
              <label>Randomizer Overlay (Blue Noise): {randomPercent}%</label>
              <input type="range" min="0" max="100" value={randomPercent} onChange={e => setRandomPercent(Number(e.target.value))} />
            </div>
            <div className="setting-group">
              <label>Random Seed: {randomSeed}</label>
              <input type="range" min="1" max="1000" value={randomSeed} onChange={e => setRandomSeed(Number(e.target.value))} />
            </div>
            
            <hr />

            <div className="button-group">
              <button className={`btn ${!canUndo ? 'disabled' : ''}`} disabled={!canUndo} onClick={() => setTriggerUndo(prev => prev + 1)}>Undo ↩</button>
              <button className={`btn ${!canRedo ? 'disabled' : ''}`} disabled={!canRedo} onClick={() => setTriggerRedo(prev => prev + 1)}>Redo ↪</button>
            </div>
            
            <div className="button-group">
              <button className="btn" onClick={() => setTriggerCopy(prev => prev + 1)}>Copy</button>
              <button className={`btn ${!hasCopiedPattern ? 'disabled' : ''}`} disabled={!hasCopiedPattern} onClick={() => setTriggerPaste(prev => prev + 1)}>Paste</button>
              <button className={`btn outline ${!hasCopiedPattern ? 'disabled' : ''}`} disabled={!hasCopiedPattern} onClick={() => setTriggerInvertPaste(prev => prev + 1)}>Invert Paste (i)</button>
            </div>
            
            <div className="button-group">
              <button className="btn outline" onClick={() => setTriggerExport(prev => prev + 1)}>Export Pattern</button>
              <button className="btn outline" onClick={handleImportClick}>Import Pattern</button>
            </div>
            
            <button className="btn danger" onClick={() => { if(confirm('Clear entire grid?')) setTriggerClear(prev => prev + 1) }}>Clear Grid</button>
            
            <p className="help-text">
              <strong>Shortcuts:</strong><br/>
              - Left Click: Toggle Dot<br/>
              - Drag: Box Select<br/>
              - Shift + Drag / Click: Add to Selection<br/>
              - Alt + Drag / Click: Remove from Selection<br/>
              - Middle Drag / Right Drag: Pan<br/>
              - Scroll: Zoom<br/>
              - Ctrl+Z / Ctrl+Y: Undo & Redo<br/>
              - Ctrl+C / Ctrl+V: Copy & Paste<br/>
              - 'i' key: Invert Paste (Eraser Mode)
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
