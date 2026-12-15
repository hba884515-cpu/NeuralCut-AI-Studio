const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const ffmpegPath = require('ffmpeg-static');
const ffprobePath = require('ffprobe-static').path;

function runExec(bin, args, timeoutMs = 120000) {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { maxBuffer: 25 * 1024 * 1024, timeout: timeoutMs }, (err, stdout, stderr) => {
      if (err) {
        err.stderr = stderr;
        err.stdout = stdout;
        return reject(err);
      }
      resolve({ stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

async function probeVideo(filePath) {
  const { stdout } = await runExec(ffprobePath, [
    '-v', 'quiet',
    '-print_format', 'json',
    '-show_format',
    '-show_streams',
    filePath
  ], 30000);

  const info = JSON.parse(stdout || '{}');
  const streams = Array.isArray(info.streams) ? info.streams : [];
  const vStream = streams.find(s => s.codec_type === 'video') || {};
  const aStream = streams.find(s => s.codec_type === 'audio') || null;
  const durationSec = Number(info.format && info.format.duration) || Number(vStream.duration) || 0;

  let fps = 30;
  if (vStream.r_frame_rate && vStream.r_frame_rate.includes('/')) {
    const [num, den] = vStream.r_frame_rate.split('/').map(Number);
    if (den > 0 && num > 0) fps = Math.min(60, Math.max(12, +(num / den).toFixed(2)));
  }

  return {
    fileName: path.basename(filePath),
    sizeBytes: fs.existsSync(filePath) ? fs.statSync(filePath).size : 0,
    durationSec: +durationSec.toFixed(2),
    width: Number(vStream.width) || 1280,
    height: Number(vStream.height) || 720,
    fps,
    videoCodec: vStream.codec_name || 'unknown',
    hasAudio: Boolean(aStream),
    audioCodec: aStream ? aStream.codec_name : null
  };
}

/**
 * Detects silent pauses via FFmpeg silencedetect and returns active speech segments to keep.
 */
async function detectKeepSegments(filePath, opts = {}) {
  const probe = opts.probe || await probeVideo(filePath);
  const totalDur = probe.durationSec;
  if (!probe.hasAudio || totalDur <= 1.2) {
    return {
      keepSegments: [{ start: 0, end: totalDur }],
      silenceCount: 0,
      removedSec: 0
    };
  }

  const noiseDb = Number.isFinite(Number(opts.noiseDb)) ? Number(opts.noiseDb) : -37;
  const minSilenceSec = Math.max(0.35, Number(opts.minSilenceSec) || 0.72);
  const padSec = Math.max(0.12, Number(opts.padSec) || 0.22);

  // silencedetect prints timestamps to stderr even with -f null -
  const { stderr } = await runExec(ffmpegPath, [
    '-i', filePath,
    '-af', `silencedetect=noise=${noiseDb}dB:d=${minSilenceSec}`,
    '-f', 'null',
    '-'
  ], 120000);

  const silences = [];
  let currentStart = null;
  for (const line of stderr.split(/\r?\n/)) {
    const sMatch = line.match(/silence_start:\s*([0-9.]+)/);
    if (sMatch) {
      currentStart = parseFloat(sMatch[1]);
      continue;
    }
    const eMatch = line.match(/silence_end:\s*([0-9.]+)/);
    if (eMatch) {
      const endVal = parseFloat(eMatch[1]);
      const startVal = currentStart !== null ? currentStart : 0;
      if (Number.isFinite(startVal) && Number.isFinite(endVal) && endVal > startVal) {
        silences.push({ start: startVal, end: endVal });
      }
      currentStart = null;
    }
  }
  if (currentStart !== null && totalDur > currentStart) {
    silences.push({ start: currentStart, end: totalDur });
  }

  if (silences.length === 0) {
    return {
      keepSegments: [{ start: 0, end: totalDur }],
      silenceCount: 0,
      removedSec: 0
    };
  }

  const keepSegments = [];
  let cursor = 0;
  for (const sil of silences) {
    const segEnd = Math.min(totalDur, sil.start + padSec);
    if (segEnd - cursor >= 0.25) {
      keepSegments.push({ start: +cursor.toFixed(3), end: +segEnd.toFixed(3) });
    }
    cursor = Math.max(cursor, sil.end - padSec);
  }
  if (totalDur - cursor >= 0.25) {
    keepSegments.push({ start: +cursor.toFixed(3), end: +totalDur.toFixed(3) });
  }

  if (keepSegments.length === 0) {
    return {
      keepSegments: [{ start: 0, end: totalDur }],
      silenceCount: 0,
      removedSec: 0
    };
  }

  const keptTotal = keepSegments.reduce((acc, s) => acc + (s.end - s.start), 0);
  return {
    keepSegments,
    silenceCount: silences.length,
    removedSec: +Math.max(0, totalDur - keptTotal).toFixed(2)
  };
}

async function extractAudioMp3(videoPath, outMp3Path) {
  await runExec(ffmpegPath, [
    '-y',
    '-i', videoPath,
    '-vn',
    '-ac', '1',
    '-ar', '16000',
    '-b:a', '48k',
    outMp3Path
  ], 120000);
  return outMp3Path;
}

/**
 * Detects real frame-level shot/scene boundary timestamps using FFmpeg's scene filter.
 */
async function detectSceneBoundaries(filePath, opts = {}) {
  const isImage = /\.(png|jpe?g|webp)$/i.test(filePath);
  const probe = opts.probe || await probeVideo(filePath);
  const dur = Math.max(0.5, Number(probe?.durationSec) || 5);
  if (isImage || dur <= 1.2) {
    return { sceneTimes: [0], shotCount: 1 };
  }

  const threshold = Number.isFinite(Number(opts.threshold)) ? Number(opts.threshold) : 0.28;
  try {
    const { stderr } = await runExec(ffmpegPath, [
      '-hide_banner',
      '-i', filePath,
      '-an',
      '-vf', `fps=8,select='gt(scene,${threshold})',showinfo`,
      '-f', 'null',
      '-'
    ], 35000);

    const rawTimes = [0];
    for (const line of String(stderr || '').split(/\r?\n/)) {
      const m = line.match(/pts_time:\s*([0-9.]+)/);
      if (m) {
        const ts = +parseFloat(m[1]).toFixed(2);
        if (ts > 0.65 && ts < dur - 0.5) {
          const prev = rawTimes[rawTimes.length - 1];
          if (ts - prev >= 0.8) rawTimes.push(ts);
        }
      }
    }
    return {
      sceneTimes: rawTimes.slice(0, 24),
      shotCount: rawTimes.length
    };
  } catch (_) {
    return { sceneTimes: [0], shotCount: 1 };
  }
}

/**
 * Extracts scene-proportional dense candidate frames (up to 28-32 frames) and runs
 * a lightweight Stage-1 visual quality filter (luma + sharpness/entropy byte heuristic).
 */
async function extractDenseCandidateFrames(filePath, workDir, opts = {}) {
  const isImage = /\.(png|jpe?g|webp)$/i.test(filePath);
  const probe = opts.probe || await probeVideo(filePath);
  const dur = Math.max(0.5, Number(probe?.durationSec) || 5);
  fs.mkdirSync(workDir, { recursive: true });

  if (isImage) {
    const outPath = path.join(workDir, 'dense_00.jpg');
    try {
      await runExec(ffmpegPath, ['-y', '-i', filePath, '-vf', "scale='min(720,iw)':-2", '-q:v', '2', outPath], 15000);
      if (fs.existsSync(outPath)) {
        return {
          totalScenes: 1,
          candidates: [{ path: outPath, ts: 0, sceneIdx: 0, lumaAvg: 128, qualityScore: 1, byteSize: fs.statSync(outPath).size }]
        };
      }
    } catch (_) {}
    return { totalScenes: 1, candidates: [] };
  }

  const sceneInfo = opts.sceneInfo || await detectSceneBoundaries(filePath, { probe });
  const sceneTimes = Array.isArray(sceneInfo?.sceneTimes) && sceneInfo.sceneTimes.length ? sceneInfo.sceneTimes : [0];
  const maxCandidates = Math.min(32, Math.max(8, Number(opts.maxCandidates) || 26));

  const shots = [];
  for (let i = 0; i < sceneTimes.length; i++) {
    const start = sceneTimes[i];
    const end = i + 1 < sceneTimes.length ? sceneTimes[i + 1] : dur;
    if (end - start >= 0.25) shots.push({ sceneIdx: i, start, end, len: end - start });
  }
  if (!shots.length) shots.push({ sceneIdx: 0, start: 0, end: dur, len: dur });

  const targetTotal = Math.min(maxCandidates, Math.max(10, Math.round(dur * 1.1)));
  const planPoints = [];
  for (const shot of shots) {
    const proportion = shot.len / dur;
    const rawCount = Math.round(proportion * targetTotal);
    const nFrames = Math.max(shot.len >= 3.5 ? 2 : 1, Math.min(targetTotal, rawCount));
    for (let k = 0; k < nFrames; k++) {
      const ratio = nFrames === 1 ? 0.35 : (k + 0.5) / nFrames;
      const ts = Math.min(Math.max(0.05, +(shot.start + shot.len * ratio).toFixed(2)), Math.max(0.1, dur - 0.15));
      planPoints.push({ ts, sceneIdx: shot.sceneIdx, shotLen: shot.len });
    }
  }

  // Deduplicate timestamps closer than 0.45s and cap to maxCandidates
  const deduped = [];
  for (const pt of planPoints.sort((a, b) => a.ts - b.ts)) {
    if (!deduped.length || pt.ts - deduped[deduped.length - 1].ts >= 0.45) {
      deduped.push(pt);
    }
  }
  const selected = deduped.length <= maxCandidates
    ? deduped
    : Array.from({ length: maxCandidates }, (_, idx) => deduped[Math.min(deduped.length - 1, Math.floor((idx * deduped.length) / maxCandidates))]);

  const candidates = [];
  for (let i = 0; i < selected.length; i++) {
    const pt = selected[i];
    const outPath = path.join(workDir, `dense_${String(i).padStart(2, '0')}.jpg`);
    try {
      const { stderr } = await runExec(ffmpegPath, [
        '-y',
        '-ss', String(pt.ts),
        '-i', filePath,
        '-frames:v', '1',
        '-vf', "scale='min(640,iw)':-2,signalstats,metadata=mode=print:file=-",
        '-q:v', '3',
        outPath
      ], 12000);

      if (!fs.existsSync(outPath)) continue;
      const byteSize = fs.statSync(outPath).size;
      if (byteSize < 1200) continue;

      const yMatch = String(stderr || '').match(/lavfi\.signalstats\.YAVG=([0-9.]+)/);
      const lumaAvg = yMatch ? parseFloat(yMatch[1]) : 120;
      // Score sharpness via compressed entropy (bytes) + healthy exposure penalty if too dark/blown
      const exposureScore = lumaAvg < 18 || lumaAvg > 246 ? 0.25 : (lumaAvg < 35 || lumaAvg > 228 ? 0.72 : 1.0);
      const entropyScore = Math.min(1.5, byteSize / 26000);
      const qualityScore = +(exposureScore * (0.45 + 0.55 * entropyScore)).toFixed(3);

      candidates.push({
        path: outPath,
        ts: pt.ts,
        sceneIdx: pt.sceneIdx,
        lumaAvg: +lumaAvg.toFixed(1),
        byteSize,
        qualityScore
      });
    } catch (_) {}
  }

  return {
    totalScenes: shots.length,
    candidates
  };
}

/**
 * Extracts extra sharp frames inside uncertain time windows or target product timestamps.
 */
async function extractRefinementFrames(filePath, workDir, windows = [], probe = null) {
  const dur = Math.max(0.5, Number(probe?.durationSec) || 60);
  fs.mkdirSync(workDir, { recursive: true });
  const results = [];
  let idx = 0;

  for (const win of (Array.isArray(windows) ? windows.slice(0, 4) : [])) {
    const start = Math.max(0.05, Number(win.startSec ?? win.ts ?? 0));
    const end = Math.min(Math.max(start + 0.3, Number(win.endSec ?? (start + 1.5))), dur - 0.1);
    const mid1 = +(start + (end - start) * 0.32).toFixed(2);
    const mid2 = +(start + (end - start) * 0.68).toFixed(2);
    for (const ts of (Math.abs(mid2 - mid1) > 0.3 ? [mid1, mid2] : [mid1])) {
      const outPath = path.join(workDir, `refine_${String(idx++).padStart(2, '0')}.jpg`);
      try {
        await runExec(ffmpegPath, [
          '-y',
          '-ss', String(ts),
          '-i', filePath,
          '-frames:v', '1',
          '-vf', "scale='min(768,iw)':-2",
          '-q:v', '2',
          outPath
        ], 12000);
        if (fs.existsSync(outPath) && fs.statSync(outPath).size > 1500) {
          results.push({ path: outPath, ts, reason: win.reason || 'refinement' });
        }
      } catch (_) {}
    }
  }
  return results;
}

/**
 * Samples luma (YAVG) and saturation (SATAVG) across representative timestamps of a rendered video
 * to quantify color/exposure consistency across cuts and B-Roll.
 */
async function measureSegmentColorStats(filePath, durationSec = 10, sampleFractions = [0.12, 0.32, 0.52, 0.72, 0.90]) {
  const dur = Math.max(0.6, Number(durationSec) || 10);
  const samples = [];
  for (const frac of sampleFractions) {
    const ts = Math.min(Math.max(0.1, +(dur * frac).toFixed(2)), Math.max(0.15, dur - 0.15));
    try {
      const { stdout, stderr } = await runExec(ffmpegPath, [
        '-hide_banner',
        '-ss', String(ts),
        '-i', filePath,
        '-frames:v', '1',
        '-vf', 'signalstats,metadata=mode=print:file=-',
        '-f', 'null',
        '-'
      ], 10000);
      const blob = `${stdout || ''}\n${stderr || ''}`;
      const yMatch = blob.match(/lavfi\.signalstats\.YAVG=([0-9.]+)/);
      const sMatch = blob.match(/lavfi\.signalstats\.SATAVG=([0-9.]+)/);
      if (yMatch || sMatch) {
        samples.push({
          ts,
          yavg: yMatch ? +parseFloat(yMatch[1]).toFixed(1) : null,
          satavg: sMatch ? +parseFloat(sMatch[1]).toFixed(1) : null
        });
      }
    } catch (_) {}
  }

  if (!samples.length) return { samples: [], lumaSpread: 0, satSpread: 0 };
  const yVals = samples.map(s => s.yavg).filter(v => v !== null);
  const sVals = samples.map(s => s.satavg).filter(v => v !== null);
  const lumaSpread = yVals.length >= 2 ? +(Math.max(...yVals) - Math.min(...yVals)).toFixed(1) : 0;
  const satSpread = sVals.length >= 2 ? +(Math.max(...sVals) - Math.min(...sVals)).toFixed(1) : 0;
  return { samples, lumaSpread, satSpread };
}

module.exports = {
  ffmpegPath,
  ffprobePath,
  runExec,
  probeVideo,
  detectKeepSegments,
  detectSceneBoundaries,
  extractDenseCandidateFrames,
  extractRefinementFrames,
  measureSegmentColorStats,
  extractAudioMp3
};
