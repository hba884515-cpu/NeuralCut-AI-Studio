const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, 'data');
const USERS_PATH = path.join(DATA_DIR, 'users.json');
const SESSIONS_PATH = path.join(DATA_DIR, 'sessions.json');
const COOKIE_NAME = 'neural_studio_sid';
const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

function hashPassword(password, saltHex = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(String(password), saltHex, 64).toString('hex');
  return `${saltHex}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [saltHex, expectedHex] = storedHash.split(':');
  const actualBuf = crypto.scryptSync(String(password), saltHex, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function loadJson(filePath, fallback) {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
  } catch (_) {}
  return fallback;
}

function saveJson(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), { mode: 0o600 });
}

function loadUsers() {
  const list = loadJson(USERS_PATH, null);
  if (Array.isArray(list) && list.length > 0) return list;
  const seeded = [
    {
      id: 'USR-ADMIN-01',
      username: 'admin',
      displayName: 'Quản trị AI Studio',
      role: 'ADMIN',
      passwordHash: hashPassword('123456'),
      createdAt: new Date().toISOString()
    }
  ];
  saveJson(USERS_PATH, seeded);
  return seeded;
}

let users = loadUsers();
let sessions = loadJson(SESSIONS_PATH, {});

function cleanExpiredSessions() {
  const now = Date.now();
  let changed = false;
  for (const [sid, sess] of Object.entries(sessions)) {
    if (!sess || !sess.expiresAt || sess.expiresAt < now) {
      delete sessions[sid];
      changed = true;
    }
  }
  if (changed) saveJson(SESSIONS_PATH, sessions);
}

function parseCookies(req) {
  const raw = String(req.headers.cookie || '');
  const out = {};
  raw.split(';').forEach(part => {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = decodeURIComponent(part.slice(idx + 1).trim());
      out[k] = v;
    }
  });
  return out;
}

function createSession(user) {
  cleanExpiredSessions();
  const sid = crypto.randomBytes(32).toString('hex');
  sessions[sid] = {
    userId: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    expiresAt: Date.now() + SESSION_TTL_MS
  };
  saveJson(SESSIONS_PATH, sessions);
  return sid;
}

function getSessionFromRequest(req) {
  const cookies = parseCookies(req);
  const sid = cookies[COOKIE_NAME];
  if (!sid || !sessions[sid]) return null;
  if (sessions[sid].expiresAt < Date.now()) {
    delete sessions[sid];
    saveJson(SESSIONS_PATH, sessions);
    return null;
  }
  return { sid, ...sessions[sid] };
}

function loginUser(usernameRaw, passwordRaw) {
  const uname = String(usernameRaw || '').trim().toLowerCase();
  const pass = String(passwordRaw || '');
  if (!uname || !pass) {
    throw new Error('Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.');
  }
  const found = users.find(u => u.username.toLowerCase() === uname);
  if (!found || !verifyPassword(pass, found.passwordHash)) {
    throw new Error('Tên đăng nhập hoặc mật khẩu chưa đúng.');
  }
  const sid = createSession(found);
  return {
    sid,
    user: {
      id: found.id,
      username: found.username,
      displayName: found.displayName,
      role: found.role
    }
  };
}

function registerUser(usernameRaw, passwordRaw, displayNameRaw) {
  const uname = String(usernameRaw || '').trim().toLowerCase();
  const pass = String(passwordRaw || '');
  const dname = String(displayNameRaw || uname).trim();
  if (!uname || uname.length < 3) {
    throw new Error('Tên đăng nhập phải có ít nhất 3 ký tự.');
  }
  if (!/^[a-z0-9_.@-]+$/i.test(uname)) {
    throw new Error('Tên đăng nhập chỉ dùng chữ, số hoặc dấu . _ @ -');
  }
  if (pass.length < 4) {
    throw new Error('Mật khẩu phải có ít nhất 4 ký tự.');
  }
  if (users.some(u => u.username.toLowerCase() === uname)) {
    throw new Error('Tên đăng nhập này đã tồn tại.');
  }
  const newUser = {
    id: `USR-${Date.now().toString(36).toUpperCase()}`,
    username: uname,
    displayName: dname || uname,
    role: 'CREATOR',
    passwordHash: hashPassword(pass),
    createdAt: new Date().toISOString()
  };
  users.push(newUser);
  saveJson(USERS_PATH, users);
  const sid = createSession(newUser);
  return {
    sid,
    user: {
      id: newUser.id,
      username: newUser.username,
      displayName: newUser.displayName,
      role: newUser.role
    }
  };
}

function logoutSession(req) {
  const cookies = parseCookies(req);
  const sid = cookies[COOKIE_NAME];
  if (sid && sessions[sid]) {
    delete sessions[sid];
    saveJson(SESSIONS_PATH, sessions);
  }
}

module.exports = {
  COOKIE_NAME,
  SESSION_TTL_MS,
  getSessionFromRequest,
  loginUser,
  registerUser,
  logoutSession
};
