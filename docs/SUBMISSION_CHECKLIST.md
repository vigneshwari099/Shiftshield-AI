# ShiftShield Voice AI — Release & Submission Checklist

## Automated Engineering Checks (Verified)
- [x] `npm run lint` (`tsc --noEmit`) passes with 0 errors
- [x] `npm run build` (`vite build`) produces clean production bundle
- [x] `npm test` (`vitest run`) passes 20/20 unit, Express API, and SQLite persistence tests (covering Tests A, C, D, E, F, H, I, J, K, L, O)
- [x] Live production key-free startup tested (`GEMINI_API_KEY="" NODE_ENV=production ./node_modules/.bin/tsx server.ts` -> `/api/health` HTTP 200, `key_free`)
- [x] Blank `DB_PATH` safely falls back to `./data/shiftshield.db` and creates parent directories automatically
- [x] `Dockerfile` hardened to handle repositories with or without `package-lock.json` and invoke `./node_modules/.bin/tsx` directly without runtime npm downloads
- [x] No secrets, API keys, `.env` files, or `.db` data artifacts committed to source
- [x] `LivingVoiceOrb` implements all 9 conversational states + `wispr_ready` state with real `AnalyserNode` Canvas reactivity, throttled telemetry, and `prefers-reduced-motion` support
- [x] V-HIP negation trap (`"I don't need to wait for inspection."` and `"I will restart before the technician checks."`) verified as `INCORRECT` before positive keyword matching
- [x] Explicit prototype & safety disclaimers present in UI and documentation (communication acknowledgment only; no machinery control)

## Manual Pre-Submission Checks (Run Locally Before Submitting)
- [ ] Run `docker compose up --build` on a machine with Docker Desktop/Engine and verify `http://localhost:8080/api/health`
- [ ] Verify live microphone capture, silence settling, and track release in Chrome/Edge on desktop & mobile
- [ ] Verify Wispr Flow desktop/mobile app dictation across Voice Workspace, Incoming Shift, Integrity Review, and Supervisor Notes
- [ ] Inspect responsive layouts in Chrome DevTools at `360px`, `390px`, `768px`, `1024px`, and `1440px`
- [ ] Record ~2m45s demo video following `docs/DEMO_SCRIPT.md`
- [ ] Push clean public repository and replace `<PUBLIC_REPOSITORY_URL>` placeholder in `README.md`
