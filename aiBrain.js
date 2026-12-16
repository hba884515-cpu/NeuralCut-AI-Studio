const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { GoogleGenAI } = require('@google/genai');
const { getGeminiApiKey } = require('./envStore');
const {
  ffmpegPath,
  probeVideo,
  detectKeepSegments,
  detectSceneBoundaries,
  extractDenseCandidateFrames,
  extractRefinementFrames,
  extractAudioMp3
} = require('./mediaProbe');
const { generateHookDirectorPlan, buildHookRenderDirective } = require('./hookDirector');
const { retrieveAdaptiveKnowledge } = require('./knowledgeBase');

const FLASH_LITE_MODEL = 'gemini-3.5-flash-lite';
const FLASH_PLANNER_MODEL = 'gemini-3.5-flash';
let _flashDownUntil = 0;

function isFlashPlannerBlocked() {
  return Date.now() < _flashDownUntil;
}
function markFlashPlannerDown() {
  _flashDownUntil = Date.now() + 15 * 60 * 1000;
}
function getStage2Models() {
  return isFlashPlannerBlocked() ? [FLASH_LITE_MODEL] : [FLASH_PLANNER_MODEL, FLASH_LITE_MODEL];
}

function runExec(bin, args, timeoutMs = 120000, cwd = undefined) {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { cwd, maxBuffer: 25 * 1024 * 1024, timeout: timeoutMs }, (err, stdout, stderr) => {
      if (err) {
        err.stderr = stderr;
        return reject(new Error(stderr ? stderr.split(/\r?\n/).slice(-6).join('\n') : err.message));
      }
      resolve({ stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

function parseJsonLoose(rawText) {
  const cleaned = String(rawText || '').trim();
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : cleaned;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start >= 0 && end > start) {
    return JSON.parse(candidate.slice(start, end + 1));
  }
  return null;
}

/**
 * Generates 4 warm, seamless 24-second musical chord/beat BGM tracks locally (no jarring mid-loop fade dips).
 */
async function ensureBuiltInBgms(bgmDir) {
  if (!fs.existsSync(bgmDir)) fs.mkdirSync(bgmDir, { recursive: true });
  const versionFlag = path.join(bgmDir, '.bgm_v3');
  const needsUpgrade = !fs.existsSync(versionFlag);

  const specs = [
    {
      name: 'hot_trend_beat.mp3',
      // Warm soft lo-fi chord bed (Am7 -> Fmaj7 feel)
      expr: '0.07*sin(2*PI*110*t)*(0.75+0.25*sin(2*PI*1*t))+0.05*sin(2*PI*220*t)+0.04*sin(2*PI*261.63*t)',
      dur: 24
    },
    {
      name: 'cyber_ai_pulse.mp3',
      // Soft ambient pad
      expr: '0.06*sin(2*PI*146.83*t)+0.05*sin(2*PI*220.00*t)*(0.75+0.25*sin(2*PI*0.5*t))+0.04*sin(2*PI*293.66*t)',
      dur: 24
    },
    {
      name: 'chill_education.mp3',
      // Gentle warm Rhodes cushion (Cmaj9 soft)
      expr: '0.06*sin(2*PI*130.81*t)+0.05*sin(2*PI*196.00*t)+0.04*sin(2*PI*246.94*t)*(0.8+0.2*sin(2*PI*0.4*t))',
      dur: 24
    },
    {
      name: 'acoustic_warm.mp3',
      // Cozy soft storytelling warmth
      expr: '0.06*sin(2*PI*146.83*t)+0.05*sin(2*PI*196.00*t)*(0.8+0.2*sin(2*PI*0.4*t))+0.04*sin(2*PI*246.94*t)',
      dur: 24
    }
  ];

  for (const spec of specs) {
    const outPath = path.join(bgmDir, spec.name);
    if (!needsUpgrade && fs.existsSync(outPath) && fs.statSync(outPath).size > 8000) continue;
    try {
      await runExec(ffmpegPath, [
        '-y',
        '-f', 'lavfi',
        '-i', `aevalsrc=${spec.expr}:s=44100:d=${spec.dur}`,
        '-af', 'lowpass=f=880,highpass=f=85,afade=t=in:st=0:d=0.9,afade=t=out:st=23.0:d=1.0',
        '-c:a', 'libmp3lame',
        '-b:a', '128k',
        outPath
      ], 35000);
    } catch (_) {
      // Ignore optional built-in BGM failure
    }
  }
  try { fs.writeFileSync(versionFlag, 'v3', 'utf8'); } catch (_) {}
}

/**
 * Extracts scene-aware + hook keyframes from a video for multimodal Gemini vision inspection.
 */
async function extractVideoKeyframes(inputPath, workDir, count = 8, sceneTimes = []) {
  const isImage = /\.(png|jpe?g|webp)$/i.test(inputPath);
  if (isImage) {
    return [inputPath];
  }
  const probe = await probeVideo(inputPath);
  const dur = Math.max(1, probe.durationSec || 5);
  const actualCount = Math.min(9, Math.max(4, count));

  const targetTs = new Set([+Math.min(0.22, dur * 0.1).toFixed(2)]);
  if (Array.isArray(sceneTimes)) {
    for (const st of sceneTimes) {
      if (Number.isFinite(Number(st)) && Number(st) > 0.4 && Number(st) < dur - 0.2) {
        targetTs.add(+Math.min(dur - 0.15, Number(st) + 0.25).toFixed(2));
      }
      if (targetTs.size >= actualCount - 2) break;
    }
  }
  for (let i = 0; targetTs.size < actualCount && i < actualCount; i++) {
    const ts = +Math.min(Math.max(0.15, dur - 0.15), (dur * (i + 0.5)) / actualCount).toFixed(2);
    const tooClose = Array.from(targetTs).some((existing) => Math.abs(existing - ts) < 0.65);
    if (!tooClose) targetTs.add(ts);
  }
  const sortedTs = Array.from(targetTs).sort((a, b) => a - b).slice(0, actualCount);

  const frames = [];
  for (let i = 0; i < sortedTs.length; i++) {
    const ts = sortedTs[i];
    const outFrame = path.join(workDir, `brain_frame_${i}.jpg`);
    try {
      await runExec(ffmpegPath, [
        '-y',
        '-ss', ts.toFixed(2),
        '-i', inputPath,
        '-frames:v', '1',
        '-vf', 'scale=640:-2',
        '-q:v', '4',
        outFrame
      ], 20000);
      if (fs.existsSync(outFrame) && fs.statSync(outFrame).size > 200) {
        frames.push(outFrame);
      }
    } catch (_) {}
  }
  return frames;
}

function splitTtsChunks(text, maxLen = 170) {
  const words = String(text || '').trim().split(/\s+/);
  const chunks = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > maxLen && cur) {
      chunks.push(cur.trim());
      cur = w;
    } else {
      cur = (cur + ' ' + w).trim();
    }
  }
  if (cur.trim()) chunks.push(cur.trim());
  return chunks;
}

function downloadTtsChunk(chunkText, destPath) {
  const https = require('https');
  const url = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=vi&q=${encodeURIComponent(chunkText)}`;
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, timeout: 20000 }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`TTS HTTP ${res.statusCode}`));
      }
      const ws = fs.createWriteStream(destPath);
      res.pipe(ws);
      ws.on('finish', () => ws.close(resolve));
      ws.on('error', reject);
    }).on('error', reject);
  });
}

/**
 * Synthesizes natural Vietnamese voiceover (macOS Linh voice locally, Google TTS MP3 fallback on Linux/Render) + FFmpeg normalization.
 */
async function synthesizeVietnameseVoiceover(text, outMp3Path, workDir) {
  const cleanText = String(text || '').replace(/\s+/g, ' ').trim();
  if (!cleanText) throw new Error('Không có nội dung lời thoại để đọc.');
  if (!fs.existsSync(workDir)) fs.mkdirSync(workDir, { recursive: true });

  let rawAudioInput = '';
  const tempFiles = [];

  if (process.platform === 'darwin') {
    const aiffPath = path.join(workDir, `voice_${Date.now()}.aiff`);
    try {
      await runExec('say', ['-v', 'Linh', '-r', '182', '-o', aiffPath, cleanText], 45000);
      rawAudioInput = aiffPath;
      tempFiles.push(aiffPath);
    } catch (_) {
      try {
        await runExec('say', ['-r', '180', '-o', aiffPath, cleanText], 45000);
        rawAudioInput = aiffPath;
        tempFiles.push(aiffPath);
      } catch (__) {}
    }
  }

  if (!rawAudioInput) {
    const chunks = splitTtsChunks(cleanText, 170);
    const chunkPaths = [];
    for (let i = 0; i < chunks.length; i++) {
      const cp = path.join(workDir, `tts_${Date.now()}_${i}.mp3`);
      await downloadTtsChunk(chunks[i], cp);
      chunkPaths.push(cp);
      tempFiles.push(cp);
    }
    if (chunkPaths.length === 1) {
      rawAudioInput = chunkPaths[0];
    } else {
      const listPath = path.join(workDir, `tts_list_${Date.now()}.txt`);
      fs.writeFileSync(listPath, chunkPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'), 'utf8');
      tempFiles.push(listPath);
      const mergedPath = path.join(workDir, `tts_merged_${Date.now()}.mp3`);
      await runExec(ffmpegPath, ['-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', mergedPath], 30000);
      rawAudioInput = mergedPath;
      tempFiles.push(mergedPath);
    }
  }

  await runExec(ffmpegPath, [
    '-y',
    '-i', rawAudioInput,
    '-af', 'acompressor=threshold=-18dB:ratio=3,volume=1.35',
    '-c:a', 'libmp3lame',
    '-b:a', '160k',
    outMp3Path
  ], 30000);

  for (const tf of tempFiles) {
    try { fs.rmSync(tf, { force: true }); } catch (_) {}
  }
  const voiceProbe = await probeVideo(outMp3Path);
  return {
    path: outMp3Path,
    durationSec: voiceProbe.durationSec || Math.max(2, cleanText.split(/\s+/).length * 0.42)
  };
}

function normalizeSubjectFocusTrack(rawTrack, dur, detectedSubject = '') {
  const safeDur = Math.max(2, Number(dur) || 10);
  const clampCoord = (v, fallback) => {
    const n = Number(v);
    return Number.isFinite(n) ? +Math.max(0.14, Math.min(0.86, n)).toFixed(3) : fallback;
  };
  const valid = Array.isArray(rawTrack)
    ? rawTrack
        .map((t) => {
          const st = Math.max(0, Math.min(safeDur - 0.3, Number(t.startSec) || 0));
          const en = Math.min(safeDur, Math.max(st + 0.3, Number(t.endSec) || safeDur));
          const targetType = ['face', 'person', 'product'].includes(String(t.targetType || '').toLowerCase())
            ? String(t.targetType).toLowerCase()
            : 'product';
          return {
            startSec: +st.toFixed(2),
            endSec: +en.toFixed(2),
            cx: clampCoord(t.cx, 0.5),
            cy: clampCoord(t.cy, targetType === 'face' ? 0.38 : 0.48),
            boxW: +Math.max(0.15, Math.min(0.95, Number(t.boxW) || 0.48)).toFixed(2),
            boxH: +Math.max(0.15, Math.min(0.95, Number(t.boxH) || 0.56)).toFixed(2),
            targetType,
            label: String(t.label || detectedSubject || 'Chủ thể chính').trim().slice(0, 60)
          };
        })
        .filter((t) => t.endSec > t.startSec)
        .sort((a, b) => a.startSec - b.startSec)
    : [];

  if (valid.length > 0) return valid.slice(0, 14);
  return [{
    startSec: 0,
    endSec: +safeDur.toFixed(2),
    cx: 0.5,
    cy: 0.44,
    boxW: 0.52,
    boxH: 0.62,
    targetType: 'person',
    label: String(detectedSubject || 'Chủ thể trung tâm').trim().slice(0, 60)
  }];
}

function resolveFocusAtTime(subjectTrack, ts, fallback = { cx: 0.5, cy: 0.44 }) {
  if (!Array.isArray(subjectTrack) || !subjectTrack.length) return fallback;
  const hit = subjectTrack.find((t) => ts >= t.startSec && ts <= t.endSec);
  if (hit) return { cx: hit.cx, cy: hit.cy, targetType: hit.targetType, label: hit.label };
  let best = subjectTrack[0];
  let bestDist = Infinity;
  for (const t of subjectTrack) {
    const mid = (t.startSec + t.endSec) * 0.5;
    const d = Math.abs(ts - mid);
    if (d < bestDist) {
      bestDist = d;
      best = t;
    }
  }
  return { cx: best.cx, cy: best.cy, targetType: best.targetType, label: best.label };
}

function normalizeStoryboardBeats(rawBeats, rawCallouts, probe, directorMode, detectedSubject, isImage, needsBroll = true, rawPunches = null, subjectTrack = []) {
  const dur = Math.max(3.5, Number(probe?.durationSec) || 6);
  const mode = ['review_broll', 'pip_expert', 'montage_fast'].includes(directorMode)
    ? directorMode
    : 'review_broll';

  let brollBeats = Array.isArray(rawBeats)
    ? rawBeats
        .map((b, i) => {
          const st = Math.max(1.2, Math.min(dur - 1.6, Number(b.startSec) || 0));
          const bDur = Math.max(1.5, Math.min(3.4, Number(b.durationSec) || 2.3));
          const safeDur = Math.min(bDur, Math.max(1.2, dur - st - 0.6));
          const tracked = resolveFocusAtTime(subjectTrack, st + safeDur * 0.5);
          const fCx = Number.isFinite(Number(b.focusCx)) ? +Math.max(0.15, Math.min(0.85, Number(b.focusCx))).toFixed(3) : tracked.cx;
          const fCy = Number.isFinite(Number(b.focusCy)) ? +Math.max(0.15, Math.min(0.85, Number(b.focusCy))).toFixed(3) : tracked.cy;
          return {
            startSec: +st.toFixed(2),
            durationSec: +safeDur.toFixed(2),
            topic: String(b.topic || `Minh họa ${i + 1}`).trim(),
            imagePrompt: String(b.imagePrompt || b.topic || detectedSubject || 'Photorealistic close-up commercial photography').trim(),
            searchQuery: String(b.searchQuery || b.topic || detectedSubject || '').trim(),
            syncReason: String(b.syncReason || '').trim(),
            calloutTop: String(b.calloutTop || '').trim(),
            calloutGold: String(b.calloutGold || '').trim(),
            layout: mode === 'pip_expert' ? 'pip_corner' : (b.layout === 'pip_corner' ? 'pip_corner' : 'fullscreen'),
            transitionIn: b.transitionIn || (mode === 'montage_fast' ? 'whip_pan' : 'zoom'),
            transitionOut: b.transitionOut || 'fade',
            focusCx: fCx,
            focusCy: fCy,
            cropScale: Number.isFinite(Number(b.cropScale)) ? +Math.max(0.52, Math.min(0.76, Number(b.cropScale))).toFixed(2) : 0.66,
            isSourceCrop: Boolean(b.isSourceCrop),
            variantLabel: String(b.variantLabel || '').trim(),
            userAssetIndex: typeof b.userAssetIndex === 'number' ? b.userAssetIndex : null
          };
        })
        .filter((b) => b.durationSec >= 1.2)
        .sort((a, b) => a.startSec - b.startSec)
    : [];

  if (needsBroll === false && brollBeats.length === 0) {
    brollBeats = [];
  }

  // Deduplicate overlapping B-Roll beats (keep >= 1.0s gap between B-Rolls)
  const nonOverlapping = [];
  for (const b of brollBeats) {
    const prev = nonOverlapping[nonOverlapping.length - 1];
    if (!prev || b.startSec >= prev.startSec + prev.durationSec + 1.0) {
      nonOverlapping.push(b);
    }
  }
  brollBeats = nonOverlapping.slice(0, dur >= 35 ? 4 : 3);

  if (brollBeats.length === 0 && !isImage && (needsBroll !== false || dur >= 38)) {
    const leadTrans = mode === 'montage_fast' ? 'zoom' : 'fade';
    if (dur >= 38) {
      brollBeats = [
        {
          startSec: +(dur * 0.16).toFixed(2),
          durationSec: 2.2,
          topic: `Cận cảnh ${detectedSubject || 'chi tiết chính'}`,
          imagePrompt: `${detectedSubject}, authentic close-up view, crisp natural detail`,
          searchQuery: detectedSubject || '',
          syncReason: 'Mở cận cảnh chi tiết sản phẩm/chủ thể từ video gốc',
          calloutTop: 'CẬN CẢNH',
          calloutGold: 'CHÂN THỰC',
          layout: mode === 'pip_expert' ? 'pip_corner' : 'fullscreen',
          transitionIn: leadTrans,
          transitionOut: 'fade',
          isSourceCrop: true,
          cropScale: 0.64,
          userAssetIndex: 0
        },
        {
          startSec: +(dur * 0.38).toFixed(2),
          durationSec: 2.2,
          topic: `Chi tiết thao tác ${detectedSubject || 'thực tế'}`,
          imagePrompt: `${detectedSubject}, hands interacting detail close-up, crisp editorial light`,
          searchQuery: detectedSubject || '',
          syncReason: 'Cận cảnh crop bám thao tác giữa nội dung chính',
          calloutTop: 'CHI TIẾT',
          calloutGold: 'THỰC TẾ',
          layout: mode === 'pip_expert' ? 'pip_corner' : 'fullscreen',
          transitionIn: leadTrans,
          transitionOut: 'fade',
          isSourceCrop: true,
          cropScale: 0.66,
          userAssetIndex: 1
        },
        {
          startSec: +(dur * 0.60).toFixed(2),
          durationSec: 2.2,
          topic: `Góc nhìn nổi bật ${detectedSubject || 'sản phẩm'}`,
          imagePrompt: `${detectedSubject}, highlight feature close-up, authentic color`,
          searchQuery: detectedSubject || '',
          syncReason: 'Nhấn đặc điểm nổi bật giúp giữ nhịp hình dưới 10s',
          calloutTop: 'ĐẶC ĐIỂM',
          calloutGold: 'NỔI BẬT',
          layout: mode === 'pip_expert' ? 'pip_corner' : 'fullscreen',
          transitionIn: leadTrans,
          transitionOut: 'fade',
          isSourceCrop: true,
          cropScale: 0.65,
          userAssetIndex: 0
        },
        {
          startSec: +(dur * 0.80).toFixed(2),
          durationSec: 2.1,
          topic: `Xác nhận chất lượng ${detectedSubject || 'thực tế'}`,
          imagePrompt: `${detectedSubject}, real detail shot before ending CTA`,
          searchQuery: detectedSubject || '',
          syncReason: 'Cận cảnh minh họa chất lượng trước câu chốt cuối',
          calloutTop: 'CHẤT LƯỢNG',
          calloutGold: 'RÕ NÉT',
          layout: mode === 'pip_expert' ? 'pip_corner' : 'fullscreen',
          transitionIn: leadTrans,
          transitionOut: 'fade',
          isSourceCrop: true,
          cropScale: 0.68,
          userAssetIndex: 1
        }
      ];
    } else if (dur >= 11.5) {
      brollBeats = [
        {
          startSec: +(dur * 0.20).toFixed(2),
          durationSec: 2.1,
          topic: `Cận cảnh ${detectedSubject || 'sản phẩm chính'}`,
          imagePrompt: `${detectedSubject}, authentic close-up commercial food or product photography, natural lighting, crisp real texture`,
          searchQuery: detectedSubject || '',
          syncReason: 'Đổi góc cận cảnh B-Cam giữ nhịp dưới 3.5 giây',
          calloutTop: 'CẬN CẢNH',
          calloutGold: 'CHÂN THỰC',
          layout: mode === 'pip_expert' ? 'pip_corner' : 'fullscreen',
          transitionIn: leadTrans,
          transitionOut: 'fade',
          userAssetIndex: 0
        },
        {
          startSec: +(dur * 0.62).toFixed(2),
          durationSec: 2.1,
          topic: `Chi tiết chất lượng ${detectedSubject || 'thực tế'}`,
          imagePrompt: `${detectedSubject}, real hand-crafted detail view, warm natural editorial light, ultra crisp`,
          searchQuery: detectedSubject || '',
          syncReason: 'Cận cảnh minh họa chất lượng trước câu chốt cuối',
          calloutTop: 'CHẤT LƯỢNG',
          calloutGold: 'TỰ NHIÊN',
          layout: mode === 'pip_expert' ? 'pip_corner' : 'fullscreen',
          transitionIn: leadTrans,
          transitionOut: 'fade',
          userAssetIndex: 1
        }
      ];
    } else if (dur >= 5.0) {
      brollBeats = [
        {
          startSec: +(dur * 0.34).toFixed(2),
          durationSec: +(Math.min(2.2, dur * 0.30)).toFixed(2),
          topic: `Cận cảnh ${detectedSubject || 'điểm nhấn'}`,
          imagePrompt: `${detectedSubject}, authentic commercial close-up photography, natural light, real product texture`,
          searchQuery: detectedSubject || '',
          syncReason: 'Đổi nhịp thị giác giữa video ngắn',
          calloutTop: 'ĐIỂM NHẤN',
          calloutGold: 'CHỦ ĐỀ CHÍNH',
          layout: mode === 'pip_expert' ? 'pip_corner' : 'fullscreen',
          transitionIn: leadTrans,
          transitionOut: 'fade',
          userAssetIndex: 0
        }
      ];
    }
  }

  let keywordCallouts = Array.isArray(rawCallouts)
    ? rawCallouts
        .map((c) => {
          const st = Math.max(0.2, Math.min(dur - 1.0, Number(c.startSec) || 0.4));
          const en = Math.min(dur - 0.1, Math.max(st + 1.1, Number(c.endSec) || st + 2.0));
          return {
            startSec: +st.toFixed(2),
            endSec: +en.toFixed(2),
            topLine: String(c.topLine || '').trim(),
            goldHighlight: String(c.goldHighlight || '').trim(),
            sfx: ['pop', 'ding', 'impact'].includes(c.sfx) ? c.sfx : 'pop'
          };
        })
        .filter((c) => c.topLine || c.goldHighlight)
        .slice(0, 4)
    : [];

  if (keywordCallouts.length === 0) {
    keywordCallouts = [
      {
        startSec: 0.4,
        endSec: +Math.min(dur, 2.8).toFixed(2),
        topLine: 'ĐIỂM NHẤN CHÍNH',
        goldHighlight: mode === 'montage_fast' ? 'XU HƯỚNG 2026' : 'XEM NGAY',
        sfx: 'impact'
      }
    ];
    if (brollBeats[0]) {
      keywordCallouts.push({
        startSec: brollBeats[0].startSec,
        endSec: +(brollBeats[0].startSec + brollBeats[0].durationSec).toFixed(2),
        topLine: brollBeats[0].calloutTop || 'MINH HỌA',
        goldHighlight: brollBeats[0].calloutGold || 'TRỰC QUAN',
        sfx: 'pop'
      });
    }
  }

  // Reasoned Zoom-In / Hold: only zoom at genuinely impactful moments decided by AI Brain (never mechanical loops!)
  let punchInBeats = [];
  if (Array.isArray(rawPunches) && rawPunches.length > 0) {
    const cleanedPunches = rawPunches
      .filter((p) => p && String(p.zoomType || '').toLowerCase() !== 'hold')
      .map((p) => {
        const st = Math.max(1.0, Math.min(dur - 2.0, Number(p.startSec) || 0));
        const rawEnd = Number(p.endSec) || st + 2.0;
        const en = Math.min(dur - 0.8, Math.max(st + 1.5, Math.min(st + 3.2, rawEnd)));
        const sc = Math.max(1.08, Math.min(1.14, Number(p.scale) || 1.11));
        const tracked = resolveFocusAtTime(subjectTrack, (st + en) * 0.5);
        const zType = String(p.zoomType || '').toLowerCase() === 'zoom_out' ? 'zoom_out' : 'smooth_push';
        return {
          startSec: +st.toFixed(2),
          endSec: +en.toFixed(2),
          scale: +sc.toFixed(2),
          zoomType: zType,
          focusCx: Number.isFinite(Number(p.focusCx)) ? +Math.max(0.15, Math.min(0.85, Number(p.focusCx))).toFixed(3) : tracked.cx,
          focusCy: Number.isFinite(Number(p.focusCy)) ? +Math.max(0.15, Math.min(0.85, Number(p.focusCy))).toFixed(3) : tracked.cy,
          reason: String(p.reason || 'Nhấn nhẹ khoảnh khắc đắt giá').trim()
        };
      })
      .filter((p) => {
        if (p.endSec - p.startSec < 1.45) return false;
        return !brollBeats.some((b) => p.startSec < b.startSec + b.durationSec + 0.6 && p.endSec > b.startSec - 0.6);
      })
      .sort((a, b) => a.startSec - b.startSec);

    for (const p of cleanedPunches) {
      const prev = punchInBeats[punchInBeats.length - 1];
      if (!prev || p.startSec >= prev.endSec + 3.8) {
        punchInBeats.push(p);
      }
      if (punchInBeats.length >= 3) break;
    }
  } else if (!Array.isArray(rawPunches) && !isImage && dur >= 10 && mode !== 'pip_expert') {
    const pStart = +(dur * 0.42).toFixed(2);
    const pEnd = +Math.min(dur - 1.0, pStart + 2.0).toFixed(2);
    const overlapsBroll = brollBeats.some((b) => pStart < b.startSec + b.durationSec + 0.35 && pEnd > b.startSec - 0.35);
    if (!overlapsBroll && pEnd - pStart >= 1.4) {
      const tracked = resolveFocusAtTime(subjectTrack, (pStart + pEnd) * 0.5);
      punchInBeats.push({
        startSec: pStart,
        endSec: pEnd,
        scale: 1.11,
        zoomType: 'smooth_push',
        focusCx: tracked.cx,
        focusCy: tracked.cy,
        reason: 'Đẩy Zoom Ease-Out 111% đúng nhịp giữa 2 cảnh B-Roll; các đoạn khác giữ khung sạch'
      });
    }
  }

  // Build synchronized SFX cue timeline
  const sfxCues = [{ timeSec: 0.05, type: 'impact', label: 'Mở màn Hook' }];
  for (const b of brollBeats) {
    sfxCues.push({ timeSec: Math.max(0.1, +(b.startSec - 0.08).toFixed(2)), type: 'whoosh', label: `Vào B-Roll: ${b.topic}` });
    sfxCues.push({ timeSec: Math.max(0.2, +(b.startSec + b.durationSec - 0.1).toFixed(2)), type: 'whoosh', label: 'Quay lại video chính' });
  }
  for (const c of keywordCallouts) {
    if (c.startSec > 0.35) {
      sfxCues.push({ timeSec: c.startSec, type: c.sfx || 'pop', label: `Callout: ${c.goldHighlight || c.topLine}` });
    }
  }

  return {
    directorMode: mode,
    brollBeats,
    punchInBeats,
    keywordCallouts,
    sfxCues: sfxCues.slice(0, 12)
  };
}

function buildProEditorialAudit({ probe, silenceInfo, sceneInfo, plan, brollNames = [] }) {
  const dur = Math.max(2, Number(probe?.durationSec) || 8);
  const sb = plan?.storyboard || {};
  const brolls = Array.isArray(sb.brollBeats) ? sb.brollBeats : [];
  const punches = Array.isArray(sb.punchInBeats) ? sb.punchInBeats : [];
  const cuts = Array.isArray(plan?.cutSegments) ? plan.cutSegments : [];
  const segs = Array.isArray(plan?.segments) ? plan.segments : [];
  const scenes = Array.isArray(sceneInfo?.sceneTimes) && sceneInfo.sceneTimes.length ? sceneInfo.sceneTimes : [0];
  const keeps = Array.isArray(silenceInfo?.keepSegments) ? silenceInfo.keepSegments : [{ start: 0, end: dur }];

  const hookWords = String(plan?.hookTitle || '').trim().split(/\s+/).filter(Boolean).length;
  const leadTrimSec = +(Number(keeps[0]?.start) || 0).toFixed(2);
  const removedDeadSec = +(Number(silenceInfo?.removedSec || 0) + cuts.reduce((a, c) => a + Math.max(0, (c.endSec || 0) - (c.startSec || 0)), 0)).toFixed(2);

  const visualChanges = Math.max(1, brolls.length + punches.length + Math.max(0, scenes.length - 1));
  const avgResetSec = +(dur / Math.max(1, visualChanges + 1)).toFixed(2);

  const hookScore = hookWords > 0 && hookWords <= 7 ? (leadTrimSec > 0.1 || removedDeadSec > 0.1 ? 9.5 : 9.1) : 8.4;
  const pacingScore = avgResetSec >= 1.6 && avgResetSec <= 3.6 ? 9.4 : (avgResetSec <= 4.6 ? 8.6 : 7.8);
  const avgSubWords = segs.length
    ? segs.reduce((a, s) => a + String(s.text || '').trim().split(/\s+/).filter(Boolean).length, 0) / segs.length
    : 0;
  const syncScore = segs.length >= 2 && avgSubWords <= 7.5 ? 9.3 : (plan?.hasSpeech ? 8.6 : 9.0);
  const subjectScore = (plan?.coreEntity || plan?.videoTitle) ? (Array.isArray(brollNames) && brollNames.length ? 9.7 : 9.3) : 8.5;
  const safezoneScore = 9.5;
  const audioScore = plan?.hasSpeech && plan?.needsBgm === false ? 9.6 : 9.2;

  const overallScore = +((hookScore + pacingScore + syncScore + subjectScore + safezoneScore + audioScore) / 6).toFixed(1);

  const items = [
    {
      key: 'hook',
      label: '1. Hook & Lọc đầu/cuối',
      score: hookScore,
      metric: leadTrimSec > 0.12 ? `Cắt ${leadTrimSec}s khựng đầu` : `${hookWords || 4} từ mở đầu`,
      note: 'Mở màn đi thẳng vào chủ thể, tiêu đề ngắn gọn ≤ 7 từ.'
    },
    {
      key: 'pacing',
      label: '2. Nhịp biến đổi hình (Reset 2–3.5s)',
      score: pacingScore,
      metric: `${avgResetSec}s / nhịp (${visualChanges} điểm đổi)`,
      note: `${scenes.length} góc gốc + ${brolls.length} B-Roll/B-Cam + ${punches.length} Ease-Out zoom.`
    },
    {
      key: 'sync',
      label: '3. Khớp giọng nói & phụ đề',
      score: syncScore,
      metric: segs.length ? `${segs.length} nhịp thoại (~${Math.max(3, Math.round(avgSubWords))} từ/lượt)` : 'Không chèn chữ thừa',
      note: 'Ngắt theo từng hơi nói 1.2s–2.6s, bám timestamp âm thanh.'
    },
    {
      key: 'subject',
      label: '4. Chuẩn chủ thể B-Roll & B-Cam',
      score: subjectScore,
      metric: `${brolls.length} cảnh • Vision Gate + B-Cam thật`,
      note: `Khóa chủ thể "${String(plan?.coreEntity || plan?.detectedSubject || 'Video').slice(0, 38)}".`
    },
    {
      key: 'safezone',
      label: '5. Vùng an toàn TikTok & Typography',
      score: safezoneScore,
      metric: 'Đáy +21% • Lề phải +13%',
      note: 'Font Be Vietnam Pro 2026 né nút Like/Comment/Caption.'
    },
    {
      key: 'audio',
      label: '6. Cân bằng Thoại / Nhạc / SFX',
      score: audioScore,
      metric: plan?.needsBgm ? 'Ducking -18dB + Limiter' : 'Giữ 100% tiếng thật + Limiter',
      note: plan?.needsBgm ? 'Nhạc tự hạ êm khi có thoại + J-Cut.' : 'Tắt nhạc nền tránh lệch tông trên video có thoại.'
    }
  ];

  const frameReading = [];
  if (leadTrimSec > 0.15) {
    frameReading.push({
      t: 0,
      timeRange: `0.00s → ${leadTrimSec.toFixed(2)}s`,
      role: 'LỌC MỞ ĐẦU',
      badgeType: 'cut',
      detail: `Cắt bỏ ${leadTrimSec.toFixed(2)}s khoảng chờ mở đầu trước tiếng nói đầu tiên.`,
      reason: 'Giữ tỷ lệ xem 3 giây đầu (Hook) không bị sụt bởi khoảng lặng thừa.'
    });
  }
  frameReading.push({
    t: 0.01,
    timeRange: `0.00s → ${Math.min(dur, 1.8).toFixed(2)}s`,
    role: 'HOOK MỞ MÀN',
    badgeType: 'hook',
    detail: `Hiển thị Hook "${String(plan?.hookTitle || plan?.detectedSubject || '').slice(0, 42)}" ở vùng Top-Safe 11%.`,
    reason: 'Chốt đúng chủ đề ngay khung hình 0.2s đầu tiên cho người lướt TikTok.'
  });

  scenes.slice(1, 5).forEach((scTs, idx) => {
    frameReading.push({
      t: scTs,
      timeRange: `Khung hình ${scTs.toFixed(2)}s`,
      role: `ĐỔI CẢNH #${idx + 2}`,
      badgeType: 'scene',
      detail: `FFmpeg Scene-Detect ghi nhận điểm chuyển cảnh tự nhiên tại ${scTs.toFixed(2)}s.`,
      reason: 'Dùng làm neo đồng bộ B-Roll / phụ đề theo đúng nhịp chuyển góc quay.'
    });
  });

  punches.forEach((p) => {
    const pct = Math.round((Number(p.scale) || 1.11) * 100);
    frameReading.push({
      t: Number(p.startSec) || 0,
      timeRange: `${Number(p.startSec || 0).toFixed(2)}s → ${Number(p.endSec || 0).toFixed(2)}s`,
      role: `EASE-OUT ${pct}%`,
      badgeType: 'punch',
      detail: `Đẩy zoom đường cong Cubic Ease-Out lên ${pct}% (khóa trán y=44%).`,
      reason: p.reason || 'Nhấn trọng tâm lời nói rồi hãm êm không giật khung.'
    });
  });

  brolls.forEach((b) => {
    const bStart = Number(b.startSec) || 0;
    const bEnd = bStart + (Number(b.durationSec) || 2.2);
    frameReading.push({
      t: bStart,
      timeRange: `${bStart.toFixed(2)}s → ${bEnd.toFixed(2)}s`,
      role: b.layout === 'pip_corner' ? 'B-ROLL + PiP' : 'B-CAM / B-ROLL',
      badgeType: 'broll',
      detail: `${b.topic || 'Cảnh cận chủ thể'} (J-Cut giữ tiếng gốc chảy liên tục + Ease-In-Out).`,
      reason: b.syncReason || 'Tránh đơn điệu > 3.5s, làm rõ chi tiết đang nhắc.'
    });
  });

  cuts.forEach((c) => {
    frameReading.push({
      t: Number(c.startSec) || 0,
      timeRange: `${Number(c.startSec || 0).toFixed(2)}s → ${Number(c.endSec || 0).toFixed(2)}s`,
      role: 'CẮT THỪA',
      badgeType: 'cut',
      detail: c.reason || 'Loại bỏ đoạn vấp / dư thừa trên timeline.',
      reason: 'Giữ mạch kể chuyện gãy gọn như editor cắt tay.'
    });
  });

  frameReading.sort((a, b) => a.t - b.t);

  return {
    proMetrics: {
      overallScore,
      avgResetSec,
      sceneShotCount: scenes.length,
      removedDeadSec,
      items
    },
    frameReading
  };
}

