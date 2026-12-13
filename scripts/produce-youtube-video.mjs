#!/usr/bin/env node
/**
 * ShiftShield Voice AI — YouTube-Ready Full HD (1920x1080 @ 30 FPS) Production Pipeline
 *
 * Generates:
 *  1. Real studio voice-over narration & multi-speaker dialogues via server Gemini TTS
 *     (4 distinct Indian English voices: Narrator, Outgoing Worker, Incoming Worker, AI Assistant)
 *  2. Original royalty-free cinematic ambient score + subtle industrial UI sound cues
 *  3. Broadcast-mastered audio mix with automatic sidechain music ducking during speech
 *  4. Real per-frame audio-reactive Living Voice Orb + 1080p30 H.264/AAC MP4
 *  5. Synchronized SRT + WebVTT subtitles & production-manifest.json
 *
 * Strictly isolated from the main ShiftShield application code.
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';

const ROOT = process.cwd();
const VIDEO_DIR = path.join(ROOT, 'public', 'video');
const AUDIO_DIR = path.join(VIDEO_DIR, 'audio');
const BUILD_DIR = path.join(ROOT, '.video-build-tmp');

fs.mkdirSync(VIDEO_DIR, { recursive: true });
fs.mkdirSync(AUDIO_DIR, { recursive: true });
fs.mkdirSync(BUILD_DIR, { recursive: true });

const API_BASE = process.env.VIDEO_STUDIO_API || 'http://127.0.0.1:3000';
const WIDTH = 1920;
const HEIGHT = 1080;
const FPS = 30;
const SAMPLE_RATE = 48000;

// ---------------------------------------------------------------------------
// 1. Register verified system fonts
// ---------------------------------------------------------------------------
function registerFonts() {
  const fonts = [
    ['/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf', 'ShiftSans'],
    ['/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf', 'ShiftSansBold'],
    ['/usr/share/fonts/truetype/noto/NotoSansDisplay-Bold.ttf', 'ShiftDisplay'],
    ['/usr/share/fonts/truetype/noto/NotoSansTamil-Regular.ttf', 'ShiftTamil'],
    ['/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Regular.ttf', 'ShiftMono'],
    ['/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Medium.ttf', 'ShiftMonoMedium'],
    ['/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Bold.ttf', 'ShiftMonoBold'],
  ];
  for (const [fontPath, family] of fonts) {
    if (fs.existsSync(fontPath)) {
      GlobalFonts.registerFromPath(fontPath, family);
    }
  }
}

// ---------------------------------------------------------------------------
// 2. Voice Cast & 9-Scene YouTube Script (~2m 48s target, <= 3m 00s strict)
// ---------------------------------------------------------------------------
const VOICES = {
  narrator: {
    label: 'NARRATOR',
    voiceName: 'Charon',
    color: '#DCA46B',
    style:
      'Professional, confident male Indian English product documentary narrator. Natural conversational tone, crisp pronunciation, warm authority, steady smooth pace.',
  },
  murugan: {
    label: 'MURUGAN K. · OUTGOING WORKER',
    voiceName: 'Fenrir',
    color: '#E8B96E',
    style:
      'Natural, grounded South Indian male factory technician speaking clear Tamil-English Tanglish and Indian English in a practical conversational voice, steady pace.',
  },
  priya: {
    label: 'PRIYA S. · INCOMING WORKER',
    voiceName: 'Zephyr',
    color: '#79C6A3',
    style:
      'Clear, natural South Indian female machine operator speaking confident Indian English at a steady conversational pace.',
  },
  ai: {
    label: 'SHIFTSHIELD VOICE AI',
    voiceName: 'Kore',
    color: '#F5F2EA',
    style:
      'Calm, reassuring, crystal-clear female Indian English voice assistant. Measured cadence, crisp articulation of machine identifiers and safety instructions.',
  },
};

const SCENES = [
  {
    id: 'scene-01',
    number: 1,
    title: 'The Shift Handover Gap',
    badgeType: 'ILLUSTRATIVE',
    badgeText: 'ILLUSTRATIVE CONTEXT',
    subtitleHint: 'Industrial Challenge & Brand Reveal',
    clips: [
      {
        clipId: 's01_narrator_a',
        speaker: 'narrator',
        text: 'Every eight hours on a noisy factory floor, critical machine safety instructions pass from one shift to the next. Across Tamil, Tanglish, and English, hurried handovers and reflex yes answers leave dangerous blind spots.',
        subtitleLines: [
          'Every eight hours on a noisy factory floor, critical machine safety instructions pass between shifts.',
          'Across Tamil, Tanglish, and English, hurried handovers and reflex "Yes" answers leave dangerous blind spots.',
        ],
        gapAfter: 0.35,
      },
      {
        clipId: 's01_narrator_b',
        speaker: 'narrator',
        text: 'Meet ShiftShield Voice AI by Innovexera — built for the Scaler and Wispr Flow Hackathon.',
        subtitleLines: [
          'Meet ShiftShield Voice AI by INNOVEXERA — built for the Scaler × Wispr Flow Hackathon.',
        ],
        gapAfter: 0.7,
      },
    ],
  },
  {
    id: 'scene-02',
    number: 2,
    title: 'Living Voice Orb',
    badgeType: 'ACTUAL_APP',
    badgeText: 'ACTUAL APPLICATION FLOW',
    subtitleHint: 'Web Audio API · Real Audio-Reactive Visualization',
    clips: [
      {
        clipId: 's02_narrator',
        speaker: 'narrator',
        text: 'Inside the ShiftShield Voice Workspace, our signature Living Voice Orb replaces static buttons with real Web Audio API visualization. Concentric copper waves and fifty-six radial frequency bars expand naturally with voice intensity and settle smoothly on pause.',
        subtitleLines: [
          'Inside the ShiftShield Voice Workspace, the Living Voice Orb uses real Web Audio API analysis.',
          'Concentric copper waves and 56 radial frequency bars expand with voice energy and settle smoothly on pause.',
        ],
        sfxAtStart: 'mic_open',
        gapAfter: 0.6,
      },
    ],
  },
  {
    id: 'scene-03',
    number: 3,
    title: 'Tanglish Outgoing Handover',
    badgeType: 'ACTUAL_APP',
    badgeText: 'ACTUAL APPLICATION FLOW',
    subtitleHint: 'Outgoing Worker (Murugan K.) · Structured Intelligence',
    clips: [
      {
        clipId: 's03_murugan',
        speaker: 'murugan',
        text: 'Machine number four overheating aaguthu. Maintenance team-ku inform panniten. Technician check panra varaikkum machine restart panna koodathu.',
        subtitleLines: [
          '"Machine number four overheating aaguthu. Maintenance team-ku inform panniten.',
          'Technician check panra varaikkum machine restart panna koodathu."',
        ],
        sfxAtStart: 'mic_open',
        gapAfter: 0.35,
      },
      {
        clipId: 's03_narrator',
        speaker: 'narrator',
        text: 'ShiftShield turns noisy Tanglish speech into structured Shift Intelligence, then suspends the microphone to read back every safety rule.',
        subtitleLines: [
          'ShiftShield extracts structured Shift Intelligence from Tanglish speech and suspends the mic for clean read-back.',
        ],
        gapAfter: 0.3,
      },
      {
        clipId: 's03_ai',
        speaker: 'ai',
        text: 'I captured Machine 04: overheating reported, maintenance informed, and do not restart until the technician completes inspection.',
        subtitleLines: [
          'Captured Machine 04: overheating reported, maintenance informed — do not restart until technician inspection.',
        ],
        gapAfter: 0.6,
      },
    ],
  },
  {
    id: 'scene-04',
    number: 4,
    title: 'Wispr Flow Voice Correction',
    badgeType: 'ACTUAL_APP',
    badgeText: 'ACTUAL APPLICATION FLOW',
    subtitleHint: 'Zero-Collision OS Dictation · Targeted Field Patch',
    clips: [
      {
        clipId: 's04_narrator_a',
        speaker: 'narrator',
        text: 'Spotted a mistake? One click activates Wispr Flow mode — releasing the browser microphone while keeping the composer ready for instant OS-level voice dictation.',
        subtitleLines: [
          'One click activates Wispr Flow mode — releasing the browser mic for instant OS-level voice dictation.',
        ],
        sfxAtStart: 'wispr_switch',
        gapAfter: 0.35,
      },
      {
        clipId: 's04_murugan',
        speaker: 'murugan',
        text: 'Machine four illa, machine five. All other instructions are correct.',
        subtitleLines: [
          '"Machine four illa, machine five. All other instructions are correct."',
        ],
        gapAfter: 0.35,
      },
      {
        clipId: 's04_narrator_b',
        speaker: 'narrator',
        text: 'Only the machine ID updates from Machine 04 to Machine 05, preserving every safety constraint before saving to SQLite.',
        subtitleLines: [
          'Only Machine ID updates (Machine 04 → Machine 05), preserving every safety rule before saving to SQLite.',
        ],
        sfxAtEnd: 'success_chime',
        gapAfter: 0.6,
      },
    ],
  },
  {
    id: 'scene-05',
    number: 5,
    title: 'Incoming Worker Briefing',
    badgeType: 'ACTUAL_APP',
    badgeText: 'ACTUAL APPLICATION FLOW',
    subtitleHint: 'Incoming Worker (Priya S.) · Spoken Safety Briefing',
    clips: [
      {
        clipId: 's05_priya',
        speaker: 'priya',
        text: 'Start my handover.',
        subtitleLines: ['"Start my handover."'],
        sfxAtStart: 'mic_open',
        gapAfter: 0.3,
      },
      {
        clipId: 's05_ai',
        speaker: 'ai',
        text: 'Welcome, Priya. Critical alert for Machine 05: overheating reported. Maintenance has been notified. Do not restart until the technician completes inspection.',
        subtitleLines: [
          'Welcome, Priya. Critical alert for Machine 05: overheating reported, maintenance notified.',
          'Do not restart until the technician completes inspection.',
        ],
        gapAfter: 0.3,
      },
      {
        clipId: 's05_narrator',
        speaker: 'narrator',
        text: 'Incoming workers can tap Speak Slowly or Explain in Tamil anytime — before verification starts.',
        subtitleLines: [
          'Workers can tap "Speak Slowly" or "Explain in Tamil" anytime before verification begins.',
        ],
        gapAfter: 0.55,
      },
    ],
  },
  {
    id: 'scene-06',
    number: 6,
    title: 'V-HIP Negation Safety Gate',
    badgeType: 'ACTUAL_APP',
    badgeText: 'ACTUAL APPLICATION FLOW',
    subtitleHint: 'Deterministic Negation Detection · Blocks False Acknowledgment',
    clips: [
      {
        clipId: 's06_ai_q',
        speaker: 'ai',
        text: 'To confirm understanding, when can you restart Machine 05?',
        subtitleLines: ['"To confirm understanding, when can you restart Machine 05?"'],
        gapAfter: 0.3,
      },
      {
        clipId: 's06_priya_wrong',
        speaker: 'priya',
        text: "I don't need to wait for inspection.",
        subtitleLines: ['"I don\'t need to wait for inspection."'],
        sfxAtStart: 'mic_open',
        sfxAtEnd: 'warn_tone',
        gapAfter: 0.35,
      },
      {
        clipId: 's06_narrator',
        speaker: 'narrator',
        text: 'Our deterministic V-HIP engine catches the negation immediately — rejecting unsafe answers instead of falling for naive keyword matching.',
        subtitleLines: [
          'V-HIP catches the negation deterministically — blocking unsafe answers instead of naive keyword matching.',
        ],
        gapAfter: 0.25,
      },
      {
        clipId: 's06_ai_warn',
        speaker: 'ai',
        text: 'That is not safe. You must wait until the technician completes the inspection before restarting Machine 05.',
        subtitleLines: [
          '"That is not safe. You must wait until the technician completes the inspection before restarting Machine 05."',
        ],
        gapAfter: 0.55,
      },
    ],
  },
  {
    id: 'scene-07',
    number: 7,
    title: 'V-HIP Verified Acknowledgment',
    badgeType: 'ACTUAL_APP',
    badgeText: 'ACTUAL APPLICATION FLOW',
    subtitleHint: '100% Verified Handover Integrity · SQLite Audit Logged',
    clips: [
      {
        clipId: 's07_priya_ok',
        speaker: 'priya',
        text: 'Only after the technician completes the inspection.',
        subtitleLines: ['"Only after the technician completes the inspection."'],
        sfxAtStart: 'mic_open',
        sfxAtEnd: 'success_chime',
        gapAfter: 0.3,
      },
      {
        clipId: 's07_ai_ok',
        speaker: 'ai',
        text: 'Thank you, Priya. Communication acknowledged and logged.',
        subtitleLines: ['"Thank you, Priya. Communication acknowledged and logged."'],
        gapAfter: 0.3,
      },
      {
        clipId: 's07_narrator',
        speaker: 'narrator',
        text: 'Handover Integrity locks in at one hundred percent — backed by a verified comprehension record.',
        subtitleLines: [
          'Handover Integrity reaches 100% — backed by an immutable, verified comprehension record.',
        ],
        gapAfter: 0.55,
      },
    ],
  },
  {
    id: 'scene-08',
    number: 8,
    title: 'Supervisor Oversight & NoiseShield Lab',
    badgeType: 'ACTUAL_APP',
    badgeText: 'ACTUAL APPLICATION FLOW',
    subtitleHint: 'Audit Trail · 85 Hz–3.8 kHz DSP Filtering · Docker Deployment',
    clips: [
      {
        clipId: 's08_narrator',
        speaker: 'narrator',
        text: 'Supervisors review escalations, failed attempts, and Wispr Flow notes in one immutable audit trail. Inside the NoiseShield Lab, engineers test real 85-hertz to 3.8-kilohertz DSP filtering with honest WER measurement — running locally in one Docker command.',
        subtitleLines: [
          'Supervisors inspect escalations, failed attempts, and Wispr Flow notes in one immutable audit trail.',
          'NoiseShield Lab tests 85 Hz–3.8 kHz DSP filtering with honest WER metrics — ready via docker compose up.',
        ],
        gapAfter: 0.65,
      },
    ],
  },
  {
    id: 'scene-09',
    number: 9,
    title: 'ShiftShield Voice AI · Outro',
    badgeType: 'ILLUSTRATIVE',
    badgeText: 'BRAND OUTRO',
    subtitleHint: 'Every Shift Understood — Even in the Noise',
    clips: [
      {
        clipId: 's09_narrator',
        speaker: 'narrator',
        text: 'ShiftShield Voice AI by Innovexera. Every shift understood — even in the noise.',
        subtitleLines: [
          'ShiftShield Voice AI by INNOVEXERA — Every shift understood, even in the noise.',
        ],
        gapAfter: 2.8,
      },
    ],
  },
];

// ---------------------------------------------------------------------------
// 3. Helper: Synthesize clips via server /api/video-studio/synthesize-clip
// ---------------------------------------------------------------------------
async function synthesizeAllClips() {
  console.log('\n[1/6] Synthesizing studio voice-over clips via Gemini TTS...');
  const allClips = SCENES.flatMap((s) => s.clips);
  for (let i = 0; i < allClips.length; i++) {
    const clip = allClips[i];
    const voice = VOICES[clip.speaker];
    let data = null;
    for (let attempt = 1; attempt <= 6; attempt++) {
      const res = await fetch(`${API_BASE}/api/video-studio/synthesize-clip`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clipId: clip.clipId,
          text: clip.text,
          voiceName: voice.voiceName,
          style: voice.style,
          overwrite: false,
        }),
      });
      if (res.ok) {
        data = await res.json();
        break;
      }
      const errText = await res.text();
      if ((res.status === 429 || /RESOURCE_EXHAUSTED|429|quota/i.test(errText)) && attempt < 6) {
        const retryMatch = errText.match(/retry in\s+([\d.]+)s/i) || errText.match(/retryDelay\\":\\"(\d+)s/i);
        const waitSec = retryMatch ? Math.ceil(parseFloat(retryMatch[1])) + 2 : 24;
        console.log(
          `  [rate-limit] ${clip.clipId}: waiting ${waitSec}s before retry (${attempt}/5)...`
        );
        await new Promise((r) => setTimeout(r, waitSec * 1000));
        continue;
      }
      throw new Error(`TTS failed for ${clip.clipId} (${res.status}): ${errText}`);
    }
    console.log(
      `  (${i + 1}/${allClips.length}) ${clip.clipId} [${voice.voiceName}] -> ${data.cached ? 'cached' : 'generated'} (${data.bytes} bytes)`
    );
  }
}

// ---------------------------------------------------------------------------
// 4. Trim silence, loudness-normalize to 48kHz stereo, measure exact duration
// ---------------------------------------------------------------------------
function processVoiceClips() {
  console.log('\n[2/6] Trimming dead air & loudness-normalizing all clips (48kHz stereo)...');
  const normDir = path.join(BUILD_DIR, 'norm');
  fs.mkdirSync(normDir, { recursive: true });

  const processed = new Map();
  for (const scene of SCENES) {
    for (const clip of scene.clips) {
      const rawPath = path.join(AUDIO_DIR, `${clip.clipId}.wav`);
      const outPath = path.join(normDir, `${clip.clipId}.wav`);

      // Remove excessive leading/trailing silence, high-pass at 75Hz for crisp clarity, normalize to -16 LUFS
      execFileSync(
        'ffmpeg',
        [
          '-y',
          '-v',
          'error',
          '-i',
          rawPath,
          '-af',
          'highpass=f=75,silenceremove=start_periods=1:start_duration=0.02:start_threshold=-42dB:detection=peak,areverse,silenceremove=start_periods=1:start_duration=0.04:start_threshold=-42dB:detection=peak,areverse,loudnorm=I=-16:TP=-1.5:LRA=8,aresample=48000',
          '-ac',
          '2',
          '-c:a',
          'pcm_s16le',
          outPath,
        ],
        { stdio: 'inherit' }
      );

      const durStr = execFileSync(
        'ffprobe',
        [
          '-v',
          'error',
          '-show_entries',
          'format=duration',
          '-of',
          'default=noprint_wrappers=1:nokey=1',
          outPath,
        ],
        { encoding: 'utf-8' }
      ).trim();
      const duration = parseFloat(durStr);
      processed.set(clip.clipId, { path: outPath, duration });
    }
  }
  return processed;
}

// ---------------------------------------------------------------------------
// 5. Build exact timeline & verify <= 178s (target ~2m 48s–2m 52s)
// ---------------------------------------------------------------------------
function buildTimeline(processed) {
  const INTRO_LEAD = 1.4; // subtle cinematic logo swell before narrator speaks
  let rawSpeechSum = 0;
  let rawGapSum = 0;
  for (const s of SCENES) {
    for (const c of s.clips) {
      rawSpeechSum += processed.get(c.clipId).duration;
      rawGapSum += c.gapAfter;
    }
  }

  // If raw speech + minimum gaps would exceed 173s, apply a gentle, natural pitch-preserving tempo (e.g., 1.03x-1.08x)
  const minGapsTotal = rawGapSum * 0.55;
  const maxSpeechBudget = 172.0 - INTRO_LEAD - minGapsTotal;
  if (rawSpeechSum > maxSpeechBudget) {
    const tempo = Math.min(1.12, Math.max(1.01, rawSpeechSum / maxSpeechBudget));
    console.log(
      `  [pacing] Total speech ${rawSpeechSum.toFixed(1)}s exceeds 2m50s budget; applying gentle ${tempo.toFixed(3)}x pitch-preserving pacing...`
    );
    const pacedDir = path.join(BUILD_DIR, 'paced');
    fs.mkdirSync(pacedDir, { recursive: true });
    rawSpeechSum = 0;
    for (const s of SCENES) {
      for (const c of s.clips) {
        const info = processed.get(c.clipId);
        const pacedPath = path.join(pacedDir, `${c.clipId}.wav`);
        execFileSync(
          'ffmpeg',
          [
            '-y',
            '-v',
            'error',
            '-i',
            info.path,
            '-af',
            `atempo=${tempo.toFixed(4)}`,
            '-ar',
            '48000',
            '-ac',
            '2',
            '-c:a',
            'pcm_s16le',
            pacedPath,
          ],
          { stdio: 'inherit' }
        );
        const durStr = execFileSync(
          'ffprobe',
          [
            '-v',
            'error',
            '-show_entries',
            'format=duration',
            '-of',
            'default=noprint_wrappers=1:nokey=1',
            pacedPath,
          ],
          { encoding: 'utf-8' }
        ).trim();
        const duration = parseFloat(durStr);
        processed.set(c.clipId, { path: pacedPath, duration });
        rawSpeechSum += duration;
      }
    }
  }

  let cursor = INTRO_LEAD;
  const rawTotal = INTRO_LEAD + rawSpeechSum + rawGapSum;
  const gapScale = rawTotal > 173 ? Math.max(0.5, (172 - INTRO_LEAD - rawSpeechSum) / rawGapSum) : 1.0;

  const timelineClips = [];
  const timelineScenes = [];

  for (const scene of SCENES) {
    const sceneStart = scene.number === 1 ? 0 : cursor;
    const sceneClipEntries = [];
    for (const clip of scene.clips) {
      const info = processed.get(clip.clipId);
      const startSec = cursor;
      const endSec = startSec + info.duration;
      const entry = {
        ...clip,
        sceneId: scene.id,
        sceneNumber: scene.number,
        wavPath: info.path,
        duration: info.duration,
        startSec,
        endSec,
      };
      timelineClips.push(entry);
      sceneClipEntries.push(entry);
      cursor = endSec + clip.gapAfter * gapScale;
    }
    const sceneEnd = cursor;
    timelineScenes.push({
      ...scene,
      startSec: sceneStart,
      endSec: sceneEnd,
      clips: sceneClipEntries,
    });
  }

  const totalDuration = Math.min(179.5, Math.ceil(cursor * 10) / 10);
  if (timelineScenes.length > 0) {
    timelineScenes[timelineScenes.length - 1].endSec = totalDuration;
  }

  console.log(
    `  Timeline assembled: ${timelineClips.length} clips across ${timelineScenes.length} scenes | Total Duration: ${totalDuration.toFixed(2)}s (${Math.floor(totalDuration / 60)}m ${(totalDuration % 60).toFixed(1)}s)`
  );
  return { totalDuration, timelineClips, timelineScenes };
}

// ---------------------------------------------------------------------------
// 6. Pure-Node WAV Helpers: Voice Bus, Real 30fps Audio Envelopes, BGM, SFX
// ---------------------------------------------------------------------------
function readStereoWavSamples(wavPath) {
  const buf = fs.readFileSync(wavPath);
  // Locate 'data' chunk robustly
  let offset = 12;
  let dataStart = 44;
  let dataSize = buf.length - 44;
  while (offset + 8 <= buf.length) {
    const id = buf.subarray(offset, offset + 4).toString('ascii');
    const size = buf.readUInt32LE(offset + 4);
    if (id === 'data') {
      dataStart = offset + 8;
      dataSize = Math.min(size, buf.length - dataStart);
      break;
    }
    offset += 8 + size + (size % 2);
  }
  const numFrames = Math.floor(dataSize / 4); // 2 channels * 2 bytes
  const left = new Float32Array(numFrames);
  const right = new Float32Array(numFrames);
  for (let i = 0; i < numFrames; i++) {
    left[i] = buf.readInt16LE(dataStart + i * 4) / 32768;
    right[i] = buf.readInt16LE(dataStart + i * 4 + 2) / 32768;
  }
  return { left, right, numFrames };
}

function writeStereoWav(outPath, left, right, sampleRate = SAMPLE_RATE) {
  const numFrames = left.length;
  const dataBytes = numFrames * 4;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < numFrames; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    buf.writeInt16LE(Math.round(l * 32767), 44 + i * 4);
    buf.writeInt16LE(Math.round(r * 32767), 44 + i * 4 + 2);
  }
  fs.writeFileSync(outPath, buf);
}

function assembleVoiceBusAndEnvelopes(totalDuration, timelineClips) {
  console.log('\n[3/6] Building sample-accurate voice bus & real 30fps Living Voice Orb envelopes...');
  const totalSamples = Math.ceil(totalDuration * SAMPLE_RATE);
  const vLeft = new Float32Array(totalSamples);
  const vRight = new Float32Array(totalSamples);

  for (const clip of timelineClips) {
    const { left, right, numFrames } = readStereoWavSamples(clip.wavPath);
    const startSample = Math.floor(clip.startSec * SAMPLE_RATE);
    for (let i = 0; i < numFrames; i++) {
      const idx = startSample + i;
      if (idx >= totalSamples) break;
      // Micro 8ms fade-in/out to prevent clicks
      const fadeSamples = Math.min(384, Math.floor(numFrames / 4));
      let env = 1.0;
      if (i < fadeSamples) env = i / fadeSamples;
      else if (i > numFrames - fadeSamples) env = (numFrames - i) / fadeSamples;
      vLeft[idx] += left[i] * env;
      vRight[idx] += right[i] * env;
    }
  }

  const voiceBusPath = path.join(BUILD_DIR, 'voice-bus.wav');
  writeStereoWav(voiceBusPath, vLeft, vRight);

  // Extract genuine per-frame (30 FPS) RMS & 56-bar frequency-weighted energy from the real voice PCM
  const totalFrames = Math.ceil(totalDuration * FPS);
  const samplesPerFrame = Math.floor(SAMPLE_RATE / FPS);
  const frameRms = new Float32Array(totalFrames);
  const frameBands = new Array(totalFrames);

  let smoothRms = 0;
  const smoothBars = new Float32Array(56);

  // Precompute cosine/sine basis for 14 representative vocal bands (140Hz..3600Hz)
  const bandFreqs = [
    140, 210, 300, 420, 560, 740, 960, 1220, 1520, 1860, 2240, 2680, 3140, 3600,
  ];
  const windowSize = 512;

  for (let f = 0; f < totalFrames; f++) {
    const start = f * samplesPerFrame;
    let sumSq = 0;
    for (let i = 0; i < samplesPerFrame; i++) {
      const idx = start + i;
      if (idx < totalSamples) {
        const s = 0.5 * (vLeft[idx] + vRight[idx]);
        sumSq += s * s;
      }
    }
    const rawRms = Math.sqrt(sumSq / samplesPerFrame);
    const normRms = Math.min(1, rawRms * 3.8);
    smoothRms = smoothRms * 0.68 + normRms * 0.32;
    frameRms[f] = smoothRms;

    // Real Goertzel / DFT magnitude on actual PCM window for 14 vocal bands -> interpolated smoothly to 56 radial bars
    const bandMags = new Float32Array(bandFreqs.length);
    for (let b = 0; b < bandFreqs.length; b++) {
      const omega = (2 * Math.PI * bandFreqs[b]) / SAMPLE_RATE;
      let re = 0;
      let im = 0;
      for (let n = 0; n < windowSize; n++) {
        const idx = start + n * 2;
        if (idx >= totalSamples) break;
        const hann = 0.5 * (1 - Math.cos((2 * Math.PI * n) / (windowSize - 1)));
        const sample = 0.5 * (vLeft[idx] + vRight[idx]) * hann;
        re += sample * Math.cos(omega * n * 2);
        im -= sample * Math.sin(omega * n * 2);
      }
      bandMags[b] = Math.min(1, (Math.sqrt(re * re + im * im) / windowSize) * 26);
    }

    const bars = new Float32Array(56);
    for (let k = 0; k < 56; k++) {
      // Mirror across circle symmetrically for organic radial balance
      const sym = k < 28 ? k : 55 - k;
      const pos = (sym / 27) * (bandFreqs.length - 1);
      const lo = Math.floor(pos);
      const hi = Math.min(bandFreqs.length - 1, lo + 1);
      const frac = pos - lo;
      const val = bandMags[lo] * (1 - frac) + bandMags[hi] * frac;
      smoothBars[k] = smoothBars[k] * 0.62 + val * 0.38;
      bars[k] = smoothBars[k];
    }
    frameBands[f] = bars;
  }

  return { voiceBusPath, frameRms, frameBands, totalFrames };
}

function synthesizeBackgroundMusicAndSfx(totalDuration, timelineClips) {
  console.log('\n[4/6] Synthesizing original royalty-free cinematic ambient score & UI sound cues...');
  const totalSamples = Math.ceil(totalDuration * SAMPLE_RATE);
  const bgmL = new Float32Array(totalSamples);
  const bgmR = new Float32Array(totalSamples);

  // Subtle warm Obsidian & Copper ambient progression: Dm9 -> BbMaj7 -> Gm9 -> Asus4/A7
  const chords = [
    [73.42, 146.83, 220.0, 261.63, 329.63], // Dm9 (D2, D3, A3, C4, E4)
    [58.27, 116.54, 174.61, 220.0, 293.66], // BbMaj7 (Bb1, Bb2, F3, A3, D4)
    [98.0, 146.83, 196.0, 233.08, 329.63], // Gm9
    [55.0, 110.0, 164.81, 220.0, 277.18], // A(add9)
  ];
  const chordDuration = 8.0; // calm 8-second evolving cinematic pads

  for (let i = 0; i < totalSamples; i++) {
    const t = i / SAMPLE_RATE;
    const cyclePos = (t / chordDuration) % chords.length;
    const chordIdx = Math.floor(cyclePos);
    const nextIdx = (chordIdx + 1) % chords.length;
    const localFrac = cyclePos - chordIdx;
    // Smooth 1.8s crossfade at end of each 8s bar
    const xfade = localFrac > 0.775 ? (localFrac - 0.775) / 0.225 : 0;
    const wCurr = Math.cos(xfade * Math.PI * 0.5);
    const wNext = Math.sin(xfade * Math.PI * 0.5);

    const breath = 0.82 + 0.18 * Math.sin(2 * Math.PI * 0.14 * t);
    // Gentle soft pulse (subtle cinematic motion without distraction)
    const pulse = 0.88 + 0.12 * Math.pow(0.5 + 0.5 * Math.sin(2 * Math.PI * 0.625 * t), 2);

    let l = 0;
    let r = 0;
    const mixChord = (notes, weight) => {
      for (let n = 0; n < notes.length; n++) {
        const f = notes[n];
        const amp = n === 0 ? 0.24 : n === 1 ? 0.18 : 0.11;
        // Subtle stereo detuning (+/- 0.35 Hz) for rich warm spatial width
        const sL =
          Math.sin(2 * Math.PI * (f - 0.18) * t) +
          0.16 * Math.sin(2 * Math.PI * (f * 2 - 0.25) * t);
        const sR =
          Math.sin(2 * Math.PI * (f + 0.18) * t) +
          0.16 * Math.sin(2 * Math.PI * (f * 2 + 0.25) * t);
        l += sL * amp * weight;
        r += sR * amp * weight;
      }
    };
    mixChord(chords[chordIdx], wCurr);
    if (xfade > 0) mixChord(chords[nextIdx], wNext);

    // Subtle soft copper bell shimmer every 4 seconds (very quiet)
    const beatT = t % 4.0;
    if (beatT < 1.6) {
      const bellFreq = chords[chordIdx][4] * 2;
      const bellEnv = Math.exp(-beatT * 2.8) * Math.min(1, beatT / 0.02);
      const bell = Math.sin(2 * Math.PI * bellFreq * t) * bellEnv * 0.028;
      l += bell * 0.85;
      r += bell * 1.15;
    }

    // Master fade-in (1.6s) and fade-out (2.8s)
    let masterEnv = 1.0;
    if (t < 1.6) masterEnv = t / 1.6;
    else if (t > totalDuration - 2.8) masterEnv = Math.max(0, (totalDuration - t) / 2.8);

    const gain = 0.135 * breath * pulse * masterEnv;
    bgmL[i] = l * gain;
    bgmR[i] = r * gain;
  }

  const bgmPath = path.join(BUILD_DIR, 'bgm-cinematic.wav');
  writeStereoWav(bgmPath, bgmL, bgmR);

  // Synthesize subtle industrial UI sound effects bus
  const sfxL = new Float32Array(totalSamples);
  const sfxR = new Float32Array(totalSamples);

  const addTone = (startSec, freq, durSec, amp, pan = 0) => {
    const startIdx = Math.floor(startSec * SAMPLE_RATE);
    const len = Math.floor(durSec * SAMPLE_RATE);
    const gL = Math.cos(((pan + 1) * Math.PI) / 4);
    const gR = Math.sin(((pan + 1) * Math.PI) / 4);
    for (let i = 0; i < len; i++) {
      const idx = startIdx + i;
      if (idx < 0 || idx >= totalSamples) continue;
      const t = i / SAMPLE_RATE;
      const env = Math.min(1, t / 0.012) * Math.exp((-t / durSec) * 4.5);
      const val =
        (Math.sin(2 * Math.PI * freq * t) + 0.18 * Math.sin(2 * Math.PI * freq * 2 * t)) *
        amp *
        env;
      sfxL[idx] += val * gL;
      sfxR[idx] += val * gR;
    }
  };

  const triggerSfx = (type, atSec) => {
    if (type === 'mic_open') {
      addTone(atSec, 523.25, 0.22, 0.075, -0.15);
      addTone(atSec + 0.07, 659.25, 0.28, 0.065, 0.15);
    } else if (type === 'wispr_switch') {
      addTone(atSec, 440.0, 0.14, 0.06, -0.2);
      addTone(atSec + 0.06, 587.33, 0.22, 0.065, 0.2);
    } else if (type === 'warn_tone') {
      addTone(atSec, 329.63, 0.24, 0.095, 0);
      addTone(atSec + 0.14, 246.94, 0.34, 0.095, 0);
    } else if (type === 'success_chime') {
      addTone(atSec, 523.25, 0.28, 0.075, -0.2);
      addTone(atSec + 0.09, 659.25, 0.3, 0.075, 0);
      addTone(atSec + 0.18, 783.99, 0.45, 0.085, 0.2);
    }
  };

  for (const clip of timelineClips) {
    if (clip.sfxAtStart) triggerSfx(clip.sfxAtStart, Math.max(0.05, clip.startSec - 0.18));
    if (clip.sfxAtEnd) triggerSfx(clip.sfxAtEnd, clip.endSec + 0.05);
  }

  const sfxPath = path.join(BUILD_DIR, 'sfx-bus.wav');
  writeStereoWav(sfxPath, sfxL, sfxR);

  // Master mix with ffmpeg sidechaincompress: automatically ducks BGM smoothly under narration!
  const masterAudioPath = path.join(BUILD_DIR, 'master-mix.wav');
  const filterGraph = [
    '[0:a]asplit=2[voice_main][voice_sc]',
    '[1:a][voice_sc]sidechaincompress=threshold=0.022:ratio=5.5:attack=40:release=420:makeup=1:level_sc=1.4[bgm_ducked]',
    '[voice_main][bgm_ducked][2:a]amix=inputs=3:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.92:attack=5:release=60[outa]',
  ].join(';');

  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-v',
      'error',
      '-i',
      path.join(BUILD_DIR, 'voice-bus.wav'),
      '-i',
      bgmPath,
      '-i',
      sfxPath,
      '-filter_complex',
      filterGraph,
      '-map',
      '[outa]',
      '-ar',
      '48000',
      '-ac',
      '2',
      '-c:a',
      'pcm_s16le',
      masterAudioPath,
    ],
    { stdio: 'inherit' }
  );

  return masterAudioPath;
}

// ---------------------------------------------------------------------------
// 7. Export Synchronized Subtitles (.srt & .vtt)
// ---------------------------------------------------------------------------
function formatSrtTime(sec) {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const rem = ms % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(rem).padStart(3, '0')}`;
}

function formatVttTime(sec) {
  return formatSrtTime(sec).replace(',', '.');
}

function buildSubtitleCues(timelineClips) {
  const cues = [];
  for (const clip of timelineClips) {
    const lines = clip.subtitleLines;
    const totalChars = lines.reduce((acc, l) => acc + l.length, 0) || 1;
    let tCursor = clip.startSec;
    for (let i = 0; i < lines.length; i++) {
      const share = lines[i].length / totalChars;
      const cueDur = clip.duration * share;
      const cueEnd = i === lines.length - 1 ? clip.endSec : tCursor + cueDur;
      cues.push({
        index: cues.length + 1,
        startSec: tCursor,
        endSec: cueEnd,
        speaker: clip.speaker,
        speakerLabel: VOICES[clip.speaker].label,
        speakerColor: VOICES[clip.speaker].color,
        text: lines[i],
      });
      tCursor = cueEnd;
    }
  }
  return cues;
}

function writeSubtitleFiles(cues) {
  const srtLines = [];
  const vttLines = ['WEBVTT', ''];
  for (const cue of cues) {
    const prefix = cue.speaker === 'narrator' ? '' : `[${cue.speakerLabel.split(' · ')[0]}] `;
    srtLines.push(
      `${cue.index}\n${formatSrtTime(cue.startSec)} --> ${formatSrtTime(cue.endSec)}\n${prefix}${cue.text}\n`
    );
    vttLines.push(
      `${formatVttTime(cue.startSec)} --> ${formatVttTime(cue.endSec)}\n${prefix}${cue.text}\n`
    );
  }
  const srtPath = path.join(VIDEO_DIR, 'shiftshield-subtitles.srt');
  const vttPath = path.join(VIDEO_DIR, 'shiftshield-subtitles.vtt');
  fs.writeFileSync(srtPath, srtLines.join('\n'), 'utf-8');
  fs.writeFileSync(vttPath, vttLines.join('\n'), 'utf-8');
  return { srtPath, vttPath };
}

// ---------------------------------------------------------------------------
// 8. Canvas Drawing System — Obsidian & Copper Design Tokens + Exact Logos
// ---------------------------------------------------------------------------
const C = {
  bg: '#151A19',
  surface: '#232B28',
  surfaceElevated: '#2C3630',
  surfaceDark: '#1B2220',
  copper: '#DCA46B',
  copperSoft: 'rgba(220, 164, 107, 0.16)',
  copperBorder: 'rgba(220, 164, 107, 0.45)',
  ivory: '#F5F2EA',
  sage: '#A5B2AA',
  border: '#35413A',
  success: '#79C6A3',
  warning: '#E8B96E',
  danger: '#EF7777',
};

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(x) {
  const t = clamp01(x);
  return 1 - Math.pow(1 - t, 3);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function drawCard(ctx, x, y, w, h, opts = {}) {
  const {
    radius = 16,
    fill = C.surface,
    stroke = C.border,
    lineWidth = 1.5,
    shadow = false,
  } = opts;
  ctx.save();
  if (shadow) {
    ctx.shadowColor = 'rgba(0,0,0,0.42)';
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 10;
  }
  roundRect(ctx, x, y, w, h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
  ctx.restore();
}

function drawBadge(ctx, x, y, text, opts = {}) {
  const {
    bg = 'rgba(220,164,107,0.14)',
    stroke = 'rgba(220,164,107,0.45)',
    color = C.copper,
    dotColor = null,
    font = '600 15px ShiftMonoBold',
    padX = 16,
    h = 34,
  } = opts;
  ctx.save();
  ctx.font = font;
  const tw = ctx.measureText(text).width;
  const dotSpace = dotColor ? 16 : 0;
  const w = tw + padX * 2 + dotSpace;
  roundRect(ctx, x, y, w, h, 8);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  if (dotColor) {
    ctx.beginPath();
    ctx.arc(x + padX + 4, y + h / 2, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = dotColor;
    ctx.fill();
  }
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, x + padX + dotSpace, y + h / 2 + 1);
  ctx.restore();
  return w;
}

/**
 * Exact ShiftShield SVG Logo geometry ported faithfully from src/components/ShiftShieldLogo.tsx
 */
