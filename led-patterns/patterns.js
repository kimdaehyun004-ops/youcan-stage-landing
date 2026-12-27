// LED 패턴 엔진: 모든 움직임이 u(0→1)의 정수배로 돌아가므로 끝과 처음이 이어진다.
// 각 패턴은 (c, o) => void, o = {W,H,m,u,b,p,L}  b=박자, p=박자 펄스(1→0), L=루프 박자 수
(() => {
const T = Math.PI * 2, { sin, cos, abs, floor, min, max, exp, PI, pow } = Math;
const fr = x => x - floor(x), h = n => fr(sin(n * 127.1 + 11.7) * 43758.5453);
const cl = (x, a = 0, b = 1) => min(b, max(a, x)), sm = x => (x = cl(x), x * x * (3 - 2 * x));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const rgb = (a, al = 1) => `rgba(${a[0] | 0},${a[1] | 0},${a[2] | 0},${al})`;
const hex = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
const cache = {};
function sprite(col) {
  if (cache[col]) return cache[col];
  const s = document.createElement('canvas'); s.width = s.height = 128;
  const x = s.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64), k = hex(col);
  [[0, 1], [.12, .75], [.3, .3], [.6, .07], [1, 0]].forEach(([p, a]) => g.addColorStop(p, rgb(k, a)));
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); return cache[col] = s;
}
const glow = (c, x, y, r, col, a = 1) => { if (a <= .004) return; c.globalAlpha = min(1, a); c.drawImage(sprite(col), x - r, y - r, r * 2, r * 2); c.globalAlpha = 1; };
const bg = (c, o, ...cs) => { const g = c.createLinearGradient(0, 0, 0, o.H); cs.forEach((k, i) => g.addColorStop(i / (cs.length - 1 || 1), k)); c.fillStyle = g; c.fillRect(0, 0, o.W, o.H); };
const poly = (c, pts, f) => { c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); c.fillStyle = f; c.fill(); };
const disc = (c, x, y, r, f) => { c.beginPath(); c.arc(x, y, max(0, r), 0, T); c.fillStyle = f; c.fill(); };
const add = (c, f) => { c.save(); c.globalCompositeOperation = 'lighter'; f(); c.restore(); };
const petal = (c, x, y, s, a, sq, f, al = 1) => { c.save(); c.translate(x, y); c.rotate(a); c.scale(1, sq); c.globalAlpha = al; c.beginPath(); c.moveTo(0, -s); c.bezierCurveTo(s, -s * .7, s * .8, s * .6, 0, s); c.bezierCurveTo(-s * .8, s * .6, -s, -s * .7, 0, -s); c.fillStyle = f; c.fill(); c.restore(); };
const beam = (c, x, y, a, len, w, col, al) => { const k = hex(col), g = c.createRadialGradient(x, y, 0, x, y, len); g.addColorStop(0, rgb(k, al)); g.addColorStop(1, rgb(k, 0)); poly(c, [[x, y], [x + cos(a - w) * len, y + sin(a - w) * len], [x + cos(a + w) * len, y + sin(a + w) * len]], g); };
const P = {};

