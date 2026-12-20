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
const ADMIN_PIN = process.env.ADMIN_PIN || '';
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const SIG_DIR = path.join(DATA_DIR, 'signatures');
const INDEX_FILE = path.join(DATA_DIR, 'index.json');
const MAX_BODY = 8 * 1024 * 1024; // 8MB — 크롭된 PNG 한 장은 보통 수십 KB

fs.mkdirSync(SIG_DIR, { recursive: true });

// ---------- 저장소 ----------
let entries = [];
try {
  entries = JSON.parse(fs.readFileSync(INDEX_FILE, 'utf8'));
  entries = entries.filter((e) => fs.existsSync(path.join(SIG_DIR, e.file)));
} catch (_) {
  entries = [];
}

let saveTimer = null;
function saveIndex() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const tmp = INDEX_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(entries, null, 1));
    fs.renameSync(tmp, INDEX_FILE);
  }, 50);
}

// status: 'approved'(송출) | 'pending'(승인 대기) | 'rejected'(거절). 예전 데이터는 status가 없으면 송출된 것으로 취급
const statusOf = (e) => e.status || 'approved';
function publicEntry(e) {
  return { id: e.id, url: '/sig/' + e.file, w: e.w, h: e.h, color: e.color, createdAt: e.createdAt, status: statusOf(e) };
}

// ---------- 실시간 전송 (Server-Sent Events) ----------
const clients = new Set();
function broadcast(event, data) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) res.write(msg);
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
  '.json': 'application/json; charset=utf-8',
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

function serveFile(res, filePath) {
  fs.readFile(filePath, (err, buf) => {
    if (err) return send(res, 404, 'Not found', 'text/plain; charset=utf-8');
    const type = MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
    const cache = filePath.startsWith(SIG_DIR) ? 'public, max-age=31536000, immutable' : 'no-cache';
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': cache });
    res.end(buf);
  });
}

