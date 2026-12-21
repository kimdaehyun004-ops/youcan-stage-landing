#!/usr/bin/env node
// 태블릿 손글씨 방명록 — 공유기(로컬 네트워크) 전용 서버
// 외부 패키지 없이 Node.js 기본 모듈만 사용합니다. 인터넷이 없어도 동작합니다.
//
//   node server.js            (기본 포트 3000)
//   PORT=8080 node server.js
//
// 태블릿:   http://<이 컴퓨터 IP>:3000/pad
// LED 화면: http://<이 컴퓨터 IP>:3000/display
// 관리자:   http://<이 컴퓨터 IP>:3000/admin
// QR 안내:  http://<이 컴퓨터 IP>:3000/qr   (휴대폰으로 찍어서 작성)

'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 3000;
// 온라인(클라우드) 모드: Render 같은 서버에 올렸을 때. '이 노트북은 PIN 없이 관리자' 예외를 끄고, 승인 전 글·기기 정보는 관리자에게만 보냄
const ONLINE = !!process.env.RENDER || process.env.ONLINE === '1';
let ADMIN_PIN = process.env.ADMIN_PIN || ''; // 비워두면 처음 실행 때 자동 생성 (data/admin-pin.txt)
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const SIG_DIR = path.join(DATA_DIR, 'signatures'); // LED 송출용 (투명 배경 PNG)
const IMG_DIR = path.join(DATA_DIR, 'images');      // 보관용 (어두운 배경 PNG, 사람이 보기 좋은 파일 이름) — 승인·거절·삭제와 상관없이 모두 보관
const INDEX_FILE = path.join(DATA_DIR, 'index.json');
const BG_DIR = path.join(DATA_DIR, 'backgrounds'); // LED 배경 이미지 (관리자가 올림)
const MAX_BODY = 12 * 1024 * 1024; // 8MB — 크롭된 PNG 한 장은 보통 수십 KB

fs.mkdirSync(SIG_DIR, { recursive: true });
fs.mkdirSync(IMG_DIR, { recursive: true });
fs.mkdirSync(BG_DIR, { recursive: true });

// 관리자 PIN: 다른 기기(태블릿·휴대폰)에서 관리자 기능을 쓰려면 필요. 송출 노트북 자신(localhost)은 PIN 없이 사용
const PIN_FILE = path.join(DATA_DIR, 'admin-pin.txt');
if (!ADMIN_PIN) {
  try { ADMIN_PIN = fs.readFileSync(PIN_FILE, 'utf8').trim(); } catch (_) {}
  if (!/^\d{4,12}$/.test(ADMIN_PIN)) {
    ADMIN_PIN = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    fs.writeFileSync(PIN_FILE, ADMIN_PIN + '\n');
  }
}

// ---------- 등록된 태블릿 ----------
// 기기마다 무작위 토큰을 발급하고, 서버에는 토큰의 해시만 저장합니다
const DEVICES_FILE = path.join(DATA_DIR, 'devices.json');
let devices = [];
try { devices = JSON.parse(fs.readFileSync(DEVICES_FILE, 'utf8')); } catch (_) { devices = []; }
const sha = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
let devTimer = null;
function writeDevicesNow() {
  clearTimeout(devTimer); devTimer = null;
  const tmp = DEVICES_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(devices, null, 1));
  fs.renameSync(tmp, DEVICES_FILE);
}
// 등록·해제·이름 변경은 즉시 저장, 접속 시각 갱신은 몰아서 저장
function saveDevices(now) {
  if (now) return writeDevicesNow();
  if (!devTimer) devTimer = setTimeout(writeDevicesNow, 3000);
}
function deviceFrom(req) {
  const tok = req.headers['x-device-token'];
  if (typeof tok !== 'string' || tok.length < 20) return null;
  const h = sha(tok);
  return devices.find((d) => d.tokenHash === h) || null;
}
const publicDevice = (d) => ({ id: d.id, name: d.name, createdAt: d.createdAt, lastSeen: d.lastSeen, count: d.count || 0 });

// 등록 코드: 관리자가 발급하는 6자리 1회용 코드 (10분 유효)
const pairCodes = new Map(); // code → expiresAt
let pairFails = [];          // 무차별 대입 방지용 실패 기록

// ---------- 저장소 ----------
let entries = [];
try {
  entries = JSON.parse(fs.readFileSync(INDEX_FILE, 'utf8'));
  entries = entries.filter((e) => fs.existsSync(path.join(SIG_DIR, e.file)));
} catch (_) {
  entries = [];
}

let saveTimer = null;
function writeIndexNow() {
  clearTimeout(saveTimer); saveTimer = null;
  const tmp = INDEX_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(entries, null, 1));
  fs.renameSync(tmp, INDEX_FILE);
}
function saveIndex() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(writeIndexNow, 50);
}