P.rays = (c, o) => {
  const { W, H, m, u, p, b } = o, x = W / 2, y = H * 1.02, R = Math.hypot(W, H);
  bg(c, o, '#040a2e', '#0d2a8c', '#1c49c9');
  const n = 28, cols = ['#ffd34d', '#163bb0', '#ffffff', '#0b2478'];
  for (let i = 0; i < n; i++) { const a = i / n * T + u * T / 7 * 2; const g = c.createRadialGradient(x, y, 0, x, y, R), k = hex(cols[i % 4]), al = i % 2 ? .5 : .62 + p * .25; g.addColorStop(0, rgb(k, al)); g.addColorStop(.85, rgb(k, al * .12)); poly(c, [[x, y], [x + cos(a) * R, y + sin(a) * R], [x + cos(a + T / n * .62) * R, y + sin(a + T / n * .62) * R]], g); }
  add(c, () => {
    for (let i = 0; i < 4; i++) { const q = fr(b / 4 + i / 4); c.beginPath(); c.arc(x, y, q * R, 0, T); c.strokeStyle = rgb([255, 236, 170], (1 - q) * .8); c.lineWidth = m * .012 * (1 + q * 2); c.stroke(); }
    for (let i = 0; i < 130; i++) { const q = fr(h(i) + u * (1 + i % 3)), a = -PI * (.04 + .92 * h(i + 500)), r = q * R * .95; glow(c, x + cos(a) * r, y + sin(a) * r, m * (.006 + .02 * h(i + 9)) * (1 + q), i % 3 ? '#ffe9a0' : '#8fc0ff', sin(q * PI)); }
    glow(c, x, y, m * (.75 + p * .12), '#ffd34d', .85);
  });
};
P.popburst = (c, o) => {
  const { W, H, m, b, p, u } = o, R = Math.hypot(W, H) / 2, cols = ['#e3122d', '#ffd400', '#ff5fa2', '#fff6e0'];
  c.fillStyle = cols[0]; c.fillRect(0, 0, W, H);
  c.save(); c.translate(W / 2, H / 2);
  const z = b / 2, N = 11;
  for (let j = 0; j < N; j++) { const k = N - 1 - j + fr(z), id = floor(z) - (N - 1 - j), r = m * .035 * pow(1.52, k); if (r > R * 3.4) continue;
    c.save(); c.rotate(id * .21 * 0 + sin(u * T) * .25 + (((id % 2) + 2) % 2) * .13); const pts = []; for (let i = 0; i < 32; i++) { const rr = i % 2 ? r * .62 : r * (1 + .16 * h(i * 3)); pts.push([cos(i / 32 * T) * rr, sin(i / 32 * T) * rr]); }
    poly(c, pts, cols[((id % 4) + 4) % 4]); c.lineWidth = r * .022; c.strokeStyle = '#16060a'; c.lineJoin = 'miter'; c.stroke(); c.restore(); }
  c.restore();
  const s = m / 26; c.fillStyle = 'rgba(22,6,10,.88)'; c.beginPath();
  for (let y = 0, r = 0; y < H + s; y += s * .87, r++) for (let x = (r % 2) * s / 2; x < W + s; x += s) { const d = Math.hypot((x - W / 2) / W, (y - H / 2) / H) * 2, q = cl((d - .78 - p * .06) * 1.1) * s * .62; if (q > .6) { c.moveTo(x + q, y); c.arc(x, y, q, 0, T); } }
  c.fill();
};
P.apt = (c, o) => {
  const { W, H, m, b, p, L, u } = o; bg(c, o, '#25051f', '#8c0f43', '#ff5c7a');
  glow(c, W * .5, H * .95, m * 1.1, '#ffb3a1', .55 + p * .2);
  const s = m / 13, n = Math.ceil(W / s / 6) + 1, x0 = (W - n * 6 * s) / 2, rows = floor(H / s) + 1, lit = ['#fff1d0', '#ff86a8', '#ffd05e', '#ffffff'];
  for (let t = 0; t < n; t++) { const ht = floor(rows * (.62 + .34 * h(t + 3))), X = x0 + t * 6 * s + s * .25, bw = 5.5 * s, Y = H - ht * s;
    c.fillStyle = t % 2 ? '#3a0a2b' : '#4b0d33'; c.fillRect(X, Y, bw, H); c.fillStyle = '#ff7c98'; c.fillRect(X, Y - s * .1, bw, s * .1); c.fillStyle = '#2a0620'; c.fillRect(X + bw * .38, Y - s * .55, bw * .24, s * .45);
    for (let k = 0; k < 5; k++) { const i0 = floor(b) % L, f = fr(b), id = t * 5 + k, v = q => .25 + .75 * h(id * 7.3 + q * 3.1), lev = (v(i0) + (v((i0 + 1) % L) - v(i0)) * sm(f * 1.6 - .6)) * ht;
      for (let r = 0; r < ht; r++) { const on = cl(lev - r), wx = X + s * .25 + k * s * 1.02, wy = H - (r + 1) * s + s * .2, w = s * .72, hh = s * .62;
        c.fillStyle = '#1d0417'; c.fillRect(wx, wy, w, hh); if (on > 0) { c.globalAlpha = on * (.72 + .28 * p); c.fillStyle = lit[floor(h(id * 13 + r * 5) * 4)]; c.fillRect(wx, wy, w, hh); c.fillStyle = 'rgba(60,5,40,.55)'; c.fillRect(wx + w * .47, wy, w * .06, hh); c.fillRect(wx, wy + hh * .72, w, hh * .06); c.globalAlpha = 1; } } } }
  add(c, () => { for (let i = 0; i < 40; i++) { const q = fr(h(i) + u * (1 + i % 2)); glow(c, W * h(i + 70), H * (1 - q), m * (.01 + .03 * h(i + 30)), '#ff9fb8', sin(q * PI) * .6); } });
};
P.silk = (c, o) => {
  const { W, H, m, u } = o; bg(c, o, '#03040f', '#0a1436', '#1a1440');
  add(c, () => { const R = [['#5f86ff', .36, .2, 1], ['#f3d3a2', .52, .16, 2], ['#a98bff', .66, .2, 1]];
    R.forEach(([col, y0, amp, k], r) => { const kk = hex(col); for (let i = 0; i < 54; i++) { const q = i / 53; c.beginPath(); for (let j = 0; j <= 70; j++) { const x = j / 70; const y = y0 + amp * sin(T * (x * .8 + k * u + r * .31)) * (.35 + .65 * q) + .1 * sin(T * (x * 1.7 - u + q * .35 + r * .2)) + (q - .5) * .2 * sin(T * (x * .6 + u * k + r * .4)); j ? c.lineTo(x * W, y * H) : c.moveTo(0, y * H); }
      c.strokeStyle = rgb(kk, .06 + .3 * pow(q, 3)); c.lineWidth = m * .003; c.stroke(); } });
    for (let i = 0; i < 46; i++) { const q = fr(h(i) + u); glow(c, W * fr(h(i + 90) + .03 * sin(T * (u + h(i)))), H * q, m * (.015 + .07 * h(i + 20)), i % 3 ? '#ffe3b8' : '#b9c8ff', sin(q * PI) * (.12 + .28 * h(i + 41))); } });
};
P.floor = (c, o) => {
  const { W, H, m, b, p, L } = o, hy = H * .5; bg(c, o, '#12001f', '#3a0759', '#12001f');
  const cols = ['#ffc21f', '#ff2f7e', '#8f3bff', '#ff7a1a'];
  c.save(); c.beginPath(); c.rect(0, 0, W, hy); c.clip();
  for (let i = 13; i >= 0; i--) { const k = i + fr(b / 2), id = floor(b / 2) - i; disc(c, W / 2, hy, m * .09 * (k + .2), i > 12 ? '#24043a' : (((id % 2) + 2) % 2 ? cols[(((id % 8) + 8) % 8 - 1) / 2 | 0] : '#1c0330')); }
  c.fillStyle = 'rgba(18,0,31,.35)'; c.fillRect(0, 0, W, hy); c.restore();
  const N = 18, D = 9, pr = z => (H - hy) / (.18 + z) * .18 * 1.0;
  for (let r = D * 2; r >= 0; r--) { const z0 = r * .1, z1 = z0 + .1, y0 = hy + pr(z0), y1 = hy + pr(z1), s0 = pr(z0) / (H - hy), s1 = pr(z1) / (H - hy), wd = max(W, H) / 7;
    for (let i = -N; i < N; i++) { const st = floor(b) % L, v = h((i + 40) * 3.7 + r * 9.1 + (st % 8) * 21.3), on = v > .52, k = floor(v * 97) % 4;
      const pts = [[W / 2 + i * wd * s0, y0], [W / 2 + (i + .94) * wd * s0, y0], [W / 2 + (i + .94) * wd * s1, y1 + (y0 - y1) * .06], [W / 2 + i * wd * s1, y1 + (y0 - y1) * .06]];
      if (pts[1][0] < 0 && pts[2][0] < 0 || pts[0][0] > W && pts[3][0] > W) continue; c.globalAlpha = on ? (.5 + .5 * p) * (.35 + .65 * s0 ** .4) : .5; poly(c, pts, on ? cols[k] : '#2b0a45'); } }
  c.globalAlpha = 1; add(c, () => { glow(c, W / 2, hy, m * (.5 + .1 * p), '#ff8a3c', .8); for (let i = 0; i < 8; i++) beam(c, W * (i + .5) / 8, -m * .05, PI / 2 + sin(T * (o.u * 4 + i / 8)) * .5, H * .95, .055, cols[i % 4], .4); });
};
P.city = (c, o) => {
  const { W, H, m, u, p, b } = o, hz = H * .74, dawn = .5 - .5 * cos(T * u); bg(c, o, '#050624', '#2c1760', rgb(mix([150, 45, 110], [255, 120, 70], dawn)), '#0a0820');
  for (let i = 0; i < 90; i++) glow(c, W * h(i), H * .5 * h(i + 200), m * .006, '#ffffff', .3 + .5 * abs(sin(T * (u * 2 + h(i + 7)))));
  glow(c, W * .72, H * .3, m * .55, '#ff9f7a', .45); disc(c, W * .72, H * .3, m * .13, '#ffe6c9');
  [[.42, '#3b1c68', 1, 22], [.3, '#22104a', 1, 16], [.2, '#0c0726', 2, 11]].forEach(([ht, col, k, n], l) => { const bw = W / n;
    const off = fr(u * k) * W; for (let t = -1; t < 1; t++) for (let i = 0; i < n; i++) { const x = off + t * W + i * bw, hh = H * ht * (.35 + .65 * h(i + l * 50)); if (x > W || x + bw < 0) continue; c.fillStyle = col; c.fillRect(x, hz - hh, bw * 1.01, hh + 1); if (i % 4 == 1) c.fillRect(x + bw * .48, hz - hh - m * .05, bw * .04, m * .05);
      const s = m * .0105 * (1 + l * .3); for (let a = 0; a < floor(bw / s / 1.6) - 1; a++) for (let q = 1; q < hh / s / 2 - 1; q++) { const v = h(i * 31 + a * 7 + q * 13 + l * 99); if (v > .5) { c.globalAlpha = (.4 + .25 * l) * (.75 + .25 * sin(T * (u * 2 + v * 9))); c.fillStyle = v > .85 ? '#ff9ac4' : '#ffd38a'; c.fillRect(x + s + a * s * 1.6, hz - hh + q * s * 2, s * .8, s * 1.1); } } c.globalAlpha = 1; } });
  const g = c.createLinearGradient(0, hz, 0, H); g.addColorStop(0, '#2a1244'); g.addColorStop(1, '#05030f'); c.fillStyle = g; c.fillRect(0, hz, W, H);
  add(c, () => { for (let i = 0; i < 70; i++) { const q = fr(h(i) + u * (4 + i % 3) * (i % 2 ? 1 : -1)), y = hz + (H - hz) * pow(h(i + 60), 1.4), s = .3 + (y - hz) / (H - hz), x = (q * 1.4 - .2) * W, w = m * .35 * s; const k = hex(i % 2 ? '#ff4b5c' : '#ffe2a8'), gg = c.createLinearGradient(x - w, 0, x + w, 0); gg.addColorStop(0, rgb(k, 0)); gg.addColorStop(.5, rgb(k, .5 + .3 * p)); gg.addColorStop(1, rgb(k, 0)); c.fillStyle = gg; c.fillRect(x - w, y, w * 2, m * .006 * s); } });
};

