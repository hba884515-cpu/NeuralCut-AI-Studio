const fs = require('fs');
const path = require('path');
const https = require('https');
const { execFile } = require('child_process');
const { GoogleGenAI } = require('@google/genai');
const { ffmpegPath, probeVideo } = require('./mediaProbe');
const { getGeminiApiKey } = require('./envStore');
const { getStage2Models, markFlashPlannerDown, FLASH_PLANNER_MODEL, FLASH_LITE_MODEL } = require('./aiBrain');

const IS_CLOUD = Boolean(
  process.env.RENDER ||
  process.env.RENDER_EXTERNAL_URL ||
  process.env.PORT === '10000'
);
let geminiQuotaBlockedUntil = 0;

function runExec(bin, args, cwd, timeoutMs = 60000) {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { cwd, maxBuffer: 10 * 1024 * 1024, timeout: timeoutMs }, (err, stdout, stderr) => {
      if (err) return reject(new Error(stderr ? stderr.split(/[\r\n]+/).slice(-4).join(' | ') : err.message));
      resolve({ stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

const VIETNAMESE_ENTITY_ANCHORS = [
  {
    pattern: /(miến|mien dong|sợi miến|soi mien|làm miến|nấu miến|bát miến)/i,
    visual: 'authentic Vietnamese dong glass vermicelli noodles (mien dong), ultra-thin translucent grey-white slippery cassava-canna cellophane strands, sun-dried on woven bamboo racks or served in clear savory broth',
    negative: 'NO yellow curly instant noodles, NO ramen, NO spaghetti, NO yellow egg wheat noodles, NO pasta, NO mi tom',
    searchQuery: 'cellophane glass vermicelli noodles'
  },
  {
    pattern: /(\bbún\b|bun rieu|bun cha|bun bo|sợi bún)/i,
    visual: 'authentic Vietnamese white round rice vermicelli noodles (bun), thin bright-white soft rice strands',
    negative: 'NO yellow instant noodles, NO ramen, NO pasta, NO spaghetti',
    searchQuery: 'rice vermicelli noodles vietnamese'
  },
  {
    pattern: /(\bphở\b|pho bo|pho ga|bánh phở)/i,
    visual: 'authentic Vietnamese pho soup with flat wide white rice noodles, clear aromatic beef or chicken broth, fresh herbs',
    negative: 'NO curly yellow ramen, NO instant noodles, NO udon',
    searchQuery: 'vietnamese pho noodle soup'
  },
  {
    pattern: /(bánh mì|banh mi)/i,
    visual: 'crispy golden Vietnamese banh mi baguette stuffed with roasted meat, pickled carrots, cucumber and cilantro',
    negative: 'NO hamburger bun, NO sliced sandwich bread',
    searchQuery: 'vietnamese banh mi sandwich'
  },
  {
    pattern: /(mật ong|mat ong)/i,
    visual: 'pure golden wildflower raw honey in clear glass jar and wooden dipper with natural honeycomb',
    negative: 'NO chocolate syrup, NO jam',
    searchQuery: 'raw honey jar honeycomb'
  },
  {
    pattern: /(cà phê|ca phe|coffee phin)/i,
    visual: 'authentic Vietnamese drip coffee with stainless phin filter and dark rich roasted coffee beans',
    negative: 'NO milk tea boba',
    searchQuery: 'vietnamese phin coffee drip'
  }
];

function applyVietnameseSubjectGuardrails({ prompt = '', searchQuery = '', topic = '', videoTitle = '', coreEntity = '' }) {
  const combined = `${videoTitle} ${coreEntity} ${topic} ${prompt} ${searchQuery}`;
  let enrichedPrompt = String(prompt || topic || coreEntity || videoTitle || 'Photorealistic commercial close-up photography').trim();
  let safeSearch = String(searchQuery || topic || coreEntity || '').trim();
  const negativeHints = [];

  for (const rule of VIETNAMESE_ENTITY_ANCHORS) {
    if (rule.pattern.test(combined)) {
      enrichedPrompt = `${rule.visual}. Scene focus: ${enrichedPrompt}. STRICTLY ${rule.negative}`;
      safeSearch = rule.searchQuery;
      negativeHints.push(rule.negative);
      break;
    }
  }

  if (videoTitle && !enrichedPrompt.toLowerCase().includes(videoTitle.toLowerCase().slice(0, 12))) {
    enrichedPrompt = `Exact subject from "${videoTitle}": ${enrichedPrompt}`;
  }

  return {
    enrichedPrompt,
    safeSearch,
    negativeSummary: negativeHints.join('; ')
  };
}

async function tryGeminiImage(prompt, outPath, ratio = '9:16', refFramePath = '') {
  if (Date.now() < geminiQuotaBlockedUntil) return false;
  const apiKey = getGeminiApiKey();
  if (!apiKey) return false;
  const ai = new GoogleGenAI({ apiKey });
  const validRatio = ['16:9', '9:16', '1:1'].includes(ratio) ? ratio : '9:16';
  const models = ['gemini-3.1-flash-lite-image', 'gemini-3.1-flash-image'];

  const textPrompt = `${prompt}, photorealistic commercial photography, natural editorial lighting, sharp focus on exact real product, strictly no text overlays, no watermarks`;
  const inputPayload = (refFramePath && fs.existsSync(refFramePath))
    ? [
        { type: 'text', text: `Use the same real product appearance seen in this reference video frame to generate a crisp commercial close-up B-roll photo: ${textPrompt}` },
        { type: 'image', data: fs.readFileSync(refFramePath).toString('base64'), mime_type: 'image/jpeg' }
      ]
    : textPrompt;

  for (const model of models) {
    try {
      const r = await Promise.race([
        ai.interactions.create({
          model,
          input: inputPayload,
          response_format: {
            type: 'image',
            aspect_ratio: validRatio
          }
        }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('GEMINI_IMAGE_TIMEOUT')), 11000))
      ]);
      const imgData =
        (r && r.output_image && r.output_image.data) ||
        (Array.isArray(r && r.outputs) && (r.outputs.find((o) => o.type === 'image' && o.data) || {}).data);
      if (imgData) {
        fs.writeFileSync(outPath, Buffer.from(imgData, 'base64'));
        if (fs.statSync(outPath).size > 4000) return true;
      }
    } catch (err) {
      const msg = String(err && err.message ? err.message : '');
      if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
        geminiQuotaBlockedUntil = Date.now() + 60000;
        break;
      }
    }
  }
  return false;
}

/**
 * Vision Verification Gate (Product-Referenced): Compares candidate B-Roll side-by-side
 * against the actual product frame from the user's video (form, material, color, model)
 * so mismatched items or lookalikes are rejected before entering the timeline.
 */
async function verifyBrollImageMatchesSubject(imgPath, {
  videoTitle = '',
  coreEntity = '',
  topic = '',
  negativeSummary = '',
  refFramePath = ''
}) {
  if (!imgPath || !fs.existsSync(imgPath)) return false;
  const apiKey = getGeminiApiKey();
  const targetDesc = [videoTitle, coreEntity, topic].filter(Boolean).join(' | ').trim();
  if (!apiKey || !targetDesc) return true;

  const hasRef = Boolean(refFramePath && fs.existsSync(refFramePath) && fs.statSync(refFramePath).size > 1200);
  const models = hasRef ? getStage2Models() : [FLASH_LITE_MODEL];

  try {
    const ai = new GoogleGenAI({ apiKey });
    const prompt = [
      'Bạn là kiểm duyệt viên hình ảnh minh họa B-Roll cho video chuyên nghiệp.',
      `Chủ đề / Tiêu đề video: "${targetDesc}".`,
      negativeSummary ? `LƯU Ý CẤM NHẦM LẪN: ${negativeSummary}.` : '',
      hasRef
        ? 'BẠN ĐƯỢC CUNG CẤP 2 ẢNH:\n- ẢNH 1: Khung hình THỰC TẾ chứa sản phẩm/chủ thể gốc trong video người dùng.\n- ẢNH 2: Ảnh B-Roll ứng viên cần kiểm duyệt.\nHÃY ĐỐI CHIẾU TRỰC TIẾP ẢNH 2 VỚI ẢNH 1:\n- match = true CHỈ KHI Ảnh 2 đúng sản phẩm/chủ thể VÀ khớp form dáng, chất liệu, màu sắc, mẫu mã với Ảnh 1 (không phải hàng nhái khác form/khác vải/khác loại sợi, không chữ rác, không mờ vỡ).\n- match = false NGAY NẾU khác form sản phẩm, khác chất liệu, khác mẫu hoặc sai hoàn toàn.'
        : 'Kiểm tra kỹ ảnh đính kèm: match = true CHỈ KHI miêu tả ĐÚNG đối tượng/sản phẩm của tiêu đề, không nhầm món, không chữ rác, không mờ vỡ.',
      'Trả về JSON: { "match": boolean, "formMatchScore": number, "detected": string, "reason": string }'
    ].filter(Boolean).join('\n');

    const inputs = [{ type: 'text', text: prompt }];
    if (hasRef) {
      inputs.push({ type: 'image', data: fs.readFileSync(refFramePath).toString('base64'), mime_type: 'image/jpeg' });
    }
    inputs.push({ type: 'image', data: fs.readFileSync(imgPath).toString('base64'), mime_type: 'image/jpeg' });

    for (const model of models) {
      const waitMs = model === FLASH_PLANNER_MODEL ? 7500 : 9000;
      try {
        const interaction = await Promise.race([
          ai.interactions.create({
            model,
            input: inputs,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  match: { type: 'boolean' },
                  formMatchScore: { type: 'number' },
                  detected: { type: 'string' },
                  reason: { type: 'string' }
                },
                required: ['match']
              }
            }
          }),
          new Promise((_, rej) => setTimeout(() => rej(new Error('VERIFY_TIMEOUT')), waitMs))
        ]);

        const raw = String(interaction && interaction.output_text || '').trim();
        const m = raw.match(/\{[\s\S]*\}/);
        if (m) {
          const parsed = JSON.parse(m[0]);
          if (parsed && typeof parsed.match === 'boolean') {
            if (hasRef && typeof parsed.formMatchScore === 'number' && parsed.formMatchScore < 0.72) {
              return false;
            }
            return parsed.match;
          }
        }
      } catch (_) {
        if (model === FLASH_PLANNER_MODEL) markFlashPlannerDown();
      }
    }
  } catch (_) {}
  // Fail-closed: if unsure or verification failed, reject external image so real source footage is used instead
  return false;
}