function buildFallbackBrainPlan({
  probe,
  silenceInfo,
  sceneInfo = { sceneTimes: [0], shotCount: 1 },
  isImage,
  directorMode = 'auto',
  videoTitle = '',
  photoPrompt = '',
  photoCameraMove = 'auto',
  brollNames = []
}) {
  const portrait = (probe.height || 0) >= (probe.width || 0);
  const ratio = portrait ? '9:16' : '16:9';
  const hasSpeech = Boolean(probe.hasAudio && !isImage);
  const resolvedDirector = ['review_broll', 'pip_expert', 'montage_fast'].includes(directorMode)
    ? directorMode
    : (isImage ? 'review_broll' : (hasSpeech ? 'review_broll' : 'montage_fast'));

  const cleanTitle = String(videoTitle || '').trim();
  const cleanPhotoPrompt = String(photoPrompt || '').trim();
  const effectPreset = 'warm';
  const transitionStyle = resolvedDirector === 'montage_fast' ? 'zoom' : 'fade';
  const secondaryTransition = isImage ? 'smoothleft' : 'none';
  const recommendedTransitionMood = resolvedDirector === 'montage_fast' ? 'dynamic' : (isImage ? 'balanced' : 'gentle');
  const videoEffect = 'none';
  const titleAnim = 'pop_bounce';
  const stickerBadge = 'none';
  const detectedSubject = cleanTitle || cleanPhotoPrompt.slice(0, 48) || (isImage ? 'Video dựng từ Ảnh AI' : 'Video thực tế / Bán hàng');
  const coreEntity = cleanTitle || cleanPhotoPrompt.slice(0, 64) || detectedSubject;
  // Rule: Better NO background music than mismatched synthetic BGM on live spoken videos!
  const needsBgm = !hasSpeech;
  const bgmMood = needsBgm ? 'acoustic_warm.mp3' : '';
  const needsBroll = isImage ? true : (!isImage && (probe.durationSec >= 5));
  const sb = normalizeStoryboardBeats([], [], probe, resolvedDirector, coreEntity, false, needsBroll, null);
  const hookTitle = (cleanTitle || cleanPhotoPrompt || (hasSpeech ? 'Chia Sẻ Thực Tế Đáng Chú Ý' : 'Cận Cảnh Chi Tiết Nổi Bật')).slice(0, 48);

  const builtScript = hasSpeech
    ? ''
    : (cleanPhotoPrompt
      ? cleanPhotoPrompt
      : `${hookTitle}. Từ góc nhìn chân thực này, từng đường nét và chất lượng được tái hiện sống động qua từng khung hình.`);

  const scriptParts = builtScript
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const segCount = Math.max(1, scriptParts.length || 2);
  const totalDur = Math.max(6, Number(probe.durationSec) || 10);
  const segLen = +(totalDur / segCount).toFixed(2);
  const autoSegments = hasSpeech
    ? []
    : (scriptParts.length ? scriptParts : [hookTitle, 'Khám phá trọn vẹn từng chi tiết thực tế.']).map((txt, idx) => ({
        start: +(idx * segLen).toFixed(2),
        end: +Math.min(totalDur, (idx + 1) * segLen - 0.1).toFixed(2),
        text: txt
      }));

  const resolvedMotion = isImage
    ? (photoCameraMove === 'dolly' ? 'pulse_zoom' : 'smooth_ken_burns')
    : 'none';

  const planObj = {
    category: isImage ? 'photo_to_video_ai' : 'product_sales',
    categoryLabel: isImage ? `Ảnh → Video AI (${totalDur}s)` : (hasSpeech ? 'Review / Bán Hàng Thực Tế' : 'Montage Sản Phẩm Nhịp Nhanh'),
    videoTitle: cleanTitle || hookTitle,
    detectedSubject,
    coreEntity,
    targetDurationSec: totalDur,
    isImageMode: isImage,
    confidence: 88,
    hasSpeech,
    hasExistingMusic: false,
    needsBgm,
    bgmReason: hasSpeech
      ? 'Video có giọng nói / âm thanh thật — Bộ Não ưu tiên Tắt nhạc nền để giữ tiếng sạch tự nhiên, tránh lệch tông.'
      : 'Video từ ảnh / không thoại — Chèn nhạc nền nhẹ Acoustic Warm hài hòa cùng giọng đọc AI.',
    needsBroll,
    brollReason: isImage
      ? `Dựng từ ảnh gốc (${totalDur}s) với chuyển động camera ảo + ${sb.brollBeats.length} cảnh minh họa theo yêu cầu "${detectedSubject}".`
      : (needsBroll
          ? `Video dài ${probe.durationSec}s — chèn ${sb.brollBeats.length} điểm cận cảnh đúng chủ đề "${detectedSubject}".`
          : 'Video ngắn — giữ nguyên mạch hình mượt mà.'),
    recommendedTransitionMood,
    transitionAdvice: recommendedTransitionMood === 'dynamic'
      ? 'Chuyển cảnh Zoom mượt tạo nhịp hiện đại.'
      : 'Chuyển cảnh Fade êm tự nhiên, không gây rối mắt hay lệch mạch.',
    directorMode: resolvedDirector,
    simplicityScoreBefore: isImage ? 2.0 : 3.6,
    proScoreAfter: 9.2,
    simplicityAudit: isImage
      ? 'Ảnh gốc đứng yên — Bộ Não tự động thêm chuyển động camera, kịch bản lời thoại, phụ đề & cảnh nối sống động.'
      : 'Video gốc có một góc máy liên tục — bổ sung cận cảnh đúng chủ đề, chữ hiện đại tinh gọn và giữ âm thanh thật sạch sẽ.',
    recommendedRatio: ratio,
    ratioReason: portrait
      ? 'Khung dọc tự nhiên, khuyến nghị 9:16 chuẩn TikTok & Reels.'
      : 'Khung ngang, khuyến nghị 16:9 chuẩn YouTube hoặc 9:16 nếu đăng TikTok.',
    recommendedStyle: portrait ? 'tiktok_viral' : 'cinematic_tech',
    effectPreset,
    transitionStyle,
    secondaryTransition,
    videoEffect,
    motionStyle: resolvedMotion,
    backdropTheme: 'dark_clean',
    frameStyle: 'blur_fit',
    speed: 1.0,
    subTheme: 'viral_highlight',
    titleAnim,
    stickerBadge,
    logoEndCard: false,
    effectReasoning: `Đạo Diễn ${resolvedDirector}: chuyển động Ease-Out mượt, chuyển cảnh ${transitionStyle} + J-Cut, chèn ${sb.brollBeats.length} cảnh minh họa khớp "${detectedSubject}".`,
    hookTitle,
    socialCaption: `${hookTitle} #NeuralCutAI #Editorial2026`,
    bgmMood,
    needsVoiceover: !hasSpeech,
    voiceoverReason: hasSpeech
      ? 'Video đã có âm thanh/giọng nói gốc — giữ trọn lời nói, không chèn giọng đè.'
      : 'Tự động lên kịch bản & lồng tiếng AI tiếng Việt khớp chuyển động video.',
    voiceoverScript: builtScript,
    cutSegments: [],
    segments: autoSegments,
    narrativeChapters: [
      { startSec: 0, endSec: +(totalDur * 0.35).toFixed(2), stage: 'hook', summary: hookTitle, recommendedAction: 'hold_wide', reason: 'Mở đầu giới thiệu bối cảnh' },
      { startSec: +(totalDur * 0.35).toFixed(2), endSec: +(totalDur * 0.78).toFixed(2), stage: 'closeup', summary: detectedSubject, recommendedAction: 'tracked_closeup', reason: 'Nhấn cận cảnh sản phẩm chính' },
      { startSec: +(totalDur * 0.78).toFixed(2), endSec: +totalDur.toFixed(2), stage: 'cta', summary: 'Chốt thông điệp chính', recommendedAction: 'hold_wide', reason: 'Kết câu tự nhiên' }
    ],
    variantLabels: [],
    storyboard: sb,
    reasoningSteps: [
      isImage ? `Chế độ Ảnh → Video AI (${totalDur}s, camera: ${photoCameraMove}).` : `Quét cắt cảnh tự nhiên (${sceneInfo.shotCount || 1} shot) & khóa chủ thể: "${detectedSubject}".`,
      `Đo lường âm thanh: ${hasSpeech ? 'Có giọng nói -> Tắt nhạc nền tự động & J-Cut liên mạch' : 'Tự tạo kịch bản lời đọc AI + lót nhạc nền nhẹ'}.`,
      `Áp dụng Zoom Ease-Out Cubic & ${sb.brollBeats.length} cảnh B-Cam/B-Roll khớp chủ đề.`,
      `Phụ đề viral_highlight tự né sản phẩm & Vùng An Toàn TikTok với font Be Vietnam Pro.`
    ]
  };
  const fallbackTrack = normalizeSubjectFocusTrack(null, totalDur, detectedSubject);
  planObj.subjectFocusTrack = fallbackTrack;
  planObj.samplingStats = {
    sceneCount: sceneInfo.shotCount || 1,
    candidateFramesCount: 1,
    sentFramesCount: 1,
    refinementFramesCount: 0,
    tier1Model: 'heuristic',
    tier2Model: 'heuristic'
  };
  planObj.modelTiering = {
    stage1Classifier: 'heuristic',
    stage2Planner: 'heuristic',
    tracker: 'normalized_fallback'
  };
  const audit = buildProEditorialAudit({ probe, silenceInfo, sceneInfo, plan: planObj, brollNames });
  planObj.proMetrics = audit.proMetrics;
  planObj.frameReading = audit.frameReading;
  planObj.proScoreAfter = audit.proMetrics.overallScore;
  return planObj;
}

