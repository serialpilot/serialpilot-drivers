# Phase 0 — Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up the `serialpilot-drivers` monorepo with full toolchain (npm workspaces + lerna + changesets + ESLint 9 + TypeScript strict + mocha/nyc + tsx), CI green on Node 20/22/24 across ubuntu/macOS/windows, and ship `@serialpilot/driver-kit` v0.1.0 — a tiny shared module exposing `Device`, `MockTransport`, event taxonomy types, and a debug-namespaced `Logger`. No flagship drivers yet; this phase only proves the foundation.

**Architecture:** Mirror the tooling stack of the existing `serialpilot` repo (npm workspaces + lerna + changesets, ESLint 9 flat, TypeScript strict via `@tsconfig/node24`, mocha + chai + sinon + nyc, tsx for direct `.ts` execution, OIDC publish). `driver-kit` is a single workspace package under `packages/driver-kit/` with `src/` layout. `Device` is an abstract `EventEmitter` subclass driven by an injected `Transport` interface; `MockTransport` is a pure-memory implementation used by every future driver's tests. Driver-kit has zero runtime dependencies on `serialpilot` itself — drivers will adapt the published `serialpilot` port to the `Transport` interface in later phases.

**Tech Stack:** TypeScript 5.9 strict · Node ≥ 20 · npm workspaces · lerna 9 · @changesets/cli 2.31 · mocha 11 · chai 6 · sinon 21 · nyc 17 · ESLint 9 (flat) + typescript-eslint + @stylistic + eslint-plugin-mocha · tsx 4 · debug 4

**Repo state at start:** First commit (`175b692`) exists containing only `docs/superpowers/specs/2026-05-09-driver-flagships-design.md`. Empty otherwise. Branch: `main`. No remote yet.

---

## File Structure

```
serialpilot-drivers/
├── .changeset/
│   ├── README.md
│   └── config.json
├── .github/
│   └── workflows/
│       ├── ci.yml
│       └── release.yml
├── .gitignore
├── .mocharc.cjs
├── .nvmrc
├── docs/superpowers/
│   ├── specs/2026-05-09-driver-flagships-design.md   (exists)
│   └── plans/2026-05-09-phase-0-foundation.md        (this file)
├── packages/
│   └── driver-kit/
│       ├── src/
│       │   ├── index.ts
│       │   ├── Device.ts
│       │   ├── MockTransport.ts
│       │   ├── Transport.ts
│       │   ├── events.ts
│       │   ├── logger.ts
│       │   ├── Device.test.ts
│       │   ├── MockTransport.test.ts
│       │   └── logger.test.ts
│       ├── package.json
│       ├── tsconfig.json
│       ├── README.md
│       └── CHANGELOG.md
├── CODE_OF_CONDUCT.md
├── CONTRIBUTING.md
├── eslint.config.mjs
├── lerna.json
├── LICENSE
├── package.json
├── README.md
├── SECURITY.md
└── tsconfig.json
```

**File responsibilities:**
- Root configs (package.json, tsconfig.json, eslint.config.mjs, .mocharc.cjs, lerna.json) define the monorepo's tool baseline.
- `packages/driver-kit/src/Transport.ts` — minimal duplex interface that drivers consume.
- `packages/driver-kit/src/Device.ts` — abstract `EventEmitter` base with state machine; depends only on `Transport`.
- `packages/driver-kit/src/MockTransport.ts` — testable, in-memory `Transport` implementation.
- `packages/driver-kit/src/events.ts` — string-literal union types for the shared event taxonomy.
- `packages/driver-kit/src/logger.ts` — debug-namespaced logger factory.
- `packages/driver-kit/src/index.ts` — public re-exports.
- `*.test.ts` colocated with sources (matches mocharc glob).

---

## Task 1: Bootstrap root tooling

**Files:**
- Create: `.gitignore`, `.nvmrc`, `package.json`, `tsconfig.json`, `.mocharc.cjs`, `lerna.json`

- [ ] **Step 1.1: Create `.gitignore`**

```
node_modules/
dist/
lib/
coverage/
.nyc_output/
*.log
.DS_Store
.env
.env.*
!.env.example
*.tsbuildinfo
.tsbuildinfo
.idea/
.vscode/
```

- [ ] **Step 1.2: Create `.nvmrc`**

```
20
```

- [ ] **Step 1.3: Create `package.json`**

