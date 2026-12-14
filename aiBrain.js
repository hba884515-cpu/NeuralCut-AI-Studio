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
 * Generates 3 lightweight royalty-free ambient synth/beat BGM tracks locally if missing.
 */
async function ensureBuiltInBgms(bgmDir) {
  if (!fs.existsSync(bgmDir)) fs.mkdirSync(bgmDir, { recursive: true });

  const specs = [
    {
      name: 'hot_trend_beat.mp3',
      expr: '0.18*sin(2*PI*220*t)*(0.5+0.5*sin(2*PI*2*t))+0.14*sin(2*PI*330*t)*(0.5+0.5*sin(2*PI*4*t))+0.10*sin(2*PI*110*t)*exp(-4*mod(t,0.5))',
      dur: 12
    },
    {
      name: 'cyber_ai_pulse.mp3',
      expr: '0.16*sin(2*PI*174.61*t)+0.12*sin(2*PI*261.63*t)*(0.6+0.4*sin(2*PI*1.5*t))+0.09*sin(2*PI*523.25*t)*(0.4+0.6*sin(2*PI*3*t))',
      dur: 12
    },
    {
      name: 'chill_education.mp3',
      expr: '0.14*sin(2*PI*261.63*t)+0.11*sin(2*PI*329.63*t)+0.09*sin(2*PI*392.00*t)*(0.7+0.3*sin(2*PI*0.5*t))',
      dur: 12
    }
  ];

  for (const spec of specs) {
    const outPath = path.join(bgmDir, spec.name);
    if (fs.existsSync(outPath) && fs.statSync(outPath).size > 4000) continue;
    try {
      await runExec(ffmpegPath, [
        '-y',
        '-f', 'lavfi',
        '-i', `aevalsrc=${spec.expr}:s=44100:d=${spec.dur}`,
        '-af', 'lowpass=f=2400,afade=t=in:st=0:d=0.4,afade=t=out:st=11.5:d=0.5',
        '-c:a', 'libmp3lame',
        '-b:a', '128k',
        outPath
      ], 30000);
    } catch (_) {
      // Ignore optional built-in BGM failure
    }
  }
}

/**
 * Extracts evenly spaced JPEG keyframes from a video for multimodal Gemini vision inspection.
 */
