# ShiftShield AI — Technical Architecture

**Team:** INNOVEXERA | **Problem Statement:** PS01 – Voice-Powered Enterprise Knowledge & Decision Agent

---

## 1. End-to-End Voice & Decision Architecture

```
Browser (React 19 + TypeScript + Web Audio API)
 ├── LivingVoiceOrb (real AnalyserNode RMS/FFT visualization)
 ├── GeminiLiveAudioEngine
 │    ├── Mic Capture (echoCancellation, noiseSuppression, autoGainControl) -> 16kHz PCM Base64
 │    └── AudioPlaybackQueueManager (24kHz PCM gapless playback + epoch-gated barge-in stop)
 ├── useGeminiLive (ws(s)://host/ws/live?token=<in-memory-Bearer-token>)
 └── Explicit Manual Text Fallback -> REST /api/tools/execute & /api/knowledge/reconcile
        │
        ▼
Node.js + Express + ws Server (server.ts)
 ├── /ws/live (server/ai/geminiLiveGateway.ts)
 │    ├── Verifies HMAC-SHA256 Demo Session Token
 │    ├── Opens @google/genai live.connect (apiVersion: 'v1beta')
 │    │    ├── Developer API: gemini-4-live (GEMINI_API_KEY)
 │    │    └── Vertex AI: gemini-live-2.5-flash-native-audio (GEMINI_PROVIDER=vertex)
 │    ├── Streams 16kHz PCM via sendRealtimeInput({ audio })
 │    ├── Forwards 24kHz PCM, inputTranscription, outputTranscription, serverContent.interrupted
 │    └── Executes toolCall.functionCalls -> server/ai/geminiTools.ts -> session.sendToolResponse()
 ├── /api/* (server/routes/api.ts)
 │    ├── Demo Auth (server/auth/demoAuth.ts) + Role Middleware (401/403 + Audit)
 │    ├── Enterprise Knowledge Adapter (server/knowledge/enterpriseRepository.ts)
 │    │    ├── Local Synthetic SQLite Repository (active)
 │    │    └── Gemini Enterprise / Discovery Engine Interface (Pending External Provisioning)
 │    ├── Proactive Reconciliation Engine (server/knowledge/reconciliationEngine.ts)
 │    └── Deterministic V-HIP & Critical Blocking Gate (src/shared/vhipEngine.ts)
 └── SQLite WAL Database (server/db.ts)
      ├── handovers, handover_instructions, verification_attempts, escalations
      ├── enterprise_knowledge, evidence_findings, tool_executions
      ├── responsibility_transfers, hip_learning_log, benchmark_runs, audit_events
      └── Isolated Demo Workspace (is_demo = 1)
```

---

## 2. Genuine Barge-In Implementation

When an operator interrupts ShiftShield AI mid-sentence (via voice activity, server `serverContent.interrupted`, or the **Interrupt** button):

1. `AudioPlaybackQueueManager.interrupt()` increments `playbackEpoch` synchronously.
2. Every active `AudioBufferSourceNode` in `activeSources` has `onended = null`, `.stop(0)`, and `.disconnect()` invoked immediately.
3. Any queued PCM chunks are discarded and `nextStartTime` resets to `0`.
4. Any late-arriving audio chunks from the previous turn carry an outdated `epoch` and are dropped (`droppedStaleChunks` counter incremented).
5. On the server gateway, an active `AbortController` cancels in-flight tool work for the interrupted turn.
6. Interruption-to-playback-stop latency is measured in milliseconds via `performance.now()` and surfaced in the UI.

---

## 3. Concrete Gemini Function-Calling Schemas (7 Tools)

Defined in `server/ai/geminiTools.ts` with both `@google/genai` `FunctionDeclaration` schemas and strict runtime Zod validation:

| # | Tool Name | Purpose | Persistence & Idempotency |
|---|---|---|---|
| 1 | `search_enterprise_knowledge` | Queries SOPs, maintenance tickets, incidents, QA holds, dispatch schedules, production logs, and safety instructions. | Reads `enterprise_knowledge`, logs `tool_executions`. |
| 2 | `get_pending_obligations` | Proactively fetches all open, on-hold, blocked, or pending-clearance records omitted from verbal speech. | Reads active holds (`MT-104`, `QA-102`, `DS-205`, `INC-008`), logs `tool_executions`. |
| 3 | `verify_handover_claim` | Cross-checks worker claims against enterprise evidence, classifies contradictions/omissions, and attaches findings. | Writes `evidence_findings`, logs `tool_executions`. |
| 4 | `save_handover_draft` | Saves structured, evidence-linked handover instructions with generated V-HIP questions. | Idempotent via `clientRequestId` unique constraint. |
| 5 | `evaluate_understanding` | Runs deterministic V-HIP comprehension checks on incoming worker answers (rejecting bare "yes" and urgency overrides). | Writes `verification_attempts`, `hip_learning_log`, auto-escalates after 2 failed attempts. |
| 6 | `request_supervisor_review` | Flags unresolved instructions/contradictions for authorized supervisor review with linked evidence IDs. | Idempotent check prevents duplicate open escalations. Never self-approves. |
| 7 | `propose_responsibility_transfer` | Evaluates the critical blocking gate and records a transfer proposal awaiting supervisor approval. | Idempotent check prevents duplicate pending proposals. Never self-approves. |

---

## 4. Security & Persistence Architecture

- **No Permanent Browser Secrets:** `GEMINI_API_KEY` stays strictly server-side.
- **In-Memory Session Tokens:** Demo Authentication issues HMAC-SHA256 signed Bearer tokens held strictly in JavaScript/React memory (never `localStorage` or `sessionStorage`).
- **Server-Side Role Enforcement:** `POST /api/handovers/:id/supervisor/review` and `POST /api/handovers/:id/transfer/approve` require `UserRole.SUPERVISOR`. Non-supervisor or unauthenticated calls receive HTTP `403`/`401` and append an `UNAUTHORIZED_ACTION_REJECTED` audit event.
- **Prompt Injection Defense:** Retrieved enterprise records are sanitized via `sanitizeUntrustedRecordText()` before reasoning, stripping embedded prompt-override patterns.
- **SQLite Storage Notice:** Local SQLite WAL persistence provides durable local storage across restarts. Stateless container environments (such as Cloud Run) should mount a persistent volume or migrate to managed Cloud SQL / Firestore for production multi-instance durability.
