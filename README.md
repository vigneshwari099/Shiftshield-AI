# ShiftShield AI — Beyond Handover. Verified Understanding.

**Team:** INNOVEXERA  
**Hackathon:** Build with Google Gemini 2026  
**Problem Statement:** PS01 — Voice-Powered Enterprise Knowledge & Decision Agent  
**Prototype URL:** `https://shiftshield.ai.studio/`

ShiftShield AI is a real-time, voice-powered Enterprise Knowledge and Decision Agent for industrial shift handovers. Instead of relying on unverified verbal handoffs, ShiftShield AI reconciles spoken shift reports against enterprise maintenance tickets, SOPs, quality holds, dispatch schedules, and incident logs over native audio-to-audio **Gemini Live API**, challenges incoming employee comprehension through the 5-stage **Handover Integrity Protocol (HIP v2)**, and enforces server-authorized human-in-the-loop supervisor sign-off.

---

## Core Capabilities

1. **Genuine Enterprise Authentication & Role-Based Access Control:**
   - Dedicated login portal for **Employee**, **Supervisor**, and **Administrator** accounts.
   - Passwords are stored using Node.js `crypto.scrypt` with per-user random salts and timing-safe comparison.
   - Signed HMAC-SHA256 sessions delivered via `HttpOnly` cookies (`Secure; SameSite=None; Partitioned` over HTTPS) and validated server-side against persisted SQLite session records.
   - Immediate HTTP and active `/ws/live` WebSocket session revocation on logout or employee deactivation, plus same-origin CSRF enforcement on cookie-authenticated mutations and WebSocket upgrades.
   - Production startup (`NODE_ENV=production`) enforces a strong `SESSION_SECRET` (minimum 32 characters) and an active live Administrator account, disables public first-run setup (`POST /api/auth/setup-admin`), and never overwrites an existing live Administrator on restart.

2. **Authenticated Shift & Employee Lifecycle Management:**
   - Administrators manage employees (create, update, activate/deactivate) and scheduled shift assignments (outgoing employee, incoming employee, supervisor, line, window).
   - Handovers are bound to assigned shifts: only the assigned outgoing employee can initiate the handover, only the assigned incoming employee can complete comprehension verification (self-verification is blocked with `HTTP 403`), unassigned employees are blocked (`HTTP 403`), and only an authorized Supervisor/Administrator can approve responsibility transfer.

3. **Isolated Reviewer Demo Workspace:**
   - One-click reviewer walkthrough with 4 switchable personas (**Outgoing Operator**, **Incoming Operator**, **Supervisor**, **Administrator**).
   - Completely isolated per-namespace SQLite storage (`is_demo = 1`, unique `demo_namespace`) with automatic 2-hour session expiry, one-click workspace reset, and a persistent 50-request AI usage cap per demo namespace that cannot be bypassed by switching personas or resetting the demo workspace.

4. **Native Audio-to-Audio Gemini Live Gateway (`/ws/live`) & Barge-In:**
   - Server-side WebSocket proxy using `@google/genai` `live.connect` (`apiVersion: 'v1beta'`) targeting `gemini-4-live` on Gemini Developer API (or `gemini-live-2.5-flash-native-audio` when `GEMINI_PROVIDER=vertex`).
   - Bidirectional 16 kHz PCM microphone streaming to 24 kHz PCM gapless playback with live transcriptions and automatic English / Tamil / Tanglish support.
   - Real-time barge-in handling via `serverContent.interrupted`, local voice activity detection, and manual interrupt controls: `AudioPlaybackQueueManager` immediately halts active `AudioBufferSourceNode` nodes, clears queued audio, increments `playbackEpoch` to discard stale frames, and measures stop latency in milliseconds.
   - Full manual text fallback remains available when microphone hardware or live audio is unavailable.

5. **7 Validated Gemini Function-Calling Schemas (`server/ai/geminiTools.ts`):**
   - `search_enterprise_knowledge`
   - `get_pending_obligations`
   - `verify_handover_claim`
   - `save_handover_draft`
   - `evaluate_understanding`
   - `request_supervisor_review`
   - `propose_responsibility_transfer`
   - Every tool call enforces Zod schema validation, idempotency keys, workspace and shift-ownership authorization, and workspace-scoped audit logging in `tool_executions`.

