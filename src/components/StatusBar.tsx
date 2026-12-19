import React from 'react';
import type { CliStatus, MemorySection } from '../types/ide';

interface StatusBarProps {
  cliStatus: CliStatus;
  flash?: MemorySection;
  ram?: MemorySection;
  cursor: { line: number; column: number };
  selectedFqbn: string;
  problemCount: number;
  isLiveChecking?: boolean;
  onOpenProblems?: () => void;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  cliStatus,
  flash,
  ram,
  cursor,
  selectedFqbn,
  problemCount,
  isLiveChecking,
  onOpenProblems,
}) => {
  const barClass = (pct: number) => (pct >= 90 ? 'crit' : pct >= 75 ? 'warn' : '');

  return (
    <footer className="statusbar">
      <div className="statusbar-group">
        <span
          title={
            cliStatus.checking
              ? 'Checking Arduino CLI...'
              : cliStatus.available
                ? cliStatus.path
                : cliStatus.error || 'Install Arduino CLI to compile and upload sketches.'
          }
          style={{
            color:
              cliStatus.checking ? 'var(--accent)' : cliStatus.available ? '#22c55e' : '#ef4444',
          }}
        >
          ●{' '}
          {cliStatus.checking
            ? 'Checking Arduino CLI...'
            : cliStatus.available
              ? `arduino-cli ${cliStatus.version}`
              : cliStatus.error
                ? 'arduino-cli unavailable'
                : 'arduino-cli missing'}
        </span>
        <span>{selectedFqbn}</span>
        <button
          onClick={onOpenProblems}
          style={{
            color: problemCount > 0 ? '#f85149' : 'var(--text-secondary)',
            cursor: 'pointer',
          }}
          title="Open Problems panel"
        >
          Problems: {problemCount}
        </button>
        {isLiveChecking && <span style={{ color: 'var(--accent)' }}>Checking...</span>}
      </div>

      <div className="statusbar-group">
        {flash && (
          <div className="mem-bar" title={`Flash: ${flash.size} / ${flash.maxSize} bytes`}>
            <span>Flash {flash.percentage}%</span>
            <div className="mem-track">
              <div
                className={`mem-fill ${barClass(flash.percentage)}`}
                style={{ width: `${Math.min(100, flash.percentage)}%` }}
              />
            </div>
          </div>
        )}
        {ram && (
          <div className="mem-bar" title={`RAM: ${ram.size} / ${ram.maxSize} bytes`}>
            <span>RAM {ram.percentage}%</span>
            <div className="mem-track">
              <div
                className={`mem-fill ${barClass(ram.percentage)}`}
                style={{ width: `${Math.min(100, ram.percentage)}%` }}
              />
            </div>
          </div>
        )}
        <span>
          Ln {cursor.line}, Col {cursor.column}
        </span>
      </div>
    </footer>
  );
};
