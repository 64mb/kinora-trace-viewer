# @kinora/trace-viewer

Playwright trace replay engine, vendored from
[microsoft/playwright](https://github.com/microsoft/playwright) (Apache-2.0),
plus kinora's own UI on top.

## Build and preview the 64mb trace viewer

This branch builds on Kinora `v0.29.0` (`fc46092d5e8d72bd0dacef1b7306bcd75ff4cc8f`).
Use Node.js 26.14.0 and pnpm 12.26.0, as pinned in the repository. From the
repository root:

```sh
pnpm --filter @kinora/trace-viewer... install --frozen-lockfile
env -u SENTRY_AUTH_TOKEN -u VITE_KINORA_SENTRY_DSN pnpm --filter @kinora/trace-viewer build
pnpm --filter @kinora/trace-viewer preview
```

Open `http://localhost:4173/trace/` and choose a trace ZIP or a ZIP containing
a Playwright HTML report and its `data/` directory. For a report, select a trace
in the list and use **Report traces** to return to the list.

The build writes `packages/trace-viewer/dist/`. Serve its contents under
`/trace/` on localhost or HTTPS so the service worker can replay traces. Serve
`.mjs` as JavaScript and keep the generated `report-loader/` directory together
with the rest of the output. The build obtains zip.js and its BSD-3-Clause
license from the pinned workspace dependency.

## Layout

- `src/core/` - **vendored** engine, synced from Playwright `v1.65.2`.
  - `isomorphic/` - snapshot engine + trace model + helpers (`packages/isomorphic` upstream)
  - `trace/` - local compatibility type re-exports for kinora imports
  - `protocol/channels.ts` - minimal hand-written subset of `@protocol/channels`
    (only the types the engine references; not vendored verbatim)
  - `protocol/structs.d.ts` - vendored protocol structs referenced by upstream trace helpers
  - `injected/` - the injected script and recorder (`packages/injected/src` upstream): snapshot picker,
    Playwright's selector generator and highlights
  - `recorder/recorderTypes.d.ts` - recorder types the injected recorder references
  - `ui/codegen.ts` - upstream's "Copy as Playwright" request codegen (`trace-viewer/src/ui`), used by the network details
- `src/sw/` - **vendored** service worker that serves trace resources into the
  snapshot iframe (`trace-viewer/src/sw`)
- `src/ui/` - **ours**. The Vue UI (to build). This is the part we own.

The `@isomorphic` / `@protocol` path aliases in `tsconfig.json` mirror upstream
so the vendored files compile unedited. `@trace` is kept as a small local
compatibility alias for kinora's UI imports.

## Updating the vendored engine

The vendored engine should usually track the exact `@playwright/test` version in
this workspace. To re-sync after bumping Playwright:

```bash
pnpm vendor:playwright-trace
pnpm --filter @kinora/trace-viewer typecheck
pnpm --filter @kinora/trace-viewer test
pnpm --filter @kinora/trace-viewer build
pnpm --filter @kinora/trace-viewer test:e2e
```

You rarely need to do this by hand: the **Playwright Update** workflow
(`.github/workflows/playwright-update.yml`) checks npm every 6 hours and opens a pull request
with the bump and the re-synced engine.

`pnpm vendor:playwright-trace:check` verifies that the checked-in files match the
installed Playwright version. CI runs it on every pull request.

## Local fixups (deltas from upstream)

Keep this list short; every entry is a re-sync cost.

1. `src/core/protocol/channels.ts` - hand-written minimal type stub instead of
   the full upstream `@protocol/channels` (which pulls the whole protocol).
2. `src/core/trace/*` - local type re-export shims for existing kinora imports.

The vendored files themselves are unedited. `@zip.js/zip.js` is pinned to
`2.7.29`: later 2.7.x split the `Entry` type into `FileEntry | DirectoryEntry`
(only files have `getData`), and 2.8+ also dropped the
`lib/zip-no-worker-inflate.js` subpath the service worker imports. Both would
force edits to vendored files, so the pin keeps them pristine. Renovate leaves it
alone (`renovate.json`). Upstream Playwright pins a newer zip.js (`2.7.73` as of
`v1.64.0`) that already has the split type, so following it would not help. If a Playwright sync starts using a zip.js
API that 2.7.29 lacks, the trace viewer typecheck and build in the Playwright
Update workflow fail and it opens an issue.

## Browser harness

`index.html` + `src/main.ts` register the service worker
(`vite.sw.config.ts` bundles `src/sw-main.ts` to `public/sw.bundle.js`), load a
trace from `public/fixtures/`, and render one DOM snapshot in an iframe. Run
`pnpm dev`. This is a throwaway proof; the real Vue UI replaces `src/main.ts`.

## License

Vendored files keep their original Apache-2.0 headers (Copyright Microsoft
Corporation). New code under `src/ui/` is MIT, matching the rest of kinora.