/**
 * Picks up to maxOut best-scored frames across scenes after Stage-1 quality prefiltering.
 */
function selectStage1Candidates(candidates, maxOut = 15) {
  if (!Array.isArray(candidates) || !candidates.length) return [];
  if (candidates.length <= maxOut) return candidates;
  const byScene = new Map();
  for (const c of candidates) {
    const k = Number(c.sceneIdx) || 0;
    if (!byScene.has(k)) byScene.set(k, []);
    byScene.get(k).push(c);
  }
  const picked = [];
  for (const group of byScene.values()) {
    group.sort((a, b) => (b.qualityScore || 0) - (a.qualityScore || 0));
    picked.push(group[0]);
  }
  if (picked.length < maxOut) {
    const used = new Set(picked.map((p) => p.ts));
    const rest = candidates
      .filter((c) => !used.has(c.ts))
      .sort((a, b) => (b.qualityScore || 0) - (a.qualityScore || 0));
    for (const c of rest) {
      if (picked.length >= maxOut) break;
      picked.push(c);
    }
  }
  return picked.sort((a, b) => a.ts - b.ts).slice(0, maxOut);
}

async function enrichPlanWithHookDirector({
  planObj,
  sourceLabel,
  probe,
  candidatePool = [],
  stage1Summary = null,
  isImage = false,
  cleanTitle = '',
  videoGoal = 'auto',
  textStyle = 'auto',
  dataDir = path.join(__dirname, 'data'),
  enableHookDirector = true,
  useKnowledgeBase = true,
  adaptiveContext = null
}) {
  if (!isImage && enableHookDirector !== false) {
    try {
      const hd = await generateHookDirectorPlan({
        probe,
        candidateFrames: candidatePool,
        coreEntity: planObj.coreEntity || '',
        detectedSubject: planObj.detectedSubject || '',
        spokenSegments: planObj.segments || [],
        userTitle: cleanTitle,
        category: planObj.category || 'general',
        videoGoal,
        textStyle,
        handProductMoments: Array.isArray(stage1Summary?.handProductMoments) ? stage1Summary.handProductMoments : [],
        productVariants: Array.isArray(stage1Summary?.productVariants) ? stage1Summary.productVariants : [],
        subjectTrack: planObj.subjectFocusTrack || [],
        dataDir
      });
      planObj.hookDirector = hd;
      planObj.hookLeadDirective = buildHookRenderDirective(hd.selectedHook, probe.durationSec);
      if (!cleanTitle && hd.selectedHook && !hd.fallbackUsed && hd.selectedHook.hookText) {
        planObj.hookTitle = hd.selectedHook.hookText;
      }
    } catch (_) {
      planObj.hookDirector = null;
      planObj.hookLeadDirective = buildHookRenderDirective(null, probe.durationSec);
    }
  } else {
    planObj.hookDirector = null;
    planObj.hookLeadDirective = buildHookRenderDirective(null, probe.durationSec);
  }

  try {
    planObj.adaptiveKnowledge = useKnowledgeBase !== false
      ? (adaptiveContext || retrieveAdaptiveKnowledge({
          category: planObj.category || 'general',
          subject: planObj.detectedSubject || '',
          coreEntity: planObj.coreEntity || cleanTitle || '',
          videoGoal,
          hasSpeech: Boolean(planObj.hasSpeech),
          dataDir
        }))
      : { enabled: false, explanation: 'Đã tắt chế độ truy xuất Kho Kỹ Năng (Adaptive KB).' };
  } catch (_) {
    planObj.adaptiveKnowledge = null;
  }

  planObj.timestampedEditPlan = {
    planId: `EDITPLAN_${Date.now()}`,
    createdAt: new Date().toISOString(),
    source: sourceLabel,
    subject: planObj.coreEntity || planObj.detectedSubject || '',
    durationSec: probe?.durationSec || 0,
    recommendedRatio: planObj.recommendedRatio,
    textStyle: planObj.hookDirector?.textDirector?.activeTextStyle?.id || textStyle || 'review',
    subTheme: planObj.subTheme,
    selectedHookId: planObj.hookDirector?.selectedHookId || 'natural_original',
    hookLeadDirective: planObj.hookLeadDirective,
    adaptiveKnowledgeDomain: planObj.adaptiveKnowledge?.domainId || '',
    verifiedSkillsApplied: (planObj.adaptiveKnowledge?.verifiedSkillsUsed || []).map((s) => s.skillKey),
    narrativeChapters: planObj.narrativeChapters || [],
    storyboard: planObj.storyboard || {}
  };
  return planObj;
}

