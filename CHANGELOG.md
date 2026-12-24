# Changelog

## 2.0.0

- First Marketplace-ready release under the Viper Tools publisher (viper-tools). Bilingual listing and installation/migration guidance.

- Mac-friendly scoped file clipboard and keyboard shortcuts: cut/copy/paste, duplicate, rename, delete and name/path filter.
- Batch file transfer, delete, path copy and Git stage/unstage with deduplication and no-overwrite guards.
- Search/filter, five sort modes, hidden files, compact directory chains and active-editor reveal.
- Open to Side, Finder/file manager reveal, and Find in Folder using VS Code commands.
- External drag data import with explicit confirmation and safe creation; optional ignored folder lazy expansion.
- Ordinary non-Git workspace roots with neutral icons and file management; Git-specific actions remain limited to Git repositories.
- Git Fetch and preserved Git status SVG palette. 26 automated tests.

## 1.2.0

- Add an integrated Git Files · SVG view to the native Explorer group, preserving the separate original view.
- File and directory create/rename/copy/move/delete, protected paths, explicit confirmations and no-overwrite safeguards.
- Internal drag-and-drop with confirmation; actual empty directory discovery.
- Stage/unstage selected paths, staged-only commit, confirmed upstream pull/push, HEAD diff and file commit history.
- Original status SVG icon style remains the default; optional file-type + Git status overlays.
- Native text badges remain optional but default off in favor of the SVG views.
- Expanded real-filesystem and real-Git tests; remote actions use confirmation and VS Code Git APIs.

## 1.1.1

- Use built-in VS Code workbench theme colors by default for native status badges, addressing monochrome rendering reported on macOS.
- Optional emoji fallback style (all badges within the FileDecoration two-code-unit limit).
- Existing custom color IDs remain available as an optional color source.
- Expanded test coverage for both native color palettes and badge styles.

## 1.1.0

- Colored Git status badges directly in the native Explorer, enabled automatically at startup.
- Green check marks on clean committed files, directory state aggregation and conflict priority.
- Native/status tree share one Git snapshot; native decorations work with custom tree hidden.
- Configurable native badge, clean-path and folder visibility.
- Theme-aware colors, no automatic changes to built-in Git decorations or user settings.
- More tests for native badge lookups, nested repositories, hidden-sidebar startup and settings.

## 1.0.0

- Independent Git status file tree with custom colored status icons.
- All Git-reported tracked/untracked paths, optional ignored paths and changed-only mode.
- Conflict, staged/unstaged, rename, deletion and directory aggregation.
- Repository branch/ahead/behind indicators from VS Code's Git extension.
- Read-only Git behavior, automatic refresh, English/Simplified Chinese labels.