function fetchJson(url, timeoutMs = 6000) {
  return new Promise((resolve) => {
    const req = https.get(url, { headers: { 'User-Agent': 'NeuralCut-Studio/2.0 (video-broll)' }, timeout: timeoutMs }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        return resolve(null);
      }
      let raw = '';
      res.on('data', (c) => { raw += c.toString(); });
      res.on('end', () => {
        try { resolve(JSON.parse(raw)); } catch (_) { resolve(null); }
      });
    });
    req.on('timeout', () => { req.destroy(); resolve(null); });
    req.on('error', () => resolve(null));
  });
}

function downloadBinary(url, outPath, timeoutMs = 8000) {
  return new Promise((resolve) => {
    const req = https.get(url, { headers: { 'User-Agent': 'NeuralCut-Studio/2.0 (video-broll)' }, timeout: timeoutMs }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return downloadBinary(res.headers.location, outPath, timeoutMs).then(resolve);
      }
      if (res.statusCode !== 200) {
        res.resume();
        return resolve(false);
      }
      const ctype = String(res.headers['content-type'] || '');
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        if (buf.length > 5000 && ctype.startsWith('image/')) {
          fs.writeFileSync(outPath, buf);
          return resolve(true);
        }
        resolve(false);
      });
    });
    req.on('timeout', () => { req.destroy(); resolve(false); });
    req.on('error', () => resolve(false));
  });
}

