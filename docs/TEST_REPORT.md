# ShiftShield AI — Automated & Manual Verification Report

This report strictly separates **Automated Verification** (executed via Vitest, TypeScript compiler, Vite production build, and `bun audit`) from **Manual Runtime Acceptance Tests** requiring a physical browser microphone and a configured live `GEMINI_API_KEY`.

---

## 1. Automated Verification Matrix (`tests/shiftshield.test.ts`)

| # | Area | Verification Scope |
|---|---|---|
| 1 | Enterprise Evidence Retrieval | Verifies SQLite search across all 7 categories (`MT-104`, `SOP-017`, `QA-102`, `DS-205`, `INC-008`). |
| 2 | Missing Obligation Discovery | Proactively detects omitted `QA-102`, `DS-205`, and `INC-008` when outgoing worker omits them. |
| 3 | Contradiction Detection | Flags `"Everything is fine. Machine 04 is ready for production."` against `MT-104` + `SOP-017`. |
| 4 | Unverified Claims & Prompt Injection Guard | Classifies unsupported claims as `unverified_claim` and strips prompt-injection directives from untrusted document text. |
| 5 | Function Schema Validation | Confirms Zod rejects malformed inputs across the 7 tool schemas. |
| 6 | Actual Backend Tool Execution | Executes all 7 Gemini tools end-to-end and confirms SQLite `tool_executions` audit entries. |
| 7 | Duplicate Action Prevention | Prevents duplicate handovers (`clientRequestId`), duplicate open escalations, and duplicate pending transfer proposals. |
| 8 | Correct Comprehension | Accepts accurate SOP-017 / technician clearance responses in English and Tanglish. |
| 9 | Incorrect Comprehension & Urgency Override | Rejects `"I will restart it because production is urgent"` and timing contradictions, recording HIP Learn gaps. |
| 10 | Ambiguous Comprehension | Rejects bare `"Yes"` and `"Later"` for open-ended scenario questions. |
| 11 | Supervisor Escalation | Escalates after 2 unresolved comprehension attempts or via `request_supervisor_review` tool. |
| 12 | Unauthorized Approval Rejection | Enforces `HTTP 401` (no token) and `HTTP 403` (operator token) on supervisor review & transfer approval and logs `UNAUTHORIZED_ACTION_REJECTED`. |
| 13 | Critical Obligation Blocking | Blocks responsibility transfer (`HTTP 409`) whenever any critical instruction or obligation remains unresolved. |
| 14 | Authorized Responsibility Transfer | Succeeds once supervisor-authorized and all critical obligations are verified, preserving audit trail. |
| 15 | SQLite Persistence Across Restarts | Confirms records, findings, and transfers persist across DB close and reopen. |
| 16 | Audio Interruption & Barge-In Buffer Handling | Verifies `AudioPlaybackQueueManager.interrupt()` synchronously stops active sources, clears queue, drops stale epoch chunks, and measures latency. |
| 17 | Session Cleanup | Verifies `AudioPlaybackQueueManager.dispose()` releases all active audio sources cleanly. |
| 18 | Network / Adapter Failure Handling | Confirms Gemini Enterprise unreachable falls back safely to local synthetic repository with explicit status. |
| 19 | Demo Scenario Reset Isolation | Confirms `POST /api/demo/reset` deletes ONLY `is_demo = 1` records and preserves non-demo historical records intact. |
| 20 | Quantified ROI Formulas | Verifies exact mathematical equations and `"Not measured"` null handling when runs are absent. |

---

## 2. Manual Runtime Acceptance Tests (Browser & Live API Required)

The following require an interactive browser session with physical microphone permissions and a live `GEMINI_API_KEY`:
- Live microphone capture & `NoiseShield` applied constraint readout in Chrome/Edge.
- Live round-trip voice conversation over `/ws/live` with `gemini-4-live` native 24kHz audio playback.
- Acoustic mid-sentence barge-in by speaking over live assistant audio playback.
