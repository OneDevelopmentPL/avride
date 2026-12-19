import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Info,
  Lightbulb,
  Plug,
  RotateCcw,
  Send,
  Terminal,
  Trash2,
  Unplug,
} from 'lucide-react';
import type { CompilerDiagnostic } from '../types/ide';

export type BottomTab = 'problems' | 'output' | 'serial' | 'plotter';

interface SerialLine {
  line: string;
  timestamp: number;
}

interface BottomPanelProps {
  height: number;
  activeTab: BottomTab;
  onChangeTab: (tab: BottomTab) => void;
  problems: CompilerDiagnostic[];
  onJumpToProblem: (diag: CompilerDiagnostic) => void;
  outputLog: string;
  onClearOutput: () => void;
  selectedPort: string;
  serialConnected: boolean;
  serialLines: SerialLine[];
  onClearSerial: () => void;
  onConnectSerial: (baudRate: number) => void;
  onDisconnectSerial: () => void;
  onSendSerial: (data: string) => void;
  onResetSerial: () => void;
}

const BAUD_RATES = [9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600];
const PLOT_COLORS = ['#38bdf8', '#22c55e', '#f59e0b', '#f472b6', '#a78bfa'];

function parseNumericChannels(line: string): number[] | null {
  const parts = line
    .trim()
    .split(/[\s,;]+/)
    .map((token) => {
      const colonIdx = token.indexOf(':');
      const raw = colonIdx >= 0 ? token.slice(colonIdx + 1) : token;
      return Number(raw);
    })
    .filter((n) => Number.isFinite(n));
  return parts.length > 0 ? parts : null;
}