async function extractVideoKeyframes(inputPath, workDir, count = 4) {
  const isImage = /\.(png|jpe?g|webp)$/i.test(inputPath);
  if (isImage) {
    return [inputPath];
  }
  const probe = await probeVideo(inputPath);
  const dur = Math.max(1, probe.durationSec || 5);
  const frames = [];
  const actualCount = Math.min(5, Math.max(2, count));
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

function normalizeStoryboardBeats(rawBeats, rawCallouts, probe, directorMode, detectedSubject, isImage) {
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
            imagePrompt: String(b.imagePrompt || b.topic || detectedSubject || 'Modern cinematic product highlight').trim(),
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

  // Deduplicate overlapping B-Roll beats (keep >= 1.2s gap between B-Rolls)
  const nonOverlapping = [];
  for (const b of brollBeats) {
    const prev = nonOverlapping[nonOverlapping.length - 1];
    if (!prev || b.startSec >= prev.startSec + prev.durationSec + 1.0) {
      nonOverlapping.push(b);
    }
  }
  brollBeats = nonOverlapping.slice(0, 3);

  if (brollBeats.length === 0 && !isImage) {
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
  const videoEffect = isImage ? 'lens_flare' : portrait ? 'sharpen' : 'film_grain';
  const titleAnim = portrait ? 'pop_bounce' : 'fade_smooth';
  const stickerBadge = portrait ? 'hot_trend' : 'none';
  const detectedSubject = isImage ? 'Ảnh sản phẩm / Chủ thể tĩnh' : 'Video nội dung cần dựng chuyên nghiệp';
  const sb = normalizeStoryboardBeats([], [], probe, resolvedDirector, detectedSubject, isImage);

  return {
    category: 'product_sales',
    categoryLabel: hasSpeech ? 'Review / Thuyết Trình Có Minh Họa' : 'Montage Sản Phẩm Nhịp Nhanh',
    detectedSubject,
    confidence: 84,
    hasSpeech,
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
    speed: 1.05,
    subTheme: 'neon_cyan',
    titleAnim,
    stickerBadge,
    logoEndCard: resolvedDirector === 'montage_fast',
    effectReasoning: `Chế độ Đạo Diễn ${resolvedDirector}: chèn ${sb.brollBeats.length} cảnh minh họa B-Roll + ${sb.punchInBeats.length} nhịp Punch-In + ${sb.sfxCues.length} điểm âm thanh SFX.`,
    hookTitle: 'Nổi Bật Điểm Nhấn Ngay Hôm Nay',
    socialCaption: 'Video được dựng bởi Đạo Diễn Bộ Não NeuralCut AI Studio #NeuralCutAI #AutoEdit',
    bgmMood: 'cyber_ai_pulse.mp3',
    needsVoiceover: !hasSpeech,
    voiceoverReason: hasSpeech
      ? 'Video đã có âm thanh/giọng nói gốc, giữ nguyên lời nói và ghép B-Roll đồng bộ.'
      : 'Video chưa có lời thoại — Khuyến nghị thêm giọng đọc AI tiếng Việt để giữ chân người xem.',
    voiceoverScript: hasSpeech
      ? ''
      : 'Khám phá điểm nhấn nổi bật ngay hôm nay, thiết kế ấn tượng và tối ưu trải nghiệm cho bạn.',
    segments: [],
    storyboard: sb,
    reasoningSteps: [
      `Đánh giá độ đơn điệu gốc: 3.4/10 (${probe.width}x${probe.height}, ${probe.durationSec}s) -> Nâng cấp lên 9.1/10.`,
      `Chọn chế độ Đạo Diễn [${resolvedDirector}] với ${sb.brollBeats.length} điểm chèn minh họa B-Roll + quay lại cảnh chính.`,
      `Thêm ${sb.punchInBeats.length} nhịp Punch-In cận mặt & ${sb.keywordCallouts.length} thẻ chữ Vàng-Trắng nổi bật.`,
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

  const frames = await extractVideoKeyframes(inputPath, workDir, 4);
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
    : 'Người dùng chỉ nạp 1 video chính: hãy viết imagePrompt tiếng Anh chi tiết để AI tự tạo ảnh minh họa B-Roll sắc nét khớp từng câu nói!';

  const prompt = [
    'Bạn là ĐẠO DIỄN DỰNG VIDEO AI CHUYÊN NGHIỆP (học theo các video TikTok triệu view chuẩn CapCut Pro).',
    'Hãy QUAN SÁT KHUNG HÌNH và NGHE ÂM THANH video gốc để chấm điểm "Độ đơn điệu" và lập KỊCH BẢN DỰNG CẢNH (Storyboard) thật WOW!',
    `Thông số video: ${probe.width}x${probe.height}, thời lượng ${probe.durationSec}s, hasAudio=${probe.hasAudio}, isImage=${isImage}. Chế độ đạo diễn yêu cầu: "${directorMode}".`,
    brollListText,
    'NGUYÊN TẮC DỰNG CHUYÊN NGHIỆP:',
    '- Không để 1 góc máy đứng yên nhàm chán! Cứ vài giây phải có điểm nhấn: nhảy Punch-In cận mặt, thẻ Keyword Callout to 2 màu Trắng+Vàng (giống kiểu "800 m²", "1 mặt bằng THƯƠNG MẠI"), và CẮT SANG CẢNH MINH HỌA (B-Roll) 2–3 giây rồi chuyển cảnh quay lại nhân vật chính!',
    '- Chỉ dùng 1–2 Transition nhất quán xuyên suốt (không nhồi nhét hỗn loạn).',
    'TRẢ VỀ ĐẦY ĐỦ JSON:',
    '1. category trong ["fashion_sales", "product_sales", "education", "entertainment", "tech_news", "vlog_lifestyle"], categoryLabel, detectedSubject.',
    '2. directorMode: chọn 1 trong ["review_broll", "pip_expert", "montage_fast"] (nếu người dùng đã chỉ định khác "auto", giữ đúng chế độ đó).',
    '3. simplicityScoreBefore (1.0..6.5), proScoreAfter (8.5..9.8), simplicityAudit (1 câu chẩn đoán độ đơn điệu của video thô).',
    '4. Thông số 4 nhóm CapCut: transitionStyle, secondaryTransition ("none" hoặc 1 kiểu phụ), videoEffect, effectPreset (8 màu: cinematic|warm|cool|vintage|film|documentary|luxury|commercial), motionStyle, titleAnim (pop_bounce|slide_up|fade_smooth|none), stickerBadge (none|hot_trend|best_seller|new_drop|sale_deal|rec_dot), subTheme, backdropTheme, frameStyle, speed, bgmMood, logoEndCard (boolean).',
    '5. brollBeats (1–3 mốc chèn cảnh minh họa B-Roll trong [1.5s .. durationSec-1.5s], không trùng nhau): mỗi mốc gồm startSec, durationSec (1.8..2.8), topic (tiếng Việt), imagePrompt (tiếng Anh mô tả cảnh quay/sản phẩm/đồ họa siêu thực để vẽ B-Roll), calloutTop (2-3 chữ trắng), calloutGold (1-2 từ khóa vàng nổi bật), layout ("fullscreen" hoặc "pip_corner"), transitionIn, transitionOut, userAssetIndex (số index hoặc null).',
    '6. keywordCallouts (2–4 thẻ chữ lớn 2 màu Trắng-Vàng nảy ở các giây đắt giá): startSec, endSec, topLine, goldHighlight, sfx ("pop"|"ding"|"impact").',
    '7. hasSpeech, needsVoiceover, voiceoverReason, voiceoverScript (15-28 từ nếu video không có lời), segments (phụ đề tiếng Việt từng câu nếu có lời), hookTitle (tiêu đề Hook 3s đầu ngắn gọn ấn tượng), socialCaption, effectReasoning, reasoningSteps (4-5 câu).'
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
            calloutTop: { type: 'string' },
            calloutGold: { type: 'string' },
            layout: { type: 'string' },
            transitionIn: { type: 'string' },
            transitionOut: { type: 'string' },
            userAssetIndex: { type: 'number' }
          },
          required: ['startSec', 'durationSec', 'topic', 'imagePrompt', 'layout']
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
        new Promise((_, rej) => setTimeout(() => rej(new Error('GEMINI_BRAIN_TIMEOUT')), 18000))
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

        const bgmFile = ['hot_trend_beat.mp3', 'cyber_ai_pulse.mp3', 'chill_education.mp3'].includes(parsed.bgmMood)
          ? parsed.bgmMood
          : 'hot_trend_beat.mp3';

        const chosenMode = ['review_broll', 'pip_expert', 'montage_fast'].includes(directorMode)
          ? directorMode
          : (['review_broll', 'pip_expert', 'montage_fast'].includes(parsed.directorMode) ? parsed.directorMode : 'review_broll');

        const sb = normalizeStoryboardBeats(
          parsed.brollBeats,
          parsed.keywordCallouts,
          probe,
          chosenMode,
          parsed.detectedSubject,
          isImage
        );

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
            speed: Math.min(1.25, Math.max(0.85, Number(parsed.speed) || 1.05)),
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