6. **5-Stage Handover Integrity Protocol (HIP v2):**
   - `HIP-Discover` → `HIP-Verify` → `HIP-Challenge` → `HIP-Transfer` → `HIP-Learn`.
   - Deterministic comprehension verification blocks bare `"Yes"`, vague `"Later"`, and urgency overrides (`"I will restart it because production is urgent"`).
   - Handover completion is blocked (`HTTP 409`) whenever critical obligations or contradictions remain unresolved; supervisor approval records shift accountability transfer without clearing underlying maintenance or QA holds.

7. **Google Cloud Discovery Engine Integration with Keyless Cloud Run ADC:**
   - Connects to Discovery Engine (`projects/{projectId}/locations/{location}/collections/default_collection/dataStores/{datastoreId}/servingConfigs/default_search:search`) using `google-auth-library` Application Default Credentials (attached Cloud Run runtime service account) with automatic token refresh and one-shot `HTTP 401` refresh-and-retry.
   - `GOOGLE_APPLICATION_CREDENTIALS` is optional for local development; `GEMINI_ENTERPRISE_ACCESS_TOKEN` is a development-only fallback strictly ignored when `NODE_ENV=production`.
   - Transparently falls back to the local structured SQLite synthetic repository (covering `MT-104`, `SOP-017`, `QA-102`, `DS-205`, `INC-008`, `SR-001`, `EP-001`, and additional operational records) when Discovery Engine is unavailable or lacks IAM access in a local sandbox.

8. **Quantified ROI & Operational Metrics:**
   - Stores measured `manual_baseline` and `ai_assisted` benchmark runs separately from illustrative ROI assumptions and displays `"Not measured"` until real timed runs are recorded.

---

## Environment Variables

Configure variables via `.env` locally or Google Cloud Run / AI Studio Secrets in deployment. Never commit secret values to source control.

| Variable | Required | Purpose |
| --- | --- | --- |
| `NODE_ENV` | Production (`production`) | Enables strict production security checks (mandatory `SESSION_SECRET`, disabled public admin setup, disables dev token fallback). |
| `PORT` | Optional (default `3000`) | HTTP and WebSocket server listening port. |
| `SESSION_SECRET` | **Required in production** (>= 32 chars) | Server-side HMAC-SHA256 signing secret for session cookies and Bearer tokens. Never exposed to the browser. |
| `ADMIN_BOOTSTRAP_EMAIL` | Recommended for first production boot | Initial Administrator email created once on an empty live database. |
| `ADMIN_BOOTSTRAP_PASSWORD` | Recommended for first production boot (>= 12 chars) | Initial Administrator password hashed with `scrypt`. Never overwrites an existing active live Administrator on restart. |
| `GEMINI_API_KEY` | Required for Gemini Developer API | Server-side Gemini Developer API key for Gemini Live (`/ws/live`) and Gemini text analysis. |
| `GEMINI_PROVIDER` | Optional (`developer` \| `vertex`) | Selects Gemini Developer API (`developer`, default) or Vertex AI (`vertex`). |
| `GEMINI_LIVE_MODEL` | Optional (default `gemini-4-live`) | Gemini Live native audio model identifier. |
| `GEMINI_ENTERPRISE_PROJECT_ID` | Optional (for Discovery Engine) | Google Cloud project ID hosting the Discovery Engine data store. |
| `GEMINI_ENTERPRISE_DATASTORE_ID` | Optional (for Discovery Engine) | Discovery Engine Data Store ID. |
| `GEMINI_ENTERPRISE_LOCATION` | Optional (default `global`) | Discovery Engine location (`global`, `us`, `eu`, etc.). |
| `GOOGLE_CLOUD_PROJECT` | Optional (Vertex AI only) | Google Cloud project ID when `GEMINI_PROVIDER=vertex`. |
| `GOOGLE_CLOUD_LOCATION` | Optional (Vertex AI only) | Google Cloud region when `GEMINI_PROVIDER=vertex`. |
| `GOOGLE_APPLICATION_CREDENTIALS` | Optional (local dev only) | Optional local service account JSON path; not required on Cloud Run when using keyless runtime ADC. |
| `GEMINI_ENTERPRISE_ACCESS_TOKEN` | Optional (local dev only) | Temporary local bearer token fallback; strictly ignored when `NODE_ENV=production`. |
| `DB_PATH` | Optional (default `./shiftshield.db`) | SQLite database file path. |
| `APP_URL` | Optional | Public base URL of the deployed application. |

