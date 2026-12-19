import type { BrowserWindow } from 'electron';

// Lazy-load serialport so the IDE never crashes if native bindings need rebuilding
let SerialPortClass: typeof import('serialport').SerialPort | null = null;
let ReadlineParserClass: typeof import('@serialport/parser-readline').ReadlineParser | null = null;
let loadError: string | null = null;

function ensureSerialPortLoaded(): boolean {
  if (SerialPortClass) return true;
  if (loadError) return false;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sp = require('serialport');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const parser = require('@serialport/parser-readline');
    SerialPortClass = sp.SerialPort;
    ReadlineParserClass = parser.ReadlineParser;
    return true;
  } catch (err) {
    loadError = err instanceof Error ? err.message : String(err);
    return false;
  }
}

export class SerialManager {
  private activePort: InstanceType<typeof import('serialport').SerialPort> | null = null;
  private currentPath: string | null = null;
  private getWindow: () => BrowserWindow | null;

  constructor(getWindow: () => BrowserWindow | null) {
    this.getWindow = getWindow;
  }

  private emit(channel: string, payload: unknown) {
    const win = this.getWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send(channel, payload);
    }
  }

  async listPorts() {
    if (!ensureSerialPortLoaded() || !SerialPortClass) {
      return [];
    }
    try {
      const ports = await SerialPortClass.list();
      return ports.map((p) => ({
        path: p.path,
        label: p.path,
        manufacturer: p.manufacturer,
        serialNumber: p.serialNumber,
      }));
    } catch {
      return [];
    }
  }

  async connect(portPath: string, baudRate: number): Promise<{ success: boolean; error?: string }> {
    if (!ensureSerialPortLoaded() || !SerialPortClass || !ReadlineParserClass) {
      return {
        success: false,
        error: `SerialPort native module unavailable: ${loadError || 'unknown error'}`,
      };
    }

    await this.disconnect();

    return new Promise((resolve) => {
      try {
        const port = new SerialPortClass!({
          path: portPath,
          baudRate,
          autoOpen: false,
        });

        const parser = port.pipe(new ReadlineParserClass!({ delimiter: '\n' }));

        parser.on('data', (line: string) => {
          this.emit('serial:data', {
            line: line.replace(/\r$/, ''),
            timestamp: Date.now(),
          });
        });

        port.on('error', (err: Error) => {
          this.emit('serial:error', { message: err.message });
        });

        port.on('close', () => {
          if (this.activePort === port) {
            this.activePort = null;
            this.currentPath = null;
            this.emit('serial:status', { connected: false, path: null });
          }
        });

        port.open((err) => {
          if (err) {
            resolve({ success: false, error: err.message });
            return;
          }
          this.activePort = port;
          this.currentPath = portPath;
          this.emit('serial:status', { connected: true, path: portPath, baudRate });
          resolve({ success: true });
        });
      } catch (err) {
        resolve({
          success: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    });
  }

  async disconnect(): Promise<void> {
    const port = this.activePort;
    if (!port) return;
    this.activePort = null;
    this.currentPath = null;

    await new Promise<void>((resolve) => {
      if (!port.isOpen) {
        resolve();
        return;
      }
      port.close(() => resolve());
    });
    this.emit('serial:status', { connected: false, path: null });
  }

  async send(data: string): Promise<{ success: boolean; error?: string }> {
    if (!this.activePort || !this.activePort.isOpen) {
      return { success: false, error: 'Serial port is not open' };
    }
    return new Promise((resolve) => {
      this.activePort!.write(data, (err) => {
        if (err) resolve({ success: false, error: err.message });
        else resolve({ success: true });
      });
    });
  }

  async pulseReset(): Promise<{ success: boolean; error?: string }> {
    if (!this.activePort || !this.activePort.isOpen) {
      return { success: false, error: 'Serial port is not open' };
    }
    return new Promise((resolve) => {
      this.activePort!.set({ dtr: false, rts: true }, (err) => {
        if (err) return resolve({ success: false, error: err.message });
        setTimeout(() => {
          if (!this.activePort || !this.activePort.isOpen) return resolve({ success: true });
          this.activePort.set({ dtr: true, rts: false }, (err2) => {
            if (err2) resolve({ success: false, error: err2.message });
            else resolve({ success: true });
          });
        }, 120);
      });
    });
  }

  getActivePath() {
    return this.currentPath;
  }
}
