const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { ffmpegPath, probeVideo, detectKeepSegments, extractAudioMp3 } = require('./mediaProbe');
const { transcribeAudioWithGemini, buildSegmentsFromText, buildAssSubtitleFile } = require('./aiSubtitles');

const IS_CLOUD = Boolean(process.env.RENDER || process.env.RAILWAY_ENVIRONMENT || process.env.DYNO);

function formatFfmpegError(err, stderr) {
  if (err && (err.killed || err.signal === 'SIGTERM' || err.signal === 'SIGKILL')) {
    return err.signal === 'SIGKILL'
      ? 'Máy chủ cloud hết RAM khi dựng video này — hãy giữ Chế độ tăng tốc hoặc dùng video ngắn hơn (< 90 giây).'
      : 'Render vượt quá thời gian xử lý — hãy bật Chế độ tăng tốc hoặc chia clip ngắn hơn.';
  }
  const cleanLines = String(stderr || '')
    .split(/[\r\n]+/)
    .map((l) => l.trim())
    .filter((l) => l && !/^frame=\s*\d+/i.test(l) && !/^size=\s*\d+/i.test(l));
  const msg = cleanLines.slice(-6).join(' | ') || (err && err.message) || 'Lỗi FFmpeg không xác định';
  return msg.slice(0, 260);
}