async function tryWikimediaCommonsPhoto(searchQuery, outPath) {
  const q = String(searchQuery || '').replace(/[^\p{L}\p{N}\s-]/gu, ' ').trim();
  if (!q) return false;
  const apiUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(q)}&gsrlimit=6&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=960&format=json`;
  const data = await fetchJson(apiUrl, 6000);
  const pages = data && data.query && data.query.pages ? Object.values(data.query.pages) : [];
  for (const p of pages) {
    const info = p && Array.isArray(p.imageinfo) ? p.imageinfo[0] : null;
    if (!info) continue;
    if (!/^image\/(jpeg|jpg|png|webp)$/i.test(info.mime || '')) continue;
    if ((info.width || 0) < 480 || (info.height || 0) < 360) continue;
    const candidateUrl = info.thumburl || info.url;
    if (candidateUrl && (await downloadBinary(candidateUrl, outPath, 8000))) {
      return true;
    }
  }
  return false;
}

function tryPollinationsImage(prompt, outPath, width = 540, height = 960) {
  const cleanPrompt = `${prompt}, photorealistic editorial photography, sharp real textures, natural lighting, strictly no text, no logos, no ramen unless requested`;
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(cleanPrompt)}?width=${width}&height=${height}&nologo=true&seed=${Math.floor(Math.random() * 99999)}`;
  return downloadBinary(url, outPath, 11000);
}

