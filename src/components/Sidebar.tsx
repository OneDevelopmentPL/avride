import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Code2,
  Cpu,
  FileCode2,
  FilePlus,
  FolderTree,
  Layers,
  Loader2,
  PackagePlus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  InstalledCore,
  InstalledLibrary,
  ProjectInfo,
  RegistryLibrary,
} from '../types/ide';

interface SidebarProps {
  project: ProjectInfo | null;
  activeFilePath: string | null;
  onSelectFile: (path: string) => void;
  onDeleteFile: (path: string, name: string) => void;
  onNewFile: () => void;
  onNewModule: () => void;
  cores: InstalledCore[];
  onInstallCore: (coreId: string) => Promise<void>;
  libraries: InstalledLibrary[];
  onInstallLibrary: (name: string, version?: string) => Promise<void>;
  onUninstallLibrary: (name: string) => Promise<void>;
  onRefreshLibraries: () => Promise<void>;
  onUpdateLibraryIndex: () => Promise<void>;
  onInsertInclude: (header: string) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  project,
  activeFilePath,
  onSelectFile,
  onDeleteFile,
  onNewFile,
  onNewModule,
  cores,
  onInstallCore,
  libraries,
  onInstallLibrary,
  onUninstallLibrary,
  onRefreshLibraries,
  onUpdateLibraryIndex,
  onInsertInclude,
}) => {
  const [tab, setTab] = useState<'files' | 'cores' | 'libs'>('files');
  const [libSubTab, setLibSubTab] = useState<'registry' | 'installed'>('registry');
  const [libQuery, setLibQuery] = useState('');
  const [registryResults, setRegistryResults] = useState<RegistryLibrary[]>([]);
  const [registryTotal, setRegistryTotal] = useState(0);
  const [registryAllCount, setRegistryAllCount] = useState(0);
  const [searching, setSearching] = useState(false);
  const [updatingIndex, setUpdatingIndex] = useState(false);
  const [busyLib, setBusyLib] = useState<string | null>(null);
  const [coreId, setCoreId] = useState('arduino:avr');
  const [isInstallingCore, setIsInstallingCore] = useState(false);
  const [coreInstallError, setCoreInstallError] = useState('');

  const installedNames = useMemo(
    () => new Set(libraries.map((l) => l.name.toLowerCase())),
    [libraries]
  );

  const loadRegistry = useCallback(async (q: string, offset = 0, append = false) => {
    setSearching(true);
    try {
      const res = await window.avride.browseRegistry(q, offset, 100);
      setRegistryTotal(res.total);
      setRegistryAllCount(res.totalRegistry);
      setRegistryResults((prev) => (append ? [...prev, ...res.items] : res.items));
    } finally {
      setSearching(false);
    }
  }, []);

  // Refresh installed libs when opening the Libs tab
  useEffect(() => {
    if (tab === 'libs') {
      onRefreshLibraries();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  // Load registry when Libs > Registry is active or query changes
  useEffect(() => {
    if (tab !== 'libs' || libSubTab !== 'registry') return;
    const timer = window.setTimeout(() => {
      loadRegistry(libQuery, 0, false);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [tab, libSubTab, libQuery, loadRegistry]);

  const handleInstall = async (name: string, version?: string) => {
    setBusyLib(name);
    try {
      await onInstallLibrary(name, version);
    } finally {
      setBusyLib(null);
    }
  };

  const handleUninstall = async (name: string) => {
    setBusyLib(name);
    try {
      await onUninstallLibrary(name);
    } finally {
      setBusyLib(null);
    }
  };

  const handleUpdateIndex = async () => {
    setUpdatingIndex(true);
    try {
      await onUpdateLibraryIndex();
      await loadRegistry(libQuery, 0, false);
    } finally {
      setUpdatingIndex(false);
    }
  };

  const handleInstallCore = async () => {
    const trimmed = coreId.trim();
    if (!trimmed) return;
    setCoreInstallError('');
    setIsInstallingCore(true);
    try {
      await onInstallCore(trimmed);
    } catch (error) {
      setCoreInstallError(error instanceof Error ? error.message : String(error));
    } finally {
      setIsInstallingCore(false);
    }
  };

  const filteredInstalled = useMemo(() => {
    const q = libQuery.trim().toLowerCase();
    if (!q) return libraries;
    return libraries.filter(
      (l) =>
        l.name.toLowerCase().includes(q) || (l.sentence || '').toLowerCase().includes(q)
    );
  }, [libraries, libQuery]);

  return (
    <aside className="sidebar">
      <div className="sidebar-tabs">
        <button
          className={`sidebar-tab ${tab === 'files' ? 'active' : ''}`}
          onClick={() => setTab('files')}
        >
          <FolderTree size={12} />
          <span>Files</span>
        </button>
        <button
          className={`sidebar-tab ${tab === 'cores' ? 'active' : ''}`}
          onClick={() => setTab('cores')}
        >
          <Cpu size={12} />
          <span>Cores</span>
        </button>
        <button
          className={`sidebar-tab ${tab === 'libs' ? 'active' : ''}`}
          onClick={() => setTab('libs')}
        >
          <BookOpen size={12} />
          <span>Libs</span>
        </button>
      </div>

      {tab === 'files' && (
        <>
          <div className="sidebar-section-header">
            <span title={project?.rootPath}>{project ? project.name : 'No Project'}</span>
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                className="btn btn-icon"
                style={{ width: 22, height: 22 }}
                onClick={onNewFile}
                title="New File"
              >
                <FilePlus size={12} />
              </button>
              <button
                className="btn btn-icon"
                style={{ width: 22, height: 22 }}
                onClick={onNewModule}
                title="New C++ Module (.hpp + .cpp)"
              >
                <Layers size={12} />
              </button>
            </div>
          </div>

          <div className="sidebar-list">
            {project?.files.map((file) => {
              const isActive = file.path === activeFilePath;
              return (
                <div
                  key={file.path}
                  className={`file-item ${isActive ? 'active' : ''}`}
                  onClick={() => onSelectFile(file.path)}
                  title={file.relativePath}
                >
                  <div className="file-item-left">
                    <FileCode2
                      size={14}
                      color={
                        file.extension === '.ino'
                          ? '#38bdf8'
                          : file.extension === '.hpp' || file.extension === '.h'
                          ? '#a78bfa'
                          : file.extension === '.cpp'
                          ? '#22c55e'
                          : '#64748b'
                      }
                    />
                    <span className="file-name">{file.relativePath}</span>
                  </div>
                  {file.isMainIno ? (
                    <span className="badge badge-accent">main</span>
                  ) : (
                    <button
                      className="tab-close"
                      title={`Delete ${file.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteFile(file.path, file.name);
                      }}
                    >
                      <Trash2 size={11} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {tab === 'cores' && (
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
          <div style={{ padding: 8, borderBottom: '1px solid var(--border)' }}>
            <label className="modal-label" htmlFor="core-id">
              Install board platform
            </label>
            <div style={{ display: 'flex', gap: 5, marginTop: 5 }}>
              <input
                id="core-id"
                className="text-input"
                style={{ minWidth: 0, flex: 1 }}
                value={coreId}
                onChange={(event) => setCoreId(event.target.value)}
                placeholder="arduino:avr"
                disabled={isInstallingCore}
              />
              <button
                className="btn btn-primary"
                onClick={handleInstallCore}
                disabled={isInstallingCore || !coreId.trim()}
              >
                {isInstallingCore ? 'Installing...' : 'Install'}
              </button>
            </div>
            {coreInstallError && (
              <div role="alert" style={{ color: 'var(--error)', fontSize: 11, marginTop: 5 }}>
                {coreInstallError}
              </div>
            )}
          </div>
          <div className="sidebar-list" style={{ paddingTop: 8 }}>
            {cores.length === 0 ? (
              <div style={{ padding: 10, color: '#64748b', fontSize: 12 }}>
                No installed board platforms yet.
              </div>
            ) : (
              cores.map((c) => (
                <div key={c.id} className="file-item" style={{ cursor: 'default' }}>
                  <div>
                    <div style={{ color: '#e2e8f0', fontWeight: 500 }}>{c.name}</div>
                    <div style={{ color: '#64748b', fontSize: 11 }}>{c.id}</div>
                  </div>
                  <span className="badge">{c.installed}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'libs' && (
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
          <div style={{ padding: '8px 8px 4px', display: 'flex', gap: 4 }}>
            <div style={{ position: 'relative', flex: 1, display: 'flex', alignItems: 'center' }}>
              <Search size={12} color="#64748b" style={{ position: 'absolute', left: 8, pointerEvents: 'none' }} />
              <input
                className="text-input"
                style={{ height: 26, fontSize: 11.5, paddingLeft: 26, width: '100%' }}
                placeholder="Filter 10,000+ libraries..."
                value={libQuery}
                onChange={(e) => setLibQuery(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="btn btn-icon"
              style={{ width: 26, height: 26 }}
              onClick={handleUpdateIndex}
              disabled={updatingIndex}
              title="Update Arduino Library Registry Index"
            >
              <RefreshCw size={12} className={updatingIndex ? 'spin' : ''} />
            </button>
          </div>

          <div
            style={{
              display: 'flex',
              gap: 4,
              padding: '4px 8px 6px',
              borderBottom: '1px solid var(--border)',
            }}
          >
            <button
              className={`btn ${libSubTab === 'registry' ? 'btn-primary' : ''}`}
              style={{ flex: 1, height: 22, fontSize: 11, justifyContent: 'center' }}
              onClick={() => setLibSubTab('registry')}
            >
              Registry {registryAllCount > 0 ? `(${registryAllCount})` : ''}
            </button>
            <button
              className={`btn ${libSubTab === 'installed' ? 'btn-primary' : ''}`}
              style={{ flex: 1, height: 22, fontSize: 11, justifyContent: 'center' }}
              onClick={() => setLibSubTab('installed')}
            >
              Installed ({libraries.length})
            </button>
          </div>

          <div className="sidebar-list">
            {libSubTab === 'installed' ? (
              filteredInstalled.length === 0 ? (
                <div style={{ padding: 10, color: '#64748b', fontSize: 12 }}>
                  No libraries installed in AvrIDE yet. Browse the Registry tab and click Install on any library you need.
                </div>
              ) : (
                filteredInstalled.map((lib) => {
                  const primaryInclude = lib.includes?.[0] || `${lib.name.replace(/\s+/g, '')}.h`;
                  const isBusy = busyLib === lib.name;
                  return (
                    <div
                      key={lib.name}
                      style={{
                        padding: '7px 8px',
                        borderRadius: 6,
                        border: '1px solid var(--border-subtle)',
                        marginBottom: 4,
                        background: 'var(--bg-elevated)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                        <span style={{ color: '#e2e8f0', fontWeight: 500, fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {lib.name}
                        </span>
                        <span className="badge">{lib.version}</span>
                      </div>
                      {lib.sentence && (
                        <div style={{ color: '#64748b', fontSize: 11, marginTop: 2, lineHeight: 1.3 }}>
                          {lib.sentence}
                        </div>
                      )}
                      <div style={{ display: 'flex', gap: 4, marginTop: 6 }}>
                        <button
                          className="btn"
                          style={{ height: 22, fontSize: 10.5, padding: '0 6px' }}
                          onClick={() => onInsertInclude(primaryInclude)}
                          title={`Insert #include <${primaryInclude}>`}
                        >
                          <Code2 size={11} />
                          <span>#include</span>
                        </button>
                        <button
                          className="btn btn-icon"
                          style={{ width: 22, height: 22, marginLeft: 'auto' }}
                          disabled={isBusy}
                          onClick={() => handleUninstall(lib.name)}
                          title={`Uninstall ${lib.name}`}
                        >
                          {isBusy ? <Loader2 size={11} className="spin" /> : <Trash2 size={11} />}
                        </button>
                      </div>
                    </div>
                  );
                })
              )
            ) : searching && registryResults.length === 0 ? (
              <div style={{ padding: 12, color: '#94a3b8', fontSize: 12, display: 'flex', gap: 6, alignItems: 'center' }}>
                <Loader2 size={13} className="spin" /> Loading Arduino Library Registry...
              </div>
            ) : registryResults.length === 0 ? (
              <div style={{ padding: 10, color: '#64748b', fontSize: 12 }}>
                No libraries match "{libQuery}".
              </div>
            ) : (
              <>
                {registryResults.map((lib) => {
                  const isInstalled = installedNames.has(lib.name.toLowerCase());
                  const isBusy = busyLib === lib.name;
                  return (
                    <div
                      key={lib.name}
                      style={{
                        padding: '7px 8px',
                        borderRadius: 6,
                        border: '1px solid var(--border-subtle)',
                        marginBottom: 4,
                        background: 'var(--bg-elevated)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                        <span style={{ color: '#e2e8f0', fontWeight: 500, fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {lib.name}
                        </span>
                        <span className="badge">{lib.version}</span>
                      </div>
                      {lib.author && (
                        <div style={{ color: '#94a3b8', fontSize: 10.5, marginTop: 1 }}>
                          by {lib.author}
                          {lib.category ? ` · ${lib.category}` : ''}
                        </div>
                      )}
                      {lib.sentence && (
                        <div style={{ color: '#64748b', fontSize: 11, marginTop: 2, lineHeight: 1.3 }}>
                          {lib.sentence}
                        </div>
                      )}
                      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 6 }}>
                        {isInstalled ? (
                          <span className="badge badge-accent">Installed</span>
                        ) : (
                          <button
                            className="btn btn-primary"
                            style={{ height: 22, fontSize: 10.5, padding: '0 8px' }}
                            disabled={isBusy}
                            onClick={() => handleInstall(lib.name)}
                          >
                            {isBusy ? (
                              <Loader2 size={11} className="spin" />
                            ) : (
                              <PackagePlus size={11} />
                            )}
                            <span>{isBusy ? 'Installing...' : 'Install'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
                {registryResults.length < registryTotal && (
                  <button
                    className="btn"
                    style={{ width: '100%', justifyContent: 'center', marginTop: 4 }}
                    disabled={searching}
                    onClick={() => loadRegistry(libQuery, registryResults.length, true)}
                  >
                    {searching ? 'Loading...' : `Load more (${registryResults.length} / ${registryTotal})`}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </aside>
  );
};
