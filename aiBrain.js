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

function buildFallbackBrainPlan({ probe, silenceInfo, isImage }) {
  const portrait = (probe.height || 0) >= (probe.width || 0);
  const ratio = portrait ? '9:16' : '16:9';
  const hasSpeech = Boolean(probe.hasAudio && !isImage);
  const effectPreset = portrait ? 'commercial' : 'cinematic';
  const transitionStyle = portrait ? 'zoom' : 'fade';
  const secondaryTransition = portrait ? 'match_cut' : 'none';
  const videoEffect = isImage ? 'lens_flare' : portrait ? 'sharpen' : 'film_grain';
  const titleAnim = portrait ? 'pop_bounce' : 'fade_smooth';
  const stickerBadge = portrait ? 'hot_trend' : 'none';

  return {
    category: 'product_sales',
    categoryLabel: hasSpeech ? 'Chia sẻ / Giới thiệu Nội dung' : 'Trình diễn Hình ảnh / Sản phẩm',
    detectedSubject: isImage ? 'Ảnh sản phẩm / Chủ thể tĩnh' : 'Video nội dung cần dựng tự động',
    confidence: 80,
    hasSpeech,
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
    effectReasoning: portrait
      ? 'Khung dọc TikTok hợp chuyển cảnh Zoom + Match Cut, hiệu ứng Sharpen sắc nét và màu Commercial rực rỡ.'
      : 'Khung ngang hợp chuyển cảnh Fade/Dissolve cảm xúc, hạt Film Grain nhẹ và màu Cinematic điện ảnh.',
    hookTitle: 'Nổi Bật Điểm Nhấn Ngay Hôm Nay',
    socialCaption: 'Video được dựng tự động bởi Bộ Não NeuralCut AI Studio #NeuralCutAI #AutoEdit',
    bgmMood: 'cyber_ai_pulse.mp3',
    needsVoiceover: !hasSpeech,
    voiceoverReason: hasSpeech
      ? 'Video đã có âm thanh/giọng nói gốc, giữ nguyên lời nói và lọc khoảng lặng.'
      : 'Video chưa có lời thoại — Khuyến nghị thêm giọng đọc AI tiếng Việt để giữ chân người xem.',
    voiceoverScript: hasSpeech
      ? ''
      : 'Khám phá điểm nhấn nổi bật ngay hôm nay, thiết kế ấn tượng và tối ưu trải nghiệm cho bạn.',
    segments: [],
    reasoningSteps: [
      `Đã quét thông số khung hình ${probe.width}x${probe.height} (${probe.durationSec}s).`,
      `Phát hiện ${silenceInfo.silenceCount} khoảng lặng (${silenceInfo.removedSec}s có thể cắt gọn).`,
      `Phân biệt 4 nhóm: Transition (${transitionStyle}), Video Effect (${videoEffect}), Color (${effectPreset}), Motion Graphics (${titleAnim}).`,
      hasSpeech
        ? 'Nhận thấy video có luồng âm thanh -> Lọc khoảng lặng + phụ đề AI.'
        : 'Video không có giọng nói -> Khuyến nghị Voiceover AI + nhạc nền tự động.'
    ]
  };
}

/**
 * Multimodal AI Brain: observes keyframes + audio together, classifies content & product,
 * recommends ratio and voiceover script, and prepares an autonomous CapCut-grade 4-pillar Edit Plan.
 */
