const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { URL } = require('url');

const { saveGeminiApiKey, getKeyStatus } = require('./envStore');
const { probeVideo, detectKeepSegments, extractAudioMp3, ffmpegPath } = require('./mediaProbe');
const { transcribeAudioWithGemini, buildSegmentsFromText } = require('./aiSubtitles');
const { ensureBuiltInBgms, synthesizeVietnameseVoiceover, measureAndPlanWithBrain, analyzeReferenceStyle } = require('./aiBrain');
const { ensureBuiltInSfx } = require('./sfxEngine');
const { runAutoEditJob } = require('./videoRenderer');
const { runOutputQC } = require('./qcInspector');
const { assembleMultiClipStory } = require('./storyDirector');
const { generateHookDirectorPlan, buildHookRenderDirective, loadAbTests, saveAbTestBatch, evaluateAbMetrics } = require('./hookDirector');
const { TEXT_STYLES } = require('./textDirector');
const { loadStyleLibrary, learnReferenceStyleBlueprint, recordHookFeedback, getLearnedHookPreferences } = require('./styleLearning');
const {
  analyzeAndLearnReferenceVideo,
  recordSkillFeedback,
  deleteReferenceProfile,
  getDashboardStats,
  exportKnowledgeBase,
  importKnowledgeBase
} = require('./knowledgeBase');
const { TREND_SOURCES, loadTemplateStore, scanAndGrowTemplates, addTemplateFromReferenceDna } = require('./templateScanner');
const { COOKIE_NAME, SESSION_TTL_MS, getSessionFromRequest, loginUser, registerUser, logoutSession } = require('./authStore');

const PORT = Number(process.env.PORT || 3950);
const UPLOADS_DIR = path.join(__dirname, 'uploads');
const BGM_DIR = path.join(__dirname, 'bgm');
const SFX_DIR = path.join(__dirname, 'sfx');
const OUTPUTS_DIR = path.join(__dirname, 'outputs');
const WORK_DIR = path.join(__dirname, 'work');
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const PROJECTS_PATH = path.join(DATA_DIR, 'projects.json');
const SAMPLES_ROOT = path.resolve(__dirname, '..');

for (const dir of [UPLOADS_DIR, BGM_DIR, SFX_DIR, OUTPUTS_DIR, WORK_DIR, PUBLIC_DIR, DATA_DIR]) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function loadProjects() {
  try {
    if (fs.existsSync(PROJECTS_PATH)) {
      const data = JSON.parse(fs.readFileSync(PROJECTS_PATH, 'utf8'));
      if (Array.isArray(data)) return data;
    }
  } catch (_) {}
  return [];
}

function saveProjects(list) {
  fs.writeFileSync(PROJECTS_PATH, JSON.stringify(list, null, 2), 'utf8');
}

const jobs = new Map();

function sanitizeFileName(rawName, fallbackExt = '.mp4') {
  const base = path.basename(String(rawName || `video_${Date.now()}${fallbackExt}`));
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_');
  return cleaned || `media_${Date.now()}${fallbackExt}`;
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req, limitBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', chunk => {
      total += chunk.length;
      if (total > limitBytes) {
        req.destroy();
        return reject(new Error('Payload quá lớn'));
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const txt = Buffer.concat(chunks).toString('utf8').trim();
        resolve(txt ? JSON.parse(txt) : {});
      } catch (_) {
        reject(new Error('Dữ liệu JSON không hợp lệ'));
      }
    });
    req.on('error', reject);
  });
}

function streamUploadToFile(req, destPath, maxBytes = 500 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let written = 0;
    let settled = false;
    const out = fs.createWriteStream(destPath);
    const fail = (err) => {
      if (settled) return;
      settled = true;
      try { out.destroy(); } catch (_) {}
      try { fs.rmSync(destPath, { force: true }); } catch (_) {}
      reject(err);
    };
    req.on('data', chunk => {
      written += chunk.length;
      if (written > maxBytes) {
        try { req.destroy(); } catch (_) {}
        fail(new Error('File vượt quá giới hạn 500MB'));
      }
    });
    req.on('aborted', () => fail(new Error('Kết nối tải lên bị ngắt giữa chừng — vui lòng thử lại')));
    req.on('error', fail);
    out.on('error', fail);
    out.on('finish', () => {
      if (settled) return;
      settled = true;
      resolve(written);
    });
    req.pipe(out);
  });
}

function serveMediaWithRange(req, res, filePath, contentType, downloadName = null) {
  if (!fs.existsSync(filePath)) {
    res.writeHead(404);
    return res.end('Not found');
  }
  const stat = fs.statSync(filePath);
  const total = stat.size;
  const headers = {
    'Content-Type': contentType,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-cache'
  };
  if (downloadName) {
    headers['Content-Disposition'] = `attachment; filename="${downloadName}"`;
  }

  const range = req.headers.range;
  if (range && range.startsWith('bytes=')) {
    const [startStr, endStr] = range.replace(/bytes=/, '').split('-');
    let start = startStr === '' ? Math.max(0, total - (parseInt(endStr, 10) || 0)) : parseInt(startStr, 10);
    let end = startStr === '' ? total - 1 : (endStr ? Math.min(total - 1, parseInt(endStr, 10)) : total - 1);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= total || start > end) {
      res.writeHead(416, { 'Content-Range': `bytes */${total}` });
      return res.end();
    }
    res.writeHead(206, {
      ...headers,
      'Content-Range': `bytes ${start}-${end}/${total}`,
      'Content-Length': (end - start) + 1
    });
    if (req.method === 'HEAD') return res.end();
    const rs = fs.createReadStream(filePath, { start, end });
    res.on('close', () => { try { rs.destroy(); } catch (_) {} });
    rs.on('error', () => { try { res.end(); } catch (_) {} });
    rs.pipe(res);
    return;
  }

  res.writeHead(200, { ...headers, 'Content-Length': total });
  if (req.method === 'HEAD') return res.end();
  const rs = fs.createReadStream(filePath);
  res.on('close', () => { try { rs.destroy(); } catch (_) {} });
  rs.on('error', () => { try { res.end(); } catch (_) {} });
  rs.pipe(res);
}

function listFilesMeta(dir, extsRegex, urlPrefix) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter(f => extsRegex.test(f))
    .map(f => {
      const full = path.join(dir, f);
      const st = fs.statSync(full);
      const mediaType = /\.(png|jpe?g|webp)$/i.test(f)
        ? 'image'
        : (/\.(mp3|wav|m4a|aac|ogg)$/i.test(f) ? 'audio' : 'video');
      return {
        name: f,
        mediaType,
        sizeBytes: st.size,
        mtimeMs: st.mtimeMs,
        url: `${urlPrefix}/${encodeURIComponent(f)}`
      };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);
}

function listSampleVideos() {
  try {
    const found = fs.readdirSync(SAMPLES_ROOT)
      .filter(f => /\.(mp4|mov)$/i.test(f))
      .map(f => {
        const st = fs.statSync(path.join(SAMPLES_ROOT, f));
        return { name: f, sizeBytes: st.size };
      })
      .slice(0, 10);
    if (found.length > 0) return found;
  } catch (_) {}
  return [{ name: 'demo_ai_studio_6s.mp4', sizeBytes: 420000 }];
}

