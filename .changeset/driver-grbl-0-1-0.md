---
'@serialpilot/driver-grbl': minor
---

Initial release. GRBL 1.1 CNC controller driver — typed status frame decoding (`<state|MPos:..|FS:..|...>`), alarm/error code maps with human-readable messages, feedback message events, internal CommandQueue with timeout + cancelAll, public API for home/jog/streamGcode/feedHold/cycleStart/softReset/getStatus, optional pollStatus helper. Mock-tested against MockTransport.