---

## Local Setup & Verification Commands

```bash
npm install
cp .env.example .env
# Add GEMINI_API_KEY and SESSION_SECRET in .env
npm run dev
```

Run verification checks:

```bash
npm test          # Runs Vitest suite (33 automated tests covering auth, RBAC, shift workflows, HIP v2, tools, demo isolation, and security hardening)
npm run lint      # Runs TypeScript type-checking (tsc --noEmit)
npm run build     # Produces production frontend bundle in dist/
```

Start in production mode:

```bash
NODE_ENV=production npm start
```

---

## Cloud Run Deployment Summary

1. Deploy from Google AI Studio / Cloud Run to service `shiftshield-voice-ai` (region `asia-southeast1`, project `gen-lang-client-0933318476`) with runtime service account `shiftshield-ai-service@gen-lang-client-0933318476.iam.gserviceaccount.com` attached (granting `roles/discoveryengine.viewer` or `discoveryengine.servingConfigs.search`).
2. Configure all required runtime environment variables (`NODE_ENV=production`, `SESSION_SECRET`, `ADMIN_BOOTSTRAP_EMAIL`, `ADMIN_BOOTSTRAP_PASSWORD`, `GEMINI_API_KEY`, `GEMINI_PROVIDER=developer`, `GEMINI_LIVE_MODEL=gemini-4-live`, `GEMINI_ENTERPRISE_PROJECT_ID`, `GEMINI_ENTERPRISE_DATASTORE_ID`, `GEMINI_ENTERPRISE_LOCATION=global`, `APP_URL`). Do **not** set `GEMINI_ENTERPRISE_ACCESS_TOKEN` or upload JSON key files in production.
3. Verify `/api/health`, login with the bootstrapped Administrator account, confirm Discovery Engine search latency and indexed documents, and run an end-to-end shift handover + reviewer demo check.

---

## Prototype Limitations & Honest Disclosures

- **Database Persistence on Stateless Containers:** This prototype stores operational, auth, shift, and audit data in local SQLite (WAL mode). On stateless container runtimes like Cloud Run, local disk storage is ephemeral across cold starts or instance replacements unless backed by a persistent volume or migrated to Cloud SQL / Firestore.
- **Synthetic Operational Dataset:** The local fallback repository and reviewer demo workspace use realistic synthetic manufacturing records (`MT-104`, `SOP-017`, `QA-102`, `DS-205`, `INC-008`, `SR-001`, `EP-001`) for safe hackathon evaluation.
- **Audio Hardware & Browser Testing:** End-to-end microphone capture, speaker playback, and physical voice barge-in require testing in a real desktop/mobile browser with audio permissions granted; automated tests validate server WebSocket lifecycle, barge-in queue state, and audio cancellation logic without physical microphone hardware.
- **Baseline Benchmark Metrics:** No manual vs. AI-assisted stopwatch benchmark runs are pre-fabricated in the repository; the Analytics & ROI view reports `"Not measured"` until operators record real timed runs.

---

## Additional Documentation

- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) — Gemini Live architecture, barge-in flow, 7 tool schemas, security & storage model.
- [`docs/DEMO_SCRIPT.md`](./docs/DEMO_SCRIPT.md) — Under-2-minute live jury walkthrough.
- [`docs/PITCH_DECK_CONTENT.md`](./docs/PITCH_DECK_CONTENT.md) — Jury feedback traceability, build journey, and ROI model.
- [`docs/SUBMISSION_CHECKLIST.md`](./docs/SUBMISSION_CHECKLIST.md) — Prototype readiness & verification checklist.
- [`docs/TEST_REPORT.md`](./docs/TEST_REPORT.md) — Automated vs. manual runtime test matrix.