P.doors = (c, o) => {
  const { W, H, m, b, u, p } = o; const cols = ['#123a6b', '#e88fae', '#2f7fb8', '#f7d9c4']; c.fillStyle = cols[0]; c.fillRect(0, 0, W, H);
  const cx = W / 2, cy = H * .56, z = b / 4, N = 7, arch = (w, hh, by) => { c.beginPath(); c.moveTo(cx - w, by); c.lineTo(cx - w, by - hh); c.arc(cx, by - hh, w, PI, 0); c.lineTo(cx + w, by); c.closePath(); };
  for (let j = N; j >= 0; j--) { const k = j + fr(z), id = floor(z) - j, r = m * .03 * pow(1.95, k), w = r, hh = r * 1.5, by = cy + r * 1.35, col = cols[(((id + 1) % 4) + 4) % 4]; if (r > W * 3) continue;
    c.save(); arch(w * 1.12, hh, by + r * .02); c.fillStyle = '#fff8ea'; c.fill(); arch(w * 1.05, hh, by); c.fillStyle = '#d9a441'; c.fill(); arch(w, hh, by); c.fillStyle = col; c.fill(); c.clip();
    const g = c.createRadialGradient(cx, cy, 0, cx, cy, r * 1.9); g.addColorStop(0, 'rgba(255,250,230,.75)'); g.addColorStop(1, 'rgba(255,250,230,0)'); c.fillStyle = g; c.fillRect(cx - w, by - hh - w, w * 2, hh + w); c.restore();
    const op = sm((k - 1.2) / 2.6), lw = w * cos(op * PI * .47), sk = r * .42 * sin(op * PI * .47); if (op < .995) [-1, 1].forEach(s => { c.save(); arch(w, hh, by); c.clip(); const X = cx + s * w, X2 = cx + s * (w - lw); const top = by - hh - w; poly(c, [[X, top], [X2, top + sk], [X2, by - sk * .3], [X, by]], cols[(((id + 2) % 4) + 4) % 4]); c.strokeStyle = '#fff8ea'; c.lineWidth = r * .03; c.stroke(); for (let q = 0; q < 2; q++) { const y0 = by - hh * (.95 - q * .5) , y1 = y0 + hh * .36; c.strokeRect(min(X - s * lw * .2, X - s * lw * .8), y0, lw * .6, y1 - y0); } disc(c, X2 + s * lw * .1, by - hh * .5, r * .045, '#ffd97a'); c.restore(); }); }
  add(c, () => { glow(c, cx, cy, m * (.25 + .05 * p), '#fff3d0', .9); for (let i = 0; i < 110; i++) { const q = fr(h(i) + u * (1 + i % 3)), a = h(i + 50) * T, r = pow(q, 2) * W * .7; glow(c, cx + cos(a) * r, cy + sin(a) * r, m * (.004 + .03 * q * h(i + 5)), '#eaf7ff', sin(q * PI)); } });
};
P.aegean = (c, o) => {
  const { W, H, m, u, b, p } = o; bg(c, o, '#19b5d8', '#7fe0e6', '#fff0c9'); const sx = W / 2, sy = H * .5;
  for (let i = 0; i < 32; i++) { const a = i / 32 * T + u * T / 16 * 2; poly(c, [[sx, sy], [sx + cos(a) * W * 1.2, sy + sin(a) * W * 1.2], [sx + cos(a + T / 64) * W * 1.2, sy + sin(a + T / 64) * W * 1.2]], 'rgba(255,255,255,.28)'); }
  disc(c, sx, sy, m * (.3 + .012 * p), '#ff8b3d'); disc(c, sx, sy, m * (.25 + .012 * p), '#ffc93c');
  const by = H * .7, s = m * .1; [-1, 1].forEach(d => { for (let i = 0; i < Math.ceil(W / 2 / s); i++) { const x = W / 2 + d * (m * .34 + i * s * 1.05), hh = s * (1.0 + i * .28 + h(i + d * 9) * 1.3); c.fillStyle = i % 2 ? '#ffffff' : '#e4f1fa'; c.fillRect(x - s * .54, by - hh, s * 1.08, hh + m * .1); if (i % 3 == 1) { c.beginPath(); c.arc(x, by - hh, s * .46, PI, 0); c.fillStyle = '#1556c0'; c.fill(); c.fillRect(x - s * .02, by - hh - s * .72, s * .04, s * .3); } c.fillStyle = i % 2 ? '#1556c0' : '#0d3b8c'; for (let q = 0; q < hh / s - .7; q++) { c.beginPath(); c.arc(x, by - hh + s * (.45 + q), s * .1, PI, 0); c.rect(x - s * .1, by - hh + s * (.45 + q), s * .2, s * .2); c.fill(); } } });
  ['#1e88d8', '#ffffff', '#1262b8', '#ffffff', '#0b3f8f', '#08306f'].forEach((col, i) => { const y = H * (.69 + i * .053), w = m * .16, d = (i % 2 ? 1 : 1) * (floor(i / 2) % 2 ? -1 : 1), off = fr(u * 8 * d) * w; c.fillStyle = col; c.beginPath(); c.moveTo(0, H); for (let x = -2 * w + off; x < W + w; x += w) { const yy = y + m * .012 * sin(T * (b / 2 + i * .13)); c.lineTo(x, yy); c.quadraticCurveTo(x + w / 2, yy + m * .06, x + w, yy); } c.lineTo(W, H); c.closePath(); c.fill(); });
  for (let i = 0; i < 46; i++) { const q = fr(h(i) + u * (1 + i % 2)); petal(c, W * fr(h(i + 40) + .04 * sin(T * (2 * u + h(i))) + 1), H * (q * 1.2 - .1), m * (.012 + .014 * h(i + 3)), T * (h(i) + u * 2), .35 + .65 * abs(cos(T * (u * 3 + h(i + 8)))), i % 3 ? '#e0218a' : '#ff6fb5'); }
};
P.mirrorball = (c, o) => {
  const { W, H, m, u, p, b } = o; bg(c, o, '#14043a', '#5a1a9c', '#c13a9b'); const x = W / 2, y = H * .4, R = m * .25, cs = ['#ffffff', '#ffc2ec', '#a7d4ff', '#ffe5a3'];
  add(c, () => { for (let r = -7; r <= 7; r++) for (let i = 0; i < 26; i++) { const a = T * (i / 26 + u + r * .037), z = cos(a); if (z < .08) continue; const k = 1 / (z + .3), X = x + sin(a) * W * .42 * k, Y = y + r * m * .1 * k; c.save(); c.translate(X, Y); c.rotate(sin(a) * r * .1); c.scale(1.2 * k ** .5, .75); glow(c, 0, 0, m * .045 * (1 + p * .25), cs[(i + r + 28) % 4], .55 * z + .15); c.restore(); }
    for (let i = 0; i < 12; i++) beam(c, x, y, T * (i / 12 + u / 1 * 1), W * .75, .05, cs[i % 4], .2 + p * .1); });
  c.fillStyle = '#d9ccff'; c.fillRect(x - m * .004, 0, m * .008, y - R); disc(c, x, y, R, '#1c0b3f');
  const n = 14, q = 34; for (let r = 0; r < n; r++) { const t0 = -PI / 2 + PI * r / n, t1 = t0 + PI / n * .9; for (let i = 0; i < q; i++) { const a0 = T * (i / q + u), a1 = a0 + T / q * .88; if (cos((a0 + a1) / 2) < 0) continue; const f = (t, a) => [x + R * cos(t) * sin(a), y + R * sin(t)]; const nz = cos((t0 + t1) / 2) * cos(a0), nx = cos(t0) * sin(a0), sp = pow(max(0, .55 * nz - .45 * nx - .6 * sin(t0)), 3), tw = pow(h(i * 5 + r * 17), 3) * (.4 + .6 * abs(sin(T * (u * 8 + h(i + r * 40))))), v = cl(.18 + .3 * nz + sp * .8 + tw * .8); poly(c, [f(t0, a0), f(t0, a1), f(t1, a1), f(t1, a0)], rgb(mix([60, 20, 120], h(i * 3 + r) > .6 ? [255, 205, 240] : [240, 245, 255], v))); } }
  add(c, () => { glow(c, x - R * .4, y - R * .45, R * (.7 + .2 * p), '#ffffff', .8); for (let i = 0; i < 9; i++) { const v = pow(abs(sin(T * (u * 4 + h(i)))), 6), a = h(i + 4) * T, d = R * h(i + 70), X = x + cos(a) * d, Y = y + sin(a) * d; glow(c, X, Y, R * .3 * v, '#ffffff', v); c.fillStyle = `rgba(255,255,255,${v})`; c.fillRect(X - R * .3 * v, Y - 1, R * .6 * v, 2); c.fillRect(X - 1, Y - R * .3 * v, 2, R * .6 * v); } });
};
const tree = (() => { const seg = [], tip = []; const go = (x, y, a, l, w, d) => { const X = x + cos(a) * l, Y = y + sin(a) * l; seg.push([x, y, X, Y, w]); if (d < 5) tip.push([X, Y, d]); if (!d) return; const n = d > 5 ? 3 : 2; for (let i = 0; i < n; i++) { const s = seg.length; go(X, Y, a + (i - (n - 1) / 2) * (.62 + .25 * h(s)) + (h(s + 9) - .5) * .3, l * (.72 + .14 * h(s + 3)), w * .66, d - 1); } }; go(0, 0, -PI / 2, .2, .034, 6); return { seg, tip }; })();
P.seasons = (c, o) => {
  const { W, H, m, u } = o, S = [['#ffd9e6', '#f28bb2', '#ffb7d0', '#ff8fb8'], ['#bdf0ff', '#2f9e8f', '#4cc26a', '#a6e05a'], ['#ffdf9e', '#c4482b', '#f0762b', '#d93a1f'], ['#c9d9f5', '#33508f', '#ffffff', '#dfeaff']].map(a => a.map(hex));
  const q = u * 4, i0 = floor(q) % 4, f = sm((fr(q) - .6) / .4), K = [0, 1, 2, 3].map(j => mix(S[i0][j], S[(i0 + 1) % 4][j], f)), wt = [0, 1, 2, 3].map(i => i == i0 ? 1 - f : i == (i0 + 1) % 4 ? f : 0);
  bg(c, o, rgb(mix(K[1], [10, 8, 40], .45)), rgb(K[1]), rgb(K[0])); glow(c, W / 2, H * .55, m * .9, '#ffffff', .4);
  c.fillStyle = rgb(mix(K[1], [20, 12, 30], .6)); c.beginPath(); c.moveTo(0, H); for (let i = 0; i <= 40; i++) c.lineTo(W * i / 40, H * .9 - sin(i / 40 * PI) * H * .05); c.lineTo(W, H); c.fill();
  const s = m * .84, X = W / 2, Y = H * .87; c.strokeStyle = '#2a1626'; c.lineCap = 'round'; const sw = (y) => sin(T * u * 4) * y * y * .02; tree.seg.forEach(([a, b1, d, e, w]) => { c.lineWidth = max(1, w * s); c.beginPath(); c.moveTo(X + (a + sw(b1)) * s, Y + b1 * s); c.lineTo(X + (d + sw(e)) * s, Y + e * s); c.stroke(); });
  const full = 1 - wt[3] * .72; tree.tip.forEach(([x, y, d], i) => { if (i % 2 && d > 3) return; const r = s * (.018 + .022 * h(i)) * full; disc(c, X + (x + sw(y) + .02 * (h(i + 5) - .5)) * s, Y + y * s, r, rgb(mix(K[2], K[3], h(i + 2)), .82)); });
  for (let i = 0; i < 170; i++) { const v = fr(h(i) + u * (3 + i % 4)), x = W * fr(h(i + 300) + .05 * sin(T * (u * 4 + h(i + 1))) + v * .15), y = H * (v * 1.15 - .08), z = m * (.007 + .013 * h(i + 77)), a = T * (h(i) + u * (i % 5 - 2) * 2), sq = .3 + .7 * abs(cos(T * (u * 6 + h(i + 4)))); if (wt[3] > .01) disc(c, x, y, z * .55, `rgba(255,255,255,${wt[3] * .95})`); if (wt[3] < .99) petal(c, x, y, z, a, sq, rgb(mix(K[2], K[3], h(i + 6))), 1 - wt[3]); }
};
P.marquee = (c, o) => {
  const { W, H, m, b, p, u } = o, x = W / 2, y = H * .9; c.fillStyle = '#2b0410'; c.fillRect(0, 0, W, H); const n = 22, R = Math.hypot(W, H);
  for (let i = 0; i < n; i++) { const a = -PI + (i + fr(u * 2) * 2) / n * T; poly(c, [[x, y], [x + cos(a) * R, y + sin(a) * R], [x + cos(a + T / n) * R, y + sin(a + T / n) * R]], i % 2 ? '#a30f2d' : '#4d0718'); }
  const v = c.createRadialGradient(x, y, m * .2, x, y, R * .9); v.addColorStop(0, 'rgba(255,170,70,.55)'); v.addColorStop(.5, 'rgba(60,0,20,.1)'); v.addColorStop(1, 'rgba(10,0,8,.85)'); c.fillStyle = v; c.fillRect(0, 0, W, H);
  for (let r = 0; r < 5; r++) { const rad = m * (.36 + r * .17) * (1 + .012 * p), k = 26 + r * 12, st = floor(b * 2); c.beginPath(); c.arc(x, y, rad, 0, T); c.lineWidth = m * .052; c.strokeStyle = '#1b0209'; c.stroke(); c.lineWidth = m * .044; c.strokeStyle = r % 2 ? '#d9a02c' : '#7a0c22'; c.stroke();
    for (let i = 0; i < k; i++) { const a = i / k * T, X = x + cos(a) * rad, Y = y + sin(a) * rad; if (Y > H + 20) continue; const on = ((i + (r % 2 ? st : -st)) % 4 + 4) % 4 < 2; disc(c, X, Y, m * .0125, on ? '#fff6d8' : '#8a5a20'); if (on) add(c, () => glow(c, X, Y, m * .05, '#ffc45a', .8)); } }
  add(c, () => { [-1, 1].forEach(s => { for (let i = 0; i < 3; i++) beam(c, x + s * W * (.5 - i * .12), H * 1.02, -PI / 2 - s * (.35 + .3 * sin(T * (u * 2 + i / 5))), H * 1.25, .07, '#ffe9bd', .5); }); glow(c, x, y, m * (.45 + .1 * p), '#ffd27a', .8); for (let i = 0; i < 90; i++) { const q = fr(h(i) + u * (1 + i % 3)); glow(c, W * h(i + 60), H * (1 - q), m * .012 * (1 + h(i)), '#ffdf94', sin(q * PI) * .9); } });
};
P.lanterns = (c, o) => {
  const { W, H, m, u } = o, hz = H * .46; bg(c, o, '#03121f', '#0c3b4d', '#0a2a3c', '#020b14'); glow(c, W / 2, hz, m * .95, '#e8a87c', .5);
  for (let i = 0; i < 130; i++) glow(c, W * h(i), hz * h(i + 400), m * (.003 + .007 * h(i + 2)), '#ffffff', .2 + .7 * pow(abs(sin(T * (u * 2 + h(i + 9)))), 2));
  c.fillStyle = '#05202e'; c.beginPath(); c.moveTo(0, hz); for (let i = 0; i <= 60; i++) c.lineTo(W * i / 60, hz - H * (.03 + .05 * abs(sin(i * .31)) + .02 * sin(i * .9))); c.lineTo(W, hz); c.fill();
  add(c, () => { const L = []; for (let i = 0; i < 76; i++) { const z = fr(h(i) + u); L.push([z, i]); } L.sort((a, b) => a[0] - b[0]).forEach(([z, i]) => { const s = pow(z, 1.7), a = sin(z * PI) ** .5, x = W / 2 + (h(i + 33) - .5) * W * (.5 + 2.2 * s) + m * .02 * sin(T * (u * 3 + h(i))), y = hz + (H * 1.08 - hz) * s, r = m * (.008 + .05 * s), fl = .85 + .15 * sin(T * (u * 12 + h(i + 6)));
      glow(c, x, y, r * 4, '#ff9d4d', .55 * a * fl); glow(c, x, y - r * .2, r * 1.6, '#ffe6b0', a * fl); for (let q = 1; q < 6; q++) { c.globalAlpha = a * .32 / q; c.fillStyle = '#ffb870'; const w = r * (1.5 - q * .15) * (1 + .3 * sin(T * (u * 8 + q * .2 + h(i)))); c.fillRect(x - w / 2, y + r * (1 + q * .7), w, r * .16); } c.globalAlpha = 1; });
    for (let i = 0; i < 26; i++) { const q = fr(h(i + 800) + u), x = W * fr(h(i + 820) + .03 * sin(T * (u + h(i)))); glow(c, x, hz * (1.05 - q * 1.15), m * .03 * (1.2 - q * .7), '#ffb463', sin(q * PI) * .85); } });
};