// status: 'approved'(송출) | 'pending'(승인 대기) | 'rejected'(거절). 예전 데이터는 status가 없으면 송출된 것으로 취급
const statusOf = (e) => e.status || 'approved';
function publicEntry(e) {
  const dev = e.deviceId ? devices.find((d) => d.id === e.deviceId) : null;
  return {
    id: e.id, url: '/sig/' + e.file, w: e.w, h: e.h, color: e.color, createdAt: e.createdAt, status: statusOf(e),
    device: dev ? dev.name : e.deviceId ? '(등록 해제된 기기)' : null,
    displayColor: e.displayColor || null,                       // 관리자가 이 글만 따로 바꾼 LED 글씨 색
    imageUrl: e.imageFile ? '/img/' + encodeURIComponent(e.imageFile) : '/sig/' + e.file,
  };
}

// ---------- 실시간 전송 (Server-Sent Events) ----------
const clients = new Set(); // res 객체. res.isAdmin = 관리자 화면인지
// 승인 전 글·기기 목록 등은 관리자 화면에만 보냄 (LED·태블릿·외부인은 송출된 글만 봄)
const ADMIN_ONLY = new Set(['pending', 'status', 'devices', 'deleted']);
function broadcast(event, data, adminOnly) {
  const priv = adminOnly || ADMIN_ONLY.has(event);
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  const pubMsg = event === 'settings' ? `event: settings\ndata: ${JSON.stringify(publicSettings(false))}\n\n` : msg;
  for (const res of clients) {
    if (priv && !res.isAdmin) continue;
    res.write(res.isAdmin ? msg : pubMsg);
  }
}
setInterval(() => {
  for (const res of clients) res.write(': ping\n\n');
}, 15000);

// ---------- 유틸 ----------
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error('too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function serveFile(res, filePath, downloadName) {
  fs.readFile(filePath, (err, buf) => {
    if (err) return send(res, 404, 'Not found', 'text/plain; charset=utf-8');
    const type = MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
    const cache = filePath.startsWith(SIG_DIR) || filePath.startsWith(IMG_DIR) ? 'public, max-age=31536000, immutable' : 'no-cache';
    const headers = { 'Content-Type': type, 'Cache-Control': cache };
    if (downloadName) headers['Content-Disposition'] = `attachment; filename="guestbook.png"; filename*=UTF-8''${encodeURIComponent(downloadName)}`;
    res.writeHead(200, headers);
    res.end(buf);
  });
}