async function extractSourceCloseUpImage(sourceVideoPath, startSec, outPath, width = 540, height = 960, focusPoint = null) {
  const cx = Number.isFinite(Number(focusPoint?.cx)) ? Math.max(0.15, Math.min(0.85, Number(focusPoint.cx))) : 0.5;
  const cy = Number.isFinite(Number(focusPoint?.cy)) ? Math.max(0.15, Math.min(0.85, Number(focusPoint.cy))) : 0.46;
  const cropExpr = `crop=trunc(iw*0.66/2)*2:trunc(ih*0.66/2)*2:trunc(min(iw-iw*0.66\\,max(0\\,iw*${cx.toFixed(3)}-iw*0.33))/2)*2:trunc(min(ih-ih*0.66\\,max(0\\,ih*${cy.toFixed(3)}-ih*0.33))/2)*2`;
  if (sourceVideoPath && fs.existsSync(sourceVideoPath)) {
    try {
      const ts = Math.max(0.25, Number(startSec) || 1.5).toFixed(2);
      await runExec(ffmpegPath, [
        '-y', '-hide_banner', '-loglevel', 'error',
        '-ss', ts,
        '-i', sourceVideoPath,
        '-frames:v', '1',
        '-vf', `${cropExpr},scale=${width}:${height}:force_original_aspect_ratio=increase:flags=fast_bilinear,crop=${width}:${height},eq=contrast=1.06:saturation=1.08:brightness=0.01,unsharp=5:5:0.7`,
        outPath
      ], path.dirname(outPath), 20000);
      if (fs.existsSync(outPath) && fs.statSync(outPath).size > 2000) return true;
    } catch (_) {}
  }
  await runExec(ffmpegPath, [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi',
    '-i', `color=c=0x16120d:s=${width}x${height}:d=1`,
    '-vf', `vignette=PI/4`,
    '-frames:v', '1',
    outPath
  ], path.dirname(outPath));
  return true;
}

/**
 * Resolves a B-Roll beat into a smooth animated WxH video segment of exact target duration,
 * guarded by Vietnamese Entity Anchors, Product Reference Matching, and Object-Tracked B-Cam crops.
 */
