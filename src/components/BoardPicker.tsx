import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Cpu, Search } from 'lucide-react';
import type { BoardInfo, SerialPortInfo } from '../types/ide';

interface BoardPickerProps {
  boards: BoardInfo[];
  isLoadingBoards: boolean;
  boardsError: string | null;
  onOpenBoards: () => void;
  ports: SerialPortInfo[];
  selectedFqbn: string;
  onSelectFqbn: (fqbn: string) => void;
}

export const BoardPicker: React.FC<BoardPickerProps> = ({
  boards,
  isLoadingBoards,
  boardsError,
  onOpenBoards,
  ports,
  selectedFqbn,
  onSelectFqbn,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightIdx, setHighlightIdx] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const detectedFqbns = useMemo(() => {
    const set = new Set<string>();
    for (const p of ports) {
      if (p.fqbn) set.add(p.fqbn);
    }
    return set;
  }, [ports]);

  const selectedBoard = useMemo(
    () => boards.find((b) => b.fqbn === selectedFqbn),
    [boards, selectedFqbn]
  );

  const filteredBoards = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? boards.filter(
          (b) =>
            b.name.toLowerCase().includes(q) ||
            b.fqbn.toLowerCase().includes(q) ||
            (b.platform || '').toLowerCase().includes(q)
        )
      : boards;

    // Sort detected boards first, then alphabetically
    return [...list].sort((a, b) => {
      const aDet = detectedFqbns.has(a.fqbn) ? 1 : 0;
      const bDet = detectedFqbns.has(b.fqbn) ? 1 : 0;
      if (aDet !== bDet) return bDet - aDet;
      return a.name.localeCompare(b.name);
    });
  }, [boards, query, detectedFqbns]);

  const visibleBoards = useMemo(() => filteredBoards.slice(0, 120), [filteredBoards]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setHighlightIdx(0);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onMouseDown);
    return () => window.removeEventListener('mousedown', onMouseDown);
  }, [open]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      setOpen(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIdx((i) => Math.min(visibleBoards.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && visibleBoards[highlightIdx]) {
      e.preventDefault();
      onSelectFqbn(visibleBoards[highlightIdx].fqbn);
      setOpen(false);
    }
  };

  return (
    <div ref={containerRef} style={{ position: 'relative' }}>
      <button
        type="button"
        className="btn"
        style={{
          maxWidth: 240,
          justifyContent: 'space-between',
          gap: 6,
          padding: '0 8px',
        }}
        onClick={() => {
          const willOpen = !open;
          setOpen(willOpen);
          if (willOpen) onOpenBoards();
        }}
        title={`Target Board: ${selectedBoard?.name || selectedFqbn} (${selectedFqbn})`}
      >
        <Cpu size={13} color="#38bdf8" style={{ flexShrink: 0 }} />
        <span
          style={{
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {selectedBoard?.name || selectedFqbn}
        </span>
        <ChevronDown size={13} color="#64748b" style={{ flexShrink: 0 }} />
      </button>

      {open && (
        <div
          onKeyDown={handleKeyDown}
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            left: 0,
            width: 340,
            background: 'var(--bg-panel)',
            border: '1px solid var(--border)',
            borderRadius: 8,
            boxShadow: '0 16px 40px rgba(0, 0, 0, 0.55)',
            zIndex: 200,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              padding: 8,
              borderBottom: '1px solid var(--border)',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              background: 'var(--bg-root)',
            }}
          >
            <Search size={13} color="#64748b" />
            <input
              ref={inputRef}
              style={{
                flex: 1,
                background: 'transparent',
                border: 'none',
                outline: 'none',
                color: 'var(--text-primary)',
                fontSize: 12.5,
              }}
              placeholder="Search board (e.g. Uno, Nano, ESP32-S3)..."
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setHighlightIdx(0);
              }}
            />
            <span className="badge">{filteredBoards.length}</span>
          </div>

          <div style={{ maxHeight: 320, overflowY: 'auto', padding: 4 }}>
            {isLoadingBoards ? (
              <div style={{ padding: 12, color: '#64748b', fontSize: 12 }}>
                Loading board catalog...
              </div>
            ) : boardsError ? (
              <div style={{ padding: 12, color: '#f85149', fontSize: 12 }}>
                Failed to load boards: {boardsError}
              </div>
            ) : visibleBoards.length === 0 ? (
              <div style={{ padding: 12, color: '#64748b', fontSize: 12 }}>
                No boards match "{query}".
              </div>
            ) : (
              visibleBoards.map((board, idx) => {
                const isSelected = board.fqbn === selectedFqbn;
                const isHighlighted = idx === highlightIdx;
                const isDetected = detectedFqbns.has(board.fqbn);
                return (
                  <div
                    key={board.fqbn}
                    onMouseEnter={() => setHighlightIdx(idx)}
                    onClick={() => {
                      onSelectFqbn(board.fqbn);
                      setOpen(false);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '6px 8px',
                      borderRadius: 6,
                      cursor: 'pointer',
                      background: isHighlighted
                        ? 'var(--bg-hover)'
                        : isSelected
                        ? 'var(--accent-dim)'
                        : 'transparent',
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          color: isSelected ? '#bae6fd' : 'var(--text-primary)',
                          fontSize: 12.5,
                          fontWeight: isSelected ? 600 : 400,
                        }}
                      >
                        {isDetected && (
                          <span
                            title="Detected on connected port"
                            style={{
                              width: 6,
                              height: 6,
                              borderRadius: '50%',
                              background: '#22c55e',
                              flexShrink: 0,
                            }}
                          />
                        )}
                        <span
                          style={{
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {board.name}
                        </span>
                      </div>
                      <div
                        style={{
                          color: '#64748b',
                          fontSize: 10.5,
                          fontFamily: 'var(--font-mono)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {board.fqbn}
                      </div>
                    </div>
                    {isSelected && <Check size={13} color="#38bdf8" style={{ flexShrink: 0 }} />}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
