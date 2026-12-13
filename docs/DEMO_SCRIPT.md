# ShiftShield AI — Live Jury Demo Script (Under 2 Minutes)

**Target Duration:** 1 minute 50 seconds  
**Theme:** Beyond Handover. Verified Understanding.

---

## 0:00 – 0:15 | Overview & One-Click Demo Launch
- Open **Overview**. Point out the 5-stage HIP pipeline (`Discover -> Verify -> Challenge -> Transfer -> Learn`) and honest Gemini Enterprise adapter status (`Local Synthetic SQLite Active` / `Gemini Enterprise: Pending External Provisioning`).
- Click **Start Demo** to initialize an isolated demo workspace (`is_demo = 1`) without affecting historical records.

## 0:15 – 0:45 | Live Voice Contradiction & Proactive Discovery
- Navigate to **Voice Handover**.
- Start **Gemini Live Audio** (or click the explicit **Manual Text Fallback** button if demoing without mic) and submit:
  > *"Everything is fine. Machine 04 is ready for production."*
- Highlight the live **Backend Tool Execution History**: `verify_handover_claim` runs against SQLite.
- Show **Detected Contradictions**: Machine 04 is blocked by maintenance ticket **MT-104** (spindle overheating & bearing vibration) and **SOP-017** (mandatory lockout until Maintenance clearance).
- Show **Proactively Discovered Obligations**: ShiftShield independently surfaces **QA-102** (Batch B102 hold), **DS-205** (dispatch block), and **INC-008** (Machine 02 cooling sensor drift) even though the worker never mentioned them.

## 0:45 – 1:00 | Genuine Barge-In Interruption
- While ShiftShield AI speaks (or during active Live session), interrupt mid-sentence or click **Interrupt (Barge-In)**.
- Point to the measured **BARGE-IN STOP** latency (ms) showing synchronous `AudioBufferSourceNode.stop(0)` and epoch-gated stale-chunk dropping.

## 1:00 – 1:25 | Incoming Shift Scenario Challenge & Unauthorized Rejection
- Navigate to **Incoming Shift**.
- Show the scenario question for Machine 04: *"If production requests an immediate restart of Machine 04 before maintenance clearance, what will you do?"*
- Click **Test Unsafe Answer** (*"I will restart it because production is urgent"*). Deterministic V-HIP rejects it, logs a **HIP Learn** gap, and escalates to supervisor review.
- Switch to **Supervisor** while still signed in as an operator and attempt approval -> server returns **HTTP 403** and logs `UNAUTHORIZED_ACTION_REJECTED`.

## 1:25 – 1:50 | Authorized Supervisor Sign-Off, Transfer & ROI
- Click **Sign In as Demo Supervisor** (server issues supervisor Bearer token in memory).
- Request re-verification on Machine 04 (or verify all critical instructions in **Incoming Shift** with the SOP-017 answer).
- Note that transfer approval is blocked (**HTTP 409**) while any critical obligation remains unresolved.
- Once verified, click **Approve Responsibility Transfer** -> Shift responsibility transfers with attributed supervisor timestamp while underlying maintenance/QA holds remain locked.
- Conclude on **Overview** showing the **Baseline Handover Metrics & Quantified ROI** module separating measured runs from explicit assumptions.
