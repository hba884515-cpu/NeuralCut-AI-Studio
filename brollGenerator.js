const fs = require('fs');
const path = require('path');
const https = require('https');
const { execFile } = require('child_process');
const { GoogleGenAI } = require('@google/genai');
const { ffmpegPath, probeVideo } = require('./mediaProbe');
const { getGeminiApiKey } = require('./envStore');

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

async function tryGeminiImage(prompt, outPath, ratio = '9:16') {
  if (Date.now() < geminiQuotaBlockedUntil) return false;
  const apiKey = getGeminiApiKey();
  if (!apiKey) return false;
  const ai = new GoogleGenAI({ apiKey });
  const aspectHint = ratio === '16:9' ? 'widescreen 16:9 horizontal framing' : ratio === '1:1' ? 'square 1:1 framing' : 'vertical 9:16 TikTok framing';
  const models = ['gemini-nano-banana-2.1', 'gemini-3.1-flash-lite-image'];

  for (const model of models) {
    try {
      const r = await Promise.race([
        ai.interactions.create({
          model,
          input: `${prompt}, ${aspectHint}, photorealistic commercial photography, natural lighting, ultra crisp details, no text or watermarks`
        }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('GEMINI_IMAGE_TIMEOUT')), 15000))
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
        geminiQuotaBlockedUntil = Date.now() + 45000;
        break;
      }
    }
  }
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
  const cleanPrompt = `${prompt}, photorealistic commercial photography, crisp focus, natural light, no text, no logos`;
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(cleanPrompt)}?width=${width}&height=${height}&nologo=true&seed=${Math.floor(Math.random() * 99999)}`;
  return downloadBinary(url, outPath, 11000);
}

async function extractSourceCloseUpImage(sourceVideoPath, startSec, outPath, width = 540, height = 960) {
  if (sourceVideoPath && fs.existsSync(sourceVideoPath)) {
    try {
      const ts = Math.max(0.2, Number(startSec) || 1.5).toFixed(2);
      await runExec(ffmpegPath, [
        '-y', '-hide_banner', '-loglevel', 'error',
        '-ss', ts,
        '-i', sourceVideoPath,
        '-frames:v', '1',
        '-vf', `crop=iw*0.72:ih*0.72:(iw-iw*0.72)/2:(ih-ih*0.72)/2,scale=${width}:${height}:force_original_aspect_ratio=increase:flags=fast_bilinear,crop=${width}:${height},eq=contrast=1.10:saturation=1.16:brightness=0.02,unsharp=5:5:0.8`,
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
 * Resolves a B-Roll beat into a smooth animated WxH video segment of exact target duration.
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
  sourceVideoPath = ''
}) {
  const dur = Math.max(1.2, Math.min(5.0, Number(beat.durationSec) || 2.4));
  const outClipPath = path.join(workDir, `broll_seg_${idx}.mp4`);
  const overW = Math.round((width * 1.12) / 2) * 2;
  const overH = Math.round((height * 1.12) / 2) * 2;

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
  } else {
    // Priority 2: Nano Banana 2.1 AI image -> Wikimedia Real Photo -> Pollinations -> Source-Video Close-Up Zoom
    const imgPath = path.join(workDir, `broll_img_${idx}.jpg`);
    const prompt = beat.imagePrompt || beat.topic || 'Photorealistic commercial close-up photography';
    const searchKw = beat.searchQuery || beat.topic || '';
    let ok = await tryGeminiImage(prompt, imgPath, ratio);
    if (!ok && searchKw) {
      ok = await tryWikimediaCommonsPhoto(searchKw, imgPath);
    }
    if (!ok) {
      ok = await tryPollinationsImage(prompt, imgPath, overW, overH);
    }
    if (!ok) {
      await extractSourceCloseUpImage(sourceVideoPath, beat.startSec, imgPath, overW, overH);
    }
    chosenSource = imgPath;
    isVideoSrc = false;
  }

  const panExprX = idx % 2 === 0
    ? `min(iw-ow\\,(iw-ow)*t/${dur.toFixed(2)})`
    : `max(0\\,(iw-ow)*(1-t/${dur.toFixed(2)}))`;
  const panExprY = `min(ih-oh\\,(ih-oh)*0.5*(t/${dur.toFixed(2)}))`;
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
    // Pre-scale & color-adjust once (1 frame) so loop encoding only runs fast crop
    const prepImgPath = path.join(workDir, `broll_prep_${idx}.jpg`);
    await runExec(ffmpegPath, [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-i', chosenSource,
      '-vf', `scale=${overW}:${overH}:force_original_aspect_ratio=increase:flags=fast_bilinear,crop=${overW}:${overH}:(iw-ow)/2:(ih-oh)/2,eq=contrast=1.08:brightness=-0.03:saturation=1.10`,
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