async function buildBrollClipSegment({
  beat,
  idx,
  workDir,
  width,
  height,
  fps = 24,
  ratio = '9:16',
  userBrollPaths = [],
  sourceVideoPath = '',
  productRefFramePath = '',
  focusPoint = null,
  videoTitle = '',
  coreEntity = '',
  brollPolicy = 'allow_ai_stock'
}) {
  const dur = Math.max(1.2, Math.min(5.0, Number(beat.durationSec) || 2.4));
  const outClipPath = path.join(workDir, `broll_seg_${idx}.mp4`);
  const overW = Math.round((width * 1.12) / 2) * 2;
  const overH = Math.round((height * 1.12) / 2) * 2;
  const trackCx = Number.isFinite(Number(beat.focusCx))
    ? Math.max(0.15, Math.min(0.85, Number(beat.focusCx)))
    : (Number.isFinite(Number(focusPoint?.cx)) ? Math.max(0.15, Math.min(0.85, Number(focusPoint.cx))) : 0.5);
  const trackCy = Number.isFinite(Number(beat.focusCy))
    ? Math.max(0.15, Math.min(0.85, Number(beat.focusCy)))
    : (Number.isFinite(Number(focusPoint?.cy)) ? Math.max(0.15, Math.min(0.85, Number(focusPoint.cy))) : 0.46);

  // Priority 1: Use user-supplied B-Roll asset if available
  let chosenSource = '';
  let isVideoSrc = false;
  if (typeof beat.userAssetIndex === 'number' && userBrollPaths[beat.userAssetIndex]) {
    chosenSource = userBrollPaths[beat.userAssetIndex];
  } else if (userBrollPaths.length > 0 && idx < userBrollPaths.length) {
    chosenSource = userBrollPaths[idx];
  }

  if (chosenSource && fs.existsSync(chosenSource)) {
    isVideoSrc = /\.(mp4|mov|mkv|webm|m4v)$/i.test(chosenSource);
    beat._resolvedSourceType = 'user_asset';
  } else {
    const imgPath = path.join(workDir, `broll_img_${idx}.jpg`);
    const allowFabricated = brollPolicy !== 'authentic_only';
    let verifiedOk = false;

    if (allowFabricated) {
      let refFramePath = (productRefFramePath && fs.existsSync(productRefFramePath))
        ? productRefFramePath
        : path.join(workDir, `broll_ref_${idx}.jpg`);
      if (refFramePath.endsWith(`broll_ref_${idx}.jpg`) && sourceVideoPath && fs.existsSync(sourceVideoPath)) {
        try {
          await extractSourceCloseUpImage(sourceVideoPath, beat.startSec, refFramePath, 540, 540, { cx: trackCx, cy: trackCy });
        } catch (_) {}
      }

      const { enrichedPrompt, safeSearch, negativeSummary } = applyVietnameseSubjectGuardrails({
        prompt: beat.imagePrompt || beat.topic,
        searchQuery: beat.searchQuery,
        topic: beat.topic,
        videoTitle,
        coreEntity
      });
      const verifyCtx = { videoTitle, coreEntity, topic: beat.topic, negativeSummary, refFramePath };
      const brollDeadline = Date.now() + 26000;

      if (Date.now() < brollDeadline && await tryGeminiImage(enrichedPrompt, imgPath, ratio, refFramePath)) {
        verifiedOk = await verifyBrollImageMatchesSubject(imgPath, verifyCtx);
        if (verifiedOk) beat._resolvedSourceType = 'ai_generated';
        else { try { fs.rmSync(imgPath, { force: true }); } catch (_) {} }
      }
      if (!verifiedOk && safeSearch && Date.now() < brollDeadline) {
        if (await tryWikimediaCommonsPhoto(safeSearch, imgPath)) {
          verifiedOk = await verifyBrollImageMatchesSubject(imgPath, verifyCtx);
          if (verifiedOk) beat._resolvedSourceType = 'wikimedia_stock';
          else { try { fs.rmSync(imgPath, { force: true }); } catch (_) {} }
        }
      }
      if (!verifiedOk && Date.now() < brollDeadline) {
        if (await tryPollinationsImage(enrichedPrompt, imgPath, overW, overH)) {
          verifiedOk = await verifyBrollImageMatchesSubject(imgPath, verifyCtx);
          if (verifiedOk) beat._resolvedSourceType = 'ai_generated';
          else { try { fs.rmSync(imgPath, { force: true }); } catch (_) {} }
        }
      }
    }

    const isRealSourceVideo = sourceVideoPath && fs.existsSync(sourceVideoPath) && !/\.(png|jpe?g|webp)$/i.test(sourceVideoPath);
    if (!verifiedOk && isRealSourceVideo) {
      // Tracked Close-Up Crop cut directly from user's real footage (never claiming to be a separate camera)
      try {
        const srcProbe = await probeVideo(sourceVideoPath);
        const srcDur = Math.max(1.5, Number(srcProbe?.durationSec) || 6);
        const grabStart = Math.max(0.15, Math.min(Math.max(0.15, srcDur - dur - 0.1), Number(beat.startSec) || 1.2));
        const cScale = Math.max(0.52, Math.min(0.76, Number(beat.cropScale) || 0.66));
        const halfC = (cScale / 2).toFixed(3);
        const cStr = cScale.toFixed(2);
        const vfBCam = `crop=trunc(iw*${cStr}/2)*2:trunc(ih*${cStr}/2)*2:trunc(min(iw-iw*${cStr}\\,max(0\\,iw*${trackCx.toFixed(3)}-iw*${halfC}))/2)*2:trunc(min(ih-ih*${cStr}\\,max(0\\,ih*${trackCy.toFixed(3)}-ih*${halfC}))/2)*2,scale=${width}:${height}:force_original_aspect_ratio=increase:flags=fast_bilinear,crop=${width}:${height},eq=contrast=1.05:saturation=1.06:brightness=0.01,unsharp=5:5:0.7,setsar=1,fps=${fps},format=yuv420p`;
        await runExec(ffmpegPath, [
          '-y', '-hide_banner', '-loglevel', 'error',
          '-ss', grabStart.toFixed(2),
          '-i', sourceVideoPath,
          '-t', dur.toFixed(2),
          '-vf', vfBCam,
          '-an',
          ...(IS_CLOUD ? ['-threads', '2'] : []),
          '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '23', '-pix_fmt', 'yuv420p',
          outClipPath
        ], workDir, 45000);
        if (fs.existsSync(outClipPath) && fs.statSync(outClipPath).size > 4000) {
          beat._resolvedSourceType = 'source_bcam';
          beat._isTrackedCrop = true;
          return outClipPath;
        }
      } catch (_) {}
    }
    if (!verifiedOk) {
      // Authentic high-res close-up crop centered on tracked product/subject
      await extractSourceCloseUpImage(sourceVideoPath, beat.startSec, imgPath, overW, overH, { cx: trackCx, cy: trackCy });
      beat._resolvedSourceType = 'source_bcam';
    }
    chosenSource = imgPath;
    isVideoSrc = false;
  }

  // Pro Ease-In-Out motorized slider curve (soft start -> smooth glide -> gentle stop)
  const easeTerm = `0.5*(1-cos(PI*min(1\\,t/${dur.toFixed(2)})))`;
  const panExprX = idx % 2 === 0
    ? `(iw-ow)*${easeTerm}`
    : `(iw-ow)*(1-${easeTerm})`;
  const panExprY = `(ih-oh)*0.5*${easeTerm}`;
  const threadArgs = IS_CLOUD ? ['-threads', '2'] : [];

  if (isVideoSrc) {
    const probe = await probeVideo(chosenSource);
    const speedFactor = probe.durationSec > dur * 1.6 ? 1.4 : 1.0;
    const vf = `setpts=PTS/${speedFactor},scale=${width}:${height}:force_original_aspect_ratio=increase:flags=fast_bilinear,crop=${width}:${height},setsar=1,fps=${fps},format=yuv420p`;
    await runExec(ffmpegPath, [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-stream_loop', '-1', '-i', chosenSource,
      '-t', dur.toFixed(2),
      '-vf', vf,
      '-an',
      ...threadArgs,
      '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '24', '-pix_fmt', 'yuv420p',
      outClipPath
    ], workDir, 60000);
  } else {
    // Pre-scale & preserve authentic product colors cleanly
    const prepImgPath = path.join(workDir, `broll_prep_${idx}.jpg`);
    await runExec(ffmpegPath, [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-i', chosenSource,
      '-vf', `scale=${overW}:${overH}:force_original_aspect_ratio=increase:flags=fast_bilinear,crop=${overW}:${overH}:(iw-ow)/2:(ih-oh)/2,eq=contrast=1.04:saturation=1.05`,
      '-frames:v', '1',
      prepImgPath
    ], workDir, 25000);

    const vf = `crop=${width}:${height}:'${panExprX}':'${panExprY}',setsar=1,format=yuv420p`;
    await runExec(ffmpegPath, [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-loop', '1', '-framerate', String(fps), '-i', prepImgPath,
      '-t', dur.toFixed(2),
      '-vf', vf,
      '-an',
      ...threadArgs,
      '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '24', '-pix_fmt', 'yuv420p',
      outClipPath
    ], workDir, 45000);
  }

  return outClipPath;
}