function drawShiftShieldEmblem(ctx, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  const scale = size / 40;
  ctx.scale(scale, scale);

  // Outer shield: M20 3.2L6.5 8.6V19.1C6.5 27.6 12.2 34.4 20 37.2C27.8 34.4 33.5 27.6 33.5 19.1V8.6L20 3.2Z
  ctx.beginPath();
  ctx.moveTo(20, 3.2);
  ctx.lineTo(6.5, 8.6);
  ctx.lineTo(6.5, 19.1);
  ctx.bezierCurveTo(6.5, 27.6, 12.2, 34.4, 20, 37.2);
  ctx.bezierCurveTo(27.8, 34.4, 33.5, 27.6, 33.5, 19.1);
  ctx.lineTo(33.5, 8.6);
  ctx.closePath();
  ctx.fillStyle = C.surface;
  ctx.fill();
  ctx.strokeStyle = C.copper;
  ctx.lineWidth = 2.0;
  ctx.stroke();

  // Inner bevel
  ctx.beginPath();
  ctx.moveTo(20, 6.5);
  ctx.lineTo(9.8, 10.6);
  ctx.lineTo(9.8, 18.9);
  ctx.bezierCurveTo(9.8, 25.5, 14.1, 30.8, 20, 33.2);
  ctx.bezierCurveTo(25.9, 30.8, 30.2, 25.5, 30.2, 18.9);
  ctx.lineTo(30.2, 10.6);
  ctx.closePath();
  ctx.strokeStyle = C.border;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // Acoustic pulse waveform inside shield
  ctx.beginPath();
  ctx.moveTo(12.5, 20.5);
  ctx.lineTo(15.0, 20.5);
  ctx.lineTo(17.0, 15.2);
  ctx.lineTo(19.6, 25.4);
  ctx.lineTo(22.2, 13.8);
  ctx.lineTo(24.5, 22.8);
  ctx.lineTo(26.0, 20.5);
  ctx.lineTo(27.8, 20.5);
  ctx.strokeStyle = C.copper;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.restore();
}

