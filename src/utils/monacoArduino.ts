import * as monaco from 'monaco-editor';
import editorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import type { CompilerDiagnostic, LibrarySymbolIndex } from '../types/ide';

let initialized = false;
let indexedLibraries: LibrarySymbolIndex | null = null;

export function setIndexedLibraries(index: LibrarySymbolIndex) {
  indexedLibraries = index;
}

interface ArduinoDocEntry {
  signature: string;
  doc: string;
  tip?: string;
  snippet?: string;
  kind?: monaco.languages.CompletionItemKind;
}

const ARDUINO_API_DOCS: Record<string, ArduinoDocEntry> = {
  // Digital & Analog I/O
  pinMode: {
    signature: 'void pinMode(uint8_t pin, uint8_t mode)',
    doc: 'Configures the specified pin to behave either as an input (`INPUT`, `INPUT_PULLUP`) or an output (`OUTPUT`).',
    tip: 'Prefer named `constexpr uint8_t` constants over raw pin numbers.',
    snippet: 'pinMode(${1:PIN}, ${2|OUTPUT,INPUT,INPUT_PULLUP|});',
  },
  digitalWrite: {
    signature: 'void digitalWrite(uint8_t pin, uint8_t val)',
    doc: 'Write a `HIGH` or `LOW` value to a digital pin.',
    snippet: 'digitalWrite(${1:PIN}, ${2|HIGH,LOW|});',
  },
  digitalRead: {
    signature: 'int digitalRead(uint8_t pin)',
    doc: 'Reads the value from a specified digital pin, either `HIGH` or `LOW`.',
    snippet: 'digitalRead(${1:PIN})',
  },
  analogRead: {
    signature: 'int analogRead(uint8_t pin)',
    doc: 'Reads the value from the specified analog pin (10-bit 0..1023 on AVR, 12-bit 0..4095 on ESP32).',
    snippet: 'analogRead(${1:ANALOG_PIN})',
  },
  analogWrite: {
    signature: 'void analogWrite(uint8_t pin, int value)',
    doc: 'Writes an analog value (PWM wave, 0..255) to a pin.',
    snippet: 'analogWrite(${1:PWM_PIN}, ${2:128});',
  },
  analogReference: {
    signature: 'void analogReference(uint8_t type)',
    doc: 'Configures the reference voltage used for analog input (`DEFAULT`, `INTERNAL`, `EXTERNAL`).',
    snippet: 'analogReference(${1|DEFAULT,INTERNAL,EXTERNAL|});',
  },

  // Timing
  millis: {
    signature: 'unsigned long millis()',
    doc: 'Returns the number of milliseconds passed since the board began running the current program.',
    tip: 'Always use subtraction (`now - prev >= interval`) so uint32_t rollover at 49.7 days is handled safely.',
    snippet: 'millis()',
  },
  micros: {
    signature: 'unsigned long micros()',
    doc: 'Returns the number of microseconds since the board began running.',
    snippet: 'micros()',
  },
  delay: {
    signature: 'void delay(unsigned long ms)',
    doc: 'Pauses the program for the amount of time (in milliseconds).',
    tip: 'Avoid `delay()` in `loop()` — it blocks sensor reads, serial I/O, and state machines. Use `millis()` instead.',
    snippet: 'delay(${1:ms});',
  },
  delayMicroseconds: {
    signature: 'void delayMicroseconds(unsigned int us)',
    doc: 'Pauses the program for the amount of time (in microseconds).',
    snippet: 'delayMicroseconds(${1:us});',
  },

  // Advanced I/O
  pulseIn: {
    signature: 'unsigned long pulseIn(uint8_t pin, uint8_t state, unsigned long timeout = 1000000UL)',
    doc: 'Reads a pulse (either `HIGH` or `LOW`) on a pin and returns its duration in microseconds.',
    snippet: 'pulseIn(${1:PIN}, ${2|HIGH,LOW|}, ${3:30000UL})',
  },
  shiftOut: {
    signature: 'void shiftOut(uint8_t dataPin, uint8_t clockPin, uint8_t bitOrder, uint8_t val)',
    doc: 'Shifts out a byte of data one bit at a time (`MSBFIRST` or `LSBFIRST`).',
    snippet: 'shiftOut(${1:DATA_PIN}, ${2:CLK_PIN}, ${3|MSBFIRST,LSBFIRST|}, ${4:val});',
  },
  shiftIn: {
    signature: 'uint8_t shiftIn(uint8_t dataPin, uint8_t clockPin, uint8_t bitOrder)',
    doc: 'Shifts in a byte of data one bit at a time.',
    snippet: 'shiftIn(${1:DATA_PIN}, ${2:CLK_PIN}, ${3|MSBFIRST,LSBFIRST|})',
  },
  tone: {
    signature: 'void tone(uint8_t pin, unsigned int frequency, unsigned long duration = 0)',
    doc: 'Generates a square wave of the specified frequency (and 50% duty cycle) on a pin.',
    snippet: 'tone(${1:BUZZER_PIN}, ${2:440}, ${3:200});',
  },
  noTone: {
    signature: 'void noTone(uint8_t pin)',
    doc: 'Stops the generation of a square wave triggered by `tone()`.',
    snippet: 'noTone(${1:BUZZER_PIN});',
  },

  // Interrupts
  attachInterrupt: {
    signature: 'void attachInterrupt(uint8_t interruptNum, void (*userFunc)(void), int mode)',
    doc: 'Attaches an interrupt handler (`RISING`, `FALLING`, `CHANGE`, `LOW`). Always wrap pin with `digitalPinToInterrupt(pin)`.',
    snippet: 'attachInterrupt(digitalPinToInterrupt(${1:PIN}), ${2:onInterrupt}, ${3|RISING,FALLING,CHANGE|});',
  },
  detachInterrupt: {
    signature: 'void detachInterrupt(uint8_t interruptNum)',
    doc: 'Turns off the given interrupt.',
    snippet: 'detachInterrupt(digitalPinToInterrupt(${1:PIN}));',
  },
  digitalPinToInterrupt: {
    signature: 'int digitalPinToInterrupt(uint8_t pin)',
    doc: 'Translates a digital pin number to the corresponding interrupt number.',
    snippet: 'digitalPinToInterrupt(${1:PIN})',
  },
  interrupts: {
    signature: 'void interrupts()',
    doc: 'Re-enables interrupts after `noInterrupts()`.',
    snippet: 'interrupts();',
  },
  noInterrupts: {
    signature: 'void noInterrupts()',
    doc: 'Disables interrupts for critical sections (keep as short as possible).',
    snippet: 'noInterrupts();',
  },

  // Math & Bits
  map: {
    signature: 'long map(long value, long fromLow, long fromHigh, long toLow, long toHigh)',
    doc: 'Re-maps a number from one range to another.',
    snippet: 'map(${1:val}, ${2:0}, ${3:1023}, ${4:0}, ${5:255})',
  },
  constrain: {
    signature: 'T constrain(T x, T a, T b)',
    doc: 'Constrains a number to be within `[a, b]`.',
    snippet: 'constrain(${1:val}, ${2:0}, ${3:255})',
  },
  min: {
    signature: 'T min(T a, T b)',
    doc: 'Returns the smaller of two numbers.',
    snippet: 'min(${1:a}, ${2:b})',
  },
  max: {
    signature: 'T max(T a, T b)',
    doc: 'Returns the larger of two numbers.',
    snippet: 'max(${1:a}, ${2:b})',
  },
  abs: {
    signature: 'T abs(T x)',
    doc: 'Computes the absolute value of a number.',
    snippet: 'abs(${1:x})',
  },
  random: {
    signature: 'long random(long min, long max)',
    doc: 'Generates pseudo-random numbers in `[min, max)`.',
    snippet: 'random(${1:0}, ${2:100})',
  },
  randomSeed: {
    signature: 'void randomSeed(unsigned long seed)',
    doc: 'Initializes the pseudo-random number generator.',
    snippet: 'randomSeed(analogRead(${1:A0}));',
  },
  bitRead: {
    signature: 'uint8_t bitRead(uint32_t x, uint8_t n)',
    doc: 'Reads bit `n` of `x`.',
    snippet: 'bitRead(${1:x}, ${2:n})',
  },
  bitSet: {
    signature: 'void bitSet(uint32_t& x, uint8_t n)',
    doc: 'Sets bit `n` of `x` to 1.',
    snippet: 'bitSet(${1:x}, ${2:n});',
  },
  bitClear: {
    signature: 'void bitClear(uint32_t& x, uint8_t n)',
    doc: 'Clears bit `n` of `x` to 0.',
    snippet: 'bitClear(${1:x}, ${2:n});',
  },
  bitWrite: {
    signature: 'void bitWrite(uint32_t& x, uint8_t n, uint8_t b)',
    doc: 'Writes bit `n` of `x` to `b` (0 or 1).',
    snippet: 'bitWrite(${1:x}, ${2:n}, ${3:1});',
  },

  // Formatting & Memory
  F: {
    signature: 'const __FlashStringHelper* F("literal")',
    doc: 'Stores a string literal in Flash (PROGMEM) instead of SRAM on AVR boards.',
    snippet: 'F("${1:text}")',
  },
  snprintf: {
    signature: 'int snprintf(char* str, size_t size, const char* format, ...)',
    doc: 'Safely formats text into a fixed `char[]` buffer without heap allocation.',
    tip: 'Prefer `snprintf()` over Arduino `String` concatenation.',
    snippet: 'snprintf(${1:buf}, sizeof(${1:buf}), "${2:%d}", ${3:val});',
  },

  // Objects & Keywords
  Serial: {
    signature: 'HardwareSerial Serial',
    doc: 'Default UART serial communication port.',
    tip: 'Use `Serial.println(F("..."))` on AVR to store string literals in Flash instead of RAM.',
    kind: monaco.languages.CompletionItemKind.Variable,
  },
  Serial1: {
    signature: 'HardwareSerial Serial1',
    doc: 'Secondary hardware UART port (Mega, Leonardo, Micro, ESP32, etc.).',
    kind: monaco.languages.CompletionItemKind.Variable,
  },
  Wire: {
    signature: 'TwoWire Wire',
    doc: 'I2C / TWI bus object (`#include <Wire.h>`).',
    kind: monaco.languages.CompletionItemKind.Variable,
  },
  SPI: {
    signature: 'SPIClass SPI',
    doc: 'SPI bus object (`#include <SPI.h>`).',
    kind: monaco.languages.CompletionItemKind.Variable,
  },
  constexpr: {
    signature: 'constexpr',
    doc: 'Compile-time constant specifier. Type-safe replacement for `#define` macros.',
    snippet: 'constexpr ${1:uint8_t} ${2:NAME} = ${3:0};',
    kind: monaco.languages.CompletionItemKind.Keyword,
  },
};