export const BottomPanel: React.FC<BottomPanelProps> = ({
  height,
  activeTab,
  onChangeTab,
  problems,
  onJumpToProblem,
  outputLog,
  onClearOutput,
  selectedPort,
  serialConnected,
  serialLines,
  onClearSerial,
  onConnectSerial,
  onDisconnectSerial,
  onSendSerial,
  onResetSerial,
}) => {
  const [baudRate, setBaudRate] = useState<number>(() => {
    const saved = Number(localStorage.getItem('avride.baudRate'));
    return BAUD_RATES.includes(saved) ? saved : 115200;
  });
  const [lineEnding, setLineEnding] = useState<'nl' | 'cr' | 'nlcr' | 'none'>('nl');
  const [serialInput, setSerialInput] = useState('');
  const [showTimestamps, setShowTimestamps] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);

  const outputEndRef = useRef<HTMLDivElement | null>(null);
  const serialEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (activeTab === 'output') {
      outputEndRef.current?.scrollIntoView({ behavior: 'auto' });
    }
  }, [outputLog, activeTab]);

  useEffect(() => {
    if (activeTab === 'serial' && autoScroll) {
      serialEndRef.current?.scrollIntoView({ behavior: 'auto' });
    }
  }, [serialLines, activeTab, autoScroll]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!serialConnected) return;
    const suffix =
      lineEnding === 'nl'
        ? '\n'
        : lineEnding === 'cr'
        ? '\r'
        : lineEnding === 'nlcr'
        ? '\r\n'
        : '';
    onSendSerial(serialInput + suffix);
    setSerialInput('');
  };

  // Compute SVG paths for Serial Plotter (last 120 samples)
  const plotData = useMemo(() => {
    const samples: number[][] = [];
    for (const entry of serialLines.slice(-120)) {
      const nums = parseNumericChannels(entry.line);
      if (nums) samples.push(nums);
    }
    if (samples.length < 2) return null;

    const channelCount = Math.min(5, Math.max(...samples.map((s) => s.length)));
    let minVal = Infinity;
    let maxVal = -Infinity;
    for (const s of samples) {
      for (let i = 0; i < channelCount; i++) {
        if (s[i] !== undefined) {
          if (s[i] < minVal) minVal = s[i];
          if (s[i] > maxVal) maxVal = s[i];
        }
      }
    }
    if (minVal === maxVal) {
      minVal -= 1;
      maxVal += 1;
    }

    const width = 800;
    const height = 140;
    const paths: string[] = [];

    for (let ch = 0; ch < channelCount; ch++) {
      const pts: string[] = [];
      samples.forEach((s, idx) => {
        if (s[ch] === undefined) return;
        const x = (idx / (samples.length - 1)) * width;
        const y = height - ((s[ch] - minVal) / (maxVal - minVal)) * (height - 16) - 8;
        pts.push(`${pts.length === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
      });
      paths.push(pts.join(' '));
    }

    return { paths, minVal, maxVal, width, height };
  }, [serialLines]);

  const errorCount = problems.filter((p) => p.severity === 'error').length;
  const warnCount = problems.filter((p) => p.severity !== 'error').length;

  return (
    <section className="bottom-panel" style={{ height }}>
      <div className="bottom-header">
        <div className="bottom-tabs">
          <button
            className={`bottom-tab ${activeTab === 'problems' ? 'active' : ''}`}
            onClick={() => onChangeTab('problems')}
          >
            <AlertTriangle size={13} />
            <span>Problems</span>
            {(errorCount > 0 || warnCount > 0) && (
              <span className="badge" style={{ marginLeft: 2 }}>
                {errorCount > 0 ? `${errorCount}E ` : ''}
                {warnCount}W
              </span>
            )}
          </button>

          <button
            className={`bottom-tab ${activeTab === 'output' ? 'active' : ''}`}
            onClick={() => onChangeTab('output')}
          >
            <Terminal size={13} />
            <span>Compiler Output</span>
          </button>

          <button
            className={`bottom-tab ${activeTab === 'serial' ? 'active' : ''}`}
            onClick={() => onChangeTab('serial')}
          >
            <Plug size={13} />
            <span>Serial Monitor</span>
            {serialConnected && (
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  background: '#22c55e',
                }}
              />
            )}
          </button>

          <button
            className={`bottom-tab ${activeTab === 'plotter' ? 'active' : ''}`}
            onClick={() => onChangeTab('plotter')}
          >
            <Activity size={13} />
            <span>Serial Plotter</span>
          </button>
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          {activeTab === 'output' && (
            <button className="btn" style={{ height: 24, fontSize: 11 }} onClick={onClearOutput}>
              <Trash2 size={12} />
              <span>Clear</span>
            </button>
          )}
          {(activeTab === 'serial' || activeTab === 'plotter') && (
            <button className="btn" style={{ height: 24, fontSize: 11 }} onClick={onClearSerial}>
              <Trash2 size={12} />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      <div className="bottom-body">
        {activeTab === 'problems' && (
          <div>
            {problems.length === 0 ? (
              <div style={{ color: '#64748b', fontFamily: 'var(--font-sans)' }}>
                No compiler errors or warnings.
              </div>
            ) : (
              problems.map((p, idx) => {
                const fileName = p.file.split(/[/\\]/).pop() || p.file;
                return (
                  <div
                    key={`${p.file}:${p.line}:${idx}`}
                    className="problem-row"
                    onClick={() => onJumpToProblem(p)}
                  >
                    {p.severity === 'error' ? (
                      <AlertCircle size={14} color="#ef4444" style={{ flexShrink: 0, marginTop: 2 }} />
                    ) : p.severity === 'warning' ? (
                      <AlertTriangle size={14} color="#f59e0b" style={{ flexShrink: 0, marginTop: 2 }} />
                    ) : p.severity === 'hint' ? (
                      <Lightbulb size={14} color="#38bdf8" style={{ flexShrink: 0, marginTop: 2 }} />
                    ) : (
                      <Info size={14} color="#94a3b8" style={{ flexShrink: 0, marginTop: 2 }} />
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ color: '#e2e8f0' }}>{p.message}</div>
                      <div style={{ color: '#64748b', fontSize: 11, marginTop: 2 }}>
                        {fileName}:{p.line}:{p.column}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {activeTab === 'output' && (
          <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', color: '#cbd5e1', lineHeight: 1.5 }}>
            {outputLog || 'Ready. Press Verify (⌘B / Ctrl+B) to compile.'}
            <div ref={outputEndRef} />
          </pre>
        )}

        {activeTab === 'serial' && (
          <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
            <div className="serial-toolbar">
              <select
                className="select-control"
                style={{ height: 26 }}
                value={baudRate}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setBaudRate(next);
                  localStorage.setItem('avride.baudRate', String(next));
                }}
                disabled={serialConnected}
              >
                {BAUD_RATES.map((b) => (
                  <option key={b} value={b}>
                    {b} baud
                  </option>
                ))}
              </select>

              {!serialConnected ? (
                <button
                  className="btn btn-primary"
                  style={{ height: 26 }}
                  disabled={!selectedPort}
                  onClick={() => onConnectSerial(baudRate)}
                >
                  <Plug size={12} />
                  <span>Connect {selectedPort || '(select port)'}</span>
                </button>
              ) : (
                <button className="btn" style={{ height: 26 }} onClick={onDisconnectSerial}>
                  <Unplug size={12} />
                  <span>Disconnect</span>
                </button>
              )}

              <button
                className="btn"
                style={{ height: 26 }}
                disabled={!serialConnected}
                onClick={onResetSerial}
                title="Pulse DTR/RTS to reset board"
              >
                <RotateCcw size={12} />
                <span>Reset Board</span>
              </button>

              <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11.5, color: '#94a3b8', marginLeft: 8 }}>
                <input
                  type="checkbox"
                  checked={showTimestamps}
                  onChange={(e) => setShowTimestamps(e.target.checked)}
                />
                Timestamps
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11.5, color: '#94a3b8', marginLeft: 6 }}>
                <input
                  type="checkbox"
                  checked={autoScroll}
                  onChange={(e) => setAutoScroll(e.target.checked)}
                />
                Auto-scroll
              </label>
            </div>

            <div
              style={{
                flex: 1,
                overflow: 'auto',
                background: '#0b0d12',
                border: '1px solid var(--border)',
                borderRadius: 6,
                padding: '6px 8px',
                lineHeight: 1.45,
              }}
            >
              {serialLines.length === 0 ? (
                <span style={{ color: '#64748b' }}>
                  {serialConnected ? 'Listening for serial data...' : 'Not connected.'}
                </span>
              ) : (
                serialLines.map((item, idx) => (
                  <div key={idx} style={{ color: '#cbd5e1' }}>
                    {showTimestamps && (
                      <span style={{ color: '#64748b', marginRight: 8 }}>
                        [{new Date(item.timestamp).toLocaleTimeString()}]
                      </span>
                    )}
                    {item.line}
                  </div>
                ))
              )}
              <div ref={serialEndRef} />
            </div>

            <form className="serial-input-row" onSubmit={handleSend}>
              <input
                className="text-input"
                placeholder={serialConnected ? 'Send message to board...' : 'Connect to send data...'}
                value={serialInput}
                onChange={(e) => setSerialInput(e.target.value)}
                disabled={!serialConnected}
              />
              <select
                className="select-control"
                value={lineEnding}
                onChange={(e) => setLineEnding(e.target.value as 'nl' | 'cr' | 'nlcr' | 'none')}
              >
                <option value="nl">Newline (LF)</option>
                <option value="cr">CR</option>
                <option value="nlcr">CR + LF</option>
                <option value="none">No line ending</option>
              </select>
              <button type="submit" className="btn btn-primary" disabled={!serialConnected}>
                <Send size={12} />
                <span>Send</span>
              </button>
            </form>
          </div>
        )}

        {activeTab === 'plotter' && (
          <div style={{ height: '100%', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {!plotData ? (
              <div style={{ color: '#64748b', fontFamily: 'var(--font-sans)' }}>
                Connect to Serial Monitor and print numeric values (e.g. `Serial.println(analogRead(A0))` or `temp:24.5,hum:60`).
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#94a3b8' }}>
                  <span>Min: {plotData.minVal.toFixed(2)}</span>
                  <span>Max: {plotData.maxVal.toFixed(2)}</span>
                </div>
                <svg
                  viewBox={`0 0 ${plotData.width} ${plotData.height}`}
                  preserveAspectRatio="none"
                  style={{
                    width: '100%',
                    flex: 1,
                    background: '#0b0d12',
                    border: '1px solid var(--border)',
                    borderRadius: 6,
                  }}
                >
                  {plotData.paths.map((d, idx) => (
                    <path
                      key={idx}
                      d={d}
                      fill="none"
                      stroke={PLOT_COLORS[idx % PLOT_COLORS.length]}
                      strokeWidth="2"
                    />
                  ))}
                </svg>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
