---
'@serialpilot/driver-kit': minor
---

- Added typed `Transport.off()` overloads matching `on()`; consumers no longer need `as never` casts.
- Documented `open()` retry-from-error policy: a failed open transitions to `'error'` state, and a subsequent `open()` retries via the normal `'opening'` path.
- `dist/` build output for npm publish; `main`/`types`/`exports` now point at compiled `.js`/`.d.ts`.