P.strings = (c, o) => {
  const { W, H, m, u, b, p } = o; bg(c, o, '#3a0a24', '#8f2f55', '#f0a9a6'); glow(c, W * .5, H * .85, m * 1.1, '#ffe1cf', .6);
  for (let g = 0; g < 2; g++) for (let i = 0; i < 5; i++) { for (let e = 0; e < 3; e++) { c.beginPath(); for (let j = 0; j <= 120; j++) { const x = j / 120, env = sin(x * PI), y = H * (.32 + g * .3 + (i - 2) * .042 * (1 + .5 * sin(T * (x + u + g * .5)))) + H * .1 * sin(T * (x * .9 + u * (g ? -1 : 1) + g * .4)) + env * m * .012 * (e - 1) * sin(T * x * (4 + i)) * cos(T * (b + i * .2)) * (.4 + p); j ? c.lineTo(x * W, y) : c.moveTo(0, y); } c.strokeStyle = e == 1 ? 'rgba(255,232,205,.95)' : 'rgba(255,190,170,.4)'; c.lineWidth = m * (e == 1 ? .0035 : .002); c.stroke(); } }
  for (let i = 0; i < 64; i++) { const q = fr(h(i) + u * (1 + i % 2)), z = h(i + 3), s = m * (.012 + .035 * z * z); petal(c, W * (fr(h(i + 100) + q * .3 + .04 * sin(T * (u * 2 + h(i)))) * 1.1 - .05), H * (q * 1.2 - .1), s, T * (h(i) + u * (i % 3 - 1 || 1)), .3 + .7 * abs(cos(T * (u * 2 + h(i + 5)))), i % 3 ? (i % 2 ? '#ff9fb2' : '#e6486f') : '#ffe3df', .9); }
};
P.rainlight = (c, o) => {
  const { W, H, m, u } = o; bg(c, o, '#070b18', '#121c33', '#1c2740'); const gy = H * .83, lx = W * .7, ly = H * .24;
  c.fillStyle = '#0a1120'; for (let i = 0; i < 16; i++) { const w = W / 14; c.fillRect(i * w - w * .3, gy - H * (.18 + .3 * h(i + 5)), w * 1.02, H); }
  for (let i = 0; i < 34; i++) glow(c, W * h(i + 10), gy - H * .32 * h(i + 61), m * (.02 + .05 * h(i)), i % 3 ? '#ffb878' : '#7fa6e8', .2 + .1 * sin(T * (u + h(i))));
  const g = c.createLinearGradient(0, gy, 0, H); g.addColorStop(0, '#18233b'); g.addColorStop(1, '#070a14'); c.fillStyle = g; c.fillRect(0, gy, W, H);
  const br = .9 + .1 * sin(T * u * 2);
  add(c, () => { const k = c.createLinearGradient(0, ly, 0, gy); k.addColorStop(0, `rgba(255,196,120,${.62 * br})`); k.addColorStop(1, 'rgba(255,176,96,.1)'); poly(c, [[lx - m * .02, ly], [lx + m * .02, ly], [lx + m * .42, gy], [lx - m * .42, gy]], k); c.save(); c.translate(lx, gy + H * .035); c.scale(1, .14); glow(c, 0, 0, m * .7, '#ffbe78', .85 * br); c.restore(); });
  c.fillStyle = '#03060d'; c.fillRect(lx - m * .15, ly - m * .03, m * .012, gy - ly + m * .05); c.fillRect(lx - m * .15, ly - m * .035, m * .16, m * .01); poly(c, [[lx - m * .045, ly], [lx + m * .045, ly], [lx + m * .018, ly - m * .035], [lx - m * .018, ly - m * .035]], '#03060d');
  const bx = lx + m * .06, by = gy; c.fillRect(bx - m * .1, by - m * .075, m * .22, m * .012); c.fillRect(bx - m * .1, by - m * .13, m * .22, m * .01); c.fillRect(bx - m * .1, by - m * .105, m * .22, m * .01); [-.085, .095].forEach(d => c.fillRect(bx + m * d, by - m * .13, m * .01, m * .145));
  add(c, () => { glow(c, lx, ly, m * .3, '#ffcf8f', br); c.lineCap = 'round'; for (let i = 0; i < 260; i++) { const q = fr(h(i) + u * (7 + i % 5)), x = W * h(i + 700), y = H * (q * 1.2 - .1), d = abs(x - lx) / (m * (.02 + .4 * cl((y - ly) / (gy - ly)))), l = y > ly && d < 1 ? .75 : .16; c.strokeStyle = l > .5 ? `rgba(255,214,160,${l})` : `rgba(160,190,240,${l})`; c.lineWidth = m * .002; c.beginPath(); c.moveTo(x, y); c.lineTo(x - m * .003, y + m * .05); c.stroke(); }
    for (let i = 0; i < 26; i++) { const q = fr(h(i) + u * 6), x = W * h(i + 44), y = gy + (H - gy) * (.15 + .8 * h(i + 81)); c.beginPath(); c.ellipse(x, y, m * .05 * q, m * .012 * q, 0, 0, T); c.strokeStyle = `rgba(200,215,255,${(1 - q) * .5})`; c.stroke(); } });
};
P.shards = (c, o) => {
  const { W, H, m, b, p, u } = o, x = W / 2, y = H / 2, R = Math.hypot(W, H) * .56; c.fillStyle = '#080103'; c.fillRect(0, 0, W, H); glow(c, x, y, m * (.7 + .15 * p), '#ff1238', .9);
  const nr = 8, ns = 26, V = (r, s) => { s = ((s % ns) + ns) % ns; const k = r == 0 ? .05 : pow(r / nr, 1.35) + (h(r * 41 + s * 7) - .5) * .09, a = (s + (r % 2) * .5 + (h(r * 13 + s * 3) - .5) * .7) / ns * T + sin(T * u) * .12; return [cos(a) * k * R, sin(a) * k * R]; };
  for (let r = 0; r < nr; r++) for (let s = 0; s < ns; s++) for (let k = 0; k < 2; k++) { const A = r % 2 ? (k ? [V(r, s), V(r + 1, s + 1), V(r, s + 1)] : [V(r, s), V(r + 1, s), V(r + 1, s + 1)]) : (k ? [V(r, s), V(r + 1, s), V(r, s + 1)] : [V(r, s + 1), V(r + 1, s), V(r + 1, s + 1)]); const cx = (A[0][0] + A[1][0] + A[2][0]) / 3, cy = (A[0][1] + A[1][1] + A[2][1]) / 3, id = r * 60 + s * 2 + k, w = pow(max(0, cos(PI * (fr(b / 4) * 1.4 - .1 - r / nr) * 1.6)), 6), hit = w * (.5 + .5 * h(id)), sh = .9 - .1 * hit, off = 1 + .1 * hit + .02 * p; const pts = A.map(([X, Y]) => [x + cx * off + (X - cx) * sh, y + cy * off + (Y - cy) * sh]); const base = mix([22, 2, 8], [120, 4, 26], h(id + 5)); poly(c, pts, rgb(mix(base, h(id + 9) > .85 ? [255, 235, 230] : [255, 30, 60], hit))); }
  add(c, () => glow(c, x, y, m * (.22 + .1 * p), '#ff8a90', .9));
};
P.snowlights = (c, o) => {
  const { W, H, m, u, b, p } = o; bg(c, o, '#1b2a6b', '#5d6fc2', '#f5b8c4'); glow(c, W * .25, H * .3, m * .5, '#fff2d8', .5); disc(c, W * .25, H * .3, m * .07, '#fff6e2');
  const pine = (x, y, s, f, sn) => { for (let i = 0; i < 4; i++) { const w = s * (.22 + i * .1), t = y - s * (1.1 - i * .25); poly(c, [[x, t], [x + w, t + s * .38], [x - w, t + s * .38]], f); poly(c, [[x, t], [x + w * .5, t + s * .19], [x + w * .15, t + s * .15], [x - w * .1, t + s * .21], [x - w * .5, t + s * .19]], sn); } };
  const hill = (y, a, k, f) => { c.fillStyle = f; c.beginPath(); c.moveTo(0, H); for (let i = 0; i <= 60; i++) c.lineTo(W * i / 60, H * (y + a * sin(i / 60 * T * k + k))); c.lineTo(W, H); c.fill(); }, hy = (x, y, a, k) => H * (y + a * sin(x * T * k + k));
  hill(.66, .05, 1.2, '#8c9be0'); for (let i = 0; i < 20; i++) { const x = (i + h(i) * .6) / 20; pine(W * x, hy(x, .67, .05, 1.2), m * (.12 + .06 * h(i + 3)), '#3d4fa0', '#c5cff7'); }
  hill(.78, .04, .8, '#d5dcfa'); [.06, .15, .86, .95, .36].forEach((x, i) => pine(W * x, hy(x, .8, .04, .8), m * (.26 + .05 * (i % 3)), '#1f3b6e', '#ffffff'));
  const X = W * .68, Y = hy(.68, .81, .04, .8), s = m * .2; c.fillStyle = '#7b3a2c'; c.fillRect(X - s * .7, Y - s * .7, s * 1.4, s * .75); c.strokeStyle = '#5c281f'; c.lineWidth = s * .02; for (let i = 1; i < 6; i++) { c.beginPath(); c.moveTo(X - s * .7, Y - s * .7 + i * s * .125); c.lineTo(X + s * .7, Y - s * .7 + i * s * .125); c.stroke(); } c.fillStyle = '#5c281f'; c.fillRect(X + s * .35, Y - s * 1.35, s * .18, s * .5); poly(c, [[X - s * .9, Y - s * .66], [X, Y - s * 1.3], [X + s * .9, Y - s * .66]], '#ffffff'); c.fillStyle = '#ffd36b'; [-.48, .2].forEach(d => c.fillRect(X + s * d, Y - s * .52, s * .28, s * .26)); c.fillStyle = '#c43b3b'; c.fillRect(X - s * .14, Y - s * .48, s * .26, s * .53); add(c, () => glow(c, X, Y - s * .4, s * 1.1, '#ffb64f', .45));
  hill(.92, .025, 1, '#ffffff');
  const cs = ['#ffd45e', '#ff6b6b', '#7be0c3', '#ffffff']; for (let r = 0; r < 2; r++) { const n = 3, seg = W / n; for (let k = -1; k <= n; k++) { const x0 = (k + r * .5) * seg, y0 = H * (.02 + r * .07); c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(x0 + seg / 2, y0 + H * .24, x0 + seg, y0); c.strokeStyle = '#1a2250'; c.lineWidth = m * .004; c.stroke(); for (let i = 0; i <= 10; i++) { const t = i / 10, X1 = x0 + seg * t, Y1 = y0 + H * .48 * t * (1 - t) + m * .012, on = (i + floor(b)) % 2; disc(c, X1, Y1, m * .011, cs[i % 4]); add(c, () => glow(c, X1, Y1, m * (on ? .06 + .02 * p : .035), cs[i % 4], on ? .9 : .35)); } } }
  for (let i = 0; i < 240; i++) { const z = h(i + 5), q = fr(h(i) + u * (1 + floor(z * 3))); disc(c, W * fr(h(i + 900) + .03 * sin(T * (u * 2 + h(i + 2)))), H * (q * 1.06 - .03), m * (.002 + .008 * z * z), `rgba(255,255,255,${.5 + .5 * z})`); }
};
P.nightflight = (c, o) => {
  const { W, H, m, u, p } = o, x = W / 2, y = H * .46; bg(c, o, '#030522', '#141c66', '#4a3aa8', '#1b1550'); glow(c, x, H * .3, m * .85, '#ffeec2', .45); 
  add(c, () => { for (let i = 0; i < 240; i++) { const q = fr(h(i) + u * (2 + i % 3)), a = h(i + 40) * T, k = r => (.03 + pow(r, 2.4)) * W * .75, r0 = k(q), r1 = k(max(0, q - .035)); c.strokeStyle = rgb(i % 4 ? [220, 230, 255] : [255, 214, 140], q * (.7 + .3 * p)); c.lineWidth = m * .0045 * q; c.beginPath(); c.moveTo(x + cos(a) * r0, y + sin(a) * r0); c.lineTo(x + cos(a) * r1, y + sin(a) * r1); c.stroke(); } });
  disc(c, x, H * .3, m * .17, '#fff4d6'); [[.05, -.04, .03], [-.06, .03, .045], [.03, .07, .022]].forEach(([a, b, r]) => disc(c, x + m * a, H * .3 + m * b, m * r, '#f0dcae'));
  const L = []; for (let i = 0; i < 30; i++) L.push([fr(i / 30 + u * 2), i]);
  L.sort((a, b) => a[0] - b[0]).forEach(([q, i]) => { const s = pow(q, 2.4), X = x + (h(i + 90) - .5) * W * (1.3 + 3 * s), Y = H * .7 + s * H * .75, r = m * (.045 + .3 * s), a = min(1, q * 5) * (1 - sm((q - .8) / .2)), top = mix([140, 135, 225], [235, 232, 255], q), low = mix([52, 44, 130], [96, 84, 190], q);
    c.save(); c.globalAlpha = a; const g = c.createLinearGradient(0, Y - r * 1.3, 0, Y + r * .7); g.addColorStop(0, rgb(top)); g.addColorStop(1, rgb(low, .0)); c.fillStyle = g; c.beginPath(); [[-1.9, .1, .55], [-1.1, -.15, .8], [-.1, -.35, 1], [.95, -.1, .78], [1.8, .12, .5]].forEach(([dx, dy, k], j) => { const R = r * k * (.9 + .25 * h(i * 5 + j)); c.moveTo(X + dx * r + R, Y + dy * r); c.arc(X + dx * r, Y + dy * r, R, 0, T); }); c.fill(); c.restore(); });
};

