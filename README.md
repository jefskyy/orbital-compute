# Orbital Compute

An educational engineering strategy game about radiation heat transfer in an orbital AI data center. The current build opens an interactive assembly bay. The first mission loop is scheduled for P3.

Use Node 24 LTS with npm. From the repository root:

```sh
npm ci
npx playwright-core install chromium
npm run verify
```

Alternatively, if Chromium is already installed, set `CHROMIUM_PATH` to its executable or use the automatically detected `/usr/bin/chromium`. On Linux systems missing browser libraries, install Playwright's documented Chromium system dependencies. In a sandbox with a read-only home, use a writable npm cache, e.g. `npm ci --cache /tmp/orbital-npm-cache`.

- `npm run typecheck` checks the module contracts and compile-time fixtures.
- `npm test` checks construction, numerical benchmarks, resource accounting and graph integration.
- `npm run build` writes `dist/orbital-compute.html`. Open this file directly in a browser. Place parts by click, drag or keyboard. Use the Tool selector to trace routes, store parts or remove a link. The fixture budget is 1,800 credits; reloading starts a fresh assembly.
- `npm run test:e2e` builds and opens the file in Chromium with networking offline. `npm run verify` runs all checks.

The [master specification](Orbital_Compute_Codex_Specification.md) governs behavior. [Roadmap](docs/ROADMAP.md) lists deliverables and acceptance gates. [Decisions](docs/DECISIONS.md) describes module boundaries, open questions and tuning work.

The offline browser suite also executes the built HTML in an offline page and checks all requests. If a managed Chromium policy blocks direct file navigation, the direct-file check reports a skip. Confirm it passes on an unrestricted test machine before certifying file-origin support.
