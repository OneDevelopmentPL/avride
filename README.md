# AvrIDE

Lightweight Arduino IDE built with Electron, React, TypeScript, and Monaco.

## Windows 11

Download the latest x64 installer from [GitHub Releases](https://github.com/OneDevelopmentPL/avride/releases/latest):

- `AvrIDE Setup` — interactive installer; lets you choose the installation directory.
- `AvrIDE` — portable version; runs without installation.

The Windows builds are currently unsigned, so Windows may show a SmartScreen warning when launching them.

The Windows releases bundle Arduino CLI 1.6.1, which AvrIDE uses automatically. Board platform cores are separate downloads; install the core for your board in the **Cores** panel (for example, `arduino:avr`) before compiling.
See [third-party notices](./THIRD_PARTY_NOTICES.md) for Arduino CLI licensing and source.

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
