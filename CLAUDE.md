# Working on Kasboek

## Every new installer build
Before starting the "Build installers" workflow, raise the version and commit it:
- `npm version <patch|minor> --no-git-tag-version` (updates package.json and package-lock.json).
  Patch for fixes only, minor when there are new features.
- Update `.github/release-notes.md` for that version.
- Commit, push, then start the build. Never build twice under the same version number.

## Coding work
The main conversation acts as project manager: it splits coding work into tasks and sends each one directly to the right `dev-team` specialist (`ux-designer` for anything the user sees, then `architect`, `implementer`, `test-writer`, `code-reviewer`, `security-reviewer`, `docs-writer`, plus `translator` for all UI text, `accessibility-auditor` after UI changes, and `release-manager` for every installer build), then combines their reports. Subagents can't start other subagents, so don't route work through `dev-team:project-manager`. Don't do coding work directly in the main conversation.

## Electron app only gets fixes
The Electron app (`claude/focused-pasteur-oeugzy`) gets fixes only: security patches and fixes the owner asks for (clearer errors, updater, sign-in, privacy and similar). New features go only into Finora, the Rust app, which lives in its own repository (github.com/divemost/Finora). Pure fixes are patch versions; a release with owner-requested fixes that add something visible may be a minor version (0.24.0 was).
