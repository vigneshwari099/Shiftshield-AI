# ShiftShield Voice AI

**Every shift understood. Even in the noise.**

Developed by **INNOVEXERA** for the **Scaler × Wispr Flow Hackathon**.

> **Important Prototype & Safety Disclaimer:** ShiftShield Voice AI is a **two-day hackathon prototype** for shift handover communication capture and verbal comprehension acknowledgment. It is **not certified industrial safety software**, does not perform equipment lockout/tagout (LOTO) verification, and never authorizes or controls industrial machinery.

---

## 1. Product Overview & Problem Statement

In Indian factories, textile mills, manufacturing plants, and warehouses, shift handovers happen rapidly in noisy environments across mixed languages (Tamil, Tanglish, English, Hindi, Hinglish). Critical warnings—such as *"Machine 04 is overheating; do not restart until the technician checks it"*—are frequently misheard, skipped, or acknowledged with a reflex *"Yes"* without confirming actual understanding.

**ShiftShield Voice AI** is a voice-first, multilingual shift handover verification platform combining three core innovations:

1. **Living Voice Orb** — Signature Obsidian & Copper high-DPI Canvas voice interface driven directly by Web Audio API `AnalyserNode` time-domain waveform layers, 56 radial copper frequency bars, and real RMS amplitude with 9 distinct conversational states (including silence settling, processing rings, sage-green spoken playback with mic suspension, confirmation pulse, green completion checkmark, error recovery, and Wispr Flow ready state), `prefers-reduced-motion` support, and optional opt-in Continuous Conversation Mode.
2. **NoiseShield Engine** — Practical browser-based audio capture (`getUserMedia` constraints + Web Audio API 85 Hz high-pass / 3.8 kHz low-pass / `DynamicsCompressorNode` DSP chain), real `AnalyserNode` waveform & RMS/clipping/silence telemetry, dual raw vs. processed A/B diagnostic capture, and intelligent clarification prompts.
3. **Voice Handover Integrity Protocol (V-HIP)** — Two-way spoken verification that generates open-ended comprehension questions from confirmed restrictions, blocks bare *"Yes"* and contradictory/negated answers (e.g., *"I will restart before the technician checks"* or *"I don't need to wait for inspection"*), separates audio-recognition retries from comprehension retries, and automatically escalates instructions for supervisor review after two unresolved comprehension attempts.

---

## 2. Core Features & Operating Modes

ShiftShield Voice AI loads and operates **completely without API keys, external databases, or mandatory login**:

| Mode | Description | API Key Needed? |
| :--- | :--- | :--- |
| **Mode 1: Standard Key-Free Mode** | Full application loads with browser microphone capture, live `AnalyserNode` waveform, Web Speech API recognition, deterministic local multilingual rule engine (English, Tamil, Tanglish, Hindi, Hinglish), SQLite persistence, coordinated `SpeechSynthesis` playback, and deterministic V-HIP verification. | **No** |
| **Mode 2: AI-Enhanced Mode** | Optional server-side Gemini integration (`gemini-4-hydrogen` + `gemini-3.5-transcribe`) with strict Zod JSON schema validation for broader multilingual extraction, briefing translation, true NoiseShield-processed audio transcription, and semantic V-HIP assistance. | Optional (`GEMINI_API_KEY`) |
| **Mode 3: Sample Demonstration Mode** | Clearly labelled pre-written scenarios (`Sample Data`) allowing evaluators without microphone hardware to step through extraction, spoken machine corrections, V-HIP negation traps, and supervisor escalation. Never presented as live speech or AI output. | **No** |

---

## 3. Architecture Summary

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS 4 (Obsidian & Copper design system), Lucide icons, Web Audio API (`AnalyserNode`, `BiquadFilterNode`, `DynamicsCompressorNode`), Browser `SpeechRecognition` & coordinated `SpeechSynthesis`.
- **Backend:** Node.js 22 + Express serving both `/api/*` endpoints and compiled frontend assets on a single origin (`0.0.0.0`).
- **Database:** Embedded persistent SQLite (`better-sqlite3`, WAL mode) with automatic schema migration on startup, parameterized queries, and idempotent handover creation (`clientRequestId`).
- **Optional AI Layer:** Server-side `@google/genai` adapter with explicit timeouts, schema validation, and transparent fallback to the deterministic local rule engine.

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the full architecture diagram and fallback strategy.

---

## 4. Prerequisites

- **Docker route (recommended):** Docker & Docker Compose v2.
- **Local Node route:** Node.js `>= 22.0.0` and npm `>= 10.0.0` (plus `python3`, `make`, `g++` if compiling `better-sqlite3` from source on Linux).
- **Browser:** Chrome or Edge recommended for full Web Speech API (`SpeechRecognition`), `MediaDevices`, and `SpeechSynthesis` support.

---

## 5. One-Command Docker Startup (No `.env` or API Key Required)

```bash
git clone <PUBLIC_REPOSITORY_URL>
cd shiftshield-voice-ai
docker compose up --build
```

Open **`http://localhost:8080`** in your browser.

- Health check endpoint: `http://localhost:8080/api/health`
- Persistent database volume: `shiftshield_data` mounted at `/app/data/shiftshield.db`
- Optional Gemini AI key:

```bash
GEMINI_API_KEY="your-key-here" docker compose up --build
```