const ARDUINO_CONSTANTS = [
  { label: 'HIGH', detail: '1 (Digital HIGH)' },
  { label: 'LOW', detail: '0 (Digital LOW)' },
  { label: 'INPUT', detail: 'Pin mode: high-impedance input' },
  { label: 'OUTPUT', detail: 'Pin mode: push-pull output' },
  { label: 'INPUT_PULLUP', detail: 'Pin mode: input with internal pull-up resistor' },
  { label: 'LED_BUILTIN', detail: 'Default onboard LED pin' },
  { label: 'RISING', detail: 'Interrupt trigger on LOW -> HIGH' },
  { label: 'FALLING', detail: 'Interrupt trigger on HIGH -> LOW' },
  { label: 'CHANGE', detail: 'Interrupt trigger on any edge' },
  { label: 'MSBFIRST', detail: 'Most significant bit first' },
  { label: 'LSBFIRST', detail: 'Least significant bit first' },
  { label: 'A0', detail: 'Analog pin 0' },
  { label: 'A1', detail: 'Analog pin 1' },
  { label: 'A2', detail: 'Analog pin 2' },
  { label: 'A3', detail: 'Analog pin 3' },
  { label: 'A4', detail: 'Analog pin 4' },
  { label: 'A5', detail: 'Analog pin 5' },
  { label: 'PI', detail: '3.14159265358979323846' },
];

