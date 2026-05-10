# Contributing to serialpilot-drivers

Thanks for considering a contribution. This repo holds higher-level device drivers built on [SerialPilot](https://github.com/serialpilot/serialpilot).

## Quick start

```sh
npm install
npm run lint
npm run typecheck
npm test
```

All three must pass before opening a PR.

## Adding a driver

Drivers live in `drivers/<name>/` and are published as `@serialpilot/driver-<name>`. Each driver:

1. Has a `src/protocol.ts` that is **I/O-free** — protocol encoding/decoding only.
2. Extends `Device` from `@serialpilot/driver-kit` and accepts an injected transport.
3. Tests against `MockTransport` from `@serialpilot/driver-kit` — never against a real port in CI.
4. Ships a `README.md` with a working ≤ 30-line quickstart and an example under `examples/`.
5. Targets ≥ 90% line coverage.

## Releases

We use [Changesets](https://github.com/changesets/changesets). When your PR has a user-visible change, run `npx changeset` and commit the generated file. Releases happen automatically on merge to `main`.

## Hardware-in-the-loop tests

Set `HW_<DRIVER>_PORT` env vars and run `npm run test:hw`. Skipped on CI.

## Code of conduct

See [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
