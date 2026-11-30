# Orbital Compute

Read the [approved v1.0 specification](Orbital_Compute_Codex_Specification.md) before changing behavior. Work one assigned milestone or bounded task at a time. Keep the roadmap and decision log current. Record and seek owner review for changes to mechanics, physics, or learning requirements.

- Use strict TypeScript and immutable, JSON-compatible domain data. Keep the thermal kernel deterministic and independent of UI, storage and wall time. Use SI with units in field names, Kelvin in radiation and seconds for simulation time.
- Construction compiles explicit thermal routes and surfaces. Keep structural reachability separate from conductance. Derive visuals and assessment evidence from computed rates and logged state.
- The release is one offline HTML file. Bundle all assets locally. Keep browser and storage APIs outside the solver. Preserve keyboard, pause and reduced-motion support.
- Use Node 24 LTS, run `npm ci` and `npm run verify`. See [README](README.md) for browser setup. Do not weaken acceptance tolerances to pass tests.
- See [design](docs/GAME_DESIGN.md), [physics](docs/PHYSICS.md), [learning](docs/LEARNING.md), [tasks and gates](docs/ROADMAP.md) and [decisions](docs/DECISIONS.md). Request independent review at physics and integration gates. Keep green milestones on feature branches for review. Push or publish only with owner approval.
