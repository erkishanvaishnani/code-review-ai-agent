# Release notes

All notable changes to this project are documented here.

---

## [2.0.1]

### Added

- Added public GitHub repository link for issues and feedback: [https://github.com/erkishanvaishnani/code-review-ai-agent](https://github.com/erkishanvaishnani/code-review-ai-agent)

## [2.0.0]

### Fixed

- **Production install**: The published package now works when installed via `npm install`. Previously, the CLI tried to load `src/` at runtime, but only `dist/` and `scripts/` were included in the package, causing "Cannot find module" errors.
- **Git hooks**: Pre-commit (and pre-push) hooks now point to `dist/index.js` instead of `bin/runner.js`, so the hooks run correctly after install. Uninstall still correctly removes the hooks.

### Changed

- Build now bundles the full app from `entry.js` into a single `dist/index.js`, so no source files are required at runtime.
- README examples for running without the hook now use `dist/index.js`.

---

## [1.0.2]

- Initial releases.
