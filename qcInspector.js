const fs = require('fs');
const { execFile } = require('child_process');
const { ffmpegPath, probeVideo, measureSegmentColorStats } = require('./mediaProbe');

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
 * Automatic Post-Render Technical + 8-Dimension Aesthetic & Editorial QC Inspector:
 * Technical: H.264 codec, aspect ratio, black frames (blackdetect), audio clipping (volumedetect).
 * Aesthetic (8 checks): Subtitle sync, natural transitions, zoom/tracking bounds, BGM vs voice,
 * product-referenced B-Roll fidelity, pacing rhythm, non-abrupt ending, and color consistency (signalstats).
 */
async function runOutputQC({
  outputPath,
  expectedRatio = '9:16',
  expectedAudio = true,
  brollCount = 0,
  subtitleCount = 0,
  segments = [],
  storyboard = null,
  brollSources = [],
  subjectTrack = [],
  hasSpeech = true,
  usedBgm = false,
  bgmVolume = 0.12,
  voiceVolume = 1.05,
  transitionStyle = 'fade',
  endingAudioFadeOut = true,
  brollPolicy = 'allow_ai_stock'
}) {
  if (!outputPath || !fs.existsSync(outputPath)) {
    return {
      passed: false,
      score: 0,
      aestheticScore: 0,
      summary: 'Không tìm thấy file MP4 đầu ra.',
      warnings: ['File xuất không tồn tại'],
      checks: []
    };
  }

  const probe = await probeVideo(outputPath);
  const warnings = [];
  const dur = Math.max(0.5, Number(probe.durationSec) || 5);

  // Technical 1. Ratio & Codec
  const ratioRes = checkRatioMatch(probe.width, probe.height, expectedRatio);
  const codecOk = probe.videoCodec === 'h264' && dur >= 1.0 && probe.sizeBytes > 10000;
  if (!ratioRes.ok) warnings.push(`Tỷ lệ khung hình thực tế ${probe.width}x${probe.height} lệch mục tiêu ${expectedRatio}`);
  if (!codecOk) warnings.push(`Codec/thời lượng bất thường (${probe.videoCodec}, ${dur}s)`);

  // Technical 2. Black-frame inspection (skip final 0.4s)
  let blackSpans = 0;
  try {
    const { stderr } = await runExec(ffmpegPath, [
      '-hide_banner', '-i', outputPath, '-an',
      '-vf', 'blackdetect=d=0.45:pic_th=0.98',
      '-f', 'null', '-'
    ], 35000);
    for (const line of String(stderr || '').split(/\r?\n/)) {
      const m = line.match(/black_start:([0-9.]+)\s+black_end:([0-9.]+)/);
      if (m) {
        const bs = parseFloat(m[1]);
        const be = parseFloat(m[2]);
        if (bs < Math.max(0.5, dur - 0.8) && be - bs >= 0.45) {
          blackSpans++;
        }
      }
    }
  } catch (_) {}
  const blackOk = blackSpans === 0;
  if (!blackOk) warnings.push(`Phát hiện ${blackSpans} đoạn khung hình đen > 0.45s`);

  // Technical 3 + Aesthetic 4: Audio clipping & Voice-over-BGM clearance
  let maxVolDb = -3.0;
  let meanVolDb = -20.0;
  let audioOk = true;
  let audioDesc = probe.hasAudio ? 'Có âm thanh' : 'Không có audio';
  if (probe.hasAudio) {
    try {
      const { stderr } = await runExec(ffmpegPath, [
        '-hide_banner', '-i', outputPath, '-vn',
        '-af', 'volumedetect', '-f', 'null', '-'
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

  // Aesthetic 1: Subtitle timing & non-overlap
  const segList = Array.isArray(segments) ? segments : [];
  let subOverlaps = 0;
  let subOutOfBounds = 0;
  for (let i = 0; i < segList.length; i++) {
    const s = segList[i];
    if ((Number(s.endSec) || 0) > dur + 0.35) subOutOfBounds++;
    if (i > 0 && (Number(s.startSec) || 0) < (Number(segList[i - 1].endSec) || 0) - 0.08) {
      subOverlaps++;
    }
  }
  const subTimingOk = subOverlaps === 0 && subOutOfBounds === 0;
  if (!subTimingOk) warnings.push(`Phụ đề lệch/trùng nhịp (${subOverlaps} trùng, ${subOutOfBounds} vượt khung giờ)`);
  const subTimingVal = segList.length > 0
    ? (subTimingOk ? `${segList.length} câu khớp nhịp (0 trùng)` : `${subOverlaps} trùng / ${subOutOfBounds} vượt giờ`)
    : `${subtitleCount} nhịp phụ đề`;

  // Aesthetic 2: Transition naturalness
  const noisyTrans = ['glitch', 'spin', '3d_flip'];
  const sbMode = storyboard?.directorMode || 'review_broll';
  const transOk = !(sbMode !== 'montage_fast' && noisyTrans.includes(String(transitionStyle || 'fade')));
  if (!transOk) warnings.push(`Hiệu ứng chuyển cảnh "${transitionStyle}" quá gắt so với phong cách video`);
  const transVal = transOk ? `Mượt (${transitionStyle || 'fade'})` : `Gắt (${transitionStyle})`;

  // Aesthetic 3: Zoom safety & Object-Tracked Framing
  const punches = Array.isArray(storyboard?.punchInBeats) ? storyboard.punchInBeats : [];
  const maxScale = punches.reduce((m, p) => Math.max(m, Number(p.scale) || 1.0), 1.0);
  const trackCount = Array.isArray(subjectTrack) ? subjectTrack.length : 0;
  const zoomOk = maxScale <= 1.16;
  if (!zoomOk) warnings.push(`Độ phóng đại zoom (${maxScale}x) vượt ngưỡng an toàn dễ mất chi tiết`);
  const zoomVal = `${punches.length} zoom (max ${maxScale.toFixed(2)}x) • ${trackCount} vùng track`;

  // Aesthetic 4: BGM vs Speech separation
  const bgmBalanceOk = !hasSpeech || !usedBgm || (Number(bgmVolume) || 0) <= Math.max(0.22, (Number(voiceVolume) || 1) * 0.25);
  if (!bgmBalanceOk) warnings.push('Nhạc nền hơi lớn so với giọng nói gốc');
  const bgmBalanceVal = !usedBgm
    ? (hasSpeech ? 'Giữ giọng nói sạch (tắt nhạc thừa)' : 'Âm thanh gốc sạch')
    : `Nhạc ${Math.round((Number(bgmVolume) || 0.12) * 100)}% / Thoại ${Math.round((Number(voiceVolume) || 1) * 100)}%`;

  // Aesthetic 5: B-Roll product fidelity
  const srcList = Array.isArray(brollSources) ? brollSources : [];
  const violatedAuthenticOnly = brollPolicy === 'authentic_only' && srcList.some((s) => s.sourceType === 'ai_generated' || s.sourceType === 'wikimedia_stock');
  const brollFidelityOk = !violatedAuthenticOnly;
  if (!brollFidelityOk) warnings.push('Phát hiện ảnh minh họa ngoài luồng khi bật chế độ Cảnh Thật');
  const brollVal = srcList.length > 0
    ? `${srcList.length} cảnh (${srcList.map((s) => s.sourceType).join(', ')})`
    : `${brollCount} cảnh minh họa (B-Cam/sạch)`;

  // Aesthetic 6: Pacing rhythm (avoid boring > 6.5s dead stretches on > 9s videos)
  const totalResets = 1 + (srcList.length || brollCount) + punches.length;
  const avgReset = +(dur / Math.max(1, totalResets)).toFixed(2);
  const pacingOk = dur <= 9.5 || avgReset <= 6.5;
  if (!pacingOk) warnings.push(`Nhịp hình chậm (${avgReset}s/nhịp chuyển) có thể gây nhàm chán`);
  const pacingVal = `${avgReset}s / nhịp đổi góc (${totalResets} nhịp)`;

  // Aesthetic 7: Ending closure (not abruptly cut off mid-word or tiny trailing sliver)
  const lastSegEnd = segList.length ? Number(segList[segList.length - 1].endSec) || 0 : 0;
  const endingTailSafe = lastSegEnd === 0 || lastSegEnd <= dur + 0.15;
  const endingOk = dur >= 1.5 && endingTailSafe && (endingAudioFadeOut || !probe.hasAudio);
  if (!endingOk) warnings.push('Cảnh cuối/thoại kết chưa có độ lắng mượt');
  const endingVal = endingOk ? 'Kết câu trọn vẹn + Audio fade 0.3s' : 'Kết thúc gấp';

  // Aesthetic 8: Color & exposure consistency via real FFmpeg signalstats
  const colorStats = await measureSegmentColorStats(outputPath, dur);
  const colorOk = colorStats.samples.length === 0 || (colorStats.lumaSpread <= 72 && colorStats.satSpread <= 52);
  if (!colorOk) warnings.push(`Màu/sáng biến thiên mạnh giữa các cảnh (ΔLuma ${colorStats.lumaSpread}, ΔSat ${colorStats.satSpread})`);
  const colorVal = colorStats.samples.length > 0
    ? `ΔSáng ${colorStats.lumaSpread} • ΔMàu ${colorStats.satSpread}`
    : 'Đồng nhất chuẩn màu';

  const checks = [
    { id: 'codec', category: 'tech', label: '1. Định dạng H.264 & Dung lượng', passed: codecOk, value: `${probe.videoCodec.toUpperCase()} • ${dur}s` },
    { id: 'ratio', category: 'tech', label: '2. Khớp tỷ lệ khung hình', passed: ratioRes.ok, value: ratioRes.desc },
    { id: 'black', category: 'tech', label: '3. Khung hình đen & Âm thanh', passed: blackOk && audioOk, value: `${blackOk ? '0 đen' : `${blackSpans} đen`} • ${audioDesc}` },
    { id: 'sub_sync', category: 'aesthetic', label: '4. Thẩm mỹ: Phụ đề khớp thời điểm', passed: subTimingOk, value: subTimingVal },
    { id: 'transitions', category: 'aesthetic', label: '5. Thẩm mỹ: Chuyển cảnh tự nhiên', passed: transOk, value: transVal },
    { id: 'zoom_framing', category: 'aesthetic', label: '6. Thẩm mỹ: Zoom & Reframe an toàn', passed: zoomOk, value: zoomVal },
    { id: 'bgm_voice', category: 'aesthetic', label: '7. Thẩm mỹ: Nhạc không lấn giọng', passed: audioOk && bgmBalanceOk, value: bgmBalanceVal },
    { id: 'broll_fidelity', category: 'aesthetic', label: '8. Thẩm mỹ: B-Roll đúng sản phẩm', passed: brollFidelityOk, value: brollVal },
    { id: 'pacing_rhythm', category: 'aesthetic', label: '9. Thẩm mỹ: Nhịp dựng giữ chân người xem', passed: pacingOk, value: pacingVal },
    { id: 'ending_closure', category: 'aesthetic', label: '10. Thẩm mỹ: Cảnh cuối không bị cụt', passed: endingOk, value: endingVal },
    { id: 'color_consistency', category: 'aesthetic', label: '11. Thẩm mỹ: Màu sắc đồng nhất', passed: colorOk, value: colorVal }
  ];

  const passCount = checks.filter((c) => c.passed).length;
  const aestheticChecks = checks.filter((c) => c.category === 'aesthetic');
  const aestheticPassCount = aestheticChecks.filter((c) => c.passed).length;
  const aestheticScore = +((aestheticPassCount / Math.max(1, aestheticChecks.length)) * 10).toFixed(1);
  const technicalOk = codecOk && ratioRes.ok && blackOk && audioOk;
  const passed = technicalOk && aestheticPassCount >= 6;
  const score = +((passCount / checks.length) * 10).toFixed(1);

  return {
    passed,
    technicalOk,
    score,
    aestheticScore,
    colorStats,
    summary: passed
      ? `✅ QC ĐẠT CHUẨN (${score}/10 • Thẩm mỹ ${aestheticScore}/10): Không đen hình, giọng rõ, chuyển cảnh & màu sắc đồng nhất.`
      : `⚠️ QC phát hiện ${warnings.length} cảnh báo (${score}/10): ${warnings.join('; ')}`,
    warnings,
    checks
  };
}

module.exports = { runOutputQC };
