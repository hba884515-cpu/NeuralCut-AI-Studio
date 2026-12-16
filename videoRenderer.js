const fs = require('fs');
const path = require('path');
const { execFile, spawn } = require('child_process');
const { ffmpegPath, probeVideo, detectKeepSegments, extractAudioMp3 } = require('./mediaProbe');
const { transcribeAudioWithGemini, buildSegmentsFromText, buildAssSubtitleFile } = require('./aiSubtitles');
const { buildBrollClipSegment, buildLogoEndCard } = require('./brollGenerator');
const { ensureBuiltInSfx } = require('./sfxEngine');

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
  const picked = cleanLines.length <= 8
    ? cleanLines
    : [...cleanLines.slice(0, 4), '...', ...cleanLines.slice(-4)];
  const msg = picked.join(' | ') || (err && err.message) || 'Lỗi FFmpeg không xác định';
  return msg.slice(0, 600);
}

function runFfmpeg(args, cwd, timeoutMs = 12 * 60 * 1000, progressOpts = null) {
  const baseArgs = args.includes('-loglevel')
    ? [...args]
    : ['-hide_banner', '-nostats', '-loglevel', 'error', ...args];
  if (progressOpts && progressOpts.expectedDurSec > 0 && !baseArgs.includes('-progress')) {
    baseArgs.unshift('-progress', 'pipe:1');
  }

  return new Promise((resolve, reject) => {
    const startedAt = Date.now();
    const child = spawn(ffmpegPath, baseArgs, { cwd });
    let stdoutBuf = '';
    let stderrBuf = '';
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      try { child.kill('SIGTERM'); } catch (_) {}
    }, timeoutMs);

    if (child.stdout) {
      let curOutSec = 0;
      let lastEmit = 0;
      child.stdout.on('data', (chunk) => {
        stdoutBuf += chunk.toString();
        const lines = stdoutBuf.split(/[\r\n]+/);
        stdoutBuf = lines.pop() || '';
        for (const line of lines) {
          if (line.startsWith('out_time_us=') || line.startsWith('out_time_ms=')) {
            const val = Number(line.split('=')[1]);
            if (Number.isFinite(val) && val > 0) curOutSec = val / 1000000;
          } else if (line.startsWith('progress=') && progressOpts && progressOpts.onProgressMeta) {
            const now = Date.now();
            if (now - lastEmit >= 900 || line === 'progress=end') {
              lastEmit = now;
              const exp = Math.max(0.5, Number(progressOpts.expectedDurSec) || 1);
              const frac = line === 'progress=end' ? 1 : Math.min(0.99, Math.max(0, curOutSec / exp));
              const pct = Math.min(99, Math.round((progressOpts.stageStartPct || 0) + frac * (progressOpts.stageSpanPct || 50)));
              const elapsedSec = (now - startedAt) / 1000;
              let etaSec = null;
              if (line === 'progress=end') {
                etaSec = 0;
              } else if (frac >= 0.04 && elapsedSec >= 1.5) {
                const remStage = Math.max(0, Math.round((elapsedSec / frac) * (1 - frac)));
                const extraEnd = Number(progressOpts.trailingOverheadSec) || 0;
                etaSec = Math.max(1, remStage + extraEnd);
              }
              progressOpts.onProgressMeta({ pct, etaSec });
            }
          }
        }
      });
    }

    if (child.stderr) {
      child.stderr.on('data', (chunk) => {
        if (stderrBuf.length < 256 * 1024) stderrBuf += chunk.toString();
      });
    }

    child.on('error', (err) => {
      clearTimeout(timer);
      reject(new Error(formatFfmpegError(err, stderrBuf)));
    });

    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (code === 0) {
        return resolve({ stdout: stdoutBuf, stderr: stderrBuf });
      }
      const err = timedOut
        ? { killed: true, signal: 'SIGTERM', message: 'FFmpeg timeout' }
        : { signal, message: `FFmpeg exited with code ${code}` };
      err.stderr = stderrBuf;
      reject(new Error(formatFfmpegError(err, stderrBuf)));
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

function subtractCutIntervals(keepList, cuts = []) {
  if (!Array.isArray(cuts) || cuts.length === 0) return keepList;
  let result = keepList.map((s) => ({ ...s }));
  for (const cut of cuts) {
    const cs = Number(cut.startSec ?? cut.start);
    const ce = Number(cut.endSec ?? cut.end);
    if (!Number.isFinite(cs) || !Number.isFinite(ce) || ce - cs < 0.35) continue;
    const next = [];
    for (const seg of result) {
      if (ce <= seg.start + 0.05 || cs >= seg.end - 0.05) {
        next.push(seg);
      } else {
        if (cs - seg.start >= 0.45) {
          next.push({ start: +seg.start.toFixed(3), end: +cs.toFixed(3) });
        }
        if (seg.end - ce >= 0.45) {
          next.push({ start: +ce.toFixed(3), end: +seg.end.toFixed(3) });
        }
      }
    }
    if (next.length > 0) result = next;
  }
  return result;
}

/**
 * Stage 1: Trim + silence-cut + redundant-take removal + speed/speed-ramp + CapCut xfade transitions into a synced clip.
 */
async function prepareSyncedClip({
  inputPath,
  prepPath,
  probe,
  trimStart = 0,
  trimEnd = 0,
  autoCutSilence = false,
  cutSegments = [],
  autoSceneBeat = false,
  transitionStyle = 'none',
  secondaryTransition = 'none',
  videoEffect = 'none',
  noiseDb = -37,
  minSilenceSec = 0.72,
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
    onProgress('Đang rà soát & loại bỏ khoảng im lặng chết (giữ trọn câu nói)...');
    const detected = await detectKeepSegments(inputPath, { probe, noiseDb, minSilenceSec });
    const clipped = [];
    for (const seg of detected.keepSegments) {
      const s = Math.max(startSec, seg.start);
      const e = Math.min(rawEnd, seg.end);
      if (e - s >= 0.35) clipped.push({ start: +s.toFixed(3), end: +e.toFixed(3) });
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

  // Also strip explicit redundant/bad takes identified by AI Brain (e.g. camera setup, false starts)
  if (Array.isArray(cutSegments) && cutSegments.length > 0) {
    const trimmed = subtractCutIntervals(keepSegments, cutSegments);
    if (trimmed.length > 0) {
      keepSegments = capKeepSegments(trimmed, IS_CLOUD ? 6 : 24);
      const keptSum = keepSegments.reduce((acc, s) => acc + (s.end - s.start), 0);
      silenceInfo = {
        silenceCount: silenceInfo.silenceCount + cutSegments.length,
        removedSec: +Math.max(0, (rawEnd - startSec) - keptSum).toFixed(2)
      };
    }
  }

  // Only auto-split continuous scenes on silent/montage clips (never chop through spoken dialogue!)
  if (((autoSceneBeat && primaryTrans && !probe.hasAudio) || videoEffect === 'speed_ramp')) {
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
    if (IS_CLOUD && keepSegments.length === 1 && Math.abs(clampedSpeed - 1.0) <= 0.06) {
      return 1.0;
    }
    return clampedSpeed;
  });

  const isUntouched =
    keepSegments.length === 1 &&
    keepSegments[0].start <= 0.05 &&
    keepSegments[0].end >= probe.durationSec - 0.1 &&
    Math.abs(segSpeeds[0] - 1.0) < 0.01;

  if (isUntouched) {
    onProgress('⚡ Giữ nguyên clip gốc sạch — bỏ qua bước render trung gian để tăng tốc!', { pct: 34, etaSec: null });
    return { clipPath: inputPath, clipProbe: probe, silenceInfo, keepSegments, segSpeeds, isRemapped: false };
  }

  const segDurs = keepSegments.map((s, idx) => (s.end - s.start) / segSpeeds[idx]);
  const totalStage1Dur = Math.max(0.5, segDurs.reduce((a, b) => a + b, 0));
  const canXfade =
    Boolean(primaryTrans) &&
    keepSegments.length >= 2 &&
    keepSegments.length <= 8 &&
    segDurs.every((d) => d >= 0.9);

  onProgress(
    canXfade
      ? `Đang cắt ghép ${keepSegments.length} cảnh + chuyển cảnh ${transitionStyle}${secondaryTrans ? ' / ' + secondaryTransition : ''}...`
      : `Đang ghép ${keepSegments.length} đoạn video mượt${videoEffect === 'speed_ramp' ? ' (Speed Ramp)' : ` (${segSpeeds[0]}x)`}...`,
    { pct: 12, etaSec: null }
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
    const fpsNorm = canXfade ? `,fps=${xfadeFps},setsar=1,format=yuv420p` : '';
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
  args.push('-c:v', 'libx264', '-preset', 'ultrafast', '-crf', IS_CLOUD ? '25' : '18', '-pix_fmt', 'yuv420p');
  if (IS_CLOUD) args.push('-threads', '2');
  args.push(prepPath);

  await runFfmpeg(args, workDir, 12 * 60 * 1000, {
    expectedDurSec: totalStage1Dur,
    stageStartPct: 12,
    stageSpanPct: 22,
    trailingOverheadSec: IS_CLOUD ? Math.max(12, Math.round(totalStage1Dur * 1.4)) : Math.max(4, Math.round(totalStage1Dur * 0.4)),
    onProgressMeta: (m) => onProgress(null, m)
  });
  const clipProbe = await probeVideo(prepPath);
  return { clipPath: prepPath, clipProbe, silenceInfo, keepSegments, segSpeeds, isRemapped: true };
}

/**
 * Maps an original video timestamp (seconds) onto the synced post-silence-cut timeline so B-Roll, subtitles & SFX stay locked.
 */
function remapTimestamp(origSec, keepSegments = [], segSpeeds = [], fallbackMax = 120) {
  const t = Math.max(0, Number(origSec) || 0);
  if (!Array.isArray(keepSegments) || keepSegments.length === 0) return t;
  let syncedAcc = 0;
  for (let i = 0; i < keepSegments.length; i++) {
    const seg = keepSegments[i];
    const sp = Number(segSpeeds[i]) || 1.0;
    const segLenSynced = (seg.end - seg.start) / sp;
    if (t <= seg.start) {
      return +Math.min(fallbackMax, syncedAcc).toFixed(3);
    }
    if (t <= seg.end) {
      return +Math.min(fallbackMax, syncedAcc + (t - seg.start) / sp).toFixed(3);
    }
    syncedAcc += segLenSynced;
  }
  return +Math.min(fallbackMax, syncedAcc).toFixed(3);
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
function buildDirectorChunks(totalDur, brollBeats = [], punchInBeats = [], xfadeDur = 0.24) {
  const dur = Math.max(1.5, Number(totalDur) || 6);
  const cuts = new Set([0, +dur.toFixed(3)]);

  const rawValidBrolls = (Array.isArray(brollBeats) ? brollBeats : [])
    .map((b) => ({
      ...b,
      startSec: Math.max(0.9, Math.min(dur - 1.3, Number(b.startSec) || 0)),
      endSec: Math.min(dur - 0.85, (Number(b.startSec) || 0) + Math.max(1.2, Number(b.durationSec) || 2.0))
    }))
    .filter((b) => b.endSec - b.startSec >= 1.1)
    .sort((a, b) => a.startSec - b.startSec);

  const validBrolls = [];
  let lastBrollEnd = 0;
  for (const b of rawValidBrolls) {
    if (b.startSec >= lastBrollEnd + 0.9) {
      validBrolls.push(b);
      lastBrollEnd = b.endSec;
    }
  }

  for (const b of validBrolls) {
    cuts.add(+b.startSec.toFixed(3));
    cuts.add(+b.endSec.toFixed(3));
  }

  const validPunches = (Array.isArray(punchInBeats) ? punchInBeats : [])
    .map((p) => ({
      startSec: Math.max(0.9, Number(p.startSec) || 0),
      endSec: Math.min(dur - 0.85, Number(p.endSec) || 0),
      scale: Math.max(1.08, Math.min(1.14, Number(p.scale) || 1.11)),
      reason: String(p.reason || '')
    }))
    .filter((p) => p.endSec - p.startSec >= 1.2 && !validBrolls.some((b) => p.startSec < b.endSec + 0.5 && p.endSec > b.startSec - 0.5));

  for (const p of validPunches) {
    cuts.add(+p.startSec.toFixed(3));
    cuts.add(+p.endSec.toFixed(3));
  }

  const sortedPoints = Array.from(cuts).sort((a, b) => a - b);
  const rawChunks = [];
  for (let i = 0; i < sortedPoints.length - 1; i++) {
    const start = sortedPoints[i];
    const end = sortedPoints[i + 1];
    if (end - start < 0.05) continue;
    const mid = (start + end) / 2;
    const bHit = validBrolls.find((b) => mid >= b.startSec && mid <= b.endSec);
    const pHit = !bHit && validPunches.find((p) => mid >= p.startSec && mid <= p.endSec);
    rawChunks.push({
      start,
      end,
      kind: bHit ? (bHit.layout === 'pip_corner' ? 'broll_pip' : 'broll_full') : (pHit ? 'main_punch' : 'main_wide'),
      broll: bHit || null,
      punch: pHit || null
    });
  }

  // Merge ultra-short non-broll slivers (< 0.85s) into previous chunk so xfade never breaks
  const merged = [];
  for (const ch of rawChunks) {
    const prev = merged[merged.length - 1];
    if (ch.end - ch.start < 0.85 && !ch.broll && prev) {
      prev.end = ch.end;
    } else if (prev && prev.end - prev.start < 0.85 && !prev.broll) {
      prev.end = ch.end;
      prev.kind = ch.kind;
      prev.broll = ch.broll;
    } else {
      merged.push({ ...ch });
    }
  }

  // Merge any remaining sliver < minSpan into its neighbor instead of dropping footage from timeline!
  const minSpan = Math.max(0.85, xfadeDur * 2.5);
  const safeFinal = [];
  for (const ch of merged) {
    const prev = safeFinal[safeFinal.length - 1];
    if (ch.end - ch.start < minSpan && prev) {
      prev.end = ch.end;
    } else if (prev && prev.end - prev.start < minSpan) {
      prev.end = ch.end;
      prev.kind = ch.kind;
      prev.broll = ch.broll;
    } else {
      safeFinal.push({ ...ch });
    }
  }
  return safeFinal;
}

/**
 * Full automated video edit pipeline:
 * 1) Silence & redundant-take removal + trim + speed/speed-ramp + CapCut xfade transitions
 * 2) AI Gemini subtitle generation + Modern Editorial Callouts & Typography
 * 3) Director Timeline Composition (Main Wide <-> Punch-In <-> Verified B-Roll <-> PiP <-> Logo Flash)
 * 4) Color Grading + Video Effects + Synchronized SFX & selective BGM mixing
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
    cutSegments = [],
    autoSceneBeat = false,
    transitionStyle = 'none',
    secondaryTransition = 'none',
    videoEffect = 'none',
    motionStyle = 'none',
    backdropTheme = 'dark_clean',
    vignette = false,
    noiseDb = -37,
    minSilenceSec = 0.72,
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
    subTheme = 'viral_highlight',
    subtitlePosition = 'bottom',
    titleAnim = 'pop_bounce',
    stickerBadge = 'none',
    hookText = '',
    watermarkText = '',
    videoTitle = '',
    coreEntity = '',
    bgmPath: rawBgmPath = '',
    bgmVolume = 0.12,
    voiceVolume = 1.05,
    voiceoverPath: rawVoiceoverPath = '',
    storyboard = null,
    enableDirector = true,
    enableBroll = true,
    enablePunchIn = true,
    enableSfx = true,
    enableLogoEndCard = false,
    userBrollPaths = [],
    subjectTrack = [],
    variantLabels = [],
    hookLeadDirective = null,
    productRefFramePath = '',
    brollPolicy = 'allow_ai_stock',
    sfxDir = path.join(__dirname, 'sfx')
  } = options;

  let normalizedTrack = Array.isArray(subjectTrack) ? subjectTrack.map((t) => ({ ...t })) : [];
  let normalizedVariantLabels = Array.isArray(variantLabels) ? variantLabels.map((v) => ({ ...v })) : [];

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

  const isStaticImage = /\.(png|jpe?g|webp)$/i.test(inputPath);
  if (isStaticImage) {
    onProgress('🎬 Đang biến bức ảnh thành cảnh quay chuyển động mượt (AI Virtual Camera)...');
    const imgClipPath = path.resolve(workDir, 'img_source.mp4');
    const dur = Math.min(25, Math.max(4, Number(imageDurationSec) || 10));
    const camExpr = motionStyle === 'pulse_zoom'
      ? `scale=trunc(min(1280\\,iw)*1.12/2)*2:-2,crop=w='trunc(iw/1.12/2)*2':h='trunc(ih/1.12/2)*2':x='(iw-ow)/2*(1-0.6*sin(PI*t/${dur.toFixed(2)}))':y='(ih-oh)/2*(1-0.6*sin(PI*t/${dur.toFixed(2)}))',setsar=1,format=yuv420p`
      : `scale=trunc(min(1280\\,iw)*1.12/2)*2:-2,crop=w='trunc(iw/1.12/2)*2':h='trunc(ih/1.12/2)*2':x='(iw-ow)*min(1\\,t/${dur.toFixed(2)})':y='(ih-oh)*0.35*min(1\\,t/${dur.toFixed(2)})',setsar=1,format=yuv420p`;
    await runFfmpeg([
      '-y', '-loop', '1', '-framerate', '24', '-i', inputPath,
      '-t', String(dur),
      '-vf', camExpr,
      '-c:v', 'libx264', '-preset', 'ultrafast', '-r', '24', imgClipPath
    ], workDir);
    inputPath = imgClipPath;
  }

  onProgress('Đang đọc thông số nguồn media...');
  const origProbe = await probeVideo(inputPath);

  const hasDirectorPlan = Boolean(enableDirector && storyboard);

  // Stage 1: Cut silence & trim (skip Stage 1 xfade split if Director timeline handles multi-scene B-Roll cuts!)
  const prepPath = path.resolve(workDir, 'prep_clip.mp4');
  const { clipPath, clipProbe, silenceInfo, keepSegments, segSpeeds, isRemapped } = await prepareSyncedClip({
    inputPath,
    prepPath,
    probe: origProbe,
    trimStart,
    trimEnd,
    autoCutSilence,
    cutSegments,
    autoSceneBeat: hasDirectorPlan ? false : autoSceneBeat,
    transitionStyle: hasDirectorPlan ? 'none' : transitionStyle,
    secondaryTransition: hasDirectorPlan ? 'none' : secondaryTransition,
    videoEffect,
    noiseDb,
    minSilenceSec,
    speed,
    workDir,
    onProgress
  });

  const maxClipDur = Math.max(1.5, Number(clipProbe.durationSec) || 6);
  const remapTs = (t) => (isRemapped ? remapTimestamp(t, keepSegments, segSpeeds, maxClipDur) : Math.min(maxClipDur, Math.max(0, Number(t) || 0)));

  let activeStoryboard = storyboard ? JSON.parse(JSON.stringify(storyboard)) : null;
  if (hasDirectorPlan && activeStoryboard && isRemapped) {
    if (Array.isArray(activeStoryboard.brollBeats)) {
      activeStoryboard.brollBeats = activeStoryboard.brollBeats
        .map((b) => {
          const st = remapTs(b.startSec);
          const en = remapTs((Number(b.startSec) || 0) + (Number(b.durationSec) || 2.0));
          return { ...b, startSec: st, durationSec: +Math.max(1.2, en - st).toFixed(2) };
        })
        .filter((b) => b.startSec < maxClipDur - 1.0);
    }
    if (Array.isArray(activeStoryboard.punchInBeats)) {
      activeStoryboard.punchInBeats = activeStoryboard.punchInBeats
        .map((p) => ({ ...p, startSec: remapTs(p.startSec), endSec: remapTs(p.endSec) }))
        .filter((p) => p.endSec - p.startSec >= 0.9);
    }
    if (Array.isArray(activeStoryboard.keywordCallouts)) {
      activeStoryboard.keywordCallouts = activeStoryboard.keywordCallouts
        .map((c) => ({ ...c, startSec: remapTs(c.startSec), endSec: remapTs(c.endSec) }))
        .filter((c) => c.endSec - c.startSec >= 0.7);
    }
    if (Array.isArray(activeStoryboard.sfxCues)) {
      activeStoryboard.sfxCues = activeStoryboard.sfxCues
        .map((q) => ({ ...q, timeSec: remapTs(q.timeSec) }))
        .filter((q) => q.timeSec >= 0 && q.timeSec < maxClipDur - 0.1);
    }
    if (normalizedTrack.length > 0) {
      normalizedTrack = normalizedTrack
        .map((t) => ({ ...t, startSec: remapTs(t.startSec), endSec: remapTs(t.endSec) }))
        .filter((t) => t.endSec > t.startSec + 0.1);
    }
    if (normalizedVariantLabels.length > 0) {
      normalizedVariantLabels = normalizedVariantLabels
        .map((v) => ({ ...v, startSec: remapTs(v.startSec), endSec: remapTs(v.endSec) }))
        .filter((v) => v.endSec > v.startSec + 0.3);
    }
  }

  const resolveTrackFocus = (ts) => {
    if (!normalizedTrack.length) return { cx: 0.5, cy: 0.44 };
    const hit = normalizedTrack.find((t) => ts >= t.startSec && ts <= t.endSec);
    if (hit) return { cx: Number(hit.cx) || 0.5, cy: Number(hit.cy) || 0.44 };
    let best = normalizedTrack[0];
    let minDist = Infinity;
    for (const t of normalizedTrack) {
      const mid = ((Number(t.startSec) || 0) + (Number(t.endSec) || 0)) * 0.5;
      const d = Math.abs(ts - mid);
      if (d < minDist) {
        minDist = d;
        best = t;
      }
    }
    return { cx: Number(best.cx) || 0.5, cy: Number(best.cy) || 0.44 };
  };

  const buildDynamicCropCoords = (trackList) => {
    if (!Array.isArray(trackList) || trackList.length === 0) {
      return { xExpr: '(iw-ow)/2', yExpr: '(ih-oh)/2' };
    }
    const clamped = trackList.slice(0, 8).map((t) => ({
      startSec: Math.max(0, Number(t.startSec) || 0),
      endSec: Math.max(0.1, Number(t.endSec) || 999),
      cx: Math.max(0.15, Math.min(0.85, Number(t.cx) || 0.5)),
      cy: Math.max(0.15, Math.min(0.85, Number(t.cy) || 0.44))
    }));
    const buildPiecewise = (key, fallbackVal) => {
      let expr = fallbackVal.toFixed(3);
      for (let k = clamped.length - 1; k >= 0; k--) {
        const sp = clamped[k];
        if (k === clamped.length - 1) {
          expr = sp[key].toFixed(3);
        } else {
          expr = `if(lt(t\\,${sp.endSec.toFixed(2)})\\,${sp[key].toFixed(3)}\\,${expr})`;
        }
      }
      return expr;
    };
    const cxExpr = buildPiecewise('cx', clamped[0].cx);
    const cyExpr = buildPiecewise('cy', clamped[0].cy);
    return {
      xExpr: `max(0\\,min(iw-ow\\,iw*(${cxExpr})-ow/2))`,
      yExpr: `max(0\\,min(ih-oh\\,ih*(${cyExpr})-oh/2))`
    };
  };

  // Stage 2: Subtitles & Motion Graphics
  let segments = [];
  let generatedHook = '';
  let generatedCaption = '';
  let aiWarning = '';

  const normalizeSubTiming = (list) => {
    const sorted = (Array.isArray(list) ? list : [])
      .map((s) => ({
        startSec: Math.max(0, Number(s.startSec) || 0),
        endSec: Math.max(0.25, Number(s.endSec) || 0),
        text: String(s.text || '').trim(),
        keywords: Array.isArray(s.keywords) ? s.keywords : [],
        position: s.position || '',
        emphasisScale: Number.isFinite(Number(s.emphasisScale)) ? Number(s.emphasisScale) : 1.0
      }))
      .filter((s) => s.text && s.endSec > s.startSec + 0.12)
      .sort((a, b) => a.startSec - b.startSec);
    for (let i = 0; i < sorted.length - 1; i++) {
      if (sorted[i].endSec > sorted[i + 1].startSec - 0.04) {
        sorted[i].endSec = +Math.max(sorted[i].startSec + 0.25, sorted[i + 1].startSec - 0.04).toFixed(2);
      }
    }
    return sorted;
  };

  if (Array.isArray(subSegmentsOverride) && subSegmentsOverride.length > 0) {
    const mapped = isRemapped
      ? subSegmentsOverride
          .map((s) => ({ ...s, startSec: remapTs(s.startSec), endSec: remapTs(s.endSec) }))
          .filter((s) => s.endSec > s.startSec + 0.15)
      : subSegmentsOverride;
    segments = normalizeSubTiming(mapped);
  } else if (manualSubtitlesText && manualSubtitlesText.trim()) {
    onProgress('Đang căn chỉnh mốc thời gian phụ đề từ kịch bản bạn nhập...');
    segments = normalizeSubTiming(buildSegmentsFromText(manualSubtitlesText, clipProbe.durationSec));
  }

  const lastSubEnd = segments.length > 0 ? Math.max(...segments.map((s) => Number(s.endSec) || 0)) : 0;
  const coveredSubDur = segments.reduce((acc, s) => acc + Math.max(0, (Number(s.endSec) || 0) - (Number(s.startSec) || 0)), 0);
  const incompleteSpeechSubs =
    segments.length === 0 ||
    (clipProbe.durationSec >= 9 && segments.length <= 1) ||
    (clipProbe.durationSec >= 18 && lastSubEnd < clipProbe.durationSec * 0.55) ||
    (clipProbe.durationSec >= 20 && (coveredSubDur < clipProbe.durationSec * 0.58 || segments.length < Math.floor(clipProbe.durationSec / 7.5)));

  if (autoSubtitles && (!manualSubtitlesText || !manualSubtitlesText.trim()) && clipProbe.hasAudio && incompleteSpeechSubs) {
    try {
      onProgress('Đang tách âm thanh để Gemini AI nghe & đồng bộ phụ đề theo từng chữ nói...');
      const mp3Path = path.join(workDir, 'speech.mp3');
      await extractAudioMp3(clipPath, mp3Path);
      const aiRes = await transcribeAudioWithGemini(mp3Path, { durationSec: clipProbe.durationSec });
      if (Array.isArray(aiRes.segments) && aiRes.segments.length > 0) {
        segments = normalizeSubTiming(aiRes.segments);
      }
      if (!generatedHook) generatedHook = aiRes.hookTitle || '';
      if (!generatedCaption) generatedCaption = aiRes.socialCaption || '';
      onProgress(`AI đã đồng bộ ${segments.length} phân đoạn văn bản theo giọng nói.`);
    } catch (err) {
      aiWarning = `AI chưa tạo được phụ đề (${err.message}). Tiếp tục xuất video với các hiệu ứng còn lại.`;
      onProgress(aiWarning);
    }
  } else if (autoSubtitles && !clipProbe.hasAudio && segments.length === 0) {
    aiWarning = 'Video không có âm thanh nên bỏ qua bước AI nghe chép phụ đề.';
  }

  // Stage 3: Build B-Roll Cutaway Clips & Logo End-Card (if Director Mode is active)
  const targetDim = resolveTargetDimensions(ratio, clipProbe.width, clipProbe.height, fastPreset);
  const { width: W, height: H } = targetDim;
  const safeFps = IS_CLOUD ? 24 : Math.max(20, Math.min(30, Math.round(clipProbe.fps || 25)));
  const xfadeDur = 0.24;

  let brollClips = [];
  let brollSources = [];
  let logoEndCardPath = '';
  let directorChunks = [];

  if (hasDirectorPlan && activeStoryboard) {
    const allBeats = Array.isArray(activeStoryboard.brollBeats) ? activeStoryboard.brollBeats : [];
    const fallbackAuthenticBeat = (
      enableBroll &&
      allBeats.length === 0 &&
      !isStaticImage &&
      clipProbe.durationSec >= 8 &&
      brollPolicy === 'authentic_only'
    )
      ? [{
          startSec: +(clipProbe.durationSec * 0.56).toFixed(2),
          durationSec: 2.2,
          topic: `Cận cảnh ${coreEntity || videoTitle || 'chủ thể'}`,
          imagePrompt: `${coreEntity || videoTitle || 'subject'} authentic close-up`,
          searchQuery: coreEntity || videoTitle || '',
          syncReason: 'Cận cảnh crop bám chủ thể giữ nhịp chuyển cảnh mượt mà',
          layout: activeStoryboard.directorMode === 'pip_expert' ? 'pip_corner' : 'fullscreen',
          transitionIn: 'fade',
          transitionOut: 'fade',
          cropScale: 0.62,
          isSourceCrop: true
        }]
      : [];
    const effectiveBeats = allBeats.length > 0 ? allBeats : fallbackAuthenticBeat;
    const rawBrolls = enableBroll
      ? effectiveBeats.slice(0, IS_CLOUD ? 2 : 4)
      : effectiveBeats.filter((b) => b.isSourceCrop).slice(0, IS_CLOUD ? 2 : 4);
    const rawPunches = enablePunchIn ? (activeStoryboard.punchInBeats || []).slice(0, IS_CLOUD ? 3 : 5) : [];
    directorChunks = buildDirectorChunks(clipProbe.durationSec, rawBrolls, rawPunches, xfadeDur);

    const brollChunks = directorChunks.filter((c) => c.broll);
    if (brollChunks.length > 0) {
      for (let i = 0; i < brollChunks.length; i++) {
        const bPct = 36 + Math.round((i / brollChunks.length) * 10);
        onProgress(`🎬 Đang dựng cảnh minh họa ${i + 1}/${brollChunks.length}: ${brollChunks[i].broll.topic || 'cận cảnh'}...`, { pct: bPct });
        const ch = brollChunks[i];
        const bDurWithTail = +(ch.end - ch.start + xfadeDur + 0.2).toFixed(2);
        const beatCopy = { ...ch.broll, durationSec: bDurWithTail };
        const trackedFocus = resolveTrackFocus(ch.start + bDurWithTail * 0.5);
        const clipOut = await buildBrollClipSegment({
          beat: beatCopy,
          idx: i,
          workDir,
          width: W,
          height: H,
          fps: safeFps,
          ratio,
          userBrollPaths,
          sourceVideoPath: clipPath,
          productRefFramePath,
          focusPoint: trackedFocus,
          videoTitle,
          coreEntity,
          brollPolicy: beatCopy.isSourceCrop ? 'authentic_only' : brollPolicy
        });
        ch.brollClipPath = clipOut;
        brollClips.push(clipOut);
        brollSources.push({
          topic: ch.broll.topic || `Cảnh ${i + 1}`,
          sourceType: beatCopy._resolvedSourceType || 'source_bcam',
          isTrackedCrop: Boolean(beatCopy._isTrackedCrop || beatCopy.isSourceCrop)
        });
      }
    }

    if (enableLogoEndCard) {
      onProgress('🏷️ Đang tạo Brand Logo Flash End-Card...', { pct: 47 });
      const fontsDir = path.join(__dirname, 'fonts');
      logoEndCardPath = await buildLogoEndCard({
        brandText: watermarkText || 'NEURALCUT AI',
        width: W,
        height: H,
        fps: safeFps,
        workDir,
        fontsDir
      });
    }
  }

  // Build ASS subtitles + Video 5 style two-tone Keyword Callouts + Variant Comparison Badges
  const finalHook = (hookText && hookText.trim()) ? hookText.trim() : generatedHook;
  const keywordCallouts = hasDirectorPlan && activeStoryboard && Array.isArray(activeStoryboard.keywordCallouts)
    ? activeStoryboard.keywordCallouts
    : [];

  const bodyDurSec = Math.max(1, Number(clipProbe.durationSec) || 6);
  const hookXfade = Math.min(0.28, xfadeDur);
  const canUseHookLead = Boolean(
    !isStaticImage &&
    hookLeadDirective &&
    hookLeadDirective.leadMode === 'prepend_visual_hook' &&
    bodyDurSec >= 7
  );
  const hookDur = canUseHookLead ? Math.max(1.8, Math.min(2.8, Number(hookLeadDirective.durationSec) || 2.2)) : 0;
  const rawHookSrcStart = canUseHookLead ? remapTs(hookLeadDirective.sourceStartSec) : 0;
  const hookSrcStart = canUseHookLead ? +Math.max(0.2, Math.min(Math.max(0.2, bodyDurSec - hookDur), rawHookSrcStart)).toFixed(3) : 0;
  const hookSrcEnd = canUseHookLead ? +Math.min(bodyDurSec, hookSrcStart + hookDur).toFixed(3) : 0;
  const hasHookLead = Boolean(canUseHookLead && hookSrcEnd - hookSrcStart >= 1.5);
  const hookOffset = hasHookLead ? +Math.max(0.5, hookDur - hookXfade).toFixed(3) : 0;

  if (!finalHook && hookLeadDirective && hookLeadDirective.hookText) {
    finalHook = String(hookLeadDirective.hookText).trim();
  }

  const assSegments = hasHookLead
    ? segments.map((s) => ({ ...s, startSec: +(s.startSec + hookOffset).toFixed(2), endSec: +(s.endSec + hookOffset).toFixed(2) }))
    : segments;
  const assCallouts = hasHookLead
    ? keywordCallouts.map((c) => ({ ...c, startSec: +(c.startSec + hookOffset).toFixed(2), endSec: +(c.endSec + hookOffset).toFixed(2) }))
    : keywordCallouts;
  const assVariantLabels = hasHookLead
    ? normalizedVariantLabels.map((v) => ({ ...v, startSec: +(v.startSec + hookOffset).toFixed(2), endSec: +(v.endSec + hookOffset).toFixed(2) }))
    : normalizedVariantLabels;
  const hookDisplayDur = hookLeadDirective?.durationSec
    ? Math.max(2.0, Math.min(3.4, Number(hookLeadDirective.durationSec) + 0.35))
    : 3.2;

  const hasAssOverlay = Boolean(
    assSegments.length > 0 ||
    assCallouts.length > 0 ||
    assVariantLabels.length > 0 ||
    finalHook ||
    (watermarkText && watermarkText.trim()) ||
    (stickerBadge && stickerBadge !== 'none')
  );
  const assFileName = 'overlay.ass';
  if (hasAssOverlay) {
    const assContent = buildAssSubtitleFile({
      width: W,
      height: H,
      durationSec: bodyDurSec + hookOffset,
      segments: assSegments,
      callouts: assCallouts,
      variantLabels: assVariantLabels,
      subjectTrack: normalizedTrack,
      hookText: finalHook,
      hookDurationSec: hookDisplayDur,
      hookKeywords: Array.isArray(hookLeadDirective?.keywords) ? hookLeadDirective.keywords : [],
      hookSafePlacement: hookLeadDirective?.safePlacement || null,
      watermarkText: watermarkText ? watermarkText.trim() : '',
      theme: subTheme,
      subtitlePosition,
      titleAnim,
      stickerBadge
    });
    fs.writeFileSync(path.join(workDir, assFileName), assContent, 'utf8');
  }

  onProgress(`Đang render & hòa trộn âm thanh chuẩn ${W}x${H} (FFmpeg)...`, { pct: 50 });
  const vFilters = [];
  const baseContrast = Math.min(1.6, Math.max(0.6, (Number(contrast) || 1.0) + (colorBoost ? 0.05 : 0)));
  const baseBright = Math.min(0.35, Math.max(-0.35, (Number(brightness) || 0) + (colorBoost ? 0.01 : 0)));
  const baseSat = Math.min(2.0, Math.max(0.0, (Number(saturation) || 1.0) + (colorBoost ? 0.10 : 0)));
  const colorFilter = buildColorGradingChain(effectPreset, baseContrast, baseBright, baseSat, vignette);

  let bgThemeFilter = 'eq=brightness=-0.12';
  if (backdropTheme === 'cyber_neon') bgThemeFilter = 'eq=brightness=-0.10,colorbalance=bs=0.14:bm=0.09:rs=-0.04';
  else if (backdropTheme === 'warm_luxury') bgThemeFilter = 'eq=brightness=-0.08,colorbalance=rs=0.08:gs=0.03:bs=-0.05';
  else if (backdropTheme === 'dark_clean') bgThemeFilter = 'eq=brightness=-0.18';

  const bgW = Math.max(16, Math.floor(W / 16) * 2);
  const bgH = Math.max(16, Math.floor(H / 16) * 2);

  const allowZoompan = !IS_CLOUD && !hasDirectorPlan && clipProbe.durationSec <= 45;
  let motionFilter = '';
  if (allowZoompan && motionStyle === 'pulse_zoom') {
    motionFilter = `,fps=${safeFps},zoompan=z='1.04+0.04*sin(on/20)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${W}x${H}:fps=${safeFps}`;
  } else if (allowZoompan && motionStyle === 'smooth_ken_burns') {
    motionFilter = `,fps=${safeFps},zoompan=z='min(1.12,1+0.0012*on)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${W}x${H}:fps=${safeFps}`;
  }

  // Build base [vbase] from [0:v] with Object/Subject-Tracked Smart Reframing
  const srcAspect = (Number(clipProbe.width) || W) / Math.max(1, Number(clipProbe.height) || H);
  const dstAspect = W / Math.max(1, H);
  const sameAspect = Math.abs(srcAspect - dstAspect) < 0.04;
  const hasOffCenterTrack = normalizedTrack.some((t) => Math.abs((Number(t.cx) || 0.5) - 0.5) >= 0.07 || Math.abs((Number(t.cy) || 0.46) - 0.46) >= 0.12);

  if (ratio === 'keep' || sameAspect) {
    vFilters.push(`[0:v]scale=${W}:${H}:flags=fast_bilinear${colorFilter}${motionFilter},fps=${safeFps},setsar=1,format=yuv420p[vbase]`);
  } else if (frameStyle === 'crop_fill' || frameStyle === 'smart_reframe' || (frameStyle !== 'blur_fit' && hasOffCenterTrack)) {
    const { xExpr, yExpr } = buildDynamicCropCoords(normalizedTrack);
    vFilters.push(`[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase:flags=fast_bilinear,crop=w=${W}:h=${H}:x='${xExpr}':y='${yExpr}'${colorFilter}${motionFilter},fps=${safeFps},setsar=1,format=yuv420p[vbase]`);
  } else {
    vFilters.push(
      `[0:v]split=2[bgsrc][fgsrc]`,
      `[bgsrc]scale=${bgW}:${bgH}:force_original_aspect_ratio=increase:flags=fast_bilinear,crop=${bgW}:${bgH},boxblur=3:1,${bgThemeFilter},scale=${W}:${H}:flags=fast_bilinear[bg]`,
      `[fgsrc]scale=${W}:${H}:force_original_aspect_ratio=decrease:flags=fast_bilinear${colorFilter}[fg]`,
      `[bg][fg]overlay=(W-w)/2:(H-h)/2${motionFilter},fps=${safeFps},setsar=1,format=yuv420p[vbase]`
    );
  }

  const args = ['-y', '-i', clipPath];
  let nextIdx = 1;

  const bodyBaseLabel = hasHookLead ? 'vbase_body' : 'vbase';
  if (hasHookLead) {
    const hScale = Math.max(0.58, Math.min(0.92, Number(hookLeadDirective.cropScale) || 0.78));
    const hCw = Math.max(64, Math.round((W * hScale) / 2) * 2);
    const hCh = Math.max(64, Math.round((H * hScale) / 2) * 2);
    const hFx = Math.max(0.15, Math.min(0.85, Number(hookLeadDirective.focusCx) || 0.5));
    const hFy = Math.max(0.15, Math.min(0.85, Number(hookLeadDirective.focusCy) || 0.48));
    const hCx = Math.max(0, Math.min(W - hCw, Math.round(W * hFx - hCw / 2)));
    const hCy = Math.max(0, Math.min(H - hCh, Math.round(H * hFy - hCh / 2)));
    vFilters.push(
      `[vbase]split=2[vbase_hook][vbase_body]`,
      `[vbase_hook]trim=start=${hookSrcStart}:end=${hookSrcEnd},setpts=PTS-STARTPTS,crop=w=${hCw}:h=${hCh}:x=${hCx}:y=${hCy},scale=${W}:${H}:flags=fast_bilinear,fps=${safeFps},setsar=1,format=yuv420p[hookseg]`
    );
  }

  // Compose Director Multi-Scene Timeline (Main <-> B-Roll <-> PiP <-> Punch-In <-> Logo EndCard)
  const useMultiChunkDirector = hasDirectorPlan && (directorChunks.length >= 2 || Boolean(logoEndCardPath));
  if (useMultiChunkDirector) {
    const mainNeededIndices = [];
    directorChunks.forEach((ch, idx) => {
      if (!ch.broll || ch.kind === 'broll_pip') mainNeededIndices.push(idx);
    });

    const splitLabels = mainNeededIndices.map((idx) => `[ms${idx}]`).join('');
    if (mainNeededIndices.length === 1) {
      vFilters.push(`[${bodyBaseLabel}]copy[ms${mainNeededIndices[0]}]`);
    } else if (mainNeededIndices.length > 1) {
      vFilters.push(`[${bodyBaseLabel}]split=${mainNeededIndices.length}${splitLabels}`);
    }

    const totalClipDur = Number(clipProbe.durationSec) || 6;
    const zoomUpW = Math.max(2, Math.round((W * 1.4) / 2) * 2);
    const zoomUpH = Math.max(2, Math.round((H * 1.4) / 2) * 2);
    const pipW = Math.max(80, Math.round((W * 0.30) / 2) * 2);
    const pipH = Math.max(80, Math.round((H * 0.30) / 2) * 2);
    const pipY = Math.round(H * 0.14);
    const segDurs = [];

    for (let i = 0; i < directorChunks.length; i++) {
      const ch = directorChunks[i];
      const hasNextTransition = i < directorChunks.length - 1 || Boolean(logoEndCardPath);
      const tailEnd = hasNextTransition ? Math.min(totalClipDur, +(ch.end + xfadeDur).toFixed(3)) : ch.end;
      const segDur = Math.max(0.5, +(tailEnd - ch.start).toFixed(3));
      segDurs.push(segDur);

      if (ch.kind === 'main_wide') {
        vFilters.push(`[ms${i}]trim=start=${ch.start}:end=${tailEnd},setpts=PTS-STARTPTS,fps=${safeFps},setsar=1,format=yuv420p[seg${i}]`);
      } else if (ch.kind === 'main_punch') {
        const delta = Math.max(0.08, Math.min(0.16, (Number(ch.punch && ch.punch.scale) || 1.11) - 1.0));
        const framesTotal = Math.max(12, Math.round(segDur * safeFps));
        const pTrack = resolveTrackFocus((ch.start + ch.end) * 0.5);
        const pCx = Number.isFinite(Number(ch.punch?.focusCx)) ? Math.max(0.15, Math.min(0.85, Number(ch.punch.focusCx))) : pTrack.cx;
        const pCy = Number.isFinite(Number(ch.punch?.focusCy)) ? Math.max(0.15, Math.min(0.85, Number(ch.punch.focusCy))) : pTrack.cy;
        const isZoomOut = ch.punch?.zoomType === 'zoom_out';
        const easeZoom = isZoomOut
          ? `1+${delta.toFixed(3)}*(1-pow(min(1\\,in/${framesTotal})\\,1.45))`
          : `1+${delta.toFixed(3)}*if(lt(in/${framesTotal}\\,0.34)\\,1-pow(1-in/(0.34*${framesTotal})\\,3)\\,if(lt(in/${framesTotal}\\,0.74)\\,1\\,1-pow(min(1\\,(in/${framesTotal}-0.74)/0.26)\\,2)))`;
        vFilters.push(
          `[ms${i}]fps=${safeFps},trim=start=${ch.start}:end=${tailEnd},setpts=PTS-STARTPTS,scale=${zoomUpW}:${zoomUpH}:flags=fast_bilinear,zoompan=z='${easeZoom}':x='iw*${pCx.toFixed(3)}-(iw/zoom*${pCx.toFixed(3)})':y='ih*${pCy.toFixed(3)}-(ih/zoom*${pCy.toFixed(3)})':d=1:s=${W}x${H}:fps=${safeFps},setsar=1,format=yuv420p[seg${i}]`
        );
      } else if (ch.kind === 'broll_full' && ch.brollClipPath) {
        const bIdx = nextIdx++;
        args.push('-i', ch.brollClipPath);
        vFilters.push(`[${bIdx}:v]trim=0:${segDur},setpts=PTS-STARTPTS,fps=${safeFps},setsar=1,format=yuv420p[seg${i}]`);
      } else if (ch.kind === 'broll_pip' && ch.brollClipPath) {
        const bIdx = nextIdx++;
        args.push('-i', ch.brollClipPath);
        vFilters.push(
          `[${bIdx}:v]trim=0:${segDur},setpts=PTS-STARTPTS,fps=${safeFps},setsar=1,format=yuv420p[brbg${i}]`,
          `[ms${i}]trim=start=${ch.start}:end=${tailEnd},setpts=PTS-STARTPTS,scale=${pipW}:${pipH}:flags=fast_bilinear,pad=iw+6:ih+6:3:3:#00e5ff,fps=${safeFps},setsar=1[pipfg${i}]`,
          `[brbg${i}][pipfg${i}]overlay=W-w-16:${pipY}:shortest=1,fps=${safeFps},setsar=1,format=yuv420p[seg${i}]`
        );
      } else {
        vFilters.push(`[ms${i}]trim=start=${ch.start}:end=${tailEnd},setpts=PTS-STARTPTS,fps=${safeFps},setsar=1,format=yuv420p[seg${i}]`);
      }
    }

    const bodyColorLabel = hasHookLead ? 'vcolor_body' : 'vcolor';
    if (directorChunks.length === 1 && !logoEndCardPath) {
      vFilters.push(`[seg0]copy[${bodyColorLabel}]`);
    } else {
      let prevLabel = 'seg0';
      let accDur = segDurs[0];
      for (let i = 1; i < directorChunks.length; i++) {
        const ch = directorChunks[i];
        const prevCh = directorChunks[i - 1];
        const isMainToMain = !ch.broll && !prevCh.broll;
        const reqTrans = isMainToMain ? 'dissolve' : (ch.broll ? ch.broll.transitionIn : (prevCh.broll ? prevCh.broll.transitionOut : transitionStyle));
        const mapped = TRANSITION_MAP[reqTrans] || TRANSITION_MAP[transitionStyle] || TRANSITION_MAP.fade;
        const nextLabel = `seg${i}`;
        const isLastBeforeLogo = i === directorChunks.length - 1 && !logoEndCardPath;
        const outLabel = isLastBeforeLogo ? bodyColorLabel : `vx${i}`;
        const offset = Math.max(0.1, +(accDur - xfadeDur).toFixed(3));
        vFilters.push(`[${prevLabel}][${nextLabel}]xfade=transition=${mapped.xfade}:duration=${xfadeDur.toFixed(2)}:offset=${offset}[${outLabel}]`);
        prevLabel = outLabel;
        accDur = offset + segDurs[i];
      }

      if (logoEndCardPath) {
        const lIdx = nextIdx++;
        args.push('-i', logoEndCardPath);
        vFilters.push(`[${lIdx}:v]fps=${safeFps},setsar=1,format=yuv420p[seglogo]`);
        const logoOffset = Math.max(0.3, +(accDur - xfadeDur).toFixed(3));
        vFilters.push(`[${prevLabel}][seglogo]xfade=transition=fadewhite:duration=${xfadeDur.toFixed(2)}:offset=${logoOffset}[${bodyColorLabel}]`);
      }
    }
  } else {
    const bodyColorLabel = hasHookLead ? 'vcolor_body' : 'vcolor';
    vFilters.push(`[${bodyBaseLabel}]copy[${bodyColorLabel}]`);
  }

  if (hasHookLead) {
    const reqHookTrans = hookLeadDirective?.continuity?.transitionToMain || 'fade';
    const mappedHookTrans = TRANSITION_MAP[reqHookTrans] || TRANSITION_MAP.fade;
    vFilters.push(`[hookseg][vcolor_body]xfade=transition=${mappedHookTrans.xfade}:duration=${hookXfade.toFixed(2)}:offset=${hookOffset}[vcolor]`);
  }

  appendVideoEffectStage(vFilters, videoEffect, W, H);

  const fontsDir = path.join(__dirname, 'fonts');
  const hasFontsDir =
    fs.existsSync(fontsDir) && fs.readdirSync(fontsDir).some((f) => /\.(ttf|otf)$/i.test(f));
  const assOpts = hasFontsDir ? `:fontsdir='${fontsDir.replace(/\\/g, '/').replace(/:/g, '\\:')}'` : '';
  const assFilter = hasAssOverlay ? `,ass=${assFileName}${assOpts}` : '';
  vFilters.push(`[vfx]format=yuv420p${assFilter},format=yuv420p[vout]`);

  // Audio Stage: Original Voice + AI Voiceover + BGM + Synchronized SFX Hits
  const hasVoiceover = Boolean(voiceoverPath && fs.existsSync(voiceoverPath));
  const hasBgm = Boolean(bgmPath && fs.existsSync(bgmPath));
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

  const safeBgmVol = Math.min(0.8, Math.max(0.02, Number(bgmVolume) || 0.14));
  const safeVoiceVol = Math.min(2.0, Math.max(0.1, Number(voiceVolume) || 1.05));
  const bodyAudioTrim = Math.max(1, bodyDurSec).toFixed(2);
  const durCap = +(Math.max(1, bodyDurSec) + hookOffset).toFixed(2);
  const fadeOutSt = Math.max(0.2, durCap - 0.75).toFixed(2);
  const hookDelayMs = hasHookLead ? Math.max(10, Math.round(hookOffset * 1000)) : 0;
  const hookDelayFilter = hookDelayMs > 0 ? `,adelay=${hookDelayMs}|${hookDelayMs}` : '';

  const audioLabels = [];
  const speechBusInputs = [];
  if (clipProbe.hasAudio) {
    const origVol = hasVoiceover ? Math.min(0.45, safeVoiceVol * 0.35) : safeVoiceVol;
    vFilters.push(`[0:a]aresample=44100,aformat=channel_layouts=stereo,volume=${origVol.toFixed(2)},atrim=0:${bodyAudioTrim},asetpts=PTS-STARTPTS${hookDelayFilter}[va]`);
    audioLabels.push('[va]');
    speechBusInputs.push('[va]');
  }
  if (hasVoiceover) {
    vFilters.push(`[${voiceoverIdx}:a]aresample=44100,aformat=channel_layouts=stereo,volume=1.35,atrim=0:${bodyAudioTrim},asetpts=PTS-STARTPTS${hookDelayFilter}[voa]`);
    audioLabels.push('[voa]');
    speechBusInputs.push('[voa]');
  }
  if (hasBgm) {
    if (speechBusInputs.length > 0) {
      if (speechBusInputs.length === 1) {
        vFilters.pop();
        const prevRule = speechBusInputs[0] === '[va]'
          ? `[0:a]aresample=44100,aformat=channel_layouts=stereo,volume=${(hasVoiceover ? Math.min(0.45, safeVoiceVol * 0.35) : safeVoiceVol).toFixed(2)},atrim=0:${bodyAudioTrim},asetpts=PTS-STARTPTS${hookDelayFilter},asplit=2[va][sp_sc]`
          : `[${voiceoverIdx}:a]aresample=44100,aformat=channel_layouts=stereo,volume=1.35,atrim=0:${bodyAudioTrim},asetpts=PTS-STARTPTS${hookDelayFilter},asplit=2[voa][sp_sc]`;
        vFilters.push(prevRule);
      } else {
        audioLabels.length = 0;
        vFilters.push(`${speechBusInputs.join('')}amix=inputs=2:duration=longest:normalize=0,asplit=2[sp_mix][sp_sc]`);
        audioLabels.push('[sp_mix]');
      }
      vFilters.push(
        `[${bgmIdx}:a]aresample=44100,aformat=channel_layouts=stereo,volume=${safeBgmVol.toFixed(2)},atrim=0:${durCap.toFixed(2)},asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.55,afade=t=out:st=${fadeOutSt}:d=0.70[ma_raw]`,
        `[ma_raw][sp_sc]sidechaincompress=threshold=0.03:ratio=4.5:attack=60:release=400[ma]`
      );
      audioLabels.push('[ma]');
    } else {
      vFilters.push(`[${bgmIdx}:a]aresample=44100,aformat=channel_layouts=stereo,volume=${safeBgmVol.toFixed(2)},atrim=0:${durCap.toFixed(2)},asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.55,afade=t=out:st=${fadeOutSt}:d=0.70[ma]`);
      audioLabels.push('[ma]');
    }
  }

  // Mix Synchronized SFX cues via adelay (from remapped activeStoryboard + optional Visual Hook bridge cue)
  const rawCuesSrc = (activeStoryboard && Array.isArray(activeStoryboard.sfxCues)) ? activeStoryboard.sfxCues : [];
  const cuesSrc = hasHookLead
    ? [{ type: 'whoosh', timeSec: Math.max(0.05, +(hookOffset - 0.08).toFixed(2)) }, ...rawCuesSrc.map((c) => ({ ...c, timeSec: +(Number(c.timeSec || 0) + hookOffset).toFixed(2) }))]
    : rawCuesSrc;
  if (enableSfx && (hasDirectorPlan || hasHookLead) && cuesSrc.length > 0) {
    const sfxMap = await ensureBuiltInSfx(sfxDir);
    const validCues = cuesSrc
      .filter((c) => c && sfxMap[c.type] && c.timeSec >= 0 && c.timeSec < durCap - 0.15)
      .slice(0, 7);

    if (validCues.length > 0) {
      if (audioLabels.length === 0) {
        vFilters.push(`anullsrc=r=44100:cl=stereo,atrim=0:${durCap.toFixed(2)}[abase]`);
        audioLabels.push('[abase]');
      }
      validCues.forEach((cue, j) => {
        const sIdx = nextIdx++;
        args.push('-i', sfxMap[cue.type]);
        const ms = Math.max(0, Math.round(Number(cue.timeSec) * 1000));
        vFilters.push(`[${sIdx}:a]aresample=44100,aformat=channel_layouts=stereo,adelay=${ms}|${ms},volume=0.45[sf${j}]`);
        audioLabels.push(`[sf${j}]`);
      });
    }
  }

  const durCapStr = durCap.toFixed(2);
  const finalAudioDur = logoEndCardPath ? (durCap + 1.06).toFixed(2) : durCapStr;
  const fadeStartSec = Math.max(0.2, +(Number(finalAudioDur) - 0.32).toFixed(2));
  const audioPolish = ',acompressor=threshold=-16dB:ratio=2.4:attack=8:release=120,alimiter=limit=0.92:attack=5:release=60';
  const padTail = logoEndCardPath
    ? `${audioPolish},apad=pad_dur=1.20,atrim=0:${finalAudioDur},afade=t=out:st=${fadeStartSec}:d=0.30`
    : `${audioPolish},atrim=0:${durCapStr},afade=t=out:st=${fadeStartSec}:d=0.30`;

  if (audioLabels.length >= 2) {
    vFilters.push(`${audioLabels.join('')}amix=inputs=${audioLabels.length}:duration=first:normalize=0${padTail}[aout]`);
  } else if (audioLabels.length === 1) {
    vFilters.push(`${audioLabels[0]}acopy${padTail}[aout]`);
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

  await runFfmpeg(args, workDir, 12 * 60 * 1000, {
    expectedDurSec: Math.max(1, Number(finalAudioDur) || clipProbe.durationSec || 6),
    stageStartPct: 50,
    stageSpanPct: 48,
    trailingOverheadSec: 0,
    onProgressMeta: (m) => onProgress(null, m)
  });
  const outProbe = await probeVideo(outputPath);

  onProgress('Hoàn tất! Video đã sẵn sàng xem trước & tải về.', { pct: 100, etaSec: 0 });
  return {
    outputPath,
    outputProbe: outProbe,
    origProbe,
    silenceInfo,
    hookTitle: finalHook,
    socialCaption: generatedCaption,
    segments: assSegments,
    aiWarning,
    brollCount: brollClips.length,
    brollSources,
    subjectTrack: normalizedTrack,
    usedBgm: hasBgm,
    hookLeadApplied: hasHookLead,
    hookLeadOffsetSec: hookOffset,
    endingAudioFadeOut: true
  };
}

module.exports = {
  runAutoEditJob,
  resolveTargetDimensions,
  capKeepSegments
};