async function measureAndPlanWithBrain({ inputPath, workDir, bgmDir = '' }) {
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
    const fb = buildFallbackBrainPlan({ probe, silenceInfo, isImage });
    return { probe, silenceInfo, plan: fb, source: 'heuristic_no_key' };
  }

  const ai = new GoogleGenAI({ apiKey });
  const inputBlocks = [];

  const prompt = [
    'Bạn là BỘ NÃO ĐẠO DIỄN & DỰNG VIDEO AI chuẩn CapCut Pro.',
    'Hãy QUAN SÁT CÁC KHUNG HÌNH đính kèm và NGHE ÂM THANH (nếu có) như một con người thực thụ để phân tích nội dung và tự quyết định bộ thông số dựng chuyên nghiệp nhất.',
    `Thông số thô: ${probe.width}x${probe.height}, thời lượng ${probe.durationSec}s, hasAudio=${probe.hasAudio}, isImage=${isImage}.`,
    'NGUYÊN TẮC QUAN TRỌNG: Không nhồi nhét tất cả hiệu ứng vào một video! Chỉ chọn tối đa 1–2 kiểu Transition nhất quán xuyên suốt + 1 Video Effect phù hợp + 1 Color Grading + Motion Graphics ăn khớp nội dung.',
    'NHIỆM VỤ BẮT BUỘC:',
    '1. Xác định category trong ["fashion_sales", "product_sales", "education", "entertainment", "tech_news", "vlog_lifestyle"].',
    '2. Mô tả detectedSubject cụ thể bằng tiếng Việt (VD: "Bán hàng Thời trang: Áo thun nữ", "Review công nghệ / AI", "Video kể chuyện cảm xúc"...).',
    '3. Xác định hasSpeech (true/false) dựa trên luồng âm thanh thực tế.',
    '4. Khuyến nghị recommendedRatio ("9:16", "16:9", "1:1") và ratioReason.',
    '5. Quyết định đủ 4 NHÓM CHỨC NĂNG CAPCUT:',
    '   - [A] TRANSITIONS (chỉ chọn 1–2 kiểu nhất quán):',
    '     * transitionStyle: "fade" (kể chuyện/cảm xúc) | "zoom" (quảng cáo/TikTok) | "motion_blur" (nhanh/năng động) | "glitch" (công nghệ/gaming/trailer) | "whip_pan" (chuyển động mạnh) | "light_leak" (nghệ thuật/hoài niệm) | "wipe_slide" | "mask_transition" | "spin" | "blur" | "3d_flip" | "pull_in" | "pull_out" | "black_fade" | "white_flash" | "circle_reveal" | "match_cut"',
    '     * secondaryTransition: "none" hoặc 1 kiểu bổ trợ cùng tông (VD "match_cut" hoặc "white_flash")',
    '   - [B] VIDEO EFFECTS (hiệu ứng trong cảnh — chọn đúng 1 hiệu ứng chủ đạo hợp cảnh nhất):',
    '     * videoEffect: "none" | "slow_motion" (chậm cảm xúc) | "speed_ramp" (nhanh-chậm năng động) | "camera_shake" (hành động/gaming) | "lens_flare" (ánh sáng/thời trang/nghệ thuật) | "film_grain" (điện ảnh/hoài cổ) | "rgb_split" (công nghệ/glitch) | "glow_bloom" (làm đẹp/luxury) | "vignette" (tập trung chủ thể) | "blur" | "sharpen" (sản phẩm/quảng cáo nét) | "vhs" (retro) | "light_rays" | "particle_depth"',
    '   - [C] FILTERS / COLOR GRADING (8 phong cách màu chuẩn):',
    '     * effectPreset: "cinematic" (điện ảnh) | "warm" (ấm áp) | "cool" (lạnh công nghệ) | "vintage" (hoài cổ) | "film" (màu phim Kodak) | "documentary" (tự nhiên chân thực) | "luxury" (sang trọng) | "commercial" (quảng cáo sản phẩm sáng nét)',
    '   - [D] MOTION GRAPHICS & STYLE:',
    '     * recommendedStyle: "tiktok_viral" | "cinematic_tech" | "podcast_news" | "product_review"',
    '     * motionStyle: "pulse_zoom" | "smooth_ken_burns" | "none"',
    '     * titleAnim: "pop_bounce" | "slide_up" | "fade_smooth" | "none"',
    '     * stickerBadge: "none" | "hot_trend" | "best_seller" | "new_drop" | "sale_deal" | "rec_dot"',
    '     * subTheme: "neon_cyan" | "tiktok_gold" | "classic_white" | "boxed_dark"',
    '     * backdropTheme: "cyber_neon" | "warm_luxury" | "dark_clean"',
    '     * frameStyle: "blur_fit" | "crop_fill"',
    '     * speed: số thực từ 0.85 đến 1.15',
    '     * bgmMood: "hot_trend_beat.mp3" | "cyber_ai_pulse.mp3" | "chill_education.mp3"',
    '     * effectReasoning: 1-2 câu giải thích ngắn vì sao chọn bộ 4 hiệu ứng trên.',
    '6. Nếu hasSpeech=false, đặt needsVoiceover=true, viết voiceoverScript tiếng Việt tự nhiên 15-28 từ khớp sản phẩm/bối cảnh.',
    '7. Nếu hasSpeech=true, trích xuất segments phụ đề tiếng Việt chuẩn từng câu (startSec, endSec, text); nếu hasSpeech=false để segments=[].',
    '8. Trả về reasoningSteps: 4-5 câu ngắn tường thuật lại tư duy chọn hiệu ứng của Bộ Não AI.'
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
      effectReasoning: { type: 'string' },
      hookTitle: { type: 'string' },
      socialCaption: { type: 'string' },
      bgmMood: { type: 'string' },
      needsVoiceover: { type: 'boolean' },
      voiceoverReason: { type: 'string' },
      voiceoverScript: { type: 'string' },
      reasoningSteps: { type: 'array', items: { type: 'string' } },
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
      'reasoningSteps',
      'segments'
    ]
  };

  const models = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'];
  for (const model of models) {
    try {
      const interaction = await ai.interactions.create({
        model,
        input: inputBlocks,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema
        }
      });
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

        return {
          probe,
          silenceInfo,
          source: `gemini:${model}`,
          plan: {
            category: parsed.category,
            categoryLabel: parsed.categoryLabel || parsed.category,
            detectedSubject: parsed.detectedSubject || 'Nội dung video',
            confidence: Math.min(99, Math.max(60, Math.round(Number(parsed.confidence) || 92))),
            hasSpeech: Boolean(parsed.hasSpeech),
            recommendedRatio: validRatio,
            ratioReason: parsed.ratioReason || '',
            recommendedStyle: parsed.recommendedStyle || 'tiktok_viral',
            effectPreset: parsed.effectPreset || 'commercial',
            transitionStyle: parsed.transitionStyle || 'fade',
            secondaryTransition: parsed.secondaryTransition || 'none',
            videoEffect: parsed.videoEffect || 'none',
            motionStyle: parsed.motionStyle || 'pulse_zoom',
            backdropTheme: parsed.backdropTheme || 'cyber_neon',
            frameStyle: parsed.frameStyle || 'blur_fit',
            speed: Math.min(1.25, Math.max(0.85, Number(parsed.speed) || 1.05)),
            subTheme: parsed.subTheme || 'neon_cyan',
            titleAnim: parsed.titleAnim || 'pop_bounce',
            stickerBadge: parsed.stickerBadge || 'none',
            effectReasoning: String(parsed.effectReasoning || '').trim(),
            hookTitle: String(parsed.hookTitle || '').trim(),
            socialCaption: String(parsed.socialCaption || '').trim(),
            bgmMood: bgmDir && fs.existsSync(path.join(bgmDir, bgmFile)) ? bgmFile : '',
            needsVoiceover: Boolean(parsed.needsVoiceover),
            voiceoverReason: String(parsed.voiceoverReason || '').trim(),
            voiceoverScript: String(parsed.voiceoverScript || '').trim(),
            reasoningSteps: Array.isArray(parsed.reasoningSteps) ? parsed.reasoningSteps : [],
            segments: cleanSegs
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
    plan: buildFallbackBrainPlan({ probe, silenceInfo, isImage })
  };
}

module.exports = {
  ensureBuiltInBgms,
  extractVideoKeyframes,
  synthesizeVietnameseVoiceover,
  measureAndPlanWithBrain
};