function drawShiftShieldWordmark(ctx, x, y, scale = 1, showSub = true) {
  ctx.save();
  drawShiftShieldEmblem(ctx, x, y, 42 * scale);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.font = `700 ${Math.round(24 * scale)}px ShiftDisplay`;
  const sx = x + 52 * scale;
  const sy = y + (showSub ? 21 * scale : 29 * scale);
  ctx.fillStyle = C.ivory;
  ctx.fillText('Shift', sx, sy);
  const wShift = ctx.measureText('Shift').width;
  ctx.fillStyle = C.copper;
  ctx.fillText('Shield', sx + wShift, sy);
  if (showSub) {
    ctx.font = `600 ${Math.round(10.5 * scale)}px ShiftMonoBold`;
    ctx.fillStyle = C.sage;
    ctx.fillText('VOICE INTELLIGENCE · BY INNOVEXERA', sx, sy + 16 * scale);
  }
  ctx.restore();
}

function drawInnovexeraBadge(ctx, x, y, align = 'left') {
  ctx.save();
  ctx.font = '700 14px ShiftMonoBold';
  const label = 'INNOVEXERA';
  const w = ctx.measureText(label).width + 38;
  const drawX = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
  roundRect(ctx, drawX, y, w, 32, 8);
  ctx.fillStyle = 'rgba(220,164,107,0.1)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(220,164,107,0.45)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Small geometric diamond mark
  ctx.beginPath();
  ctx.moveTo(drawX + 16, y + 9);
  ctx.lineTo(drawX + 22, y + 16);
  ctx.lineTo(drawX + 16, y + 23);
  ctx.lineTo(drawX + 10, y + 16);
  ctx.closePath();
  ctx.fillStyle = C.copper;
  ctx.fill();

  ctx.fillStyle = C.ivory;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, drawX + 30, y + 17);
  ctx.restore();
}

