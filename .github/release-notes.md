Kasboek — a private, local-first budget app with an AI assistant built in. Your data stays on your computer, encrypted and locked to your computer and login.

## What’s new in 0.24.0

Everything in 0.23.0 is included. Kasboek still only gets fixes from here on, and the new app comes next.

**New**
- **A code for every error**: when something goes wrong, Kasboek now shows a short code (for example “Code: AUTH-003”) and a text in your language that says what to do.
- **A local log**: Kasboek keeps a log of what happened on this computer, with a privacy filter. In Settings → About you can **Open log folder** or **Save log…**. Nothing is sent anywhere.
- **Report a problem**: shows a preview of exactly what is included, and lets you **Save report…**, **Copy** it, or **Report on GitHub**. Reports on GitHub are public. The app adds no amounts, account numbers or names, and your own description is never put in the link.

**Better**
- Signing in says which code it asks for (for example “Code from your authenticator app”), codes pasted with spaces now work, sign-in errors are clearer and translated, and there is a “Can’t use Windows Hello / Touch ID? Use the recovery key” link.
- Updating:
  - The Claude connection (MCP bridge) is closed before installing, which fixes an update that could hang.
  - The progress shown is honest, and a stalled download is noticed.
  - Every update problem has a clear, translated message and a code.
  - The logs of a failed try are kept.
  - An install “for all users” (in Program Files) is detected, and you are pointed to the installer.
- Failed automatic backups now say why. A saved automatic backup no longer shows a message; Settings → Backups shows the last one.
- New warnings (a budget nearly spent, a balance that may go below zero) now show inside Kasboek: a short message, a dot on Overview and a line in the tray menu. They are shown once, also after a restart, and can be turned off in Settings → General.
- Small windows and zoom, and the keyboard in dialogs and messages, work better.
- Serif type is now used only for large titles, which makes small text easier to read.

**Privacy**
- System notifications are gone: nothing pops up outside the app, and Kasboek makes no sound for warnings.
- Nothing new leaves your computer. The log stays on this computer, and a problem report is only shared if you choose to share it.

If the in-app update fails, download the installer from the releases page and run it.

If you have 0.23.0, you get this version through the Update button.

## Download

| System | File |
|---|---|
| Windows (most PCs) | `Kasboek-…-win-x64.msi` |
| Windows on ARM (Snapdragon) | `Kasboek-…-win-arm64.msi` |
| macOS with Apple Silicon (M1 and later) | `Kasboek-…-mac-arm64.dmg` |
| macOS with an Intel chip | `Kasboek-…-mac-x64.dmg` |
| Linux | `.AppImage` (any distribution) or `.deb` (Debian/Ubuntu), x64 or arm64 |

All builds are 64-bit. Installing over an earlier version keeps your data. Kasboek needs nothing else installed. An export made on one system imports on any other with your login.

## First start

These builds are not yet signed with a certificate:
- **Windows** shows “Windows protected your PC”: click **More info → Run anyway**.
- **macOS** says it can’t verify the developer: **right-click Kasboek → Open**, once. On macOS 15 and later that shortcut no longer works: open **System Settings → Privacy & Security** and click **Open Anyway**.

## Good to know

- **Updating from 0.12 or 0.13**: their update window can’t be clicked, so download the installer from this page once. From 0.14 on, the "Update to …" button works.
- **Windows Hello** has been tested on a real Windows 11 computer. **Touch ID** has only been tested in simulation, not yet on a real Mac; please report anything odd.
- **Updating from 0.15.x** still uses the old update screen once (terminal windows may flash). From 0.16.1 on, the new update window is used.
- The **new update window** has been tried in a real update on Windows 11; please report anything odd.
- **PDF import** and the assistant’s PDF reading have only been tried on invented statements and two real layouts, not yet on a wide range of real bank PDFs.
