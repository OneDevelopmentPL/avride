import React, { useEffect, useRef } from 'react';
import * as monaco from 'monaco-editor';
import { Code2, Save, Sparkles, X } from 'lucide-react';
import type { CompilerDiagnostic, EditorSettings } from '../types/ide';
import {
  diagnosticsToMarkers,
  getMonacoLanguageForFile,
  initMonacoArduino,
} from '../utils/monacoArduino';

export interface OpenTab {
  path: string;
  name: string;
  content: string;
  dirty: boolean;
  readOnly?: boolean;
}

interface EditorPaneProps {
  tabs: OpenTab[];
  activePath: string | null;
  onSelectTab: (path: string) => void;
  onCloseTab: (path: string) => void;
  onChangeContent: (path: string, content: string) => void;
  onSaveFile: (path: string) => void;
  onCursorChange: (pos: { line: number; column: number }) => void;
  diagnosticsByFile: Record<string, CompilerDiagnostic[]>;
  jumpRequest: { path: string; line: number; column: number; nonce: number } | null;
  insertIncludeRequest: { header: string; nonce: number } | null;
  editorSettings: EditorSettings;
  onInspectPreprocessed: () => void;
}

export const EditorPane: React.FC<EditorPaneProps> = ({
  tabs,
  activePath,
  onSelectTab,
  onCloseTab,
  onChangeContent,
  onSaveFile,
  onCursorChange,
  diagnosticsByFile,
  jumpRequest,
  insertIncludeRequest,
  editorSettings,
  onInspectPreprocessed,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const modelsRef = useRef<Map<string, monaco.editor.ITextModel>>(new Map());
  const activePathRef = useRef<string | null>(activePath);
  const onChangeRef = useRef(onChangeContent);
  const onSaveRef = useRef(onSaveFile);
  const onCursorRef = useRef(onCursorChange);

  activePathRef.current = activePath;
  onChangeRef.current = onChangeContent;
  onSaveRef.current = onSaveFile;
  onCursorRef.current = onCursorChange;

  // Initialize Monaco Editor once
  useEffect(() => {
    initMonacoArduino();
    if (!containerRef.current) return;

    const editor = monaco.editor.create(containerRef.current, {
      theme: 'avride-dark',
      automaticLayout: true,
      fontSize: 13.5,
      lineHeight: 21,
      fontFamily: "'JetBrains Mono', 'SF Mono', 'Cascadia Code', Consolas, monospace",
      fontLigatures: true,
      minimap: { enabled: false }, // Lighter & cleaner for embedded files
      scrollBeyondLastLine: false,
      tabSize: 2,
      insertSpaces: true,
      renderWhitespace: 'selection',
      smoothScrolling: true,
      cursorSmoothCaretAnimation: 'on',
      bracketPairColorization: { enabled: true },
      padding: { top: 10 },
      quickSuggestions: { other: true, comments: false, strings: false },
      suggestOnTriggerCharacters: true,
      acceptSuggestionOnEnter: 'on',
      tabCompletion: 'on',
      parameterHints: { enabled: true },
      wordBasedSuggestions: 'allDocuments',
    });

    editorRef.current = editor;

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      if (activePathRef.current) {
        onSaveRef.current(activePathRef.current);
      }
    });

    const cursorDisp = editor.onDidChangeCursorPosition((e) => {
      onCursorRef.current({
        line: e.position.lineNumber,
        column: e.position.column,
      });
    });

    return () => {
      cursorDisp.dispose();
      editor.dispose();
      for (const model of modelsRef.current.values()) {
        model.dispose();
      }
      modelsRef.current.clear();
    };
  }, []);

  // Sync open tabs -> Monaco models
  useEffect(() => {
    const models = modelsRef.current;
    const openPaths = new Set(tabs.map((t) => t.path));

    // Dispose closed models
    for (const [p, model] of models.entries()) {
      if (!openPaths.has(p)) {
        model.dispose();
        models.delete(p);
      }
    }

    // Create missing models or update read-only virtual models
    for (const tab of tabs) {
      let model = models.get(tab.path);
      if (!model) {
        const uri = monaco.Uri.file(tab.path);
        const existing = monaco.editor.getModel(uri);
        model =
          existing ||
          monaco.editor.createModel(tab.content, getMonacoLanguageForFile(tab.path), uri);
        model.onDidChangeContent(() => {
          const val = model!.getValue();
          onChangeRef.current(tab.path, val);
        });
        models.set(tab.path, model);
      } else if (tab.readOnly && model.getValue() !== tab.content) {
        model.setValue(tab.content);
      }
    }
  }, [tabs]);

  // Switch active model when activePath changes
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (!activePath) {
      editor.setModel(null);
      return;
    }
    const model = modelsRef.current.get(activePath);
    if (model && editor.getModel() !== model) {
      editor.setModel(model);
    }
    const tab = tabs.find((t) => t.path === activePath);
    editor.updateOptions({ readOnly: Boolean(tab?.readOnly) });
  }, [activePath, tabs]);

  // Update markers for diagnostics
  useEffect(() => {
    for (const [filePath, model] of modelsRef.current.entries()) {
      const diags = diagnosticsByFile[filePath] || [];
      monaco.editor.setModelMarkers(model, 'avride', diagnosticsToMarkers(diags));
    }
  }, [diagnosticsByFile, tabs]);

  // Apply editor effect settings live
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.updateOptions({
      smoothScrolling: editorSettings.smoothScrolling,
      cursorSmoothCaretAnimation: editorSettings.cursorSmoothCaretAnimation ? 'on' : 'off',
      bracketPairColorization: { enabled: editorSettings.bracketPairColorization },
      fontLigatures: editorSettings.fontLigatures,
      minimap: { enabled: editorSettings.minimap },
      wordWrap: editorSettings.wordWrap ? 'on' : 'off',
    });
  }, [editorSettings]);

  // Handle #include insertion from Library Manager
  useEffect(() => {
    if (!insertIncludeRequest || !activePath) return;
    const model = modelsRef.current.get(activePath);
    if (!model) return;
    const includeLine = `#include <${insertIncludeRequest.header}>`;
    const currentText = model.getValue();
    if (currentText.includes(includeLine)) return;
    model.pushEditOperations(
      [],
      [
        {
          range: new monaco.Range(1, 1, 1, 1),
          text: `${includeLine}\n`,
        },
      ],
      () => null
    );
  }, [insertIncludeRequest, activePath]);

  // Handle jump-to-line requests
  useEffect(() => {
    if (!jumpRequest || !editorRef.current) return;
    if (jumpRequest.path !== activePath) return;
    const editor = editorRef.current;
    editor.revealLineInCenter(jumpRequest.line);
    editor.setPosition({
      lineNumber: jumpRequest.line,
      column: Math.max(1, jumpRequest.column),
    });
    editor.focus();
  }, [jumpRequest, activePath]);

  const handleFormat = () => {
    editorRef.current?.getAction('editor.action.formatDocument')?.run();
  };

  const activeTab = tabs.find((t) => t.path === activePath);

  return (
    <section className="editor-pane">
      <div className="editor-tabs">
        <div className="editor-tabs-list">
          {tabs.map((tab) => (
            <div
              key={tab.path}
              className={`editor-tab ${tab.path === activePath ? 'active' : ''}`}
              onClick={() => onSelectTab(tab.path)}
              title={tab.path}
            >
              <span>{tab.name}</span>
              {tab.dirty && <span className="dirty-dot" title="Unsaved changes" />}
              <span
                className="tab-close"
                onClick={(e) => {
                  e.stopPropagation();
                  onCloseTab(tab.path);
                }}
              >
                <X size={12} />
              </span>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          {activeTab && !activeTab.readOnly && (
            <>
              <button
                className="btn"
                style={{ height: 24, fontSize: 11, padding: '0 8px' }}
                onClick={handleFormat}
                title="Format Code"
              >
                <Sparkles size={12} />
                <span>Format</span>
              </button>
              <button
                className="btn"
                style={{ height: 24, fontSize: 11, padding: '0 8px' }}
                onClick={() => onSaveFile(activeTab.path)}
                title="Save File"
              >
                <Save size={12} />
                <span>Save</span>
              </button>
            </>
          )}
          <button
            className="btn"
            style={{ height: 24, fontSize: 11, padding: '0 8px' }}
            onClick={onInspectPreprocessed}
            title="Inspect the real C++ (.ino.cpp) generated by arduino-cli after compiling"
          >
            <Code2 size={12} />
            <span>Inspect .ino → .cpp</span>
          </button>
        </div>
      </div>

      <div className="monaco-host" ref={containerRef}>
        {tabs.length === 0 && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#64748b',
              fontSize: 13,
              pointerEvents: 'none',
            }}
          >
            Select a file from the explorer to start coding.
          </div>
        )}
      </div>
    </section>
  );
};
