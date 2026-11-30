# ShiftShield Voice AI — Pitch Deck Content

**Team / Company:** INNOVEXERA  
**Event:** Scaler × Wispr Flow Hackathon  
**Tagline:** Every shift understood. Even in the noise.

> *Note on Projections:* All market reach, adoption, and impact metrics below are **explicitly labeled as projections / pilot targets**, not achieved deployment results.

---

## Slide 1: Problem & Solution
- **The Problem:**
  - Frontline industrial shift changes happen in 80–95 dB environments across multilingual teams (Tamil, Tanglish, Hindi, Hinglish, English).
  - Paper logbooks are rarely read mid-shift; hurried verbal handovers fail when incoming operators nod *"Yes"* without absorbing critical lockout or maintenance restrictions.
  - Lost warnings cause unplanned downtime, damaged equipment, and preventable workplace incidents.
- **Our Solution — ShiftShield Voice AI:**
  - **Voice-First Multilingual Capture:** Workers speak naturally in Tanglish, Tamil, English, Hindi, or Hinglish; ShiftShield extracts machine IDs, issues, pending actions, and restrictions, then confirms verbally with targeted spoken corrections.
  - **NoiseShield Engine:** Browser audio constraints (`noiseSuppression`, `echoCancellation`, `autoGainControl`) + Web Audio DSP voice-band filtering + real-time clipping/silence monitoring + safe repetition prompts.
  - **Voice Handover Integrity Protocol (V-HIP):** Two-way spoken comprehension checks that reject reflex *"Yes"* and contradictory statements, escalating unresolved instructions to supervisors.

---

## Slide 2: Target Users & Estimated Reach (Projections)
- **Primary Users:**
  1. Outgoing & Incoming Machine Operators (textile mills, CNC/machining shops, automotive ancillaries, warehouses).
  2. Floor Shift Supervisors & Maintenance Coordinators.
- **Projected Initial Addressable Base (Projections — Not Achieved Metrics):**
  - Tamil Nadu hosts one of India's densest manufacturing and textile clusters (Coimbatore, Tiruppur, Erode, Hosur, Sriperumbudur) with an estimated 40,000+ registered factories and SME spinning/weaving units.
  - **Projected Year 1 Pilot Target:** 5–10 mid-sized textile/machining facilities (~500–1,500 frontline shift operators).

---

## Slide 3: Technology Dependencies
- **Zero-Cost Core Stack (Mode 1 — Key-Free):**
  - React 19 + TypeScript + Vite frontend.
  - Node.js + Express + embedded SQLite (`better-sqlite3`) single-origin server.
  - Browser MediaDevices, Web Audio API (`AnalyserNode`, `BiquadFilterNode`, `DynamicsCompressorNode`), `SpeechRecognition`, and `SpeechSynthesis`.
  - Wispr Flow desktop dictation compatibility via dedicated editable voice-input fields.
- **Optional Cloud AI Enhancement (Mode 2):**
  - Server-side Google Gemini API (`gemini-4-hydrogen` for structured multilingual extraction/translation/semantic checks; `gemini-3.5-transcribe` for processed-audio transcription).

---

## Slide 4: Resilience — What If External Services Become Expensive or Unavailable?
- **Graceful Degradation Built Into Day 1 Architecture:**
  - **If Gemini API is unavailable, rate-limited, or removed:** ShiftShield automatically falls back to its **deterministic local rule-based extraction engine** and **deterministic V-HIP negation/safety evaluator** with clear provider status transparency. Zero downtime for core shift workflows.
  - **If Browser SpeechRecognition fails or internet drops:** Workers seamlessly switch to **Wispr Flow desktop dictation** or **Manual Fallback** without losing unfinished local drafts.
  - **Zero Cloud Database Lock-In:** SQLite runs locally on plant hardware or Docker volumes with automatic startup migration—zero recurring database SaaS fees.
  - **Future Local Model Path (Projected):** Modular `speechProviders.ts` and `server/ai/` adapters allow swapping in self-hosted Whisper.cpp / IndicConformer / local SLMs on plant edge servers if cloud pricing changes.

---

## Slide 5: Launch Plan (Projected Roadmap)
- **Phase 1 (Weeks 1–4 — Prototype Hardening):** Field noise recordings in real factory bays, expanded Tamil/Tanglish vocabulary rules, HTTPS edge-box deployment.
- **Phase 2 (Months 2–3 — Closed Pilot):** Deploy on shared ruggedized bay tablets (Android/Chrome + Wispr Flow supervisor workstations) across 2–3 partner facilities in Coimbatore/Tiruppur.
- **Phase 3 (Months 4–6 — Operational Integration):** Optional export of confirmed shift logs (CSV/PDF) for plant ERP/CMMS maintenance ticket teams while keeping ShiftShield strictly a communication verification layer.

---

## Slide 6: Initial Pilot in Tamil Nadu Industrial Facilities (Projected)
- **Why Tamil Nadu First:**
  - High concentration of 24×7 three-shift textile mills and precision engineering plants in **Coimbatore, Tiruppur, and Hosur**.
  - Strong real-world need for **Tamil + Tanglish** technical speech handling (e.g., *"Machine 04 overheating aaguthu, restart panna koodathu"*).
- **Projected Pilot Design:**
  - Start with 1 high-risk bay (e.g., Spinning / Boiler / Hydraulic Press line) per facility for 30 days.
  - Measure real audio capture quality, WER, critical-field accuracy, and supervisor escalation resolution time using ShiftShield's built-in Diagnostics & SQLite audit trail.

---

## Slide 7: Proposed Impact Measurement (Projections — Not Achieved Results)
| Metric | Measurement Method in ShiftShield | Projected Pilot Target |
| :--- | :--- | :--- |
| **Critical-Field Capture Accuracy** | Diagnostics calculator comparing ground-truth vs. confirmed machine ID & restriction | > 90% after spoken confirmation loop (Projection) |
| **Unacknowledged Critical Restrictions** | SQLite `handover_instructions` & `escalations` audit counts | Reduce unverified handovers by > 60% vs. informal verbal baseline (Projection) |
| **Handover Completion Time** | Shift timestamp deltas in `audit_events` | < 90 seconds per critical machine handover (Projection) |
| **Comprehension Catch Rate** | Count of incorrect/ambiguous V-HIP attempts caught before shift takeover | Track 100% of caught misunderstandings with preserved audit logs (Projection) |

> **Boundary Statement:** ShiftShield Voice AI verifies *verbal communication acknowledgment* only and is not certified industrial safety software.