```json
{
  "name": "serialpilot-drivers-monorepo",
  "private": true,
  "version": "0.0.0",
  "description": "Higher-level device drivers for SerialPilot — GRBL, GPS/NMEA, ESP flasher.",
  "engines": {
    "node": ">=20.0.0"
  },
  "packageManager": "npm@10.9.2",
  "license": "MIT",
  "scripts": {
    "build": "lerna run build",
    "format": "eslint --fix",
    "lint": "eslint",
    "outdated": "lerna exec --no-bail npm outdated && npm outdated",
    "publish": "changeset publish",
    "release": "changeset publish",
    "version": "changeset version",
    "changeset": "changeset",
    "test": "nyc --reporter lcov --reporter text mocha",
    "test:watch": "mocha -w",
    "typecheck": "lerna exec tsc"
  },
  "repository": {
    "type": "git",
    "url": "git+https://github.com/serialpilot/serialpilot-drivers.git"
  },
  "homepage": "https://github.com/serialpilot/serialpilot-drivers#readme",
  "bugs": "https://github.com/serialpilot/serialpilot-drivers/issues",
  "workspaces": [
    "packages/*",
    "drivers/*"
  ],
  "devDependencies": {
    "@changesets/cli": "2.31.0",
    "@eslint/js": "9.39.2",
    "@stylistic/eslint-plugin": "5.6.1",
    "@tsconfig/node24": "24.0.3",
    "@types/chai": "5.2.3",
    "@types/debug": "4.1.12",
    "@types/mocha": "10.0.10",
    "@types/node": "25.0.3",
    "@types/sinon": "21.0.0",
    "chai": "6.2.2",
    "eslint": "9.39.2",
    "eslint-plugin-mocha": "11.2.0",
    "globals": "15.14.0",
    "lerna": "9.0.7",
    "mocha": "11.7.5",
    "nyc": "17.1.0",
    "sinon": "21.0.1",
    "tsx": "4.20.6",
    "typescript": "5.9.3",
    "typescript-eslint": "8.51.0"
  }
}
```

- [ ] **Step 1.4: Create root `tsconfig.json`**

```json
{
  "extends": "@tsconfig/node24/tsconfig.json",
  "compilerOptions": {
    "baseUrl": ".",
    "paths": {
      "@serialpilot/driver-kit": ["packages/driver-kit/src"]
    },
    "allowJs": false,
    "checkJs": false,
    "noEmit": true
  }
}
```

- [ ] **Step 1.5: Create `.mocharc.cjs`**

```js
module.exports = {
  'node-option': ['import=tsx'],
  spec: ['packages/*/src/**/*.test.ts', 'drivers/*/src/**/*.test.ts'],
  bail: false,
  reporter: 'spec',
}
```

- [ ] **Step 1.6: Create `lerna.json`**

```json
{
  "packages": [
    "packages/*",
    "drivers/*"
  ],
  "command": {
    "publish": {
      "conventionalCommits": true
    }
  },
  "version": "0.1.0",
  "$schema": "node_modules/lerna/schemas/lerna-schema.json"
}
```

- [ ] **Step 1.7: Install dependencies**

