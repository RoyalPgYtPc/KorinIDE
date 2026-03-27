# Korin IDE 0.2.0

## First Public Release

Korin IDE 0.2.0 is the first public release of the app: a lightweight desktop code editor built with Electron and Monaco, with a focused workspace for editing, previewing, running, and iterating on code.

## Highlights

- Project explorer with folder open, refresh, file filtering, and inline file or folder creation.
- File management actions for rename, duplicate, and delete directly from the tree.
- Multi-tab editing with unsaved change indicators, save, save all, and close-tab shortcuts.
- Integrated terminal with streamed output, command history, clear, and stop controls.
- Live HTML preview with automatic refresh support for open page changes.
- Python run support for the active file when Python is available on PATH.
- Built-in AI assistant with presets for OpenAI or Codex, GitHub Copilot, GitHub Models, and custom endpoints.
- Git-aware AI actions for explaining code, improving code, debugging, generating tests, reviewing diffs, writing commit messages, and drafting pull request summaries.
- App settings for theme, font size, word wrap, minimap, live preview refresh, and terminal height.
- Multiple visual themes, branded startup splash, native app icons, and Windows packaging support.

## Included In This Release

- Windows desktop build.
- NSIS installer build.
- Portable Windows build.
- Unpacked build output for local testing.

## Notes

- AI features require your own API key or token, depending on provider.
- Python actions require a working Python installation available on PATH.
- Windows may show a SmartScreen warning until the app is code-signed.
- As the first public release, feedback on stability, usability, and packaging is especially valuable.
