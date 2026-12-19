import React from 'react';
import {
  Check,
  FolderOpen,
  Loader2,
  Plus,
  RefreshCw,
  Settings,
  Upload,
} from 'lucide-react';
import type { BoardInfo, SerialPortInfo } from '../types/ide';
import { BoardPicker } from './BoardPicker';

interface TitleBarProps {
  isMac: boolean;
  boards: BoardInfo[];
  isLoadingBoards: boolean;
  boardsError: string | null;
  onOpenBoards: () => void;
  selectedFqbn: string;
  onSelectFqbn: (fqbn: string) => void;
  ports: SerialPortInfo[];
  selectedPort: string;
  onSelectPort: (port: string) => void;
  onRefreshPorts: () => void;
  isCompiling: boolean;
  isUploading: boolean;
  onVerify: () => void;
  onUpload: () => void;
  onNewProject: () => void;
  onOpenFolder: () => void;
  onOpenSettings: () => void;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  isMac,
  boards,
  isLoadingBoards,
  boardsError,
  onOpenBoards,
  selectedFqbn,
  onSelectFqbn,
  ports,
  selectedPort,
  onSelectPort,
  onRefreshPorts,
  isCompiling,
  isUploading,
  onVerify,
  onUpload,
  onNewProject,
  onOpenFolder,
  onOpenSettings,
}) => {
  const modKey = isMac ? '⌘' : 'Ctrl+';

  return (
    <header className={`titlebar ${isMac ? 'is-mac' : ''}`}>
      <div className="titlebar-group">
        <div className="brand-title" title="AvrIDE">
          <span>AvrIDE</span>
        </div>

        <button
          className="btn btn-primary"
          onClick={onVerify}
          disabled={isCompiling || isUploading}
          title={`Verify / Compile (${modKey}B)`}
        >
          {isCompiling ? <Loader2 size={14} className="spin" /> : <Check size={14} />}
          <span>Verify</span>
        </button>

        <button
          className="btn btn-success"
          onClick={onUpload}
          disabled={isCompiling || isUploading || !selectedPort}
          title={`Compile & Upload (${modKey}U)`}
        >
          {isUploading ? <Loader2 size={14} className="spin" /> : <Upload size={14} />}
          <span>Upload</span>
        </button>
      </div>

      <div className="titlebar-group">
        <BoardPicker
          boards={boards}
          isLoadingBoards={isLoadingBoards}
          boardsError={boardsError}
          onOpenBoards={onOpenBoards}
          ports={ports}
          selectedFqbn={selectedFqbn}
          onSelectFqbn={onSelectFqbn}
        />

        <select
          className="select-control"
          value={selectedPort}
          onChange={(e) => onSelectPort(e.target.value)}
          title="Serial Port"
        >
          <option value="">No port selected</option>
          {ports.map((p) => (
            <option key={p.path} value={p.path}>
              {p.path} {p.boardName ? `— ${p.boardName}` : ''}
            </option>
          ))}
        </select>

        <button className="btn btn-icon" onClick={onRefreshPorts} title="Refresh Ports">
          <RefreshCw size={13} />
        </button>
      </div>

      <div className="titlebar-group">
        <button className="btn" onClick={onNewProject} title="New Sketch / Project">
          <Plus size={14} />
          <span>New</span>
        </button>

        <button className="btn" onClick={onOpenFolder} title="Open Sketch Folder">
          <FolderOpen size={14} />
          <span>Open</span>
        </button>

        <button className="btn btn-icon" onClick={onOpenSettings} title="Settings">
          <Settings size={14} />
        </button>
      </div>
    </header>
  );
};
