# Orbital Compute

An educational engineering strategy game about radiation heat transfer in an orbital AI data center. First Light, the Mission 1 playtest, runs from spacecraft assembly through a live, two-minute flight and debrief.

Use Node 24 LTS with npm. From the repository root:

```sh
npm ci
npx playwright-core install chromium
npm run verify
```

Alternatively, if Chromium is already installed, set `CHROMIUM_PATH` to its executable or use the automatically detected `/usr/bin/chromium`. On Linux systems missing browser libraries, install Playwright's documented Chromium system dependencies. In a sandbox with a read-only home, use a writable npm cache, e.g. `npm ci --cache /tmp/orbital-npm-cache`.

- `npm run typecheck` checks the module contracts and compile-time fixtures.
- `npm test` checks construction, numerical benchmarks, resource accounting and graph integration.
- `npm run build` writes `dist/orbital-compute.html`. Open this file directly in a browser. Place parts by click, drag or keyboard. Use the Tool selector to trace routes, store parts or remove a link. First Light supplies a connected spacecraft and a 700-credit assembly grant. Reloading starts a fresh playtest.
- `npm run test:e2e` builds and opens the file in Chromium with networking offline. `npm run verify` runs all checks.

The [master specification](Orbital_Compute_Codex_Specification.md) governs behavior. [Roadmap](docs/ROADMAP.md) lists deliverables and acceptance gates. [Decisions](docs/DECISIONS.md) describes module boundaries, open questions and tuning work.

The offline browser suite also executes the built HTML in an offline page and checks all requests. If a managed Chromium policy blocks direct file navigation, the direct-file check reports a skip. Confirm it passes on an unrestricted test machine before certifying file-origin support.

## First Light instructor playtest

Open the built HTML. Review the supplied design, deploy, and select **performance**. At 75% utilization the Micro CPU requests 76.25 W and produces 14.25 useful tokens/s. Watch requested/actual watts, throughput, CPU and radiator temperatures, and net IR rejection. Pause, queue a different mode and resume. Switching tabs should leave the mission paused on return.

Complete the 60 simulated minutes and inspect the token target, heat balance and limits in debrief. Return to assembly, remove the starter strap, and repeat at boost to compare an isolated CPU. Check that the radiator still emits, the CPU throttles and shuts down, and no retry grants credits. Record the browser and whether opening the HTML directly from disk worked. Instructor approval of this loop closes P3.
