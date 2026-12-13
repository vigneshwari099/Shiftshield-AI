# ShiftShield AI — Prototype Submission Checklist

- [x] **Architecture Simplified & Cleaned:** Removed legacy dictation provider integrations, redundant speech provider selectors, duplicate UI components (`VoiceOrb`, `LiveWaveform`, `DiagnosticsPage`, `VoiceWorkspacePage`), and previous hackathon references.
- [x] **Native Audio-to-Audio Gemini Live Gateway (`/ws/live`):** Uses `@google/genai` `live.connect` (`apiVersion: 'v1beta'`), 16kHz PCM input, 24kHz PCM output, live transcriptions, multilingual adaptation, and explicit Manual Text Fallback.
- [x] **Model & Endpoint Validation:** Developer API (`GEMINI_API_KEY`) uses `gemini-4-live`; Vertex AI (`GEMINI_PROVIDER=vertex`) uses `gemini-live-2.5-flash-native-audio`; surfaced honestly in `/api/health` and **Settings**.
- [x] **Genuine Barge-In Handling:** Stops all active `AudioBufferSourceNode` instances synchronously, clears queued buffers, increments `playbackEpoch` to reject stale chunks, cancels active server tool work, and measures stop latency in ms.
- [x] **Enterprise Knowledge Repository & Pluggable Adapter:** 11 structured synthetic records across all 7 source categories (`MT-104`, `SOP-017`, `QA-102`, `DS-205`, `INC-008`, etc.) with prompt-injection sanitization; Gemini Enterprise adapter honestly reports `"Pending External Provisioning"` when unconfigured.
- [x] **7 Concrete Gemini Function-Calling Schemas:** Zod-validated, idempotent, persisted in SQLite `tool_executions`.
- [x] **Enhanced 5-Stage HIP + Adaptive Scenario V-HIP:** Rejects bare "yes" and urgency overrides (`"I will restart it because production is urgent"`), blocks handover transfer (`HTTP 409`) if any critical obligation is unresolved.
- [x] **Server-Side Human-in-the-Loop Authorization:** HMAC-SHA256 Bearer tokens held in React memory only; supervisor approval routes enforce `UserRole.SUPERVISOR` (`401`/`403`) and log `UNAUTHORIZED_ACTION_REJECTED`.
- [x] **8 Primary Views Preserved & Upgraded:** Overview, Voice Handover, Enterprise Knowledge, Integrity Review, Incoming Shift, Supervisor, Handover History, Settings.
- [x] **Isolated Reviewer Demo Mode:** One-click **Start Demo** & **Reset Demo Scenario** strictly scoped to `is_demo = 1` without touching historical non-demo records.
- [x] **Baseline Metrics & Quantified ROI:** Real SQLite `benchmark_runs` + explicit formulas + `"Not measured"` default.
- [x] **Automated Tests, Lint, Audit & Build:** Verified via `vitest`, `tsc --noEmit`, `bun audit`, and `vite build`.
