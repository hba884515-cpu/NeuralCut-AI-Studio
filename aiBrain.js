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

function normalizeStoryboardBeats(rawBeats, rawCallouts, probe, directorMode, detectedSubject, isImage, needsBroll = true, rawPunches = null) {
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
    const leadTrans = mode === 'montage_fast' ? 'zoom' : 'fade';
    if (dur >= 24) {
      brollBeats = [
        {
          startSec: +(dur * 0.22).toFixed(2),
          durationSec: 2.3,
          topic: `Cận cảnh ${detectedSubject || 'sản phẩm chính'}`,
          imagePrompt: `${detectedSubject}, authentic close-up commercial food or product photography, natural lighting, crisp real texture`,
          searchQuery: detectedSubject || '',
          calloutTop: 'CẬN CẢNH',
          calloutGold: 'CHÂN THỰC',
          layout: mode === 'pip_expert' ? 'pip_corner' : 'fullscreen',
          transitionIn: leadTrans,
          transitionOut: 'fade',
          userAssetIndex: 0
        },
        {
          startSec: +(dur * 0.56).toFixed(2),
          durationSec: 2.3,
          topic: `Chi tiết chất lượng ${detectedSubject || 'thực tế'}`,
          imagePrompt: `${detectedSubject}, real hand-crafted detail view, warm natural editorial light, ultra crisp`,
          searchQuery: detectedSubject || '',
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
  if (Array.isArray(rawPunches)) {
    const cleanedPunches = rawPunches
      .filter((p) => p && String(p.zoomType || '').toLowerCase() !== 'hold')
      .map((p) => {
        const st = Math.max(1.0, Math.min(dur - 2.0, Number(p.startSec) || 0));
        const rawEnd = Number(p.endSec) || st + 2.0;
        const en = Math.min(dur - 0.8, Math.max(st + 1.5, Math.min(st + 3.2, rawEnd)));
        const sc = Math.max(1.08, Math.min(1.14, Number(p.scale) || 1.11));
        return {
          startSec: +st.toFixed(2),
          endSec: +en.toFixed(2),
          scale: +sc.toFixed(2),
          zoomType: 'smooth_push',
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
  } else if (!isImage && dur >= 12 && mode !== 'pip_expert') {
    const pStart = +(dur * 0.42).toFixed(2);
    const pEnd = +Math.min(dur - 1.0, pStart + 2.2).toFixed(2);
    const overlapsBroll = brollBeats.some((b) => pStart < b.startSec + b.durationSec + 0.6 && pEnd > b.startSec - 0.6);
    if (!overlapsBroll && pEnd - pStart >= 1.5) {
      punchInBeats.push({
        startSec: pStart,
        endSec: pEnd,
        scale: 1.10,
        zoomType: 'smooth_push',
        reason: 'Đẩy nhẹ 110% ở điểm nhấn giữa video; các đoạn còn lại giữ khung tự nhiên'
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

function buildFallbackBrainPlan({
  probe,
  silenceInfo,
  isImage,
  directorMode = 'auto',
  videoTitle = '',
  photoPrompt = '',
  photoCameraMove = 'auto'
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
  const sb = normalizeStoryboardBeats([], [], probe, resolvedDirector, coreEntity, false, needsBroll);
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

  return {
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
    subTheme: 'tiktok_gold',
    titleAnim,
    stickerBadge,
    logoEndCard: false,
    effectReasoning: `Đạo Diễn ${resolvedDirector}: chuyển động ${resolvedMotion}, chuyển cảnh ${transitionStyle}, chèn ${sb.brollBeats.length} cảnh minh họa khớp "${detectedSubject}".`,
    hookTitle,
    socialCaption: `${hookTitle} #NeuralCutAI #PhotoToVideo`,
    bgmMood,
    needsVoiceover: !hasSpeech,
    voiceoverReason: hasSpeech
      ? 'Video đã có âm thanh/giọng nói gốc — giữ trọn lời nói, không chèn giọng đè.'
      : 'Tự động lên kịch bản & lồng tiếng AI tiếng Việt khớp chuyển động video.',
    voiceoverScript: builtScript,
    cutSegments: [],
    segments: autoSegments,
    storyboard: sb,
    reasoningSteps: [
      isImage ? `Chế độ Ảnh → Video AI (${totalDur}s, camera: ${photoCameraMove}).` : `Khóa chặt chủ thể theo tiêu đề: "${detectedSubject}".`,
      `Đo lường âm thanh: ${hasSpeech ? 'Có giọng nói -> Tắt nhạc nền tự động để tránh lệch nhạc' : 'Tự tạo kịch bản lời đọc AI + lót nhạc nền nhẹ'}.`,
      `Áp dụng chuyển cảnh ${transitionStyle} & ${sb.brollBeats.length} cảnh minh họa khớp chủ đề.`,
      `Hiển thị phụ đề hiện đại Be Vietnam Pro (2026).`
    ]
  };
}

/**
 * Multimodal AI Brain Director: inspects video frames + audio, audits simplicity,
 * builds a full CapCut Storyboard (B-Roll cutaways, PiP, Punch-Ins, 2-tone Callouts, SFX).
 */
async function measureAndPlanWithBrain({
  inputPath,
  workDir,
  bgmDir = '',
  directorMode = 'auto',
  brollNames = [],
  videoTitle = '',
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
    const fb = buildFallbackBrainPlan({
      probe,
      silenceInfo,
      isImage,
      directorMode,
      videoTitle: cleanTitle,
      photoPrompt: cleanPhotoPrompt,
      photoCameraMove
    });
    return { probe, silenceInfo, plan: fb, source: 'heuristic_no_key' };
  }

  const ai = new GoogleGenAI({ apiKey });
  const inputBlocks = [];
  const brollListText = Array.isArray(brollNames) && brollNames.length > 0
    ? `Người dùng có đính kèm ${brollNames.length} tệp minh họa riêng: ${brollNames.map((n, i) => `[${i}] ${n}`).join(', ')}. Hãy gán userAssetIndex phù hợp nếu khớp nội dung!`
    : 'Người dùng chỉ nạp 1 nguồn chính: hãy viết imagePrompt tiếng Anh CỰC KỲ CHI TIẾT về chất liệu & hình dáng thực tế + searchQuery tiếng Anh chính xác!';

  const titleRule = cleanTitle
    ? `TIÊU ĐỀ / CHỦ ĐỀ BẮT BUỘC DO NGƯỜI DÙNG CHỐT: "${cleanTitle}". Mọi ý tưởng, phụ đề, text callout, và ảnh minh họa B-Roll PHẢI bám sát 100% đúng đối tượng trong tiêu đề này, KHÔNG ĐƯỢC LỆCH SANG MÓN KHÁC.`
    : 'Hãy XEM KỸ khung hình và NGHE KỸ lời thoại để xác định ĐÚNG 100% tiêu đề/đối tượng chính của video (ví dụ: miến dong, phở, thời trang, mỹ phẩm...).';

  const photoDirective = isImage
    ? [
        `CHẾ ĐỘ BIẾN ẢNH THÀNH VIDEO AI (${targetImgDur} giây, chuyển động máy quay: ${photoCameraMove}):`,
        cleanPhotoPrompt
          ? `YÊU CẦU CHI TIẾT TỪ FORM NGƯỜI DÙNG: "${cleanPhotoPrompt}". Hãy thực hiện ĐÚNG KỊCH BẢN NÀY!`
          : 'Người dùng muốn biến bức ảnh đính kèm thành 1 video quảng cáo / giới thiệu chuyển động sống động, tự nhiên, đúng chủ đề.',
        `- BẮT BUỘC tự lên kịch bản chia 2-3 phân cảnh (brollBeats nối tiếp bức ảnh gốc), viết voiceoverScript tiếng Việt tự nhiên dài vừa khít ${targetImgDur}s (~${Math.round(targetImgDur * 2.3)} từ), needsVoiceover=true, và tạo segments phụ đề khớp khít từng câu!`
      ].join('\n')
    : '';

  const prompt = [
    'Bạn là BỘ NÃO ĐẠO DIỄN CÓ LÍ TRÍ ĐỘC LẬP (Editorial TikTok/Reels 2026) — không máy móc, không lạm dụng kỹ xảo, tự cân nhắc từng giây để dựng chân thật, vừa mắt người xem.',
    titleRule,
    photoDirective,
    `Thông số đầu vào: ${probe.width}x${probe.height}, thời lượng mục tiêu ${probe.durationSec}s, hasAudio=${probe.hasAudio}, isImage=${isImage}. Chế độ đạo diễn yêu cầu: "${directorMode}".`,
    brollListText,
    '7 NGUYÊN TẮC TƯ DUY ĐỂ EDIT CHÂN THẬT NHƯ CON NGƯỜI:',
    '1. TỰ SUY LUẬN ĐỘC LẬP (Không rập khuôn): Tự nghe lời nói & nhìn khung hình thực tế xem video có cần hiệu ứng/B-Roll/Zoom không. Nếu giữ nguyên cảnh quay đã rất đẹp và chân thực -> không chèn thêm rác.',
    '2. KHÓA CHẶT ĐỐI TƯỢNG CỐT LÕI (coreEntity) & MINH HỌA B-ROLL CHÍNH XÁC 100%:',
    '   - Trích xuất coreEntity (vd: "miến dong Việt Nam - sợi trong/xám từ tinh bột dong riềng, KHÔNG phải mì tôm vàng").',
    '   - Nếu video nói về MIẾN / MIẾN DONG: imagePrompt PHẢI mô tả "translucent grey-white thin Vietnamese dong glass vermicelli strands (mien dong), natural rustic culinary photography, STRICTLY NO yellow curly instant noodles, NO ramen, NO spaghetti, NO mi tom", searchQuery="cellophane glass vermicelli noodles".',
    '   - Tuyệt đối KHÔNG dùng hình công nghệ/neon/trừu tượng cho video ẩm thực/bán hàng thực tế. Mỗi B-Roll đặt đúng giây lời nói nhắc tới chi tiết đó (syncReason).',
    '3. LÚC NÀO NÊN PHÓNG TO (Zoom-In) & LÚC NÀO PHẢI DỪNG (punchInBeats):',
    '   - Không bao giờ phóng to thu nhỏ theo chu kỳ đều đặn vô cảm!',
    '   - CHỈ đưa vào `punchInBeats` [{startSec, endSec, scale, zoomType, reason}] (scale nhẹ vừa mắt từ 1.09 đến 1.13, dài 1.6s–2.8s) tại khoảnh khắc ĐẮT GIÁ: lúc người nói chốt câu quan trọng/con số/giơ sản phẩm nhỏ ra trước máy VÀ góc quay đang đủ rộng để phóng nhẹ không mất đầu/trán.',
    '   - PHẢI DỪNG PHÓNG (trả [] hoặc ít đi) nếu cảnh đã quay cận mặt, cảnh đang lia máy rung lắc, lúc cảm xúc lắng đọng tự nhiên, hoặc ngay cạnh đoạn đã có B-Roll.',
    '4. VĂN BẢN PHỤ ĐỀ KHÍT TỪNG NHỊP GIỌNG NÓI (segments) & CHỮ HIỆN ĐẠI:',
    '   - Nghe kỹ audio và chép lại chuẩn từng câu nói tiếng Việt. Chia mỗi segment thật gọn **3 đến 6 từ** (1.2s–2.6s), `startSec` khớp đúng lúc chữ đầu vừa phát âm và `endSec` kết thúc ngay khi dứt hơi (tuyệt đối không giữ chữ cũ trùm sang khoảng lặng hoặc lệch tiếng).',
    '   - `hookTitle`: 3–6 từ tinh gọn hiện đại, đúng 100% tiêu đề. `keywordCallouts`: tối đa 2–3 cụm từ 2–4 từ nhấn đúng trọng tâm lời nói.',
    '5. NHẠC NỀN — THÀ KHÔNG CHO CÒN HƠN SAI (needsBgm, hasExistingMusic):',
    '   - Nếu video CÓ NGƯỜI NÓI / BÁN HÀNG / CHIA SẺ ĐỜI THỰC / ÂM THANH TỰ NHIÊN hoặc đã có nhạc -> ĐẶT `needsBgm = false`! Chỉ đặt `needsBgm = true` khi video câm hoặc montage thuần nhạc.',
    '6. HIỆU ỨNG & CHUYỂN CẢNH VỪA MẮT (videoEffect, transitionStyle, recommendedTransitionMood):',
    '   - Ưu tiên `videoEffect = "none"` (hoặc `"sharpen"` rất nhẹ), chuyển cảnh dịu `fade` / `smoothleft` (`recommendedTransitionMood = "gentle"`), `stickerBadge = "none"`. Cấm `glitch`, `vhs`, `rgb_split`, `camera_shake`, `blur` với video đời thực/bán hàng.',
    '7. CẮT ĐOẠN THỪA THÔNG MINH (cutSegments) & TỶ LỆ (`recommendedRatio`):',
    '   - Chỉ đưa vào `cutSegments` đoạn thật sự thừa (setup máy quay đầu/cuối, vấp lặp từ, khoảng lặng chết >0.8s). Không bao giờ cắt ngang chữ đang nói.',
    'TRẢ VỀ ĐẦY ĐỦ JSON ĐÚNG SCHEMA.'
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
      coreEntity: { type: 'string' },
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
      'cutSegments',
      'punchInBeats',
      'brollBeats',
      'keywordCallouts',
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
        new Promise((_, rej) => setTimeout(() => rej(new Error('GEMINI_BRAIN_TIMEOUT')), 32000))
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

        const validRatio = ['9:16', '16:9', '1:1'].includes(parsed.recommendedRatio)
          ? parsed.recommendedRatio
          : (probe.height >= probe.width ? '9:16' : '16:9');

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
        const needsBroll = isImage ? true : (parsed.needsBroll !== false);
        const sb = normalizeStoryboardBeats(
          parsed.brollBeats,
          parsed.keywordCallouts,
          probe,
          chosenMode,
          finalEntity || finalSubject,
          false,
          needsBroll,
          Array.isArray(parsed.punchInBeats) ? parsed.punchInBeats : []
        );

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

        return {
          probe,
          silenceInfo,
          source: `gemini:${model}`,
          plan: {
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
            frameStyle: parsed.frameStyle || 'blur_fit',
            speed: resolvedSpeed,
            subTheme: parsed.subTheme || 'tiktok_gold',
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
            cutSegments: safeCutSegments,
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
    plan: buildFallbackBrainPlan({
      probe,
      silenceInfo,
      isImage,
      directorMode,
      videoTitle: cleanTitle,
      photoPrompt: cleanPhotoPrompt,
      photoCameraMove
    })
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