/**
 * Generates a crisp 1.2s Brand Logo End Flash (like Video 1 TECH & Video 2 YOUR LOGO).
 */
async function buildLogoEndCard({ brandText = 'NEURALCUT AI', width, height, fps = 24, workDir, fontsDir = '' }) {
  const outPath = path.join(workDir, 'logo_endcard.mp4');
  const assPath = path.join(workDir, 'logo_endcard.ass');
  const cleanBrand = String(brandText || 'NEURALCUT AI').replace(/[@\\{}]/g, '').trim().toUpperCase() || 'NEURALCUT AI';
  const hasFonts = fontsDir && fs.existsSync(fontsDir) && fs.readdirSync(fontsDir).some((f) => /\.(ttf|otf)$/i.test(f));
  const fontName = hasFonts ? 'Be Vietnam Pro' : 'Arial';
  const fSize = Math.round(Math.min(width, height) * 0.085);
  const subSize = Math.round(Math.min(width, height) * 0.035);
  const threadArgs = IS_CLOUD ? ['-threads', '2'] : [];

  const ass = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Brand,${fontName},${fSize},&H00111827,&H00FFFFFF,&H00FFFFFF,&H00FFFFFF,-1,0,0,0,100,100,2,0,1,0,0,5,30,30,20,1`,
    `Style: Tag,${fontName},${subSize},&H00EB6325,&H00FFFFFF,&H00FFFFFF,&H00FFFFFF,-1,0,0,0,100,100,1,0,1,0,0,2,30,30,${Math.round(height * 0.36)},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    `Dialogue: 1,0:00:00.00,0:00:01.30,Brand,,0,0,0,,{\\fad(120,140)\\fscx80\\fscy80\\t(0,220,\\fscx106\\fscy106)\\t(220,360,\\fscx100\\fscy100)}${cleanBrand}`,
    `Dialogue: 2,0:00:00.12,0:00:01.30,Tag,,0,0,0,,{\\fad(150,150)}PRODUCED BY AI DIRECTOR`
  ].join('\n');
  fs.writeFileSync(assPath, ass, 'utf8');

  const assOpts = hasFonts ? `:fontsdir='${fontsDir.replace(/\\/g, '/').replace(/:/g, '\\:')}'` : '';
  await runExec(ffmpegPath, [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', `color=c=0xf8fafc:s=${width}x${height}:r=${fps}:d=1.3`,
    '-vf', `ass=logo_endcard.ass${assOpts},setsar=1,format=yuv420p`,
    '-an',
    ...threadArgs,
    '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '22', '-pix_fmt', 'yuv420p',
    outPath
  ], workDir, 45000);

  return outPath;
}

module.exports = {
  buildBrollClipSegment,
  buildLogoEndCard
};