const CPP_TYPES = [
  'uint8_t',
  'uint16_t',
  'uint32_t',
  'int8_t',
  'int16_t',
  'int32_t',
  'size_t',
  'bool',
  'void',
  'int',
  'float',
  'double',
  'char',
  'unsigned long',
  'volatile',
  'static',
  'const',
  'nullptr',
];

const MEMBER_COMPLETIONS: Record<string, Array<{ label: string; detail: string; snippet: string; doc: string }>> = {
  Serial: [
    { label: 'begin', detail: 'void begin(unsigned long baud)', snippet: 'begin(${1:115200});', doc: 'Sets the data rate in bits per second (baud) for serial data transmission.' },
    { label: 'end', detail: 'void end()', snippet: 'end();', doc: 'Disables serial communication.' },
    { label: 'available', detail: 'int available()', snippet: 'available()', doc: 'Returns the number of bytes available for reading from the serial port.' },
    { label: 'read', detail: 'int read()', snippet: 'read()', doc: 'Reads incoming serial data (1 byte, or -1 if none).' },
    { label: 'peek', detail: 'int peek()', snippet: 'peek()', doc: 'Returns the next byte without removing it from the buffer.' },
    { label: 'readBytes', detail: 'size_t readBytes(char* buffer, size_t length)', snippet: 'readBytes(${1:buf}, ${2:len})', doc: 'Reads characters from the serial port into a buffer.' },
    { label: 'readBytesUntil', detail: 'size_t readBytesUntil(char terminator, char* buffer, size_t length)', snippet: "readBytesUntil('${1:\\n}', ${2:buf}, sizeof(${2:buf}) - 1)", doc: 'Reads characters into buffer until terminator is found.' },
    { label: 'print', detail: 'size_t print(val)', snippet: 'print(${1:val});', doc: 'Prints data to the serial port as human-readable ASCII text.' },
    { label: 'println', detail: 'size_t println(val)', snippet: 'println(${1:val});', doc: 'Prints data to the serial port followed by CR+LF.' },
    { label: 'write', detail: 'size_t write(uint8_t val)', snippet: 'write(${1:val});', doc: 'Writes binary data to the serial port.' },
    { label: 'flush', detail: 'void flush()', snippet: 'flush();', doc: 'Waits for the transmission of outgoing serial data to complete.' },
    { label: 'setTimeout', detail: 'void setTimeout(unsigned long time)', snippet: 'setTimeout(${1:100});', doc: 'Sets the maximum milliseconds to wait for serial data.' },
  ],
  Wire: [
    { label: 'begin', detail: 'void begin(uint8_t address = 0)', snippet: 'begin();', doc: 'Initiates the Wire library and joins the I2C bus.' },
    { label: 'beginTransmission', detail: 'void beginTransmission(uint8_t address)', snippet: 'beginTransmission(${1:0x3C});', doc: 'Begins a transmission to the I2C slave device with the given address.' },
    { label: 'endTransmission', detail: 'uint8_t endTransmission(bool stop = true)', snippet: 'endTransmission();', doc: 'Ends a transmission and transmits queued bytes.' },
    { label: 'requestFrom', detail: 'uint8_t requestFrom(uint8_t address, uint8_t quantity)', snippet: 'requestFrom(${1:0x3C}, ${2:2});', doc: 'Requests bytes from an I2C slave device.' },
    { label: 'write', detail: 'size_t write(uint8_t data)', snippet: 'write(${1:data});', doc: 'Queues bytes for transmission.' },
    { label: 'available', detail: 'int available()', snippet: 'available()', doc: 'Returns the number of bytes available for retrieval with `read()`.' },
    { label: 'read', detail: 'int read()', snippet: 'read()', doc: 'Reads a byte that was transmitted from a slave device.' },
    { label: 'setClock', detail: 'void setClock(uint32_t clockFrequency)', snippet: 'setClock(${1:400000});', doc: 'Modifies the clock frequency for I2C communication (e.g. 100000 or 400000).' },
  ],
  SPI: [
    { label: 'begin', detail: 'void begin()', snippet: 'begin();', doc: 'Initializes the SPI bus.' },
    { label: 'end', detail: 'void end()', snippet: 'end();', doc: 'Disables the SPI bus.' },
    { label: 'beginTransaction', detail: 'void beginTransaction(SPISettings settings)', snippet: 'beginTransaction(SPISettings(${1:1000000}, ${2|MSBFIRST,LSBFIRST|}, ${3|SPI_MODE0,SPI_MODE1,SPI_MODE2,SPI_MODE3|}));', doc: 'Initializes the SPI bus using the defined SPISettings.' },
    { label: 'endTransaction', detail: 'void endTransaction()', snippet: 'endTransaction();', doc: 'Stops using the SPI bus.' },
    { label: 'transfer', detail: 'uint8_t transfer(uint8_t val)', snippet: 'transfer(${1:0x00})', doc: 'Transfers one byte over the SPI bus (simultaneous send & receive).' },
  ],
};