P.chevrons = (c, o) => {
  const { W, H, m, b, p } = o, cols = ['#ff1f6b', '#0b0b12', '#c8ff1a', '#0b0b12']; c.fillStyle = '#0b0b12'; c.fillRect(0, 0, W, H); const w = m * .17, n = Math.ceil(W / 2 / w) + 5;
  [-1, 1].forEach(s => { c.save(); c.beginPath(); c.rect(s < 0 ? 0 : W / 2, 0, W / 2, H); c.clip(); for (let i = -5; i < n; i++) { const k = i + fr(b), id = ((i - floor(b)) % 4 + 4) % 4, x = W / 2 + s * k * w, d = m * .42 * s; if (id % 2) continue; c.globalAlpha = .55 + .45 * cl(k / 4 + p * .5); poly(c, [[x - d, 0], [x + s * w * .86 - d, 0], [x + s * w * .86, H / 2], [x + s * w * .86 - d, H], [x - d, H], [x, H / 2]], cols[id]); } c.restore(); });
  c.globalAlpha = 1; add(c, () => { glow(c, W / 2, H / 2, m * (.35 + .2 * p), '#ffffff', .55 * p + .2); for (let i = 0; i < 30; i++) { const s = i % 2 ? 1 : -1, q = fr(h(i) + o.u * (4 + i % 4)), y = H * h(i + 20), x = W / 2 + s * q * W * .6; c.fillStyle = `rgba(255,255,255,${.7 * sin(q * PI)})`; c.fillRect(x, y, s * m * .2 * q, m * .004); } });
};
P.eclipse = (c, o) => {
  const { W, H, m, u } = o, x = W / 2, y = H * .44, R = m * .26; bg(c, o, '#010409', '#04141f', '#0b3a45'); for (let i = 0; i < 170; i++) glow(c, W * h(i), H * h(i + 210), m * (.003 + .007 * h(i + 3)), '#ffffff', .25 + .6 * pow(abs(sin(T * (u * 2 + h(i + 8)))), 2));
  add(c, () => { glow(c, x, y, R * 3.6, '#2fb8b0', .5); glow(c, x, y, R * 2.3, '#ffd9a0', .9); for (let i = 0; i < 220; i++) { const a = i / 220 * T, l = R * (1.25 + .5 * sin(a * 3 + T * u) * sin(a * 5 - T * u) + .55 * h(i) * (.6 + .4 * sin(T * (u * 2 + h(i + 5))))); const g = c.createRadialGradient(x, y, R * .95, x, y, R + l); g.addColorStop(0, 'rgba(255,236,200,.36)'); g.addColorStop(1, 'rgba(90,220,210,0)'); poly(c, [[x + cos(a - .012) * R * .95, y + sin(a - .012) * R * .95], [x + cos(a) * (R + l), y + sin(a) * (R + l)], [x + cos(a + .012) * R * .95, y + sin(a + .012) * R * .95]], g); } });
  disc(c, x, y, R, '#010307'); c.beginPath(); c.arc(x, y, R, 0, T); c.lineWidth = m * .006; c.strokeStyle = '#fff3d6'; c.stroke();
  const a = -.7 + .25 * sin(T * u), X = x + cos(a) * R, Y = y + sin(a) * R; add(c, () => { glow(c, X, Y, m * .3, '#ffffff', 1); glow(c, X, Y, m * .6, '#ffd9a0', .5); });
  const er = max(W, H) * 1.6; disc(c, x, H * .9 + er, er, '#02080d'); c.beginPath(); c.arc(x, H * .9 + er, er, 0, T); c.strokeStyle = 'rgba(120,235,225,.8)'; c.lineWidth = m * .004; c.stroke();
};
P.split = (c, o) => {
  const { W, H, m, b, p, u } = o; c.fillStyle = '#08110f'; c.fillRect(0, 0, W, H); const gap = m * (.02 + .16 * pow(.5 - .5 * cos(T * b / 8), 2)), sl = H * .28;
  [-1, 1].forEach(s => { c.save(); const e = W / 2 + s * gap, far = s < 0 ? -m : W + m; c.beginPath(); c.moveTo(e + sl / 2, 0); c.lineTo(e - sl / 2, H); c.lineTo(far, H); c.lineTo(far, 0); c.clip(); c.fillStyle = s < 0 ? '#ff5a1f' : '#00a79b'; c.fillRect(0, 0, W, H); const w = m * .125, st = m * .3; for (let i = 0; i < Math.ceil(W / w) + 6; i++) { const k = 1 + i % 3, sp = s * (i % 2 ? 1 : -1); for (let j = -2; j < H / st + 2; j++) { const y = (j + fr(sp * u * 4 * k)) * st, x = i * w - sl / 2 - (y / H) * sl + sl, l = st * (.35 + .35 * h(i + 3)); poly(c, [[x, y], [x + w * .72, y - w * .2], [x + w * .72 - l / H * sl, y + l - w * .2], [x - l / H * sl, y + l]], (s < 0 ? ['#ffd23f', '#c4261d', '#fff1d6'] : ['#0b4f5c', '#7df0c8', '#f3ffe9'])[(i * 2) % 3]); } } c.restore(); });
  add(c, () => { c.beginPath(); c.moveTo(W / 2 + sl / 2, -9); c.lineTo(W / 2 - sl / 2, H + 9); c.lineCap = 'round'; [[.05, .12], [.02, .3], [.006, 1]].forEach(([w, a]) => { c.lineWidth = m * w * (1 + p * .8); c.strokeStyle = `rgba(255,246,214,${a})`; c.stroke(); }); });
};
P.tears = (c, o) => {
  const { W, H, m, b, p, u, L } = o; bg(c, o, '#00030f', '#04206b', '#0a4fd1'); const gy = H * .78;
  add(c, () => { for (let i = 0; i < 230; i++) { const z = h(i + 3), q = fr(h(i) + u * (5 + i % 6)), x = W * h(i + 50), y = q * gy * 1.12 - m * .1, l = m * (.08 + .3 * z), w = m * (.0015 + .006 * z * z); const g = c.createLinearGradient(0, y - l, 0, y); g.addColorStop(0, 'rgba(70,150,255,0)'); g.addColorStop(1, z > .7 ? 'rgba(255,255,255,.95)' : 'rgba(120,200,255,.7)'); c.fillStyle = g; c.fillRect(x - w / 2, y - l, w, l); if (z > .6) glow(c, x, y, w * 5, '#cfeaff', .9); }
    const n = 72, mid = H * .42; for (let i = 0; i < n; i++) { const d = abs(i - (n - 1) / 2) / (n / 2), v = q => h(floor(d * 36) * 5.3 + (q % L) * 7.7), f = fr(b * 2), q = floor(b * 2), a = v(q % (2 * L)) * (1 - sm(f)) + v((q + 1) % (2 * L)) * sm(f), hh = H * .3 * pow(1 - d, 1.2) * (.25 + a * .8) * (.7 + .4 * p), x = W * (i + .5) / n; const g = c.createLinearGradient(0, mid - hh, 0, mid + hh); g.addColorStop(0, 'rgba(0,160,255,0)'); g.addColorStop(.5, 'rgba(225,245,255,.95)'); g.addColorStop(1, 'rgba(0,160,255,0)'); c.fillStyle = g; c.fillRect(x - W / n * .28, mid - hh, W / n * .56, hh * 2); }
    glow(c, W / 2, mid, m * (.5 + .2 * p), '#3a9bff', .6);
    for (let i = 0; i < 6; i++) { const q = fr(b / 4 + i / 6 * 1), r = q * W * .62; c.beginPath(); c.ellipse(W / 2, H * .92, r, r * .16, 0, 0, T); c.strokeStyle = `rgba(190,230,255,${(1 - q) * .9})`; c.lineWidth = m * .008 * (1 - q) + 1; c.stroke(); }
    for (let i = 0; i < 40; i++) { const q = fr(h(i) + u * L / 2), r = m * .06 * q; c.beginPath(); c.ellipse(W * h(i + 9), gy + (H - gy) * h(i + 19), r * 1.6, r * .3, 0, 0, T); c.strokeStyle = `rgba(150,210,255,${(1 - q) * .7})`; c.lineWidth = 1.5; c.stroke(); } });
};
P.truchet = (c, o) => {
  const { W, H, m, b, p } = o, s = m / 5, cols = Math.ceil(W / s / 2) + 1, rows = Math.ceil(H / s / 2) + 1; c.fillStyle = '#4a12c4'; c.fillRect(0, 0, W, H);
  for (let y = -rows; y < rows; y++) for (let x = -cols; x < cols; x++) { const d = (abs(x + .5) + abs(y + .5)) * .5, t = (b - d) / 8, tn = floor(t) + sm((fr(t) * 8 - 0) / 1.4), a = tn * PI / 2 + (h(x * 17 + y * 5 + 99) > .5 ? PI / 2 : 0), mv = 1 - abs(sm(fr(t) * 8 / 1.4) * 2 - 1);
    c.save(); c.translate(W / 2 + (x + .5) * s, H / 2 + (y + .5) * s); c.fillStyle = (x + y) & 1 ? '#5b1fe0' : '#4a12c4'; c.fillRect(-s / 2, -s / 2, s + 1, s + 1); c.rotate(a); c.beginPath(); c.rect(-s / 2 - .5, -s / 2 - .5, s + 1, s + 1); c.clip(); [[-1, -1], [1, 1]].forEach(([i, j]) => { [[.36, '#120338'], [.27, mv > .02 ? '#ffffff' : '#ffe600'], [.09, '#ff2e93']].forEach(([w, f]) => { c.beginPath(); c.arc(i * s / 2, j * s / 2, s / 2, 0, T); c.lineWidth = s * w * (1 + (f == '#ff2e93' ? p * .5 : 0)); c.strokeStyle = f; c.stroke(); }); }); c.restore(); }
  const v = c.createRadialGradient(W / 2, H / 2, m * .3, W / 2, H / 2, W * .62); v.addColorStop(0, 'rgba(20,0,60,0)'); v.addColorStop(1, 'rgba(20,0,60,.6)'); c.fillStyle = v; c.fillRect(0, 0, W, H);
};

function draw(c, W, H, name, u, L) { const b = u * L; c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.lineCap = 'butt'; c.lineJoin = 'miter'; c.save(); P[name](c, { W, H, m: min(W, H * 1.4), u, b, p: exp(-3.2 * fr(b)) * sm(fr(b) * 12), L }); c.restore(); }
globalThis.LED = { draw, SONGS: [], patterns: Object.keys(P) };
})();