function drawBackground(ctx, t) {
  // Base Obsidian fill
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Subtle ambient warm copper radial glow top-left & bottom-right
  const g1 = ctx.createRadialGradient(340, 180, 20, 340, 180, 760);
  g1.addColorStop(0, 'rgba(220, 164, 107, 0.075)');
  g1.addColorStop(1, 'rgba(21, 26, 25, 0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  const g2 = ctx.createRadialGradient(1580, 860, 20, 1580, 860, 720);
  g2.addColorStop(0, 'rgba(121, 198, 163, 0.055)');
  g2.addColorStop(1, 'rgba(21, 26, 25, 0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Crisp precision architectural micro-grid
  ctx.save();
  ctx.strokeStyle = 'rgba(165, 178, 170, 0.032)';
  ctx.lineWidth = 1;
  const step = 64;
  for (let x = 0; x <= WIDTH; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, HEIGHT);
    ctx.stroke();
  }
  for (let y = 0; y <= HEIGHT; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(WIDTH, y);
    ctx.stroke();
  }
  ctx.restore();

  // Subtle slow copper accent horizon line
  const pulseAlpha = 0.14 + 0.04 * Math.sin(t * 0.9);
  ctx.strokeStyle = `rgba(220, 164, 107, ${pulseAlpha.toFixed(3)})`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 88);
  ctx.lineTo(WIDTH, 88);
  ctx.stroke();
}

function drawAppTopBar(ctx, scene, activeTab = 'voice', roleBadge = 'OUTGOING · MURUGAN K.') {
  // Top obsidian bar
  ctx.fillStyle = 'rgba(21, 26, 25, 0.92)';
  ctx.fillRect(0, 0, WIDTH, 88);

  drawShiftShieldWordmark(ctx, 56, 22, 0.96, true);

  // Nav tabs matching actual ShiftShield application
  const tabs = [
    { id: 'voice', label: 'Voice Workspace' },
    { id: 'supervisor', label: 'Supervisor Oversight' },
    { id: 'noiseshield', label: 'NoiseShield Lab' },
  ];
  let tx = 580;
  for (const tab of tabs) {
    const isActive = tab.id === activeTab;
    ctx.font = isActive ? '700 17px ShiftSansBold' : '500 17px ShiftSans';
    const tw = ctx.measureText(tab.label).width;
    const w = tw + 34;
    if (isActive) {
      roundRect(ctx, tx, 24, w, 40, 10);
      ctx.fillStyle = 'rgba(220, 164, 107, 0.14)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(220, 164, 107, 0.5)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.fillStyle = isActive ? C.copper : C.sage;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(tab.label, tx + 17, 44);
    tx += w + 14;
  }

  // Right side: Role badge + Honest Source Transparency Badge
  const isActual = scene.badgeType === 'ACTUAL_APP';
  const badgeColor = isActual ? C.success : C.copper;
  const badgeBg = isActual ? 'rgba(121, 198, 163, 0.14)' : 'rgba(220, 164, 107, 0.14)';
  const badgeStroke = isActual ? 'rgba(121, 198, 163, 0.45)' : 'rgba(220, 164, 107, 0.45)';

  ctx.font = '600 14px ShiftMonoBold';
  const bw = ctx.measureText(scene.badgeText).width + 48;
  drawBadge(ctx, WIDTH - 56 - bw, 27, scene.badgeText, {
    bg: badgeBg,
    stroke: badgeStroke,
    color: badgeColor,
    dotColor: badgeColor,
    font: '600 14px ShiftMonoBold',
    h: 34,
  });

  if (roleBadge) {
    const rw = ctx.measureText(roleBadge).width + 32;
    drawBadge(ctx, WIDTH - 56 - bw - rw - 14, 27, roleBadge, {
      bg: C.surface,
      stroke: C.border,
      color: C.ivory,
      font: '600 14px ShiftMonoBold',
      h: 34,
    });
  }
}

/**
 * Signature Living Voice Orb — driven by REAL per-frame voice PCM RMS & 56 vocal frequency bands
 */
function drawLivingVoiceOrb(ctx, cx, cy, radius, opts) {
  const {
    state = 'listening', // idle | listening | processing | speaking | wispr_ready | error | success
    rms = 0,
    bands = null,
    t = 0,
    statusLabel = 'Listening...',
    subLabel = 'Real Web Audio API · Live Input',
  } = opts;

  let accent = C.copper;
  let glowRgba = 'rgba(220, 164, 107, ';
  if (state === 'speaking' || state === 'success') {
    accent = C.success;
    glowRgba = 'rgba(121, 198, 163, ';
  } else if (state === 'error') {
    accent = C.danger;
    glowRgba = 'rgba(239, 119, 119, ';
  } else if (state === 'wispr_ready') {
    accent = C.warning;
    glowRgba = 'rgba(232, 185, 110, ';
  }

  const activeEnergy =
    state === 'listening' || state === 'speaking'
      ? Math.max(0.08, rms)
      : state === 'error'
        ? 0.25 + 0.08 * Math.sin(t * 7)
        : 0.06 + 0.035 * Math.sin(t * 2.1);

  ctx.save();

  // Subtle ambient halo behind orb
  const haloR = radius * (1.75 + activeEnergy * 0.42);
  const grad = ctx.createRadialGradient(cx, cy, radius * 0.35, cx, cy, haloR);
  grad.addColorStop(0, `${glowRgba}${(0.22 + activeEnergy * 0.16).toFixed(3)})`);
  grad.addColorStop(0.55, `${glowRgba}${(0.07 + activeEnergy * 0.06).toFixed(3)})`);
  grad.addColorStop(1, `${glowRgba}0)`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, haloR, 0, Math.PI * 2);
  ctx.fill();

  // 3 Concentric organic sound-wave rings driven by real voice RMS
  for (let layer = 0; layer < 3; layer++) {
    const baseR = radius * (1.16 + layer * 0.2) + activeEnergy * (22 + layer * 16);
    const alpha = (0.36 - layer * 0.09) * (0.65 + activeEnergy * 0.6);
    ctx.beginPath();
    const pts = 96;
    for (let i = 0; i <= pts; i++) {
      const ang = (i / pts) * Math.PI * 2;
      const bandIdx = Math.floor(((i % pts) / pts) * 56);
      const bandVal = bands ? bands[bandIdx] : 0;
      const organic =
        Math.sin(ang * 3 + t * (2.2 + layer * 0.7)) * (2.5 + activeEnergy * 8) +
        Math.cos(ang * 5 - t * 1.8) * (1.8 + bandVal * 10);
      const r = baseR + organic;
      const px = cx + Math.cos(ang) * r;
      const py = cy + Math.sin(ang) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.strokeStyle = `${glowRgba}${clamp01(alpha).toFixed(3)})`;
    ctx.lineWidth = layer === 0 ? 2.2 : 1.4;
    ctx.stroke();
  }

  // 56 Radial frequency bars reacting to real audio DFT energy
  const barCount = 56;
  const innerBarR = radius * 1.03;
  for (let i = 0; i < barCount; i++) {
    const ang = (i / barCount) * Math.PI * 2 - Math.PI / 2;
    const rawBand = bands ? bands[i] : 0;
    const idleRipple = 0.08 + 0.05 * Math.sin(t * 2.5 + i * 0.35);
    const mag =
      state === 'listening' || state === 'speaking'
        ? Math.max(0.1, rawBand * 0.95 + activeEnergy * 0.4)
        : state === 'processing'
          ? 0.14 + 0.25 * Math.max(0, Math.sin(ang * 2 - t * 5))
          : idleRipple;
    const barLen = 10 + mag * (radius * 0.44);
    const x1 = cx + Math.cos(ang) * innerBarR;
    const y1 = cy + Math.sin(ang) * innerBarR;
    const x2 = cx + Math.cos(ang) * (innerBarR + barLen);
    const y2 = cy + Math.sin(ang) * (innerBarR + barLen);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.42 + mag * 0.55;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Processing arc ring
  if (state === 'processing') {
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 1.08, t * 3.2, t * 3.2 + Math.PI * 1.15);
    ctx.strokeStyle = C.copper;
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  // Core interactive orb surface
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.92, 0, Math.PI * 2);
  ctx.fillStyle = C.surface;
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // Inner subtle ring
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.78, 0, Math.PI * 2);
  ctx.fillStyle = C.surfaceDark;
  ctx.fill();
  ctx.strokeStyle = 'rgba(245, 242, 234, 0.08)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Center icon depending on state
  ctx.strokeStyle = accent;
  ctx.fillStyle = accent;
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (state === 'success') {
    // Crisp checkmark
    ctx.beginPath();
    ctx.moveTo(cx - 24, cy + 2);
    ctx.lineTo(cx - 6, cy + 20);
    ctx.lineTo(cx + 28, cy - 18);
    ctx.stroke();
  } else if (state === 'error') {
    // Warning triangle / exclamation
    ctx.beginPath();
    ctx.moveTo(cx, cy - 26);
    ctx.lineTo(cx, cy + 6);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy + 20, 3.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (state === 'wispr_ready') {
    // Keyboard / OS Dictation emblem
    roundRect(ctx, cx - 28, cy - 18, 56, 36, 7);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 14, cy + 6);
    ctx.lineTo(cx + 14, cy + 6);
    ctx.stroke();
    for (let k = -1; k <= 1; k++) {
      ctx.beginPath();
      ctx.arc(cx + k * 12, cy - 5, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (state === 'speaking') {
    // Speaker wave emblem (mic paused)
    ctx.beginPath();
    ctx.moveTo(cx - 22, cy - 10);
    ctx.lineTo(cx - 10, cy - 10);
    ctx.lineTo(cx + 4, cy - 22);
    ctx.lineTo(cx + 4, cy + 22);
    ctx.lineTo(cx - 10, cy + 10);
    ctx.lineTo(cx - 22, cy + 10);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + 8, cy, 14, -Math.PI * 0.35, Math.PI * 0.35);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + 10, cy, 24, -Math.PI * 0.38, Math.PI * 0.38);
    ctx.stroke();
  } else {
    // Classic clean microphone vector
    roundRect(ctx, cx - 12, cy - 28, 24, 36, 12);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy - 2, 22, 0.12 * Math.PI, 0.88 * Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy + 20);
    ctx.lineTo(cx, cy + 32);
    ctx.moveTo(cx - 14, cy + 32);
    ctx.lineTo(cx + 14, cy + 32);
    ctx.stroke();
  }

  // Labels underneath Orb
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.font = '700 24px ShiftSansBold';
  ctx.fillStyle = C.ivory;
  ctx.fillText(statusLabel, cx, cy + radius * 1.48);

  ctx.font = '500 15px ShiftMonoMedium';
  ctx.fillStyle = accent;
  ctx.fillText(subLabel, cx, cy + radius * 1.48 + 34);

  ctx.restore();
}

function drawWrappedText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 4) {
  const words = text.split(/\s+/);
  const lines = [];
  let current = '';
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  const clipped = lines.slice(0, maxLines);
  for (let i = 0; i < clipped.length; i++) {
    ctx.fillText(clipped[i], x, y + i * lineHeight);
  }
  return clipped.length;
}

/**
 * Clean, high-contrast broadcast subtitles in lower safe zone
 */