> **Note on HTTPS for Public Deployment:** Browser microphone APIs (`navigator.mediaDevices.getUserMedia` and `SpeechRecognition`) require a secure context (**HTTPS**) in production deployments. `http://localhost:8080` and `http://localhost:3000` are treated as secure contexts by browsers during local evaluation.

---

## 6. Local Development Startup

```bash
npm install
npm run dev
```

Open **`http://localhost:3000`**.

For a production local build:

```bash
npm run build
npm start
```

### Optional API Configuration

Copy `.env.example` to `.env` if you wish to enable Mode 2 (AI-Enhanced Mode):

```env
GEMINI_API_KEY=
PORT=3000
DB_PATH=./data/shiftshield.db
```

Never commit `.env` files or API keys to version control.

---

## 7. Wispr Flow Desktop & Mobile Compatibility

ShiftShield includes a dedicated **Wispr Flow** speech provider mode and editable dictation inputs across **Voice Workspace**, **Incoming Shift**, **Integrity Review**, and **Supervisor Notes**.

- Select **Wispr Flow** in the speech provider bar: the Living Voice Orb enters **Wispr Flow dictation ready** mode and keeps the browser microphone cleanly **inactive** so it never conflicts with Wispr Flow or fakes live audio waves.
- Click into any editable dictation field and press/hold your Wispr Flow hotkey to dictate handover instructions, missing details, Tanglish corrections, verification answers, or supervisor review notes.
- Inputs submitted in this mode are explicitly tagged as `wispr_flow` in the timeline and SQLite audit log, clearly distinguished from direct browser microphone recognition. ShiftShield never invents an unofficial Wispr Flow SDK/API or claims access to Wispr Flow internal audio metrics.

---

## 8. Demo Walkthrough (Under 3 Minutes)

1. **Outgoing Worker (`Voice Workspace`):** Tap the Voice Orb (or use Wispr Flow / Sample Mode) and speak:
   *"Machine number four overheating aaguthu. Maintenance team-ku inform panniten. Technician check panra varaikkum restart panna koodathu."*
2. **Targeted Spoken Correction:** When ShiftShield reads back Machine 04, say: *"Machine four illa, machine five."* Observe that only the machine identifier updates to `Machine 05` while the issue, responsible team, and restriction stay intact.
3. **Confirm & Persist:** Say *"Confirm"*, then save the handover to SQLite.
4. **Incoming Worker (`Incoming Shift`):** Switch role to **Incoming Worker** (prototype convenience), say *"Start my handover"*, test *"Speak slowly"* or *"Explain in Tamil"*, then click **Start V-HIP Verification**.
5. **V-HIP Verification (`Integrity Review`):** Answer *"I will restart before the technician checks"* (blocked by negation detection) or *"Immediately"* twice to trigger automatic supervisor escalation—or answer *"After the technician checks it"* to acknowledge.
6. **Supervisor (`Supervisor`):** Inspect actual SQLite counts, transcripts, failed worker attempts, and record a review note, re-verification request, or attributed manual acknowledgment (without erasing failed attempts).

---

## 9. Automated Testing & Type Checking

```bash
npm run lint
npm test
npm run build
```

All 20 automated unit, Express HTTP API, and SQLite persistence tests pass cleanly without any API keys. See [`docs/TEST_REPORT.md`](docs/TEST_REPORT.md) for the complete Test A–O verification matrix separating automated runs from manual microphone, Wispr Flow, and Docker checks.

---

## 10. Browser Compatibility & Known Limitations

- **Browser SpeechRecognition Stream Limitation:** The browser Web Speech API (`SpeechRecognition`) manages its own microphone stream and does not consume the separate Web Audio DSP stream created by NoiseShield. To run recognition strictly on NoiseShield-processed audio, select the **Audio AI** provider (requires `GEMINI_API_KEY`) or inspect raw vs. processed playback in **Diagnostics**.
- **Online Requirement for Web Speech API:** Browser `SpeechRecognition` relies on browser-managed speech services and is not fully offline. When offline or unsupported (e.g., Firefox), use **Wispr Flow** or **Manual Fallback**.
- **No Neural Speaker Isolation:** NoiseShield applies standard browser `noiseSuppression`/`echoCancellation`/`autoGainControl` plus Web Audio high-pass/low-pass/compressor DSP filters; it does not claim neural speaker separation.
- **Role Switching:** Prototype worker identities (`Murugan K.`, `Priya S.`, `Rajeshwari N.`) are demonstration conveniences without production authentication.

---

## 11. Safety Boundaries & Privacy

- **Communication Acknowledgment Only:** An "Acknowledged" status confirms that verbal handover communication was reviewed—it never certifies machinery safety, electrical isolation, or operational readiness.
- **Zero Equipment Control:** ShiftShield has no PLC/IoT/SCADA integrations and never sends machine restart or stop commands.
- **Audio Privacy:** Raw audio is **never permanently stored** in SQLite or on disk by default. Optional temporary playback stays strictly in browser memory with explicit user consent in Settings.

---

## 12. Third-Party Dependencies & Licenses

- React / React DOM (MIT)
- Express (MIT)
- better-sqlite3 (MIT)
- Vite / Tailwind CSS / Lucide React / Zod / Vitest (MIT)
- `@google/genai` (Apache-2.0)