Run: `npm install`
Expected: `package-lock.json` created; `node_modules/` populated; no errors. (npm will warn that `workspaces` glob `drivers/*` matches no packages — that's fine for now.)

- [ ] **Step 1.8: Commit**

```bash
git add .gitignore .nvmrc package.json package-lock.json tsconfig.json .mocharc.cjs lerna.json
git commit -m "chore: bootstrap root toolchain (workspaces, ts, mocha, lerna)"
```

---

## Task 2: License & governance docs

**Files:**
- Create: `LICENSE`, `README.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`

- [ ] **Step 2.1: Create `LICENSE`**

```
MIT License

Copyright (c) 2026 Ritesh Rana

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

- [ ] **Step 2.2: Create `README.md`**

```markdown
# serialpilot-drivers

Higher-level device drivers built on [SerialPilot](https://github.com/serialpilot/serialpilot).

This repo is the home of:

- **`@serialpilot/driver-kit`** — small shared building blocks: `Device` base class, `MockTransport` for tests, debug logger.
- **`@serialpilot/driver-grbl`** — GRBL CNC controller driver. *(coming in Phase 2)*
- **`@serialpilot/driver-gps`** — NMEA 0183 GPS receiver driver. *(coming in Phase 1)*
- **`@serialpilot/driver-esp-flasher`** — ESP32 / ESP8266 ROM-bootloader flasher. *(coming in Phase 3)*

Drivers consume the published `serialpilot` and `@serialpilot/*` packages from npm. The core toolkit lives in [`serialpilot/serialpilot`](https://github.com/serialpilot/serialpilot).

## Status

Phase 0 — Foundation. Toolchain, CI, and `driver-kit` only.

## Developing

```sh
git clone git@github.com:serialpilot/serialpilot-drivers.git
cd serialpilot-drivers
npm install
npm test
```

## License

MIT — see [LICENSE](LICENSE).
```

- [ ] **Step 2.3: Create `CONTRIBUTING.md`**

```markdown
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
```

- [ ] **Step 2.4: Create `CODE_OF_CONDUCT.md`**

```markdown
# Code of Conduct

This project follows the [Contributor Covenant v2.1](https://www.contributor-covenant.org/version/2/1/code_of_conduct/).

Report incidents to **contact@riteshrana.engineer**.
```

- [ ] **Step 2.5: Create `SECURITY.md`**

```markdown
# Security Policy

If you discover a security vulnerability, please **do not** open a public issue. Email **contact@riteshrana.engineer** with details and we'll respond within 7 days.

Supported: the latest minor of each published `@serialpilot/driver-*` package.
```

- [ ] **Step 2.6: Commit**

```bash
git add LICENSE README.md CONTRIBUTING.md CODE_OF_CONDUCT.md SECURITY.md
git commit -m "docs: add license, README, and governance docs"
```

---

## Task 3: Configure Changesets

**Files:**
- Create: `.changeset/config.json`, `.changeset/README.md`

- [ ] **Step 3.1: Create `.changeset/config.json`**

```json
{
  "$schema": "https://unpkg.com/@changesets/config@3.0.0/schema.json",
  "changelog": "@changesets/cli/changelog",
  "commit": false,
  "fixed": [],
  "linked": [],
  "access": "public",
  "baseBranch": "main",
  "updateInternalDependencies": "patch",
  "ignore": [],
  "privatePackages": {
    "version": false,
    "tag": false
  }
}
```

- [ ] **Step 3.2: Create `.changeset/README.md`**

```markdown
# Changesets

This directory holds changeset files used by [@changesets/cli](https://github.com/changesets/changesets) to manage versioning and changelogs.

To add a changeset for your PR: `npx changeset` and follow the prompts. Commit the generated `.md` file alongside your changes.
```

- [ ] **Step 3.3: Commit**

```bash
git add .changeset/
git commit -m "chore: configure changesets"
```

---

## Task 4: ESLint 9 flat config

**Files:**
- Create: `eslint.config.mjs`

- [ ] **Step 4.1: Create `eslint.config.mjs`**

```js
import globals from 'globals'
import pluginJs from '@eslint/js'
import tseslint from 'typescript-eslint'
import mocha from 'eslint-plugin-mocha'
import stylistic from '@stylistic/eslint-plugin'

/** @type {import('eslint').Linter.Config[]} */
export default [
  {
    ignores: ['**/dist/', '**/lib/', '**/*.js', '**/coverage/', '**/.nyc_output/'],
  },
  { languageOptions: { globals: globals.node } },
  pluginJs.configs.recommended,
  ...tseslint.configs.recommended,
  mocha.configs.recommended,
  stylistic.configs['recommended'],
  {
    rules: {
      'mocha/no-mocha-arrows': 'off',
      'mocha/no-setup-in-describe': 'off',
      'mocha/no-exclusive-tests': 'error',
      '@stylistic/arrow-parens': ['error', 'as-needed'],
      '@stylistic/brace-style': ['error', '1tbs', { allowSingleLine: true }],
      '@stylistic/quotes': ['error', 'single', { avoidEscape: true }],
      'object-shorthand': ['error', 'always', { avoidQuotes: true }],
      '@typescript-eslint/no-require-imports': 'error',
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },
  {
    files: ['**/*.test.ts'],
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
      'mocha/consistent-spacing-between-blocks': 'off',
      '@stylistic/max-statements-per-line': 'off',
    },
  },
  {
    files: ['**/*.cjs'],
    rules: {
      '@stylistic/quote-props': 'off',
    },
  },
]
```

- [ ] **Step 4.2: Run lint to confirm config is valid**

Run: `npx eslint --print-config eslint.config.mjs > /dev/null && echo OK`
Expected: `OK`. (No files to lint yet — this just validates the config parses.)

- [ ] **Step 4.3: Commit**

```bash
git add eslint.config.mjs
git commit -m "chore: configure ESLint 9 flat config"
```

---

## Task 5: Scaffold `@serialpilot/driver-kit` package

**Files:**
- Create: `packages/driver-kit/package.json`, `packages/driver-kit/tsconfig.json`, `packages/driver-kit/README.md`, `packages/driver-kit/CHANGELOG.md`, `packages/driver-kit/src/index.ts`

- [ ] **Step 5.1: Create `packages/driver-kit/package.json`**

```json
{
  "name": "@serialpilot/driver-kit",
  "version": "0.1.0",
  "description": "Tiny shared building blocks for serialpilot device drivers — Device base, MockTransport, event taxonomy, logger.",
  "type": "module",
  "main": "./src/index.ts",
  "types": "./src/index.ts",
  "exports": {
    ".": {
      "types": "./src/index.ts",
      "default": "./src/index.ts"
    }
  },
  "files": [
    "src/",
    "!src/**/*.test.ts"
  ],
  "scripts": {
    "build": "tsc --noEmit",
    "test": "mocha"
  },
  "dependencies": {
    "debug": "4.3.7"
  },
  "devDependencies": {
    "@types/debug": "4.1.12",
    "@types/node": "25.0.3"
  },
  "engines": {
    "node": ">=20.0.0"
  },
  "license": "MIT",
  "repository": {
    "type": "git",
    "url": "git+https://github.com/serialpilot/serialpilot-drivers.git",
    "directory": "packages/driver-kit"
  },
  "publishConfig": {
    "access": "public"
  },
  "keywords": ["serialpilot", "driver", "serial", "embedded"]
}
```

- [ ] **Step 5.2: Create `packages/driver-kit/tsconfig.json`**

```json
{
  "extends": "../../tsconfig.json",
  "compilerOptions": {
    "rootDir": "./src"
  },
  "include": ["src/**/*.ts"]
}
```

- [ ] **Step 5.3: Create `packages/driver-kit/README.md`**

```markdown
# @serialpilot/driver-kit

Tiny shared building blocks for [SerialPilot](https://github.com/serialpilot/serialpilot) device drivers.

> ⚠️ This package is intentionally small. It is **not** an SDK or framework. It exists so the three flagship drivers (GRBL, GPS, ESP-flasher) don't duplicate basic plumbing.

## What's exported

- `Device` — abstract `EventEmitter` subclass with an `open → opening → open → closing → closed` state machine.
- `MockTransport` — in-memory `Transport` implementation used by every driver's tests.
- `Transport` — the duplex interface drivers expect from a port.
- `EventName`, `DeviceEvent` — shared event taxonomy types.
- `createLogger(namespace)` — debug-namespaced logger factory (`serialpilot:driver:<name>`).

## Install

```sh
npm install @serialpilot/driver-kit
```

## Example

```ts
import { Device, MockTransport, createLogger } from '@serialpilot/driver-kit'

const log = createLogger('mydriver')
const transport = new MockTransport()

class MyDriver extends Device {
  async open() {
    log('opening')
    await super.open()
  }
}
```

## License

MIT
```

- [ ] **Step 5.4: Create `packages/driver-kit/CHANGELOG.md`**

```markdown
# @serialpilot/driver-kit

## 0.1.0

### Minor Changes

- Initial release. `Device` base class, `MockTransport`, `Transport` interface, event taxonomy types, `createLogger` factory.
```

- [ ] **Step 5.5: Create empty `packages/driver-kit/src/index.ts`**

```ts
export {}
```

- [ ] **Step 5.6: Refresh workspaces**

Run: `npm install`
Expected: workspace symlinks for `@serialpilot/driver-kit`; lockfile updated; no errors.

- [ ] **Step 5.7: Commit**

```bash
git add packages/driver-kit/ package.json package-lock.json
git commit -m "feat(driver-kit): scaffold package skeleton at v0.1.0"
```

---

## Task 6: Implement `createLogger` (TDD)

**Files:**
- Create: `packages/driver-kit/src/logger.ts`, `packages/driver-kit/src/logger.test.ts`

- [ ] **Step 6.1: Write the failing test**

`packages/driver-kit/src/logger.test.ts`:

```ts
import { expect } from 'chai'
import { createLogger } from './logger.ts'

describe('createLogger', () => {
  it('returns a callable logger', () => {
    const log = createLogger('test')
    expect(log).to.be.a('function')
  })

  it('namespaces under serialpilot:driver:', () => {
    const log = createLogger('grbl')
    expect(log.namespace).to.equal('serialpilot:driver:grbl')
  })

  it('exposes an enabled flag from debug', () => {
    const log = createLogger('whatever')
    expect(log).to.have.property('enabled')
  })
})
```

- [ ] **Step 6.2: Run the test to verify it fails**

Run: `npx mocha packages/driver-kit/src/logger.test.ts`
Expected: FAIL — `Cannot find module './logger.ts'`.

- [ ] **Step 6.3: Implement `logger.ts`**

`packages/driver-kit/src/logger.ts`:

```ts
import debug from 'debug'

export type Logger = debug.Debugger

export function createLogger(name: string): Logger {
  return debug(`serialpilot:driver:${name}`)
}
```

- [ ] **Step 6.4: Run the test to verify it passes**

Run: `npx mocha packages/driver-kit/src/logger.test.ts`
Expected: PASS — 3 passing.

- [ ] **Step 6.5: Commit**

```bash
git add packages/driver-kit/src/logger.ts packages/driver-kit/src/logger.test.ts
git commit -m "feat(driver-kit): add namespaced createLogger"
```

---

## Task 7: Define event taxonomy types

**Files:**
- Create: `packages/driver-kit/src/events.ts`

- [ ] **Step 7.1: Implement `events.ts`**

`packages/driver-kit/src/events.ts`:

```ts
export type DeviceState = 'closed' | 'opening' | 'open' | 'closing' | 'error'

export type BaseEventName = 'open' | 'close' | 'error' | 'state' | 'data'

export interface BaseEventPayloads {
  open: []
  close: []
  error: [error: Error]
  state: [state: DeviceState]
  data: [chunk: Buffer]
}

export interface DriverError extends Error {
  code: string
  cause?: unknown
}

export function makeDriverError(code: string, message: string, cause?: unknown): DriverError {
  const err = new Error(message) as DriverError
  err.code = code
  if (cause !== undefined) err.cause = cause
  return err
}
```

- [ ] **Step 7.2: Run typecheck to verify the types compile**

Run: `cd packages/driver-kit && npx tsc --noEmit && cd ../..`
Expected: no output, exit 0.

- [ ] **Step 7.3: Commit**

```bash
git add packages/driver-kit/src/events.ts
git commit -m "feat(driver-kit): add event taxonomy types and DriverError helper"
```

---

## Task 8: Define the `Transport` interface

**Files:**
- Create: `packages/driver-kit/src/Transport.ts`

- [ ] **Step 8.1: Implement `Transport.ts`**

`packages/driver-kit/src/Transport.ts`:

```ts
export interface Transport {
  readonly isOpen: boolean
  open(): Promise<void>
  close(): Promise<void>
  write(data: Uint8Array | string): Promise<void>
  on(event: 'data', listener: (chunk: Buffer) => void): this
  on(event: 'error', listener: (err: Error) => void): this
  on(event: 'close', listener: () => void): this
  off(event: string, listener: (...args: unknown[]) => void): this
}
```

- [ ] **Step 8.2: Run typecheck**

Run: `cd packages/driver-kit && npx tsc --noEmit && cd ../..`
Expected: no output, exit 0.

- [ ] **Step 8.3: Commit**

```bash
git add packages/driver-kit/src/Transport.ts
git commit -m "feat(driver-kit): add Transport interface"
```

---

## Task 9: Implement `Device` state machine (TDD)

**Files:**
- Create: `packages/driver-kit/src/Device.ts`, `packages/driver-kit/src/Device.test.ts`

- [ ] **Step 9.1: Write the failing test**

`packages/driver-kit/src/Device.test.ts`:

```ts
import { expect } from 'chai'
import { EventEmitter } from 'node:events'
import { Device } from './Device.ts'
import type { Transport } from './Transport.ts'

class FakeTransport extends EventEmitter implements Transport {
  isOpen = false
  openCalls = 0
  closeCalls = 0
  written: (Uint8Array | string)[] = []
  async open() { this.openCalls += 1; this.isOpen = true }
  async close() { this.closeCalls += 1; this.isOpen = false; this.emit('close') }
  async write(d: Uint8Array | string) { this.written.push(d) }
}

class TestDevice extends Device {}

describe('Device', () => {
  it('starts in state "closed"', () => {
    const t = new FakeTransport()
    const d = new TestDevice(t)
    expect(d.state).to.equal('closed')
  })

  it('transitions closed → opening → open on open()', async () => {
    const t = new FakeTransport()
    const d = new TestDevice(t)
    const states: string[] = []
    d.on('state', s => states.push(s))
    await d.open()
    expect(states).to.deep.equal(['opening', 'open'])
    expect(d.state).to.equal('open')
    expect(t.openCalls).to.equal(1)
  })

  it('transitions open → closing → closed on close()', async () => {
    const t = new FakeTransport()
    const d = new TestDevice(t)
    await d.open()
    const states: string[] = []
    d.on('state', s => states.push(s))
    await d.close()
    expect(states).to.deep.equal(['closing', 'closed'])
    expect(d.state).to.equal('closed')
    expect(t.closeCalls).to.equal(1)
  })

  it('emits "open" event after open()', async () => {
    const t = new FakeTransport()
    const d = new TestDevice(t)
    let opened = false
    d.on('open', () => { opened = true })
    await d.open()
    expect(opened).to.be.true
  })

  it('forwards transport "data" events as device "data" events', async () => {
    const t = new FakeTransport()
    const d = new TestDevice(t)
    await d.open()
    const chunks: Buffer[] = []
    d.on('data', c => chunks.push(c))
    t.emit('data', Buffer.from([1, 2, 3]))
    expect(chunks).to.have.length(1)
    expect(chunks[0]).to.deep.equal(Buffer.from([1, 2, 3]))
  })

  it('forwards transport "error" events as device "error" events', async () => {
    const t = new FakeTransport()
    const d = new TestDevice(t)
    await d.open()
    const errors: Error[] = []
    d.on('error', e => errors.push(e))
    const boom = new Error('boom')
    t.emit('error', boom)
    expect(errors).to.deep.equal([boom])
  })

  it('throws if open() is called twice', async () => {
    const t = new FakeTransport()
    const d = new TestDevice(t)
    await d.open()
    let threw: unknown
    try { await d.open() } catch (e) { threw = e }
    expect(threw).to.be.instanceOf(Error)
    expect((threw as Error).message).to.match(/already open/i)
  })

  it('is a no-op to call close() when already closed', async () => {
    const t = new FakeTransport()
    const d = new TestDevice(t)
    await d.close()
    expect(d.state).to.equal('closed')
    expect(t.closeCalls).to.equal(0)
  })
})
```

- [ ] **Step 9.2: Run the test to verify it fails**

Run: `npx mocha packages/driver-kit/src/Device.test.ts`
Expected: FAIL — `Cannot find module './Device.ts'`.

- [ ] **Step 9.3: Implement `Device.ts`**

`packages/driver-kit/src/Device.ts`:

```ts
import { EventEmitter } from 'node:events'
import type { Transport } from './Transport.ts'
import type { DeviceState } from './events.ts'

export abstract class Device extends EventEmitter {
  #state: DeviceState = 'closed'
  protected readonly transport: Transport

  constructor(transport: Transport) {
    super()
    this.transport = transport
  }

  get state(): DeviceState {
    return this.#state
  }

  async open(): Promise<void> {
    if (this.#state === 'open' || this.#state === 'opening') {
      throw new Error('Device is already open')
    }
    this.#setState('opening')
    this.#wireTransport()
    try {
      await this.transport.open()
      this.#setState('open')
      this.emit('open')
    } catch (err) {
      this.#setState('error')
      throw err
    }
  }

  async close(): Promise<void> {
    if (this.#state === 'closed' || this.#state === 'closing') return
    this.#setState('closing')
    try {
      await this.transport.close()
    } finally {
      this.#unwireTransport()
      this.#setState('closed')
      this.emit('close')
    }
  }

  #onTransportData = (chunk: Buffer) => { this.emit('data', chunk) }
  #onTransportError = (err: Error) => { this.emit('error', err) }
  #onTransportClose = () => {
    if (this.#state !== 'closed' && this.#state !== 'closing') {
      this.#unwireTransport()
      this.#setState('closed')
      this.emit('close')
    }
  }

  #wireTransport() {
    this.transport.on('data', this.#onTransportData)
    this.transport.on('error', this.#onTransportError)
    this.transport.on('close', this.#onTransportClose)
  }

  #unwireTransport() {
    this.transport.off('data', this.#onTransportData as never)
    this.transport.off('error', this.#onTransportError as never)
    this.transport.off('close', this.#onTransportClose as never)
  }

  #setState(next: DeviceState) {
    this.#state = next
    this.emit('state', next)
  }
}
```

- [ ] **Step 9.4: Run the test to verify it passes**

Run: `npx mocha packages/driver-kit/src/Device.test.ts`
Expected: PASS — 8 passing.

- [ ] **Step 9.5: Commit**

```bash
git add packages/driver-kit/src/Device.ts packages/driver-kit/src/Device.test.ts
git commit -m "feat(driver-kit): add Device base class with state machine"
```

---

## Task 10: Implement `MockTransport` (TDD)

**Files:**
- Create: `packages/driver-kit/src/MockTransport.ts`, `packages/driver-kit/src/MockTransport.test.ts`

- [ ] **Step 10.1: Write the failing test**

`packages/driver-kit/src/MockTransport.test.ts`:

```ts
import { expect } from 'chai'
import { MockTransport } from './MockTransport.ts'

describe('MockTransport', () => {
  it('starts closed', () => {
    const t = new MockTransport()
    expect(t.isOpen).to.be.false
  })

  it('open() flips isOpen to true', async () => {
    const t = new MockTransport()
    await t.open()
    expect(t.isOpen).to.be.true
  })

  it('close() flips isOpen to false and emits close', async () => {
    const t = new MockTransport()
    await t.open()
    let closed = false
    t.on('close', () => { closed = true })
    await t.close()
    expect(t.isOpen).to.be.false
    expect(closed).to.be.true
  })

  it('write() rejects when closed', async () => {
    const t = new MockTransport()
    let threw: unknown
    try { await t.write('x') } catch (e) { threw = e }
    expect(threw).to.be.instanceOf(Error)
  })

  it('write() records bytes to the writeLog as Buffer', async () => {
    const t = new MockTransport()
    await t.open()
    await t.write('hi')
    await t.write(new Uint8Array([1, 2]))
    expect(t.writeLog).to.have.length(2)
    expect(t.writeLog[0]).to.deep.equal(Buffer.from('hi'))
    expect(t.writeLog[1]).to.deep.equal(Buffer.from([1, 2]))
  })

  it('inject() emits data event and feeds the device side', async () => {
    const t = new MockTransport()
    await t.open()
    const chunks: Buffer[] = []
    t.on('data', c => chunks.push(c))
    t.inject(Buffer.from([0xAA, 0xBB]))
    expect(chunks).to.have.length(1)
    expect(chunks[0]).to.deep.equal(Buffer.from([0xAA, 0xBB]))
  })

  it('inject() throws when transport is closed', () => {
    const t = new MockTransport()
    expect(() => t.inject(Buffer.from([1]))).to.throw()
  })

  it('clearWriteLog() empties the writeLog', async () => {
    const t = new MockTransport()
    await t.open()
    await t.write('x')
    t.clearWriteLog()
    expect(t.writeLog).to.deep.equal([])
  })
})
```

- [ ] **Step 10.2: Run the test to verify it fails**

Run: `npx mocha packages/driver-kit/src/MockTransport.test.ts`
Expected: FAIL — `Cannot find module './MockTransport.ts'`.

- [ ] **Step 10.3: Implement `MockTransport.ts`**

`packages/driver-kit/src/MockTransport.ts`:

```ts
import { EventEmitter } from 'node:events'
import type { Transport } from './Transport.ts'

export class MockTransport extends EventEmitter implements Transport {
  #open = false
  readonly writeLog: Buffer[] = []

  get isOpen(): boolean {
    return this.#open
  }

  async open(): Promise<void> {
    this.#open = true
  }

  async close(): Promise<void> {
    this.#open = false
    this.emit('close')
  }

  async write(data: Uint8Array | string): Promise<void> {
    if (!this.#open) throw new Error('MockTransport is not open')
    const buf = typeof data === 'string' ? Buffer.from(data) : Buffer.from(data)
    this.writeLog.push(buf)
  }

  inject(chunk: Buffer): void {
    if (!this.#open) throw new Error('MockTransport is not open')
    this.emit('data', chunk)
  }

  injectError(err: Error): void {
    this.emit('error', err)
  }

  clearWriteLog(): void {
    this.writeLog.length = 0
  }
}
```

- [ ] **Step 10.4: Run the test to verify it passes**

Run: `npx mocha packages/driver-kit/src/MockTransport.test.ts`
Expected: PASS — 8 passing.

- [ ] **Step 10.5: Commit**

```bash
git add packages/driver-kit/src/MockTransport.ts packages/driver-kit/src/MockTransport.test.ts
git commit -m "feat(driver-kit): add in-memory MockTransport for tests"
```

---

## Task 11: Wire `driver-kit` public exports

**Files:**
- Modify: `packages/driver-kit/src/index.ts`

- [ ] **Step 11.1: Replace `index.ts` content**

`packages/driver-kit/src/index.ts`:

```ts
export { Device } from './Device.ts'
export { MockTransport } from './MockTransport.ts'
export { createLogger } from './logger.ts'
export type { Logger } from './logger.ts'
export type { Transport } from './Transport.ts'
export type {
  DeviceState,
  BaseEventName,
  BaseEventPayloads,
  DriverError,
} from './events.ts'
export { makeDriverError } from './events.ts'
```

- [ ] **Step 11.2: Verify entry compiles**

Run: `cd packages/driver-kit && npx tsc --noEmit && cd ../..`
Expected: no output, exit 0.

- [ ] **Step 11.3: Smoke-test the public API end-to-end**

Run:
```bash
node --import tsx --eval "import('./packages/driver-kit/src/index.ts').then(m => console.log(Object.keys(m).sort()))"
```
Expected: `[ 'Device', 'MockTransport', 'createLogger', 'makeDriverError' ]`

- [ ] **Step 11.4: Commit**

```bash
git add packages/driver-kit/src/index.ts
git commit -m "feat(driver-kit): wire public exports"
```

---

## Task 12: Whole-repo verification (lint + typecheck + test + coverage)

**Files:** none modified.

- [ ] **Step 12.1: Lint everything**

Run: `npm run lint`
Expected: zero errors, zero warnings.

- [ ] **Step 12.2: Typecheck every workspace**

Run: `npm run typecheck`
Expected: all workspaces report no `tsc` output, exit 0.

- [ ] **Step 12.3: Run the full test suite with coverage**

Run: `npm test`
Expected: 19 passing tests across `Device.test.ts` (8), `MockTransport.test.ts` (8), `logger.test.ts` (3). nyc summary printed; `coverage/` directory created. Per-file coverage for `driver-kit/src` should be ≥ 90% lines.

- [ ] **Step 12.4: If any of 12.1–12.3 fail, fix the underlying issue**

Do **not** weaken tests, types, or lint rules to make checks pass. Each rule violation, type error, or test failure points at a real defect — fix the source, not the assertion.

- [ ] **Step 12.5: Commit any fix-ups (if Step 12.4 was needed)**

```bash
git add -A
git commit -m "fix: address lint/type/test issues found during phase 0 verification"
```

If 12.4 was a no-op, skip this step.

---

## Task 13: CI workflow (lint + typecheck + test)

**Files:**
- Create: `.github/workflows/ci.yml`

- [ ] **Step 13.1: Create `.github/workflows/ci.yml`**

```yaml
name: CI

on:
  push:
    branches: [main]
    paths:
      - 'packages/**'
      - 'drivers/**'
      - 'package.json'
      - 'package-lock.json'
      - 'lerna.json'
      - 'tsconfig*.json'
      - 'eslint.config.mjs'
      - '.mocharc.cjs'
      - '.github/workflows/ci.yml'
  pull_request:
    paths:
      - 'packages/**'
      - 'drivers/**'
      - 'package.json'
      - 'package-lock.json'
      - 'lerna.json'
      - 'tsconfig*.json'
      - 'eslint.config.mjs'
      - '.mocharc.cjs'
      - '.github/workflows/ci.yml'
  workflow_dispatch:

jobs:
  build-test:
    name: ${{ matrix.os }} / Node ${{ matrix.node }}
    runs-on: ${{ matrix.os }}
    strategy:
      fail-fast: false
      matrix:
        os: [ubuntu-latest, macos-latest, windows-latest]
        node: [20, 22, 24]

    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: ${{ matrix.node }}
          cache: npm

      - name: Install dependencies
        run: npm ci

      - name: Lint
        run: npm run lint

      - name: Typecheck
        run: npm run typecheck

      - name: Test
        run: npm test
```

- [ ] **Step 13.2: Commit**

```bash
git add .github/workflows/ci.yml
git commit -m "ci: add lint/typecheck/test matrix (Node 20/22/24 × ubuntu/macos/windows)"
```

---

## Task 14: Release workflow (changesets + OIDC)

**Files:**
- Create: `.github/workflows/release.yml`

- [ ] **Step 14.1: Create `.github/workflows/release.yml`**

```yaml
name: Release

on:
  push:
    branches: [main]

concurrency: ${{ github.workflow }}-${{ github.ref }}

jobs:
  release:
    name: Release
    runs-on: ubuntu-latest
    permissions:
      contents: write
      pull-requests: write
      id-token: write
    steps:
      - name: Checkout
        uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 20
          registry-url: https://registry.npmjs.org/

      - name: Install dependencies
        run: npm ci

      - name: Create release PR or publish to npm
        uses: changesets/action@v1
        with:
          publish: npm run release
          version: npm run version
          commit: "chore(release): version packages"
          title: "chore(release): version packages"
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
          # OIDC-only publishing. Configure Trusted Publishing per-package on
          # npmjs.com before the first release lands. If you need to bootstrap
          # without OIDC, add NPM_TOKEN secret and append:
          #   NPM_TOKEN: ${{ secrets.NPM_TOKEN }}
          #   NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}
```

- [ ] **Step 14.2: Commit**

```bash
git add .github/workflows/release.yml
git commit -m "ci: add changesets release workflow with OIDC publishing"
```

---

## Task 15: Final sanity log

**Files:** none modified.

- [ ] **Step 15.1: Confirm git log shape**

Run: `git log --oneline`
Expected (order from oldest at bottom): the spec commit, then one commit per task above (~14 task commits). No uncommitted changes.

- [ ] **Step 15.2: Confirm tree structure**

Run: `ls -la && ls packages/driver-kit/src`
Expected root: shows all top-level files from the file structure section. `packages/driver-kit/src` shows `Device.ts`, `Device.test.ts`, `MockTransport.ts`, `MockTransport.test.ts`, `Transport.ts`, `events.ts`, `index.ts`, `logger.ts`, `logger.test.ts`.

- [ ] **Step 15.3: Confirm `npm test` and friends still green**

Run: `npm run lint && npm run typecheck && npm test`
Expected: all three pass.

- [ ] **Step 15.4: Phase 0 done.**

The repo is ready. To push to GitHub: create `serialpilot/serialpilot-drivers` on github.com (empty, no README/license/gitignore — we already have ours), then:

```bash
git remote add origin git@github.com:serialpilot/serialpilot-drivers.git
git push -u origin main
```

Phase 1 (`@serialpilot/driver-gps`) gets its own `writing-plans` run after Phase 0 lands.

---

## Self-review (run by the planner before handoff)

**Spec coverage check:**
- §3 Repo layout → Tasks 1, 5 (root config + driver-kit scaffold) ✓
- §4.1 driver-kit components (Device / MockTransport / EventTaxonomy / Logger) → Tasks 6, 7, 8, 9, 10, 11 ✓
- §5.1 Error handling (DriverError shape) → Task 7 (`makeDriverError`) ✓
- §5.3 Per-driver structure → documented in CONTRIBUTING.md (Task 2.3); enforced by Phase 1+ plans ✓
- §6 Testing (mocha + chai + sinon, MockTransport-driven, ≥ 90% coverage) → Tasks 9, 10, 12.3 ✓
- §7 Release & CI (changesets, OIDC, Node 20/22/24 × 3 OS) → Tasks 3, 13, 14 ✓
- §8 Phase 0 deliverables → covered by all tasks; verified in Task 12 and 15 ✓

**Placeholder scan:** none — every step has concrete code/commands and expected output.

**Type consistency:**
- `DeviceState` defined in `events.ts` (Task 7), used in `Device.ts` (Task 9) ✓
- `Transport` interface defined in Task 8, consumed by Task 9 (`Device`) and implemented by Task 10 (`MockTransport`) ✓
- Event names (`'open' | 'close' | 'error' | 'state' | 'data'`) used identically across `Device.ts` test (Task 9) and `MockTransport.ts` (Task 10) ✓
- `createLogger` exported as a named function in Task 6 and re-exported under the same name in Task 11 ✓