function extractDocumentSymbols(
  range: monaco.IRange
): monaco.languages.CompletionItem[] {
  const seen = new Set<string>();
  const items: monaco.languages.CompletionItem[] = [];

  for (const model of monaco.editor.getModels()) {
    const text = model.getValue();

    // Functions: void foo(...) / uint8_t bar(...)
    const fnRegex =
      /\b(?:void|bool|int|uint8_t|uint16_t|uint32_t|int8_t|int16_t|int32_t|float|double|char|size_t|long|unsigned\s+long)\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([^)]*)\)/g;
    let m: RegExpExecArray | null;
    while ((m = fnRegex.exec(text)) !== null) {
      const name = m[1];
      if (name === 'setup' || name === 'loop' || seen.has(name)) continue;
      seen.add(name);
      items.push({
        label: name,
        kind: monaco.languages.CompletionItemKind.Function,
        detail: `${name}(${m[2].trim()})`,
        insertText: `${name}($0)`,
        insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
        range,
      });
    }

    // Variables & constexpr constants
    const varRegex =
      /\b(?:constexpr|const|static|volatile)?\s*(?:uint8_t|uint16_t|uint32_t|int8_t|int16_t|int32_t|int|bool|float|double|char|size_t|long)\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*(?:=|;|\[)/g;
    while ((m = varRegex.exec(text)) !== null) {
      const name = m[1];
      if (seen.has(name)) continue;
      seen.add(name);
      items.push({
        label: name,
        kind: monaco.languages.CompletionItemKind.Variable,
        detail: 'Local / project symbol',
        insertText: name,
        range,
      });
    }

    // Struct / class names
    const typeRegex = /\b(?:class|struct|enum\s+class|enum)\s+([a-zA-Z_][a-zA-Z0-9_]*)/g;
    while ((m = typeRegex.exec(text)) !== null) {
      const name = m[1];
      if (seen.has(name)) continue;
      seen.add(name);
      items.push({
        label: name,
        kind: monaco.languages.CompletionItemKind.Class,
        detail: 'User-defined type',
        insertText: name,
        range,
      });
    }
  }

  return items;
}

