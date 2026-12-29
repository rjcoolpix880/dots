import type { ProjectState } from '../types/cad';

export type AppStep = 'step1_characters' | 'step2_equations' | 'step3_main' | 'step4_packing';

interface HeaderNavProps {
  activeStep: AppStep;
  onSelectStep: (step: AppStep) => void;
  projectState: ProjectState;
  resolvedDotsCount: number;
  onRenamePanel: (name: string) => void;
  onExportProjectJson: () => void;
  onImportProjectJson: () => void;
  onResetPresets: () => void;
}

export const HeaderNav: React.FC<HeaderNavProps> = ({
  activeStep,
  onSelectStep,
  projectState,
  resolvedDotsCount,
  onRenamePanel,
  onExportProjectJson,
  onImportProjectJson,
  onResetPresets
}) => {
  return (
    <header className="header-nav">
      <div className="nav-brand">
        <div className="brand-icon">❖</div>
        <div className="brand-text">
          <span className="title">DotCAD</span>
          <span className="subtitle">Perforated Math Pattern Studio</span>
        </div>
      </div>

      <nav className="nav-steps">
        <button
          className={`step-btn ${activeStep === 'step1_characters' ? 'active' : ''}`}
          onClick={() => onSelectStep('step1_characters')}
        >
          <span className="step-num">1</span>
          <div className="step-info">
            <span className="step-title">Characters</span>
            <span className="step-badge">{projectState.characters.length} blocks</span>
          </div>
        </button>

        <button
          className={`step-btn ${activeStep === 'step2_equations' ? 'active' : ''}`}
          onClick={() => onSelectStep('step2_equations')}
        >
          <span className="step-num">2</span>
          <div className="step-info">
            <span className="step-title">Equations</span>
            <span className="step-badge">{projectState.equations.length} blocks</span>
          </div>
        </button>

        <button
          className={`step-btn ${activeStep === 'step3_main' ? 'active' : ''}`}
          onClick={() => onSelectStep('step3_main')}
        >
          <span className="step-num">3</span>
          <div className="step-info">
            <span className="step-title">Main Canvas</span>
            <span className="step-badge">{resolvedDotsCount} dots</span>
          </div>
        </button>

        <button
          className={`step-btn ${activeStep === 'step4_packing' ? 'active' : ''}`}
          onClick={() => onSelectStep('step4_packing')}
        >
          <span className="step-num">4</span>
          <div className="step-info">
            <span className="step-title">Space Packing</span>
            <span className="step-badge">Pack Canvas</span>
          </div>
        </button>
      </nav>

      <div className="nav-actions">
        <input
          type="text"
          className="text-input panel-name-input"
          value={projectState.panelName}
          onChange={e => onRenamePanel(e.target.value)}
          placeholder="Panel name"
          aria-label="Panel name"
          title="Saved in the project and used as the file name"
        />

        <div className="action-dropdown">
          <button className="nav-action-btn outline" onClick={onExportProjectJson} title="Download the project file (every setting, plus the hole sizes for Grasshopper)">
            💾 Save Project
          </button>
          <button className="nav-action-btn outline" onClick={onImportProjectJson} title="Open CAD Project file">
            📂 Open Project
          </button>
          <button className="nav-action-btn danger-sm" onClick={onResetPresets} title="Reset presets">
            ↺ Reset
          </button>
        </div>
      </div>
    </header>
  );
};