function runFfmpeg(args, cwd, timeoutMs = 12 * 60 * 1000) {
  const finalArgs = args.includes('-loglevel')
    ? args
    : ['-hide_banner', '-nostats', '-loglevel', 'error', ...args];
  return new Promise((resolve, reject) => {
    execFile(ffmpegPath, finalArgs, { cwd, maxBuffer: 10 * 1024 * 1024, timeout: timeoutMs }, (err, stdout, stderr) => {
      if (err) {
        err.stderr = stderr;
        return reject(new Error(formatFfmpegError(err, stderr)));
      }
      resolve({ stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

function resolveTargetDimensions(ratio, origW, origH, fastPreset = false) {
  const scaleFactor = fastPreset ? (IS_CLOUD ? 0.5 : 0.6667) : (IS_CLOUD ? 0.6667 : 1);
  const even = n => Math.max(2, Math.round(n / 2) * 2);
  if (ratio === '9:16') return { width: even(1080 * scaleFactor), height: even(1920 * scaleFactor) };
  if (ratio === '16:9') return { width: even(1920 * scaleFactor), height: even(1080 * scaleFactor) };
  if (ratio === '1:1') return { width: even(1080 * scaleFactor), height: even(1080 * scaleFactor) };
  const maxW = IS_CLOUD ? 720 : 1280;
  const w = (fastPreset || IS_CLOUD) && origW > maxW ? maxW : origW;
  const h = (fastPreset || IS_CLOUD) && origW > maxW ? Math.round(origH * (maxW / origW)) : origH;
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

const TRANSITION_MAP = {
  fade: { xfade: 'dissolve', dur: 0.40 },
  dissolve: { xfade: 'dissolve', dur: 0.40 },
  zoom: { xfade: 'zoomin', dur: 0.32 },
  motion_blur: { xfade: 'hblur', dur: 0.30 },
  glitch: { xfade: 'pixelize', dur: 0.28 },
  whip_pan: { xfade: 'slideleft', dur: 0.22 },
  light_leak: { xfade: 'fadewhite', dur: 0.38 },
  wipe_slide: { xfade: 'wipeleft', dur: 0.35 },
  wipeleft: { xfade: 'wipeleft', dur: 0.35 },
  slideright: { xfade: 'slideright', dur: 0.35 },
  smoothleft: { xfade: 'smoothleft', dur: 0.38 },
  mask_transition: { xfade: 'diagtl', dur: 0.38 },
  spin: { xfade: 'radial', dur: 0.36 },
  blur: { xfade: 'hblur', dur: 0.36 },
  '3d_flip': { xfade: 'horzopen', dur: 0.34 },
  pull_in: { xfade: 'squeezev', dur: 0.30 },
  pull_out: { xfade: 'squeezeh', dur: 0.30 },
  black_fade: { xfade: 'fadeblack', dur: 0.45 },
  white_flash: { xfade: 'fadewhite', dur: 0.22 },
  circle_reveal: { xfade: 'circleopen', dur: 0.38 },
  circleopen: { xfade: 'circleopen', dur: 0.38 },
  match_cut: { xfade: 'fadefast', dur: 0.20 }
};

/**
 * Stage 1: Trim + silence-cut + playback speed / speed-ramp + CapCut xfade transitions into a synced clip.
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
  secondaryTransition = 'none',
  videoEffect = 'none',
  noiseDb = -32,
  minSilenceSec = 0.5,
  speed = 1.0,
  workDir,
  onProgress = () => {}
}) {
  const startSec = Math.max(0, Number(trimStart) || 0);
  const rawEnd = Number(trimEnd) > startSec ? Math.min(probe.durationSec, Number(trimEnd)) : probe.durationSec;
  let clampedSpeed = Math.min(1.6, Math.max(0.6, Number(speed) || 1.0));
  if (videoEffect === 'slow_motion') {
    clampedSpeed = Math.min(clampedSpeed, 0.72);
  }

  const primaryTrans = TRANSITION_MAP[transitionStyle] || null;
  const secondaryTrans = TRANSITION_MAP[secondaryTransition] || null;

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
      keepSegments = capKeepSegments(clipped, IS_CLOUD ? 6 : 24);
      const keptSum = keepSegments.reduce((acc, s) => acc + (s.end - s.start), 0);
      silenceInfo = {
        silenceCount: detected.silenceCount,
        removedSec: +Math.max(0, (rawEnd - startSec) - keptSum).toFixed(2)
      };
    }
  }

  // Split continuous clips into 3 rhythmic scenes when transitions or speed_ramp are active (cap at <=60s on cloud free)
  if ((autoSceneBeat && primaryTrans) || videoEffect === 'speed_ramp') {
    if (keepSegments.length === 1) {
      const span = keepSegments[0].end - keepSegments[0].start;
      if (span >= 4.5 && (!IS_CLOUD || span <= 60 || videoEffect === 'speed_ramp')) {
        const s0 = keepSegments[0].start;
        const chunk = span / 3;
        keepSegments = [
          { start: +s0.toFixed(3), end: +(s0 + chunk).toFixed(3) },
          { start: +(s0 + chunk).toFixed(3), end: +(s0 + chunk * 2).toFixed(3) },
          { start: +(s0 + chunk * 2).toFixed(3), end: +keepSegments[0].end.toFixed(3) }
        ];
      }
    }
  }

  const segSpeeds = keepSegments.map((_, idx) => {
    if (videoEffect === 'speed_ramp' && keepSegments.length >= 2) {
      return idx % 2 === 1 ? 0.72 : 1.32;
    }
    return clampedSpeed;
  });

  const isUntouched =
    keepSegments.length === 1 &&
    keepSegments[0].start <= 0.05 &&
    keepSegments[0].end >= probe.durationSec - 0.1 &&
    Math.abs(segSpeeds[0] - 1.0) < 0.01;

  if (isUntouched) {
    return { clipPath: inputPath, clipProbe: probe, silenceInfo };
  }

  const segDurs = keepSegments.map((s, idx) => (s.end - s.start) / segSpeeds[idx]);
  const canXfade =
    Boolean(primaryTrans) &&
    keepSegments.length >= 2 &&
    keepSegments.length <= 8 &&
    segDurs.every((d) => d >= 0.9);

  onProgress(
    canXfade
      ? `Đang cắt ghép ${keepSegments.length} cảnh + chuyển cảnh ${transitionStyle}${secondaryTrans ? ' / ' + secondaryTransition : ''}...`
      : `Đang ghép ${keepSegments.length} đoạn video mượt${videoEffect === 'speed_ramp' ? ' (Speed Ramp)' : ` (${clampedSpeed}x)`}...`
  );

  const parts = [];
  const concatInputs = [];
  const hasA = probe.hasAudio;
  const xfadeFps = IS_CLOUD ? 24 : 30;

  keepSegments.forEach((seg, idx) => {
    const vTag = `v${idx}`;
    const aTag = `a${idx}`;
    const sp = segSpeeds[idx];
    const speedV = Math.abs(sp - 1.0) >= 0.01 ? `,setpts=PTS/${sp.toFixed(3)}` : '';
    const fpsNorm = canXfade ? `,fps=${xfadeFps},format=yuv420p` : '';
    parts.push(`[0:v]trim=start=${seg.start}:end=${seg.end},setpts=PTS-STARTPTS${speedV}${fpsNorm}[${vTag}]`);
    concatInputs.push(`[${vTag}]`);
    if (hasA) {
      const speedA = Math.abs(sp - 1.0) >= 0.01 ? `,atempo=${sp.toFixed(3)}` : '';
      parts.push(`[0:a]atrim=start=${seg.start}:end=${seg.end},asetpts=PTS-STARTPTS${speedA}[${aTag}]`);
      concatInputs.push(`[${aTag}]`);
    }
  });

  if (canXfade) {
    let prevV = 'v0';
    let accDur = segDurs[0];
    const xfadeDurs = [];
    for (let i = 1; i < keepSegments.length; i++) {
      const chosen = secondaryTrans && i % 2 === 0 ? secondaryTrans : primaryTrans;
      const xfadeDur = Math.min(chosen.dur, Math.max(0.18, segDurs[i] * 0.35));
      xfadeDurs.push(xfadeDur);
      const nextV = `v${i}`;
      const outV = i === keepSegments.length - 1 ? 'vcat' : `vx${i}`;
      const offset = Math.max(0.1, +(accDur - xfadeDur).toFixed(3));
      parts.push(`[${prevV}][${nextV}]xfade=transition=${chosen.xfade}:duration=${xfadeDur.toFixed(2)}:offset=${offset}[${outV}]`);
      prevV = outV;
      accDur = accDur + segDurs[i] - xfadeDur;
    }
    if (hasA) {
      let prevA = 'a0';
      for (let i = 1; i < keepSegments.length; i++) {
        const nextA = `a${i}`;
        const outA = i === keepSegments.length - 1 ? 'acat' : `ax${i}`;
        parts.push(`[${prevA}][${nextA}]acrossfade=d=${xfadeDurs[i - 1].toFixed(2)}[${outA}]`);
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
  args.push('-c:v', 'libx264', '-preset', 'ultrafast', '-crf', IS_CLOUD ? '23' : '18', '-pix_fmt', 'yuv420p');
  if (IS_CLOUD) args.push('-threads', '2');
  args.push(prepPath);

  await runFfmpeg(args, workDir);
  const clipProbe = await probeVideo(prepPath);
  return { clipPath: prepPath, clipProbe, silenceInfo };
}

function buildColorGradingChain(effectPreset, baseContrast, baseBright, baseSat, vignette) {
  let c = `,eq=contrast=${baseContrast.toFixed(2)}:brightness=${baseBright.toFixed(2)}:saturation=${baseSat.toFixed(2)}`;
  if (effectPreset === 'cinematic') {
    c += ',colorbalance=rs=-0.05:gs=-0.01:bs=0.07:rh=0.05:bh=-0.03';
  } else if (effectPreset === 'warm' || effectPreset === 'warm_viral') {
    c += ',colorbalance=rs=0.08:gs=0.03:bs=-0.06:rm=0.04';
  } else if (effectPreset === 'cool' || effectPreset === 'cyber_blue') {
    c += ',colorbalance=rs=-0.05:bs=0.10:bm=0.06:bh=0.05';
  } else if (effectPreset === 'vintage') {
    c += ',eq=contrast=0.92:brightness=0.03:saturation=0.80,colorbalance=rs=0.07:gs=0.04:bs=-0.07';
  } else if (effectPreset === 'film') {
    c += ',colorbalance=gs=0.03:bs=0.02:rh=0.05:bh=-0.04,noise=alls=5:allf=t';
  } else if (effectPreset === 'documentary') {
    c += ',unsharp=3:3:0.4';
  } else if (effectPreset === 'luxury') {
    c += ',eq=contrast=1.10:brightness=-0.03:saturation=0.90,colorbalance=rs=0.04:gs=0.02:bs=-0.03:rh=0.06:gh=0.04';
  } else if (effectPreset === 'commercial') {
    c += ',eq=brightness=0.03:saturation=1.16,unsharp=5:5:0.7';
  } else if (effectPreset === 'bw_pro') {
    c += ',hue=s=0';
  }
  if (vignette) c += ',vignette=PI/6';
  return c;
}

function appendVideoEffectStage(vFilters, videoEffect, W, H) {
  const bw = Math.max(2, Math.floor(W / 8) * 2);
  const bh = Math.max(2, Math.floor(H / 8) * 2);
  if (videoEffect === 'glow_bloom') {
    vFilters.push(
      '[vcolor]split=2[vfx_a][vfx_b]',
      `[vfx_b]scale=${bw}:${bh}:flags=fast_bilinear,gblur=sigma=5,eq=brightness=0.07:contrast=1.22,scale=${W}:${H}:flags=fast_bilinear[vfx_gl]`,
      '[vfx_a][vfx_gl]blend=all_mode=screen:all_opacity=0.28[vfx]'
    );
    return;
  }
  if (videoEffect === 'lens_flare') {
    const fw = Math.max(2, Math.floor(W / 2));
    const fh = Math.max(2, Math.floor(H / 2));
    vFilters.push(
      '[vcolor]split=2[vfx_a][vfx_b]',
      `[vfx_b]crop=${fw}:${fh}:0:0,scale=${bw}:${bh}:flags=fast_bilinear,eq=brightness=0.28:saturation=1.45,colorbalance=rh=0.12:gh=0.06:bh=-0.05,gblur=sigma=8,scale=${W}:${H}:flags=fast_bilinear[vfx_fl]`,
      '[vfx_a][vfx_fl]blend=all_mode=screen:all_opacity=0.24[vfx]'
    );
    return;
  }
  if (videoEffect === 'light_rays') {
    const rh = Math.max(2, Math.floor(H / 3));
    vFilters.push(
      '[vcolor]split=2[vfx_a][vfx_b]',
      `[vfx_b]crop=${W}:${rh}:0:0,scale=${bw}:${bh}:flags=fast_bilinear,eq=brightness=0.22:contrast=1.2,colorbalance=bh=0.10:rh=0.05,gblur=sigma=7,scale=${W}:${H}:flags=fast_bilinear[vfx_lr]`,
      '[vfx_a][vfx_lr]blend=all_mode=screen:all_opacity=0.22,unsharp=5:5:0.7[vfx]'
    );
    return;
  }
  if (videoEffect === 'camera_shake') {
    const sw = Math.round((W * 1.06) / 2) * 2;
    const sh = Math.round((H * 1.06) / 2) * 2;
    vFilters.push(
      `[vcolor]scale=${sw}:${sh},crop=${W}:${H}:'(iw-ow)/2+6*sin(t*22)':'(ih-oh)/2+5*cos(t*18)'[vfx]`
    );
    return;
  }
  if (videoEffect === 'film_grain') {
    vFilters.push('[vcolor]noise=alls=14:allf=t+u[vfx]');
    return;
  }
  if (videoEffect === 'rgb_split') {
    vFilters.push('[vcolor]rgbashift=rh=-5:bh=5:rv=1:bv=-1[vfx]');
    return;
  }
  if (videoEffect === 'vhs') {
    vFilters.push('[vcolor]rgbashift=rh=-6:bh=6,noise=alls=18:allf=t,eq=saturation=0.88:contrast=1.10[vfx]');
    return;
  }
  if (videoEffect === 'blur') {
    vFilters.push('[vcolor]boxblur=2:1[vfx]');
    return;
  }
  if (videoEffect === 'sharpen') {
    vFilters.push('[vcolor]unsharp=5:5:1.15:5:5:0.0[vfx]');
    return;
  }
  if (videoEffect === 'vignette') {
    vFilters.push('[vcolor]vignette=PI/4.5[vfx]');
    return;
  }
  if (videoEffect === 'particle_depth') {
    vFilters.push('[vcolor]vignette=PI/5,noise=alls=6:allf=t,unsharp=5:5:0.8[vfx]');
    return;
  }
  vFilters.push('[vcolor]copy[vfx]');
}

/**
 * Full automated video edit pipeline:
 * 1) Silence removal + trim + speed/speed-ramp + CapCut xfade transitions
 * 2) AI Gemini subtitle generation + Motion Graphics (titleAnim, stickerBadge)
 * 3) Ratio framing, 8 CapCut Color Grading looks, Video Effects, BGM mix, and ASS burn-in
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
    secondaryTransition = 'none',
    videoEffect = 'none',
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
    titleAnim = 'pop_bounce',
    stickerBadge = 'none',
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

  // Stage 1: Cut silence & trim & CapCut transitions / Speed Ramp / Slow Motion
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
    secondaryTransition,
    videoEffect,
    noiseDb,
    minSilenceSec,
    speed,
    workDir,
    onProgress
  });

  // Stage 2: Subtitles & Motion Graphics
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

  // Stage 3: Build final render filtergraph (Color Grading + Video Effect + Motion Graphics)
  const finalHook = (hookText && hookText.trim()) ? hookText.trim() : generatedHook;
  const targetDim = resolveTargetDimensions(ratio, clipProbe.width, clipProbe.height, fastPreset);
  const { width: W, height: H } = targetDim;

  const hasAssOverlay = Boolean(
    segments.length > 0 ||
    finalHook ||
    (watermarkText && watermarkText.trim()) ||
    (stickerBadge && stickerBadge !== 'none')
  );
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
      subtitlePosition,
      titleAnim,
      stickerBadge
    });
    fs.writeFileSync(path.join(workDir, assFileName), assContent, 'utf8');
  }

  onProgress(`Đang render video chuẩn ${W}x${H} (FFmpeg: Color ${effectPreset} + FX ${videoEffect})...`);
  const vFilters = [];
  const baseContrast = Math.min(1.6, Math.max(0.6, (Number(contrast) || 1.0) + (colorBoost ? 0.05 : 0)));
  const baseBright = Math.min(0.35, Math.max(-0.35, (Number(brightness) || 0) + (colorBoost ? 0.01 : 0)));
  const baseSat = Math.min(2.0, Math.max(0.0, (Number(saturation) || 1.0) + (colorBoost ? 0.10 : 0)));
  const colorFilter = buildColorGradingChain(effectPreset, baseContrast, baseBright, baseSat, vignette);

  const safeFps = Math.max(15, Math.min(60, Math.round(clipProbe.fps || 30)));
  const allowZoompan = !IS_CLOUD && clipProbe.durationSec <= 45;
  let motionFilter = '';
  if (allowZoompan && motionStyle === 'pulse_zoom') {
    motionFilter = `,fps=${safeFps},zoompan=z='1.04+0.04*sin(on/20)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${W}x${H}:fps=${safeFps}`;
  } else if (allowZoompan && motionStyle === 'smooth_ken_burns') {
    motionFilter = `,fps=${safeFps},zoompan=z='min(1.12,1+0.0012*on)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${W}x${H}:fps=${safeFps}`;
  }

  let bgThemeFilter = 'eq=brightness=-0.12';
  if (backdropTheme === 'cyber_neon') bgThemeFilter = 'eq=brightness=-0.10,colorbalance=bs=0.14:bm=0.09:rs=-0.04';
  else if (backdropTheme === 'warm_luxury') bgThemeFilter = 'eq=brightness=-0.08,colorbalance=rs=0.08:gs=0.03:bs=-0.05';
  else if (backdropTheme === 'dark_clean') bgThemeFilter = 'eq=brightness=-0.18';

  const bgW = Math.max(16, Math.floor(W / 16) * 2);
  const bgH = Math.max(16, Math.floor(H / 16) * 2);

  if (ratio === 'keep') {
    vFilters.push(`[0:v]scale=${W}:${H}:flags=fast_bilinear${colorFilter}${motionFilter},format=yuv420p[vcolor]`);
  } else if (frameStyle === 'crop_fill') {
    vFilters.push(`[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase:flags=fast_bilinear,crop=${W}:${H}${colorFilter}${motionFilter},format=yuv420p[vcolor]`);
  } else {
    vFilters.push(
      `[0:v]split=2[bgsrc][fgsrc]`,
      `[bgsrc]scale=${bgW}:${bgH}:force_original_aspect_ratio=increase:flags=fast_bilinear,crop=${bgW}:${bgH},boxblur=3:1,${bgThemeFilter},scale=${W}:${H}:flags=fast_bilinear[bg]`,
      `[fgsrc]scale=${W}:${H}:force_original_aspect_ratio=decrease:flags=fast_bilinear${colorFilter}[fg]`,
      `[bg][fg]overlay=(W-w)/2:(H-h)/2${motionFilter},format=yuv420p[vcolor]`
    );
  }

  appendVideoEffectStage(vFilters, videoEffect, W, H);

  const fontsDir = path.join(__dirname, 'fonts');
  const hasFontsDir =
    fs.existsSync(fontsDir) && fs.readdirSync(fontsDir).some((f) => /\.(ttf|otf)$/i.test(f));
  const assOpts = hasFontsDir ? `:fontsdir='${fontsDir.replace(/\\/g, '/').replace(/:/g, '\\:')}'` : '';
  const assFilter = hasAssOverlay ? `,ass=${assFileName}${assOpts}` : '';
  vFilters.push(`[vfx]format=yuv420p${assFilter},format=yuv420p[vout]`);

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
    args.push('-map', '[aout]', '-c:a', 'aac', '-b:a', IS_CLOUD ? '128k' : '160k');
  } else {
    args.push('-an');
  }

  args.push(
    '-c:v', 'libx264',
    '-preset', (IS_CLOUD || fastPreset) ? 'ultrafast' : 'medium',
    '-crf', IS_CLOUD ? '24' : (fastPreset ? '22' : '19'),
    '-movflags', '+faststart'
  );
  if (IS_CLOUD) args.push('-threads', '2');
  args.push(outputPath);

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
