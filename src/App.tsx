import { useState, useRef } from 'react';
import CanvasGrid from './CanvasGrid';
import './App.css'; // if exists, but we'll put all styles in index.css

export default function App() {
  const [onDotSize, setOnDotSize] = useState(12);
  const [offDotSize, setOffDotSize] = useState(2);
  
  const [showSettings, setShowSettings] = useState(true);
  const [hasCopiedPattern, setHasCopiedPattern] = useState(false);
  
  // Triggers for CanvasGrid
  const [triggerCopy, setTriggerCopy] = useState(0);
  const [triggerPaste, setTriggerPaste] = useState(0);
  const [triggerClear, setTriggerClear] = useState(0);
  const [triggerExport, setTriggerExport] = useState(0);
  
  const [importData, setImportData] = useState<string[]>([]);
  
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
            setImportData(json);
          }
        } catch (err) {
          console.error("Invalid file format", err);
          alert("Invalid file format. Please upload a valid JSON file exported from this app.");
        }
      };
      reader.readAsText(file);
    }
    // reset input
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="app-container">
      <CanvasGrid 
        onDotSize={onDotSize} 
        offDotSize={offDotSize}
        onPatternCopied={setHasCopiedPattern}
        triggerCopy={triggerCopy}
        triggerPaste={triggerPaste}
        triggerClear={triggerClear}
        triggerExport={triggerExport}
        importData={importData.length > 0 ? importData : undefined}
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
            
            <div className="button-group">
              <button className="btn" onClick={() => setTriggerCopy(prev => prev + 1)}>Copy</button>
              <button className={`btn ${!hasCopiedPattern ? 'disabled' : ''}`} disabled={!hasCopiedPattern} onClick={() => setTriggerPaste(prev => prev + 1)}>Paste</button>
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
              - Right Drag: Pan<br/>
              - Scroll: Zoom<br/>
              - Ctrl+C / Ctrl+V: Copy & Paste
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
