# AvrIDE

Lightweight Arduino IDE built with Electron, React, TypeScript, and Monaco.

## Windows 11

Download the latest x64 installer from [GitHub Releases](https://github.com/OneDevelopmentPL/avride/releases/latest):

- `AvrIDE Setup 0.1.0.exe` — interactive installer; lets you choose the installation directory.
- `AvrIDE 0.1.0.exe` — portable version; runs without installation.

The Windows builds are currently unsigned, so Windows may show a SmartScreen warning when launching them.

## Development

Requirements: Node.js and npm.

```sh
npm install
npm run dev
```

Build the application and package Windows x64 installers:

```sh
npm run package:win
```

Installers are written to `release/`.
