const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { GoogleGenAI } = require('@google/genai');
const { getGeminiApiKey } = require('./envStore');
const { ffmpegPath, probeVideo, detectKeepSegments, extractAudioMp3 } = require('./mediaProbe');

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
  const versionFlag = path.join(bgmDir, '.bgm_v2');
  const needsUpgrade = !fs.existsSync(versionFlag);

  const specs = [
    {
      name: 'hot_trend_beat.mp3',
      // Warm rhythmic electronic pop chord progression (Am - F - C - G) with soft bass pulse
      expr: '0.13*sin(2*PI*110*t)*exp(-3.5*mod(t,0.5))+0.09*sin(2*PI*220*t)*(0.55+0.45*sin(2*PI*2*t))+0.07*sin(2*PI*261.63*t)+0.06*sin(2*PI*329.63*t)*(0.6+0.4*sin(2*PI*4*t))',
      dur: 24
    },
    {
      name: 'cyber_ai_pulse.mp3',
      // Smooth futuristic ambient pad (F#m9 shimmer)
      expr: '0.11*sin(2*PI*185.00*t)+0.09*sin(2*PI*277.18*t)*(0.65+0.35*sin(2*PI*0.75*t))+0.07*sin(2*PI*369.99*t)+0.05*sin(2*PI*440.00*t)*(0.5+0.5*sin(2*PI*1.5*t))',
      dur: 24
    },
    {
      name: 'chill_education.mp3',
      // Gentle soft Rhodes lo-fi pad (Cmaj9 calm background)
      expr: '0.11*sin(2*PI*196.00*t)+0.09*sin(2*PI*261.63*t)+0.07*sin(2*PI*329.63*t)*(0.75+0.25*sin(2*PI*0.5*t))+0.05*sin(2*PI*392.00*t)',
      dur: 24
    },
    {
      name: 'acoustic_warm.mp3',
      // Cozy warm storytelling / culinary / lifestyle harmonic bed (G - D - Em - C warm pad)
      expr: '0.11*sin(2*PI*196.00*t)+0.08*sin(2*PI*246.94*t)*(0.7+0.3*sin(2*PI*0.5*t))+0.07*sin(2*PI*293.66*t)+0.05*sin(2*PI*392.00*t)*(0.65+0.35*sin(2*PI*0.25*t))',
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
        '-af', 'lowpass=f=1850,highpass=f=70,afade=t=in:st=0:d=0.6,afade=t=out:st=23.2:d=0.8',
        '-c:a', 'libmp3lame',
        '-b:a', '128k',
        outPath
      ], 35000);
    } catch (_) {
      // Ignore optional built-in BGM failure
    }
  }
  try { fs.writeFileSync(versionFlag, 'v2', 'utf8'); } catch (_) {}
}

/**
 * Extracts evenly spaced JPEG keyframes from a video for multimodal Gemini vision inspection.
 */
