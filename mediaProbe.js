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
      sceneTimes: rawTimes.slice(0, 18),
      shotCount: rawTimes.length
    };
  } catch (_) {
    return { sceneTimes: [0], shotCount: 1 };
  }
}

module.exports = {
  ffmpegPath,
  ffprobePath,
  runExec,
  probeVideo,
  detectKeepSegments,
  detectSceneBoundaries,
  extractAudioMp3
};
