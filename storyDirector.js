const fs = require('fs');
const path = require('path');
const { GoogleGenAI } = require('@google/genai');
const { getGeminiApiKey } = require('./envStore');
const { ffmpegPath, runExec, probeVideo } = require('./mediaProbe');
const { FLASH_LITE_MODEL, FLASH_PLANNER_MODEL, getStage2Models, markFlashPlannerDown } = require('./aiBrain');

const IS_CLOUD = Boolean(process.env.RENDER || process.env.RENDER_EXTERNAL_URL);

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

const ROLE_ORDER = {
  opening_store: 1,
  hook: 1,
  product_pick: 2,
  context: 2,
  product_intro: 3,
  detail_closeup: 4,
  usage_demo: 5,
  review_proof: 6,
  cta_closing: 7,
  other: 8
};

/**
 * Classifies each clip in a multi-clip batch using Tier-1 Gemini Flash-Lite
 * (role in narrative, usable trim window, quality, detected focus coords).
 */
async function classifyClipsWithFlashLite({ clipInfos, workDir, videoTitle = '', videoGoal = 'auto' }) {
  const apiKey = getGeminiApiKey();
  const heuristicFallback = clipInfos.map((c, idx) => {
    const dur = Math.max(1.5, Number(c.probe?.durationSec) || 5);
    const inSec = dur > 3.0 ? 0.2 : 0;
    const outSec = Math.min(dur, Math.max(inSec + 2.0, Math.min(dur - 0.15, 7.0)));
    return {
      index: idx,
      fileName: c.fileName,
      role: idx === 0 ? 'opening_store' : (idx === clipInfos.length - 1 ? 'review_proof' : 'detail_closeup'),
      roleLabel: idx === 0 ? 'Mở đầu / Bối cảnh' : (idx === clipInfos.length - 1 ? 'Đánh giá / Chốt đơn' : `Cảnh ${idx + 1}`),
      summary: c.fileName,
      inSec: +inSec.toFixed(2),
      outSec: +outSec.toFixed(2),
      qualityScore: 8.2,
      cx: 0.5,
      cy: 0.46
    };
  });

  if (!apiKey) {
    return { clips: heuristicFallback, modelUsed: 'heuristic_no_key' };
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const promptLines = [
      `Bạn là AI Story Classifier (${FLASH_LITE_MODEL}). Người dùng tải lên ${clipInfos.length} đoạn video ngắn để ghép thành 1 câu chuyện hoàn chỉnh.`,
      videoTitle ? `Tiêu đề / Sản phẩm chính: "${videoTitle}".` : '',
      videoGoal && videoGoal !== 'auto' ? `Mục tiêu video: "${videoGoal}".` : '',
      'Với MỖI clip (đính kèm 2 khung hình đầu & giữa của từng clip), hãy phân loại:',
      '- role: 1 trong ["opening_store", "product_pick", "product_intro", "detail_closeup", "usage_demo", "review_proof", "cta_closing", "other"]',
      '- roleLabel: nhãn tiếng Việt ngắn gọn (vd: "Mở cửa hàng", "Lấy sản phẩm", "Cận chi tiết", "Dùng thử", "Đánh giá chốt")',
      '- summary: 1 câu ngắn mô tả nội dung nhìn thấy trong clip',
      '- inSec / outSec: khoảng giây đẹp nhất nên giữ lại (cắt bỏ phần đầu/cuối rung thừa nếu dài)',
      '- qualityScore: 1-10',
      '- cx, cy: tọa độ tâm đối tượng chính (0.15-0.85)',
      'Danh sách clip:',
      ...clipInfos.map((c, idx) => `[${idx}] "${c.fileName}" (${(c.probe?.durationSec || 5).toFixed(1)}s, ${c.probe?.width || 720}x${c.probe?.height || 1280}, hasAudio=${Boolean(c.probe?.hasAudio)})`)
    ].filter(Boolean).join('\n');

    const inputs = [{ type: 'text', text: promptLines }];
    for (const c of clipInfos) {
      for (const f of (c.frames || [])) {
        if (fs.existsSync(f)) {
          inputs.push({ type: 'image', data: fs.readFileSync(f).toString('base64'), mime_type: 'image/jpeg' });
        }
      }
    }

    const schema = {
      type: 'object',
      properties: {
        clips: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              index: { type: 'number' },
              role: { type: 'string' },
              roleLabel: { type: 'string' },
              summary: { type: 'string' },
              inSec: { type: 'number' },
              outSec: { type: 'number' },
              qualityScore: { type: 'number' },
              cx: { type: 'number' },
              cy: { type: 'number' }
            },
            required: ['index', 'role', 'roleLabel', 'summary', 'inSec', 'outSec']
          }
        }
      },
      required: ['clips']
    };

    const res = await Promise.race([
      ai.interactions.create({
        model: FLASH_LITE_MODEL,
        input: inputs,
        response_format: { type: 'text', mime_type: 'application/json', schema }
      }),
      new Promise((_, rej) => setTimeout(() => rej(new Error('STORY_CLASSIFY_TIMEOUT')), 22000))
    ]);

    const parsed = parseJsonLoose(res && res.output_text);
    if (parsed && Array.isArray(parsed.clips) && parsed.clips.length > 0) {
      const normalized = clipInfos.map((c, idx) => {
        const hit = parsed.clips.find((x) => Number(x.index) === idx) || heuristicFallback[idx];
        const maxD = Math.max(1.2, Number(c.probe?.durationSec) || 5);
        const inSec = Math.max(0, Math.min(maxD - 1.0, Number(hit.inSec) || 0));
        const outSec = Math.min(maxD, Math.max(inSec + 1.1, Number(hit.outSec) || maxD));
        return {
          index: idx,
          fileName: c.fileName,
          role: ROLE_ORDER[hit.role] ? hit.role : 'detail_closeup',
          roleLabel: String(hit.roleLabel || 'Cảnh quay').trim(),
          summary: String(hit.summary || c.fileName).trim(),
          inSec: +inSec.toFixed(2),
          outSec: +outSec.toFixed(2),
          qualityScore: Math.max(1, Math.min(10, Number(hit.qualityScore) || 8)),
          cx: Math.max(0.15, Math.min(0.85, Number(hit.cx) || 0.5)),
          cy: Math.max(0.15, Math.min(0.85, Number(hit.cy) || 0.46))
        };
      });
      return { clips: normalized, modelUsed: FLASH_LITE_MODEL };
    }
  } catch (_) {}

  return { clips: heuristicFallback, modelUsed: 'heuristic_fallback' };
}