/**
 * Multimodal AI Brain Director: two-stage dense sampling (Flash-Lite filter + Flash Planner),
 * object/face/product tracking, product reference frame capture, and CapCut Storyboard planning.
 */
async function measureAndPlanWithBrain({
  inputPath,
  workDir,
  bgmDir = '',
  directorMode = 'auto',
  brollNames = [],
  videoTitle = '',
  videoGoal = 'auto',
  brollPolicy = 'allow_ai_stock',
  textStyle = 'auto',
  dataDir = path.join(__dirname, 'data'),
  enableHookDirector = true,
  useKnowledgeBase = true,
  photoPrompt = '',
  photoDurationSec = 10,
  photoCameraMove = 'auto'
}) {
  if (!fs.existsSync(workDir)) fs.mkdirSync(workDir, { recursive: true });
  const isImage = /\.(png|jpe?g|webp)$/i.test(inputPath);
  const cleanTitle = String(videoTitle || '').trim();
  const cleanPhotoPrompt = String(photoPrompt || '').trim();
  const targetImgDur = Math.max(6, Math.min(25, Number(photoDurationSec) || 10));

  let probe;
  if (isImage) {
    probe = await probeVideo(inputPath);
    probe.durationSec = targetImgDur;
    probe.hasAudio = false;
  } else {
    probe = await probeVideo(inputPath);
  }

  const silenceInfo = !isImage && probe.hasAudio
    ? await detectKeepSegments(inputPath, { probe })
    : { keepSegments: [{ start: 0, end: probe.durationSec || 6 }], silenceCount: 0, removedSec: 0 };

  const sceneInfo = !isImage
    ? await detectSceneBoundaries(inputPath, { probe })
    : { sceneTimes: [0], shotCount: 1 };

  const denseResult = await extractDenseCandidateFrames(inputPath, path.join(workDir, 'dense_frames'), {
    probe,
    sceneInfo,
    maxCandidates: 26
  });
  let candidatePool = denseResult.candidates && denseResult.candidates.length
    ? denseResult.candidates
    : (await extractVideoKeyframes(inputPath, workDir, 10, sceneInfo.sceneTimes)).map((p, i) => ({
        path: p,
        ts: +(i * Math.max(0.5, (probe.durationSec || 6) / 10)).toFixed(2),
        sceneIdx: i,
        qualityScore: 0.8
      }));

  let mp3Path = '';
  if (!isImage && probe.hasAudio) {
    mp3Path = path.join(workDir, 'brain_audio.mp3');
    try {
      await extractAudioMp3(inputPath, mp3Path);
    } catch (_) {
      mp3Path = '';
    }
  }

  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    const fb = buildFallbackBrainPlan({
      probe,
      silenceInfo,
      sceneInfo,
      isImage,
      directorMode,
      videoTitle: cleanTitle,
      photoPrompt: cleanPhotoPrompt,
      photoCameraMove,
      brollNames
    });
    fb.videoGoal = videoGoal;
    fb.brollPolicy = brollPolicy;
    fb.productRefFramePath = candidatePool[0]?.path || '';
    fb.samplingStats.candidateFramesCount = candidatePool.length;
    return { probe, silenceInfo, sceneInfo, plan: fb, source: 'heuristic_no_key' };
  }

  const ai = new GoogleGenAI({ apiKey });

  // STAGE 1 (Tier 1: Flash-Lite): Screen dense frames -> identify scene roles, uncertain segments,
  // rough object/face/product coordinates, and clearest product reference timestamp.
  let stage1Summary = null;
  let stage1Frames = selectStage1Candidates(candidatePool, 14);
  let refinementFrames = [];
  let productRefFramePath = stage1Frames[Math.floor(stage1Frames.length / 3)]?.path || stage1Frames[0]?.path || '';

  if (!isImage && stage1Frames.length >= 2) {
    try {
      const stage1Prompt = [
        `Nhiệm vụ Stage-1 Screening (${FLASH_LITE_MODEL}): Xem ${stage1Frames.length} khung hình trích theo từng cảnh (${sceneInfo.shotCount} cảnh, tổng ${probe.durationSec}s).`,
        cleanTitle ? `Chủ đề người dùng nhập: "${cleanTitle}".` : '',
        '1. Xác định coreEntity (đối tượng/sản phẩm chính).',
        '2. Chọn `productRefTimestamp`: mốc giây (trong danh sách timestamps) nhìn thấy rõ nét nhất sản phẩm/chủ thể chính.',
        '3. Gắn `uncertainWindows` (tối đa 3 khoảng giây cần trích thêm ảnh cận cảnh vì khung mờ/thao tác nhanh).',
        '4. Trả về `roughTracks`: vị trí đối tượng quan trọng (face/person/product) dạng tọa độ chuẩn hóa `0.0–1.0` (`cx`, `cy`, `boxW`, `boxH`).',
        '5. Trả về `handProductMoments`: những khoảnh khắc ĐẮT GIÁ tay chạm vào sản phẩm, cầm sản phẩm hoặc đưa sản phẩm lại gần camera (startSec, endSec, cx, cy, momentType: "hand_touch"|"hold_bundle"|"bring_near_cam"|"compare_side_by_side", note).',
        '6. Trả về `productVariants`: nếu video đang so sánh 2+ loại sản phẩm (vd 2 loại miến khác nhau), liệt kê tên ngắn & vị trí (label, cx, cy, startSec, endSec). Nếu chỉ có 1 sản phẩm thì trả [].',
        `Timestamps ứng với các ảnh theo thứ tự: [${stage1Frames.map((f) => `${f.ts}s`).join(', ')}].`
      ].filter(Boolean).join('\n');

      const s1Blocks = [{ type: 'text', text: stage1Prompt }];
      for (const f of stage1Frames) {
        s1Blocks.push({ type: 'image', data: fs.readFileSync(f.path).toString('base64'), mime_type: 'image/jpeg' });
      }
      const s1Schema = {
        type: 'object',
        properties: {
          coreEntity: { type: 'string' },
          productRefTimestamp: { type: 'number' },
          sceneNotes: { type: 'array', items: { type: 'string' } },
          uncertainWindows: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                startSec: { type: 'number' },
                endSec: { type: 'number' },
                reason: { type: 'string' }
              },
              required: ['startSec', 'endSec']
            }
          },
          roughTracks: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                startSec: { type: 'number' },
                endSec: { type: 'number' },
                cx: { type: 'number' },
                cy: { type: 'number' },
                boxW: { type: 'number' },
                boxH: { type: 'number' },
                targetType: { type: 'string' },
                label: { type: 'string' }
              },
              required: ['startSec', 'endSec', 'cx', 'cy', 'targetType']
            }
          },
          handProductMoments: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                startSec: { type: 'number' },
                endSec: { type: 'number' },
                cx: { type: 'number' },
                cy: { type: 'number' },
                momentType: { type: 'string' },
                note: { type: 'string' }
              },
              required: ['startSec', 'endSec', 'cx', 'cy', 'momentType']
            }
          },
          productVariants: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string' },
                cx: { type: 'number' },
                cy: { type: 'number' },
                startSec: { type: 'number' },
                endSec: { type: 'number' }
              },
              required: ['label', 'cx', 'cy']
            }
          }
        },
        required: ['coreEntity', 'productRefTimestamp', 'uncertainWindows', 'roughTracks', 'handProductMoments', 'productVariants']
      };
      const s1Res = await Promise.race([
        ai.interactions.create({
          model: FLASH_LITE_MODEL,
          input: s1Blocks,
          response_format: { type: 'text', mime_type: 'application/json', schema: s1Schema }
        }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('STAGE1_TIMEOUT')), 15000))
      ]);
      stage1Summary = parseJsonLoose(s1Res && s1Res.output_text);
    } catch (_) {
      stage1Summary = null;
    }

    if (stage1Summary) {
      const refTs = Number(stage1Summary.productRefTimestamp);
      if (Number.isFinite(refTs) && refTs >= 0) {
        const extractedRef = await extractRefinementFrames(
          inputPath,
          path.join(workDir, 'ref_product'),
          [{ startSec: Math.max(0, refTs - 0.15), endSec: Math.min(probe.durationSec || 10, refTs + 0.35), reason: 'product_ref' }],
          probe
        );
        if (extractedRef[0]?.path) productRefFramePath = extractedRef[0].path;
      }
      if (Array.isArray(stage1Summary.uncertainWindows) && stage1Summary.uncertainWindows.length > 0) {
        refinementFrames = await extractRefinementFrames(
          inputPath,
          path.join(workDir, 'refine_frames'),
          stage1Summary.uncertainWindows.slice(0, 3),
          probe
        );
      }
    }
  } else if (isImage && fs.existsSync(inputPath)) {
    productRefFramePath = stage1Frames[0]?.path || inputPath;
  }

  // Merge curated Stage-1 frames + refinement frames (cap 18 high-value frames sent to Tier-2 Planner)
  const framesWithMeta = [
    ...stage1Frames.map((f) => ({ path: f.path, ts: f.ts, tag: 'scene' })),
    ...refinementFrames.map((r) => ({ path: r.path, ts: r.ts, tag: 'refine' }))
  ].sort((a, b) => a.ts - b.ts).slice(0, 18);
  const frames = framesWithMeta.map((f) => f.path);
  const inputBlocks = [];
  const brollListText = Array.isArray(brollNames) && brollNames.length > 0
    ? `Người dùng có đính kèm ${brollNames.length} tệp minh họa riêng: ${brollNames.map((n, i) => `[${i}] ${n}`).join(', ')}. Hãy gán userAssetIndex phù hợp nếu khớp nội dung!`
    : (brollPolicy === 'authentic_only'
        ? 'CHẾ ĐỘ CHỈ DÙNG CẢNH THẬT (KHÔNG TỰ BỊA B-ROLL): Nếu người dùng không nạp tệp minh họa, chỉ gợi ý brollBeats để cắt góc cận B-Cam trực tiếp từ video gốc + chữ nhấn mạnh, không bịa ảnh ngoài!'
        : 'Người dùng chỉ nạp 1 nguồn chính: hãy viết imagePrompt tiếng Anh CỰC KỲ CHI TIẾT về chất liệu & hình dáng thực tế + searchQuery tiếng Anh chính xác!');

  const GOAL_MAP = {
    tiktok_sales: 'MỤC TIÊU: Video bán hàng / chốt đơn TikTok Shop — mở đầu đi thẳng sản phẩm, giữ giọng thật sạch sẽ, cận cảnh chân thực sản phẩm & lợi ích, không nhồi hiệu ứng rối mắt.',
    product_review: 'MỤC TIÊU: Review / Đánh giá sản phẩm thực tế — giữ độ tin cậy tự nhiên, chèn B-Roll/B-Cam ngay câu mô tả chi tiết, chữ gọn tinh tế.',
    reels_story: 'MỤC TIÊU: Reels / Vlog kể chuyện cảm xúc — nhịp cắt mượt (fade / dissolve), hạn chế rung giật, chữ hiện đại tối giản.',
    youtube_edu: 'MỤC TIÊU: Video hướng dẫn / kiến thức YouTube — nhịp nói rõ từng ý (keywordCallouts nhấn từ khóa chính), bố cục chuyên nghiệp 16:9 hoặc 9:16.',
    podcast_clip: 'MỤC TIÊU: Trích đoạn Podcast / Chuyên gia — giữ trọn câu nói, không cắt giữa từ, ưu tiên PiP góc màn hình & chữ nhấn 2 tông.',
    auto: ''
  };
  const goalRule = GOAL_MAP[videoGoal] || '';

  const titleRule = cleanTitle
    ? `TIÊU ĐỀ / CHỦ ĐỀ BẮT BUỘC DO NGƯỜI DÙNG CHỐT: "${cleanTitle}". Mọi ý tưởng, phụ đề, text callout, và ảnh minh họa B-Roll PHẢI bám sát 100% đúng đối tượng trong tiêu đề này, KHÔNG ĐƯỢC LỆCH SANG MÓN KHÁC.`
    : 'Hãy XEM KỸ khung hình và NGHE KỸ lời thoại để xác định ĐÚNG 100% tiêu đề/đối tượng chính của video (ví dụ: miến dong, phở, thời trang, mỹ phẩm...).';

  const sceneTimingInfo = !isImage
    ? `ĐO LƯỜNG KHUNG HÌNH & ÂM THANH THỰC TẾ: Phát hiện ${sceneInfo.shotCount} cảnh (mốc đổi góc tại: [${sceneInfo.sceneTimes.map((t) => `${t}s`).join(', ')}]). Khoảng có tiếng nói: [${(silenceInfo.keepSegments || []).slice(0, 8).map((s) => `${s.start}s–${s.end}s`).join(', ')}]. Hãy căn mốc cutSegments / brollBeats / punchInBeats khít theo đúng các mốc giây này để đạt nhịp chuyển hình 2.0s–3.5s/nhịp như Editor Pro!`
    : '';

  const photoDirective = isImage
    ? [
        `CHẾ ĐỘ BIẾN ẢNH THÀNH VIDEO AI (${targetImgDur} giây, chuyển động máy quay: ${photoCameraMove}):`,
        cleanPhotoPrompt
          ? `YÊU CẦU CHI TIẾT TỪ FORM NGƯỜI DÙNG: "${cleanPhotoPrompt}". Hãy thực hiện ĐÚNG KỊCH BẢN NÀY!`
          : 'Người dùng muốn biến bức ảnh đính kèm thành 1 video quảng cáo / giới thiệu chuyển động sống động, tự nhiên, đúng chủ đề.',
        `- BẮT BUỘC tự lên kịch bản chia 2-3 phân cảnh (brollBeats nối tiếp bức ảnh gốc), viết voiceoverScript tiếng Việt tự nhiên dài vừa khít ${targetImgDur}s (~${Math.round(targetImgDur * 2.3)} từ), needsVoiceover=true, và tạo segments phụ đề khớp khít từng câu!`
      ].join('\n')
    : '';

  const adaptiveCtx = (() => {
    if (useKnowledgeBase === false) return null;
    try {
      return retrieveAdaptiveKnowledge({
        category: cleanTitle || (stage1Summary && stage1Summary.coreEntity) || 'general',
        subject: (stage1Summary && stage1Summary.coreEntity) || cleanTitle || '',
        coreEntity: cleanTitle || (stage1Summary && stage1Summary.coreEntity) || '',
        videoGoal,
        hasSpeech: Boolean(silenceInfo && silenceInfo.speechFound),
        dataDir
      });
    } catch (_) {
      return null;
    }
  })();

  const prompt = [
    'Bạn là BỘ NÃO ĐẠO DIỄN CÓ LÍ TRÍ ĐỘC LẬP (Editorial TikTok/Reels 2026) — không máy móc, không lạm dụng kỹ xảo, tự cân nhắc từng giây để dựng chân thật, vừa mắt người xem.',
    goalRule,
    titleRule,
    sceneTimingInfo,
    photoDirective,
    adaptiveCtx && adaptiveCtx.verifiedSkillsUsed && adaptiveCtx.verifiedSkillsUsed.length > 0
      ? `TRI THỨC ADAPTIVE TẦNG 3 (Chỉ tham khảo kỹ năng đã xác minh, KHÔNG sao chép video cũ):\n${adaptiveCtx.promptHint}`
      : '',
    `Thông số đầu vào: ${probe.width}x${probe.height}, thời lượng mục tiêu ${probe.durationSec}s, hasAudio=${probe.hasAudio}, isImage=${isImage}. Chế độ đạo diễn yêu cầu: "${directorMode}".`,
    brollListText,
    '7 NGUYÊN TẮC TƯ DUY ĐỂ EDIT CHÂN THẬT NHƯ CON NGƯỜI:',
    '1. TỰ SUY LUẬN ĐỘC LẬP (Không rập khuôn): Tự nghe lời nói & nhìn khung hình thực tế xem video có cần hiệu ứng/B-Roll/Zoom không. Nếu giữ nguyên cảnh quay đã rất đẹp và chân thực -> giữ nguyên cảnh (`hold_wide`), không nhồi kỹ xảo.',
    '2. KHÓA CHẶT ĐỐI TƯỢNG CỐT LÕI (coreEntity) & MINH HỌA B-ROLL CHÍNH XÁC 100%:',
    '   - Trích xuất coreEntity (vd: "miến dong Việt Nam - sợi trong/xám từ tinh bột dong riềng, KHÔNG phải mì tôm vàng").',
    '   - Chỉ gợi ý ảnh B-Roll khi thực sự cần minh họa và khớp form/chất liệu sản phẩm tham chiếu. Nếu không chắc chắn ảnh ngoài giống 100% -> ưu tiên dùng `tracked_closeup` crop trực tiếp từ cảnh thật (đánh dấu isSourceCrop=true) hoặc bỏ qua B-Roll.',
    '   - Tuyệt đối KHÔNG dùng hình công nghệ/neon/trừu tượng cho video ẩm thực/bán hàng thực tế. Mỗi B-Roll đặt đúng giây lời nói nhắc tới chi tiết đó (syncReason).',
    '3. CHỦ ĐỘNG QUYẾT ĐỊNH ZOOM IN / ZOOM OUT / GIỮ CẢNH (`punchInBeats`):',
    '   - Không bao giờ phóng to thu nhỏ theo chu kỳ đều đặn vô cảm!',
    '   - Hỗ trợ `zoomType`: `"smooth_push"` (zoom in nhẹ 1.09–1.13x khi chốt ý hoặc đưa sản phẩm nhỏ ra trước máy) HOẶC `"zoom_out"` (zoom out từ 1.12x về 1.00x khi mở rộng không gian/kết cảnh).',
    '   - PHẢI DỪNG PHÓNG nếu cảnh đã quay cận, đang lia máy rung, hoặc đã cắt `tracked_closeup`.',
    '4. PHỤ ĐỀ BIÊN TẬP HIỆN ĐẠI (`segments`) & CẤM BỊA THÔNG TIN:',
    '   - Nghe kỹ audio và chép chuẩn từng câu tiếng Việt (3–6 từ/nhịp, 1.2s–2.6s).',
    '   - Mỗi segment điền `keywords` (1–2 từ khóa đắt giá ĐÃ CÓ TRONG CÂU để tô màu nhấn), `position` (`"top"` | `"middle"` | `"bottom"` — ĐẨY LÊN `"top"` NẾU TAY/SẢN PHẨM ĐANG Ở PHẦN DƯỚI KHUNG HÌNH), và `emphasisScale` (1.0 bình thường, 1.08 câu chốt/hook).',
    '   - Chọn `subTheme = "viral_highlight"` (chữ trắng viền sạch + tô vàng từ khóa, KHÔNG hộp đen dày cộm).',
    '   - TUYỆT ĐỐI KHÔNG tự bịa giá bán (vd 99k, 150k), khuyến mại, % giảm giá hoặc thông số kỹ thuật nếu người nói KHÔNG nhắc tới và người dùng KHÔNG nhập.',
    '5. NHẠC NỀN — THÀ KHÔNG CHO CÒN HƠN SAI (`needsBgm`, `hasExistingMusic`):',
    '   - Nếu video CÓ NGƯỜI NÓI / BÁN HÀNG / CHIA SẺ ĐỜI THỰC / ÂM THANH TỰ NHIÊN hoặc đã có nhạc -> ĐẶT `needsBgm = false`! Chỉ đặt `needsBgm = true` khi video câm hoặc montage thuần nhạc.',
    '6. HIỆU ỨNG & CHUYỂN CẢNH VỪA MẮT (`videoEffect`, `transitionStyle`, `recommendedTransitionMood`):',
    '   - Ưu tiên `videoEffect = "none"` (hoặc `"sharpen"` nhẹ), chuyển cảnh dịu `fade` / `smoothleft` (`recommendedTransitionMood = "gentle"`), `stickerBadge = "none"`.',
    '7. CẮT ĐOẠN THỪA THÔNG MINH (`cutSegments`) & TỶ LỆ (`recommendedRatio`):',
    '   - Chỉ đưa vào `cutSegments` đoạn thật sự thừa (setup máy đầu/cuối, vấp lặp từ, khoảng lặng chết >0.8s).',
    '8. OBJECT / HAND / PRODUCT TRACKING (`subjectFocusTrack`) & TẬN DỤNG KHOẢNH KHẮC ĐẸP:',
    '   - Tracking cả mặt, người, TAY CHẠM SẢN PHẨM và SẢN PHẨM ĐƯA GẦN CAMERA (`cx`, `cy`, `boxW`, `boxH`).',
    '9. TƯ DUY DỰNG HÌNH & SO SÁNH SẢN PHẨM (`narrativeChapters`):',
    '   - Chia video thành các chương có ý nghĩa (`stage`: `"hook"` | `"intro"` | `"features"` | `"compare_variants"` | `"hand_closeup"` | `"experience"` | `"proof"` | `"cta"`). Không ép đủ 6 phần nếu video không có.',
    '   - KHI VIDEO GIỚI THIỆU / SO SÁNH 2+ LOẠI SẢN PHẨM (vd 2 loại miến): lập kế hoạch: `hold_wide` (toàn cảnh hai loại) -> `tracked_closeup` (crop bám đúng Loại 1 + `overlayLabel="LOẠI 1: ..."`) -> `tracked_closeup` (crop bám đúng Loại 2 + `overlayLabel="LOẠI 2: ..."`) -> `hold_wide`/`zoom_out`.',
    '   - Khi có khoảnh khắc tay chạm/cầm sản phẩm đẹp từ Stage-1: gắn `recommendedAction = "tracked_closeup"` hoặc `"zoom_in"` đúng tọa độ bàn tay/sản phẩm đó!',
    stage1Summary
      ? `DỮ LIỆU STAGE-1 (${FLASH_LITE_MODEL}): coreEntity="${stage1Summary.coreEntity || ''}", productRefTimestamp=${stage1Summary.productRefTimestamp || 0}s, handMoments=${JSON.stringify((stage1Summary.handProductMoments || []).slice(0, 5))}, variants=${JSON.stringify((stage1Summary.productVariants || []).slice(0, 4))}, roughTracks=${JSON.stringify((stage1Summary.roughTracks || []).slice(0, 6))}.`
      : '',
    `Các ảnh đính kèm (${framesWithMeta.length} khung lấy mẫu theo cảnh & điểm chi tiết) tương ứng mốc: [${framesWithMeta.map((f) => `${f.ts}s(${f.tag})`).join(', ')}].`,
    'TRẢ VỀ ĐẦY ĐỦ JSON ĐÚNG SCHEMA.'
  ].filter(Boolean).join('\n');

  inputBlocks.push({ type: 'text', text: prompt });

  for (const framePath of frames) {
    inputBlocks.push({
      type: 'image',
      data: fs.readFileSync(framePath).toString('base64'),
      mime_type: 'image/jpeg'
    });
  }

  if (mp3Path && fs.existsSync(mp3Path) && fs.statSync(mp3Path).size > 256) {
    const stat = fs.statSync(mp3Path);
    if (stat.size <= 14 * 1024 * 1024) {
      inputBlocks.push({
        type: 'audio',
        data: fs.readFileSync(mp3Path).toString('base64'),
        mime_type: 'audio/mp3'
      });
    } else {
      const uploaded = await ai.files.upload({ file: mp3Path, config: { mimeType: 'audio/mp3' } });
      inputBlocks.push({ type: 'audio', uri: uploaded.uri, mime_type: uploaded.mimeType || 'audio/mp3' });
    }
  }

  const schema = {
    type: 'object',
    properties: {
      category: { type: 'string' },
      categoryLabel: { type: 'string' },
      detectedSubject: { type: 'string' },
      coreEntity: { type: 'string' },
      productRefTimestamp: { type: 'number' },
      confidence: { type: 'number' },
      directorMode: { type: 'string' },
      simplicityScoreBefore: { type: 'number' },
      proScoreAfter: { type: 'number' },
      simplicityAudit: { type: 'string' },
      hasSpeech: { type: 'boolean' },
      hasExistingMusic: { type: 'boolean' },
      needsBgm: { type: 'boolean' },
      bgmReason: { type: 'string' },
      needsBroll: { type: 'boolean' },
      brollReason: { type: 'string' },
      recommendedTransitionMood: { type: 'string' },
      transitionAdvice: { type: 'string' },
      recommendedRatio: { type: 'string' },
      ratioReason: { type: 'string' },
      recommendedStyle: { type: 'string' },
      effectPreset: { type: 'string' },
      transitionStyle: { type: 'string' },
      secondaryTransition: { type: 'string' },
      videoEffect: { type: 'string' },
      motionStyle: { type: 'string' },
      backdropTheme: { type: 'string' },
      frameStyle: { type: 'string' },
      speed: { type: 'number' },
      subTheme: { type: 'string' },
      titleAnim: { type: 'string' },
      stickerBadge: { type: 'string' },
      logoEndCard: { type: 'boolean' },
      effectReasoning: { type: 'string' },
      hookTitle: { type: 'string' },
      socialCaption: { type: 'string' },
      bgmMood: { type: 'string' },
      needsVoiceover: { type: 'boolean' },
      voiceoverReason: { type: 'string' },
      voiceoverScript: { type: 'string' },
      reasoningSteps: { type: 'array', items: { type: 'string' } },
      subjectFocusTrack: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            startSec: { type: 'number' },
            endSec: { type: 'number' },
            cx: { type: 'number' },
            cy: { type: 'number' },
            boxW: { type: 'number' },
            boxH: { type: 'number' },
            targetType: { type: 'string' },
            label: { type: 'string' }
          },
          required: ['startSec', 'endSec', 'cx', 'cy', 'targetType']
        }
      },
      narrativeChapters: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            startSec: { type: 'number' },
            endSec: { type: 'number' },
            stage: { type: 'string' },
            summary: { type: 'string' },
            recommendedAction: { type: 'string' },
            overlayLabel: { type: 'string' },
            focusCx: { type: 'number' },
            focusCy: { type: 'number' },
            subPosition: { type: 'string' },
            reason: { type: 'string' }
          },
          required: ['startSec', 'endSec', 'stage', 'recommendedAction', 'reason']
        }
      },
      cutSegments: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            startSec: { type: 'number' },
            endSec: { type: 'number' },
            reason: { type: 'string' }
          },
          required: ['startSec', 'endSec']
        }
      },
      punchInBeats: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            startSec: { type: 'number' },
            endSec: { type: 'number' },
            scale: { type: 'number' },
            zoomType: { type: 'string' },
            focusCx: { type: 'number' },
            focusCy: { type: 'number' },
            reason: { type: 'string' }
          },
          required: ['startSec', 'endSec', 'reason']
        }
      },
      brollBeats: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            startSec: { type: 'number' },
            durationSec: { type: 'number' },
            topic: { type: 'string' },
            imagePrompt: { type: 'string' },
            searchQuery: { type: 'string' },
            syncReason: { type: 'string' },
            calloutTop: { type: 'string' },
            calloutGold: { type: 'string' },
            layout: { type: 'string' },
            transitionIn: { type: 'string' },
            transitionOut: { type: 'string' },
            focusCx: { type: 'number' },
            focusCy: { type: 'number' },
            cropScale: { type: 'number' },
            isSourceCrop: { type: 'boolean' },
            variantLabel: { type: 'string' },
            userAssetIndex: { type: 'number' }
          },
          required: ['startSec', 'durationSec', 'topic', 'imagePrompt', 'searchQuery', 'layout']
        }
      },
      keywordCallouts: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            startSec: { type: 'number' },
            endSec: { type: 'number' },
            topLine: { type: 'string' },
            goldHighlight: { type: 'string' },
            sfx: { type: 'string' }
          },
          required: ['startSec', 'endSec', 'goldHighlight']
        }
      },
      segments: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            startSec: { type: 'number' },
            endSec: { type: 'number' },
            text: { type: 'string' },
            keywords: { type: 'array', items: { type: 'string' } },
            position: { type: 'string' },
            emphasisScale: { type: 'number' }
          },
          required: ['startSec', 'endSec', 'text']
        }
      }
    },
    required: [
      'category',
      'categoryLabel',
      'detectedSubject',
      'coreEntity',
      'directorMode',
      'simplicityScoreBefore',
      'proScoreAfter',
      'simplicityAudit',
      'hasSpeech',
      'needsBgm',
      'bgmReason',
      'needsBroll',
      'brollReason',
      'recommendedTransitionMood',
      'transitionAdvice',
      'recommendedRatio',
      'ratioReason',
      'effectPreset',
      'transitionStyle',
      'secondaryTransition',
      'videoEffect',
      'motionStyle',
      'titleAnim',
      'stickerBadge',
      'effectReasoning',
      'hookTitle',
      'socialCaption',
      'needsVoiceover',
      'voiceoverReason',
      'subjectFocusTrack',
      'narrativeChapters',
      'cutSegments',
      'punchInBeats',
      'brollBeats',
      'keywordCallouts',
      'segments'
    ]
  };

  const models = getStage2Models();
  for (const model of models) {
    const modelTimeoutMs = model === FLASH_PLANNER_MODEL
      ? 9500
      : (frames.length >= 10 || mp3Path ? 60000 : 32000);
    try {
      const interaction = await Promise.race([
        ai.interactions.create({
          model,
          input: inputBlocks,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema
          }
        }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('GEMINI_BRAIN_TIMEOUT')), modelTimeoutMs))
      ]);
      const parsed = parseJsonLoose(interaction && interaction.output_text);
      if (parsed && parsed.category) {
        const cleanSegs = Array.isArray(parsed.segments)
          ? parsed.segments
              .map(s => ({
                startSec: Math.max(0, Number(s.startSec) || 0),
                endSec: Math.max(0.2, Number(s.endSec) || 0),
                text: String(s.text || '').trim(),
                keywords: Array.isArray(s.keywords) ? s.keywords.map(k => String(k || '').trim()).filter(Boolean) : [],
                position: ['top', 'middle', 'bottom'].includes(String(s.position || '').toLowerCase()) ? String(s.position).toLowerCase() : '',
                emphasisScale: Number.isFinite(Number(s.emphasisScale)) ? +Math.max(0.92, Math.min(1.14, Number(s.emphasisScale))).toFixed(2) : 1.0
              }))
              .filter(s => s.text && s.endSec > s.startSec)
              .sort((a, b) => a.startSec - b.startSec)
          : [];

        const rawCuts = Array.isArray(parsed.cutSegments)
          ? parsed.cutSegments
              .map((c) => ({
                startSec: Math.max(0, Number(c.startSec) || 0),
                endSec: Math.min(probe.durationSec || 60, Number(c.endSec) || 0),
                reason: String(c.reason || '').trim()
              }))
              .filter((c) => c.endSec - c.startSec >= 0.45)
          : [];
        // Guardrail: never let AI cut out more than 40% of a video via cutSegments
        const cutSum = rawCuts.reduce((acc, c) => acc + (c.endSec - c.startSec), 0);
        const safeCutSegments = cutSum <= (probe.durationSec || 10) * 0.4 ? rawCuts : [];

        const isWideUiDemo = Number(probe.width) >= Number(probe.height) * 1.35 &&
          (parsed.category === 'finance' || /nền tảng|giao diện|bảng|biểu đồ|dashboard|trading|chart|web|app|màn hình/i.test(`${parsed.detectedSubject || ''} ${parsed.coreEntity || ''}`));
        const validRatio = isWideUiDemo
          ? '16:9'
          : (['9:16', '16:9', '1:1'].includes(parsed.recommendedRatio)
              ? parsed.recommendedRatio
              : (probe.height >= probe.width ? '9:16' : '16:9'));

        const hasSpeech = Boolean(parsed.hasSpeech);
        // Rule: Better NO background music than mismatched synthetic music over live human speech!
        const strictNeedsBgm = parsed.hasExistingMusic
          ? false
          : (hasSpeech ? false : Boolean(parsed.needsBgm));

        const allowedBgms = ['hot_trend_beat.mp3', 'cyber_ai_pulse.mp3', 'chill_education.mp3', 'acoustic_warm.mp3'];
        const bgmFile = strictNeedsBgm && allowedBgms.includes(parsed.bgmMood)
          ? parsed.bgmMood
          : (strictNeedsBgm ? 'acoustic_warm.mp3' : '');

        const chosenMode = ['review_broll', 'pip_expert', 'montage_fast'].includes(directorMode)
          ? directorMode
          : (['review_broll', 'pip_expert', 'montage_fast'].includes(parsed.directorMode) ? parsed.directorMode : 'review_broll');

        const finalSubject = cleanTitle || parsed.detectedSubject || (isImage ? 'Video dựng từ Ảnh AI' : 'Nội dung video');
        const finalEntity = String(parsed.coreEntity || cleanTitle || parsed.detectedSubject || '').trim();
        const rawTrack = Array.isArray(parsed.subjectFocusTrack) && parsed.subjectFocusTrack.length > 0
          ? parsed.subjectFocusTrack
          : (stage1Summary && Array.isArray(stage1Summary.roughTracks) ? stage1Summary.roughTracks : []);
        const normalizedTrack = normalizeSubjectFocusTrack(rawTrack, probe.durationSec || 10, finalEntity || finalSubject);

        const s2RefTs = Number(parsed.productRefTimestamp);
        if (!isImage && Number.isFinite(s2RefTs) && s2RefTs >= 0 && Math.abs(s2RefTs - (Number(stage1Summary?.productRefTimestamp) || -99)) > 1.2) {
          try {
            const betterRef = await extractRefinementFrames(
              inputPath,
              path.join(workDir, 'ref_product_s2'),
              [{ startSec: Math.max(0, s2RefTs - 0.15), endSec: Math.min(probe.durationSec || 10, s2RefTs + 0.35), reason: 's2_ref' }],
              probe
            );
            if (betterRef[0]?.path) productRefFramePath = betterRef[0].path;
          } catch (_) {}
        }

        const durSec = Math.max(3.5, Number(probe.durationSec) || 10);
        const cleanChapters = Array.isArray(parsed.narrativeChapters)
          ? parsed.narrativeChapters
              .map((ch) => {
                const st = Math.max(0, Math.min(durSec - 0.5, Number(ch.startSec) || 0));
                const en = Math.min(durSec, Math.max(st + 0.5, Number(ch.endSec) || st + 2.5));
                const tr = resolveFocusAtTime(normalizedTrack, (st + en) * 0.5);
                return {
                  startSec: +st.toFixed(2),
                  endSec: +en.toFixed(2),
                  stage: String(ch.stage || 'feature').trim(),
                  summary: String(ch.summary || '').trim(),
                  recommendedAction: String(ch.recommendedAction || 'hold_wide').trim(),
                  overlayLabel: String(ch.overlayLabel || '').trim(),
                  focusCx: Number.isFinite(Number(ch.focusCx)) ? +Math.max(0.15, Math.min(0.85, Number(ch.focusCx))).toFixed(3) : tr.cx,
                  focusCy: Number.isFinite(Number(ch.focusCy)) ? +Math.max(0.15, Math.min(0.85, Number(ch.focusCy))).toFixed(3) : tr.cy,
                  subPosition: ['top', 'middle', 'bottom'].includes(String(ch.subPosition || '').toLowerCase()) ? String(ch.subPosition).toLowerCase() : '',
                  reason: String(ch.reason || '').trim()
                };
              })
              .filter((c) => c.endSec > c.startSec)
              .sort((a, b) => a.startSec - b.startSec)
          : [];

        const rawBeatsMerged = Array.isArray(parsed.brollBeats) ? parsed.brollBeats.map((b) => ({ ...b })) : [];
        const rawPunchesMerged = Array.isArray(parsed.punchInBeats) ? parsed.punchInBeats.map((p) => ({ ...p })) : [];

        for (const ch of cleanChapters) {
          if (ch.recommendedAction === 'tracked_closeup' && ch.startSec >= 1.2 && ch.endSec - ch.startSec >= 1.3) {
            const overlaps = rawBeatsMerged.some((b) => ch.startSec < Number(b.startSec) + (Number(b.durationSec) || 2) + 0.8 && ch.endSec > Number(b.startSec) - 0.8);
            if (!overlaps) {
              rawBeatsMerged.push({
                startSec: ch.startSec,
                durationSec: Math.min(3.2, +(ch.endSec - ch.startSec).toFixed(2)),
                topic: ch.overlayLabel || ch.summary || `Cận cảnh ${finalSubject}`,
                imagePrompt: `${finalEntity || finalSubject} authentic close-up`,
                searchQuery: finalEntity || finalSubject,
                syncReason: ch.reason || 'Cận cảnh crop bám theo thao tác tay/sản phẩm',
                layout: chosenMode === 'pip_expert' ? 'pip_corner' : 'fullscreen',
                transitionIn: 'fade',
                transitionOut: 'fade',
                focusCx: ch.focusCx,
                focusCy: ch.focusCy,
                cropScale: 0.58,
                isSourceCrop: true,
                variantLabel: ch.overlayLabel || ''
              });
            }
          } else if ((ch.recommendedAction === 'zoom_in' || ch.recommendedAction === 'zoom_out') && ch.startSec >= 1.0 && ch.endSec - ch.startSec >= 1.5) {
            const overlaps = rawPunchesMerged.some((p) => ch.startSec < Number(p.endSec) + 1.0 && ch.endSec > Number(p.startSec) - 1.0);
            if (!overlaps) {
              rawPunchesMerged.push({
                startSec: ch.startSec,
                endSec: Math.min(ch.endSec, +(ch.startSec + 2.8).toFixed(2)),
                scale: 1.11,
                zoomType: ch.recommendedAction === 'zoom_out' ? 'zoom_out' : 'smooth_push',
                focusCx: ch.focusCx,
                focusCy: ch.focusCy,
                reason: ch.reason || 'Điểm nhấn máy quay theo mạch truyện'
              });
            }
          }
        }

        const variantLabels = [];
        cleanChapters.forEach((ch, idx) => {
          if (ch.overlayLabel) {
            variantLabels.push({
              startSec: ch.startSec,
              endSec: ch.endSec,
              label: ch.overlayLabel.slice(0, 34),
              side: idx % 2 === 0 ? 'top_left' : 'top_right'
            });
          }
        });

        const needsBroll = isImage ? true : (parsed.needsBroll !== false);
        const sb = normalizeStoryboardBeats(
          rawBeatsMerged,
          parsed.keywordCallouts,
          probe,
          chosenMode,
          finalEntity || finalSubject,
          false,
          needsBroll,
          rawPunchesMerged,
          normalizedTrack
        );
        sb.brollBeats.forEach((b, idx) => {
          if (b.variantLabel && !variantLabels.some((v) => Math.abs(v.startSec - b.startSec) < 0.8)) {
            variantLabels.push({
              startSec: b.startSec,
              endSec: +(b.startSec + b.durationSec).toFixed(2),
              label: b.variantLabel.slice(0, 34),
              side: idx % 2 === 0 ? 'top_left' : 'top_right'
            });
          }
        });

        // Enforce clean, tasteful effects/transitions (never glitch/vhs/camera_shake on normal spoken/food/sales videos)
        const rawVfx = String(parsed.videoEffect || 'none');
        const safeVfx = (chosenMode !== 'montage_fast' && ['glitch', 'rgb_split', 'vhs', 'camera_shake', 'blur'].includes(rawVfx))
          ? 'none'
          : rawVfx;
        const rawTrans = String(parsed.transitionStyle || 'fade');
        const safeTrans = (chosenMode !== 'montage_fast' && ['glitch', 'spin', '3d_flip'].includes(rawTrans))
          ? 'fade'
          : rawTrans;
        const transMood = ['gentle', 'balanced', 'dynamic'].includes(parsed.recommendedTransitionMood)
          ? parsed.recommendedTransitionMood
          : (chosenMode === 'montage_fast' ? 'dynamic' : 'gentle');

        const resolvedSpeed = hasSpeech
          ? 1.0
          : Math.min(1.16, Math.max(0.92, Number(parsed.speed) || 1.03));

        const resolvedVoScript = String(parsed.voiceoverScript || cleanPhotoPrompt || cleanTitle || '').trim();

        const geminiPlan = {
          category: parsed.category,
          categoryLabel: isImage ? `Ảnh → Video AI (${probe.durationSec}s)` : (parsed.categoryLabel || parsed.category),
          videoTitle: cleanTitle || parsed.hookTitle || finalSubject,
          detectedSubject: finalSubject,
          coreEntity: finalEntity,
          targetDurationSec: probe.durationSec,
          isImageMode: isImage,
          confidence: Math.min(99, Math.max(60, Math.round(Number(parsed.confidence) || 92))),
          directorMode: chosenMode,
          simplicityScoreBefore: Math.min(7, Math.max(1.5, Number(parsed.simplicityScoreBefore) || 3.5)),
          proScoreAfter: Math.min(9.9, Math.max(8.2, Number(parsed.proScoreAfter) || 9.2)),
          simplicityAudit: String(parsed.simplicityAudit || 'Video gốc thiếu cảnh minh họa đúng nội dung & điểm nhấn tinh gọn.').trim(),
          hasSpeech,
          hasExistingMusic: Boolean(parsed.hasExistingMusic),
          needsBgm: strictNeedsBgm,
          bgmReason: strictNeedsBgm
            ? String(parsed.bgmReason || 'Video không thoại — chèn nhạc nền nhẹ giúp giữ nhịp xem.').trim()
            : (String(parsed.bgmReason || '').trim() || 'Video đã có giọng nói / âm thanh tự nhiên — Tắt nhạc nền để giữ tiếng nói sạch, không bị lệch tông.'),
          needsBroll,
          brollReason: String(parsed.brollReason || '').trim(),
          recommendedTransitionMood: transMood,
          transitionAdvice: String(parsed.transitionAdvice || '').trim(),
          recommendedRatio: validRatio,
          ratioReason: parsed.ratioReason || '',
          recommendedStyle: parsed.recommendedStyle || 'tiktok_viral',
          effectPreset: parsed.effectPreset || 'warm',
          transitionStyle: safeTrans,
          secondaryTransition: parsed.secondaryTransition === safeTrans ? 'none' : (parsed.secondaryTransition || 'none'),
          videoEffect: safeVfx,
          motionStyle: isImage ? (photoCameraMove === 'dolly' ? 'pulse_zoom' : 'smooth_ken_burns') : 'none',
          backdropTheme: parsed.backdropTheme || 'dark_clean',
          frameStyle: isWideUiDemo ? 'blur_fit' : (parsed.frameStyle || 'blur_fit'),
          speed: resolvedSpeed,
          subTheme: parsed.subTheme && parsed.subTheme !== 'boxed_dark' ? parsed.subTheme : 'viral_highlight',
          titleAnim: parsed.titleAnim || 'pop_bounce',
          stickerBadge: 'none',
          logoEndCard: Boolean(parsed.logoEndCard && chosenMode === 'montage_fast'),
          effectReasoning: String(parsed.effectReasoning || '').trim(),
          hookTitle: cleanTitle ? cleanTitle.slice(0, 48) : String(parsed.hookTitle || '').trim(),
          socialCaption: String(parsed.socialCaption || '').trim(),
          bgmMood: (bgmFile && bgmDir && fs.existsSync(path.join(bgmDir, bgmFile))) ? bgmFile : '',
          needsVoiceover: isImage ? Boolean(resolvedVoScript) : Boolean(parsed.needsVoiceover && !hasSpeech),
          voiceoverReason: String(parsed.voiceoverReason || '').trim(),
          voiceoverScript: resolvedVoScript,
          reasoningSteps: Array.isArray(parsed.reasoningSteps) ? parsed.reasoningSteps : [],
          subjectFocusTrack: normalizedTrack,
          narrativeChapters: cleanChapters,
          variantLabels,
          productRefFramePath,
          samplingStats: {
            sceneCount: sceneInfo.shotCount || 1,
            candidateFramesCount: candidatePool.length,
            sentFramesCount: frames.length,
            refinementFramesCount: refinementFrames.length,
            tier1Model: stage1Summary ? FLASH_LITE_MODEL : 'signalstats_only',
            tier2Model: model
          },
          modelTiering: {
            stage1Classifier: stage1Summary ? FLASH_LITE_MODEL : 'ffmpeg_signalstats',
            stage2Planner: model,
            tracker: `vision_object_tracking (${normalizedTrack.length} spans)`
          },
          cutSegments: safeCutSegments,
          segments: cleanSegs,
          storyboard: sb
        };
        const audit = buildProEditorialAudit({ probe, silenceInfo, sceneInfo, plan: geminiPlan, brollNames });
        geminiPlan.proMetrics = audit.proMetrics;
        geminiPlan.frameReading = audit.frameReading;
        geminiPlan.proScoreAfter = audit.proMetrics.overallScore;
        geminiPlan.videoGoal = videoGoal;
        geminiPlan.brollPolicy = brollPolicy;

        await enrichPlanWithHookDirector({
          planObj: geminiPlan,
          sourceLabel: `gemini:${model}`,
          probe,
          candidatePool,
          stage1Summary,
          isImage,
          cleanTitle,
          videoGoal,
          textStyle,
          dataDir,
          enableHookDirector,
          useKnowledgeBase
        });

        return {
          probe,
          silenceInfo,
          sceneInfo,
          source: `gemini:${model}`,
          plan: geminiPlan
        };
      }
    } catch (_) {
      if (model === FLASH_PLANNER_MODEL) markFlashPlannerDown();
    }
  }

  const fbPlan = buildFallbackBrainPlan({
    probe,
    silenceInfo,
    sceneInfo,
    isImage,
    directorMode,
    videoTitle: cleanTitle,
    photoPrompt: cleanPhotoPrompt,
    photoCameraMove,
    brollNames
  });
  fbPlan.videoGoal = videoGoal;
  fbPlan.brollPolicy = brollPolicy;
  fbPlan.productRefFramePath = productRefFramePath;
  fbPlan.samplingStats.candidateFramesCount = candidatePool.length;
  fbPlan.samplingStats.sentFramesCount = frames.length;
  await enrichPlanWithHookDirector({
    planObj: fbPlan,
    sourceLabel: 'heuristic_fallback',
    probe,
    candidatePool,
    stage1Summary,
    isImage,
    cleanTitle,
    videoGoal,
    textStyle,
    dataDir,
    enableHookDirector,
    useKnowledgeBase
  });
  return {
    probe,
    silenceInfo,
    sceneInfo,
    source: 'heuristic_fallback',
    plan: fbPlan
  };
}

