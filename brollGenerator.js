const fs = require('fs');
const path = require('path');
const https = require('https');
const { execFile } = require('child_process');
const { GoogleGenAI } = require('@google/genai');
const { ffmpegPath, probeVideo } = require('./mediaProbe');
const { getGeminiApiKey } = require('./envStore');

function runExec(bin, args, cwd, timeoutMs = 45000) {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { cwd, maxBuffer: 10 * 1024 * 1024, timeout: timeoutMs }, (err, stdout, stderr) => {
      if (err) return reject(new Error(stderr ? stderr.split(/[\r\n]+/).slice(-4).join(' | ') : err.message));
      resolve({ stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

async function tryGeminiImage(prompt, outPath, ratio = '9:16') {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return false;
  const ai = new GoogleGenAI({ apiKey, apiVersion: 'v1beta' });
  const aspect = ['9:16', '16:9', '1:1'].includes(ratio) ? ratio : '9:16';
  for (const model of ['gemini-nano-banana-2.1', 'gemini-3.1-flash-image']) {
    try {
      const r = await ai.interactions.create({
        model,
        response_modalities: ['image'],
        generation_config: { image_config: { aspect_ratio: aspect, image_size: '512' } },
        input: `${prompt}, cinematic photography, high contrast, ultra sharp, no text overlay`
      });
      const imgOut = (r.outputs || []).find((o) => o.type === 'image' && o.data);
      if (imgOut && imgOut.data) {
        fs.writeFileSync(outPath, Buffer.from(imgOut.data, 'base64'));
        if (fs.statSync(outPath).size > 4000) return true;
      }
    } catch (_) {
      // Fall through to Pollinations or local fallback
    }
  }
  return false;
}

function tryPollinationsImage(prompt, outPath, width = 540, height = 960) {
  const cleanPrompt = `${prompt}, cinematic lighting, ultra detailed commercial photography, clean composition, no words, no text`;
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(cleanPrompt)}?width=${width}&height=${height}&nologo=true&seed=${Math.floor(Math.random() * 99999)}`;
  return new Promise((resolve) => {
    const req = https.get(url, { headers: { 'User-Agent': 'NeuralCut-Broll/1.0' }, timeout: 18000 }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        return resolve(false);
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        const ctype = String(res.headers['content-type'] || '');
        if (buf.length > 4500 && ctype.startsWith('image/')) {
          fs.writeFileSync(outPath, buf);
          return resolve(true);
        }
        resolve(false);
      });
    });
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.on('error', () => resolve(false));
  });
}

async function generateLocalTechGridImage(outPath, width = 540, height = 960, seedIdx = 0) {
  const tints = ['0x0b1636', '0x1e0f2e', '0x0c2229', '0x231509'];
  const bg = tints[seedIdx % tints.length];
  await runExec(ffmpegPath, [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi',
    '-i', `color=c=${bg}:s=${width}x${height}:d=1`,
    '-vf', `drawgrid=w=${Math.round(width / 8)}:h=${Math.round(width / 8)}:t=1:c=0x00e5ff@0.18,vignette=PI/4`,
    '-frames:v', '1',
    outPath
  ], path.dirname(outPath));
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
  userBrollPaths = []
}) {
  const dur = Math.max(1.2, Math.min(5.0, Number(beat.durationSec) || 2.4));
  const outClipPath = path.join(workDir, `broll_seg_${idx}.mp4`);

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
    // Priority 2: AI Generated B-Roll image (Gemini -> Pollinations -> Local Tech Grid)
    const imgPath = path.join(workDir, `broll_img_${idx}.jpg`);
    const prompt = beat.imagePrompt || beat.topic || 'Modern commercial tech studio background';
    let ok = await tryGeminiImage(prompt, imgPath, ratio);
    if (!ok) {
      ok = await tryPollinationsImage(prompt, imgPath, width, height);
    }
    if (!ok) {
      await generateLocalTechGridImage(imgPath, width, height, idx);
    }
    chosenSource = imgPath;
    isVideoSrc = false;
  }

  // Render smooth fast Ken Burns drift via scale + time-based crop (15x faster than zoompan!)
  const overW = Math.round((width * 1.12) / 2) * 2;
  const overH = Math.round((height * 1.12) / 2) * 2;
  const panExprX = idx % 2 === 0
    ? `min(iw-ow\\,(iw-ow)*t/${dur.toFixed(2)})`
    : `max(0\\,(iw-ow)*(1-t/${dur.toFixed(2)}))`;
  const panExprY = `min(ih-oh\\,(ih-oh)*0.5*(t/${dur.toFixed(2)}))`;

  if (isVideoSrc) {
    const probe = await probeVideo(chosenSource);
    const speedFactor = probe.durationSec > dur * 1.6 ? 1.4 : 1.0;
    const vf = `setpts=PTS/${speedFactor},scale=${width}:${height}:force_original_aspect_ratio=increase:flags=fast_bilinear,crop=${width}:${height},fps=${fps},format=yuv420p`;
    await runExec(ffmpegPath, [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-stream_loop', '-1', '-i', chosenSource,
      '-t', dur.toFixed(2),
      '-vf', vf,
      '-an',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '23', '-pix_fmt', 'yuv420p',
      outClipPath
    ], workDir, 60000);
  } else {
    const vf = `scale=${overW}:${overH}:force_original_aspect_ratio=increase:flags=fast_bilinear,crop=${width}:${height}:'${panExprX}':'${panExprY}',eq=contrast=1.08:brightness=-0.03:saturation=1.10,format=yuv420p`;
    await runExec(ffmpegPath, [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-loop', '1', '-framerate', String(fps), '-i', chosenSource,
      '-t', dur.toFixed(2),
      '-vf', vf,
      '-an',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '23', '-pix_fmt', 'yuv420p',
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
    '-vf', `ass=logo_endcard.ass${assOpts},format=yuv420p`,
    '-an',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '22', '-pix_fmt', 'yuv420p',
    outPath
  ], workDir, 30000);

  return outPath;
}

module.exports = {
  buildBrollClipSegment,
  buildLogoEndCard
};