function isAdmin(req, url) {
  if (!ADMIN_PIN) return true;
  return req.headers['x-admin-pin'] === ADMIN_PIN || url.searchParams.get('pin') === ADMIN_PIN;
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
  moderation: false,   // true = 관리자가 승인한 방명록만 LED에 송출
  autoApproveSec: 0,   // 승인 모드에서 N초 안에 거절하지 않으면 자동 송출 (0 = 끔)
  autoSince: 0,        // 자동 송출을 켠 시각 — 그 전부터 기다리던 글도 이 시각부터 카운트 (한꺼번에 튀어나오지 않게)
};
try { Object.assign(settings, JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'))); } catch (_) {}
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
      res.write(`event: hello\ndata: ${JSON.stringify({ count: entries.length })}\n\n`);
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }

    // 목록
    // 기본: 송출된 것만 (LED 화면용) / ?status=all|pending|rejected (관리자용)
    if (req.method === 'GET' && p === '/api/signatures') {
      const want = url.searchParams.get('status') || 'approved';
      const list = want === 'all' ? entries : entries.filter((e) => statusOf(e) === want);
      return send(res, 200, list.map(publicEntry));
    }

    // 승인 / 거절 / 대기로 되돌리기 (관리자)
    const act = /^\/api\/signatures\/([\w-]+)\/(approve|reject|pending)$/.exec(p);
    if (req.method === 'POST' && act) {
      if (!isAdmin(req, url)) return send(res, 401, { error: 'PIN이 필요합니다' });
      const e = entries.find((x) => x.id === act[1]);
      if (!e) return send(res, 404, { error: 'not found' });
      const status = { approve: 'approved', reject: 'rejected', pending: 'pending' }[act[2]];
      setStatus(e, status);
      if (status === 'pending') scheduleAuto(e);
      return send(res, 200, publicEntry(e));
    }
    if (req.method === 'POST' && p === '/api/approve-all') {
      if (!isAdmin(req, url)) return send(res, 401, { error: 'PIN이 필요합니다' });
      const pend = entries.filter((e) => statusOf(e) === 'pending');
      // 한꺼번에 송출하면 화면 중앙이 겹치므로 1.2초 간격으로 차례로 띄움
      pend.forEach((e, i) => setTimeout(() => setStatus(e, 'approved'), i * 1200));
      return send(res, 200, { ok: true, count: pend.length });
    }

    // 서명 등록 (태블릿)
    if (req.method === 'POST' && p === '/api/signatures') {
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
      const entry = {
        id,
        file,
        clientId,
        w: Math.max(1, Math.min(10000, Number(body.w) || 0)),
        h: Math.max(1, Math.min(10000, Number(body.h) || 0)),
        color: COLOR_RE.test(body.color) ? body.color : '#ffffff',
        createdAt: new Date().toISOString(),
        status: settings.moderation ? 'pending' : 'approved',
      };
      entries.push(entry);
      saveIndex();
      if (entry.status === 'approved') broadcast('signature', publicEntry(entry));
      else { broadcast('pending', publicEntry(entry)); scheduleAuto(entry); }
      console.log(`[방명록] #${entries.length} 등록 (${(buf.length / 1024).toFixed(1)}KB)${entry.status === 'pending' ? ' — 승인 대기' : ''}`);
      return send(res, 201, publicEntry(entry));
    }

    // 개별 삭제 (관리자)
    if (req.method === 'DELETE' && p.startsWith('/api/signatures/')) {
      if (!isAdmin(req, url)) return send(res, 401, { error: 'PIN이 필요합니다' });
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
      if (!isAdmin(req, url)) return send(res, 401, { error: 'PIN이 필요합니다' });
      const body = JSON.parse((await readBody(req)) || '{}');
      const allowed = ['clear-screen', 'reload-all', 'replay'];
      if (!allowed.includes(body.action)) return send(res, 400, { error: 'unknown action' });
      broadcast('control', { action: body.action, id: body.id || null });
      return send(res, 200, { ok: true });
    }

    if (req.method === 'GET' && p === '/api/info') {
      const primary = primaryAddress();
      return send(res, 200, {
        addresses: lanAddresses(), primary, port: PORT, count: entries.length, pin: !!ADMIN_PIN, serverTime: Date.now(),
        padUrl: `http://${settings.host || primary + ':' + PORT}/pad`,
      });
    }

    // 행사 설정 조회/변경 (QR 화면에서 사용)
    if (req.method === 'GET' && p === '/api/settings') {
      return send(res, 200, settings);
    }
    if (req.method === 'POST' && p === '/api/settings') {
      if (!isAdmin(req, url)) return send(res, 401, { error: 'PIN이 필요합니다' });
      const body = JSON.parse((await readBody(req)) || '{}');
      // 보낸 항목만 바꿈 (Wi-Fi 폼과 승인 모드 스위치가 서로 덮어쓰지 않도록)
      const has = (k) => Object.prototype.hasOwnProperty.call(body, k);
      if (has('ssid')) settings.ssid = cleanStr(body.ssid, 64);
      if (has('password')) settings.password = cleanStr(body.password, 64);
      if (has('security')) settings.security = SECURITY.includes(body.security) ? body.security : 'WPA';
      if (has('title')) settings.title = cleanStr(body.title, 80);
      if (has('host')) settings.host = cleanStr(body.host, 100).replace(/^https?:\/\//, '').replace(/\/.*$/, '');
      const before = settings.moderation && settings.autoApproveSec > 0;
      if (has('moderation')) settings.moderation = body.moderation === true;
      if (has('autoApproveSec')) settings.autoApproveSec = Math.max(0, Math.min(3600, Math.round(Number(body.autoApproveSec) || 0)));
      if (!before && settings.moderation && settings.autoApproveSec > 0) settings.autoSince = Date.now();
      fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 1));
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
  console.log(` 저장 위치: ${SIG_DIR}`);
  console.log(` 현재 저장된 방명록: ${entries.length}개`);
  if (ADMIN_PIN) console.log(' 관리자 PIN 보호: 켜짐');
  if (settings.moderation) console.log(` 승인 후 송출 모드: 켜짐${settings.autoApproveSec ? ` (${settings.autoApproveSec}초 후 자동 송출)` : ''}`);
  rescheduleAll();
  console.log(line);
});
