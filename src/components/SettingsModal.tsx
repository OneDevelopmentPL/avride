import React from 'react';
import { X } from 'lucide-react';
import type { EditorSettings } from '../types/ide';

interface SettingsModalProps {
  editorSettings: EditorSettings;
  onChangeEditorSettings: (next: EditorSettings) => void;
  onClose: () => void;
}

const ToggleRow: React.FC<{
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}> = ({ label, description, checked, onChange }) => (
  <label
    style={{
      display: 'flex',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: 12,
      padding: '6px 0',
      cursor: 'pointer',
    }}
  >
    <div>
      <div style={{ color: '#e2e8f0', fontSize: 12.5 }}>{label}</div>
      {description && (
        <div style={{ color: '#64748b', fontSize: 11, marginTop: 1 }}>{description}</div>
      )}
    </div>
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      style={{ marginTop: 2, accentColor: '#38bdf8' }}
    />
  </label>
);

export const SettingsModal: React.FC<SettingsModalProps> = ({
  editorSettings,
  onChangeEditorSettings,
  onClose,
}) => {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal"
        style={{ width: 500, maxHeight: '85vh', overflowY: 'auto' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 14,
          }}
        >
          <div className="modal-title" style={{ marginBottom: 0 }}>
            AvrIDE Settings
          </div>
          <button className="btn btn-icon" onClick={onClose} title="Close">
            <X size={14} />
          </button>
        </div>

        {/* Live Error Checking & Compiler */}
        <div style={{ marginBottom: 14, borderBottom: '1px solid var(--border)', paddingBottom: 10 }}>
          <div
            style={{
              fontSize: 11,
              fontWeight: 600,
              color: '#38bdf8',
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              marginBottom: 6,
            }}
          >
            Live Diagnostics & Compiler
          </div>
          <ToggleRow
            label="Live error checking (real compiler)"
            description="Automatically runs arduino-cli in the background while typing and shows errors immediately."
            checked={editorSettings.liveErrorCheck}
            onChange={(v) => onChangeEditorSettings({ ...editorSettings, liveErrorCheck: v })}
          />
          {editorSettings.liveErrorCheck && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 0' }}>
              <span style={{ fontSize: 12, color: '#94a3b8' }}>Scan interval (debounce)</span>
              <select
                className="select-control"
                style={{ height: 26 }}
                value={editorSettings.liveCheckDelayMs}
                onChange={(e) =>
                  onChangeEditorSettings({
                    ...editorSettings,
                    liveCheckDelayMs: Number(e.target.value),
                  })
                }
              >
                <option value={1000}>1s (fast)</option>
                <option value={2000}>2s (responsive)</option>
                <option value={4000}>4s (recommended / low CPU)</option>
                <option value={6000}>6s (battery saver)</option>
                <option value={10000}>10s (minimal load)</option>
              </select>
            </div>
          )}
          <ToggleRow
            label="All compiler warnings (-Wall -Wextra)"
            description="Shows all GCC/Clang warnings during compile."
            checked={editorSettings.compilerWarningsAll}
            onChange={(v) =>
              onChangeEditorSettings({ ...editorSettings, compilerWarningsAll: v })
            }
          />
        </div>

        {/* Editor Visual Effects */}
        <div>
          <div
            style={{
              fontSize: 11,
              fontWeight: 600,
              color: '#38bdf8',
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              marginBottom: 6,
            }}
          >
            Editor Effects (Performance & Visuals)
          </div>
          <ToggleRow
            label="Smooth scrolling"
            checked={editorSettings.smoothScrolling}
            onChange={(v) => onChangeEditorSettings({ ...editorSettings, smoothScrolling: v })}
          />
          <ToggleRow
            label="Smooth caret animation"
            checked={editorSettings.cursorSmoothCaretAnimation}
            onChange={(v) =>
              onChangeEditorSettings({ ...editorSettings, cursorSmoothCaretAnimation: v })
            }
          />
          <ToggleRow
            label="Bracket pair colorization"
            checked={editorSettings.bracketPairColorization}
            onChange={(v) =>
              onChangeEditorSettings({ ...editorSettings, bracketPairColorization: v })
            }
          />
          <ToggleRow
            label="Font ligatures"
            checked={editorSettings.fontLigatures}
            onChange={(v) => onChangeEditorSettings({ ...editorSettings, fontLigatures: v })}
          />
          <ToggleRow
            label="Show minimap"
            checked={editorSettings.minimap}
            onChange={(v) => onChangeEditorSettings({ ...editorSettings, minimap: v })}
          />
          <ToggleRow
            label="Word wrap"
            checked={editorSettings.wordWrap}
            onChange={(v) => onChangeEditorSettings({ ...editorSettings, wordWrap: v })}
          />
        </div>

        <div className="modal-actions">
          <button className="btn btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