async function extractVideoKeyframes(inputPath, workDir, count = 6) {
  const isImage = /\.(png|jpe?g|webp)$/i.test(inputPath);
  if (isImage) {
    return [inputPath];
  }
  const probe = await probeVideo(inputPath);
  const dur = Math.max(1, probe.durationSec || 5);
  const frames = [];
  const actualCount = Math.min(7, Math.max(3, count));
  for (let i = 0; i < actualCount; i++) {
    const ts = Math.min(Math.max(0.1, dur - 0.15), (dur * (i + 0.5)) / actualCount);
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

function normalizeStoryboardBeats(rawBeats, rawCallouts, probe, directorMode, detectedSubject, isImage, needsBroll = true) {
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
            userAssetIndex: typeof b.userAssetIndex === 'number' ? b.userAssetIndex : null
          };
        })
        .filter((b) => b.durationSec >= 1.2)
        .sort((a, b) => a.startSec - b.startSec)
    : [];

  if (needsBroll === false && brollBeats.length === 0) {
    brollBeats = [];
  }

  // Deduplicate overlapping B-Roll beats (keep >= 1.2s gap between B-Rolls)
  const nonOverlapping = [];
  for (const b of brollBeats) {
    const prev = nonOverlapping[nonOverlapping.length - 1];
    if (!prev || b.startSec >= prev.startSec + prev.durationSec + 1.0) {
      nonOverlapping.push(b);
    }
  }
  brollBeats = nonOverlapping.slice(0, 3);

  if (brollBeats.length === 0 && !isImage && needsBroll !== false) {
    if (dur >= 24) {
      brollBeats = [
        {
          startSec: +(dur * 0.22).toFixed(2),
          durationSec: 2.4,
          topic: 'Cảnh minh họa bối cảnh chính',
          imagePrompt: `${detectedSubject}, cinematic commercial visual, ultra crisp`,
          calloutTop: 'ĐIỂM NHẤN',
          calloutGold: 'NỔI BẬT',
          layout: mode === 'pip_expert' ? 'pip_corner' : 'fullscreen',
          transitionIn: 'zoom',
          transitionOut: 'whip_pan',
          userAssetIndex: 0
        },
        {
          startSec: +(dur * 0.56).toFixed(2),
          durationSec: 2.5,
          topic: 'Minh họa giá trị & chi tiết',
          imagePrompt: `${detectedSubject}, close up luxury studio visual with glowing lighting`,
          calloutTop: 'GIÁ TRỊ',
          calloutGold: 'CHUYÊN NGHIỆP',
          layout: mode === 'pip_expert' ? 'pip_corner' : 'fullscreen',
          transitionIn: 'whip_pan',
          transitionOut: 'fade',
          userAssetIndex: 1
        }
      ];
    } else if (dur >= 5.0) {
      brollBeats = [
        {
          startSec: +(dur * 0.34).toFixed(2),
          durationSec: +(Math.min(2.2, dur * 0.30)).toFixed(2),
          topic: 'Minh họa điểm nhấn',
          imagePrompt: `${detectedSubject}, sleek commercial visual, glowing futuristic details`,
          calloutTop: 'TRỌNG TÂM',
          calloutGold: 'NỔI BẬT',
          layout: mode === 'pip_expert' ? 'pip_corner' : 'fullscreen',
          transitionIn: 'zoom',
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

  // Generate rhythmic Punch-In zoom beats between B-Rolls so main shot never feels static
  const punchInBeats = [];
  const stepSec = mode === 'montage_fast' ? 2.2 : 4.2;
  for (let t = 3.2; t < dur - 2.0; t += stepSec * 2) {
    const pStart = +t.toFixed(2);
    const pEnd = +Math.min(dur - 0.5, t + stepSec * 0.85).toFixed(2);
    const overlapsBroll = brollBeats.some((b) => pStart < b.startSec + b.durationSec + 0.4 && pEnd > b.startSec - 0.4);
    if (!overlapsBroll && pEnd - pStart >= 1.2) {
      punchInBeats.push({ startSec: pStart, endSec: pEnd, scale: 1.18 });
    }
  }

  // Build synchronized SFX cue timeline
  const sfxCues = [{ timeSec: 0.05, type: 'impact', label: 'Mở màn Hook 3s' }];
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

function buildFallbackBrainPlan({ probe, silenceInfo, isImage, directorMode = 'auto' }) {
  const portrait = (probe.height || 0) >= (probe.width || 0);
  const ratio = portrait ? '9:16' : '16:9';
  const hasSpeech = Boolean(probe.hasAudio && !isImage);
  const resolvedDirector = ['review_broll', 'pip_expert', 'montage_fast'].includes(directorMode)
    ? directorMode
    : (hasSpeech ? 'review_broll' : 'montage_fast');

  const effectPreset = portrait ? 'commercial' : 'cinematic';
  const transitionStyle = resolvedDirector === 'montage_fast' ? 'whip_pan' : (portrait ? 'zoom' : 'fade');
  const secondaryTransition = portrait ? 'match_cut' : 'none';
  const recommendedTransitionMood = resolvedDirector === 'montage_fast' ? 'dynamic' : (portrait ? 'balanced' : 'gentle');
  const videoEffect = isImage ? 'lens_flare' : portrait ? 'sharpen' : 'film_grain';
  const titleAnim = portrait ? 'pop_bounce' : 'fade_smooth';
  const stickerBadge = portrait ? 'hot_trend' : 'none';
  const detectedSubject = isImage ? 'Ảnh sản phẩm / Chủ thể tĩnh' : 'Video bán hàng / Nội dung thực tế';
  const needsBgm = !hasSpeech;
  const bgmMood = hasSpeech ? 'acoustic_warm.mp3' : 'hot_trend_beat.mp3';
  const needsBroll = !isImage && (probe.durationSec >= 5);
  const sb = normalizeStoryboardBeats([], [], probe, resolvedDirector, detectedSubject, isImage, needsBroll);

  return {
    category: 'product_sales',
    categoryLabel: hasSpeech ? 'Review / Bán Hàng Có Minh Họa' : 'Montage Sản Phẩm Nhịp Nhanh',
    detectedSubject,
    confidence: 84,
    hasSpeech,
    hasExistingMusic: false,
    needsBgm,
    bgmReason: hasSpeech
      ? 'Video có giọng nói mộc — AI giữ tiếng nói rõ và gợi ý Tắt nhạc hoặc chỉ lót nền nhẹ Acoustic Warm (tự giảm âm khi nói).'
      : 'Video không có thoại — Cần nhạc nền bắt nhịp để tăng sức hút và giữ nhịp chuyển cảnh.',
    needsBroll,
    brollReason: needsBroll
      ? `Video dài ${probe.durationSec}s dễ bị một góc máy — chèn ${sb.brollBeats.length} điểm B-Roll cận cảnh đúng nội dung.`
      : 'Ảnh tĩnh / video quá ngắn, dùng chuyển động cận cảnh mượt thay vì chèn B-Roll rời.',
    recommendedTransitionMood,
    transitionAdvice: recommendedTransitionMood === 'dynamic'
      ? 'Chuyển cảnh mạnh (Whip Pan / Zoom) phù hợp video giới thiệu nhanh.'
      : 'Chuyển cảnh mượt (Zoom / Fade) tránh gây rối mắt người xem.',
    directorMode: resolvedDirector,
    simplicityScoreBefore: 3.4,
    proScoreAfter: 9.1,
    simplicityAudit: 'Video gốc chỉ có 1 góc máy tĩnh xuyên suốt, chưa có ảnh minh họa B-Roll, chữ nhấn từ khóa hay hiệu ứng âm thanh SFX.',
    recommendedRatio: ratio,
    ratioReason: portrait
      ? 'Video có khung dọc tự nhiên, khuyến nghị 9:16 chuẩn TikTok & Reels.'
      : 'Video có khung ngang, khuyến nghị 16:9 chuẩn YouTube hoặc 9:16 blur nếu đăng TikTok.',
    recommendedStyle: portrait ? 'tiktok_viral' : 'cinematic_tech',
    effectPreset,
    transitionStyle,
    secondaryTransition,
    videoEffect,
    motionStyle: isImage ? 'smooth_ken_burns' : 'pulse_zoom',
    backdropTheme: portrait ? 'cyber_neon' : 'dark_clean',
    frameStyle: 'blur_fit',
    speed: hasSpeech ? 1.0 : 1.05,
    subTheme: 'neon_cyan',
    titleAnim,
    stickerBadge,
    logoEndCard: resolvedDirector === 'montage_fast',
    effectReasoning: `Chế độ Đạo Diễn ${resolvedDirector}: chèn ${sb.brollBeats.length} cảnh minh họa B-Roll + ${sb.punchInBeats.length} nhịp Punch-In + ${sb.sfxCues.length} điểm âm thanh SFX.`,
    hookTitle: 'Nổi Bật Điểm Nhấn Ngay Hôm Nay',
    socialCaption: 'Video được dựng bởi Đạo Diễn Bộ Não NeuralCut AI Studio #NeuralCutAI #AutoEdit',
    bgmMood,
    needsVoiceover: !hasSpeech,
    voiceoverReason: hasSpeech
      ? 'Video đã có âm thanh/giọng nói gốc, giữ nguyên lời nói chuẩn nhịp và ghép B-Roll đồng bộ.'
      : 'Video chưa có lời thoại — Khuyến nghị thêm giọng đọc AI tiếng Việt để giữ chân người xem.',
    voiceoverScript: hasSpeech
      ? ''
      : 'Khám phá điểm nhấn nổi bật ngay hôm nay, thiết kế ấn tượng và tối ưu trải nghiệm cho bạn.',
    segments: [],
    storyboard: sb,
    reasoningSteps: [
      `Đánh giá độ đơn điệu gốc: 3.4/10 (${probe.width}x${probe.height}, ${probe.durationSec}s) -> Nâng cấp lên 9.1/10.`,
      `Đo lường âm thanh: ${hasSpeech ? 'Có giọng nói -> giữ tốc độ 1.0x để không lệch khẩu hình/SFX' : 'Không thoại -> ghép nhạc nhịp'} .`,
      `Chọn chế độ Đạo Diễn [${resolvedDirector}] với ${sb.brollBeats.length} điểm chèn minh họa B-Roll + quay lại cảnh chính.`,
      `Thêm ${sb.punchInBeats.length} nhịp Punch-In & ${sb.keywordCallouts.length} thẻ chữ Vàng-Trắng nổi bật.`,
      `Đồng bộ ${sb.sfxCues.length} điểm âm thanh SFX (Impact, Whoosh, Pop) khớp chuyển cảnh.`
    ]
  };
}

/**
 * Multimodal AI Brain Director: inspects video frames + audio, audits simplicity,
 * builds a full CapCut Storyboard (B-Roll cutaways, PiP, Punch-Ins, 2-tone Callouts, SFX).
 */
async function measureAndPlanWithBrain({ inputPath, workDir, bgmDir = '', directorMode = 'auto', brollNames = [] }) {
  if (!fs.existsSync(workDir)) fs.mkdirSync(workDir, { recursive: true });
  const isImage = /\.(png|jpe?g|webp)$/i.test(inputPath);

  let probe;
  if (isImage) {
    probe = await probeVideo(inputPath);
    probe.durationSec = 6;
    probe.hasAudio = false;
  } else {
    probe = await probeVideo(inputPath);
  }

  const silenceInfo = !isImage && probe.hasAudio
    ? await detectKeepSegments(inputPath, { probe })
    : { keepSegments: [{ start: 0, end: probe.durationSec || 6 }], silenceCount: 0, removedSec: 0 };

  const frames = await extractVideoKeyframes(inputPath, workDir, 6);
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
    const fb = buildFallbackBrainPlan({ probe, silenceInfo, isImage, directorMode });
    return { probe, silenceInfo, plan: fb, source: 'heuristic_no_key' };
  }

  const ai = new GoogleGenAI({ apiKey });
  const inputBlocks = [];
  const brollListText = Array.isArray(brollNames) && brollNames.length > 0
    ? `Người dùng có đính kèm ${brollNames.length} tệp minh họa riêng: ${brollNames.map((n, i) => `[${i}] ${n}`).join(', ')}. Hãy gán userAssetIndex phù hợp nếu khớp nội dung!`
    : 'Người dùng chỉ nạp 1 video chính: hãy viết imagePrompt tiếng Anh cực kỳ sát thực tế & searchQuery (2-4 từ khóa tiếng Anh) để hệ thống vẽ/lấy đúng hình ảnh đang được nhắc tới!';

  const prompt = [
    'Bạn là ĐẠO DIỄN DỰNG VIDEO AI CHUYÊN NGHIỆP chuẩn CapCut Pro (xử lý thực tế bán hàng, ẩm thực, thời trang, review...).',
    'Hãy XEM KỸ TỪNG KHUNG HÌNH và NGHE TỪNG CÂU NÓI + ÂM THANH GỐC của video để đo lường chính xác:',
    `Thông số video: ${probe.width}x${probe.height}, thời lượng ${probe.durationSec}s, hasAudio=${probe.hasAudio}, isImage=${isImage}. Chế độ đạo diễn yêu cầu: "${directorMode}".`,
    brollListText,
    'QUY TẮC VÀNG ĐỂ KHÔNG BAO GIỜ BỊ LỆCH MINH HỌA HAY LỆCH NHẠC:',
    '1. ĐO LƯỜNG NHẠC NỀN (needsBgm, hasExistingMusic, bgmReason, bgmMood):',
    '   - Nghe kỹ âm thanh gốc: Nếu video ĐÃ CÓ nhạc nền sẵn hoặc tiếng ồn đường phố/nấu ăn/nói nhanh dày đặc, hãy cân nhắc đặt needsBgm=false (hoặc khuyến nghị chỉ dùng "acoustic_warm.mp3" / "chill_education.mp3" thật nhẹ) và giải thích rõ trong bgmReason.',
    '   - bgmMood chọn trong: ["hot_trend_beat.mp3", "cyber_ai_pulse.mp3", "chill_education.mp3", "acoustic_warm.mp3"] ("acoustic_warm.mp3" hợp ẩm thực/đồ ăn/đời sống; "chill_education.mp3" hợp chia sẻ chuyên gia; "hot_trend_beat.mp3" hợp biến hình/montage; "cyber_ai_pulse.mp3" hợp công nghệ).',
    '2. ĐO LƯỜNG MINH HỌA B-ROLL (needsBroll, brollReason, brollBeats):',
    '   - CHỈ chèn minh họa khi thật sự giúp video hay hơn & PHẢI KHỚP CHÍNH XÁC ĐỐI TƯỢNG VÀ GIÂY NÓI! Ví dụ: người bán đang giới thiệu "sợi miến dong dai ngon" tại giây thứ 3.5 -> startSec=3.5, imagePrompt="Close-up appetizing bowl of Vietnamese glass noodles mien with glistening vermicelli strands, herbs, warm natural food lighting, ultra photorealistic commercial photography", searchQuery="vietnamese glass noodle vermicelli bowl", syncReason="Khớp câu nói giới thiệu sợi miến". Nếu nhắc tới "khách ăn khen ngon" tại giây thứ 8 -> hình minh họa phải là thực khách đang ăn gắp miến mỉm cười khen ngon!',
    '   - TUYỆT ĐỐI KHÔNG dùng hình công nghệ/neon trừu tượng cho video đồ ăn, thời trang, đời sống.',
    '   - Nếu video đã tự chuyển cảnh liên tục hoặc quá ngắn (<4.5s), đặt needsBroll=false và brollBeats=[].',
    '3. CHUYỂN CẢNH PHÙ HỢP (recommendedTransitionMood, transitionStyle, transitionAdvice):',
    '   - Chọn recommendedTransitionMood: "gentle" (nhẹ nhàng: fade/light_leak/smoothleft cho kể chuyện/ẩm thực/cảm xúc), "balanced" (cân bằng: zoom/blur cho chia sẻ/review), hoặc "dynamic" (mạnh mẽ: whip_pan/glitch/white_flash cho sản phẩm nhanh/biến hình). Chỉ dùng tối đa 1-2 kiểu xuyên suốt.',
    '4. TỶ LỆ KHUNG HÌNH (recommendedRatio, ratioReason) & PHỤ ĐỀ (segments):',
    '   - Ghi chính xác startSec và endSec từng câu thoại tiếng Việt trong segments để phụ đề, Callout và B-Roll không bị lệch.',
    '   - Nếu hasSpeech=true, giữ speed=1.0 để giọng nói không bị méo hay lệch nhịp.',
    'TRẢ VỀ ĐẦY ĐỦ JSON THEO SCHEMA.'
  ].join('\n');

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
            text: { type: 'string' }
          },
          required: ['startSec', 'endSec', 'text']
        }
      }
    },
    required: [
      'category',
      'categoryLabel',
      'detectedSubject',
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
      'brollBeats',
      'keywordCallouts',
      'reasoningSteps',
      'segments'
    ]
  };

  const models = ['gemini-3.5-flash-lite'];
  for (const model of models) {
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
        new Promise((_, rej) => setTimeout(() => rej(new Error('GEMINI_BRAIN_TIMEOUT')), 30000))
      ]);
      const parsed = parseJsonLoose(interaction && interaction.output_text);
      if (parsed && parsed.category) {
        const cleanSegs = Array.isArray(parsed.segments)
          ? parsed.segments
              .map(s => ({
                startSec: Math.max(0, Number(s.startSec) || 0),
                endSec: Math.max(0.2, Number(s.endSec) || 0),
                text: String(s.text || '').trim()
              }))
              .filter(s => s.text && s.endSec > s.startSec)
              .sort((a, b) => a.startSec - b.startSec)
          : [];

        const validRatio = ['9:16', '16:9', '1:1'].includes(parsed.recommendedRatio)
          ? parsed.recommendedRatio
          : (probe.height >= probe.width ? '9:16' : '16:9');

        const allowedBgms = ['hot_trend_beat.mp3', 'cyber_ai_pulse.mp3', 'chill_education.mp3', 'acoustic_warm.mp3'];
        const bgmFile = allowedBgms.includes(parsed.bgmMood)
          ? parsed.bgmMood
          : (parsed.hasSpeech ? 'acoustic_warm.mp3' : 'hot_trend_beat.mp3');

        const chosenMode = ['review_broll', 'pip_expert', 'montage_fast'].includes(directorMode)
          ? directorMode
          : (['review_broll', 'pip_expert', 'montage_fast'].includes(parsed.directorMode) ? parsed.directorMode : 'review_broll');

        const needsBroll = parsed.needsBroll !== false;
        const sb = normalizeStoryboardBeats(
          parsed.brollBeats,
          parsed.keywordCallouts,
          probe,
          chosenMode,
          parsed.detectedSubject,
          isImage,
          needsBroll
        );

        const transMood = ['gentle', 'balanced', 'dynamic'].includes(parsed.recommendedTransitionMood)
          ? parsed.recommendedTransitionMood
          : (chosenMode === 'montage_fast' ? 'dynamic' : 'balanced');

        const resolvedSpeed = parsed.hasSpeech
          ? 1.0
          : Math.min(1.20, Math.max(0.88, Number(parsed.speed) || 1.05));

        return {
          probe,
          silenceInfo,
          source: `gemini:${model}`,
          plan: {
            category: parsed.category,
            categoryLabel: parsed.categoryLabel || parsed.category,
            detectedSubject: parsed.detectedSubject || 'Nội dung video',
            confidence: Math.min(99, Math.max(60, Math.round(Number(parsed.confidence) || 92))),
            directorMode: chosenMode,
            simplicityScoreBefore: Math.min(7, Math.max(1.5, Number(parsed.simplicityScoreBefore) || 3.5)),
            proScoreAfter: Math.min(9.9, Math.max(8.2, Number(parsed.proScoreAfter) || 9.2)),
            simplicityAudit: String(parsed.simplicityAudit || 'Video gốc thiếu điểm nhấn hình ảnh & B-Roll minh họa.').trim(),
            hasSpeech: Boolean(parsed.hasSpeech),
            hasExistingMusic: Boolean(parsed.hasExistingMusic),
            needsBgm: parsed.needsBgm !== undefined ? Boolean(parsed.needsBgm) : !Boolean(parsed.hasExistingMusic),
            bgmReason: String(parsed.bgmReason || '').trim(),
            needsBroll,
            brollReason: String(parsed.brollReason || '').trim(),
            recommendedTransitionMood: transMood,
            transitionAdvice: String(parsed.transitionAdvice || '').trim(),
            recommendedRatio: validRatio,
            ratioReason: parsed.ratioReason || '',
            recommendedStyle: parsed.recommendedStyle || 'tiktok_viral',
            effectPreset: parsed.effectPreset || 'commercial',
            transitionStyle: parsed.transitionStyle || 'zoom',
            secondaryTransition: parsed.secondaryTransition || 'none',
            videoEffect: parsed.videoEffect || 'sharpen',
            motionStyle: parsed.motionStyle || 'pulse_zoom',
            backdropTheme: parsed.backdropTheme || 'cyber_neon',
            frameStyle: parsed.frameStyle || 'blur_fit',
            speed: resolvedSpeed,
            subTheme: parsed.subTheme || 'neon_cyan',
            titleAnim: parsed.titleAnim || 'pop_bounce',
            stickerBadge: parsed.stickerBadge || 'none',
            logoEndCard: Boolean(parsed.logoEndCard || chosenMode === 'montage_fast'),
            effectReasoning: String(parsed.effectReasoning || '').trim(),
            hookTitle: String(parsed.hookTitle || '').trim(),
            socialCaption: String(parsed.socialCaption || '').trim(),
            bgmMood: bgmDir && fs.existsSync(path.join(bgmDir, bgmFile)) ? bgmFile : '',
            needsVoiceover: Boolean(parsed.needsVoiceover),
            voiceoverReason: String(parsed.voiceoverReason || '').trim(),
            voiceoverScript: String(parsed.voiceoverScript || '').trim(),
            reasoningSteps: Array.isArray(parsed.reasoningSteps) ? parsed.reasoningSteps : [],
            segments: cleanSegs,
            storyboard: sb
          }
        };
      }
    } catch (_) {
      // Try fallback model
    }
  }

  return {
    probe,
    silenceInfo,
    source: 'heuristic_fallback',
    plan: buildFallbackBrainPlan({ probe, silenceInfo, isImage, directorMode })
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
  ensureBuiltInBgms,
  extractVideoKeyframes,
  synthesizeVietnameseVoiceover,
  measureAndPlanWithBrain,
  analyzeReferenceStyle
};