// 보관 파일 이름: 2026-05-23_14-05-09_입구왼쪽_abc123.png (컴퓨터 현지 시각)
function archiveName(id, device) {
  const d = new Date();
  const z = (n) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}`;
  const dev = device ? '_' + device.name.replace(/[\\/:*?"<>|\s]+/g, '').slice(0, 20) : '';
  return `${stamp}${dev}_${id.split('-').pop()}.png`;
}

// ---------- ZIP 만들기 (압축 없이 묶기만 — PNG는 이미 압축되어 있음) ----------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function makeZip(files) {
  const parts = [], central = [];
  let offset = 0;
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8');
    const crc = crc32(f.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); // UTF-8 파일 이름
    local.writeUInt16LE(0, 8); local.writeUInt16LE(dosTime, 10); local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(f.data.length, 18); local.writeUInt32LE(f.data.length, 22);
    local.writeUInt16LE(name.length, 26); local.writeUInt16LE(0, 28);
    parts.push(local, name, f.data);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x0800, 8);
    cen.writeUInt16LE(0, 10); cen.writeUInt16LE(dosTime, 12); cen.writeUInt16LE(dosDate, 14);
    cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(f.data.length, 20); cen.writeUInt32LE(f.data.length, 24);
    cen.writeUInt16LE(name.length, 28); cen.writeUInt32LE(offset, 42);
    central.push(cen, name);
    offset += 30 + name.length + f.data.length;
  }
  const cenSize = central.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cenSize, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, ...central, end]);
}

function isLocal(req) {
  if (ONLINE) return false; // 클라우드에서는 프록시를 거쳐 들어오므로 '같은 컴퓨터' 판단을 하지 않음
  const a = (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  // 이 노트북 자신에서 온 요청 (localhost 또는 자기 IP로 접속)
  return a === '127.0.0.1' || a === '::1' || lanAddresses().includes(a);
}
function clientIp(req) {
  // Render 등 프록시 뒤에서는 X-Forwarded-For의 첫 주소가 실제 접속자
  const xff = ONLINE ? String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() : '';
  return xff || (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
}
const pinEq = (v) => typeof v === 'string' && v.length === ADMIN_PIN.length && crypto.timingSafeEqual(Buffer.from(v), Buffer.from(ADMIN_PIN));
function isAdmin(req, url) {
  if (isLocal(req)) return true;
  return pinEq(req.headers['x-admin-pin']) || pinEq(url.searchParams.get('pin'));
}
// PIN 무차별 대입 방지: 같은 접속자가 10분 안에 10번 틀리면 10분 동안 차단
const pinFails = new Map(); // ip → [시각...]
function adminGate(req, url, res) {
  const ip = clientIp(req);
  const now = Date.now();
  const list = (pinFails.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  if (list.length >= 10) { pinFails.set(ip, list); send(res, 429, { error: 'PIN을 너무 많이 틀렸습니다. 10분 뒤 다시 시도하세요' }); return false; }
  if (isAdmin(req, url)) return true;
  if (req.headers['x-admin-pin'] || url.searchParams.get('pin')) { list.push(now); pinFails.set(ip, list); }
  else if (list.length) pinFails.set(ip, list); else pinFails.delete(ip);
  send(res, 401, { error: 'PIN이 필요합니다' });
  return false;
}

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal) out.push(a.address);
    }
  }
  return out;
}

// 공유기 대역(192.168.x → 10.x → 172.16~31.x) 주소를 우선
function primaryAddress() {
  const ips = lanAddresses();
  const rank = (ip) => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3);
  return ips.sort((a, b) => rank(a) - rank(b))[0] || 'localhost';
}

const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

// ---------- 행사 설정 (Wi-Fi 정보 · 행사명) ----------
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const SECURITY = ['WPA', 'WEP', 'nopass'];
let settings = {
  ssid: process.env.WIFI_SSID || '',
  password: process.env.WIFI_PASS || '',
  security: 'WPA',
  title: '',
  host: '', // QR에 넣을 주소를 직접 지정할 때 (예: 192.168.0.10:3000)
  openJoin: false,     // false = 등록된 태블릿만 작성 가능 (기본) / true = 누구나(휴대폰 QR 참여 허용)
  moderation: false,   // true = 관리자가 승인한 방명록만 LED에 송출
  autoApproveSec: 0,   // 승인 모드에서 N초 안에 거절하지 않으면 자동 송출 (0 = 끔)
  autoSince: 0,        // 자동 송출을 켠 시각 — 그 전부터 기다리던 글도 이 시각부터 카운트 (한꺼번에 튀어나오지 않게)
  inkMode: 'original', // LED 글씨 색: 'original' = 쓴 색 그대로 / 'single' = 전부 inkColor 한 가지 색으로
  inkColor: '#ffd36b',
  bgImage: '',         // LED 배경 이미지 주소 ('' = 기본 우주 배경)
  bgFit: 'cover',      // 'cover' = 화면 꽉 채우기 / 'contain' = 이미지 전체 보이기
  safeTop: 0,          // 위에서 몇 %까지 글씨가 들어가지 않게 할지 (배경 이미지 속 타이틀 보호)
  titleImage: '',      // 타이틀 이미지(투명 PNG) — 기본 우주 배경 위 상단 가운데에 얹음
  titleSize: 18,       // 타이틀 이미지 높이 (화면 높이의 %)
};
try { Object.assign(settings, JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'))); } catch (_) {}
// 서버가 초기화되어(무료 플랜 등) 배경 파일이 사라졌으면 설정도 비움
for (const k of ['bgImage', 'titleImage']) {
  if (settings[k] && settings[k].startsWith('/bg/') && !fs.existsSync(path.join(BG_DIR, path.basename(settings[k])))) settings[k] = '';
}
// 타이틀 이미지 아래까지를 '글씨가 들어가지 않는 영역'으로 (위 여백 3% + 타이틀 + 아래 여백 3%)
const titleSafeTop = () => Math.min(70, 3 + settings.titleSize + 3);
// 기본 타이틀: public/title-default.png 가 있으면 서버가 켜질 때 자동 적용 (무료 플랜에서 서버가 초기화돼도 유지)
// 관리자가 '타이틀 빼기'를 누른 경우(titleRemoved)에는 적용하지 않음
const DEFAULT_TITLE = '/title-default.png';
if (!settings.titleImage && !settings.titleRemoved && fs.existsSync(path.join(PUBLIC_DIR, 'title-default.png'))) {
  settings.titleImage = DEFAULT_TITLE;
  if (!settings.safeTop) settings.safeTop = titleSafeTop();
}
function saveSettings() { fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 1)); }
// 온라인에서는 Wi-Fi 비밀번호를 관리자에게만 보여줌 (현장 공유기 모드에서는 QR 안내화면이 써야 하므로 그대로)
function publicSettings(admin) {
  if (admin || !ONLINE) return settings;
  const { password, ...rest } = settings;
  return { ...rest, password: '' };
}
// ---------- 승인 처리 ----------
const autoTimers = new Map();
function setStatus(e, status, by) {
  const prev = statusOf(e);
  if (prev === status) return false;
  e.status = status;
  e.reviewedAt = new Date().toISOString();
  clearTimeout(autoTimers.get(e.id));
  autoTimers.delete(e.id);
  saveIndex();
  // LED 화면은 'signature'(새로 송출) / 'remove'(내리기)만 듣고, 관리자 화면은 'status'로 목록을 갱신
  if (status === 'approved') broadcast('signature', publicEntry(e));
  if (prev === 'approved' && status !== 'approved') broadcast('remove', { id: e.id });
  broadcast('status', { ...publicEntry(e), by: by || 'admin' });
  console.log(`[방명록] ${e.id} → ${status === 'approved' ? '송출' : status === 'rejected' ? '거절' : '대기'}${by === 'auto' ? ' (자동)' : ''}`);
  return true;
}
function scheduleAuto(e) {
  clearTimeout(autoTimers.get(e.id));
  autoTimers.delete(e.id);
  if (statusOf(e) !== 'pending' || !settings.moderation || !settings.autoApproveSec) return;
  const due = autoDueAt(e);
  autoTimers.set(e.id, setTimeout(() => setStatus(e, 'approved', 'auto'), Math.max(0, due - Date.now())));
}
const rescheduleAll = () => entries.forEach(scheduleAuto);
function autoDueAt(e) {
  return Math.max(Date.parse(e.createdAt), settings.autoSince || 0) + settings.autoApproveSec * 1000;
}

function cleanStr(v, max) { return typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, '').slice(0, max) : ''; }

// ---------- 라우팅 ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;

  try {
    // 페이지
    if (req.method === 'GET' && (p === '/' || p === '/index.html')) return serveFile(res, path.join(PUBLIC_DIR, 'index.html'));
    if (req.method === 'GET' && p === '/pad') return serveFile(res, path.join(PUBLIC_DIR, 'pad.html'));
    if (req.method === 'GET' && p === '/display') return serveFile(res, path.join(PUBLIC_DIR, 'display.html'));
    if (req.method === 'GET' && p === '/admin') return serveFile(res, path.join(PUBLIC_DIR, 'admin.html'));
    if (req.method === 'GET' && p === '/qr') return serveFile(res, path.join(PUBLIC_DIR, 'qr.html'));

    // 서명 이미지
    if (req.method === 'GET' && p.startsWith('/img/')) {
      const name = decodeURIComponent(path.basename(p));
      const fp = path.join(IMG_DIR, name);
      if (!fp.startsWith(IMG_DIR + path.sep) || !name.endsWith('.png')) return send(res, 400, { error: 'bad name' });
      return serveFile(res, fp, url.searchParams.has('download') ? name : null);
    }

    // 전체 이미지 ZIP 다운로드 (관리자)
    if (req.method === 'GET' && p === '/api/export.zip') {
      if (!adminGate(req, url, res)) return;
      const files = fs.readdirSync(IMG_DIR).filter((f) => f.endsWith('.png')).sort()
        .map((f) => ({ name: '방명록/' + f, data: fs.readFileSync(path.join(IMG_DIR, f)) }));
      const zip = makeZip(files);
      const stamp = new Date().toISOString().slice(0, 10);
      res.writeHead(200, {
        'Content-Type': 'application/zip',
        'Content-Length': zip.length,
        'Content-Disposition': `attachment; filename="guestbook-${stamp}.zip"; filename*=UTF-8''${encodeURIComponent(`방명록_${stamp}.zip`)}`,
        'Cache-Control': 'no-store',
      });
      return res.end(zip);
    }

    if (req.method === 'GET' && p.startsWith('/bg/')) {
      const name = path.basename(p);
      if (!/^[\w-]+\.(jpg|png|webp)$/.test(name)) return send(res, 400, { error: 'bad name' });
      return serveFile(res, path.join(BG_DIR, name));
    }

    // LED 배경 이미지 / 타이틀 이미지 올리기 · 없애기 (관리자)
    const upl = /^\/api\/(background|title-image)$/.exec(p);
    if (upl && (req.method === 'POST' || req.method === 'DELETE')) {
      if (!adminGate(req, url, res)) return;
      const isTitle = upl[1] === 'title-image';
      const prefix = isTitle ? 'title-' : 'bg-';
      const key = isTitle ? 'titleImage' : 'bgImage';
      for (const f of fs.readdirSync(BG_DIR)) if (f.startsWith(prefix)) try { fs.unlinkSync(path.join(BG_DIR, f)); } catch (_) {}
      if (req.method === 'DELETE') {
        settings[key] = '';
        if (isTitle) settings.titleRemoved = true;
        if (isTitle && !settings.bgImage) settings.safeTop = 0;
      } else {
        const body = JSON.parse(await readBody(req));
        const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(body.image || '');
        if (!m) return send(res, 400, { error: 'PNG·JPG·WEBP 이미지만 올릴 수 있습니다' });
        const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
        const name = prefix + Date.now().toString(36) + '.' + ext;
        fs.writeFileSync(path.join(BG_DIR, name), Buffer.from(m[2], 'base64'));
        settings[key] = '/bg/' + name;
        if (isTitle) settings.titleRemoved = false;
        if (isTitle) settings.safeTop = titleSafeTop();          // 타이틀 아래까지 자동으로 비움
        else if (!settings.safeTop) settings.safeTop = 22;       // 배경 속 타이틀용 기본값
      }
      saveSettings();
      broadcast('settings', settings);
      return send(res, 200, settings);
    }

    if (req.method === 'GET' && p.startsWith('/sig/')) {
      const name = path.basename(p);
      if (!/^[\w-]+\.png$/.test(name)) return send(res, 400, { error: 'bad name' });
      return serveFile(res, path.join(SIG_DIR, name));
    }

    // 실시간 이벤트 스트림 (LED 화면 / 관리자 화면이 구독)
    if (req.method === 'GET' && p === '/api/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.write('retry: 2000\n\n');
      res.isAdmin = (url.searchParams.has('pin') || isLocal(req)) && isAdmin(req, url);
      res.write(`event: hello\ndata: ${JSON.stringify({ count: entries.length, admin: res.isAdmin })}\n\n`);
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }

    // 목록
    // 기본: 송출된 것만 (LED 화면용) / ?status=all|pending|rejected (관리자용)
    if (req.method === 'GET' && p === '/api/signatures') {
      const want = url.searchParams.get('status') || 'approved';
      if (want !== 'approved' && !adminGate(req, url, res)) return; // 승인 전·거절된 글은 관리자만
      const list = want === 'all' ? entries : entries.filter((e) => statusOf(e) === want);
      return send(res, 200, list.map(publicEntry));
    }

    // 승인 / 거절 / 대기로 되돌리기 (관리자)
    // 글씨 색 바꾸기 (관리자) — 이 글 하나만. color: '#rrggbb' 또는 null(원래대로)
    const col = /^\/api\/signatures\/([\w-]+)\/color$/.exec(p);
    if (req.method === 'POST' && col) {
      if (!adminGate(req, url, res)) return;
      const e = entries.find((x) => x.id === col[1]);
      if (!e) return send(res, 404, { error: 'not found' });
      const body = JSON.parse((await readBody(req)) || '{}');
      e.displayColor = COLOR_RE.test(body.color) ? body.color.toLowerCase() : null;
      saveIndex();
      broadcast('recolor', publicEntry(e), statusOf(e) !== 'approved');
      return send(res, 200, publicEntry(e));
    }

    const act = /^\/api\/signatures\/([\w-]+)\/(approve|reject|pending)$/.exec(p);
    if (req.method === 'POST' && act) {
      if (!adminGate(req, url, res)) return;
      const e = entries.find((x) => x.id === act[1]);
      if (!e) return send(res, 404, { error: 'not found' });
      const status = { approve: 'approved', reject: 'rejected', pending: 'pending' }[act[2]];
      setStatus(e, status);
      if (status === 'pending') scheduleAuto(e);
      return send(res, 200, publicEntry(e));
    }
    if (req.method === 'POST' && p === '/api/approve-all') {
      if (!adminGate(req, url, res)) return;
      const pend = entries.filter((e) => statusOf(e) === 'pending');
      // 한꺼번에 송출하면 화면 중앙이 겹치므로 1.2초 간격으로 차례로 띄움
      pend.forEach((e, i) => setTimeout(() => setStatus(e, 'approved'), i * 1200));
      return send(res, 200, { ok: true, count: pend.length });
    }

    // 서명 등록 (태블릿)
    if (req.method === 'POST' && p === '/api/signatures') {
      const device = deviceFrom(req);
      if (!device && !settings.openJoin) return send(res, 403, { error: 'unregistered', message: '등록된 태블릿에서만 작성할 수 있습니다' });
      const body = JSON.parse(await readBody(req));
      const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(body.image || '');
      if (!m) return send(res, 400, { error: '이미지 형식이 올바르지 않습니다' });
      const buf = Buffer.from(m[1], 'base64');
      // PNG 시그니처 확인
      if (buf.length < 8 || buf.readUInt32BE(0) !== 0x89504e47) return send(res, 400, { error: 'PNG 아님' });

      // 같은 요청이 재전송된 경우(네트워크 재시도) 중복 저장 방지
      const clientId = typeof body.clientId === 'string' ? body.clientId.slice(0, 64) : '';
      if (clientId) {
        const dup = entries.find((e) => e.clientId === clientId);
        if (dup) return send(res, 200, publicEntry(dup));
      }

      const id = Date.now().toString(36) + '-' + crypto.randomBytes(3).toString('hex');
      const file = id + '.png';
      fs.writeFileSync(path.join(SIG_DIR, file), buf);
      // 보관용 이미지 (태블릿이 어두운 배경을 깔아서 함께 보냄). 없으면 투명 원본을 그대로 보관
      let viewBuf = buf;
      const vm = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(body.viewImage || '');
      if (vm) {
        const vb = Buffer.from(vm[1], 'base64');
        if (vb.length > 8 && vb.readUInt32BE(0) === 0x89504e47) viewBuf = vb;
      }
      const imageFile = archiveName(id, device);
      fs.writeFileSync(path.join(IMG_DIR, imageFile), viewBuf);
      const entry = {
        id,
        file,
        clientId,
        deviceId: device ? device.id : null,
        imageFile,
        w: Math.max(1, Math.min(10000, Number(body.w) || 0)),
        h: Math.max(1, Math.min(10000, Number(body.h) || 0)),
        color: COLOR_RE.test(body.color) ? body.color : '#ffffff',
        createdAt: new Date().toISOString(),
        status: settings.moderation ? 'pending' : 'approved',
      };
      entries.push(entry);
      saveIndex();
      if (device) { device.count = (device.count || 0) + 1; device.lastSeen = entry.createdAt; saveDevices(); broadcast('devices', devices.map(publicDevice)); }
      if (entry.status === 'approved') broadcast('signature', publicEntry(entry));
      else { broadcast('pending', publicEntry(entry)); scheduleAuto(entry); }
      console.log(`[방명록] #${entries.length} 등록 (${(buf.length / 1024).toFixed(1)}KB)${entry.status === 'pending' ? ' — 승인 대기' : ''}`);
      return send(res, 201, publicEntry(entry));
    }

    // 개별 삭제 (관리자)
    if (req.method === 'DELETE' && p.startsWith('/api/signatures/')) {
      if (!adminGate(req, url, res)) return;
      const id = decodeURIComponent(p.slice('/api/signatures/'.length));
      const idx = entries.findIndex((e) => e.id === id);
      if (idx === -1) return send(res, 404, { error: 'not found' });
      const [e] = entries.splice(idx, 1);
      clearTimeout(autoTimers.get(e.id));
      autoTimers.delete(e.id);
      saveIndex();
      // 파일은 휴지통 폴더로 이동(실수 복구용)
      const trash = path.join(DATA_DIR, 'trash');
      fs.mkdirSync(trash, { recursive: true });
      try { fs.renameSync(path.join(SIG_DIR, e.file), path.join(trash, e.file)); } catch (_) {}
      broadcast('remove', { id });
      broadcast('deleted', { id });
      return send(res, 200, { ok: true });
    }

    // 관리자 명령: 화면 비우기 / 다시 띄우기
    if (req.method === 'POST' && p === '/api/control') {
      if (!adminGate(req, url, res)) return;
      const body = JSON.parse((await readBody(req)) || '{}');
      const allowed = ['clear-screen', 'reload-all', 'replay', 'guide'];
      if (!allowed.includes(body.action)) return send(res, 400, { error: 'unknown action' });
      broadcast('control', { action: body.action, id: body.id || null });
      return send(res, 200, { ok: true });
    }

    // ----- 태블릿 등록 -----
    // 태블릿: 내가 등록된 기기인지 확인 (작성 화면이 켜질 때·주기적으로 호출)
    if (req.method === 'GET' && p === '/api/device') {
      const d = deviceFrom(req);
      if (d) { d.lastSeen = new Date().toISOString(); saveDevices(); }
      return send(res, 200, { registered: !!d, device: d ? publicDevice(d) : null, openJoin: !!settings.openJoin });
    }
    // 관리자: 등록 코드 발급
    if (req.method === 'POST' && p === '/api/pair/code') {
      if (!adminGate(req, url, res)) return;
      const now = Date.now();
      for (const [c, exp] of pairCodes) if (exp < now) pairCodes.delete(c);
      let code;
      do { code = String(crypto.randomInt(0, 1000000)).padStart(6, '0'); } while (pairCodes.has(code));
      const expiresAt = now + 10 * 60 * 1000;
      pairCodes.set(code, expiresAt);
      return send(res, 200, { code, expiresAt });
    }
    // 태블릿: 등록 코드로 등록 → 기기 토큰 발급
    if (req.method === 'POST' && p === '/api/pair') {
      const now = Date.now();
      pairFails = pairFails.filter((t) => now - t < 60 * 1000);
      if (pairFails.length >= 10) return send(res, 429, { error: '시도가 너무 많습니다. 1분 뒤 다시 시도하세요' });
      const body = JSON.parse((await readBody(req)) || '{}');
      const code = String(body.code || '').replace(/\D/g, '');
      const exp = pairCodes.get(code);
      if (!exp || exp < now) { pairFails.push(now); return send(res, 403, { error: '등록 코드가 틀렸거나 만료되었습니다' }); }
      pairCodes.delete(code); // 1회용
      const token = crypto.randomBytes(24).toString('hex');
      const d = {
        id: 'dev-' + crypto.randomBytes(4).toString('hex'),
        name: cleanStr(body.name, 30) || `태블릿 ${devices.length + 1}`,
        tokenHash: sha(token),
        createdAt: new Date().toISOString(),
        lastSeen: new Date().toISOString(),
        count: 0,
      };
      devices.push(d);
      saveDevices(true);
      broadcast('devices', devices.map(publicDevice));
      console.log(`[기기] "${d.name}" 등록됨`);
      return send(res, 201, { token, device: publicDevice(d) });
    }
    // 관리자: 등록 기기 목록 / 이름 변경 / 등록 해제
    if (req.method === 'GET' && p === '/api/devices') {
      if (!adminGate(req, url, res)) return;
      return send(res, 200, devices.map(publicDevice));
    }
    const devAct = /^\/api\/devices\/([\w-]+)$/.exec(p);
    if (devAct && (req.method === 'DELETE' || req.method === 'PATCH')) {
      if (!adminGate(req, url, res)) return;
      const d = devices.find((x) => x.id === devAct[1]);
      if (!d) return send(res, 404, { error: 'not found' });
      if (req.method === 'DELETE') {
        devices = devices.filter((x) => x !== d);
        console.log(`[기기] "${d.name}" 등록 해제`);
      } else {
        const body = JSON.parse((await readBody(req)) || '{}');
        if (cleanStr(body.name, 30)) d.name = cleanStr(body.name, 30);
      }
      saveDevices(true);
      broadcast('devices', devices.map(publicDevice));
      return send(res, 200, { ok: true });
    }

    // 관리자 PIN 확인 (관리자 화면이 처음 열릴 때)
    if (req.method === 'GET' && p === '/api/auth') {
      if (!adminGate(req, url, res)) return;
      return send(res, 200, { ok: true });
    }

    if (req.method === 'GET' && p === '/api/info') {
      if (ONLINE) {
        const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0];
        const host = cleanStr(String(req.headers['x-forwarded-host'] || req.headers.host || ''), 200);
        return send(res, 200, {
          online: true, addresses: [], primary: host, port: PORT, count: entries.length, local: false, serverTime: Date.now(),
          baseUrl: `${proto}://${host}`, padUrl: `${proto}://${settings.host || host}/pad`,
        });
      }
      const primary = primaryAddress();
      return send(res, 200, {
        online: false, addresses: lanAddresses(), primary, port: PORT, count: entries.length, local: isLocal(req), adminPin: isLocal(req) ? ADMIN_PIN : undefined, serverTime: Date.now(),
        padUrl: `http://${settings.host || primary + ':' + PORT}/pad`,
      });
    }

    // 행사 설정 조회/변경 (QR 화면에서 사용)
    if (req.method === 'GET' && p === '/api/settings') {
      return send(res, 200, publicSettings(isAdmin(req, url)));
    }
    if (req.method === 'POST' && p === '/api/settings') {
      if (!adminGate(req, url, res)) return;
      const body = JSON.parse((await readBody(req)) || '{}');
      // 보낸 항목만 바꿈 (Wi-Fi 폼과 승인 모드 스위치가 서로 덮어쓰지 않도록)
      const has = (k) => Object.prototype.hasOwnProperty.call(body, k);
      if (has('ssid')) settings.ssid = cleanStr(body.ssid, 64);
      if (has('password')) settings.password = cleanStr(body.password, 64);
      if (has('security')) settings.security = SECURITY.includes(body.security) ? body.security : 'WPA';
      if (has('title')) settings.title = cleanStr(body.title, 80);
      if (has('host')) settings.host = cleanStr(body.host, 100).replace(/^https?:\/\//, '').replace(/\/.*$/, '');
      const before = settings.moderation && settings.autoApproveSec > 0;
      if (has('openJoin')) settings.openJoin = body.openJoin === true;
      if (has('inkMode')) settings.inkMode = body.inkMode === 'single' ? 'single' : 'original';
      if (has('inkColor') && COLOR_RE.test(body.inkColor)) settings.inkColor = body.inkColor.toLowerCase();
      if (has('bgFit')) settings.bgFit = body.bgFit === 'contain' ? 'contain' : 'cover';
      if (has('titleSize')) {
        settings.titleSize = Math.max(5, Math.min(50, Math.round(Number(body.titleSize) || 18)));
        if (settings.titleImage && !has('safeTop')) settings.safeTop = titleSafeTop();
      }
      if (has('safeTop')) settings.safeTop = Math.max(0, Math.min(70, Math.round(Number(body.safeTop) || 0)));
      if (has('moderation')) settings.moderation = body.moderation === true;
      if (has('autoApproveSec')) settings.autoApproveSec = Math.max(0, Math.min(3600, Math.round(Number(body.autoApproveSec) || 0)));
      if (!before && settings.moderation && settings.autoApproveSec > 0) settings.autoSince = Date.now();
      saveSettings();
      rescheduleAll();
      broadcast('settings', settings);
      return send(res, 200, settings);
    }

    // 정적 파일 (public 폴더)
    if (req.method === 'GET') {
      const safe = path.normalize(p).replace(/^([/\\])+/, '');
      const fp = path.join(PUBLIC_DIR, safe);
      if (!fp.startsWith(PUBLIC_DIR)) return send(res, 403, 'Forbidden', 'text/plain');
      return serveFile(res, fp);
    }

    send(res, 404, { error: 'not found' });
  } catch (err) {
    console.error(err);
    send(res, 400, { error: String(err.message || err) });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  if (ONLINE) {
    console.log(`[방명록] 온라인 모드로 시작 (포트 ${PORT}) — 저장 위치: ${DATA_DIR}`);
    console.log(`[방명록] 저장된 방명록 ${entries.length}개 / 등록된 태블릿 ${devices.length}대`);
    if (!process.env.ADMIN_PIN) console.log(`[방명록] ⚠ ADMIN_PIN 환경변수가 없어 자동 생성된 PIN을 씁니다: ${ADMIN_PIN} (Render 대시보드 Environment에서 ADMIN_PIN을 정해두는 것을 권장)`);
    if (!process.env.DATA_DIR) console.log('[방명록] ⚠ DATA_DIR이 지정되지 않았습니다. 영구 디스크가 없으면 재시작·재배포 때 방명록 이미지가 모두 사라집니다');
    rescheduleAll();
    return;
  }
  const ips = lanAddresses();
  const line = '─'.repeat(56);
  console.log(line);
  console.log(' 손글씨 방명록 서버가 켜졌습니다');
  console.log(line);
  if (ips.length === 0) console.log(' ⚠ 네트워크 연결이 없습니다. 공유기에 연결했는지 확인하세요.');
  for (const ip of ips) {
    console.log(` 태블릿(작성):  http://${ip}:${PORT}/pad`);
    console.log(` LED(송출):     http://${ip}:${PORT}/display`);
    console.log(` 관리자:        http://${ip}:${PORT}/admin`);
    console.log(` QR 안내화면:   http://${ip}:${PORT}/qr`);
    console.log('');
  }
  console.log(` 방명록 이미지 보관 폴더: ${IMG_DIR}`);
  console.log(` 현재 저장된 방명록: ${entries.length}개`);
  console.log(` 관리자 PIN: ${ADMIN_PIN}   (이 노트북에서는 PIN 없이 관리자 사용 가능)`);
  console.log(` 등록된 태블릿: ${devices.length}대${settings.openJoin ? '   ⚠ 누구나 참여 모드(휴대폰 허용) 켜짐' : '   (등록된 태블릿만 작성 가능)'}`);
  if (settings.moderation) console.log(` 승인 후 송출 모드: 켜짐${settings.autoApproveSec ? ` (${settings.autoApproveSec}초 후 자동 송출)` : ''}`);
  rescheduleAll();
  console.log(line);
});

// 창을 닫거나 Ctrl+C로 끌 때 저장 대기 중인 내용을 마저 기록
function flushAndExit() {
  try { if (saveTimer) writeIndexNow(); } catch (e) { console.error(e); }
  try { if (devTimer) writeDevicesNow(); } catch (e) { console.error(e); }
  process.exit(0);
}
['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK'].forEach((sig) => { try { process.on(sig, flushAndExit); } catch (_) {} });