function drawSubtitleOverlay(ctx, activeCue, t, totalDuration) {
  // Subtle timeline progress bar along very bottom edge (4px)
  ctx.fillStyle = 'rgba(53, 65, 58, 0.55)';
  ctx.fillRect(0, HEIGHT - 5, WIDTH, 5);
  ctx.fillStyle = C.copper;
  ctx.fillRect(0, HEIGHT - 5, WIDTH * clamp01(t / totalDuration), 5);

  if (!activeCue) return;

  ctx.save();
  ctx.font = '600 27px ShiftSansBold';
  const maxTextW = 1480;
  const words = activeCue.text.split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width <= maxTextW) line = test;
    else {
      if (line) lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);

  let widest = 0;
  for (const l of lines) widest = Math.max(widest, ctx.measureText(l).width);

  const boxW = Math.min(1600, Math.max(540, widest + 84));
  const lineH = 36;
  const boxH = 36 + lines.length * lineH + 22;
  const boxX = (WIDTH - boxW) / 2;
  const boxY = HEIGHT - boxH - 28;

  roundRect(ctx, boxX, boxY, boxW, boxH, 14);
  ctx.fillStyle = 'rgba(17, 22, 21, 0.90)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(220, 164, 107, 0.32)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Speaker label chip top-center
  ctx.font = '700 13px ShiftMonoBold';
  ctx.fillStyle = activeCue.speakerColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(activeCue.speakerLabel, WIDTH / 2, boxY + 12);

  // Subtitle lines
  ctx.font = '600 27px ShiftSansBold';
  ctx.fillStyle = C.ivory;
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], WIDTH / 2, boxY + 34 + i * lineH);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 9. Scene Renderers (9 Scenes — High Craft, Zero Overlap, Exact Flows)
// ---------------------------------------------------------------------------
function renderScene1(ctx, t, localT, scene, rms, bands) {
  // Top bar for Brand Intro
  drawBadge(ctx, 64, 34, 'SCALER × WISPR FLOW HACKATHON', {
    bg: 'rgba(220,164,107,0.12)',
    stroke: 'rgba(220,164,107,0.42)',
    color: C.copper,
    font: '700 14px ShiftMonoBold',
  });
  drawInnovexeraBadge(ctx, WIDTH - 310, 34, 'right');
  drawBadge(ctx, WIDTH - 294, 34, scene.badgeText, {
    bg: 'rgba(220,164,107,0.14)',
    stroke: 'rgba(220,164,107,0.45)',
    color: C.copper,
    dotColor: C.copper,
    font: '600 14px ShiftMonoBold',
  });

  const reveal = easeOutCubic(localT / 1.4);
  const logoPhase = clamp01((localT - 9.5) / 1.5);

  // Left: Cinematic Hero Title + Problem Narrative
  ctx.save();
  ctx.globalAlpha = reveal;
  drawShiftShieldEmblem(ctx, 84, 155, 86);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '700 72px ShiftDisplay';
  ctx.fillStyle = C.ivory;
  ctx.fillText('Shift', 194, 212);
  const sw = ctx.measureText('Shift').width;
  ctx.fillStyle = C.copper;
  ctx.fillText('Shield', 194 + sw, 212);

  ctx.font = '600 20px ShiftMonoBold';
  ctx.fillStyle = C.sage;
  ctx.fillText('VOICE INTELLIGENCE PLATFORM  ·  BY INNOVEXERA', 196, 246);

  ctx.font = '700 44px ShiftDisplay';
  ctx.fillStyle = C.ivory;
  ctx.fillText('Every shift understood.', 84, 348);
  ctx.fillStyle = C.copper;
  ctx.fillText('Even in the noise.', 84, 404);

  // 3 Honest Problem Cards (Illustrative industrial context)
  const cards = [
    {
      k: '85–98 dB',
      title: 'Noisy Shop-Floor Audio',
      desc: 'Heavy machinery masks spoken warnings during 8-hour shift turnovers.',
      accent: C.warning,
    },
    {
      k: 'TA / EN',
      title: 'Tamil · Tanglish · English',
      desc: 'Multilingual workers switch mid-sentence — generic dictation breaks.',
      accent: C.copper,
    },
    {
      k: 'REFLEX "YES"',
      title: 'Unverified Comprehension',
      desc: 'Passive nods hide misunderstood lockouts until equipment restarts unsafely.',
      accent: C.danger,
    },
  ];
  for (let i = 0; i < cards.length; i++) {
    const a = easeOutCubic((localT - 1.2 - i * 0.9) / 0.8);
    ctx.save();
    ctx.globalAlpha = a;
    const cy = 456 + i * 126;
    drawCard(ctx, 84, cy, 860, 108, {
      fill: C.surface,
      stroke: i === 2 && logoPhase < 0.5 ? 'rgba(239,119,119,0.45)' : C.border,
    });
    drawBadge(ctx, 108, cy + 20, cards[i].k, {
      bg: 'rgba(21,26,25,0.85)',
      stroke: cards[i].accent,
      color: cards[i].accent,
      font: '700 14px ShiftMonoBold',
      h: 32,
    });
    ctx.font = '700 22px ShiftSansBold';
    ctx.fillStyle = C.ivory;
    ctx.fillText(cards[i].title, 286, cy + 43);
    ctx.font = '400 18px ShiftSans';
    ctx.fillStyle = C.sage;
    ctx.fillText(cards[i].desc, 286, cy + 78);
    ctx.restore();
  }
  ctx.restore();

  // Right: Ambient Audio-Reactive Preview Shield + Acoustic Spectrum Visual
  drawCard(ctx, 1020, 155, 816, 660, { fill: C.surfaceDark, stroke: C.copperBorder, shadow: true });
  ctx.font = '600 15px ShiftMonoBold';
  ctx.fillStyle = C.sage;
  ctx.textAlign = 'left';
  ctx.fillText('INDUSTRIAL ACOUSTIC CHALLENGE → VOICE SAFETY LAYER', 1058, 198);

  drawLivingVoiceOrb(ctx, 1428, 455, 118, {
    state: logoPhase > 0.3 ? 'listening' : 'idle',
    rms,
    bands,
    t,
    statusLabel: logoPhase > 0.3 ? 'ShiftShield Voice AI' : 'Shop-Floor Signal Protection',
    subLabel: 'Living Voice Orb · Wispr Flow · NoiseShield · V-HIP',
  });

  // Pillar tags inside right card
  const pillars = ['Living Voice Orb', 'Wispr Flow', 'NoiseShield DSP', 'V-HIP Verification'];
  let px = 1058;
  for (const p of pillars) {
    const pw = drawBadge(ctx, px, 744, p, {
      bg: C.surface,
      stroke: C.border,
      color: C.ivory,
      font: '600 14px ShiftMonoMedium',
      h: 36,
      padX: 14,
    });
    px += pw + 12;
  }
}

function renderScene2(ctx, t, localT, scene, rms, bands) {
  drawAppTopBar(ctx, scene, 'voice', 'LIVE VOICE WORKSPACE');

  // Left: Living Voice Orb Showcase Card
  drawCard(ctx, 64, 124, 960, 760, { fill: C.surfaceDark, stroke: C.copperBorder, shadow: true });
  drawBadge(ctx, 100, 156, 'WEB AUDIO API · REAL-TIME ANALYSERNODE', {
    bg: C.copperSoft,
    stroke: C.copperBorder,
    color: C.copper,
    dotColor: C.copper,
    font: '600 14px ShiftMonoBold',
  });

  const phaseState = localT < 2.2 ? 'idle' : localT < 4.0 ? 'processing' : 'listening';
  const statusText =
    phaseState === 'idle'
      ? 'Tap to speak.'
      : phaseState === 'processing'
        ? 'Connecting to your microphone...'
        : 'Listening to outgoing handover...';

  drawLivingVoiceOrb(ctx, 544, 470, 134, {
    state: phaseState,
    rms,
    bands,
    t,
    statusLabel: statusText,
    subLabel: 'RMS Amplitude + 56-Bar Frequency Spectrum · 60 FPS Canvas',
  });

  // Live audio telemetry strip inside Orb card
  const rmsPct = Math.round(clamp01(rms) * 100);
  drawCard(ctx, 112, 772, 864, 78, { fill: C.surface, stroke: C.border, radius: 12 });
  ctx.font = '600 14px ShiftMonoBold';
  ctx.fillStyle = C.sage;
  ctx.textAlign = 'left';
  ctx.fillText('LIVE RMS AMPLITUDE', 140, 804);
  ctx.fillStyle = C.copper;
  ctx.fillText(`${rmsPct}%`, 330, 804);
  // Bar meter
  roundRect(ctx, 140, 818, 420, 12, 6);
  ctx.fillStyle = C.bg;
  ctx.fill();
  roundRect(ctx, 140, 818, Math.max(12, 420 * clamp01(rms)), 12, 6);
  ctx.fillStyle = C.copper;
  ctx.fill();

  ctx.fillStyle = C.sage;
  ctx.fillText('CAPTURE STATE', 610, 804);
  ctx.fillStyle = C.success;
  ctx.fillText(phaseState === 'listening' ? 'ACTIVE · ZERO FABRICATED DATA' : 'READY', 610, 828);

  // Right: Conversational State Matrix (6 States implemented in LivingVoiceOrb)
  drawCard(ctx, 1056, 124, 800, 760, { fill: C.surface, stroke: C.border, shadow: true });
  ctx.font = '700 28px ShiftDisplay';
  ctx.fillStyle = C.ivory;
  ctx.textAlign = 'left';
  ctx.fillText('Conversational Voice States', 1096, 178);
  ctx.font = '400 18px ShiftSans';
  ctx.fillStyle = C.sage;
  ctx.fillText('Calm industrial cues — zero generic spinners or neon clutter.', 1096, 212);

  const states = [
    { name: '01 · Idle', desc: 'Calm copper halo, subtle breathing ring, mic off.', color: C.copper, active: phaseState === 'idle' },
    { name: '02 · Requesting Permission', desc: 'Gentle orbital progress arc while connecting mic.', color: C.copper, active: phaseState === 'processing' },
    { name: '03 · Listening (Live)', desc: 'Concentric waves & 56 bars expand with real RMS energy.', color: C.copper, active: phaseState === 'listening' },
    { name: '04 · Processing & AI Speaking', desc: 'Mic auto-suspends during read-back to prevent echo.', color: C.success, active: false },
    { name: '05 · Wispr Flow Ready', desc: 'Browser mic released for OS-level voice dictation.', color: C.warning, active: false },
    { name: '06 · V-HIP Warning & Verified', desc: 'Restrained critical red alert or sage-green confirmation.', color: C.danger, active: false },
  ];

  for (let i = 0; i < states.length; i++) {
    const sy = 250 + i * 98;
    const isHi = states[i].active;
    drawCard(ctx, 1096, sy, 720, 84, {
      fill: isHi ? C.surfaceElevated : C.surfaceDark,
      stroke: isHi ? C.copper : C.border,
      lineWidth: isHi ? 2 : 1.2,
      radius: 12,
    });
    ctx.beginPath();
    ctx.arc(1126, sy + 42, 7, 0, Math.PI * 2);
    ctx.fillStyle = states[i].color;
    ctx.fill();

    ctx.font = '700 19px ShiftSansBold';
    ctx.fillStyle = C.ivory;
    ctx.fillText(states[i].name, 1150, sy + 35);
    ctx.font = '400 16px ShiftSans';
    ctx.fillStyle = C.sage;
    ctx.fillText(states[i].desc, 1150, sy + 64);
  }
}

function renderScene3(ctx, t, localT, scene, rms, bands, activeClip) {
  drawAppTopBar(ctx, scene, 'voice', 'OUTGOING · MURUGAN K.');

  const isMurugan = activeClip?.clipId === 's03_murugan';
  const isAi = activeClip?.clipId === 's03_ai';
  const orbState = isMurugan ? 'listening' : isAi ? 'speaking' : 'processing';

  // Left panel: Living Voice Orb + Live Tanglish Transcript
  drawCard(ctx, 64, 124, 780, 760, { fill: C.surfaceDark, stroke: isAi ? C.success : C.copperBorder, shadow: true });
  drawBadge(ctx, 98, 156, isAi ? 'AI READ-BACK · MICROPHONE PAUSED' : 'TANGLISH VOICE CAPTURE · SHIFT B → C', {
    bg: isAi ? 'rgba(121,198,163,0.14)' : C.copperSoft,
    stroke: isAi ? C.success : C.copperBorder,
    color: isAi ? C.success : C.copper,
    dotColor: isAi ? C.success : C.copper,
  });

  drawLivingVoiceOrb(ctx, 454, 420, 118, {
    state: orbState,
    rms,
    bands,
    t,
    statusLabel: isMurugan
      ? 'Listening to Murugan K...'
      : isAi
        ? 'ShiftShield AI Reading Back...'
        : 'Extracting Shift Intelligence...',
    subLabel: isAi ? 'Echo Prevention Active · Mic Suspended' : 'Tamil + English Code-Switching Active',
  });

  // Live transcript box
  drawCard(ctx, 98, 690, 712, 162, { fill: C.surface, stroke: C.border, radius: 12 });
  ctx.font = '600 13px ShiftMonoBold';
  ctx.fillStyle = C.copper;
  ctx.textAlign = 'left';
  ctx.fillText('CAPTURED TRANSCRIPT (TANGLISH)', 122, 720);
  ctx.font = '500 20px ShiftSans';
  ctx.fillStyle = C.ivory;
  drawWrappedText(
    ctx,
    '"Machine number four overheating aaguthu. Maintenance team-ku inform panniten. Technician check panra varaikkum machine restart panna koodathu."',
    122,
    754,
    664,
    30,
    3
  );

  // Right panel: Structured Shift Intelligence Card (extracting fields)
  const extractProgress = isMurugan ? clamp01(localT / 6.5) : 1;
  drawCard(ctx, 876, 124, 980, 760, { fill: C.surface, stroke: C.border, shadow: true });

  ctx.font = '700 28px ShiftDisplay';
  ctx.fillStyle = C.ivory;
  ctx.fillText('Structured Shift Intelligence', 916, 178);
  drawBadge(ctx, 1560, 150, 'CRITICAL SEVERITY', {
    bg: 'rgba(239,119,119,0.15)',
    stroke: 'rgba(239,119,119,0.55)',
    color: C.danger,
    dotColor: C.danger,
  });

  const fields = [
    { label: 'MACHINE IDENTIFIER', val: 'Machine 04', accent: C.copper, show: extractProgress > 0.2 },
    { label: 'DETECTED HAZARD / ISSUE', val: 'Thermal Overheating Reported', accent: C.danger, show: extractProgress > 0.45 },
    { label: 'ACTION ALREADY TAKEN', val: 'Maintenance team notified by outgoing operator', accent: C.ivory, show: extractProgress > 0.65 },
    { label: 'MANDATORY RESTRICTION', val: 'DO NOT RESTART until technician completes inspection', accent: C.warning, show: extractProgress > 0.85 },
  ];

  for (let i = 0; i < fields.length; i++) {
    const fy = 226 + i * 116;
    drawCard(ctx, 916, fy, 900, 98, {
      fill: C.surfaceDark,
      stroke: fields[i].show ? C.border : 'rgba(53,65,58,0.4)',
      radius: 12,
    });
    ctx.font = '600 13px ShiftMonoBold';
    ctx.fillStyle = C.sage;
    ctx.fillText(fields[i].label, 944, fy + 32);
    ctx.font = '700 23px ShiftSansBold';
    ctx.fillStyle = fields[i].show ? fields[i].accent : C.border;
    ctx.fillText(fields[i].show ? fields[i].val : 'Analyzing speech stream...', 944, fy + 70);
  }

  // Spoken Read-Back confirmation footer
  drawCard(ctx, 916, 706, 900, 142, {
    fill: isAi ? 'rgba(121,198,163,0.10)' : C.surfaceDark,
    stroke: isAi ? C.success : C.border,
    radius: 12,
  });
  ctx.font = '700 14px ShiftMonoBold';
  ctx.fillStyle = isAi ? C.success : C.sage;
  ctx.fillText('AI SPOKEN READ-BACK VERIFICATION', 944, 738);
  ctx.font = '500 20px ShiftSans';
  ctx.fillStyle = C.ivory;
  drawWrappedText(
    ctx,
    '"I captured Machine 04: overheating reported, maintenance informed, and do not restart until the technician completes inspection."',
    944,
    772,
    844,
    30,
    2
  );
}

