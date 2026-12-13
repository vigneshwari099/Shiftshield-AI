# ShiftShield AI — Hackathon Pitch & Jury Feedback Traceability

**Team:** INNOVEXERA  
**Hackathon:** Build with Google Gemini  
**Problem Statement:** PS01 – Voice-Powered Enterprise Knowledge & Decision Agent  
**Tagline:** Beyond Handover. Verified Understanding.

---

## 1. Direct Traceability to Jury Feedback

| Jury Feedback Item | Implemented Prototype Proof |
|---|---|
| *Specify native audio-to-audio Gemini Live implementation* | Server-side WebSocket gateway (`/ws/live`) using `@google/genai` `live.connect` (`apiVersion: 'v1beta'`), explicitly distinguishing Developer API (`gemini-4-live`) vs Vertex AI (`gemini-live-2.5-flash-native-audio`), 16kHz PCM mic input -> 24kHz PCM playback, live input/output transcriptions, and explicit Manual Text Fallback. |
| *Specify barge-in handling* | Real `serverContent.interrupted` + local VAD + manual Interrupt control backed by `AudioPlaybackQueueManager` (`stop(0)` on all active `AudioBufferSourceNode`s, queue flush, `playbackEpoch` stale-chunk drop, measured stop latency in ms, and in-flight tool `AbortController`). |
| *Concrete function-calling schemas for handover verification & escalation* | 7 Zod-validated `@google/genai` `FunctionDeclaration` tools (`search_enterprise_knowledge`, `get_pending_obligations`, `verify_handover_claim`, `save_handover_draft`, `evaluate_understanding`, `request_supervisor_review`, `propose_responsibility_transfer`) executing real SQLite operations and logged in `tool_executions`. |
| *Replace vague demo plan with clear live workflow* | One-click **Start Demo** & isolated **Reset Demo Scenario** (`is_demo = 1`) walking through `MT-104` / `SOP-017` contradiction, `QA-102` / `DS-205` / `INC-008` proactive discovery, barge-in, urgency-override rejection, `403` unauthorized block, `409` critical gate, and supervisor transfer approval. |
| *Replace ungrounded target percentages with baseline metrics & quantified ROI* | SQLite-backed `benchmark_runs` comparing measured `manual_baseline` vs `ai_assisted` runs using transparent ROI equations (`timeSaved`, `monthlyProductivityValue`, `netMonthlyValue`, `ROI`), displaying `"Not measured"` until real runs exist. |
| *Keep human-in-the-loop approvals* | Server-validated HMAC-SHA256 Demo Authentication enforcing `UserRole.SUPERVISOR` on approval routes (`401`/`403` + audit). AI can only propose transfers and request reviews; supervisor approval never clears underlying maintenance or QA holds. |

---

## 2. Quantified ROI Methodology (No Fabricated Percentages)

- **Measured Prototype Inputs:** Stored directly from actual `manual_baseline` and `ai_assisted` runs in SQLite (`handoverDurationMinutes`, obligation discovery rate, contradiction catch rate, comprehension verification rate).
- **Explicit Editable Assumptions:** `handoversPerDay`, `operatingDaysPerMonth`, `hourlyLaborRateUsd`, `monthlySystemCostUsd`.
- **Transparent Formulas (`src/shared/roiCalculator.ts`):**
  - `timeSaved = manualDuration - aiDuration`
  - `monthlyProductivityValue = (timeSaved / 60) * handoversPerDay * operatingDays * hourlyRate`
  - `netMonthlyValue = monthlyProductivityValue - monthlySystemCost`
  - `ROI = (netMonthlyValue / monthlySystemCost) * 100`
- **Honesty Guardrail:** Whenever either baseline or AI-assisted runs are missing, UI and API return `"Not measured"` rather than synthetic target percentages.
