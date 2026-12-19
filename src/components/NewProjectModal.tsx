import React, { useState } from 'react';

interface NewProjectModalProps {
  mode: 'project' | 'file' | 'module';
  onClose: () => void;
  onCreateProject: (name: string, template: 'clean-ino' | 'modular-cpp') => void;
  onCreateFile: (fileName: string) => void;
  onCreateModule: (moduleName: string) => void;
}

export const NewProjectModal: React.FC<NewProjectModalProps> = ({
  mode,
  onClose,
  onCreateProject,
  onCreateFile,
  onCreateModule,
}) => {
  const [name, setName] = useState(
    mode === 'project' ? 'MyCleanSketch' : mode === 'module' ? 'SensorDriver' : 'helpers.hpp'
  );
  const [template, setTemplate] = useState<'clean-ino' | 'modular-cpp'>('modular-cpp');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    if (mode === 'project') onCreateProject(trimmed, template);
    else if (mode === 'file') onCreateFile(trimmed);
    else onCreateModule(trimmed);
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={handleSubmit}>
        <div className="modal-title">
          {mode === 'project'
            ? 'New Arduino Project'
            : mode === 'module'
            ? 'New C++ Module (.hpp + .cpp)'
            : 'New File'}
        </div>

        <div className="modal-field">
          <label className="modal-label">
            {mode === 'project'
              ? 'Project Name'
              : mode === 'module'
              ? 'Class / Module Name (e.g. MotorController)'
              : 'File Name (e.g. config.hpp or utils.cpp)'}
          </label>
          <input
            className="text-input"
            style={{ width: '100%' }}
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        {mode === 'project' && (
          <div className="modal-field">
            <label className="modal-label">Architecture Template</label>
            <select
              className="select-control"
              style={{ width: '100%', maxWidth: '100%' }}
              value={template}
              onChange={(e) => setTemplate(e.target.value as 'clean-ino' | 'modular-cpp')}
            >
              <option value="modular-cpp">
                Modular .ino + C++ (.hpp / .cpp) — Recommended
              </option>
              <option value="clean-ino">Clean Single .ino Sketch</option>
            </select>
          </div>
        )}

        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary">
            Create
          </button>
        </div>
      </form>
    </div>
  );
};