function renderScene4(ctx, t, localT, scene, rms, bands, activeClip) {
  drawAppTopBar(ctx, scene, 'voice', 'WISPR FLOW MODE · MURUGAN K.');

  const isCorrecting = activeClip?.clipId === 's04_murugan';
  const isSaved = activeClip?.clipId === 's04_narrator_b';
  const updated = isSaved || (isCorrecting && localT > 10.5);

  // Left: Wispr Flow Composer + Orb in wispr_ready / success state
  drawCard(ctx, 64, 124, 780, 760, {
    fill: C.surfaceDark,
    stroke: isSaved ? C.success : C.warning,
    shadow: true,
  });

  // Mode Toggle Header showing Browser Mic OFF vs Wispr Flow Active
  drawBadge(ctx, 98, 156, 'BROWSER MIC: OFF', {
    bg: C.surface,
    stroke: C.border,
    color: C.sage,
    font: '600 14px ShiftMonoBold',
  });
  drawBadge(ctx, 294, 156, 'WISPR FLOW: READY (OS DICTATION)', {
    bg: 'rgba(232,185,110,0.16)',
    stroke: C.warning,
    color: C.warning,
    dotColor: C.warning,
    font: '600 14px ShiftMonoBold',
  });

  drawLivingVoiceOrb(ctx, 454, 412, 114, {
    state: isSaved ? 'success' : 'wispr_ready',
    rms,
    bands,
    t,
    statusLabel: isSaved ? 'Handover saved to SQLite.' : 'Wispr Flow Active — Dictate Correction',
    subLabel: isSaved ? 'Zero Mic Collision · Record #HS-2026-041' : 'Direct OS Dictation Focused in Input Box',
  });

  // Focused Wispr Flow Dictation Input Box
  drawCard(ctx, 98, 676, 712, 174, {
    fill: C.bg,
    stroke: isCorrecting ? C.warning : C.copperBorder,
    lineWidth: 2,
    radius: 12,
  });
  ctx.font = '600 13px ShiftMonoBold';
  ctx.fillStyle = C.warning;
  ctx.textAlign = 'left';
  ctx.fillText('WISPR FLOW DICTATION COMPOSER (AUTO-FOCUSED)', 122, 706);

  const dictatedText = '"Machine four illa, machine five. All other instructions are correct."';
  const shownChars = isSaved
    ? dictatedText.length
    : isCorrecting
      ? Math.floor(dictatedText.length * clamp01((t - activeClip.startSec) / (activeClip.duration * 0.85)))
      : 0;
  ctx.font = '600 22px ShiftSansBold';
  ctx.fillStyle = C.ivory;
  const displayStr =
    shownChars > 0
      ? dictatedText.slice(0, shownChars) + (Math.floor(t * 2) % 2 === 0 && !isSaved ? ' |' : '')
      : 'Ready for Wispr Flow voice correction... |';
  drawWrappedText(ctx, displayStr, 122, 748, 664, 34, 3);

  // Right: Targeted Field Patch Diff Card
  drawCard(ctx, 876, 124, 980, 760, { fill: C.surface, stroke: C.border, shadow: true });
  ctx.font = '700 28px ShiftDisplay';
  ctx.fillStyle = C.ivory;
  ctx.fillText('Targeted Shift Intelligence Patch', 916, 178);
  ctx.font = '400 18px ShiftSans';
  ctx.fillStyle = C.sage;
  ctx.fillText('Correction engine updates only the changed field — zero regression on safety rules.', 916, 212);

  // Highlighted Machine ID Patch Row
  drawCard(ctx, 916, 246, 900, 134, {
    fill: updated ? 'rgba(121,198,163,0.11)' : C.surfaceDark,
    stroke: updated ? C.success : C.warning,
    lineWidth: 2,
    radius: 14,
  });
  ctx.font = '700 14px ShiftMonoBold';
  ctx.fillStyle = updated ? C.success : C.warning;
  ctx.fillText(updated ? 'PATCHED FIELD · MACHINE IDENTIFIER' : 'TARGETED FIELD · MACHINE IDENTIFIER', 946, 278);

  ctx.font = '700 34px ShiftDisplay';
  ctx.fillStyle = C.sage;
  ctx.fillText('Machine 04', 946, 336);
  // Strike-through Machine 04 once updated
  if (updated) {
    ctx.strokeStyle = C.danger;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(942, 326);
    ctx.lineTo(1148, 326);
    ctx.stroke();

    ctx.fillStyle = C.copper;
    ctx.fillText('→', 1178, 336);
    ctx.fillStyle = C.success;
    ctx.fillText('Machine 05', 1234, 336);
  }

  // Preserved Safety Fields (untouched!)
  const preserved = [
    ['ISSUE (PRESERVED)', 'Thermal Overheating Reported'],
    ['ACTION TAKEN (PRESERVED)', 'Maintenance team notified'],
    ['RESTRICTION (PRESERVED)', 'DO NOT RESTART until technician completes inspection'],
  ];
  for (let i = 0; i < preserved.length; i++) {
    const py = 408 + i * 102;
    drawCard(ctx, 916, py, 900, 86, { fill: C.surfaceDark, stroke: C.border, radius: 12 });
    ctx.font = '600 13px ShiftMonoBold';
    ctx.fillStyle = C.sage;
    ctx.fillText(preserved[i][0], 946, py + 28);
    ctx.font = '600 21px ShiftSansBold';
    ctx.fillStyle = C.ivory;
    ctx.fillText(preserved[i][1], 946, py + 62);
    drawBadge(ctx, 1666, py + 25, 'LOCKED', {
      bg: 'rgba(121,198,163,0.12)',
      stroke: 'rgba(121,198,163,0.4)',
      color: C.success,
      font: '600 13px ShiftMonoBold',
      h: 32,
    });
  }

  // SQLite Commit Confirmation Banner
  drawCard(ctx, 916, 736, 900, 108, {
    fill: isSaved ? 'rgba(121,198,163,0.15)' : C.surfaceDark,
    stroke: isSaved ? C.success : C.border,
    radius: 12,
  });
  ctx.font = '700 22px ShiftSansBold';
  ctx.fillStyle = isSaved ? C.success : C.sage;
  ctx.fillText(
    isSaved ? '✓  Handover Confirmed & Persisted to SQLite (Pending Incoming Verification)' : 'Awaiting Worker Confirmation...',
    946,
    798
  );
}

function renderScene5(ctx, t, localT, scene, rms, bands, activeClip) {
  drawAppTopBar(ctx, scene, 'voice', 'INCOMING · PRIYA S.');
  const isPriya = activeClip?.clipId === 's05_priya';
  const isAi = activeClip?.clipId === 's05_ai';

  // Left: Living Voice Orb (Priya -> AI Spoken Briefing)
  drawCard(ctx, 64, 124, 780, 760, {
    fill: C.surfaceDark,
    stroke: isAi ? C.success : C.copperBorder,
    shadow: true,
  });
  drawBadge(ctx, 98, 156, isAi ? 'SPOKEN BRIEFING IN PROGRESS' : 'INCOMING SHIFT C HANDOVER', {
    bg: isAi ? 'rgba(121,198,163,0.14)' : C.copperSoft,
    stroke: isAi ? C.success : C.copperBorder,
    color: isAi ? C.success : C.copper,
    dotColor: isAi ? C.success : C.copper,
  });

  drawLivingVoiceOrb(ctx, 454, 428, 122, {
    state: isPriya ? 'listening' : 'speaking',
    rms,
    bands,
    t,
    statusLabel: isPriya ? '"Start my handover."' : 'Delivering Machine 05 Briefing...',
    subLabel: isPriya ? 'Voice Wake Trigger Recognized' : 'Calm Indian English Cadence · Mic Paused',
  });

  // Accessibility Controls shown clearly at bottom of Orb panel
  drawCard(ctx, 98, 744, 342, 92, {
    fill: activeClip?.clipId === 's05_narrator' ? C.surfaceElevated : C.surface,
    stroke: activeClip?.clipId === 's05_narrator' ? C.copper : C.border,
    radius: 12,
  });
  ctx.font = '700 18px ShiftSansBold';
  ctx.fillStyle = C.ivory;
  ctx.textAlign = 'center';
  ctx.fillText('Speak Slowly (0.85×)', 269, 782);
  ctx.font = '500 14px ShiftMonoMedium';
  ctx.fillStyle = C.copper;
  ctx.fillText('CLARITY MODE', 269, 810);

  drawCard(ctx, 464, 744, 346, 92, {
    fill: activeClip?.clipId === 's05_narrator' ? C.surfaceElevated : C.surface,
    stroke: activeClip?.clipId === 's05_narrator' ? C.copper : C.border,
    radius: 12,
  });
  ctx.font = '700 18px ShiftSansBold';
  ctx.fillStyle = C.ivory;
  ctx.fillText('Explain in Tamil', 637, 782);
  ctx.font = '500 15px ShiftTamil';
  ctx.fillStyle = C.copper;
  ctx.fillText('தமிழில் விளக்கவும்', 637, 810);

  // Right: Incoming Safety Briefing Card for Machine 05
  drawCard(ctx, 876, 124, 980, 760, { fill: C.surface, stroke: C.border, shadow: true });
  ctx.textAlign = 'left';
  ctx.font = '700 28px ShiftDisplay';
  ctx.fillStyle = C.ivory;
  ctx.fillText('Active Shift Briefing · Machine 05', 916, 178);
  drawBadge(ctx, 1522, 150, 'V-HIP REQUIRED', {
    bg: 'rgba(232,185,110,0.16)',
    stroke: C.warning,
    color: C.warning,
    dotColor: C.warning,
  });

  drawCard(ctx, 916, 224, 900, 174, {
    fill: 'rgba(239,119,119,0.10)',
    stroke: 'rgba(239,119,119,0.55)',
    lineWidth: 2,
    radius: 14,
  });
  ctx.font = '700 15px ShiftMonoBold';
  ctx.fillStyle = C.danger;
  ctx.fillText('CRITICAL LOCKOUT RESTRICTION', 948, 258);
  ctx.font = '700 30px ShiftDisplay';
  ctx.fillStyle = C.ivory;
  drawWrappedText(
    ctx,
    'Do NOT restart Machine 05 until the maintenance technician completes inspection.',
    948,
    302,
    836,
    40,
    2
  );

  // Key handover metadata tiles
  const meta = [
    ['OUTGOING OPERATOR', 'Murugan K. (Shift B)'],
    ['ASSET / LINE', 'Machine 05 · Bay 2'],
    ['MAINTENANCE STATUS', 'Team Notified · Inspection Pending'],
    ['ACKNOWLEDGMENT', 'Locked until V-HIP Comprehension Pass'],
  ];
  for (let i = 0; i < meta.length; i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const mx = 916 + col * 462;
    const my = 432 + row * 124;
    drawCard(ctx, mx, my, 438, 104, { fill: C.surfaceDark, stroke: C.border, radius: 12 });
    ctx.font = '600 13px ShiftMonoBold';
    ctx.fillStyle = C.sage;
    ctx.fillText(meta[i][0], mx + 24, my + 32);
    ctx.font = '700 20px ShiftSansBold';
    ctx.fillStyle = i === 3 ? C.warning : C.ivory;
    ctx.fillText(meta[i][1], mx + 24, my + 68);
  }

  // Spoken dialogue cue card
  drawCard(ctx, 916, 692, 900, 152, { fill: C.surfaceDark, stroke: C.copperBorder, radius: 12 });
  ctx.font = '600 13px ShiftMonoBold';
  ctx.fillStyle = C.copper;
  ctx.fillText('NEXT STEP · VOICE HANDOVER INTEGRITY PROTOCOL (V-HIP)', 946, 724);
  ctx.font = '400 20px ShiftSans';
  ctx.fillStyle = C.ivory;
  drawWrappedText(
    ctx,
    'ShiftShield never accepts a blind "Yes" button click. Priya must answer a spoken comprehension check before the handover can close.',
    946,
    760,
    840,
    32,
    2
  );
}

function renderScene6(ctx, t, localT, scene, rms, bands, activeClip) {
  drawAppTopBar(ctx, scene, 'voice', 'V-HIP SAFETY CHECK · PRIYA S.');
  const isQuestion = activeClip?.clipId === 's06_ai_q';
  const isWrong = activeClip?.clipId === 's06_priya_wrong';
  const isCaught = activeClip?.clipId === 's06_narrator' || activeClip?.clipId === 's06_ai_warn';

  // Left: Living Voice Orb reacting to V-HIP safety violation
  drawCard(ctx, 64, 124, 780, 760, {
    fill: C.surfaceDark,
    stroke: isCaught ? C.danger : C.copperBorder,
    lineWidth: isCaught ? 2.2 : 1.5,
    shadow: true,
  });
  drawBadge(ctx, 98, 156, isCaught ? 'V-HIP SAFETY GATE · BLOCKED' : 'V-HIP COMPREHENSION CHECK', {
    bg: isCaught ? 'rgba(239,119,119,0.16)' : C.copperSoft,
    stroke: isCaught ? C.danger : C.copperBorder,
    color: isCaught ? C.danger : C.copper,
    dotColor: isCaught ? C.danger : C.copper,
  });

  drawLivingVoiceOrb(ctx, 454, 434, 124, {
    state: isQuestion ? 'speaking' : isWrong ? 'listening' : 'error',
    rms,
    bands,
    t,
    statusLabel: isQuestion
      ? 'Asking Verification Question...'
      : isWrong
        ? 'Evaluating Answer...'
        : 'Unsafe Answer Rejected.',
    subLabel: isCaught
      ? 'Negation Trap Caught · Handover Kept Unacknowledged'
      : 'Deterministic Negation-Aware Evaluator',
  });

  // Right: V-HIP Deterministic Evaluation Panel
  drawCard(ctx, 876, 124, 980, 760, { fill: C.surface, stroke: C.border, shadow: true });
  ctx.textAlign = 'left';
  ctx.font = '700 28px ShiftDisplay';
  ctx.fillStyle = C.ivory;
  ctx.fillText('V-HIP Negation Safety Engine', 916, 178);

  // Question bubble
  drawCard(ctx, 916, 218, 900, 96, { fill: C.surfaceDark, stroke: C.border, radius: 12 });
  ctx.font = '600 13px ShiftMonoBold';
  ctx.fillStyle = C.copper;
  ctx.fillText('VERIFICATION QUESTION', 944, 246);
  ctx.font = '700 22px ShiftSansBold';
  ctx.fillStyle = C.ivory;
  ctx.fillText('"When can you restart Machine 05?"', 944, 282);

  // Worker's dangerous answer
  const showAnswer = !isQuestion;
  drawCard(ctx, 916, 336, 900, 122, {
    fill: showAnswer ? 'rgba(239,119,119,0.11)' : C.surfaceDark,
    stroke: showAnswer ? C.danger : C.border,
    lineWidth: showAnswer ? 2 : 1.2,
    radius: 12,
  });
  ctx.font = '600 13px ShiftMonoBold';
  ctx.fillStyle = showAnswer ? C.danger : C.sage;
  ctx.fillText("INCOMING WORKER'S RESPONSE", 944, 366);
  ctx.font = '700 25px ShiftSansBold';
  ctx.fillStyle = showAnswer ? C.ivory : C.sage;
  ctx.fillText(showAnswer ? '"I don\'t need to wait for inspection."' : 'Awaiting spoken answer...', 944, 412);

  // Deterministic Negation Analysis Breakdown
  drawCard(ctx, 916, 484, 900, 212, {
    fill: C.surfaceDark,
    stroke: isCaught ? C.danger : C.border,
    radius: 12,
  });
  ctx.font = '700 14px ShiftMonoBold';
  ctx.fillStyle = isCaught ? C.danger : C.sage;
  ctx.fillText('DETERMINISTIC NEGATION INSPECTOR', 944, 516);

  const checks = [
    ['Naive Keyword Match:', 'Sees word "inspection" — WOULD FALSELY PASS!', C.warning],
    ['ShiftShield V-HIP Rule:', 'Detects negation ("don\'t need to wait") → VERDICT: INCORRECT', C.danger],
    ['Safety Outcome:', 'Acknowledgment BLOCKED · Retry required · Attempt logged', C.ivory],
  ];
  for (let i = 0; i < checks.length; i++) {
    const cy = 556 + i * 44;
    ctx.font = '700 17px ShiftMonoBold';
    ctx.fillStyle = C.sage;
    ctx.fillText(checks[i][0], 944, cy);
    ctx.font = '700 18px ShiftSansBold';
    ctx.fillStyle = isCaught ? checks[i][2] : C.border;
    ctx.fillText(checks[i][1], 1212, cy);
  }

  // Handover Integrity stuck at 0%
  drawCard(ctx, 916, 720, 900, 124, { fill: C.surfaceDark, stroke: C.border, radius: 12 });
  ctx.font = '700 20px ShiftSansBold';
  ctx.fillStyle = C.danger;
  ctx.fillText('HANDOVER STATUS: UNACKNOWLEDGED (0 / 1 VERIFIED)', 946, 770);
  ctx.font = '400 17px ShiftSans';
  ctx.fillStyle = C.sage;
  ctx.fillText('ShiftShield re-explains the lockout rule and invites a safe re-verification.', 946, 806);
}

