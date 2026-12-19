import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BottomPanel, type BottomTab } from './components/BottomPanel';
import { EditorPane, type OpenTab } from './components/EditorPane';
import { NewProjectModal } from './components/NewProjectModal';
import { SettingsModal } from './components/SettingsModal';
import { Sidebar } from './components/Sidebar';
import { StatusBar } from './components/StatusBar';
import { TitleBar } from './components/TitleBar';
import { setIndexedLibraries } from './utils/monacoArduino';
import type {
  BoardInfo,
  CliStatus,
  CompilerDiagnostic,
  EditorSettings,
  InstalledCore,
  InstalledLibrary,
  MemorySection,
  ProjectInfo,
  SerialPortInfo,
} from './types/ide';

const DEFAULT_EDITOR_SETTINGS: EditorSettings = {
  liveErrorCheck: false,
  liveCheckDelayMs: 4000,
  compilerWarningsAll: true,
  smoothScrolling: true,
  cursorSmoothCaretAnimation: true,
  bracketPairColorization: true,
  fontLigatures: true,
  minimap: false,
  wordWrap: false,
};

function loadJsonSetting<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return { ...fallback, ...JSON.parse(raw) };
  } catch {
    return fallback;
  }
}

function loadEditorSettings(): EditorSettings {
  const settings = loadJsonSetting('avride.editorSettings', DEFAULT_EDITOR_SETTINGS);
  try {
    if (localStorage.getItem('avride.liveCheckDefaultOff.v3') === '1') return settings;
    localStorage.setItem('avride.liveCheckDefaultOff.v3', '1');
  } catch {
    return { ...settings, liveErrorCheck: false };
  }
  return { ...settings, liveErrorCheck: false };
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export const App: React.FC = () => {
  const isMac = window.avride.platform === 'darwin';

  const [cliStatus, setCliStatus] = useState<CliStatus>({ available: false, checking: true });
  const [boards, setBoards] = useState<BoardInfo[]>([]);
  const [isLoadingBoards, setIsLoadingBoards] = useState(false);
  const [boardsError, setBoardsError] = useState<string | null>(null);
  const [ports, setPorts] = useState<SerialPortInfo[]>([]);
  const [cores, setCores] = useState<InstalledCore[]>([]);
  const [libraries, setLibraries] = useState<InstalledLibrary[]>([]);

  const [project, setProject] = useState<ProjectInfo | null>(null);
  const [selectedFqbn, setSelectedFqbn] = useState('arduino:avr:uno');
  const [selectedPort, setSelectedPort] = useState('');

  const [tabs, setTabs] = useState<OpenTab[]>([]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [cursor, setCursor] = useState({ line: 1, column: 1 });

  const [editorSettings, setEditorSettings] = useState<EditorSettings>(loadEditorSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isLiveChecking, setIsLiveChecking] = useState(false);
  const liveCheckInFlight = useRef(false);
  const liveCheckNeedsRerun = useRef(false);
  const [liveCheckRevision, setLiveCheckRevision] = useState(0);
  const [insertIncludeRequest, setInsertIncludeRequest] = useState<{
    header: string;
    nonce: number;
  } | null>(null);
  const [compilerDiagnostics, setCompilerDiagnostics] = useState<CompilerDiagnostic[]>([]);
  const [flash, setFlash] = useState<MemorySection | undefined>();
  const [ram, setRam] = useState<MemorySection | undefined>();

  const [isCompiling, setIsCompiling] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [bottomTab, setBottomTab] = useState<BottomTab>('problems');
  const [bottomHeight, setBottomHeight] = useState(230);
  const [outputLog, setOutputLog] = useState('');

  const [serialConnected, setSerialConnected] = useState(false);
  const [serialLines, setSerialLines] = useState<Array<{ line: string; timestamp: number }>>([]);

  const [modalMode, setModalMode] = useState<'project' | 'file' | 'module' | null>(null);
  const initialLoadStarted = useRef(false);
  const boardLoadStarted = useRef(false);
  const [jumpRequest, setJumpRequest] = useState<{
    path: string;
    line: number;
    column: number;
    nonce: number;
  } | null>(null);

  const openFile = useCallback(
    async (filePath: string) => {
      const existing = tabs.find((t) => t.path === filePath);
      if (existing) {
        setActivePath(filePath);
        return;
      }
      const content = await window.avride.readFile(filePath);
      const name = filePath.split(/[/\\]/).pop() || filePath;
      setTabs((prev) => [...prev, { path: filePath, name, content, dirty: false }]);
      setActivePath(filePath);
    },
    [tabs]
  );

  const confirmDiscardUnsavedChanges = useCallback(() => {
    if (!tabs.some((tab) => tab.dirty && !tab.readOnly)) return true;
    return window.confirm('You have unsaved changes. Discard them and continue?');
  }, [tabs]);

  const loadProject = useCallback(async (proj: ProjectInfo) => {
    setProject(proj);
    setCompilerDiagnostics([]);
    setFlash(undefined);
    setRam(undefined);
    if (proj.fqbn) {
      setSelectedFqbn(proj.fqbn);
    }

    const mainFile = proj.files.find((f) => f.isMainIno) || proj.files[0];
    if (mainFile) {
      const content = await window.avride.readFile(mainFile.path);
      setTabs([{ path: mainFile.path, name: mainFile.name, content, dirty: false }]);
      setActivePath(mainFile.path);
    } else {
      setTabs([]);
      setActivePath(null);
    }
  }, []);

  const refreshPorts = useCallback(async () => {
    const found = await window.avride.listPorts();
    setPorts(found);
    setSelectedPort((prev) => {
      if (prev && found.some((p) => p.path === prev)) return prev;
      const auto = found.find((p) => p.fqbn) || found[0];
      return auto ? auto.path : '';
    });
  }, []);

  const loadBoards = useCallback(async () => {
    if (boardLoadStarted.current) return;
    boardLoadStarted.current = true;
    setBoardsError(null);
    setIsLoadingBoards(true);
    try {
      setBoards(await window.avride.listAllBoards());
    } catch (error) {
      boardLoadStarted.current = false;
      const message = getErrorMessage(error);
      setBoardsError(message);
      setOutputLog((prev) => prev + `\n✕ Failed to list boards: ${message}\n`);
    } finally {
      setIsLoadingBoards(false);
    }
  }, []);

  // Initial bootstrap
  useEffect(() => {
    if (initialLoadStarted.current) return;
    initialLoadStarted.current = true;

    void (async () => {
      try {
        const starter = await window.avride.initStarterProject();
        await loadProject(starter);
      } catch (error) {
        setBottomTab('output');
        setOutputLog(`✕ Failed to open the starter project: ${getErrorMessage(error)}\n`);
      }
    })();

    void (async () => {
      try {
        const status = await window.avride.getCliStatus();
        setCliStatus({ ...status, checking: false });
        if (!status.available) return;

        try {
          setCores(await window.avride.listCores());
        } catch (error) {
          setOutputLog((prev) => prev + `\n✕ Failed to list board platforms: ${getErrorMessage(error)}\n`);
        }
        try {
          setLibraries(await window.avride.listLibraries());
        } catch (error) {
          setOutputLog((prev) => prev + `\n✕ Failed to list libraries: ${getErrorMessage(error)}\n`);
        }
        try {
          await refreshPorts();
        } catch (error) {
          setOutputLog((prev) => prev + `\n✕ Failed to list serial ports: ${getErrorMessage(error)}\n`);
        }
      } catch (error) {
        setCliStatus({ available: false, checking: false, error: getErrorMessage(error) });
        setOutputLog((prev) => prev + `\n✕ Failed to check Arduino CLI: ${getErrorMessage(error)}\n`);
      }
    })();
  }, [loadProject, refreshPorts]);

  // Re-index installed & built-in core libraries whenever board changes
  useEffect(() => {
    void window.avride
      .indexLibraries(selectedFqbn)
      .then(setIndexedLibraries)
      .catch((error: unknown) => {
        const message = getErrorMessage(error);
        console.error('Failed to index Arduino libraries:', error);
        setOutputLog((prev) => prev + `\n✕ Failed to index Arduino libraries: ${message}\n`);
      });
  }, [selectedFqbn]);

  // Subscribe to IPC streams
  useEffect(() => {
    const unsubCli = window.avride.onCliOutput(({ text }) => {
      setOutputLog((prev) => prev + text);
    });
    const unsubSerialData = window.avride.onSerialData((entry) => {
      setSerialLines((prev) => [...prev.slice(-999), entry]);
    });
    const unsubSerialStatus = window.avride.onSerialStatus(({ connected }) => {
      setSerialConnected(connected);
    });
    const unsubSerialErr = window.avride.onSerialError(({ message }) => {
      setSerialLines((prev) => [
        ...prev,
        { line: `[Serial Error] ${message}`, timestamp: Date.now() },
      ]);
    });

    return () => {
      unsubCli();
      unsubSerialData();
      unsubSerialStatus();
      unsubSerialErr();
    };
  }, []);

  useEffect(() => {
    window.avride.setUnsavedChanges(tabs.some((tab) => tab.dirty && !tab.readOnly));
  }, [tabs]);

  const saveFile = useCallback(async (filePath: string) => {
    const target = tabs.find((tab) => tab.path === filePath);
    if (!target || target.readOnly) return;
    try {
      await window.avride.writeFile(filePath, target.content);
      setTabs((prev) =>
        prev.map((tab) =>
          tab.path === filePath && tab.content === target.content ? { ...tab, dirty: false } : tab
        )
      );
    } catch (error) {
      setBottomTab('output');
      setOutputLog(`✕ Failed to save ${target.name}: ${getErrorMessage(error)}\n`);
    }
  }, [tabs]);

  const saveAllDirty = useCallback(async () => {
    for (const tab of tabs) {
      if (tab.dirty && !tab.readOnly) {
        await window.avride.writeFile(tab.path, tab.content);
        setTabs((prev) =>
          prev.map((current) =>
            current.path === tab.path && current.content === tab.content
              ? { ...current, dirty: false }
              : current
          )
        );
      }
    }
  }, [tabs]);

  const handleVerify = useCallback(async () => {
    if (!project || isCompiling || isUploading) return;
    setIsCompiling(true);
    setBottomTab('output');
    setOutputLog(`> Compiling ${project.name} for ${selectedFqbn}...\n`);

    try {
      await saveAllDirty();
      const res = await window.avride.compile(
        project.rootPath,
        selectedFqbn,
        editorSettings.compilerWarningsAll
      );
      setCompilerDiagnostics(res.diagnostics);
      setFlash(res.flash);
      setRam(res.ram);

      const summary = res.success
        ? `\n✓ Compile succeeded in ${(res.durationMs / 1000).toFixed(2)}s\n`
        : `\n✕ Compile failed in ${(res.durationMs / 1000).toFixed(2)}s\n`;
      setOutputLog((prev) => prev + (res.stdout || '') + (res.stderr || '') + summary);

      if (!res.success || res.diagnostics.length > 0) {
        setBottomTab('problems');
      }
    } catch (error) {
      setOutputLog((prev) => prev + `\n✕ Compile aborted: ${getErrorMessage(error)}\n`);
    } finally {
      setIsCompiling(false);
    }
  }, [project, isCompiling, isUploading, saveAllDirty, selectedFqbn, editorSettings.compilerWarningsAll]);

  const handleUpload = useCallback(async () => {
    if (!project || !selectedPort || isCompiling || isUploading) return;
    setIsUploading(true);
    setBottomTab('output');
    setOutputLog(`> Compiling & Uploading ${project.name} to ${selectedPort} (${selectedFqbn})...\n`);

    try {
      await saveAllDirty();
      const compileRes = await window.avride.compile(
        project.rootPath,
        selectedFqbn,
        editorSettings.compilerWarningsAll
      );
      setCompilerDiagnostics(compileRes.diagnostics);
      setFlash(compileRes.flash);
      setRam(compileRes.ram);

      if (!compileRes.success) {
        setOutputLog(
          (prev) => prev + (compileRes.stderr || '') + '\n✕ Upload aborted due to compile errors.\n'
        );
        setBottomTab('problems');
        return;
      }

      const upRes = await window.avride.upload(project.rootPath, selectedFqbn, selectedPort);
      const summary = upRes.success
        ? `\n✓ Upload complete in ${(upRes.durationMs / 1000).toFixed(2)}s\n`
        : `\n✕ Upload failed in ${(upRes.durationMs / 1000).toFixed(2)}s\n`;
      setOutputLog((prev) => prev + (upRes.stdout || '') + (upRes.stderr || '') + summary);
    } catch (error) {
      setOutputLog((prev) => prev + `\n✕ Upload aborted: ${getErrorMessage(error)}\n`);
    } finally {
      setIsUploading(false);
    }
  }, [
    project,
    selectedPort,
    isCompiling,
    isUploading,
    saveAllDirty,
    selectedFqbn,
    editorSettings.compilerWarningsAll,
  ]);

  // Global keyboard shortcuts (Cmd/Ctrl+B = Verify, Cmd/Ctrl+U = Upload)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = isMac ? e.metaKey : e.ctrlKey;
      if (!mod) return;
      if (e.key.toLowerCase() === 'b') {
        e.preventDefault();
        handleVerify();
      } else if (e.key.toLowerCase() === 'u') {
        e.preventDefault();
        handleUpload();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMac, handleVerify, handleUpload]);

  // Persist settings to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('avride.editorSettings', JSON.stringify(editorSettings));
    } catch {
      // ignore
    }
  }, [editorSettings]);

  // Debounced live error checking (real arduino-cli compiler in background mirror dir)
  useEffect(() => {
    if (!editorSettings.liveErrorCheck || !project || !cliStatus.available) return;
    if (isCompiling || isUploading) return;
    const codeTabs = tabs.filter((t) => !t.readOnly && /\.(ino|cpp|c|cc|h|hpp)$/i.test(t.path));
    if (!codeTabs.some((tab) => tab.dirty)) return;
    if (liveCheckInFlight.current) {
      liveCheckNeedsRerun.current = true;
      return;
    }

    const timer = window.setTimeout(async () => {
      if (liveCheckInFlight.current) {
        liveCheckNeedsRerun.current = true;
        return;
      }
      liveCheckInFlight.current = true;
      setIsLiveChecking(true);
      try {
        const unsavedFiles = codeTabs.map((t) => {
          const match = project.files.find((f) => f.path === t.path);
          return {
            relativePath: match ? match.relativePath : t.name,
            content: t.content,
          };
        });
        const res = await window.avride.liveCheck(
          project.rootPath,
          project.name,
          unsavedFiles,
          selectedFqbn,
          editorSettings.compilerWarningsAll
        );
        if (!res.cancelled) {
          setCompilerDiagnostics(res.diagnostics);
          if (res.flash) setFlash(res.flash);
          if (res.ram) setRam(res.ram);
        }
      } catch (error) {
        setOutputLog((prev) => prev + `\n✕ Live check failed: ${getErrorMessage(error)}\n`);
      } finally {
        liveCheckInFlight.current = false;
        setIsLiveChecking(false);
        if (liveCheckNeedsRerun.current) {
          liveCheckNeedsRerun.current = false;
          setLiveCheckRevision((revision) => revision + 1);
        }
      }
    }, editorSettings.liveCheckDelayMs);

    return () => window.clearTimeout(timer);
  }, [
    tabs,
    project,
    selectedFqbn,
    editorSettings.liveErrorCheck,
    editorSettings.liveCheckDelayMs,
    editorSettings.compilerWarningsAll,
    cliStatus.available,
    isCompiling,
    isUploading,
    liveCheckRevision,
  ]);

  const handleSelectFqbn = async (fqbn: string) => {
    setSelectedFqbn(fqbn);
    if (project) {
      await window.avride.saveProjectFqbn(project.rootPath, fqbn);
    }
  };

  const handleInspectPreprocessed = async () => {
    if (!project) return;
    let res = await window.avride.getPreprocessedCpp(project.rootPath);
    if (!res.found) {
      await handleVerify();
      res = await window.avride.getPreprocessedCpp(project.rootPath);
    }
    if (res.found && res.path && res.content !== undefined) {
      const virtualPath = res.path;
      const name = `${project.name}.ino.cpp (Generated)`;
      setTabs((prev) => {
        const exists = prev.some((t) => t.path === virtualPath);
        if (exists) {
          return prev.map((t) => (t.path === virtualPath ? { ...t, content: res.content! } : t));
        }
        return [...prev, { path: virtualPath, name, content: res.content!, dirty: false, readOnly: true }];
      });
      setActivePath(virtualPath);
    }
  };

  const allProblems = compilerDiagnostics;

  const diagnosticsByFile = useMemo(() => {
    const map: Record<string, CompilerDiagnostic[]> = {};
    for (const diag of allProblems) {
      const key = diag.file;
      if (!map[key]) map[key] = [];
      map[key].push(diag);
    }
    return map;
  }, [allProblems]);

  const handleJumpToProblem = async (diag: CompilerDiagnostic) => {
    if (!diag.file) return;
    try {
      await openFile(diag.file);
    } catch (error) {
      setBottomTab('output');
      setOutputLog(`✕ Cannot open ${diag.file}: ${getErrorMessage(error)}\n`);
      return;
    }
    setJumpRequest({
      path: diag.file,
      line: diag.line,
      column: diag.column,
      nonce: Date.now(),
    });
  };

  return (
    <div className="app-shell">
      <TitleBar
        isMac={isMac}
        boards={boards}
        isLoadingBoards={isLoadingBoards}
        boardsError={boardsError}
        onOpenBoards={loadBoards}
        selectedFqbn={selectedFqbn}
        onSelectFqbn={handleSelectFqbn}
        ports={ports}
        selectedPort={selectedPort}
        onSelectPort={setSelectedPort}
        onRefreshPorts={refreshPorts}
        isCompiling={isCompiling}
        isUploading={isUploading}
        onVerify={handleVerify}
        onUpload={handleUpload}
        onNewProject={() => setModalMode('project')}
        onOpenFolder={async () => {
          if (!confirmDiscardUnsavedChanges()) return;
          const opened = await window.avride.openProjectDialog();
          if (opened) await loadProject(opened);
        }}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <div className="workspace">
        <Sidebar
          project={project}
          activeFilePath={activePath}
          onSelectFile={openFile}
          onDeleteFile={async (filePath, fileName) => {
            if (!project || !window.confirm(`Delete "${fileName}"?`)) return;
            await window.avride.deleteFile(filePath);
            setTabs((prev) => {
              const next = prev.filter((t) => t.path !== filePath);
              if (activePath === filePath) {
                setActivePath(next[next.length - 1]?.path || null);
              }
              return next;
            });
            const refreshed = await window.avride.scanProject(project.rootPath);
            setProject(refreshed);
          }}
          onNewFile={() => setModalMode('file')}
          onNewModule={() => setModalMode('module')}
          cores={cores}
          onInstallCore={async (coreId) => {
            setBottomTab('output');
            setOutputLog(`> Installing board platform "${coreId}"...\n`);
            try {
              const result = await window.avride.installCore(coreId);
              setOutputLog((prev) => prev + (result.stdout || '') + (result.stderr || ''));
              if (!result.success) {
                throw new Error(result.stderr.trim() || `Failed to install "${coreId}"`);
              }
              const [coreList, allBoards] = await Promise.all([
                window.avride.listCores(),
                window.avride.listAllBoards(),
              ]);
              setCores(coreList);
              setBoards(allBoards);
              setOutputLog((prev) => prev + `\n✓ Installed "${coreId}"\n`);
            } catch (error) {
              const message = getErrorMessage(error);
              setOutputLog((prev) => prev + `\n✕ Failed to install "${coreId}": ${message}\n`);
              throw new Error(message);
            }
          }}
          libraries={libraries}
          onInstallLibrary={async (name, version) => {
            setBottomTab('output');
            setOutputLog(`> Installing library "${name}"${version ? `@${version}` : ''}...\n`);
            try {
              const res = await window.avride.installLibrary(name, version);
              setOutputLog((prev) => prev + (res.stdout || '') + (res.stderr || ''));
              if (res.success) {
                setOutputLog((prev) => prev + `\n✓ Installed "${name}"\n`);
              }
            } finally {
              const [libs, idx] = await Promise.all([
                window.avride.listLibraries(),
                window.avride.indexLibraries(selectedFqbn),
              ]);
              setLibraries(libs);
              setIndexedLibraries(idx);
            }
          }}
          onUninstallLibrary={async (name) => {
            setBottomTab('output');
            setOutputLog(`> Uninstalling library "${name}"...\n`);
            try {
              const res = await window.avride.uninstallLibrary(name);
              setOutputLog((prev) => prev + (res.stdout || '') + (res.stderr || ''));
              if (res.success) {
                setOutputLog((prev) => prev + `\n✓ Uninstalled "${name}"\n`);
              }
            } finally {
              const [libs, idx] = await Promise.all([
                window.avride.listLibraries(),
                window.avride.indexLibraries(selectedFqbn),
              ]);
              setLibraries(libs);
              setIndexedLibraries(idx);
            }
          }}
          onRefreshLibraries={async () => {
            const libs = await window.avride.listLibraries();
            setLibraries(libs);
          }}
          onUpdateLibraryIndex={async () => {
            setBottomTab('output');
            setOutputLog('> Updating Arduino Library Registry index...\n');
            const res = await window.avride.updateLibraryIndex();
            setOutputLog(
              (prev) =>
                prev +
                (res.stdout || '') +
                (res.stderr || '') +
                (res.success ? '\n✓ Library index updated.\n' : '\n✕ Failed to update index.\n')
            );
          }}
          onInsertInclude={(header) =>
            setInsertIncludeRequest({ header, nonce: Date.now() })
          }
        />

        <div className="center-col">
          <EditorPane
            tabs={tabs}
            activePath={activePath}
            onSelectTab={setActivePath}
            onCloseTab={(pathToClose) => {
              const target = tabs.find((tab) => tab.path === pathToClose);
              if (
                target?.dirty &&
                !target.readOnly &&
                !window.confirm(`Discard unsaved changes in "${target.name}"?`)
              ) {
                return;
              }
              setTabs((prev) => {
                const next = prev.filter((t) => t.path !== pathToClose);
                if (activePath === pathToClose) {
                  setActivePath(next[next.length - 1]?.path || null);
                }
                return next;
              });
            }}
            onChangeContent={(filePath, content) => {
              setTabs((prev) =>
                prev.map((t) =>
                  t.path === filePath && !t.readOnly ? { ...t, content, dirty: true } : t
                )
              );
            }}
            onSaveFile={saveFile}
            onCursorChange={setCursor}
            diagnosticsByFile={diagnosticsByFile}
            jumpRequest={jumpRequest}
            insertIncludeRequest={insertIncludeRequest}
            editorSettings={editorSettings}
            onInspectPreprocessed={handleInspectPreprocessed}
          />

          <div
            className="resize-handle"
            onMouseDown={(e) => {
              e.preventDefault();
              const startY = e.clientY;
              const startH = bottomHeight;
              const onMove = (ev: MouseEvent) => {
                const delta = startY - ev.clientY;
                setBottomHeight(Math.max(110, Math.min(520, startH + delta)));
              };
              const onUp = () => {
                window.removeEventListener('mousemove', onMove);
                window.removeEventListener('mouseup', onUp);
              };
              window.addEventListener('mousemove', onMove);
              window.addEventListener('mouseup', onUp);
            }}
          />

          <BottomPanel
            height={bottomHeight}
            activeTab={bottomTab}
            onChangeTab={setBottomTab}
            problems={allProblems}
            onJumpToProblem={handleJumpToProblem}
            outputLog={outputLog}
            onClearOutput={() => setOutputLog('')}
            selectedPort={selectedPort}
            serialConnected={serialConnected}
            serialLines={serialLines}
            onClearSerial={() => setSerialLines([])}
            onConnectSerial={async (baud) => {
              if (!selectedPort) return;
              const res = await window.avride.serialConnect(selectedPort, baud);
              if (!res.success) {
                setSerialLines((prev) => [
                  ...prev,
                  { line: `[Connect failed] ${res.error}`, timestamp: Date.now() },
                ]);
              }
            }}
            onDisconnectSerial={() => window.avride.serialDisconnect()}
            onSendSerial={(data) => window.avride.serialSend(data)}
            onResetSerial={() => window.avride.serialReset()}
          />
        </div>
      </div>

      <StatusBar
        cliStatus={cliStatus}
        flash={flash}
        ram={ram}
        cursor={cursor}
        selectedFqbn={selectedFqbn}
        problemCount={allProblems.length}
        isLiveChecking={isLiveChecking}
        onOpenProblems={() => setBottomTab('problems')}
      />

      {settingsOpen && (
        <SettingsModal
          editorSettings={editorSettings}
          onChangeEditorSettings={setEditorSettings}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {modalMode && (
        <NewProjectModal
          mode={modalMode}
          onClose={() => setModalMode(null)}
          onCreateProject={async (name, template) => {
            if (!confirmDiscardUnsavedChanges()) return false;
            const proj = await window.avride.createProject(name, template, selectedFqbn);
            await loadProject(proj);
            return true;
          }}
          onCreateFile={async (fileName) => {
            if (!project) return;
            const createdPath = await window.avride.createFile(project.rootPath, fileName, '');
            const refreshed = await window.avride.scanProject(project.rootPath);
            setProject(refreshed);
            await openFile(createdPath);
          }}
          onCreateModule={async (moduleName) => {
            if (!project) return;
            const [hppPath] = await window.avride.createModule(project.rootPath, moduleName);
            const refreshed = await window.avride.scanProject(project.rootPath);
            setProject(refreshed);
            await openFile(hppPath);
          }}
        />
      )}
    </div>
  );
};