export function initMonacoArduino() {
  if (initialized) return;
  initialized = true;

  (self as unknown as { MonacoEnvironment: monaco.Environment }).MonacoEnvironment = {
    getWorker() {
      return new editorWorker();
    },
  };

  monaco.editor.defineTheme('avride-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '64748b', fontStyle: 'italic' },
      { token: 'keyword', foreground: '7dd3fc' },
      { token: 'type', foreground: '38bdf8' },
      { token: 'number', foreground: 'f59e0b' },
      { token: 'string', foreground: '86efac' },
      { token: 'delimiter', foreground: '94a3b8' },
    ],
    colors: {
      'editor.background': '#0e1015',
      'editor.foreground': '#e2e8f0',
      'editorLineNumber.foreground': '#475569',
      'editorLineNumber.activeForeground': '#94a3b8',
      'editor.lineHighlightBackground': '#161b24',
      'editorCursor.foreground': '#38bdf8',
      'editor.selectionBackground': '#38bdf833',
      'editorWidget.background': '#131720',
      'editorWidget.border': '#1e293b',
      'editorSuggestWidget.background': '#131720',
      'editorSuggestWidget.border': '#1e293b',
      'editorSuggestWidget.selectedBackground': '#1e293b',
    },
  });

  // Register rich completion items for C++ / .ino
  monaco.languages.registerCompletionItemProvider('cpp', {
    triggerCharacters: ['.', '>', '#', '<'],
    provideCompletionItems(model, position) {
      const word = model.getWordUntilPosition(position);
      const range: monaco.IRange = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endColumn: word.endColumn,
      };

      const linePrefix = model.getLineContent(position.lineNumber).slice(0, position.column - 1);

      // #include <...> completion for installed & built-in library headers
      if (/^\s*#\s*include\s*<[a-zA-Z0-9_.-]*$/.test(linePrefix) && indexedLibraries) {
        return {
          suggestions: indexedLibraries.headers.map((hdr) => ({
            label: hdr,
            kind: monaco.languages.CompletionItemKind.File,
            detail: 'Library header',
            insertText: hdr,
            range,
          })),
        };
      }

      // Chained member access completion: Serial., IrReceiver., IrReceiver.decodedIRData., lcd., etc.
      const chainMatch = linePrefix.match(
        /([A-Za-z_][A-Za-z0-9_]*(?:\s*(?:\.|->)\s*[A-Za-z_][A-Za-z0-9_]*)*)\s*(?:\.|->)\s*[a-zA-Z0-9_]*$/
      );
      if (chainMatch) {
        const parts = chainMatch[1].split(/\s*(?:\.|->)\s*/).filter(Boolean);
        const rootVar = parts[0];
        const builtinKey = rootVar === 'Serial1' ? 'Serial' : rootVar;
        if (parts.length === 1 && MEMBER_COMPLETIONS[builtinKey]) {
          return {
            suggestions: MEMBER_COMPLETIONS[builtinKey].map((m) => ({
              label: m.label,
              kind: monaco.languages.CompletionItemKind.Method,
              detail: m.detail,
              documentation: m.doc,
              insertText: m.snippet,
              insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
              range,
            })),
          };
        }

        if (indexedLibraries && parts.length >= 1) {
          let currentType: string | null = indexedLibraries.globals?.[rootVar] || null;
          if (!currentType || !indexedLibraries.classes[currentType]) {
            const declRegex = new RegExp(
              `\\b([A-Za-z_][A-Za-z0-9_]*)\\s*(?:\\*|&)?\\s*${rootVar}\\s*(?:\\(|;|=|\\[)`
            );
            for (const m of monaco.editor.getModels()) {
              const match = m.getValue().match(declRegex);
              if (match && indexedLibraries.classes[match[1]]) {
                currentType = match[1];
                break;
              }
            }
          }

          // Walk remaining chain segments (e.g. decodedIRData)
          for (let i = 1; i < parts.length && currentType; i++) {
            const seg = parts[i];
            const members = indexedLibraries.classes[currentType] || [];
            const found = members.find((mem) => mem.name === seg);
            currentType = found?.returnType || null;
          }

          if (currentType && indexedLibraries.classes[currentType]) {
            return {
              suggestions: indexedLibraries.classes[currentType].map((member) => {
                if (member.kind === 'field') {
                  return {
                    label: member.name,
                    kind: monaco.languages.CompletionItemKind.Field,
                    detail: `${currentType}::${member.signature}`,
                    insertText: member.name,
                    range,
                  };
                }
                const hasNoArgs = /\(\s*(?:void)?\s*\)$/.test(member.signature);
                return {
                  label: member.name,
                  kind: monaco.languages.CompletionItemKind.Method,
                  detail: `${currentType}::${member.signature}`,
                  insertText: hasNoArgs ? `${member.name}()` : `${member.name}($0)`,
                  insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
                  range,
                };
              }),
            };
          }
        }
      }

      // Preprocessor directives after #
      if (/^\s*#\s*[a-zA-Z]*$/.test(linePrefix)) {
        const directives = [
          { label: 'include', insertText: 'include <${1:Arduino.h}>', detail: 'Include header' },
          { label: 'include ""', insertText: 'include "${1:header.hpp}"', detail: 'Include local header' },
          { label: 'pragma once', insertText: 'pragma once', detail: 'Header include guard' },
          { label: 'ifdef', insertText: 'ifdef ${1:SYMBOL}\n$0\n#endif', detail: 'Conditional block' },
          { label: 'ifndef', insertText: 'ifndef ${1:SYMBOL}\n#define ${1:SYMBOL}\n$0\n#endif', detail: 'Include guard' },
        ];
        return {
          suggestions: directives.map((d) => ({
            label: d.label,
            kind: monaco.languages.CompletionItemKind.Keyword,
            detail: d.detail,
            insertText: d.insertText,
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            range,
          })),
        };
      }

      const apiSuggestions: monaco.languages.CompletionItem[] = Object.entries(ARDUINO_API_DOCS).map(
        ([name, entry]) => ({
          label: name,
          kind: entry.kind ?? monaco.languages.CompletionItemKind.Function,
          detail: entry.signature,
          documentation: entry.tip ? `${entry.doc}\n\nTip: ${entry.tip}` : entry.doc,
          insertText: entry.snippet || name,
          insertTextRules: entry.snippet
            ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet
            : undefined,
          range,
        })
      );

      const constantSuggestions: monaco.languages.CompletionItem[] = ARDUINO_CONSTANTS.map((c) => ({
        label: c.label,
        kind: monaco.languages.CompletionItemKind.Constant,
        detail: c.detail,
        insertText: c.label,
        range,
      }));

      const typeSuggestions: monaco.languages.CompletionItem[] = CPP_TYPES.map((t) => ({
        label: t,
        kind: monaco.languages.CompletionItemKind.TypeParameter,
        detail: 'C++ / stdint type',
        insertText: t,
        range,
      }));

      const snippetSuggestions: monaco.languages.CompletionItem[] = [
        {
          label: 'millis-timer',
          kind: monaco.languages.CompletionItemKind.Snippet,
          detail: 'Non-blocking millis() periodic timer',
          documentation: 'Best-practice non-blocking timer safe against uint32_t rollover.',
          insertText: [
            'constexpr uint32_t ${1:INTERVAL_MS} = ${2:500};',
            'static uint32_t last${3:Tick}Ms = 0;',
            'uint32_t nowMs = millis();',
            'if (nowMs - last${3:Tick}Ms >= ${1:INTERVAL_MS}) {',
            '  last${3:Tick}Ms = nowMs;',
            '  $0',
            '}',
          ].join('\n'),
          insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          range,
        },
        {
          label: 'snprintf-buf',
          kind: monaco.languages.CompletionItemKind.Snippet,
          detail: 'Safe fixed-size char buffer formatting (no heap String)',
          insertText: [
            'char ${1:buf}[${2:64}];',
            'snprintf(${1:buf}, sizeof(${1:buf}), "${3:val=%d}", ${4:value});',
          ].join('\n'),
          insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          range,
        },
        {
          label: 'for-range',
          kind: monaco.languages.CompletionItemKind.Snippet,
          detail: 'Index for-loop (uint8_t / size_t)',
          insertText: 'for (size_t ${1:i} = 0; ${1:i} < ${2:count}; ++${1:i}) {\n  $0\n}',
          insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          range,
        },
        {
          label: 'if-else',
          kind: monaco.languages.CompletionItemKind.Snippet,
          detail: 'if / else block',
          insertText: 'if (${1:condition}) {\n  $0\n} else {\n  \n}',
          insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          range,
        },
        {
          label: 'switch-case',
          kind: monaco.languages.CompletionItemKind.Snippet,
          detail: 'switch / case statement (for state machines)',
          insertText: 'switch (${1:state}) {\n  case ${2:State::Idle}:\n    $0\n    break;\n  default:\n    break;\n}',
          insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          range,
        },
      ];

      const userSymbols = extractDocumentSymbols(range);

      const librarySuggestions: monaco.languages.CompletionItem[] = [];
      if (indexedLibraries) {
        for (const [globalVar, className] of Object.entries(indexedLibraries.globals || {})) {
          librarySuggestions.push({
            label: globalVar,
            kind: monaco.languages.CompletionItemKind.Variable,
            detail: `${className} ${globalVar} (library global)`,
            insertText: globalVar,
            range,
          });
        }
        for (const className of Object.keys(indexedLibraries.classes)) {
          librarySuggestions.push({
            label: className,
            kind: monaco.languages.CompletionItemKind.Class,
            detail: 'Library class',
            insertText: className,
            range,
          });
        }
        for (const fn of indexedLibraries.functions) {
          librarySuggestions.push({
            label: fn.name,
            kind: monaco.languages.CompletionItemKind.Function,
            detail: `${fn.signature} (${fn.source})`,
            insertText: `${fn.name}($0)`,
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            range,
          });
        }
        for (const c of indexedLibraries.constants) {
          librarySuggestions.push({
            label: c.name,
            kind: monaco.languages.CompletionItemKind.Constant,
            detail: `${c.signature} (${c.source})`,
            insertText: c.name,
            range,
          });
        }
      }

      return {
        suggestions: [
          ...userSymbols,
          ...apiSuggestions,
          ...librarySuggestions,
          ...constantSuggestions,
          ...typeSuggestions,
          ...snippetSuggestions,
        ],
      };
    },
  });

  // Register hover docs for Arduino symbols
  monaco.languages.registerHoverProvider('cpp', {
    provideHover(model, position) {
      const word = model.getWordAtPosition(position);
      if (!word) return null;
      const entry = ARDUINO_API_DOCS[word.word];
      if (!entry) return null;

      const contents: monaco.IMarkdownString[] = [
        { value: `\`\`\`cpp\n${entry.signature}\n\`\`\`` },
        { value: entry.doc },
      ];
      if (entry.tip) {
        contents.push({ value: `**Good Habit:** ${entry.tip}` });
      }
      return {
        range: new monaco.Range(
          position.lineNumber,
          word.startColumn,
          position.lineNumber,
          word.endColumn
        ),
        contents,
      };
    },
  });
}

