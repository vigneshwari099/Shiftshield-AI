# ShiftShield Voice AI — Hackathon Demo Script (2m 45s)

**Team:** INNOVEXERA · **Hackathon:** Scaler × Wispr Flow Hackathon  
**Target Duration:** ~2 minutes 45 seconds  
**Visual Theme:** Obsidian & Copper (`#151A19` / `#232B28` / `#DCA46B`)

---

## 0:00 – 0:20 · 1. The Frontline Shift Handover Problem
- **Screen:** Voice Workspace showing the signature **Living Voice Orb** on the left/center and the Structured Shift Intelligence panel on the right.
- **Narration:** *"In Indian factories, textile mills, and warehouses, critical shift handovers happen fast in noisy rooms across mixed languages like Tamil, Tanglish, and English. Too often, an outgoing operator warns about an overheating machine, the incoming operator nods and says 'Yes' without hearing the restriction, and equipment gets restarted prematurely. ShiftShield Voice AI makes sure every shift is understood — even in the noise."*

## 0:20 – 0:45 · 2. Living Voice Orb & Real Audio-Reactive Voice Experience
- **Action:** Tap the **Living Voice Orb** (Browser Mic mode). Speak softly, then clearly, then pause briefly.
- **Show:** Permission transition (`Connecting to your microphone...`) -> real Web Audio API `AnalyserNode` concentric sound waves & 56 copper radial frequency bars expanding organically with actual voice intensity -> waves settling gently on silence (`Take your time. I'm listening.`).
- **Narration:** *"Our Living Voice Orb responds directly to real microphone audio via the Web Audio API — no fake waveforms — with distinct visual states for listening, silence, processing, and spoken playback."*

## 0:45 – 1:10 · 3. Natural Multilingual Handover Capture (Tanglish / English)
- **Action:** Dictate or speak:  
  *"Machine number four overheating aaguthu. Maintenance team-ku inform panniten. Technician check panra varaikkum machine restart panna koodathu."*
- **Show:** Orb transitions cleanly to `Understanding your handover...` -> right panel extracts `Machine 04`, `Machine is overheating`, `Maintenance Team`, and `Do not restart Machine 04 until technician inspection is completed` -> orb shifts to `ShiftShield is speaking...` (sage-green waves, mic suspended) and reads back the summary, then enters `Is this information correct?`.

## 1:10 – 1:25 · 4. Seamless Wispr Flow Dictation & Targeted Spoken Correction
- **Action:** Switch the provider tab to **Wispr Flow** (show orb entering `Wispr Flow dictation ready.` with browser mic cleanly off). Focus the dictation box, use your Wispr Flow hotkey (or submit directly):  
  *"Machine four illa, machine five. All other instructions are correct."*
- **Show:** ONLY `machineId` updates from `Machine 04` to `Machine 05` (and the restriction updates to `Machine 05`), while issue, team, and pending action remain untouched. Confirm and click **Save Confirmed Handover** -> SQLite persistence confirmed (`Handover saved.` green checkmark state).

## 1:25 – 1:45 · 5. Incoming Worker Spoken Briefing
- **Action:** Switch Prototype Role to **Incoming Worker (`Priya S.`)** -> open **Incoming Shift**.
- **Show:** Saved handover for `Machine 05` loaded from SQLite. Trigger `"Start my handover"` or `"Speak slowly"` to hear the structured spoken briefing, then click **Start V-HIP Verification**.

## 1:45 – 2:15 · 6. V-HIP Active Verification: Negation Trap & Escalation
- **Action:** In **Integrity Review**, ShiftShield asks the open-ended question: *"When can you restart Machine 05?"*
- **Test 1 (Negation Trap):** Answer *"I don't need to wait for inspection."* -> V-HIP catches the negation BEFORE positive keyword matching, marks `INCORRECT` (restrained red state), reminds the worker of the restriction, and keeps the instruction unacknowledged.
- **Test 2 (Ambiguous / Second Failure -> Escalation):** Answer *"I will restart before the technician checks."* (or *"Later."*) -> second unresolved attempt automatically escalates to **`SUPERVISOR_REVIEW_REQUIRED`** (or answer *"Only after the technician completes the inspection."* on another instruction to show the **green checkmark `Communication acknowledged.`** state and Integrity Ring hitting **100%**).

## 2:15 – 2:30 · 7. Supervisor Oversight & Immutable Audit Trail
- **Action:** Switch Prototype Role to **Supervisor (`Rajeshwari N.`)** -> open **Supervisor**.
- **Show:** Real SQLite metrics, full original transcript, every failed worker answer preserved, and open escalation queue. Show Wispr Flow–compatible supervisor review note field and record an attributed **Manual Communication Acknowledgment** (noting that prior failed attempts remain intact and ShiftShield never authorizes machinery restart).

## 2:30 – 2:45 · 8. NoiseShield Diagnostics, Key-Free Portability & Close
- **Action:** Briefly flash **Diagnostics** (applied browser constraints, raw vs. NoiseShield DSP A/B comparison, honest WER calculator) and mention one-command `docker compose up --build` key-free startup.
- **Closing Line:** *"ShiftShield Voice AI — built with zero mandatory API keys, real Web Audio intelligence, Wispr Flow compatibility, and honest safety verification. Every shift understood. Even in the noise."*
