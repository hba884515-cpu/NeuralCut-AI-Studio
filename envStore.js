const fs = require('fs');
const path = require('path');
const os = require('os');

const LOCAL_ENV = path.join(__dirname, '.env');
const FB_BOT_ENV = path.resolve(__dirname, '..', 'fb-emotion-bot', '.env');
const HOME_ENV = path.join(os.homedir(), '.env');

function parseEnvFile(filePath) {
  try {
    if (!fs.existsSync(filePath)) return {};
    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
    const out = {};
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const k = trimmed.slice(0, eq).trim();
      let v = trimmed.slice(eq + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      out[k] = v;
    }
    return out;
  } catch (_) {
    return {};
  }
}

function getGeminiApiKey() {
  for (const envPath of [LOCAL_ENV, FB_BOT_ENV, HOME_ENV]) {
    const parsed = parseEnvFile(envPath);
    if (parsed.GEMINI_API_KEY) return parsed.GEMINI_API_KEY;
    if (parsed.GOOGLE_API_KEY) return parsed.GOOGLE_API_KEY;
  }
  return process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
}

function saveGeminiApiKey(rawKey) {
  const cleaned = String(rawKey || '').trim().replace(/[\r\n]/g, '');
  if (!cleaned || cleaned.length < 12) {
    throw new Error('Mã Gemini API Key không hợp lệ (quá ngắn).');
  }

  let existingLines = [];
  if (fs.existsSync(LOCAL_ENV)) {
    existingLines = fs.readFileSync(LOCAL_ENV, 'utf8')
      .split(/\r?\n/)
      .filter(l => l.trim() && !l.trim().startsWith('GEMINI_API_KEY='));
  }
  existingLines.push(`GEMINI_API_KEY=${cleaned}`);
  fs.writeFileSync(LOCAL_ENV, existingLines.join('\n') + '\n', { mode: 0o600 });
  process.env.GEMINI_API_KEY = cleaned;
  return true;
}

function getKeyStatus() {
  const key = getGeminiApiKey();
  const hasLocal = Boolean(parseEnvFile(LOCAL_ENV).GEMINI_API_KEY);
  const hasShared = Boolean(parseEnvFile(FB_BOT_ENV).GEMINI_API_KEY);
  return {
    hasKey: Boolean(key),
    source: hasLocal ? 'project.env' : (hasShared ? 'shared_fb_bot.env' : (key ? 'system' : 'missing'))
  };
}

module.exports = {
  getGeminiApiKey,
  saveGeminiApiKey,
  getKeyStatus
};