/**
 * Extracts reusable Editing DNA (Director Mode, Transitions, Color, Effects) from a TikTok reference video.
 */
async function analyzeReferenceStyle({ inputPath, workDir }) {
  if (!fs.existsSync(workDir)) fs.mkdirSync(workDir, { recursive: true });
  const probe = await probeVideo(inputPath);
  const frames = await extractVideoKeyframes(inputPath, workDir, 5);
  const apiKey = getGeminiApiKey();

  const fallbackDna = {
    styleName: 'TikTok Pro Reference',
    directorMode: probe.durationSec < 40 ? 'montage_fast' : 'review_broll',
    transitionStyle: 'whip_pan',
    secondaryTransition: 'zoom',
    videoEffect: 'sharpen',
    effectPreset: 'commercial',
    titleAnim: 'pop_bounce',
    stickerBadge: 'hot_trend',
    logoEndCard: true,
    summary: `Học công thức dựng nhịp nhanh từ video mẫu (${probe.width}x${probe.height}, ${probe.durationSec}s): chuyển cảnh Whip Pan + Zoom, màu Commercial & hiệu ứng âm thanh SFX.`
  };

  if (!apiKey) return fallbackDna;

  try {
    const ai = new GoogleGenAI({ apiKey });
    const inputBlocks = [
      {
        type: 'text',
        text: [
          'Bạn là chuyên gia phân tích phong cách dựng video TikTok (Style Cloning).',
          `Từ ${frames.length} khung hình trích từ video mẫu (${probe.width}x${probe.height}, ${probe.durationSec}s), hãy rút trích bộ thông số DNA dựng phim:`,
          '- directorMode: "review_broll" | "pip_expert" | "montage_fast"',
          '- transitionStyle: "fade"|"zoom"|"motion_blur"|"glitch"|"whip_pan"|"light_leak"|"wipe_slide"|"mask_transition"|"match_cut"',
          '- secondaryTransition: "none"|"match_cut"|"zoom"|"white_flash"',
          '- videoEffect: "none"|"speed_ramp"|"camera_shake"|"lens_flare"|"film_grain"|"rgb_split"|"glow_bloom"|"sharpen"',
          '- effectPreset: "cinematic"|"warm"|"cool"|"vintage"|"film"|"documentary"|"luxury"|"commercial"',
          '- titleAnim: "pop_bounce"|"slide_up"|"fade_smooth"',
          '- stickerBadge: "none"|"hot_trend"|"best_seller"|"new_drop"|"sale_deal"|"rec_dot"',
          '- logoEndCard: boolean',
          '- styleName: tên phong cách ngắn gọn bằng tiếng Việt',
          '- summary: tóm tắt 1-2 câu bằng tiếng Việt về công thức đã học từ video mẫu.'
        ].join('\n')
      },
      ...frames.map((fp) => ({
        type: 'image',
        data: fs.readFileSync(fp).toString('base64'),
        mime_type: 'image/jpeg'
      }))
    ];
    const r = await Promise.race([
      ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        input: inputBlocks,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              styleName: { type: 'string' },
              directorMode: { type: 'string' },
              transitionStyle: { type: 'string' },
              secondaryTransition: { type: 'string' },
              videoEffect: { type: 'string' },
              effectPreset: { type: 'string' },
              titleAnim: { type: 'string' },
              stickerBadge: { type: 'string' },
              logoEndCard: { type: 'boolean' },
              summary: { type: 'string' }
            },
            required: ['styleName', 'directorMode', 'transitionStyle', 'effectPreset', 'summary']
          }
        }
      }),
      new Promise((_, rej) => setTimeout(() => rej(new Error('GEMINI_CLONE_TIMEOUT')), 15000))
    ]);
    const parsed = parseJsonLoose(r && r.output_text);
    if (parsed && parsed.directorMode) return { ...fallbackDna, ...parsed };
  } catch (_) {}

  return fallbackDna;
}

module.exports = {
  FLASH_LITE_MODEL,
  FLASH_PLANNER_MODEL,
  isFlashPlannerBlocked,
  markFlashPlannerDown,
  getStage2Models,
  ensureBuiltInBgms,
  extractVideoKeyframes,
  normalizeSubjectFocusTrack,
  resolveFocusAtTime,
  synthesizeVietnameseVoiceover,
  measureAndPlanWithBrain,
  analyzeReferenceStyle
};