/**
 * Sequences classified clips into a storytelling narrative arc using Tier-2 Gemini Flash
 * (with Flash-Lite fallback) so the final assembled master video flows naturally.
 */
async function sequenceStoryWithFlash({ classifiedClips, clipInfos, videoTitle = '', videoGoal = 'auto' }) {
  const buildHeuristicOrder = (modelLabel) => {
    const sorted = [...classifiedClips].sort((a, b) => (ROLE_ORDER[a.role] || 8) - (ROLE_ORDER[b.role] || 8));
    return {
      narrativeArc: sorted.map((c) => c.roleLabel).join(' → '),
      recommendedHook: videoTitle || sorted[0]?.summary || 'Câu chuyện sản phẩm thực tế',
      orderedClips: sorted.map((c, seqIdx) => ({
        ...c,
        seqOrder: seqIdx + 1,
        transitionOut: seqIdx < sorted.length - 1 ? 'fade' : 'none',
        storyReason: `Nhịp ${seqIdx + 1}: ${c.roleLabel}`
      })),
      modelUsed: modelLabel
    };
  };

  const apiKey = getGeminiApiKey();
  if (!apiKey) return buildHeuristicOrder('heuristic_no_key');

  const prompt = [
    'Bạn là AI Story Director (Đạo Diễn Kể Chuyện Chuyên Nghiệp).',
    `Hãy sắp xếp ${classifiedClips.length} clip đã phân loại thành một mạch câu chuyện lôi cuốn (Hook -> Bối cảnh -> Sản phẩm -> Chi tiết -> Sử dụng -> Đánh giá -> CTA).`,
    videoTitle ? `Chủ đề chính: "${videoTitle}".` : '',
    videoGoal && videoGoal !== 'auto' ? `Mục tiêu: "${videoGoal}".` : '',
    'Có thể bỏ qua tối đa 1 clip trùng lặp/kém chất lượng nếu không cần, và điều chỉnh inSec/outSec gọn nhịp (mỗi clip 2s–7s).',
    'Danh sách clip:',
    JSON.stringify(classifiedClips.map((c) => ({
      index: c.index,
      role: c.role,
      roleLabel: c.roleLabel,
      summary: c.summary,
      inSec: c.inSec,
      outSec: c.outSec,
      maxDur: +(clipInfos[c.index]?.probe?.durationSec || 8).toFixed(2),
      qualityScore: c.qualityScore
    })))
  ].filter(Boolean).join('\n');

  const schema = {
    type: 'object',
    properties: {
      narrativeArc: { type: 'string' },
      recommendedHook: { type: 'string' },
      sequence: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            index: { type: 'number' },
            inSec: { type: 'number' },
            outSec: { type: 'number' },
            transitionOut: { type: 'string' },
            storyReason: { type: 'string' }
          },
          required: ['index', 'inSec', 'outSec', 'storyReason']
        }
      }
    },
    required: ['narrativeArc', 'recommendedHook', 'sequence']
  };

  for (const model of getStage2Models()) {
    const waitMs = model === FLASH_PLANNER_MODEL ? 8500 : 18000;
    try {
      const res = await Promise.race([
        new GoogleGenAI({ apiKey }).interactions.create({
          model,
          input: [{ type: 'text', text: prompt }],
          response_format: { type: 'text', mime_type: 'application/json', schema }
        }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('STORY_SEQUENCE_TIMEOUT')), waitMs))
      ]);
      const parsed = parseJsonLoose(res && res.output_text);
      if (parsed && Array.isArray(parsed.sequence) && parsed.sequence.length > 0) {
        const seen = new Set();
        const ordered = [];
        for (const item of parsed.sequence) {
          const idx = Number(item.index);
          if (!Number.isInteger(idx) || idx < 0 || idx >= classifiedClips.length || seen.has(idx)) continue;
          seen.add(idx);
          const base = classifiedClips[idx];
          const maxD = Math.max(1.2, Number(clipInfos[idx]?.probe?.durationSec) || 6);
          const inSec = Math.max(0, Math.min(maxD - 1.0, Number(item.inSec) ?? base.inSec));
          const outSec = Math.min(maxD, Math.max(inSec + 1.0, Number(item.outSec) ?? base.outSec));
          ordered.push({
            ...base,
            inSec: +inSec.toFixed(2),
            outSec: +outSec.toFixed(2),
            seqOrder: ordered.length + 1,
            transitionOut: ['fade', 'dissolve', 'smoothleft', 'wipeleft'].includes(item.transitionOut) ? item.transitionOut : 'fade',
            storyReason: String(item.storyReason || base.roleLabel).trim()
          });
        }
        if (ordered.length > 0) {
          return {
            narrativeArc: String(parsed.narrativeArc || ordered.map((c) => c.roleLabel).join(' → ')).trim(),
            recommendedHook: String(parsed.recommendedHook || videoTitle || ordered[0].summary).trim(),
            orderedClips: ordered,
            modelUsed: model
          };
        }
      }
    } catch (_) {
      if (model === FLASH_PLANNER_MODEL) markFlashPlannerDown();
    }
  }

  return buildHeuristicOrder('heuristic_fallback');
}

