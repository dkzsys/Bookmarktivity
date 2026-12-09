# Contributing to Bookmarktivity

Thanks for your interest in Bookmarktivity. Bug reports, feature ideas, documentation fixes and code changes are all welcome.

## Ways to help

- **Report a bug.** Open an [issue](https://github.com/dkzsys/Bookmarktivity/issues) with:
  - the app version (the release you installed, for example 0.4.7);
  - your operating system and version;
  - the browser and profile type involved;
  - the steps to reproduce it, what you expected, and what happened.

  Do not attach your real bookmarks or browser profile files. If a sample helps, make a small synthetic one.
- **Suggest a feature.** Open an issue that describes the problem you want solved before the solution you have in mind. Larger ideas can start in [Discussions](https://github.com/dkzsys/Bookmarktivity/discussions).
- **Ask a question.** Use [Discussions](https://github.com/dkzsys/Bookmarktivity/discussions) rather than an issue.
- **Report a security problem.** Do not open a public issue. Follow [SECURITY.md](SECURITY.md).

## Before you start on a change

For anything larger than a small fix, open or comment on an issue first, so we can agree on the approach before you spend time on it. [PRODUCT.md](PRODUCT.md) lists the confirmed scope and open product decisions, and [TECHNOLOGY.MD](TECHNOLOGY.MD) describes the stack and its boundaries.

## Project rules

These rules protect users' data and keep the code organised. Changes that break them won't be merged.

- **Read-only for browsers.** Bookmarktivity never writes to browser profile files. Any editing feature needs a recorded design for editing and recovery first.
- **Local folders are the user's only copy.** Changes to the local store must keep its safety rules: one transaction per change, forward-only migrations, never recreating or overwriting a database that fails to open, and tests with temporary directories. See [decision 0012](docs/decisions/0012-local-folders-in-sqlite.md).
- **Only enabled profiles.** Read only the profiles the user has turned on, and treat their contents as private.
- **Keep provenance.** Every bookmark keeps its browser and profile. A combined view must never silently merge distinct profiles.
- **No hard-coded profile paths.** Profile locations differ by operating system and configuration.
- **Synthetic data only.** Never commit real browser profiles, bookmarks, credentials or other personal data. Fixtures must be synthetic or sanitised.
- **Code in the right place.**
  - Browser-independent bookmark behaviour goes in `packages/core/`.
  - Code that reads one browser goes in that browser's adapter, for example `packages/browser-firefox/`.
  - Records shared by the adapters go in `packages/browser-model/`.
- **Record significant decisions.** A change to system boundaries or browser access gets a new decision record in [`docs/decisions/`](docs/decisions/). See [`docs/architecture.md`](docs/architecture.md) for the current design.

## Set up a development environment

Install Node.js 20 or later and a Rust toolchain. On macOS, also install the Xcode Command Line Tools (`xcode-select --install`). For Windows requirements, see [Build installers](README.md#build-installers) in the README.

```sh
git clone https://github.com/dkzsys/Bookmarktivity.git
cd Bookmarktivity
npm install
```

Run the desktop app in development mode:

```sh
npm run tauri -w @bookmarktivity/desktop -- dev
```

`npm run dev` starts a browser-only preview with synthetic bookmarks. It is enough for most interface work and never touches real profiles.

## Checks

Run the checks that cover what you changed before opening a pull request:

```sh
npm run typecheck                                                  # TypeScript
npm test                                                           # browser-neutral search tests
npm run build                                                      # frontend build
cargo test --manifest-path packages/browser-chromium/Cargo.toml    # likewise for browser-firefox and browser-safari
cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml      # native host
```

Add or update tests for behaviour you change. Tests live next to the code they cover, in `packages/core/` and in each `packages/browser-*` adapter.

## Pull requests

1. Fork the repository and create a branch from `main`.
2. Keep each pull request to one change. Small pull requests are reviewed faster.
3. Add a user-facing entry to [`CHANGELOG.md`](CHANGELOG.md) under `[Unreleased]`, in the right section (**Added**, **Changed** or **Fixed**). Describe what users will notice, in plain words.
4. In the pull request description, say what changed and why, list the checks you ran, and link the issue with `Closes #123` if there is one.
5. Write commit messages in the imperative mood, describing the change, for example "Lock re-read while a read is running".

## Licence

Bookmarktivity is released under the [MIT Licence](LICENSE). By contributing, you agree that your contributions are released under the same licence.