function renderScene7(ctx, t, localT, scene, rms, bands, activeClip) {
  drawAppTopBar(ctx, scene, 'voice', 'V-HIP VERIFIED · PRIYA S.');
  const isAnswering = activeClip?.clipId === 's07_priya_ok';
  const verified = !isAnswering || t > activeClip.endSec - 0.25;
  const ringProgress = verified ? easeOutCubic((localT - 3.0) / 1.8) : 0;

  // Left: Orb transforming into Sage-Green Verified Checkmark
  drawCard(ctx, 64, 124, 780, 760, {
    fill: C.surfaceDark,
    stroke: verified ? C.success : C.copperBorder,
    lineWidth: verified ? 2.2 : 1.5,
    shadow: true,
  });
  drawBadge(ctx, 98, 156, verified ? 'V-HIP PASSED · ACKNOWLEDGED' : 'RE-VERIFYING RESPONSE', {
    bg: verified ? 'rgba(121,198,163,0.16)' : C.copperSoft,
    stroke: verified ? C.success : C.copperBorder,
    color: verified ? C.success : C.copper,
    dotColor: verified ? C.success : C.copper,
  });

  drawLivingVoiceOrb(ctx, 454, 434, 126, {
    state: verified ? 'success' : 'listening',
    rms,
    bands,
    t,
    statusLabel: verified ? 'Communication acknowledged.' : 'Listening to Priya S...',
    subLabel: verified ? 'Verified Comprehension · Saved to Audit Trail' : 'Evaluating Safety Compliance',
  });

  // Right: Integrity Ring Sweeping 0% -> 100% + Verified Record
  drawCard(ctx, 876, 124, 980, 760, { fill: C.surface, stroke: C.border, shadow: true });
  ctx.textAlign = 'left';
  ctx.font = '700 28px ShiftDisplay';
  ctx.fillStyle = C.ivory;
  ctx.fillText('Handover Integrity Verified', 916, 178);

  // Verified answer box
  drawCard(ctx, 916, 220, 900, 126, {
    fill: 'rgba(121,198,163,0.12)',
    stroke: C.success,
    lineWidth: 2,
    radius: 14,
  });
  ctx.font = '700 13px ShiftMonoBold';
  ctx.fillStyle = C.success;
  ctx.fillText('VERIFIED SPOKEN ANSWER · ATTEMPT #2', 946, 250);
  ctx.font = '700 26px ShiftSansBold';
  ctx.fillStyle = C.ivory;
  ctx.fillText('"Only after the technician completes the inspection."', 946, 298);

  // Large Integrity Ring Gauge + Audit Summary side-by-side
  const rcx = 1096;
  const rcy = 568;
  const rr = 136;

  ctx.save();
  ctx.beginPath();
  ctx.arc(rcx, rcy, rr, 0, Math.PI * 2);
  ctx.strokeStyle = C.surfaceDark;
  ctx.lineWidth = 22;
  ctx.stroke();

  if (ringProgress > 0.01) {
    ctx.beginPath();
    ctx.arc(rcx, rcy, rr, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ringProgress);
    ctx.strokeStyle = C.success;
    ctx.lineWidth = 22;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 58px ShiftDisplay';
  ctx.fillStyle = C.ivory;
  ctx.fillText(`${Math.round(ringProgress * 100)}%`, rcx, rcy - 10);
  ctx.font = '600 16px ShiftMonoBold';
  ctx.fillStyle = C.success;
  ctx.fillText('1 / 1 VERIFIED', rcx, rcy + 36);
  ctx.restore();

  // Right-hand audit details beside ring
  const auditItems = [
    ['ASSET', 'Machine 05 · Overheating Lockout'],
    ['INCOMING WORKER', 'Priya S. (Shift C)'],
    ['FAILED ATTEMPT #1', 'Preserved in Audit Log (Negation)'],
    ['FINAL VERDICT', 'COMPREHENSION VERIFIED'],
  ];
  for (let i = 0; i < auditItems.length; i++) {
    const ay = 408 + i * 94;
    drawCard(ctx, 1290, ay, 526, 78, { fill: C.surfaceDark, stroke: C.border, radius: 10 });
    ctx.font = '600 12px ShiftMonoBold';
    ctx.fillStyle = C.sage;
    ctx.fillText(auditItems[i][0], 1314, ay + 25);
    ctx.font = '700 18px ShiftSansBold';
    ctx.fillStyle = i === 3 ? C.success : i === 2 ? C.warning : C.ivory;
    ctx.fillText(auditItems[i][1], 1314, ay + 55);
  }
}

function renderScene8(ctx, t, localT, scene) {
  const focusNoise = localT > 8.2;
  drawAppTopBar(
    ctx,
    scene,
    focusNoise ? 'noiseshield' : 'supervisor',
    focusNoise ? 'NOISESHIELD DSP LAB' : 'SUPERVISOR · RAJESHWARI N.'
  );

  // Left: Supervisor Oversight & Immutable Audit Trail
  drawCard(ctx, 64, 124, 880, 760, {
    fill: C.surface,
    stroke: !focusNoise ? C.copper : C.border,
    lineWidth: !focusNoise ? 2 : 1.5,
    shadow: true,
  });
  drawBadge(ctx, 98, 156, 'SUPERVISOR OVERSIGHT · RAJESHWARI N.', {
    bg: C.copperSoft,
    stroke: C.copperBorder,
    color: C.copper,
  });
  ctx.textAlign = 'left';
  ctx.font = '700 28px ShiftDisplay';
  ctx.fillStyle = C.ivory;
  ctx.fillText('Immutable Handover Audit Trail', 98, 232);

  // Audit entries preserving failed attempts & Wispr Flow notes
  const rows = [
    { time: '14:02:11', tag: 'OUTGOING', msg: 'Murugan K. logged Tanglish alert (Machine 04)', col: C.copper },
    { time: '14:02:38', tag: 'WISPR FLOW', msg: 'OS dictation patched Machine 04 → Machine 05', col: C.warning },
    { time: '14:04:09', tag: 'V-HIP FAIL', msg: 'Priya S. negation answer blocked & logged', col: C.danger },
    { time: '14:04:31', tag: 'VERIFIED', msg: 'Priya S. passed V-HIP · Integrity 100%', col: C.success },
  ];
  for (let i = 0; i < rows.length; i++) {
    const ry = 266 + i * 96;
    drawCard(ctx, 98, ry, 812, 82, { fill: C.surfaceDark, stroke: C.border, radius: 10 });
    ctx.font = '600 14px ShiftMonoBold';
    ctx.fillStyle = C.sage;
    ctx.fillText(rows[i].time, 122, ry + 34);
    drawBadge(ctx, 224, ry + 24, rows[i].tag, {
      bg: 'rgba(21,26,25,0.9)',
      stroke: rows[i].col,
      color: rows[i].col,
      font: '700 12px ShiftMonoBold',
      h: 28,
      padX: 10,
    });
    ctx.font = '600 18px ShiftSansBold';
    ctx.fillStyle = C.ivory;
    ctx.fillText(rows[i].msg, 378, ry + 48);
  }

  // Wispr Flow Supervisor Note Box
  drawCard(ctx, 98, 668, 812, 178, { fill: C.surfaceDark, stroke: C.copperBorder, radius: 12 });
  ctx.font = '700 13px ShiftMonoBold';
  ctx.fillStyle = C.copper;
  ctx.fillText('WISPR FLOW SUPERVISOR NOTE · ESCALATION RESOLVED', 124, 698);
  ctx.font = '500 19px ShiftSans';
  ctx.fillStyle = C.ivory;
  drawWrappedText(
    ctx,
    '"Technician Ramesh dispatched to Machine 05 Bay 2. Lockout tag confirmed with Shift C operator Priya S. No restart permitted until thermal sign-off."',
    124,
    732,
    760,
    30,
    3
  );

  // Right: NoiseShield Diagnostics Lab + Docker Deployment
  drawCard(ctx, 976, 124, 880, 760, {
    fill: C.surface,
    stroke: focusNoise ? C.success : C.border,
    lineWidth: focusNoise ? 2 : 1.5,
    shadow: true,
  });
  drawBadge(ctx, 1010, 156, 'NOISESHIELD DSP DIAGNOSTICS LAB', {
    bg: 'rgba(121,198,163,0.14)',
    stroke: 'rgba(121,198,163,0.45)',
    color: C.success,
    dotColor: C.success,
  });
  ctx.font = '700 28px ShiftDisplay';
  ctx.fillStyle = C.ivory;
  ctx.fillText('85 Hz – 3.8 kHz Vocal Bandpass DSP', 1010, 232);

  // Animated Frequency Response Graph (Raw Factory Noise vs NoiseShield Clean Vocal Band)
  drawCard(ctx, 1010, 260, 812, 240, { fill: C.surfaceDark, stroke: C.border, radius: 12 });
  // Highlight 85Hz - 3.8kHz passband
  ctx.fillStyle = 'rgba(121, 198, 163, 0.09)';
  ctx.fillRect(1140, 286, 480, 180);
  ctx.strokeStyle = 'rgba(121, 198, 163, 0.45)';
  ctx.setLineDash([6, 6]);
  ctx.strokeRect(1140, 286, 480, 180);
  ctx.setLineDash([]);

  // Raw noisy spectrum line (muted red/amber)
  ctx.beginPath();
  for (let i = 0; i <= 70; i++) {
    const px = 1036 + (i / 70) * 760;
    const rumble = i < 14 ? 85 : i > 56 ? 60 : 40;
    const py = 456 - rumble - Math.sin(i * 0.9 + t * 4) * 18 - Math.cos(i * 1.7 - t * 3) * 14;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = 'rgba(239, 119, 119, 0.65)';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Filtered clean vocal band line (sage-green)
  ctx.beginPath();
  for (let i = 0; i <= 70; i++) {
    const px = 1036 + (i / 70) * 760;
    const inBand = i >= 10 && i <= 54;
    const env = inBand ? 95 + Math.sin(i * 0.45 + t * 5) * 28 : 8;
    const py = 456 - env;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = C.success;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.font = '600 13px ShiftMonoBold';
  ctx.fillStyle = C.danger;
  ctx.fillText('— Raw Industrial Rumble (<85 Hz / >3.8 kHz)', 1036, 284);
  ctx.fillStyle = C.success;
  ctx.fillText('— NoiseShield Bandpass + Compressor', 1456, 284);

  // Honest WER Telemetry + Docker Ready Card
  drawCard(ctx, 1010, 524, 394, 152, { fill: C.surfaceDark, stroke: C.border, radius: 12 });
  ctx.font = '600 13px ShiftMonoBold';
  ctx.fillStyle = C.copper;
  ctx.fillText('HONEST WER CALCULATOR', 1034, 554);
  ctx.font = '700 22px ShiftSansBold';
  ctx.fillStyle = C.ivory;
  ctx.fillText('Real Levenshtein WER', 1034, 594);
  ctx.font = '400 16px ShiftSans';
  ctx.fillStyle = C.sage;
  drawWrappedText(ctx, 'Compares raw vs filtered speech with zero fabricated benchmark numbers.', 1034, 622, 346, 24, 2);

  drawCard(ctx, 1428, 524, 394, 152, { fill: C.surfaceDark, stroke: C.border, radius: 12 });
  ctx.font = '600 13px ShiftMonoBold';
  ctx.fillStyle = C.success;
  ctx.fillText('KEY-FREE LOCAL DEPLOY', 1452, 554);
  ctx.font = '700 20px ShiftMonoBold';
  ctx.fillStyle = C.ivory;
  ctx.fillText('docker compose up --build', 1452, 596);
  ctx.font = '400 16px ShiftSans';
  ctx.fillStyle = C.sage;
  drawWrappedText(ctx, 'Deterministic fallback runs locally even with zero cloud API keys.', 1452, 622, 346, 24, 2);

  // Test & Production Readiness bar
  drawCard(ctx, 1010, 700, 812, 146, { fill: 'rgba(121,198,163,0.09)', stroke: 'rgba(121,198,163,0.4)', radius: 12 });
  ctx.font = '700 15px ShiftMonoBold';
  ctx.fillStyle = C.success;
  ctx.fillText('VERIFIED ENGINEERING QUALITY', 1038, 734);
  ctx.font = '600 20px ShiftSansBold';
  ctx.fillStyle = C.ivory;
  ctx.fillText('✓ 20 / 20 Automated Tests Passing   ·   ✓ SQLite Persistence   ·   ✓ Zero Console Errors', 1038, 778);
  ctx.font = '400 16px ShiftSans';
  ctx.fillStyle = C.sage;
  ctx.fillText('React + TypeScript + Express + Web Audio API + Gemini Server Proxy', 1038, 816);
}

function renderScene9(ctx, t, localT, scene, rms, bands) {
  const reveal = easeOutCubic(localT / 1.1);
  ctx.save();
  ctx.globalAlpha = reveal;

  drawBadge(ctx, WIDTH - 220, 36, scene.badgeText, {
    bg: 'rgba(220,164,107,0.14)',
    stroke: 'rgba(220,164,107,0.45)',
    color: C.copper,
    font: '600 14px ShiftMonoBold',
  });

  // Subtle reactive halo centered behind final logo
  const haloR = 320 + rms * 90;
  const g = ctx.createRadialGradient(WIDTH / 2, 380, 30, WIDTH / 2, 380, haloR);
  g.addColorStop(0, 'rgba(220,164,107,0.18)');
  g.addColorStop(1, 'rgba(21,26,25,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(WIDTH / 2, 380, haloR, 0, Math.PI * 2);
  ctx.fill();

  drawShiftShieldEmblem(ctx, WIDTH / 2 - 68, 174, 136);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '700 84px ShiftDisplay';
  const wS = ctx.measureText('Shift').width;
  const wSh = ctx.measureText('Shield').width;
  const totalW = wS + wSh;
  ctx.textAlign = 'left';
  ctx.fillStyle = C.ivory;
  ctx.fillText('Shift', WIDTH / 2 - totalW / 2, 412);
  ctx.fillStyle = C.copper;
  ctx.fillText('Shield', WIDTH / 2 - totalW / 2 + wS, 412);

  ctx.textAlign = 'center';
  ctx.font = '600 22px ShiftMonoBold';
  ctx.fillStyle = C.sage;
  ctx.fillText('VOICE AI  ·  SCALER × WISPR FLOW HACKATHON', WIDTH / 2, 460);

  ctx.font = '700 42px ShiftDisplay';
  ctx.fillStyle = C.ivory;
  ctx.fillText('Every shift understood — even in the noise.', WIDTH / 2, 548);

  drawInnovexeraBadge(ctx, WIDTH / 2, 592, 'center');

  // Honest Prototype Safety Boundary Footer
  drawCard(ctx, 310, 686, 1300, 124, { fill: C.surface, stroke: C.border, radius: 14 });
  ctx.font = '700 13px ShiftMonoBold';
  ctx.fillStyle = C.copper;
  ctx.fillText('SAFETY BOUNDARY & PROTOTYPE TRANSPARENCY', WIDTH / 2, 716);
  ctx.font = '400 18px ShiftSans';
  ctx.fillStyle = C.sage;
  ctx.fillText(
    'ShiftShield Voice AI is a software communication-verification assistant designed to augment — never replace —',
    WIDTH / 2,
    754
  );
  ctx.fillText(
    'physical lockout-tagout (LOTO) interlocks, certified PLC safety circuits, and industrial SOP supervision.',
    WIDTH / 2,
    784
  );

  ctx.restore();
}

function renderFrame(ctx, f, t, totalDuration, timelineScenes, timelineClips, cues, frameRms, frameBands) {
  const rms = frameRms[f] || 0;
  const bands = frameBands[f] || null;

  // Locate current scene
  let scene = timelineScenes[timelineScenes.length - 1];
  for (const s of timelineScenes) {
    if (t >= s.startSec && t < s.endSec) {
      scene = s;
      break;
    }
  }
  const localT = Math.max(0, t - scene.startSec);

  // Locate active clip & active subtitle cue
  let activeClip = null;
  for (const c of timelineClips) {
    if (t >= c.startSec && t <= c.endSec) {
      activeClip = c;
      break;
    }
  }
  let activeCue = null;
  for (const q of cues) {
    if (t >= q.startSec && t <= q.endSec) {
      activeCue = q;
      break;
    }
  }

  drawBackground(ctx, t);

  switch (scene.number) {
    case 1:
      renderScene1(ctx, t, localT, scene, rms, bands);
      break;
    case 2:
      renderScene2(ctx, t, localT, scene, rms, bands);
      break;
    case 3:
      renderScene3(ctx, t, localT, scene, rms, bands, activeClip);
      break;
    case 4:
      renderScene4(ctx, t, localT, scene, rms, bands, activeClip);
      break;
    case 5:
      renderScene5(ctx, t, localT, scene, rms, bands, activeClip);
      break;
    case 6:
      renderScene6(ctx, t, localT, scene, rms, bands, activeClip);
      break;
    case 7:
      renderScene7(ctx, t, localT, scene, rms, bands, activeClip);
      break;
    case 8:
      renderScene8(ctx, t, localT, scene);
      break;
    default:
      renderScene9(ctx, t, localT, scene, rms, bands);
      break;
  }

  // Smooth cinematic fade between scenes (0.28s fade-in, 0.22s fade-out) & final fade to obsidian
  let fadeAlpha = 0;
  if (localT < 0.28) {
    fadeAlpha = 1 - localT / 0.28;
  } else if (scene.endSec - t < 0.22 && scene.number < 9) {
    fadeAlpha = 1 - (scene.endSec - t) / 0.22;
  } else if (totalDuration - t < 1.2) {
    fadeAlpha = clamp01(1 - (totalDuration - t) / 1.2);
  }
  if (fadeAlpha > 0.005) {
    ctx.fillStyle = `rgba(21, 26, 25, ${clamp01(fadeAlpha).toFixed(3)})`;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }

  // Draw crisp burned-in English subtitles on top (hidden only during final fade to black)
  if (totalDuration - t > 0.8) {
    drawSubtitleOverlay(ctx, activeCue, t, totalDuration);
  }
}

// ---------------------------------------------------------------------------
// 10. Render 1920x1080 @ 30 FPS and pipe straight into ffmpeg H.264 + AAC
// ---------------------------------------------------------------------------
async function renderVideoAndMux(totalDuration, totalFrames, timelineScenes, timelineClips, cues, frameRms, frameBands, masterAudioPath) {
  console.log(`\n[5/6] Rendering ${totalFrames} frames (1920x1080 @ 30 FPS) -> H.264 + AAC MP4...`);
  const outMp4 = path.join(VIDEO_DIR, 'shiftshield-youtube-demo.mp4');

  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext('2d');

  const ffmpeg = spawn(
    'ffmpeg',
    [
      '-y',
      '-v',
      'error',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgba',
      '-s',
      `${WIDTH}x${HEIGHT}`,
      '-r',
      String(FPS),
      '-i',
      'pipe:0',
      '-i',
      masterAudioPath,
      '-map',
      '0:v:0',
      '-map',
      '1:a:0',
      '-c:v',
      'libx264',
      '-preset',
      'fast',
      '-crf',
      '20',
      '-pix_fmt',
      'yuv420p',
      '-r',
      String(FPS),
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-ar',
      '48000',
      '-ac',
      '2',
      '-movflags',
      '+faststart',
      '-shortest',
      outMp4,
    ],
    { stdio: ['pipe', 'inherit', 'inherit'] }
  );

  const ffmpegDone = new Promise((resolve, reject) => {
    ffmpeg.on('error', reject);
    ffmpeg.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited with code ${code}`));
    });
  });

  const t0 = Date.now();
  for (let f = 0; f < totalFrames; f++) {
    const t = f / FPS;
    renderFrame(ctx, f, t, totalDuration, timelineScenes, timelineClips, cues, frameRms, frameBands);
    const rgba = canvas.data();
    const ok = ffmpeg.stdin.write(Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength));
    if (!ok) {
      await new Promise((r) => ffmpeg.stdin.once('drain', r));
    }
    if (f > 0 && f % 600 === 0) {
      const pct = ((f / totalFrames) * 100).toFixed(0);
      const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
      console.log(`  Rendered ${f}/${totalFrames} frames (${pct}%) in ${elapsed}s`);
    }
  }
  ffmpeg.stdin.end();
  await ffmpegDone;

  const elapsedTotal = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`  MP4 encode complete in ${elapsedTotal}s -> ${outMp4}`);
  return outMp4;
}

// ---------------------------------------------------------------------------
// 11. Verify MP4 with ffprobe + volumedetect & write production-manifest.json
// ---------------------------------------------------------------------------
function verifyAndWriteManifest(mp4Path, totalDuration, timelineScenes, cues) {
  console.log('\n[6/6] Verifying MP4 streams, audio loudness, and exporting manifest...');
  const probeRaw = execFileSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-show_entries',
      'format=duration,size,bit_rate:stream=codec_type,codec_name,width,height,r_frame_rate,sample_rate,channels',
      '-of',
      'json',
      mp4Path,
    ],
    { encoding: 'utf-8' }
  );
  const probe = JSON.parse(probeRaw);
  const vStream = probe.streams.find((s) => s.codec_type === 'video');
  const aStream = probe.streams.find((s) => s.codec_type === 'audio');

  let volumeOutput = '';
  try {
    volumeOutput = execFileSync(
      'ffmpeg',
      ['-i', mp4Path, '-af', 'volumedetect', '-f', 'null', '-'],
      { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] }
    );
  } catch (e) {
    volumeOutput = (e.stderr || '') + (e.stdout || '');
  }
  const volLog = execFileSync(
    'sh',
    ['-c', `ffmpeg -i "${mp4Path}" -af volumedetect -f null - 2>&1 | grep -E "mean_volume|max_volume" || true`],
    { encoding: 'utf-8' }
  ).trim();

  const meanMatch = volLog.match(/mean_volume:\s*([-\d.]+)\s*dB/);
  const maxMatch = volLog.match(/max_volume:\s*([-\d.]+)\s*dB/);

  const manifest = {
    title: 'ShiftShield Voice AI — Official YouTube Product Demonstration',
    organization: 'INNOVEXERA',
    event: 'Scaler × Wispr Flow Hackathon',
    generatedAt: new Date().toISOString(),
    videoUrl: '/video/shiftshield-youtube-demo.mp4',
    subtitlesSrtUrl: '/video/shiftshield-subtitles.srt',
    subtitlesVttUrl: '/video/shiftshield-subtitles.vtt',
    specs: {
      resolution: `${vStream?.width || WIDTH}x${vStream?.height || HEIGHT}`,
      aspectRatio: '16:9',
      frameRate: 30,
      videoCodec: vStream?.codec_name || 'h264',
      audioCodec: aStream?.codec_name || 'aac',
      audioSampleRate: Number(aStream?.sample_rate || 48000),
      audioChannels: Number(aStream?.channels || 2),
      durationSeconds: Number(parseFloat(probe.format.duration || totalDuration).toFixed(2)),
      fileSizeBytes: Number(probe.format.size || fs.statSync(mp4Path).size),
      meanVolumeDb: meanMatch ? parseFloat(meanMatch[1]) : null,
      maxVolumeDb: maxMatch ? parseFloat(maxMatch[1]) : null,
    },
    voiceCast: Object.entries(VOICES).map(([id, v]) => ({
      id,
      label: v.label,
      voiceName: v.voiceName,
      accent: 'Indian English',
    })),
    scenes: timelineScenes.map((s) => ({
      id: s.id,
      number: s.number,
      title: s.title,
      badgeType: s.badgeType,
      badgeText: s.badgeText,
      subtitleHint: s.subtitleHint,
      startSec: Number(s.startSec.toFixed(2)),
      endSec: Number(s.endSec.toFixed(2)),
      speakers: [...new Set(s.clips.map((c) => VOICES[c.speaker].label))],
    })),
    cues: cues.map((q) => ({
      index: q.index,
      startSec: Number(q.startSec.toFixed(2)),
      endSec: Number(q.endSec.toFixed(2)),
      speaker: q.speaker,
      speakerLabel: q.speakerLabel,
      speakerColor: q.speakerColor,
      text: q.text,
    })),
  };

  const manifestPath = path.join(VIDEO_DIR, 'production-manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf-8');

  // Cleanup temp probe & build directory
  const probeWav = path.join(AUDIO_DIR, '_probe.wav');
  if (fs.existsSync(probeWav)) fs.unlinkSync(probeWav);
  fs.rmSync(BUILD_DIR, { recursive: true, force: true });

  console.log('\n=== YOUTUBE-READY MP4 VERIFICATION ===');
  console.log(JSON.stringify(manifest.specs, null, 2));
  if (manifest.specs.durationSeconds > 180) {
    throw new Error(`Video duration ${manifest.specs.durationSeconds}s exceeded 180s max!`);
  }
  if (manifest.specs.meanVolumeDb !== null && manifest.specs.meanVolumeDb < -45) {
    throw new Error(`Audio track appears silent (mean_volume ${manifest.specs.meanVolumeDb} dB)!`);
  }
  console.log('SUCCESS: YouTube-ready narrated MP4 verified!');
}

async function main() {
  registerFonts();
  await synthesizeAllClips();
  const processed = processVoiceClips();
  const { totalDuration, timelineClips, timelineScenes } = buildTimeline(processed);
  const { frameRms, frameBands, totalFrames } = assembleVoiceBusAndEnvelopes(totalDuration, timelineClips);
  const masterAudioPath = synthesizeBackgroundMusicAndSfx(totalDuration, timelineClips);
  const cues = buildSubtitleCues(timelineClips);
  writeSubtitleFiles(cues);
  const mp4Path = await renderVideoAndMux(
    totalDuration,
    totalFrames,
    timelineScenes,
    timelineClips,
    cues,
    frameRms,
    frameBands,
    masterAudioPath
  );
  verifyAndWriteManifest(mp4Path, totalDuration, timelineScenes, cues);
}

main().catch((err) => {
  console.error('\nPRODUCTION PIPELINE ERROR:', err);
  process.exit(1);
});