/**
 * Stitches ordered story clips into one master video with unified resolution/FPS,
 * tracked crop framing, smooth xfade transitions, and synchronized audio tracks.
 */
async function assembleMultiClipStory({
  clipPaths = [],
  workDir,
  uploadsDir,
  videoTitle = '',
  videoGoal = 'auto',
  ratio = '9:16',
  onProgress = () => {}
}) {
  const validPaths = (Array.isArray(clipPaths) ? clipPaths : []).filter((p) => p && fs.existsSync(p));
  if (validPaths.length < 2) {
    throw new Error('AI Story Director cần ít nhất 2 clip nguồn để xâu chuỗi câu chuyện.');
  }

  fs.mkdirSync(workDir, { recursive: true });
  onProgress('📖 AI Story Director đang đọc thông số & trích khung hình từng clip...');

  const clipInfos = [];
  for (let i = 0; i < validPaths.length.valueOf() && i < 12; i++) {
    const filePath = validPaths[i];
    const fileName = path.basename(filePath);
    const isImage = /\.(png|jpe?g|webp)$/i.test(filePath);
    const probe = await probeVideo(filePath);
    if (isImage) {
      probe.durationSec = 4.0;
      probe.hasAudio = false;
    }
    const dur = Math.max(1.2, Number(probe.durationSec) || 5);
    const framePaths = [];
    const sampleTimes = isImage ? [0] : [+(dur * 0.15).toFixed(2), +(dur * 0.60).toFixed(2)];
    for (let fIdx = 0; fIdx < sampleTimes.length; fIdx++) {
      const outJpg = path.join(workDir, `story_clip${i}_f${fIdx}.jpg`);
      try {
        const args = isImage
          ? ['-y', '-i', filePath, '-vf', "scale='min(480,iw)':-2", '-q:v', '4', outJpg]
          : ['-y', '-ss', String(sampleTimes[fIdx]), '-i', filePath, '-frames:v', '1', '-vf', "scale='min(480,iw)':-2", '-q:v', '4', outJpg];
        await runExec(ffmpegPath, args, 15000);
        if (fs.existsSync(outJpg)) framePaths.push(outJpg);
      } catch (_) {}
    }
    clipInfos.push({ index: i, filePath, fileName, isImage, probe, frames: framePaths });
  }

  onProgress(`🔍 Stage 1 (${FLASH_LITE_MODEL}): Phân loại vai trò từng cảnh trong câu chuyện...`);
  const classified = await classifyClipsWithFlashLite({
    clipInfos,
    workDir,
    videoTitle,
    videoGoal
  });

  onProgress(`🎬 Stage 2 (${FLASH_PLANNER_MODEL}): Sắp xếp thứ tự kể chuyện & nhịp chuyển cảnh...`);
  const sequenced = await sequenceStoryWithFlash({
    classifiedClips: classified.clips,
    clipInfos,
    videoTitle,
    videoGoal
  });

  // Normalize target dimensions (respect ratio choice or portrait majority)
  const portraitCount = clipInfos.filter((c) => (c.probe?.height || 0) >= (c.probe?.width || 1)).length;
  const resolvedRatio = ratio === '16:9' || ratio === '1:1' || ratio === '9:16'
    ? ratio
    : (portraitCount >= clipInfos.length / 2 ? '9:16' : '16:9');
  const targetW = resolvedRatio === '16:9' ? (IS_CLOUD ? 960 : 1280) : (resolvedRatio === '1:1' ? 720 : (IS_CLOUD ? 540 : 720));
  const targetH = resolvedRatio === '16:9' ? (IS_CLOUD ? 540 : 720) : (resolvedRatio === '1:1' ? 720 : (IS_CLOUD ? 960 : 1280));
  const fps = 24;

  onProgress(`⚙️ Đang ghép ${sequenced.orderedClips.length} cảnh thành Master Story Clip...`);
  const normClips = [];
  for (let i = 0; i < sequenced.orderedClips.length; i++) {
    const item = sequenced.orderedClips[i];
    const info = clipInfos[item.index];
    const normOut = path.join(workDir, `norm_story_${i}.mp4`);
    const segDur = Math.max(1.0, +(item.outSec - item.inSec).toFixed(2));
    const cx = Math.max(0.15, Math.min(0.85, Number(item.cx) || 0.5));
    const cy = Math.max(0.15, Math.min(0.85, Number(item.cy) || 0.46));

    // Tracked crop keeps detected object/face centered inside targetW x targetH
    const vf = `scale=${targetW}:${targetH}:force_original_aspect_ratio=increase:flags=fast_bilinear,crop=w=${targetW}:h=${targetH}:x='max(0\\,min(iw-ow\\,iw*${cx.toFixed(3)}-ow/2))':y='max(0\\,min(ih-oh\\,ih*${cy.toFixed(3)}-oh/2))',fps=${fps},setsar=1,format=yuv420p`;

    const args = info.isImage
      ? [
          '-y', '-loop', '1', '-framerate', String(fps), '-i', info.filePath,
          '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
          '-t', segDur.toFixed(2),
          '-vf', vf,
          '-map', '0:v', '-map', '1:a',
          '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '22', '-pix_fmt', 'yuv420p',
          '-c:a', 'aac', '-ar', '44100', '-ac', '2', '-b:a', '128k',
          ...(IS_CLOUD ? ['-threads', '2'] : []),
          normOut
        ]
      : info.probe?.hasAudio
        ? [
            '-y', '-ss', item.inSec.toFixed(2), '-i', info.filePath,
            '-t', segDur.toFixed(2),
            '-vf', vf,
            '-af', 'aresample=44100,aformat=channel_layouts=stereo',
            '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '22', '-pix_fmt', 'yuv420p',
            '-c:a', 'aac', '-ar', '44100', '-ac', '2', '-b:a', '128k',
            ...(IS_CLOUD ? ['-threads', '2'] : []),
            normOut
          ]
        : [
            '-y', '-ss', item.inSec.toFixed(2), '-i', info.filePath,
            '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
            '-t', segDur.toFixed(2),
            '-vf', vf,
            '-map', '0:v', '-map', '1:a',
            '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '22', '-pix_fmt', 'yuv420p',
            '-c:a', 'aac', '-ar', '44100', '-ac', '2', '-b:a', '128k',
            ...(IS_CLOUD ? ['-threads', '2'] : []),
            normOut
          ];

    await runExec(ffmpegPath, args, 60000);
    if (fs.existsSync(normOut) && fs.statSync(normOut).size > 2000) {
      normClips.push({ path: normOut, dur: segDur, transOut: item.transitionOut || 'fade', meta: item });
    }
  }

  if (normClips.length === 0) {
    throw new Error('Không thể chuẩn hóa clip nào để ghép Story.');
  }

  const masterName = `story_master_${Date.now()}.mp4`;
  const masterPath = path.join(uploadsDir, masterName);

  if (normClips.length === 1) {
    fs.copyFileSync(normClips[0].path, masterPath);
  } else {
    const xfadeDur = 0.25;
    let assembledOk = false;
    const canXfade = normClips.every((c) => c.dur >= 1.2);
    if (canXfade) {
      try {
        const fArgs = ['-y'];
        normClips.forEach((c) => fArgs.push('-i', c.path));
        const vChains = normClips.map((_, idx) => `[${idx}:v]settb=AVTB,fps=${fps},format=yuv420p,setsar=1,setpts=PTS-STARTPTS[nv${idx}]`);
        const aChains = normClips.map((_, idx) => `[${idx}:a]aresample=44100,aformat=channel_layouts=stereo,asetpts=PTS-STARTPTS[na${idx}]`);
        let prevV = 'nv0';
        let prevA = 'na0';
        let accDur = normClips[0].dur;

        for (let i = 1; i < normClips.length; i++) {
          const isLast = i === normClips.length - 1;
          const outV = isLast ? 'vout' : `vx${i}`;
          const outA = isLast ? 'aout' : `ax${i}`;
          const offset = Math.max(0.1, +(accDur - xfadeDur).toFixed(3));
          const trans = normClips[i - 1].transOut === 'smoothleft' ? 'smoothleft' : (normClips[i - 1].transOut === 'dissolve' ? 'dissolve' : 'fade');
          vChains.push(`[${prevV}][nv${i}]xfade=transition=${trans}:duration=${xfadeDur}:offset=${offset},format=yuv420p[${outV}]`);
          aChains.push(`[${prevA}][na${i}]acrossfade=d=${xfadeDur}[${outA}]`);
          prevV = outV;
          prevA = outA;
          accDur = offset + normClips[i].dur;
        }

        const fcPath = path.join(workDir, 'story_filter.txt');
        fs.writeFileSync(fcPath, [...vChains, ...aChains].join(';\n'), 'utf8');
        fArgs.push(
          '-filter_complex_script', fcPath,
          '-map', '[vout]', '-map', '[aout]',
          '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '22', '-pix_fmt', 'yuv420p',
          '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart',
          ...(IS_CLOUD ? ['-threads', '2'] : []),
          masterPath
        );
        await runExec(ffmpegPath, fArgs, 120000);
        assembledOk = fs.existsSync(masterPath) && fs.statSync(masterPath).size > 4000;
      } catch (_) {
        assembledOk = false;
      }
    }
    if (!assembledOk) {
      const concatListPath = path.join(workDir, 'story_concat.txt');
      fs.writeFileSync(
        concatListPath,
        normClips.map((c) => `file '${c.path.replace(/'/g, "'\\''")}'`).join('\n'),
        'utf8'
      );
      await runExec(ffmpegPath, [
        '-y', '-f', 'concat', '-safe', '0', '-i', concatListPath,
        '-c', 'copy', '-movflags', '+faststart',
        masterPath
      ], 90000);
    }
  }

  const masterProbe = await probeVideo(masterPath);
  return {
    masterFileName: masterName,
    masterPath,
    masterProbe,
    storyPlan: {
      narrativeArc: sequenced.narrativeArc,
      recommendedHook: sequenced.recommendedHook,
      orderedClips: sequenced.orderedClips,
      totalClipsUsed: normClips.length,
      totalDurationSec: masterProbe.durationSec,
      ratio: resolvedRatio,
      modelTiering: {
        clipClassifier: classified.modelUsed,
        storySequencer: sequenced.modelUsed
      }
    }
  };
}

module.exports = {
  classifyClipsWithFlashLite,
  sequenceStoryWithFlash,
  assembleMultiClipStory
};