export function getMonacoLanguageForFile(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (
    lower.endsWith('.ino') ||
    lower.endsWith('.cpp') ||
    lower.endsWith('.c') ||
    lower.endsWith('.cc') ||
    lower.endsWith('.h') ||
    lower.endsWith('.hpp')
  ) {
    return 'cpp';
  }
  if (lower.endsWith('.yaml') || lower.endsWith('.yml')) return 'yaml';
  if (lower.endsWith('.md')) return 'markdown';
  if (lower.endsWith('.json')) return 'json';
  return 'plaintext';
}

export function diagnosticsToMarkers(
  diagnostics: CompilerDiagnostic[]
): monaco.editor.IMarkerData[] {
  return diagnostics.map((d) => ({
    startLineNumber: Math.max(1, d.line),
    startColumn: Math.max(1, d.column),
    endLineNumber: Math.max(1, d.line),
    endColumn: Math.max(2, d.column + 16),
    message: d.message,
    severity:
      d.severity === 'error'
        ? monaco.MarkerSeverity.Error
        : d.severity === 'warning'
        ? monaco.MarkerSeverity.Warning
        : d.severity === 'info'
        ? monaco.MarkerSeverity.Info
        : monaco.MarkerSeverity.Hint,
    source: 'avr/gcc',
  }));
}
