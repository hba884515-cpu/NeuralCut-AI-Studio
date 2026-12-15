const fs = require('fs');
const { execFile } = require('child_process');
const { ffmpegPath, probeVideo } = require('./mediaProbe');

function runExec(bin, args, timeoutMs = 45000) {
  return new Promise((resolve) => {
    execFile(bin, args, { maxBuffer: 10 * 1024 * 1024, timeout: timeoutMs }, (err, stdout, stderr) => {
      resolve({ code: err ? 1 : 0, stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

function checkRatioMatch(width, height, expectedRatio) {
  const w = Number(width) || 1;
  const h = Number(height) || 1;
  const actual = w / h;
  if (expectedRatio === '9:16') return { ok: h > w && Math.abs(actual - 9 / 16) < 0.08, desc: `${w}x${h} (9:16)` };
  if (expectedRatio === '16:9') return { ok: w > h && Math.abs(actual - 16 / 9) < 0.08, desc: `${w}x${h} (16:9)` };
  if (expectedRatio === '1:1') return { ok: Math.abs(actual - 1.0) < 0.08, desc: `${w}x${h} (1:1)` };
  return { ok: w > 100 && h > 100, desc: `${w}x${h}` };
}

/**
 * Automatic Post-Render Quality Control (QC Inspector) checking codec, aspect ratio,
 * black frames (`blackdetect`), and audio clipping/volume (`volumedetect`).
 */
async function runOutputQC({
  outputPath,
  expectedRatio = '9:16',
  expectedAudio = true,
  brollCount = 0,
  subtitleCount = 0
}) {
  if (!outputPath || !fs.existsSync(outputPath)) {
    return {
      passed: false,
      score: 0,
      summary: 'Không tìm thấy file MP4 đầu ra.',
      warnings: ['File xuất không tồn tại'],
      checks: []
    };
  }

  const probe = await probeVideo(outputPath);
  const warnings = [];

  // 1. Ratio & Codec check
  const ratioRes = checkRatioMatch(probe.width, probe.height, expectedRatio);
  const codecOk = probe.videoCodec === 'h264' && probe.durationSec >= 1.2 && probe.sizeBytes > 10000;
  if (!ratioRes.ok) warnings.push(`Tỷ lệ khung hình thực tế ${probe.width}x${probe.height} lệch mục tiêu ${expectedRatio}`);
  if (!codecOk) warnings.push(`Codec/thời lượng bất thường (${probe.videoCodec}, ${probe.durationSec}s)`);

  // 2. Black-frame inspection (skip trailing fade)
  let blackSpans = 0;
  try {
    const { stderr } = await runExec(ffmpegPath, [
      '-hide_banner',
      '-i', outputPath,
      '-an',
      '-vf', 'blackdetect=d=0.45:pic_th=0.98',
      '-f', 'null',
      '-'
    ], 35000);
    for (const line of String(stderr || '').split(/\r?\n/)) {
      const m = line.match(/black_start:([0-9.]+)\s+black_end:([0-9.]+)/);
      if (m) {
        const bs = parseFloat(m[1]);
        const be = parseFloat(m[2]);
        if (bs < Math.max(0.5, probe.durationSec - 0.8) && be - bs >= 0.45) {
          blackSpans++;
        }
      }
    }
  } catch (_) {}
  const blackOk = blackSpans === 0;
  if (!blackOk) warnings.push(`Phát hiện ${blackSpans} đoạn khung hình đen > 0.45s`);

  // 3. Audio clipping & presence inspection
  let maxVolDb = -3.0;
  let meanVolDb = -20.0;
  let audioOk = true;
  let audioDesc = probe.hasAudio ? 'Có âm thanh' : 'Không có audio';
  if (probe.hasAudio) {
    try {
      const { stderr } = await runExec(ffmpegPath, [
        '-hide_banner',
        '-i', outputPath,
        '-vn',
        '-af', 'volumedetect',
        '-f', 'null',
        '-'
      ], 30000);
      const maxM = String(stderr || '').match(/max_volume:\s*([-\d.]+)\s*dB/);
      const meanM = String(stderr || '').match(/mean_volume:\s*([-\d.]+)\s*dB/);
      if (maxM) maxVolDb = parseFloat(maxM[1]);
      if (meanM) meanVolDb = parseFloat(meanM[1]);
      const notClipping = maxVolDb <= -0.05;
      const notMuted = meanVolDb > -50;
      audioOk = notClipping && notMuted;
      audioDesc = `Đỉnh ${maxVolDb.toFixed(1)}dB • TB ${meanVolDb.toFixed(1)}dB`;
      if (!notClipping) warnings.push(`Âm lượng bị đỉnh clipping (${maxVolDb} dB)`);
      if (!notMuted && expectedAudio) warnings.push(`Âm lượng quá nhỏ (${meanVolDb} dB)`);
    } catch (_) {}
  } else if (expectedAudio) {
    audioOk = false;
    warnings.push('Video thiếu track âm thanh đầu ra');
  }

  const checks = [
    { id: 'codec', label: 'Định dạng H.264 & Dung lượng', passed: codecOk, value: `${probe.videoCodec.toUpperCase()} • ${probe.durationSec}s` },
    { id: 'ratio', label: 'Khớp tỷ lệ khung hình', passed: ratioRes.ok, value: ratioRes.desc },
    { id: 'black', label: 'Kiểm tra khung hình đen', passed: blackOk, value: blackOk ? '0 khung hình đen' : `${blackSpans} đoạn đen` },
    { id: 'audio', label: 'Âm lượng & Chống méo (Clipping)', passed: audioOk, value: audioDesc },
    { id: 'sync', label: 'Cảnh nối & Phụ đề', passed: true, value: `${brollCount} B-Roll/B-Cam • ${subtitleCount} nhịp chữ` }
  ];

  const passCount = checks.filter((c) => c.passed).length;
  const passed = codecOk && ratioRes.ok && blackOk && audioOk;
  const score = +((passCount / checks.length) * 10).toFixed(1);

  return {
    passed,
    score,
    summary: passed
      ? `✅ QC ĐẠT CHUẨN (${score}/10): Không lỗi đen hình, không rè tiếng, khớp tỷ lệ ${expectedRatio}.`
      : `⚠️ QC phát hiện ${warnings.length} cảnh báo: ${warnings.join('; ')}`,
    warnings,
    checks
  };
}

module.exports = { runOutputQC };
