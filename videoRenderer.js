const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { ffmpegPath, probeVideo, detectKeepSegments, extractAudioMp3 } = require('./mediaProbe');
const { transcribeAudioWithGemini, buildSegmentsFromText, buildAssSubtitleFile } = require('./aiSubtitles');

function runFfmpeg(args, cwd, timeoutMs = 300000) {
  return new Promise((resolve, reject) => {
    execFile(ffmpegPath, args, { cwd, maxBuffer: 25 * 1024 * 1024, timeout: timeoutMs }, (err, stdout, stderr) => {
      if (err) {
        err.stderr = stderr;
        return reject(new Error(stderr ? stderr.split(/\r?\n/).slice(-8).join('\n') : err.message));
      }
      resolve({ stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

function resolveTargetDimensions(ratio, origW, origH, fastPreset = false) {
  const scaleFactor = fastPreset ? 0.6667 : 1;
  const even = n => Math.max(2, Math.round(n / 2) * 2);
  if (ratio === '9:16') return { width: even(1080 * scaleFactor), height: even(1920 * scaleFactor) };
  if (ratio === '16:9') return { width: even(1920 * scaleFactor), height: even(1080 * scaleFactor) };
  if (ratio === '1:1') return { width: even(1080 * scaleFactor), height: even(1080 * scaleFactor) };
  const w = fastPreset && origW > 1280 ? Math.round(origW * (1280 / origW)) : origW;
  const h = fastPreset && origW > 1280 ? Math.round(origH * (1280 / origW)) : origH;
  return { width: even(w), height: even(h) };
}

/**
 * Merges short segments until count <= maxCount so FFmpeg filtergraph stays lean on older CPUs.
 */
function capKeepSegments(segments, maxCount = 24) {
  const list = segments.map(s => ({ ...s }));
  while (list.length > maxCount) {
    let bestIdx = 0;
    let smallestGap = Infinity;
    for (let i = 0; i < list.length - 1; i++) {
      const gap = list[i + 1].start - list[i].end;
      if (gap < smallestGap) {
        smallestGap = gap;
        bestIdx = i;
      }
    }
    list[bestIdx].end = list[bestIdx + 1].end;
    list.splice(bestIdx + 1, 1);
  }
  return list;
}

/**
 * Stage 1: Trim + silence-cut + playback speed normalization into a synced intermediate clip.
 */
async function prepareSyncedClip({
  inputPath,
  prepPath,
  probe,
  trimStart = 0,
  trimEnd = 0,
  autoCutSilence = false,
  autoSceneBeat = false,
  transitionStyle = 'none',
  noiseDb = -32,
  minSilenceSec = 0.5,
  speed = 1.0,
  workDir,
  onProgress = () => {}
}) {
  const startSec = Math.max(0, Number(trimStart) || 0);
  const rawEnd = Number(trimEnd) > startSec ? Math.min(probe.durationSec, Number(trimEnd)) : probe.durationSec;
  const clampedSpeed = Math.min(1.6, Math.max(0.75, Number(speed) || 1.0));
  const validTransitions = new Set(['fade', 'wipeleft', 'slideright', 'circleopen', 'smoothleft']);
  const safeTransition = validTransitions.has(transitionStyle) ? transitionStyle : 'none';

  let keepSegments = [{ start: startSec, end: rawEnd }];
  let silenceInfo = { silenceCount: 0, removedSec: 0 };

  if (autoCutSilence && probe.hasAudio) {
    onProgress('Đang phân tích & cắt bỏ các đoạn im lặng thừa...');
    const detected = await detectKeepSegments(inputPath, { probe, noiseDb, minSilenceSec });
    const clipped = [];
    for (const seg of detected.keepSegments) {
      const s = Math.max(startSec, seg.start);
      const e = Math.min(rawEnd, seg.end);
      if (e - s >= 0.22) clipped.push({ start: +s.toFixed(3), end: +e.toFixed(3) });
    }
    if (clipped.length > 0) {
      keepSegments = capKeepSegments(clipped, 24);
      const keptSum = keepSegments.reduce((acc, s) => acc + (s.end - s.start), 0);
      silenceInfo = {
        silenceCount: detected.silenceCount,
        removedSec: +Math.max(0, (rawEnd - startSec) - keptSum).toFixed(2)
      };
    }
  }

  // When a continuous clip has no silence breaks and transitions/scene-beats are requested, split into 3 rhythmic scenes
  if (autoSceneBeat && safeTransition !== 'none' && keepSegments.length === 1) {
    const span = keepSegments[0].end - keepSegments[0].start;
    if (span >= 6.0) {
      const s0 = keepSegments[0].start;
      const chunk = span / 3;
      keepSegments = [
        { start: +s0.toFixed(3), end: +(s0 + chunk).toFixed(3) },
        { start: +(s0 + chunk).toFixed(3), end: +(s0 + chunk * 2).toFixed(3) },
        { start: +(s0 + chunk * 2).toFixed(3), end: +keepSegments[0].end.toFixed(3) }
      ];
    }
  }

  const isUntouched =
    keepSegments.length === 1 &&
    keepSegments[0].start <= 0.05 &&
    keepSegments[0].end >= probe.durationSec - 0.1 &&
    Math.abs(clampedSpeed - 1.0) < 0.01;

  if (isUntouched) {
    return { clipPath: inputPath, clipProbe: probe, silenceInfo };
  }

  const segDurs = keepSegments.map(s => (s.end - s.start) / clampedSpeed);
  const canXfade =
    safeTransition !== 'none' &&
    keepSegments.length >= 2 &&
    keepSegments.length <= 8 &&
    segDurs.every(d => d >= 1.1);

  onProgress(
    canXfade
      ? `Đang cắt ghép ${keepSegments.length} cảnh + chuyển cảnh ${safeTransition} (${clampedSpeed}x)...`
      : `Đang ghép ${keepSegments.length} đoạn video mượt (${clampedSpeed}x)...`
  );

  const parts = [];
  const concatInputs = [];
  const hasA = probe.hasAudio;

  keepSegments.forEach((seg, idx) => {
    const vTag = `v${idx}`;
    const aTag = `a${idx}`;
    const speedV = Math.abs(clampedSpeed - 1.0) >= 0.01 ? `,setpts=PTS/${clampedSpeed}` : '';
    const fpsNorm = canXfade ? ',fps=30,format=yuv420p' : '';
    parts.push(`[0:v]trim=start=${seg.start}:end=${seg.end},setpts=PTS-STARTPTS${speedV}${fpsNorm}[${vTag}]`);
    concatInputs.push(`[${vTag}]`);
    if (hasA) {
      const speedA = Math.abs(clampedSpeed - 1.0) >= 0.01 ? `,atempo=${clampedSpeed}` : '';
      parts.push(`[0:a]atrim=start=${seg.start}:end=${seg.end},asetpts=PTS-STARTPTS${speedA}[${aTag}]`);
      concatInputs.push(`[${aTag}]`);
    }
  });

  if (canXfade) {
    const xfadeDur = 0.35;
    let prevV = 'v0';
    let accDur = segDurs[0];
    for (let i = 1; i < keepSegments.length; i++) {
      const nextV = `v${i}`;
      const outV = i === keepSegments.length - 1 ? 'vcat' : `vx${i}`;
      const offset = Math.max(0.1, +(accDur - xfadeDur).toFixed(3));
      parts.push(`[${prevV}][${nextV}]xfade=transition=${safeTransition}:duration=${xfadeDur}:offset=${offset}[${outV}]`);
      prevV = outV;
      accDur = accDur + segDurs[i] - xfadeDur;
    }
    if (hasA) {
      let prevA = 'a0';
      for (let i = 1; i < keepSegments.length; i++) {
        const nextA = `a${i}`;
        const outA = i === keepSegments.length - 1 ? 'acat' : `ax${i}`;
        parts.push(`[${prevA}][${nextA}]acrossfade=d=${xfadeDur}[${outA}]`);
        prevA = outA;
      }
    }
  } else {
    parts.push(`${concatInputs.join('')}concat=n=${keepSegments.length}:v=1:a=${hasA ? 1 : 0}[vcat]${hasA ? '[acat]' : ''}`);
  }

  const filterPath = path.resolve(workDir, 'prep_filter.txt');
  fs.writeFileSync(filterPath, parts.join(';\n'), 'utf8');

  const args = [
    '-y',
    '-i', inputPath,
    '-filter_complex_script', filterPath,
    '-map', '[vcat]'
  ];
  if (hasA) {
    args.push('-map', '[acat]', '-c:a', 'aac', '-b:a', '128k');
  } else {
    args.push('-an');
  }
  args.push('-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '18', '-pix_fmt', 'yuv420p', prepPath);

  await runFfmpeg(args, workDir);
  const clipProbe = await probeVideo(prepPath);
  return { clipPath: prepPath, clipProbe, silenceInfo };
}

/**
 * Full automated video edit pipeline:
 * 1) Silence removal + trim + speed normalization
 * 2) AI Gemini subtitle generation (or manual script)
 * 3) Ratio framing (9:16 / 16:9 / 1:1 / keep), color boost, BGM mix, and ASS hook/watermark/subtitles burn-in
 */
async function runAutoEditJob(options = {}, onProgress = () => {}) {
  const {
    inputPath: rawInputPath,
    outputPath: rawOutputPath,
    workDir: rawWorkDir,
    ratio = '9:16',
    frameStyle = 'blur_fit',
    fastPreset = true,
    trimStart = 0,
    trimEnd = 0,
    autoCutSilence = true,
    autoSceneBeat = false,
    transitionStyle = 'none',
    motionStyle = 'none',
    backdropTheme = 'dark_clean',
    vignette = false,
    noiseDb = -32,
    minSilenceSec = 0.5,
    speed = 1.0,
    colorBoost = true,
    brightness = 0.0,
    contrast = 1.0,
    saturation = 1.0,
    effectPreset = 'none',
    imageDurationSec = 6,
    autoSubtitles = true,
    manualSubtitlesText = '',
    subSegmentsOverride = null,
    subTheme = 'classic_white',
    subtitlePosition = 'bottom',
    hookText = '',
    watermarkText = '',
    bgmPath: rawBgmPath = '',
    bgmVolume = 0.16,
    voiceVolume = 1.05,
    voiceoverPath: rawVoiceoverPath = ''
  } = options;

  let inputPath = path.resolve(rawInputPath);
  const outputPath = path.resolve(rawOutputPath);
  const workDir = path.resolve(rawWorkDir);
  const bgmPath = rawBgmPath ? path.resolve(rawBgmPath) : '';
  const voiceoverPath = rawVoiceoverPath ? path.resolve(rawVoiceoverPath) : '';

  if (!fs.existsSync(inputPath)) {
    throw new Error('Không tìm thấy file nguồn.');
  }
  if (!fs.existsSync(workDir)) {
    fs.mkdirSync(workDir, { recursive: true });
  }
  const outDir = path.dirname(outputPath);
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }

  if (/\.(png|jpe?g|webp)$/i.test(inputPath)) {
    onProgress('Đang chuyển ảnh tĩnh thành clip chuyển động mượt...');
    const imgClipPath = path.resolve(workDir, 'img_source.mp4');
    const dur = Math.min(20, Math.max(3, Number(imageDurationSec) || 6));
    await runFfmpeg([
      '-y', '-loop', '1', '-i', inputPath,
      '-t', String(dur),
      '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-r', '30', imgClipPath
    ], workDir);
    inputPath = imgClipPath;
  }

  onProgress('Đang đọc thông số video gốc...');
  const origProbe = await probeVideo(inputPath);

  // Stage 1: Cut silence & trim & CapCut transitions
  const prepPath = path.resolve(workDir, 'prep_clip.mp4');
  const { clipPath, clipProbe, silenceInfo } = await prepareSyncedClip({
    inputPath,
    prepPath,
    probe: origProbe,
    trimStart,
    trimEnd,
    autoCutSilence,
    autoSceneBeat,
    transitionStyle,
    noiseDb,
    minSilenceSec,
    speed,
    workDir,
    onProgress
  });

  // Stage 2: Subtitles & hook copy
  let segments = [];
  let generatedHook = '';
  let generatedCaption = '';
  let aiWarning = '';

  if (Array.isArray(subSegmentsOverride) && subSegmentsOverride.length > 0) {
    segments = subSegmentsOverride;
  } else if (manualSubtitlesText && manualSubtitlesText.trim()) {
    onProgress('Đang căn chỉnh mốc thời gian phụ đề từ kịch bản bạn nhập...');
    segments = buildSegmentsFromText(manualSubtitlesText, clipProbe.durationSec);
  } else if (autoSubtitles) {
    if (!clipProbe.hasAudio) {
      aiWarning = 'Video không có âm thanh nên bỏ qua bước AI nghe chép phụ đề.';
    } else {
      try {
        onProgress('Đang tách âm thanh để Gemini AI nghe & tạo phụ đề tiếng Việt...');
        const mp3Path = path.join(workDir, 'speech.mp3');
        await extractAudioMp3(clipPath, mp3Path);
        const aiRes = await transcribeAudioWithGemini(mp3Path, { durationSec: clipProbe.durationSec });
        segments = aiRes.segments || [];
        generatedHook = aiRes.hookTitle || '';
        generatedCaption = aiRes.socialCaption || '';
        onProgress(`AI đã tạo xong ${segments.length} câu phụ đề tiếng Việt.`);
      } catch (err) {
        aiWarning = `AI chưa tạo được phụ đề (${err.message}). Tiếp tục xuất video với các hiệu ứng còn lại.`;
        onProgress(aiWarning);
      }
    }
  }

  // Stage 3: Build final render filtergraph
  const finalHook = (hookText && hookText.trim()) ? hookText.trim() : generatedHook;
  const targetDim = resolveTargetDimensions(ratio, clipProbe.width, clipProbe.height, fastPreset);
  const { width: W, height: H } = targetDim;

  const hasAssOverlay = Boolean(segments.length > 0 || finalHook || (watermarkText && watermarkText.trim()));
  const assFileName = 'overlay.ass';
  if (hasAssOverlay) {
    const assContent = buildAssSubtitleFile({
      width: W,
      height: H,
      durationSec: clipProbe.durationSec,
      segments,
      hookText: finalHook,
      watermarkText: watermarkText ? watermarkText.trim() : '',
      theme: subTheme,
      subtitlePosition
    });
    fs.writeFileSync(path.join(workDir, assFileName), assContent, 'utf8');
  }

  onProgress(`Đang render video chuẩn ${W}x${H} (FFmpeg)...`);
  const vFilters = [];
  const baseContrast = Math.min(1.6, Math.max(0.6, (Number(contrast) || 1.0) + (colorBoost ? 0.05 : 0)));
  const baseBright = Math.min(0.35, Math.max(-0.35, (Number(brightness) || 0) + (colorBoost ? 0.01 : 0)));
  const baseSat = Math.min(2.0, Math.max(0.0, (Number(saturation) || 1.0) + (colorBoost ? 0.12 : 0)));
  let colorFilter = `,eq=contrast=${baseContrast.toFixed(2)}:brightness=${baseBright.toFixed(2)}:saturation=${baseSat.toFixed(2)}`;
  if (effectPreset === 'cyber_blue') colorFilter += ',colorbalance=bs=0.09:bm=0.06:bh=0.04';
  else if (effectPreset === 'cinematic') colorFilter += ',colorbalance=rs=-0.04:bs=0.05:rm=0.03';
  else if (effectPreset === 'warm_viral') colorFilter += ',colorbalance=rs=0.06:gs=0.02:bs=-0.05';
  else if (effectPreset === 'bw_pro') colorFilter += ',hue=s=0';
  if (vignette) colorFilter += ',vignette=PI/6';

  const safeFps = Math.max(15, Math.min(60, Math.round(clipProbe.fps || 30)));
  let motionFilter = '';
  if (motionStyle === 'pulse_zoom') {
    motionFilter = `,fps=${safeFps},zoompan=z='1.04+0.04*sin(on/20)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${W}x${H}:fps=${safeFps}`;
  } else if (motionStyle === 'smooth_ken_burns') {
    motionFilter = `,fps=${safeFps},zoompan=z='min(1.12,1+0.0012*on)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${W}x${H}:fps=${safeFps}`;
  }

  let bgThemeFilter = 'eq=brightness=-0.12';
  if (backdropTheme === 'cyber_neon') bgThemeFilter = 'eq=brightness=-0.10,colorbalance=bs=0.14:bm=0.09:rs=-0.04';
  else if (backdropTheme === 'warm_luxury') bgThemeFilter = 'eq=brightness=-0.08,colorbalance=rs=0.08:gs=0.03:bs=-0.05';
  else if (backdropTheme === 'dark_clean') bgThemeFilter = 'eq=brightness=-0.18';

  const fontsDir = path.join(__dirname, 'fonts');
  const hasFontsDir =
    fs.existsSync(fontsDir) && fs.readdirSync(fontsDir).some((f) => /\.(ttf|otf)$/i.test(f));
  const assOpts = hasFontsDir ? `:fontsdir='${fontsDir.replace(/\\/g, '/').replace(/:/g, '\\:')}'` : '';
  const assFilter = hasAssOverlay ? `,ass=${assFileName}${assOpts}` : '';

  if (ratio === 'keep') {
    vFilters.push(`[0:v]scale=${W}:${H}:flags=lanczos${colorFilter}${motionFilter}${assFilter},format=yuv420p[vout]`);
  } else if (frameStyle === 'crop_fill') {
    vFilters.push(`[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}${colorFilter}${motionFilter}${assFilter},format=yuv420p[vout]`);
  } else {
    // Blurred backdrop themed + sharp foreground (with optional motion on composite)
    vFilters.push(
      `[0:v]split=2[bgsrc][fgsrc]`,
      `[bgsrc]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},boxblur=20:2,${bgThemeFilter}[bg]`,
      `[fgsrc]scale=${W}:${H}:force_original_aspect_ratio=decrease${colorFilter}[fg]`,
      `[bg][fg]overlay=(W-w)/2:(H-h)/2${motionFilter}${assFilter},format=yuv420p[vout]`
    );
  }

  const hasVoiceover = Boolean(voiceoverPath && fs.existsSync(voiceoverPath));
  const hasBgm = Boolean(bgmPath && fs.existsSync(bgmPath));
  const args = ['-y', '-i', clipPath];
  let nextIdx = 1;
  let voiceoverIdx = -1;
  let bgmIdx = -1;
  if (hasVoiceover) {
    voiceoverIdx = nextIdx++;
    args.push('-i', voiceoverPath);
  }
  if (hasBgm) {
    bgmIdx = nextIdx++;
    args.push('-stream_loop', '-1', '-i', bgmPath);
  }

  const safeBgmVol = Math.min(0.8, Math.max(0.02, Number(bgmVolume) || 0.16));
  const safeVoiceVol = Math.min(2.0, Math.max(0.1, Number(voiceVolume) || 1.05));
  const durCap = Math.max(1, clipProbe.durationSec).toFixed(2);

  const audioLabels = [];
  if (clipProbe.hasAudio) {
    const origVol = hasVoiceover ? Math.min(0.45, safeVoiceVol * 0.35) : safeVoiceVol;
    vFilters.push(`[0:a]volume=${origVol.toFixed(2)}[va]`);
    audioLabels.push('[va]');
  }
  if (hasVoiceover) {
    vFilters.push(`[${voiceoverIdx}:a]volume=1.35,atrim=0:${durCap},asetpts=PTS-STARTPTS[voa]`);
    audioLabels.push('[voa]');
  }
  if (hasBgm) {
    vFilters.push(`[${bgmIdx}:a]volume=${safeBgmVol.toFixed(2)},atrim=0:${durCap},asetpts=PTS-STARTPTS[ma]`);
    audioLabels.push('[ma]');
  }

  if (audioLabels.length >= 2) {
    vFilters.push(`${audioLabels.join('')}amix=inputs=${audioLabels.length}:duration=longest:dropout_transition=2,atrim=0:${durCap}[aout]`);
  } else if (audioLabels.length === 1) {
    vFilters.push(`${audioLabels[0]}acopy[aout]`);
  }

  const finalFilterPath = path.resolve(workDir, 'render_filter.txt');
  fs.writeFileSync(finalFilterPath, vFilters.join(';\n'), 'utf8');

  args.push('-filter_complex_script', finalFilterPath, '-map', '[vout]');
  if (audioLabels.length > 0) {
    args.push('-map', '[aout]', '-c:a', 'aac', '-b:a', '160k');
  } else {
    args.push('-an');
  }

  args.push(
    '-c:v', 'libx264',
    '-preset', fastPreset ? 'veryfast' : 'medium',
    '-crf', fastPreset ? '22' : '19',
    '-movflags', '+faststart',
    outputPath
  );

  await runFfmpeg(args, workDir);
  const outProbe = await probeVideo(outputPath);

  onProgress('Hoàn tất! Video đã sẵn sàng xem trước & tải về.');
  return {
    outputPath,
    outputProbe: outProbe,
    origProbe,
    silenceInfo,
    hookTitle: finalHook,
    socialCaption: generatedCaption,
    segments,
    aiWarning
  };
}

module.exports = {
  runAutoEditJob,
  resolveTargetDimensions,
  capKeepSegments
};