function setSessionCookie(res, sid, maxAgeSec) {
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=${encodeURIComponent(sid)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSec}`);
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const pathname = reqUrl.pathname;

  if (pathname === '/healthz' && req.method === 'GET') {
    return sendJson(res, 200, { ok: true, status: 'healthy', port: PORT });
  }

  if (pathname === '/' && req.method === 'GET') {
    const htmlPath = path.join(PUBLIC_DIR, 'index.html');
    if (!fs.existsSync(htmlPath)) {
      res.writeHead(404);
      return res.end('UI not found');
    }
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, must-revalidate'
    });
    return fs.createReadStream(htmlPath).pipe(res);
  }

  if ((pathname === '/styles.css' || pathname === '/app.js') && (req.method === 'GET' || req.method === 'HEAD')) {
    const staticFile = path.join(PUBLIC_DIR, pathname.slice(1));
    if (!fs.existsSync(staticFile)) {
      res.writeHead(404);
      return res.end('Not found');
    }
    const cType = pathname.endsWith('.css') ? 'text/css; charset=utf-8' : 'application/javascript; charset=utf-8';
    res.writeHead(200, {
      'Content-Type': cType,
      'Cache-Control': 'no-store, must-revalidate'
    });
    if (req.method === 'HEAD') return res.end();
    return fs.createReadStream(staticFile).pipe(res);
  }

  if (pathname.startsWith('/assets/') && (req.method === 'GET' || req.method === 'HEAD')) {
    const safeAsset = path.basename(decodeURIComponent(pathname.replace('/assets/', '')));
    const assetPath = path.join(PUBLIC_DIR, 'assets', safeAsset);
    if (!safeAsset || !fs.existsSync(assetPath)) {
      res.writeHead(404);
      return res.end('Not found');
    }
    const ext = path.extname(safeAsset).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : (ext === '.webp' ? 'image/webp' : (ext === '.svg' ? 'image/svg+xml' : 'image/jpeg'));
    res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'public, max-age=86400' });
    if (req.method === 'HEAD') return res.end();
    return fs.createReadStream(assetPath).pipe(res);
  }

  if (pathname === '/api/templates' && req.method === 'GET') {
    const store = loadTemplateStore(DATA_DIR);
    return sendJson(res, 200, {
      ok: true,
      lastScanAt: store.lastScanAt,
      scanCount: store.scanCount || 1,
      sourceLogs: store.sourceLogs || [],
      sources: TREND_SOURCES,
      templates: store.templates || []
    });
  }

  if (pathname === '/api/auth/me' && req.method === 'GET') {
    const session = getSessionFromRequest(req);
    return sendJson(res, 200, {
      ok: true,
      authenticated: Boolean(session),
      user: session ? { id: session.userId, username: session.username, displayName: session.displayName, role: session.role } : null
    });
  }

  if (pathname === '/api/auth/login' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const { sid, user } = loginUser(body.username, body.password);
      setSessionCookie(res, sid, Math.floor(SESSION_TTL_MS / 1000));
      return sendJson(res, 200, { ok: true, user });
    } catch (err) {
      return sendJson(res, 401, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/auth/register' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const { sid, user } = registerUser(body.username, body.password, body.displayName);
      setSessionCookie(res, sid, Math.floor(SESSION_TTL_MS / 1000));
      return sendJson(res, 200, { ok: true, user });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/auth/logout' && req.method === 'POST') {
    logoutSession(req);
    setSessionCookie(res, '', 0);
    return sendJson(res, 200, { ok: true });
  }

  const session = getSessionFromRequest(req);
  if (!session) {
    return sendJson(res, 401, { ok: false, error: 'Chưa đăng nhập phiên Studio.' });
  }

  if (pathname === '/api/status' && req.method === 'GET') {
    return sendJson(res, 200, {
      ok: true,
      port: PORT,
      user: { id: session.userId, username: session.username, displayName: session.displayName, role: session.role },
      ffmpegReady: Boolean(ffmpegPath && fs.existsSync(ffmpegPath)),
      keyStatus: getKeyStatus(),
      uploads: listFilesMeta(UPLOADS_DIR, /\.(mp4|mov|mkv|webm|m4v|png|jpe?g|webp)$/i, '/uploads'),
      bgms: listFilesMeta(BGM_DIR, /\.(mp3|wav|m4a|aac|ogg)$/i, '/bgm'),
      outputs: listFilesMeta(OUTPUTS_DIR, /\.(mp4|mov)$/i, '/outputs'),
      samples: listSampleVideos(),
      projects: loadProjects()
    });
  }

  if (pathname === '/api/projects' && req.method === 'GET') {
    return sendJson(res, 200, { ok: true, projects: loadProjects() });
  }

  if (pathname === '/api/projects' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const list = loadProjects();
      const proj = {
        id: body.id || `PRJ-${Date.now().toString(36).toUpperCase()}`,
        name: String(body.name || 'Dự án Video AI mới').trim(),
        inputName: String(body.inputName || ''),
        ratio: body.ratio || '9:16',
        stylePreset: body.stylePreset || 'TikTok Viral',
        status: body.status || 'Đang dựng',
        outputName: body.outputName || '',
        durationSec: Number(body.durationSec) || 0,
        updatedAt: new Date().toISOString()
      };
      const idx = list.findIndex(p => p.id === proj.id);
      if (idx >= 0) list[idx] = { ...list[idx], ...proj };
      else list.unshift(proj);
      saveProjects(list.slice(0, 60));
      return sendJson(res, 200, { ok: true, project: proj, projects: loadProjects() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname.startsWith('/api/projects/') && req.method === 'DELETE') {
    const id = decodeURIComponent(pathname.replace('/api/projects/', ''));
    const next = loadProjects().filter(p => p.id !== id);
    saveProjects(next);
    return sendJson(res, 200, { ok: true, projects: next });
  }

  if (pathname === '/api/config/key' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      saveGeminiApiKey(body.apiKey);
      return sendJson(res, 200, { ok: true, keyStatus: getKeyStatus() });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  async function finalizeUploadedMedia(destPath, safeName) {
    const isImg = /\.(png|jpe?g|webp)$/i.test(safeName);
    if (isImg) {
      return {
        finalName: safeName,
        mediaType: 'image',
        probe: {
          fileName: safeName,
          mediaType: 'image',
          sizeBytes: fs.statSync(destPath).size,
          durationSec: 6,
          width: 1080,
          height: 1920,
          fps: 30,
          hasAudio: false
        }
      };
    }

    let probe = await probeVideo(destPath);
    let finalName = safeName;
    let finalPath = destPath;
    const ext = path.extname(safeName).toLowerCase();
    const needsWebTranscode =
      ext === '.mov' ||
      ext === '.mkv' ||
      (probe.videoCodec && !['h264', 'vp8', 'vp9'].includes(String(probe.videoCodec).toLowerCase()));

    if (needsWebTranscode) {
      const mp4Name = `${path.parse(safeName).name}_web.mp4`;
      const mp4Path = path.join(UPLOADS_DIR, mp4Name);
      const { execFile } = require('child_process');
      try {
        await new Promise((resolve, reject) => {
          execFile(
            ffmpegPath,
            [
              '-y', '-hide_banner', '-loglevel', 'error',
              '-i', destPath,
              '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '22', '-pix_fmt', 'yuv420p',
              '-c:a', 'aac', '-b:a', '128k',
              '-movflags', '+faststart',
              mp4Path
            ],
            { timeout: 120000 },
            (err, _so, se) => (err ? reject(new Error(se || err.message)) : resolve())
          );
        });
        if (fs.existsSync(mp4Path) && fs.statSync(mp4Path).size > 2000) {
          try { fs.rmSync(destPath, { force: true }); } catch (_) {}
          finalName = mp4Name;
          finalPath = mp4Path;
          probe = await probeVideo(finalPath);
        }
      } catch (_) {
        // Keep original upload if fast transcode fails
      }
    }

    return {
      finalName,
      mediaType: 'video',
      probe: { ...probe, mediaType: 'video' }
    };
  }

  if (pathname === '/api/upload/chunk' && req.method === 'POST') {
    try {
      const uploadId = sanitizeFileName(req.headers['x-upload-id'] || reqUrl.searchParams.get('uploadId') || '', '');
      const chunkIdx = Number(req.headers['x-chunk-index'] ?? reqUrl.searchParams.get('chunkIndex'));
      if (!uploadId || !Number.isInteger(chunkIdx) || chunkIdx < 0) {
        return sendJson(res, 400, { ok: false, error: 'Thiếu mã phiên upload hoặc số thứ tự mảnh.' });
      }
      const chunkDir = path.join(WORK_DIR, 'up_chunks', uploadId);
      if (!fs.existsSync(chunkDir)) fs.mkdirSync(chunkDir, { recursive: true });
      const chunkPath = path.join(chunkDir, `part_${String(chunkIdx).padStart(5, '0')}`);
      const bytes = await streamUploadToFile(req, chunkPath, 16 * 1024 * 1024);
      return sendJson(res, 200, { ok: true, uploadId, chunkIdx, bytes });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/upload/complete' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const uploadId = sanitizeFileName(body.uploadId || '', '');
      const totalChunks = Number(body.totalChunks);
      const rawName = String(body.fileName || `media_${Date.now()}.mp4`);
      const chunkDir = path.join(WORK_DIR, 'up_chunks', uploadId);
      if (!uploadId || !Number.isInteger(totalChunks) || totalChunks < 1 || !fs.existsSync(chunkDir)) {
        return sendJson(res, 400, { ok: false, error: 'Phiên ghép tệp không hợp lệ.' });
      }
      const safeName = `${Date.now()}_${sanitizeFileName(rawName, '.mp4')}`;
      const destPath = path.join(UPLOADS_DIR, safeName);
      const ws = fs.createWriteStream(destPath);
      try {
        for (let i = 0; i < totalChunks; i++) {
          const partPath = path.join(chunkDir, `part_${String(i).padStart(5, '0')}`);
          if (!fs.existsSync(partPath)) {
            throw new Error(`Thiếu mảnh dữ liệu #${i + 1}`);
          }
          await new Promise((resolve, reject) => {
            const rs = fs.createReadStream(partPath);
            rs.on('error', reject);
            rs.on('end', resolve);
            rs.pipe(ws, { end: false });
          });
        }
        await new Promise((resolve) => ws.end(resolve));
      } finally {
        try { fs.rmSync(chunkDir, { recursive: true, force: true }); } catch (_) {}
      }

      const finalized = await finalizeUploadedMedia(destPath, safeName);
      return sendJson(res, 200, {
        ok: true,
        file: {
          name: finalized.finalName,
          mediaType: finalized.mediaType,
          url: `/uploads/${encodeURIComponent(finalized.finalName)}`,
          probe: finalized.probe
        }
      });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/upload' && req.method === 'POST') {
    try {
      const rawName = decodeURIComponent(req.headers['x-filename'] || reqUrl.searchParams.get('filename') || `media_${Date.now()}.mp4`);
      const safeName = `${Date.now()}_${sanitizeFileName(rawName, '.mp4')}`;
      const destPath = path.join(UPLOADS_DIR, safeName);
      await streamUploadToFile(req, destPath);
      const finalized = await finalizeUploadedMedia(destPath, safeName);
      return sendJson(res, 200, {
        ok: true,
        file: {
          name: finalized.finalName,
          mediaType: finalized.mediaType,
          url: `/uploads/${encodeURIComponent(finalized.finalName)}`,
          probe: finalized.probe
        }
      });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/import-sample' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const safeSample = path.basename(String(body.sampleName || 'demo_ai_studio_6s.mp4'));
      const srcPath = path.join(SAMPLES_ROOT, safeSample);
      const destName = safeSample;
      const destPath = path.join(UPLOADS_DIR, destName);
      if (safeSample && fs.existsSync(srcPath)) {
        fs.copyFileSync(srcPath, destPath);
      } else if (safeSample === 'demo_ai_studio_6s.mp4') {
        const { execFile } = require('child_process');
        const demoPhoto = path.join(PUBLIC_DIR, 'assets', 'tpl_culinary_warm.jpg');
        const hasPhoto = fs.existsSync(demoPhoto);
        const ffArgs = hasPhoto
          ? [
              '-y',
              '-loop', '1', '-framerate', '24', '-i', demoPhoto,
              '-f', 'lavfi', '-i', 'aevalsrc=0.04*sin(2*PI*196*t)+0.03*sin(2*PI*293.66*t):s=44100:d=6',
              '-t', '6',
              '-vf', "scale=864:1536:force_original_aspect_ratio=increase:flags=fast_bilinear,crop=864:1536,crop=720:1280:'(iw-ow)/2+30*sin(t/2)':'(ih-oh)/2+20*cos(t/2)',setsar=1,format=yuv420p",
              '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
              '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', '-shortest',
              destPath
            ]
          : [
              '-y',
              '-f', 'lavfi', '-i', 'testsrc2=size=720x1280:rate=25:duration=6',
              '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100:duration=6',
              '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
              '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', '-shortest',
              destPath
            ];
        await new Promise((resolve, reject) => {
          execFile(
            ffmpegPath,
            ffArgs,
            { timeout: 30000 },
            (err, _so, se) => (err ? reject(new Error(se || err.message)) : resolve())
          );
        });
      } else {
        return sendJson(res, 404, { ok: false, error: 'Không tìm thấy video mẫu' });
      }
      const probe = { ...(await probeVideo(destPath)), mediaType: 'video' };
      return sendJson(res, 200, {
        ok: true,
        file: {
          name: destName,
          mediaType: 'video',
          url: `/uploads/${encodeURIComponent(destName)}`,
          probe
        }
      });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/probe' && req.method === 'GET') {
    try {
      const safeName = path.basename(reqUrl.searchParams.get('name') || '');
      const fullPath = path.join(UPLOADS_DIR, safeName);
      if (!safeName || !fs.existsSync(fullPath)) {
        return sendJson(res, 404, { ok: false, error: 'Không tìm thấy file media' });
      }
      const isImg = /\.(png|jpe?g|webp)$/i.test(safeName);
      const probe = isImg
        ? { fileName: safeName, mediaType: 'image', sizeBytes: fs.statSync(fullPath).size, durationSec: 6, width: 1080, height: 1920, fps: 30, hasAudio: false }
        : { ...(await probeVideo(fullPath)), mediaType: 'video' };
      return sendJson(res, 200, { ok: true, probe, url: `/uploads/${encodeURIComponent(safeName)}` });
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/jobs/analyze' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const inputName = path.basename(String(body.inputName || ''));
      const inputPath = path.join(UPLOADS_DIR, inputName);
      if (!inputName || !fs.existsSync(inputPath)) {
        return sendJson(res, 400, { ok: false, error: 'Vui lòng chọn file video hoặc ảnh để AI phân tích.' });
      }
      if (/\.(png|jpe?g|webp)$/i.test(inputName)) {
        return sendJson(res, 200, {
          ok: true,
          analysis: {
            mediaType: 'image',
            durationSec: 6,
            silenceCount: 0,
            removedSec: 0,
            keepSegments: [{ start: 0, end: 6 }],
            segments: [{ startSec: 0.4, endSec: 5.5, text: 'Nội dung hình ảnh đã sẵn sàng dựng clip động AI' }],
            hookTitle: 'NỘI DUNG HÌNH ẢNH NỔI BẬT',
            recommendedStyle: 'Slideshow Công Nghệ + Nhạc Nền',
            aiNote: 'Ảnh tĩnh — đề xuất chuyển động 6s kết hợp nhạc nền & tiêu đề Hook.'
          }
        });
      }

      const probe = await probeVideo(inputPath);
      const silenceRes = await detectKeepSegments(inputPath, { probe });
      let segments = [];
      let hookTitle = '';
      let socialCaption = '';
      let aiNote = 'Đã phân tích nhịp âm thanh & cắt khoảng lặng bằng FFmpeg.';

      if (probe.hasAudio && getKeyStatus().hasKey) {
        const tempWork = path.join(WORK_DIR, `ANALYZE_${Date.now()}`);
        fs.mkdirSync(tempWork, { recursive: true });
        try {
          const mp3Path = path.join(tempWork, 'analyze.mp3');
          await extractAudioMp3(inputPath, mp3Path);
          const aiRes = await transcribeAudioWithGemini(mp3Path, { durationSec: probe.durationSec });
          segments = aiRes.segments || [];
          hookTitle = aiRes.hookTitle || '';
          socialCaption = aiRes.socialCaption || '';
          aiNote = `Gemini AI đã nghe & tách ${segments.length} phân đoạn thoại tiếng Việt.`;
        } catch (aiErr) {
          aiNote = `FFmpeg phân tích xong; Gemini tạm bỏ qua (${aiErr.message}).`;
        } finally {
          try { fs.rmSync(tempWork, { recursive: true, force: true }); } catch (_) {}
        }
      }

      return sendJson(res, 200, {
        ok: true,
        analysis: {
          mediaType: 'video',
          durationSec: probe.durationSec,
          width: probe.width,
          height: probe.height,
          hasAudio: probe.hasAudio,
          silenceCount: silenceRes.silenceCount,
          removedSec: silenceRes.removedSec,
          keepSegments: silenceRes.keepSegments,
          segments,
          hookTitle,
          socialCaption,
          recommendedStyle: probe.height > probe.width ? 'TikTok Viral 9:16' : 'YouTube / Podcast Pro',
          aiNote
        }
      });
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/upload-bgm' && req.method === 'POST') {
    try {
      const rawName = decodeURIComponent(req.headers['x-filename'] || reqUrl.searchParams.get('filename') || `bgm_${Date.now()}.mp3`);
      const safeName = sanitizeFileName(rawName, '.mp3');
      const destPath = path.join(BGM_DIR, safeName);
      await streamUploadToFile(req, destPath, 50 * 1024 * 1024);
      return sendJson(res, 200, {
        ok: true,
        bgm: { name: safeName, url: `/bgm/${encodeURIComponent(safeName)}` }
      });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/brain/measure' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const inputName = path.basename(String(body.inputName || ''));
      const inputPath = path.join(UPLOADS_DIR, inputName);
      if (!inputName || !fs.existsSync(inputPath)) {
        return sendJson(res, 400, { ok: false, error: 'Chưa tìm thấy tệp media để Bộ Não AI đo lường.' });
      }
      await ensureBuiltInBgms(BGM_DIR);
      const directorMode = String(body.directorMode || 'auto');
      const videoTitle = String(body.videoTitle || '').trim();
      const videoGoal = String(body.videoGoal || 'auto').trim();
      const brollPolicy = String(body.brollPolicy || 'allow_ai_stock').trim();
      const textStyle = String(body.textStyle || 'auto').trim();
      const photoPrompt = String(body.photoPrompt || '').trim();
      const photoDurationSec = Math.max(6, Math.min(25, Number(body.photoDurationSec) || 10));
      const photoCameraMove = String(body.photoCameraMove || 'auto').trim();
      const brollNames = Array.isArray(body.brollNames) ? body.brollNames.map((n) => path.basename(String(n || ''))).filter(Boolean) : [];
      const tempDir = path.join(WORK_DIR, `BRAIN_MEASURE_${Date.now()}`);
      try {
        const resBrain = await measureAndPlanWithBrain({
          inputPath,
          workDir: tempDir,
          bgmDir: BGM_DIR,
          directorMode,
          brollNames,
          videoTitle,
          videoGoal,
          brollPolicy,
          textStyle,
          dataDir: DATA_DIR,
          enableHookDirector: body.enableHookDirector !== false,
          useKnowledgeBase: body.useKnowledgeBase !== false,
          photoPrompt,
          photoDurationSec,
          photoCameraMove
        });
        const reqSubTheme = String(body.subtitleTheme || 'auto').trim();
        if (reqSubTheme && reqSubTheme !== 'auto' && resBrain.plan) {
          resBrain.plan.subTheme = reqSubTheme;
        }
        return sendJson(res, 200, { ok: true, inputName, ...resBrain });
      } finally {
        try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch (_) {}
      }
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/brain/clone-style' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const inputName = path.basename(String(body.inputName || body.referenceName || ''));
      const inputPath = path.join(UPLOADS_DIR, inputName);
      if (!inputName || !fs.existsSync(inputPath)) {
        return sendJson(res, 400, { ok: false, error: 'Chưa tìm thấy video mẫu để học phong cách.' });
      }
      const tempDir = path.join(WORK_DIR, `STYLE_CLONE_${Date.now()}`);
      try {
        const dna = await analyzeReferenceStyle({ inputPath, workDir: tempDir });
        return sendJson(res, 200, { ok: true, inputName, dna, style: dna });
      } finally {
        try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch (_) {}
      }
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/brain/story-assemble' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const rawNames = Array.isArray(body.clipNames) ? body.clipNames : [];
      const clipPaths = rawNames
        .map((n) => path.join(UPLOADS_DIR, path.basename(String(n || ''))))
        .filter((p) => p && fs.existsSync(p));
      if (clipPaths.length < 2) {
        return sendJson(res, 400, { ok: false, error: 'Vui lòng chọn ít nhất 2 clip trong Kho Media để AI Story Director ghép câu chuyện.' });
      }
      const tempDir = path.join(WORK_DIR, `STORY_DIR_${Date.now()}`);
      try {
        const result = await assembleMultiClipStory({
          clipPaths,
          workDir: tempDir,
          uploadsDir: UPLOADS_DIR,
          videoTitle: String(body.videoTitle || '').trim(),
          videoGoal: String(body.videoGoal || 'auto').trim(),
          ratio: String(body.ratio || 'auto').trim()
        });
        return sendJson(res, 200, {
          ok: true,
          masterFileName: result.masterFileName,
          masterUrl: `/uploads/${encodeURIComponent(result.masterFileName)}`,
          masterProbe: result.masterProbe,
          storyPlan: result.storyPlan
        });
      } finally {
        try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch (_) {}
      }
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // ---------------- MODULE 5 & 7: STYLE LEARNING LIBRARY + A/B HOOK TESTING ----------------
  if (pathname === '/api/brain/style-library' && req.method === 'GET') {
    try {
      const library = loadStyleLibrary(DATA_DIR);
      const preferences = getLearnedHookPreferences(DATA_DIR);
      return sendJson(res, 200, { ok: true, library, preferences, textStyles: Object.values(TEXT_STYLES) });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/brain/style-library/learn' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      let dnaPayload = { ...body };
      const refFileName = body.inputName ? path.basename(String(body.inputName)) : '';
      if (refFileName && fs.existsSync(path.join(UPLOADS_DIR, refFileName)) && !body.openingPattern) {
        const tempDir = path.join(WORK_DIR, `LEARN_STYLE_${Date.now()}`);
        try {
          const dna = await analyzeReferenceStyle({ inputPath: path.join(UPLOADS_DIR, refFileName), workDir: tempDir });
          dnaPayload = {
            ...dnaPayload,
            refSource: dnaPayload.refSource || `upload://${refFileName}`,
            openingPattern: `${dna.directorMode || 'review_broll'}: ${dna.reasoning || 'Mở trực diện 2s bằng cảnh trọng tâm'}`,
            transitionStyle: dna.transitionStyle || 'fade',
            subtitleStyle: dna.subTheme || 'viral_highlight',
            cutRhythmSec: Number(dna.avgCutSec) || 3.0
          };
        } finally {
          try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch (_) {}
        }
      }
      const saved = learnReferenceStyleBlueprint(DATA_DIR, dnaPayload);
      return sendJson(res, 200, { ok: true, ...saved, preferences: getLearnedHookPreferences(DATA_DIR) });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/brain/hook-feedback' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const resFb = recordHookFeedback(DATA_DIR, body || {});
      return sendJson(res, 200, resFb);
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/brain/hook-ab-tests' && req.method === 'GET') {
    try {
      return sendJson(res, 200, { ok: true, tests: loadAbTests(DATA_DIR) });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/brain/hook-ab-evaluate' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const batch = evaluateAbMetrics(DATA_DIR, String(body.testId || ''), body.variantMetrics || {});
      return sendJson(res, 200, { ok: true, batch });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/brain/hook-ab-render' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req, 5 * 1024 * 1024);
      const inputName = path.basename(String(body.inputName || ''));
      const inputPath = path.join(UPLOADS_DIR, inputName);
      if (!inputName || !fs.existsSync(inputPath)) {
        return sendJson(res, 400, { ok: false, error: 'Vui lòng chọn video nguồn trước khi tạo A/B Test Hook.' });
      }
      const reqVariants = Array.isArray(body.variantHooks) ? body.variantHooks.slice(0, 3) : [];
      if (reqVariants.length < 2) {
        return sendJson(res, 400, { ok: false, error: 'Cần ít nhất 2 phương án Hook để chạy A/B Test.' });
      }

      const jobId = `ABTEST_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
      const testId = `ab_${Date.now()}`;
      const jobWorkDir = path.join(WORK_DIR, jobId);
      const jobState = {
        id: jobId,
        type: 'hook_ab_test',
        status: 'running',
        brainPhase: 'vision',
        progressPct: 5,
        etaSec: null,
        progressText: `🧪 Đang chuẩn bị A/B Test (${reqVariants.length} phiên bản Hook trên cùng thân video)...`,
        logs: [`🧪 Khởi tạo chiến dịch A/B Test Hook cho ${inputName}...`],
        result: null,
        error: null,
        createdAt: Date.now()
      };
      jobs.set(jobId, jobState);

      (async () => {
        await ensureBuiltInBgms(BGM_DIR);
        await ensureBuiltInSfx(SFX_DIR);
        const brainData = (body.planOverride && body.planOverride.storyboard)
          ? { probe: await probeVideo(inputPath), plan: JSON.parse(JSON.stringify(body.planOverride)) }
          : await measureAndPlanWithBrain({
              inputPath,
              workDir: path.join(jobWorkDir, 'measure'),
              bgmDir: BGM_DIR,
              directorMode: String(body.directorMode || 'auto'),
              videoTitle: String(body.videoTitle || '').trim(),
              videoGoal: String(body.videoGoal || 'auto').trim(),
              brollPolicy: String(body.brollPolicy || 'authentic_only').trim(),
              textStyle: String(body.textStyle || 'auto').trim(),
              dataDir: DATA_DIR
            });

        const basePlan = brainData.plan;
        const ratio = body.ratioMode && body.ratioMode !== 'auto' ? body.ratioMode : (basePlan.recommendedRatio || '9:16');
        const bgmFile = basePlan.needsBgm === true && basePlan.bgmMood ? basePlan.bgmMood : '';
        const bgmPath = bgmFile && fs.existsSync(path.join(BGM_DIR, bgmFile)) ? path.join(BGM_DIR, bgmFile) : '';
        const renderedVariants = [];

        for (let i = 0; i < reqVariants.length; i++) {
          const vh = reqVariants[i];
          const labelTag = String.fromCharCode(65 + i); // A, B, C
          const outName = `ab_${labelTag}_${path.parse(inputName).name.slice(0, 22)}_${Date.now()}.mp4`;
          const outPath = path.join(OUTPUTS_DIR, outName);
          const vWorkDir = path.join(jobWorkDir, `var_${labelTag}`);
          const directive = buildHookRenderDirective(vh, brainData.probe.durationSec);

          jobState.progressText = `🎬 Đang xuất bản Hook ${labelTag} (${vh.hookStyle || 'visual'}): "${(vh.hookText || '').slice(0, 42)}"...`;
          jobState.progressPct = Math.min(92, Math.round(12 + (i / reqVariants.length) * 78));
          jobState.logs.push(jobState.progressText);

          const resData = await runAutoEditJob({
            inputPath,
            outputPath: outPath,
            workDir: vWorkDir,
            ratio,
            frameStyle: basePlan.frameStyle || 'blur_fit',
            fastPreset: true,
            autoCutSilence: true,
            cutSegments: Array.isArray(basePlan.cutSegments) ? basePlan.cutSegments : [],
            autoSceneBeat: !basePlan.hasSpeech,
            transitionStyle: basePlan.transitionStyle || 'fade',
            secondaryTransition: basePlan.secondaryTransition || 'none',
            videoEffect: basePlan.videoEffect || 'none',
            effectPreset: basePlan.effectPreset || 'warm',
            autoSubtitles: (basePlan.segments || []).length > 0 || Boolean(basePlan.hasSpeech),
            subSegmentsOverride: (basePlan.segments || []).length > 0 ? basePlan.segments : null,
            subTheme: String(body.subtitleTheme && body.subtitleTheme !== 'auto' ? body.subtitleTheme : (basePlan.subTheme || 'viral_highlight')),
            hookText: directive.hookText || '',
            watermarkText: String(body.watermarkText || basePlan.watermarkText || '@NeuralCut.AI').trim(),
            videoTitle: basePlan.videoTitle || basePlan.coreEntity || '',
            coreEntity: basePlan.coreEntity || basePlan.detectedSubject || '',
            bgmPath,
            bgmVolume: basePlan.hasSpeech ? 0.09 : 0.16,
            voiceVolume: 1.15,
            storyboard: basePlan.storyboard || null,
            variantLabels: Array.isArray(basePlan.variantLabels) ? basePlan.variantLabels : [],
            hookLeadDirective: directive,
            enableDirector: true,
            enableBroll: basePlan.needsBroll !== false,
            enablePunchIn: true,
            enableSfx: true,
            subjectTrack: Array.isArray(basePlan.subjectFocusTrack) ? basePlan.subjectFocusTrack : [],
            productRefFramePath: basePlan.productRefFramePath || '',
            brollPolicy: String(body.brollPolicy || 'authentic_only'),
            sfxDir: SFX_DIR
          });

          const qc = await runOutputQC({
            outputPath: outPath,
            expectedRatio: ratio,
            expectedAudio: Boolean(resData.origProbe?.hasAudio || bgmPath),
            brollCount: resData.brollCount || 0,
            subtitleCount: Array.isArray(resData.segments) ? resData.segments.length : 0,
            segments: resData.segments || [],
            storyboard: basePlan.storyboard || null,
            brollSources: resData.brollSources || [],
            subjectTrack: resData.subjectTrack || basePlan.subjectFocusTrack || [],
            hasSpeech: Boolean(basePlan.hasSpeech),
            usedBgm: Boolean(bgmPath),
            transitionStyle: basePlan.transitionStyle || 'fade',
            endingAudioFadeOut: true,
            brollPolicy: String(body.brollPolicy || 'authentic_only')
          });

          renderedVariants.push({
            id: vh.id || `var_${labelTag}`,
            variantLabel: `Bản ${labelTag}`,
            hookStyle: vh.hookStyle || 'visual',
            styleLabel: vh.styleLabel || vh.hookStyle || 'Hook',
            hookText: directive.hookText,
            leadMode: directive.leadMode,
            sourceStartSec: directive.sourceStartSec,
            sourceEndSec: directive.sourceEndSec,
            internalScore: vh.scoring?.internalScore || null,
            outputName: outName,
            outputUrl: `/outputs/${encodeURIComponent(outName)}`,
            durationSec: resData.outputProbe?.durationSec || 0,
            qcScore: qc.score,
            aestheticScore: qc.aestheticScore,
            qcPassed: qc.passed,
            metrics: { retention1s: null, retention3s: null, avgWatchSec: null, completionRate: null }
          });
        }

        const batch = saveAbTestBatch(DATA_DIR, {
          id: testId,
          inputName,
          subject: basePlan.coreEntity || basePlan.detectedSubject || '',
          baseDurationSec: brainData.probe.durationSec || 15,
          ratio,
          variants: renderedVariants,
          evaluationSummary: 'Đã xuất xong các bản A/B Hook — nhập dữ liệu giữ chân (1s, 3s, TB, xem hết) sau khi đăng để đánh giá phong cách thắng cuộc.',
          createdAt: new Date().toISOString()
        });

        jobState.progressPct = 100;
        jobState.status = 'done';
        jobState.brainPhase = 'done';
        jobState.progressText = `✅ Hoàn tất ${renderedVariants.length} bản A/B Test Hook!`;
        jobState.result = { testId, batch };
      })().catch((err) => {
        jobState.status = 'error';
        jobState.error = err.message || 'Lỗi tạo A/B Test Hook';
        jobState.logs.push(`❌ ${jobState.error}`);
      });

      return sendJson(res, 200, { ok: true, jobId, testId });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // ---------------- 3-TIER KNOWLEDGE BASE & AUTO-LEARNING PIPELINE ----------------
  if (pathname === '/api/knowledge/dashboard' && req.method === 'GET') {
    try {
      return sendJson(res, 200, { ok: true, stats: getDashboardStats(DATA_DIR) });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/knowledge/learn-video' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const inputName = path.basename(String(body.inputName || ''));
      const inputPath = path.join(UPLOADS_DIR, inputName);
      if (!inputName || !fs.existsSync(inputPath)) {
        return sendJson(res, 400, { ok: false, error: 'Vui lòng tải lên hoặc chọn 1 video để AI học.' });
      }
      const jobId = `KBLEARN_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
      const jobWorkDir = path.join(WORK_DIR, jobId);
      const jobState = {
        id: jobId,
        type: 'knowledge_learn',
        status: 'running',
        brainPhase: 'vision',
        progressPct: 8,
        progressText: '1/8 Upload Engine: Đang khởi động AutoEdit Learning Pipeline...',
        logs: [`📚 Bắt đầu học kỹ năng từ ${inputName}...`],
        result: null,
        error: null,
        createdAt: Date.now()
      };
      jobs.set(jobId, jobState);

      (async () => {
        const resLearn = await analyzeAndLearnReferenceVideo({
          inputPath,
          workDir: jobWorkDir,
          refSource: String(body.refSource || `upload://${inputName}`),
          videoTitleHint: String(body.videoTitleHint || '').trim(),
          domainHint: String(body.domainHint || 'auto').trim(),
          dataDir: DATA_DIR,
          onProgress: (msg, pct) => {
            if (typeof pct === 'number') jobState.progressPct = Math.max(jobState.progressPct, Math.min(99, pct));
            if (msg) {
              jobState.progressText = msg;
              jobState.logs.push(msg);
            }
          }
        });
        jobState.progressPct = 100;
        jobState.status = 'done';
        jobState.brainPhase = 'done';
        jobState.progressText = `✅ Đã trích xuất hồ sơ A–E & cập nhật Kho Kỹ Năng (${resLearn.profile.extractedSkills?.length || 0} kỹ năng)!`;
        jobState.result = resLearn;
      })().catch((err) => {
        jobState.status = 'error';
        jobState.error = err.message || 'Lỗi trích xuất Knowledge Profile';
        jobState.logs.push(`❌ ${jobState.error}`);
      }).finally(() => {
        try { fs.rmSync(jobWorkDir, { recursive: true, force: true }); } catch (_) {}
      });

      return sendJson(res, 200, { ok: true, jobId });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/knowledge/skill-feedback' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const resFb = recordSkillFeedback(DATA_DIR, body || {});
      return sendJson(res, 200, { ok: true, ...resFb });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/knowledge/profile-delete' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const resDel = deleteReferenceProfile(DATA_DIR, String(body.id || ''));
      return sendJson(res, 200, resDel);
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/knowledge/export' && req.method === 'GET') {
    try {
      const data = exportKnowledgeBase(DATA_DIR);
      const buf = Buffer.from(JSON.stringify(data, null, 2), 'utf8');
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': 'attachment; filename="neuralcut-knowledge-base.json"',
        'Content-Length': buf.length
      });
      return res.end(buf);
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/knowledge/import' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req, 5 * 1024 * 1024);
      const stats = importKnowledgeBase(DATA_DIR, body);
      return sendJson(res, 200, { ok: true, stats });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/export-source' && req.method === 'GET') {
    try {
      const crcTable = (() => {
        const t = new Uint32Array(256);
        for (let n = 0; n < 256; n++) {
          let c = n;
          for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
          t[n] = c >>> 0;
        }
        return t;
      })();
      const crc32 = (buf) => {
        let c = 0xffffffff;
        for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
        return (c ^ 0xffffffff) >>> 0;
      };

      const BLOCKED_EXACT = new Set([
        '.env', '.deploy_token', '.render_token', 'deploy_to_render.js',
        '.DS_Store', 'sessions.json', 'users.json'
      ]);
      const BLOCKED_DIRS = new Set([
        'node_modules', '.git', 'uploads', 'outputs', 'work', 'bgm', 'sfx', 'fonts'
      ]);

      const entries = [];
      const walk = (dir, relBase = '') => {
        for (const item of fs.readdirSync(dir)) {
          if (BLOCKED_EXACT.has(item)) continue;
          const full = path.join(dir, item);
          const rel = relBase ? `${relBase}/${item}` : item;
          const st = fs.statSync(full);
          if (st.isDirectory()) {
            if (BLOCKED_DIRS.has(item)) continue;
            walk(full, rel);
          } else if (st.isFile() && st.size <= 4 * 1024 * 1024 && !/\.(mp4|mov|webm|mp3|wav|log|zip)$/i.test(item)) {
            entries.push({ name: `neuralcut-ai-studio/${rel}`, data: fs.readFileSync(full) });
          }
        }
      };
      walk(__dirname);
      entries.push({
        name: 'neuralcut-ai-studio/.env.example',
        data: Buffer.from('GEMINI_API_KEY=your_gemini_api_key_here\nPORT=3950\n', 'utf8')
      });

      const localParts = [];
      const cdParts = [];
      let offset = 0;
      for (const entry of entries) {
        const fname = Buffer.from(entry.name, 'utf8');
        const crc = crc32(entry.data);
        const compressed = zlib.deflateRawSync(entry.data);

        const lh = Buffer.alloc(30 + fname.length);
        lh.writeUInt32LE(0x04034b50, 0);
        lh.writeUInt16LE(20, 4);
        lh.writeUInt16LE(0x0800, 6);
        lh.writeUInt16LE(8, 8);
        lh.writeUInt16LE(0, 10);
        lh.writeUInt16LE(0x5421, 12);
        lh.writeUInt32LE(crc, 14);
        lh.writeUInt32LE(compressed.length, 18);
        lh.writeUInt32LE(entry.data.length, 22);
        lh.writeUInt16LE(fname.length, 26);
        lh.writeUInt16LE(0, 28);
        fname.copy(lh, 30);

        localParts.push(lh, compressed);

        const cd = Buffer.alloc(46 + fname.length);
        cd.writeUInt32LE(0x02014b50, 0);
        cd.writeUInt16LE(20, 4);
        cd.writeUInt16LE(20, 6);
        cd.writeUInt16LE(0x0800, 8);
        cd.writeUInt16LE(8, 10);
        cd.writeUInt16LE(0, 12);
        cd.writeUInt16LE(0x5421, 14);
        cd.writeUInt32LE(crc, 16);
        cd.writeUInt32LE(compressed.length, 20);
        cd.writeUInt32LE(entry.data.length, 24);
        cd.writeUInt16LE(fname.length, 28);
        cd.writeUInt16LE(0, 30);
        cd.writeUInt16LE(0, 32);
        cd.writeUInt16LE(0, 34);
        cd.writeUInt16LE(0, 36);
        cd.writeUInt32LE(0, 38);
        cd.writeUInt32LE(offset, 42);
        fname.copy(cd, 46);

        cdParts.push(cd);
        offset += lh.length + compressed.length;
      }

      const cdBuf = Buffer.concat(cdParts);
      const eocd = Buffer.alloc(22);
      eocd.writeUInt32LE(0x06054b50, 0);
      eocd.writeUInt16LE(0, 4);
      eocd.writeUInt16LE(0, 6);
      eocd.writeUInt16LE(entries.length, 8);
      eocd.writeUInt16LE(entries.length, 10);
      eocd.writeUInt32LE(cdBuf.length, 12);
      eocd.writeUInt32LE(offset, 16);
      eocd.writeUInt16LE(0, 20);

      const zipBuf = Buffer.concat([...localParts, cdBuf, eocd]);
      res.writeHead(200, {
        'Content-Type': 'application/zip',
        'Content-Disposition': 'attachment; filename="neuralcut-ai-studio-source.zip"',
        'Content-Length': zipBuf.length,
        'Cache-Control': 'no-store'
      });
      return res.end(zipBuf);
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/templates/scan' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const resScan = await scanAndGrowTemplates({
        dataDir: DATA_DIR,
        count: Math.min(10, Math.max(2, Number(body.count) || 6)),
        focusSource: String(body.focusSource || 'all'),
        topic: String(body.topic || '').trim()
      });
      return sendJson(res, 200, { ok: true, sources: TREND_SOURCES, ...resScan });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/templates/from-dna' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const added = addTemplateFromReferenceDna({
        dataDir: DATA_DIR,
        dna: body.dna || {},
        refName: String(body.refName || '')
      });
      return sendJson(res, 200, { ok: true, ...added });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/brain/autopilot' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req, 5 * 1024 * 1024);
      const inputName = path.basename(String(body.inputName || ''));
      const inputPath = path.join(UPLOADS_DIR, inputName);
      if (!inputName || !fs.existsSync(inputPath)) {
        return sendJson(res, 400, { ok: false, error: 'Vui lòng tải lên hoặc chọn video trước khi kích hoạt Bộ Não AI.' });
      }

      const brollNames = Array.isArray(body.brollNames)
        ? body.brollNames.map((n) => path.basename(String(n || ''))).filter((n) => n && n !== inputName && fs.existsSync(path.join(UPLOADS_DIR, n)))
        : [];
      const userBrollPaths = brollNames.map((n) => path.join(UPLOADS_DIR, n));
      const directorMode = String(body.directorMode || 'auto');

      const stem = path.parse(inputName).name.slice(0, 32);
      const outputName = `brain_${stem}_${Date.now()}.mp4`;
      const outputPath = path.join(OUTPUTS_DIR, outputName);
      const jobId = `BRAIN_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const jobWorkDir = path.join(WORK_DIR, jobId);

      const jobState = {
        id: jobId,
        type: 'brain_autopilot',
        status: 'running',
        brainPhase: 'vision',
        brainPlan: body.planOverride || null,
        progressPct: 5,
        etaSec: null,
        progressText: '🧠 Bộ Não AI đang quan sát khung hình & lập kịch bản Storyboard...',
        logs: ['🧠 Kích hoạt Đạo Diễn Bộ Não AI Tự Hành...'],
        outputName,
        result: null,
        error: null,
        createdAt: Date.now()
      };
      jobs.set(jobId, jobState);

      const pushLog = (msg, phase = null, meta = null) => {
        if (phase) jobState.brainPhase = phase;
        if (meta && typeof meta.pct === 'number') {
          jobState.progressPct = Math.max(jobState.progressPct, Math.min(100, Math.round(meta.pct)));
        }
        if (meta && meta.etaSec !== undefined) {
          jobState.etaSec = meta.etaSec;
        }
        if (msg) {
          jobState.progressText = msg;
          jobState.logs.push(msg);
        }
      };

      const reqVideoTitle = String(body.videoTitle || '').trim();
      const reqVideoGoal = String(body.videoGoal || 'auto').trim();
      const reqBrollPolicy = String(body.brollPolicy || 'allow_ai_stock').trim();
      const reqTextStyle = String(body.textStyle || 'auto').trim();
      const reqMediaMode = String(body.mediaMode || 'auto');
      const reqPhotoPrompt = String(body.photoPrompt || '').trim();
      const reqPhotoDurationSec = Math.max(6, Math.min(25, Number(body.photoDurationSec) || 10));
      const reqPhotoCameraMove = String(body.photoCameraMove || 'auto').trim();
      const isInputImage = /\.(png|jpe?g|webp)$/i.test(inputPath) || reqMediaMode === 'photo';
      (async () => {
        await ensureBuiltInBgms(BGM_DIR);
        await ensureBuiltInSfx(SFX_DIR);
        let brainData;
        if (body.planOverride && body.planOverride.category && body.planOverride.storyboard) {
          const probe = await probeVideo(inputPath);
          if (/\.(png|jpe?g|webp)$/i.test(inputPath)) {
            probe.durationSec = reqPhotoDurationSec;
            probe.hasAudio = false;
          }
          brainData = { probe, plan: body.planOverride, source: 'confirmed_plan' };
          pushLog('📋 Đã nhận kịch bản Storyboard đã duyệt — tiến hành thực thi ngay...', 'planning');
        } else {
          pushLog(
            isInputImage
              ? `🖼️ Bộ Não AI đang phân tích ảnh & dựng kịch bản Video AI (${reqPhotoDurationSec}s)...`
              : '👁️ Đang quét khung hình, đo âm thanh & lập kịch bản bám sát tiêu đề...',
            'vision'
          );
          brainData = await measureAndPlanWithBrain({
            inputPath,
            workDir: path.join(jobWorkDir, 'measure'),
            bgmDir: BGM_DIR,
            directorMode,
            brollNames,
            videoTitle: reqVideoTitle,
            videoGoal: reqVideoGoal,
            brollPolicy: reqBrollPolicy,
            textStyle: reqTextStyle,
            dataDir: DATA_DIR,
            enableHookDirector: body.enableHookDirector !== false,
            useKnowledgeBase: body.useKnowledgeBase !== false,
            photoPrompt: reqPhotoPrompt,
            photoDurationSec: reqPhotoDurationSec,
            photoCameraMove: reqPhotoCameraMove
          });
          jobState.brainPlan = brainData.plan;
          pushLog(
            `🎯 Đo lường: ${brainData.plan.categoryLabel} (${brainData.plan.simplicityScoreBefore}→${brainData.plan.proScoreAfter}/10) — Chủ đề: ${brainData.plan.coreEntity || brainData.plan.detectedSubject}`,
            'planning'
          );
        }

        const plan = JSON.parse(JSON.stringify(brainData.plan));
        if (reqVideoTitle) {
          plan.videoTitle = reqVideoTitle;
          plan.coreEntity = reqVideoTitle;
          if (!body.hookText) plan.hookTitle = reqVideoTitle.slice(0, 48);
        }

        // 1) Apply synced Template from Kho Mau if user selected one (without forcing mismatched BGM/glitch onto spoken real-life videos)
        const tplOv = body.templateOverride && typeof body.templateOverride === 'object' ? body.templateOverride : null;
        if (tplOv) {
          if (tplOv.effectPreset) plan.effectPreset = tplOv.effectPreset;
          if (tplOv.transitionStyle) plan.transitionStyle = tplOv.transitionStyle;
          if (tplOv.secondaryTransition) plan.secondaryTransition = tplOv.secondaryTransition;
          if (tplOv.videoEffect) {
            const harshVfx = ['glitch', 'rgb_split', 'vhs', 'camera_shake', 'blur'].includes(tplOv.videoEffect);
            if (!(plan.hasSpeech && harshVfx)) plan.videoEffect = tplOv.videoEffect;
          }
          if (tplOv.subTheme) plan.subTheme = tplOv.subTheme;
          if (tplOv.titleAnim) plan.titleAnim = tplOv.titleAnim;
          if (tplOv.stickerBadge && !plan.hasSpeech) plan.stickerBadge = tplOv.stickerBadge;
          if (tplOv.watermarkText) plan.watermarkText = tplOv.watermarkText;
          if (tplOv.bgmMood && !plan.hasExistingMusic && plan.needsBgm !== false) plan.bgmMood = tplOv.bgmMood;
          if (!plan.hasSpeech && tplOv.speed) plan.speed = Number(tplOv.speed);
          if (tplOv.logoEndCard !== undefined) plan.logoEndCard = Boolean(tplOv.logoEndCard);
          pushLog(`✨ Áp dụng thông số Kho Mẫu (bảo toàn độ sạch âm thanh & chủ đề): ${tplOv.title || tplOv.id}`, 'planning');
        }

        // 2) Apply user Transition Mood / Transition Style decision from Module 3
        const transMood = String(body.transitionMood || 'auto');
        const transOv = String(body.transitionStyleOverride || 'auto');
        if (transOv && transOv !== 'auto') {
          plan.transitionStyle = transOv;
        } else if (transMood === 'gentle') {
          plan.transitionStyle = 'fade';
          plan.secondaryTransition = 'none';
          if (plan.hasSpeech) plan.videoEffect = 'none';
        } else if (transMood === 'balanced') {
          plan.transitionStyle = 'zoom';
          plan.secondaryTransition = 'smoothleft';
        } else if (transMood === 'dynamic') {
          plan.transitionStyle = 'whip_pan';
          plan.secondaryTransition = 'zoom';
          plan.videoEffect = 'sharpen';
        }
        if ((transOv !== 'auto' || transMood !== 'auto') && plan.storyboard && Array.isArray(plan.storyboard.brollBeats)) {
          plan.storyboard.brollBeats.forEach((b) => {
            b.transitionIn = plan.transitionStyle;
            b.transitionOut = plan.secondaryTransition !== 'none' ? plan.secondaryTransition : plan.transitionStyle;
          });
        }

        const ratioMode = body.ratioMode || 'auto';
        const finalRatio = ratioMode === 'auto' ? (plan.recommendedRatio || '9:16') : ratioMode;
        pushLog(`📐 Khóa tỷ lệ khung hình: ${finalRatio} (${ratioMode === 'auto' ? 'Theo Bộ Não khuyến nghị' : 'Theo lựa chọn của bạn'})`, 'cutting');

        const voiceoverMode = body.voiceoverMode || 'auto'; // 'auto' | 'yes' | 'no'
        const customScript = String(body.voiceoverScript || plan.voiceoverScript || reqPhotoPrompt || '').trim();
        const shouldAddVoiceover =
          customScript.length > 0 &&
          (voiceoverMode === 'yes' || (voiceoverMode === 'auto' && (plan.needsVoiceover || isInputImage) && !plan.hasSpeech));

        let voiceoverPath = '';
        let voiceSegments = Array.isArray(plan.segments) ? plan.segments : [];
        if (shouldAddVoiceover) {
          pushLog(`🎙️ Đang tổng hợp giọng đọc AI tiếng Việt: "${customScript.slice(0, 60)}..."`, 'voiceover');
          const voOut = path.join(jobWorkDir, 'ai_voiceover.mp3');
          const voInfo = await synthesizeVietnameseVoiceover(customScript, voOut, jobWorkDir);
          voiceoverPath = voInfo.path;
          if (!voiceSegments.length) {
            voiceSegments = buildSegmentsFromText(customScript, voInfo.durationSec);
          }
        } else if (voiceSegments.length === 0 && plan.hookTitle) {
          pushLog('🔊 Giữ nguyên âm thanh gốc & đồng bộ hiệu ứng SFX.', 'effects');
        }

        // 3) Smart BGM decision ("Better no BGM than wrong BGM" — never force BGM when AI says needsBgm === false)
        const bgmDec = String(body.bgmDecision || 'auto');
        let bgmFile = '';
        if (bgmDec === 'none') {
          bgmFile = '';
        } else if (bgmDec !== 'auto') {
          bgmFile = path.basename(bgmDec);
        } else if (body.bgmName) {
          bgmFile = path.basename(String(body.bgmName));
        } else if (plan.needsBgm === true && plan.bgmMood) {
          bgmFile = plan.bgmMood;
        }
        const bgmPath = bgmFile && fs.existsSync(path.join(BGM_DIR, bgmFile)) ? path.join(BGM_DIR, bgmFile) : '';
        if (bgmPath) {
          pushLog(`🎵 Nhạc nền tinh tế (Ducking êm dưới tiếng nói): ${bgmFile}`, 'effects');
        } else {
          pushLog('🔇 Không chèn nhạc nền — giữ trọn âm thanh gốc sạch sẽ, không lệch tông.', 'effects');
        }

        const resolvedTitle = reqVideoTitle || plan.videoTitle || plan.detectedSubject || '';
        const resolvedEntity = plan.coreEntity || resolvedTitle;
        let resolvedHookDirective = plan.hookLeadDirective || null;
        if (body.hookLeadOverride && typeof body.hookLeadOverride === 'object') {
          resolvedHookDirective = buildHookRenderDirective(body.hookLeadOverride, brainData.probe?.durationSec || 15);
        } else if (body.selectedHookId && plan.hookDirector && Array.isArray(plan.hookDirector.options)) {
          if (body.selectedHookId === 'natural_original') {
            resolvedHookDirective = buildHookRenderDirective(null, brainData.probe?.durationSec || 15);
          } else {
            const matchedOpt = plan.hookDirector.options.find((o) => o.id === body.selectedHookId);
            if (matchedOpt) resolvedHookDirective = buildHookRenderDirective(matchedOpt, brainData.probe?.durationSec || 15);
          }
        }
        const resolvedHook = String(
          body.hookText ||
          (resolvedHookDirective && resolvedHookDirective.hookText) ||
          reqVideoTitle ||
          (tplOv && tplOv.hookText) ||
          plan.hookTitle ||
          ''
        ).trim();

        const reqSubTheme = String(body.subtitleTheme || 'auto').trim();
        if (reqSubTheme && reqSubTheme !== 'auto') plan.subTheme = reqSubTheme;

        const resData = await runAutoEditJob({
          inputPath,
          outputPath,
          workDir: jobWorkDir,
          ratio: finalRatio,
          frameStyle: plan.frameStyle || 'blur_fit',
          fastPreset: body.fastPreset !== false,
          imageDurationSec: isInputImage ? reqPhotoDurationSec : (Number(plan.targetDurationSec) || 10),
          autoCutSilence: !isInputImage,
          cutSegments: Array.isArray(plan.cutSegments) ? plan.cutSegments : [],
          autoSceneBeat: !plan.hasSpeech,
          transitionStyle: plan.transitionStyle || 'fade',
          secondaryTransition: plan.secondaryTransition || 'none',
          videoEffect: plan.videoEffect || 'none',
          motionStyle: isInputImage
            ? (reqPhotoCameraMove === 'dolly' ? 'pulse_zoom' : (plan.motionStyle || 'smooth_ken_burns'))
            : (plan.motionStyle || 'none'),
          backdropTheme: plan.backdropTheme || 'dark_clean',
          vignette: plan.videoEffect === 'vignette',
          noiseDb: -37,
          minSilenceSec: 0.72,
          speed: (plan.hasSpeech || isInputImage) ? 1.0 : (Number(plan.speed) || 1.03),
          colorBoost: true,
          effectPreset: plan.effectPreset || 'warm',
          autoSubtitles: voiceSegments.length > 0 || Boolean(plan.hasSpeech),
          subSegmentsOverride: voiceSegments.length > 0 ? voiceSegments : null,
          subTheme: plan.subTheme || 'viral_highlight',
          subtitlePosition: 'bottom',
          titleAnim: plan.titleAnim || 'pop_bounce',
          stickerBadge: plan.stickerBadge || 'none',
          hookText: resolvedHook,
          watermarkText: String(body.watermarkText || (tplOv && tplOv.watermarkText) || plan.watermarkText || '@NeuralCut.AI').trim(),
          videoTitle: resolvedTitle,
          coreEntity: resolvedEntity,
          bgmPath,
          bgmVolume: shouldAddVoiceover || plan.hasSpeech ? 0.09 : 0.16,
          voiceVolume: 1.15,
          voiceoverPath,
          storyboard: plan.storyboard || null,
          variantLabels: Array.isArray(plan.variantLabels) ? plan.variantLabels : [],
          hookLeadDirective: resolvedHookDirective,
          enableDirector: body.enableDirector !== false,
          enableBroll: body.enableBroll !== false && (plan.needsBroll !== false || body.enableBroll === true || isInputImage),
          enablePunchIn: body.enablePunchIn !== false,
          enableSfx: body.enableSfx !== false,
          enableLogoEndCard: body.enableLogoEndCard !== undefined ? Boolean(body.enableLogoEndCard) : Boolean(plan.logoEndCard),
          userBrollPaths,
          subjectTrack: Array.isArray(plan.subjectFocusTrack) ? plan.subjectFocusTrack : [],
          productRefFramePath: plan.productRefFramePath || '',
          brollPolicy: reqBrollPolicy,
          sfxDir: SFX_DIR
        }, (msg, meta) => {
          const ph = msg ? (msg.includes('B-Roll') || msg.includes('ghép') || msg.includes('cắt') ? 'cutting' : msg.includes('render') ? 'effects' : null) : null;
          pushLog(msg, ph, meta);
        });

        pushLog('🔍 Đang chạy QC 11 tiêu chí (Kỹ thuật + 8 tiêu chí Thẩm Mỹ Editor)...', 'effects', { pct: 98 });
        const qcReport = await runOutputQC({
          outputPath,
          expectedRatio: finalRatio,
          expectedAudio: Boolean(resData.origProbe?.hasAudio || voiceoverPath || bgmPath),
          brollCount: resData.brollCount || 0,
          subtitleCount: Array.isArray(resData.segments) ? resData.segments.length : 0,
          segments: resData.segments || [],
          storyboard: plan.storyboard || null,
          brollSources: resData.brollSources || [],
          subjectTrack: resData.subjectTrack || plan.subjectFocusTrack || [],
          hasSpeech: Boolean(plan.hasSpeech),
          usedBgm: Boolean(resData.usedBgm || bgmPath),
          bgmVolume: shouldAddVoiceover || plan.hasSpeech ? 0.09 : 0.16,
          voiceVolume: 1.15,
          transitionStyle: plan.transitionStyle || 'fade',
          endingAudioFadeOut: resData.endingAudioFadeOut !== false,
          brollPolicy: reqBrollPolicy
        });
        pushLog(qcReport.summary, 'done');

        jobState.brainPhase = 'done';
        jobState.progressPct = 100;
        jobState.etaSec = 0;
        jobState.status = 'done';
        jobState.result = {
          outputName,
          outputUrl: `/outputs/${encodeURIComponent(outputName)}`,
          outputProbe: resData.outputProbe,
          origProbe: resData.origProbe,
          silenceInfo: resData.silenceInfo,
          hookTitle: resData.hookTitle || plan.hookTitle,
          socialCaption: resData.socialCaption || plan.socialCaption,
          segments: resData.segments,
          aiWarning: resData.aiWarning,
          brainPlan: plan,
          appliedRatio: finalRatio,
          usedVoiceover: Boolean(voiceoverPath),
          usedBgm: bgmPath ? path.basename(bgmPath) : '',
          brollCount: resData.brollCount || 0,
          brollSources: resData.brollSources || [],
          qcReport
        };
      })().catch(err => {
        const cleanErr = String(err && err.message ? err.message : 'Lỗi Bộ Não AI tự hành').replace(/\s+/g, ' ').trim().slice(0, 240);
        jobState.status = 'error';
        jobState.error = cleanErr;
        pushLog(`❌ Lỗi: ${cleanErr}`);
      }).finally(() => {
        try { fs.rmSync(jobWorkDir, { recursive: true, force: true }); } catch (_) {}
      });

      return sendJson(res, 200, { ok: true, jobId });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname === '/api/jobs/edit' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req, 5 * 1024 * 1024);
      const inputName = path.basename(String(body.inputName || ''));
      const inputPath = path.join(UPLOADS_DIR, inputName);
      if (!inputName || !fs.existsSync(inputPath)) {
        return sendJson(res, 400, { ok: false, error: 'Vui lòng chọn hoặc tải lên video nguồn trước khi edit.' });
      }

      const bgmName = body.bgmName ? path.basename(String(body.bgmName)) : '';
      const bgmPath = bgmName ? path.join(BGM_DIR, bgmName) : '';
      const stem = path.parse(inputName).name.slice(0, 36);
      const outputName = `edited_${stem}_${Date.now()}.mp4`;
      const outputPath = path.join(OUTPUTS_DIR, outputName);
      const jobId = `JOB_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const jobWorkDir = path.join(WORK_DIR, jobId);

      const jobState = {
        id: jobId,
        status: 'running',
        progressPct: 5,
        etaSec: null,
        progressText: 'Đang khởi tạo tiến trình dựng video...',
        logs: ['Khởi tạo tiến trình dựng video...'],
        outputName,
        result: null,
        error: null,
        createdAt: Date.now()
      };
      jobs.set(jobId, jobState);

      const pushLog = (msg, meta = null) => {
        if (meta && typeof meta.pct === 'number') {
          jobState.progressPct = Math.max(jobState.progressPct, Math.min(100, Math.round(meta.pct)));
        }
        if (meta && meta.etaSec !== undefined) {
          jobState.etaSec = meta.etaSec;
        }
        if (msg) {
          jobState.progressText = msg;
          jobState.logs.push(msg);
        }
      };

      (async () => {
        let voiceoverPath = '';
        let manualSubText = body.manualSubtitlesText || '';
        const voText = String(body.voiceoverText || '').trim();
        if (voText) {
          pushLog('🎙️ Đang tạo giọng đọc AI tiếng Việt...');
          const voOut = path.join(jobWorkDir, 'editor_voiceover.mp3');
          await synthesizeVietnameseVoiceover(voText, voOut, jobWorkDir);
          voiceoverPath = voOut;
          if (!manualSubText.trim()) manualSubText = voText;
        }

        const enableDirector = Boolean(body.enableDirector);
        const brollNames = Array.isArray(body.brollNames) ? body.brollNames.map(n => path.basename(String(n || ''))).filter(Boolean) : [];
        const userBrollPaths = brollNames
          .map(n => path.join(UPLOADS_DIR, n))
          .filter(p => fs.existsSync(p));

        let directorStoryboard = body.storyboardOverride || null;
        let autoHook = body.hookText || '';
        const editTitle = String(body.videoTitle || body.hookText || '').trim();
        let editEntity = editTitle;
        if (enableDirector && !directorStoryboard && body.autoDirectorPlan !== false) {
          pushLog('🎬 Đạo Diễn AI đang lập Storyboard cắt cảnh & B-Roll cho Trình Chỉnh Sửa...');
          try {
            const dirPlan = await measureAndPlanWithBrain({
              inputPath,
              workDir: path.join(jobWorkDir, 'plan_probe'),
              bgmDir: BGM_DIR,
              directorMode: body.directorMode || 'auto',
              brollNames,
              videoTitle: editTitle
            });
            directorStoryboard = dirPlan?.plan?.storyboard || dirPlan?.storyboard || null;
            if (!editEntity && dirPlan?.plan?.coreEntity) editEntity = dirPlan.plan.coreEntity;
            if (!autoHook && dirPlan?.plan?.hookTitle) autoHook = dirPlan.plan.hookTitle;
          } catch (_) {}
        }

        const resData = await runAutoEditJob({
          inputPath,
          outputPath,
          workDir: jobWorkDir,
          ratio: body.ratio || '9:16',
          frameStyle: body.frameStyle || 'blur_fit',
          fastPreset: body.fastPreset !== false,
          trimStart: Number(body.trimStart) || 0,
          trimEnd: Number(body.trimEnd) || 0,
          autoCutSilence: body.autoCutSilence !== false,
          autoSceneBeat: body.autoSceneBeat !== false && body.transitionStyle && body.transitionStyle !== 'none',
          transitionStyle: body.transitionStyle || 'none',
          secondaryTransition: body.secondaryTransition || 'none',
          videoEffect: body.videoEffect || 'none',
          motionStyle: body.motionStyle || 'none',
          backdropTheme: body.backdropTheme || 'dark_clean',
          vignette: Boolean(body.vignette),
          noiseDb: Number(body.noiseDb) || -37,
          minSilenceSec: Number(body.minSilenceSec) || 0.72,
          speed: Number(body.speed) || 1.0,
          colorBoost: body.colorBoost !== false,
          brightness: Number(body.brightness) || 0,
          contrast: body.contrast !== undefined ? Number(body.contrast) : 1.0,
          saturation: body.saturation !== undefined ? Number(body.saturation) : 1.0,
          effectPreset: body.effectPreset || 'none',
          imageDurationSec: Number(body.imageDurationSec) || 6,
          autoSubtitles: body.autoSubtitles !== false,
          manualSubtitlesText: manualSubText,
          subSegmentsOverride: Array.isArray(body.subSegmentsOverride) ? body.subSegmentsOverride : null,
          subTheme: body.subTheme || 'tiktok_gold',
          subtitlePosition: body.subtitlePosition || 'bottom',
          titleAnim: body.titleAnim || 'pop_bounce',
          stickerBadge: body.stickerBadge || 'none',
          hookText: autoHook,
          watermarkText: body.watermarkText || '',
          videoTitle: editTitle,
          coreEntity: editEntity,
          bgmPath,
          bgmVolume: Number(body.bgmVolume) || 0.12,
          voiceVolume: Number(body.voiceVolume) || 1.05,
          voiceoverPath,
          storyboard: directorStoryboard,
          enableDirector,
          enableBroll: body.enableBroll !== false,
          enablePunchIn: body.enablePunchIn !== false,
          enableSfx: body.enableSfx !== false,
          enableLogoEndCard: Boolean(body.enableLogoEndCard),
          userBrollPaths,
          sfxDir: SFX_DIR
        }, pushLog);

        jobState.progressPct = 100;
        jobState.etaSec = 0;
        jobState.status = 'done';
        jobState.result = {
          outputName,
          outputUrl: `/outputs/${encodeURIComponent(outputName)}`,
          outputProbe: resData.outputProbe,
          origProbe: resData.origProbe,
          silenceInfo: resData.silenceInfo,
          hookTitle: resData.hookTitle,
          socialCaption: resData.socialCaption,
          segments: resData.segments,
          aiWarning: resData.aiWarning,
          brollCount: resData.brollCount || 0
        };
      })().catch(err => {
        const cleanErr = String(err && err.message ? err.message : 'Lỗi render video').replace(/\s+/g, ' ').trim().slice(0, 240);
        jobState.status = 'error';
        jobState.error = cleanErr;
        pushLog(`❌ Lỗi: ${cleanErr}`);
      }).finally(() => {
        try { fs.rmSync(jobWorkDir, { recursive: true, force: true }); } catch (_) {}
      });

      return sendJson(res, 200, { ok: true, jobId });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (pathname.startsWith('/api/jobs/') && req.method === 'GET') {
    const jobId = decodeURIComponent(pathname.replace('/api/jobs/', ''));
    const job = jobs.get(jobId);
    if (!job) return sendJson(res, 404, { ok: false, error: 'Không tìm thấy job' });
    const elapsedSec = Math.max(0, Math.round((Date.now() - (job.createdAt || Date.now())) / 1000));
    return sendJson(res, 200, { ok: true, job: { ...job, elapsedSec } });
  }

  if (pathname.startsWith('/outputs/') && req.method === 'DELETE') {
    const file = path.basename(decodeURIComponent(pathname.replace('/outputs/', '')));
    const target = path.join(OUTPUTS_DIR, file);
    if (fs.existsSync(target)) fs.rmSync(target, { force: true });
    return sendJson(res, 200, { ok: true });
  }

  if (pathname.startsWith('/uploads/') && (req.method === 'GET' || req.method === 'HEAD')) {
    const file = path.basename(decodeURIComponent(pathname.replace('/uploads/', '')));
    const ext = path.extname(file).toLowerCase();
    const mime = ext === '.png'
      ? 'image/png'
      : ext === '.webp'
        ? 'image/webp'
        : (ext === '.jpg' || ext === '.jpeg')
          ? 'image/jpeg'
          : ext === '.webm'
            ? 'video/webm'
            : ext === '.mov'
              ? 'video/quicktime'
              : 'video/mp4';
    return serveMediaWithRange(req, res, path.join(UPLOADS_DIR, file), mime);
  }

  if (pathname.startsWith('/outputs/') && (req.method === 'GET' || req.method === 'HEAD')) {
    const file = path.basename(decodeURIComponent(pathname.replace('/outputs/', '')));
    const dl = reqUrl.searchParams.get('download') === '1' ? file : null;
    return serveMediaWithRange(req, res, path.join(OUTPUTS_DIR, file), 'video/mp4', dl);
  }

  if (pathname.startsWith('/bgm/') && (req.method === 'GET' || req.method === 'HEAD')) {
    const file = path.basename(decodeURIComponent(pathname.replace('/bgm/', '')));
    return serveMediaWithRange(req, res, path.join(BGM_DIR, file), 'audio/mpeg');
  }

  res.writeHead(404);
  res.end('Not found');
});

server.requestTimeout = 10 * 60 * 1000;
server.headersTimeout = 65 * 1000;
server.keepAliveTimeout = 60 * 1000;

const HOST = process.env.HOST || '0.0.0.0';
server.listen(PORT, HOST, () => {
  console.log(`🎬 Auto Video Editor Studio đang chạy tại: http://${HOST === '0.0.0.0' ? '127.0.0.1' : HOST}:${PORT}`);
  ensureBuiltInBgms(BGM_DIR).catch(() => {});
  ensureBuiltInSfx(SFX_DIR).catch(() => {});
  try {
    const seeded = loadTemplateStore(DATA_DIR);
    if ((seeded.templates || []).length <= 14) {
      setTimeout(() => {
        scanAndGrowTemplates({ dataDir: DATA_DIR, count: 6, focusSource: 'all' }).catch(() => {});
      }, 4000).unref();
    }
    setInterval(() => {
      scanAndGrowTemplates({ dataDir: DATA_DIR, count: 4, focusSource: 'all' }).catch(() => {});
    }, 4 * 60 * 60 * 1000).unref();
  } catch (_) {}
});
