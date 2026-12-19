import React, { useState } from 'react';

interface NewProjectModalProps {
  mode: 'project' | 'file' | 'module';
  onClose: () => void;
  onCreateProject: (name: string, template: 'clean-ino' | 'modular-cpp') => Promise<boolean>;
  onCreateFile: (fileName: string) => Promise<void>;
  onCreateModule: (moduleName: string) => Promise<void>;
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
  const [error, setError] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setError('');
    setIsCreating(true);
    try {
      if (mode === 'project') {
        const created = await onCreateProject(trimmed, template);
        if (!created) return;
      } else if (mode === 'file') {
        await onCreateFile(trimmed);
      } else {
        await onCreateModule(trimmed);
      }
      onClose();
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : String(createError));
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={() => !isCreating && onClose()}>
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
            disabled={isCreating}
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
              disabled={isCreating}
            >
              <option value="modular-cpp">
                Modular .ino + C++ (.hpp / .cpp) — Recommended
              </option>
              <option value="clean-ino">Clean Single .ino Sketch</option>
            </select>
          </div>
        )}

        {error && (
          <div role="alert" style={{ color: 'var(--error)', fontSize: 12, marginTop: 10 }}>
            {error}
          </div>
        )}

        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose} disabled={isCreating}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={isCreating}>
            {isCreating ? 'Creating...' : 'Create'}
          </button>
        </div>
      </form>
    </div>
  );
};
