# ShiftShield Voice AI — System Architecture & Fallback Strategy

## 1. High-Level Single-Origin Architecture

```text
┌─────────────────────────────────────────────────────────────────────────┐
│ Browser Client (React 19 + TypeScript + Obsidian & Copper UI)           │
│                                                                         │
│  ┌──────────────────────┐  ┌──────────────────────┐  ┌───────────────┐ │
│  │ Living Voice Orb     │  │ NoiseShield Engine   │  │ Speech Modes  │ │
│  │ - High-DPI Canvas    │◄─┤ - getUserMedia       │  │ A. Browser Mic│ │
│  │ - 56 radial FFT bars │  │ - AnalyserNode       │  │ B. Audio AI   │ │
│  │ - 3 waveform layers  │  │ - 85Hz HP / 3.8k LP  │  │ C. Wispr Flow │ │
│  │ - 9 voice states +   │  │ - DynamicsCompressor │  │ D. Manual Box │ │
│  │   Wispr Ready state  │  │ - 150ms UI throttle  │  │               │ │
│  │ - Reduced-motion OK  │  └──────────┬───────────┘  └───────┬───────┘ │
│  └──────────────────────┘             │                      │         │
│  ┌────────────────────────────────────▼──────────────────────▼───────┐ │
│  │ Coordinated SpeechSynthesis TTS + Optional Continuous Mode Toggle │ │
│  │ (Always suspends mic during AI playback; stops when session ends) │ │
│  └───────────────────────────────────────────────────────────────────┘ │
└─────────────────────────────────┬───────────────────────────────────────┘
                                  │ Same-Origin REST (/api/*)
┌─────────────────────────────────▼───────────────────────────────────────┐
│ Express Backend (server.ts — listens on 0.0.0.0:PORT)                   │
│                                                                         │
│  ┌──────────────────────────┐    ┌───────────────────────────────────┐  │
│  │ Deterministic Core       │    │ Optional Gemini AI Adapter        │  │
│  │ - localExtractor.ts      │◄──►│ (server/ai/geminiProvider.ts)     │  │
│  │ - vhipEngine.ts          │    │ - gemini-4-hydrogen (JSON + Zod)  │  │
│  │ - stateMachine.ts        │    │ - gemini-3.5-transcribe (Audio)   │  │
│  │ (Zero external API deps) │    │ - 14s timeout + explicit fallback │  │
│  └────────────┬─────────────┘    └───────────────────────────────────┘  │
│               │ Parameterized Queries (better-sqlite3 WAL)              │
│  ┌────────────▼──────────────────────────────────────────────────────┐  │
│  │ SQLite Persistent Database (DB_PATH or ./data/shiftshield.db)     │  │
│  │ Tables: demo_workers, handovers, handover_instructions,           │  │
│  │         verification_attempts, escalations, audit_events          │  │
│  └───────────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Living Voice Orb Audio Pipeline

- **Zero 60fps React Re-Renders:** `useVoiceSession` computes frame-level audio telemetry inside `requestAnimationFrame` for recording summaries while throttling React state updates (`setAudioMetrics`) to ~150ms. Meanwhile, `LivingVoiceOrb` and `LiveWaveform` consume the `AnalyserNode` directly inside their own Canvas `requestAnimationFrame` loops.
- **Audio Honesty:**
  - `listening` / `silence_detected`: Concentric sound-wave deformation and 56 radial copper frequency bars are computed directly from `analyser.getByteTimeDomainData` and `analyser.getByteFrequencyData`.
  - `speaking`: Browser `SpeechSynthesis` does not expose raw PCM playback samples; therefore the sage-green wave ring is explicitly labelled as a decorative speaking-state indicator while microphone capture is suspended.
  - `wispr_ready`: Browser microphone capture is never opened, preventing duplicate mic conflicts with the Wispr Flow desktop/mobile app.
  - `prefers-reduced-motion`: Detected via `window.matchMedia('(prefers-reduced-motion: reduce)')` to replace continuous motion with calm static geometry.

---

## 3. Dependency Fallback Strategy

| Dependency | Failure / Unavailability Case | ShiftShield Behavior |
| :--- | :--- | :--- |
| **`GEMINI_API_KEY` / Gemini API** | Key missing, quota exceeded, timeout (>14s), or invalid JSON | Displays actual provider status; automatically uses deterministic `localExtractor.ts` and `vhipEngine.ts`. Original transcript is preserved. Translation displays honest unavailable notice instead of pretending translation succeeded. |
| **Browser `SpeechRecognition`** | Unsupported browser (e.g., Firefox) or offline network | Gracefully reports unavailability; worker switches seamlessly to **Wispr Flow dictation**, **Manual Fallback**, or optional **Audio AI**. |
| **Microphone Hardware / Permission** | Permission denied (`NotAllowedError`) or missing device | Releases streams cleanly, displays actionable guidance with Retry and Wispr Flow fallback controls, preserves local draft in `localStorage`. |
| **Browser `SpeechSynthesis`** | No OS voices installed | Displays full written readback, briefing, and V-HIP prompts without blocking workflow progression. |
| **Blank/Unset `DB_PATH`** | Env var omitted or empty string | Safely resolves to `<cwd>/data/shiftshield.db` and automatically creates parent directories. |
| **Network Interruption / Duplicate Click** | Double-click save or brief retry | `clientRequestId` unique constraint in SQLite prevents duplicate handovers; unfinished outgoing drafts remain preserved in browser `localStorage` until save succeeds. |

---

## 4. Safety & Integrity Guardrails

1. **AI Cannot Mutate Verification State:** Gemini output is strictly validated via Zod schemas and used only for drafting/semantic assistance. Final verification state transitions, escalation thresholds (`>= 2` failed comprehension attempts), and database commits are enforced deterministically by server + V-HIP code.
2. **Negation-First V-HIP Evaluation:** Contradictory timing and negation phrases (e.g., *"before the technician checks"*, *"I don't need to wait for inspection"*, *"immediately"*) are evaluated *before* positive keyword checks so dangerous misunderstandings never pass.
3. **Audio vs. Comprehension Separation:** Audio recognition failures increment `recognition_failures` only and never count toward the 2-attempt comprehension escalation limit.
4. **Immutable Audit History:** Supervisor manual communication acknowledgment is attributed explicitly to the supervisor and never deletes prior failed verification attempts.
