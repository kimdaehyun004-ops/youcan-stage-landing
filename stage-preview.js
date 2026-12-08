// 유캔스테이지 3D 무대 프리뷰
// 단위: 미터(m). Y축이 위, 관객석은 +Z 방향(무대 정면이 +Z를 바라봄).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/RoomEnvironment.js';

const $ = (s) => document.querySelector(s);
const DEG = Math.PI / 180;
const MAX_SPOTS = 8; // 밤 모드에서 실제 광원으로 계산할 무빙라이트 수(성능)

/* ------------------------------------------------------------------ */
/* 재질·도형 도우미                                                     */
/* ------------------------------------------------------------------ */
const matCache = new Map();
function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0, ...opts });
    m.userData.shared = true;
    matCache.set(key, m);
  }
  return matCache.get(key);
}
const M = {
  truss: () => mat('#C9CCD2', { metalness: 0.85, roughness: 0.32 }),
  black: () => mat('#141418', { roughness: 0.85 }),
  fabric: () => mat('#0E0E12', { roughness: 0.95 }),
  deck: () => mat('#2B2B31', { roughness: 0.6 }),
  metalDark: () => mat('#3A3C42', { metalness: 0.6, roughness: 0.45 }),
  white: () => mat('#F2F1EE', { roughness: 0.8 }),
};

function box(w, h, d, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function cyl(rt, rb, h, material, seg = 16) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

// 단위 원기둥 하나로 여러 개의 막대를 InstancedMesh 로 그린다(트러스 성능용)
const UNIT_CYL = new THREE.CylinderGeometry(1, 1, 1, 6);
UNIT_CYL.userData.shared = true;
function strutsMesh(struts, material) {
  const mesh = new THREE.InstancedMesh(UNIT_CYL, material, struts.length);
  const up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), mtx = new THREE.Matrix4();
  struts.forEach(([a, b, r], i) => {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    q.setFromUnitVectors(up, dir.normalize());
    mtx.compose(new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5), q, new THREE.Vector3(r, len, r));
    mesh.setMatrixAt(i, mtx);
  });
  mesh.castShadow = true;
  return mesh;
}

// 사각 트러스(30cm) 한 구간: p0→p1
function trussStruts(p0, p1, size = 0.3, out = []) {
  const u = new THREE.Vector3().subVectors(p1, p0);
  const L = u.length(); u.normalize();
  let w = new THREE.Vector3().crossVectors(u, new THREE.Vector3(0, 1, 0));
  if (w.lengthSq() < 1e-6) w.set(0, 0, 1); else w.normalize();
  const v = new THREE.Vector3().crossVectors(w, u).normalize();
  const h = size / 2;
  const corners = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => v.clone().multiplyScalar(a * h).add(w.clone().multiplyScalar(b * h)));
  const at = (k, t) => p0.clone().addScaledVector(u, t).add(corners[k % 4]);
  for (let k = 0; k < 4; k++) out.push([at(k, 0), at(k, L), 0.024]);
  const n = Math.max(1, Math.round(L / size));
  const step = L / n;
  for (let k = 0; k < 4; k++) {
    for (let i = 0; i < n; i++) {
      const t0 = i * step, t1 = (i + 1) * step;
      if (i % 2 === 0) out.push([at(k, t0), at(k + 1, t1), 0.011]);
      else out.push([at(k + 1, t0), at(k, t1), 0.011]);
    }
  }
  return out;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);

/* 캔버스 텍스처 (현수막·LED·포토존 문구) */
const textures = [];
function canvasTexture(wM, hM, draw) {
  const ppm = Math.min(160, 1600 / Math.max(wM, hM));
  const c = document.createElement('canvas');
  c.width = Math.max(64, Math.round(wM * ppm));
  c.height = Math.max(64, Math.round(hM * ppm));
  const g = c.getContext('2d');
  draw(g, c.width, c.height);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function fitText(g, text, maxW, size, weight = 800) {
  let s = size;
  do { g.font = `${weight} ${s}px Pretendard, 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif`; s *= 0.92; }
  while (g.measureText(text).width > maxW && s > 8);
}
function bannerTexture(w, h, { bg, fg = '#ffffff', title = '', sub = '', accent = '#FFD400' }) {
  return canvasTexture(w, h, (g, W, H) => {
    const grd = g.createLinearGradient(0, 0, W, H);
    grd.addColorStop(0, bg); grd.addColorStop(1, shade(bg, -0.35));
    g.fillStyle = grd; g.fillRect(0, 0, W, H);
    g.fillStyle = accent; g.fillRect(0, H * 0.9, W, H * 0.025);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fg;
    if (title) { fitText(g, title, W * 0.88, H * 0.2); g.fillText(title, W / 2, sub ? H * 0.42 : H * 0.5); }
    if (sub) { fitText(g, sub, W * 0.8, H * 0.09, 600); g.globalAlpha = 0.85; g.fillText(sub, W / 2, H * 0.64); g.globalAlpha = 1; }
  });
}
function shade(hex, amt) {
  const c = new THREE.Color(hex);
  const hsl = {}; c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + amt * hsl.l)));
  return '#' + c.getHexString();
}

/* ------------------------------------------------------------------ */
/* 품목 카탈로그: 각 build(p)는 바닥 y=0, 정면 +Z, 원점 중심의 Object3D 반환 */
/* ------------------------------------------------------------------ */
const num = (key, label, min, max, step, unit = 'm') => ({ key, label, type: 'num', min, max, step, unit });
const txt = (key, label) => ({ key, label, type: 'text' });
const col = (key, label) => ({ key, label, type: 'color' });
const chk = (key, label) => ({ key, label, type: 'bool' });

function buildStage(p) {
  const g = new THREE.Group();
  const deck = box(p.w, p.h, p.d, [M.fabric(), M.fabric(), M.deck(), M.fabric(), M.fabric(), M.fabric()], 0, p.h / 2, 0);
  g.add(deck);
  // 데크 이음선(1.2×2.4 m 단위) 표시
  const lines = [];
  for (let x = -p.w / 2 + 2.4; x < p.w / 2 - 0.05; x += 2.4) lines.push(V(x, p.h + 0.003, -p.d / 2), V(x, p.h + 0.003, p.d / 2));
  for (let z = -p.d / 2 + 1.2; z < p.d / 2 - 0.05; z += 1.2) lines.push(V(-p.w / 2, p.h + 0.003, z), V(p.w / 2, p.h + 0.003, z));
  if (lines.length) g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lines), new THREE.LineBasicMaterial({ color: '#1B1B20' })));
  if (p.led) g.add(box(p.w, 0.04, 0.04, mat('#FFD400', { emissive: '#FFD400', emissiveIntensity: 1.6 }), 0, p.h - 0.06, p.d / 2 + 0.02));
  if (p.stairs) {
    const n = Math.max(1, Math.ceil(p.h / 0.2)), rise = p.h / n, run = 0.3, sw = 1.2;
    const sx = p.w / 2 - sw / 2 - 0.3;
    for (let i = 0; i < n; i++) {
      const hh = rise * (i + 1);
      g.add(box(sw, hh, run, M.deck(), sx, hh / 2, p.d / 2 + run * (n - i) - run / 2));
    }
  }
  return g;
}

function buildTrussRoof(p) {
  const g = new THREE.Group(), s = [];
  const hx = p.w / 2, hz = p.d / 2, top = p.h - 0.15;
  const corners = [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]];
  corners.forEach(([x, z]) => {
    trussStruts(V(x, 0.05, z), V(x, top, z), 0.3, s);
    g.add(box(0.8, 0.05, 0.8, M.metalDark(), x, 0.025, z));
  });
  for (let i = 0; i < 4; i++) {
    const [x0, z0] = corners[i], [x1, z1] = corners[(i + 1) % 4];
    trussStruts(V(x0, top, z0), V(x1, top, z1), 0.3, s);
  }
  if (p.mid) trussStruts(V(-hx, top, 0), V(hx, top, 0), 0.3, s);
  g.add(strutsMesh(s, M.truss()));
  if (p.roof) {
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1, true), mat('#E9E9EC', { side: THREE.DoubleSide, roughness: 0.9 }));
    roof.rotation.y = Math.PI / 4; roof.scale.set(p.w + 0.6, 1.6, p.d + 0.6); roof.position.y = p.h + 0.8;
    roof.castShadow = true; g.add(roof);
  }
  return g;
}

function buildTrussGate(p) {
  const g = new THREE.Group(), s = [];
  const hx = p.w / 2, top = p.h - 0.15;
  [-hx, hx].forEach((x) => {
    trussStruts(V(x, 0.05, 0), V(x, top, 0), 0.3, s);
    g.add(box(0.8, 0.05, 0.8, M.metalDark(), x, 0.025, 0));
  });
  trussStruts(V(-hx, top, 0), V(hx, top, 0), 0.3, s);
  g.add(strutsMesh(s, M.truss()));
  if (p.text) {
    const bw = p.w - 0.5, bh = Math.min(1.2, p.h * 0.25);
    const tex = bannerTexture(bw, bh, { bg: p.color, title: p.text });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.85 }));
    plane.position.set(0, top - 0.25 - bh / 2, 0.17);
    g.add(plane);
  }
  return g;
}

function buildLed(p) {
  const g = new THREE.Group();
  const bottom = p.elev;
  const tex = canvasTexture(p.w, p.h, (c, W, H) => {
    const grd = c.createLinearGradient(0, 0, W, H);
    grd.addColorStop(0, p.color); grd.addColorStop(1, shade(p.color, -0.7));
    c.fillStyle = grd; c.fillRect(0, 0, W, H);
    const glow = c.createRadialGradient(W * 0.5, H * 0.45, 0, W * 0.5, H * 0.45, W * 0.6);
    glow.addColorStop(0, 'rgba(255,255,255,.28)'); glow.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = glow; c.fillRect(0, 0, W, H);
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff';
    if (p.title) { fitText(c, p.title, W * 0.86, H * 0.22); c.fillText(p.title, W / 2, H * 0.44); }
    if (p.sub) { fitText(c, p.sub, W * 0.8, H * 0.08, 600); c.globalAlpha = 0.8; c.fillText(p.sub, W / 2, H * 0.66); c.globalAlpha = 1; }
    // 캐비닛(0.5 m) 이음선
    c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = Math.max(1, W / p.w / 120);
    for (let x = 0.5; x < p.w; x += 0.5) { c.beginPath(); c.moveTo((x / p.w) * W, 0); c.lineTo((x / p.w) * W, H); c.stroke(); }
    for (let y = 0.5; y < p.h; y += 0.5) { c.beginPath(); c.moveTo(0, (y / p.h) * H); c.lineTo(W, (y / p.h) * H); c.stroke(); }
  });
  const screenMat = new THREE.MeshStandardMaterial({ color: '#000', emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 1.1, roughness: 0.4 });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(p.w, p.h), screenMat);
  screen.position.set(0, bottom + p.h / 2, 0.061);
  g.add(screen);
  g.add(box(p.w + 0.06, p.h + 0.06, 0.12, M.black(), 0, bottom + p.h / 2, 0));
  if (bottom > 0.05) {
    // 하부 지지대(그라운드 서포트)
    for (let x = -p.w / 2 + 0.4; x <= p.w / 2 - 0.39; x += Math.max(1.5, (p.w - 0.8) / Math.max(1, Math.round((p.w - 0.8) / 2.5)))) {
      g.add(box(0.1, bottom, 0.1, M.metalDark(), x, bottom / 2, -0.15));
      g.add(box(0.1, 0.06, 1.0, M.metalDark(), x, 0.03, -0.15));
    }
  }
  g.userData.emissive = screenMat;
  return g;
}

function buildBackdrop(p) {
  const g = new THREE.Group();
  const tex = bannerTexture(p.w, p.h, { bg: p.color, title: p.title, sub: p.sub });
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(p.w, p.h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }));
  panel.position.set(0, p.elev + p.h / 2, 0.051);
  g.add(panel);
  g.add(box(p.w, p.h, 0.1, M.black(), 0, p.elev + p.h / 2, 0));
  [-p.w / 2 + 0.1, p.w / 2 - 0.1].forEach((x) => {
    g.add(box(0.08, p.elev + p.h, 0.08, M.metalDark(), x, (p.elev + p.h) / 2, -0.1));
    g.add(box(0.1, 0.05, 1.2, M.metalDark(), x, 0.025, -0.1));
  });
  return g;
}

function speakerBox(w, h, d) {
  const g = new THREE.Group();
  g.add(box(w, h, d, M.black()));
  const grille = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.9, h * 0.9), mat('#222228', { roughness: 1 }));
  grille.position.z = d / 2 + 0.002; g.add(grille);
  return g;
}
function buildSpeaker(p) {
  const g = new THREE.Group();
  let y = 0;
  for (let i = 0; i < p.subs; i++) { const s = speakerBox(0.65, 0.55, 0.75); s.position.y = y + 0.275; g.add(s); y += 0.55; }
  for (let i = 0; i < p.tops; i++) { const s = speakerBox(0.42, 0.7, 0.4); s.position.y = y + 0.35; g.add(s); y += 0.7; }
  return g;
}
function buildLineArray(p) {
  const g = new THREE.Group();
  const top = p.elev;
  g.add(box(1.1, 0.08, 0.6, M.metalDark(), 0, top - 0.04, 0));
  g.add(box(0.03, 0.6, 0.03, M.metalDark(), 0, top + 0.3, 0)); // 체인
  let y = top - 0.1, z = 0, ang = 0;
  for (let i = 0; i < p.count; i++) {
    const s = speakerBox(1.0, 0.3, 0.5);
    ang += i < p.count / 2 ? 1 : 4;
    s.rotation.x = ang * DEG;
    s.position.set(0, y - 0.15, z);
    g.add(s);
    y -= 0.3 * Math.cos(ang * DEG); z += 0.3 * Math.sin(ang * DEG);
  }
  return g;
}

// 빔(빛줄기)용 그라데이션 알파맵
const beamAlpha = (() => {
  const c = document.createElement('canvas'); c.width = 4; c.height = 128;
  const g = c.getContext('2d'); const grd = g.createLinearGradient(0, 0, 0, 128);
  grd.addColorStop(0, '#fff'); grd.addColorStop(0.35, '#777'); grd.addColorStop(1, '#000');
  g.fillStyle = grd; g.fillRect(0, 0, 4, 128);
  return new THREE.CanvasTexture(c);
})();

function buildMovingLight(p) {
  const g = new THREE.Group();
  const fixture = new THREE.Group(); g.add(fixture);
  fixture.add(box(0.36, 0.14, 0.3, M.black(), 0, 0.07, 0));
  const yoke = new THREE.Group(); yoke.position.y = 0.14; yoke.rotation.y = p.pan * DEG; fixture.add(yoke);
  yoke.add(box(0.3, 0.04, 0.12, M.black(), 0, 0.02, 0));
  yoke.add(box(0.03, 0.32, 0.1, M.black(), -0.15, 0.18, 0));
  yoke.add(box(0.03, 0.32, 0.1, M.black(), 0.15, 0.18, 0));
  const head = new THREE.Group(); head.position.y = 0.26; head.rotation.x = p.tilt * DEG; yoke.add(head);
  const body = cyl(0.11, 0.13, 0.32, M.black()); head.add(body);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.1, 20), new THREE.MeshStandardMaterial({ color: '#111', emissive: p.color, emissiveIntensity: 0 }));
  lens.rotation.x = -Math.PI / 2; lens.position.y = 0.162; head.add(lens);
  // 빛줄기
  const len = p.len, r = Math.tan((p.beam / 2) * DEG) * len + 0.08;
  const coneGeo = new THREE.ConeGeometry(r, len, 28, 1, true);
  coneGeo.rotateX(Math.PI); coneGeo.translate(0, len / 2 + 0.16, 0);
  const beam = new THREE.Mesh(coneGeo, new THREE.MeshBasicMaterial({
    color: p.color, alphaMap: beamAlpha, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide,
  }));
  beam.userData.noPick = true; beam.raycast = () => {};
  head.add(beam);
  const spot = new THREE.SpotLight(p.color, 900, len * 1.6, (p.beam / 2) * DEG * 1.15, 0.45, 1.6);
  spot.position.y = 0.16;
  const tgt = new THREE.Object3D(); tgt.position.y = 6; head.add(tgt); spot.target = tgt;
  head.add(spot);
  if (p.hang) { fixture.rotation.z = Math.PI; fixture.position.y = 0; }
  g.userData.beam = beam; g.userData.spot = spot; g.userData.lens = lens.material;
  return g;
}

function buildPodium(p) {
  const g = new THREE.Group();
  const acrylic = new THREE.MeshPhysicalMaterial({ color: '#CFE8FF', transparent: true, opacity: 0.35, roughness: 0.05, metalness: 0, clearcoat: 1 });
  g.add(box(0.62, 1.12, 0.46, acrylic, 0, 0.56, 0));
  const topPlate = box(0.7, 0.03, 0.52, M.black(), 0, 1.13, -0.02); topPlate.rotation.x = -12 * DEG; g.add(topPlate);
  if (p.text) {
    const tex = bannerTexture(0.5, 0.22, { bg: p.color, title: p.text });
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.22), new THREE.MeshStandardMaterial({ map: tex }));
    plate.position.set(0, 0.8, 0.235); g.add(plate);
  }
  const mic = cyl(0.006, 0.006, 0.4, M.metalDark(), 6); mic.position.set(0.12, 1.3, 0.05); mic.rotation.x = 25 * DEG; g.add(mic);
  return g;
}

function buildChairs(p) {
  const g = new THREE.Group();
  const n = p.rows * p.cols;
  const seatGeo = new THREE.BoxGeometry(0.46, 0.05, 0.44);
  const backGeo = new THREE.BoxGeometry(0.46, 0.42, 0.04);
  const legGeo = new THREE.BoxGeometry(0.42, 0.44, 0.38);
  const seat = new THREE.InstancedMesh(seatGeo, mat(p.color, { roughness: 0.6 }), n);
  const back = new THREE.InstancedMesh(backGeo, mat(p.color, { roughness: 0.6 }), n);
  const legs = new THREE.InstancedMesh(legGeo, mat('#2A2A2E', { roughness: 0.6, transparent: true, opacity: 0.55 }), n);
  const totalW = p.cols * p.sx + (p.aisle > 0 ? p.aisle - p.sx : 0) - (p.sx - 0.5);
  const totalD = (p.rows - 1) * p.sz;
  const m = new THREE.Matrix4();
  let i = 0;
  for (let r = 0; r < p.rows; r++) {
    for (let c = 0; c < p.cols; c++) {
      let x = -totalW / 2 + 0.25 + c * p.sx;
      if (p.aisle > 0 && c >= Math.ceil(p.cols / 2)) x += p.aisle - p.sx;
      const z = -totalD / 2 + r * p.sz;
      m.makeTranslation(x, 0.45, z); seat.setMatrixAt(i, m);
      m.makeTranslation(x, 0.68, z + 0.22); back.setMatrixAt(i, m);
      m.makeTranslation(x, 0.22, z); legs.setMatrixAt(i, m);
      i++;
    }
  }
  [seat, back, legs].forEach((im) => { im.castShadow = true; im.receiveShadow = true; g.add(im); });
  return g;
}

function buildRoundTable(p) {
  const g = new THREE.Group();
  const r = p.dia / 2;
  const cloth = cyl(r, r + 0.04, 0.74, mat(p.color, { roughness: 0.9 }), 40); cloth.position.y = 0.37; g.add(cloth);
  const cp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), mat('#E46A8C', { roughness: 0.8 })); cp.position.y = 0.86; cp.castShadow = true; g.add(cp);
  const chairM = mat(p.chairColor, { roughness: 0.6 });
  for (let i = 0; i < p.seats; i++) {
    const a = (i / p.seats) * Math.PI * 2;
    const ch = new THREE.Group();
    ch.add(box(0.44, 0.06, 0.44, chairM, 0, 0.46, 0));
    ch.add(box(0.44, 0.5, 0.05, chairM, 0, 0.72, 0.21));
    ch.add(box(0.4, 0.44, 0.4, mat('#1C1C20', { transparent: true, opacity: 0.4 }), 0, 0.22, 0));
    ch.position.set(Math.sin(a) * (r + 0.38), 0, Math.cos(a) * (r + 0.38));
    ch.rotation.y = a;
    g.add(ch);
  }
  return g;
}

function buildTent(p) {
  const g = new THREE.Group();
  const cloth = mat(p.color, { roughness: 0.9, side: THREE.DoubleSide });
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sz]) => {
    const leg = cyl(0.04, 0.04, p.h, M.truss(), 8); leg.position.set(sx * p.w / 2, p.h / 2, sz * p.d / 2); g.add(leg);
  });
  const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1, true), cloth);
  roof.rotation.y = Math.PI / 4; roof.scale.set(p.w + 0.2, Math.max(1, p.w * 0.3), p.d + 0.2);
  roof.position.y = p.h + roof.scale.y / 2; roof.castShadow = true; g.add(roof);
  const valance = new THREE.Mesh(new THREE.BoxGeometry(p.w + 0.12, 0.25, p.d + 0.12), cloth);
  valance.position.y = p.h - 0.1; g.add(valance);
  if (p.walls) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(p.w, p.h - 0.2), cloth);
    wall.position.set(0, (p.h - 0.2) / 2, -p.d / 2); g.add(wall);
  }
  return g;
}

function buildAirArch(p) {
  const g = new THREE.Group();
  const R = p.w / 2;
  const arch = new THREE.Mesh(new THREE.TorusGeometry(R, p.tube, 16, 48, Math.PI), mat(p.color, { roughness: 0.45 }));
  arch.scale.y = p.h / R; arch.castShadow = true; g.add(arch);
  [-R, R].forEach((x) => { const b = cyl(p.tube * 1.3, p.tube * 1.5, 0.3, M.black()); b.position.set(x, 0.15, 0); g.add(b); });
  if (p.text) {
    const bw = Math.min(p.w * 0.8, 6), bh = 0.7;
    const tex = bannerTexture(bw, bh, { bg: '#ffffff', fg: '#1A1724', title: p.text, accent: p.color });
    const band = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide }));
    band.position.set(0, p.h + p.tube * 0.2, p.tube + 0.02); g.add(band);
  }
  return g;
}

function buildPhotozone(p) {
  const g = new THREE.Group();
  const tex = canvasTexture(p.w, p.h, (c, W, H) => {
    const grd = c.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, p.color); grd.addColorStop(1, shade(p.color, -0.25));
    c.fillStyle = grd; c.fillRect(0, 0, W, H);
    c.globalAlpha = 0.18; c.fillStyle = '#fff';
    for (let i = 0; i < 40; i++) { c.beginPath(); c.arc((i * 137) % W, (i * 89) % H, W * 0.02 + (i % 5) * 4, 0, 7); c.fill(); }
    c.globalAlpha = 1; c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.shadowColor = 'rgba(0,0,0,.25)'; c.shadowBlur = 12;
    fitText(c, p.text, W * 0.8, H * 0.13); c.fillText(p.text, W / 2, H * 0.32);
  });
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(p.w, p.h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
  wall.position.set(0, p.h / 2 + 0.1, 0.051); g.add(wall);
  g.add(box(p.w, p.h, 0.1, M.white(), 0, p.h / 2 + 0.1, 0));
  g.add(box(p.w + 0.4, 0.1, 1.6, M.white(), 0, 0.05, 0.6));
  if (p.balloons) {
    const colors = ['#FFD400', '#FF8FB1', '#ffffff', '#9AD7FF', '#C7A6FF'];
    for (let i = 0; i < 26; i++) {
      const t = i / 25, side = i % 2 ? 1 : -1;
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.16 + (i % 3) * 0.04, 14, 10), mat(colors[i % colors.length], { roughness: 0.35 }));
      const x = side * (p.w / 2 + 0.05), y = 0.3 + t * (p.h - 0.2);
      b.position.set(x + side * Math.sin(i) * 0.12, y, 0.15 + Math.cos(i) * 0.1); b.castShadow = true; g.add(b);
    }
  }
  return g;
}

function buildGiantBanner(p) {
  const g = new THREE.Group();
  const pole = cyl(0.04, 0.05, p.h, M.metalDark(), 10); pole.position.y = p.h / 2; g.add(pole);
  g.add(box(0.7, 0.12, 0.7, M.black(), 0, 0.06, 0));
  const fw = p.fw, fh = p.h - 0.6;
  const tex = canvasTexture(fw, fh, (c, W, H) => {
    c.fillStyle = p.color; c.fillRect(0, 0, W, H);
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const chars = [...(p.text || '')];
    const size = Math.min(W * 0.62, (H * 0.86) / Math.max(1, chars.length));
    c.font = `800 ${size}px Pretendard, sans-serif`;
    chars.forEach((ch, i) => c.fillText(ch, W / 2, H * 0.07 + size * (i + 0.5)));
  });
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(fw, fh), new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.85 }));
  flag.position.set(fw / 2 + 0.05, 0.4 + fh / 2, 0); g.add(flag);
  g.add(box(fw + 0.1, 0.03, 0.03, M.metalDark(), fw / 2, 0.4 + fh, 0));
  return g;
}

function buildConsole(p) {
  const g = new THREE.Group();
  g.add(box(p.w, 0.06, 1.0, M.metalDark(), 0, 0.9, 0));
  const desk = box(p.w * 0.8, 0.14, 0.7, M.black(), 0, 1.0, 0); desk.rotation.x = -8 * DEG; g.add(desk);
  if (p.cover) g.add(box(p.w + 0.1, 0.88, 1.02, M.fabric(), 0, 0.44, 0));
  else [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => g.add(box(0.05, 0.88, 0.05, M.metalDark(), a * (p.w / 2 - 0.05), 0.44, b * 0.45)));
  if (p.tent) {
    const t = buildTent({ w: Math.max(3, p.w + 1), d: 3, h: 2.4, color: '#2A2A30', walls: false });
    g.add(t);
  }
  return g;
}

function buildFlowers(p) {
  const g = new THREE.Group();
  const n = Math.max(4, Math.round(p.w * 9));
  const geo = new THREE.SphereGeometry(1, 10, 8);
  const im = new THREE.InstancedMesh(geo, mat('#ffffff', { roughness: 0.8 }), n);
  const palette = p.palette === '화이트' ? ['#ffffff', '#F4EFE6', '#E8F0DC', '#ffffff']
    : p.palette === '레드' ? ['#D7263D', '#F46036', '#ffffff', '#B8001F']
      : ['#FF8FB1', '#FFD400', '#ffffff', '#C7A6FF', '#FF6F61'];
  const m = new THREE.Matrix4(), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const x = -p.w / 2 + Math.random() * p.w, z = (Math.random() - 0.5) * 0.5;
    const s = 0.09 + Math.random() * 0.07;
    m.compose(V(x, p.h * (0.55 + Math.random() * 0.45), z), new THREE.Quaternion(), V(s, s, s));
    im.setMatrixAt(i, m);
    im.setColorAt(i, c.set(palette[i % palette.length]));
  }
  g.add(im);
  g.add(box(p.w, p.h * 0.6, 0.5, mat('#3E6B3A', { roughness: 0.95 }), 0, p.h * 0.3, 0));
  return g;
}

function buildPerson(p) {
  const g = new THREE.Group();
  const s = p.h / 1.7;
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.18 * s, 0.8 * s, 4, 10), mat(p.color, { roughness: 0.8 }));
  body.position.y = 0.6 * s; body.scale.z = 0.7; body.castShadow = true; g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12 * s, 16, 12), mat('#E8C4A8', { roughness: 0.7 }));
  head.position.y = 1.55 * s; head.castShadow = true; g.add(head);
  return g;
}

function buildTv(p) {
  const g = new THREE.Group();
  const w = p.inch * 0.0221, h = p.inch * 0.01245; // 16:9 대각선 인치 → m
  g.add(box(0.6, 0.04, 0.5, M.metalDark(), 0, 0.02, 0));
  g.add(box(0.06, p.elev, 0.06, M.metalDark(), 0, p.elev / 2, -0.04));
  g.add(box(w + 0.03, h + 0.03, 0.05, M.black(), 0, p.elev + h / 2, 0));
  const tex = bannerTexture(w, h, { bg: '#24345A', title: p.text || '' });
  const sm = new THREE.MeshStandardMaterial({ color: '#000', emissive: '#fff', emissiveMap: tex, emissiveIntensity: 0.9 });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(w, h), sm);
  screen.position.set(0, p.elev + h / 2, 0.026); g.add(screen);
  g.userData.emissive = sm;
  return g;
}

function buildCarpet(p) {
  const g = new THREE.Group();
  const c = box(p.w, 0.02, p.d, mat(p.color, { roughness: 1 }), 0, 0.011, 0);
  c.castShadow = false; g.add(c);
  return g;
}

function buildBulbString(p) {
  const g = new THREE.Group();
  const pts = [];
  const sag = p.sag;
  for (let i = 0; i <= 40; i++) {
    const t = i / 40, x = -p.w / 2 + t * p.w;
    pts.push(V(x, p.h - sag * 4 * t * (1 - t), 0));
  }
  g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#222' })));
  const bm = mat('#FFE9B0', { emissive: '#FFC56B', emissiveIntensity: 2.2 });
  for (let i = 1; i < 40; i += 2) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), bm); b.position.copy(pts[i]).y -= 0.06; g.add(b); }
  [-p.w / 2, p.w / 2].forEach((x) => { const pole = cyl(0.03, 0.04, p.h, M.metalDark(), 8); pole.position.set(x, p.h / 2, 0); g.add(pole); });
  return g;
}

const CATALOG = {
  stage:      { name: '무대 단', icon: '▭', group: '무대·구조물', build: buildStage,
                defaults: { w: 8, d: 6, h: 1, stairs: true, led: true },
                params: [num('w', '가로', 2, 30, 0.5), num('d', '깊이', 1, 20, 0.5), num('h', '높이', 0.2, 2.5, 0.1), chk('stairs', '계단'), chk('led', '앞단 LED 라인')],
                dims: (p) => `${p.w}×${p.d}m, H${p.h}m` },
  trussRoof:  { name: '트러스 지붕 구조', icon: '⌸', group: '무대·구조물', build: buildTrussRoof,
                defaults: { w: 12, d: 8, h: 7, mid: true, roof: false },
                params: [num('w', '가로', 3, 30, 0.5), num('d', '깊이', 2, 20, 0.5), num('h', '높이', 2.5, 12, 0.5), chk('mid', '중앙 보'), chk('roof', '지붕막')],
                dims: (p) => `${p.w}×${p.d}m, H${p.h}m` },
  trussGate:  { name: '트러스 게이트', icon: 'Π', group: '무대·구조물', build: buildTrussGate,
                defaults: { w: 10, h: 6, text: '', color: '#1A1A2E' },
                params: [num('w', '가로', 2, 30, 0.5), num('h', '높이', 2, 12, 0.5), txt('text', '현수막 문구'), col('color', '현수막 색')],
                dims: (p) => `${p.w}m, H${p.h}m` },
  trussArch:  { name: '트러스 입구아치', icon: '⛩', group: '무대·구조물', build: buildTrussGate,
                defaults: { w: 6, h: 4, text: '환영합니다', color: '#0B3D91' },
                params: [num('w', '가로', 2, 15, 0.5), num('h', '높이', 2.5, 8, 0.5), txt('text', '현수막 문구'), col('color', '현수막 색')],
                dims: (p) => `${p.w}m, H${p.h}m` },
  backdrop:   { name: '무대 배경 현수막', icon: '🖼', group: '무대·구조물', build: buildBackdrop,
                defaults: { w: 8, h: 3.5, elev: 0, color: '#0B3D91', title: '행사명을 입력하세요', sub: '2027. 00. 00' },
                params: [num('w', '가로', 1, 30, 0.5), num('h', '세로', 1, 10, 0.5), num('elev', '하단 높이', 0, 3, 0.1), col('color', '바탕색'), txt('title', '제목'), txt('sub', '부제')],
                dims: (p) => `${p.w}×${p.h}m` },
  tent:       { name: '몽골텐트·캐노피', icon: '⛺', group: '무대·구조물', build: buildTent,
                defaults: { w: 5, d: 5, h: 2.5, color: '#F4F4F2', walls: false },
                params: [num('w', '가로', 2, 15, 0.5), num('d', '깊이', 2, 15, 0.5), num('h', '처마 높이', 2, 4, 0.1), col('color', '색상'), chk('walls', '뒷벽')],
                dims: (p) => `${p.w}×${p.d}m` },

  led:        { name: 'LED 스크린', icon: '▣', group: '영상·음향·조명', build: buildLed,
                defaults: { w: 6, h: 3.5, elev: 0.5, color: '#3B1F7A', title: 'YOUCAN STAGE', sub: '' },
                params: [num('w', '가로', 1, 20, 0.5), num('h', '세로', 1, 10, 0.5), num('elev', '하단 높이', 0, 5, 0.1), col('color', '화면 색'), txt('title', '화면 문구'), txt('sub', '부제')],
                dims: (p) => `${p.w}×${p.h}m` },
  tv:         { name: 'TV 스탠드', icon: '📺', group: '영상·음향·조명', build: buildTv,
                defaults: { inch: 50, elev: 1.2, text: '' },
                params: [num('inch', '크기', 32, 98, 1, '″'), num('elev', '하단 높이', 0.5, 2, 0.1), txt('text', '화면 문구')],
                dims: (p) => `${p.inch}인치` },
  speaker:    { name: '스피커 스택', icon: '🔊', group: '영상·음향·조명', build: buildSpeaker,
                defaults: { subs: 1, tops: 1 },
                params: [num('subs', '서브우퍼', 0, 4, 1, '대'), num('tops', '메인 스피커', 0, 3, 1, '대')],
                dims: (p) => `서브 ${p.subs} · 메인 ${p.tops}` },
  lineArray:  { name: '라인어레이(행잉)', icon: '🔈', group: '영상·음향·조명', build: buildLineArray,
                defaults: { count: 8, elev: 6.5 },
                params: [num('count', '박스 수', 2, 16, 1, '개'), num('elev', '설치 높이', 2, 12, 0.1)],
                dims: (p) => `${p.count}통` },
  movingLight:{ name: '무빙라이트', icon: '💡', group: '영상·음향·조명', build: buildMovingLight,
                defaults: { color: '#FFFFFF', tilt: 20, pan: 0, beam: 10, len: 14, hang: false },
                params: [col('color', '빛 색상'), num('tilt', '기울기', -150, 150, 5, '°'), num('pan', '좌우 회전', -180, 180, 5, '°'), num('beam', '빔 각도', 3, 40, 1, '°'), num('len', '빔 길이', 3, 30, 1), chk('hang', '거꾸로 매달기')],
                dims: (p) => `${p.beam}°` },
  console:    { name: '음향·조명 콘솔', icon: '🎚', group: '영상·음향·조명', build: buildConsole,
                defaults: { w: 2.4, cover: true, tent: false },
                params: [num('w', '가로', 1.2, 5, 0.1), chk('cover', '콘솔가림막'), chk('tent', '콘솔 텐트')],
                dims: (p) => `${p.w}m` },

  podium:     { name: '아크릴 단상', icon: '🎤', group: '장식·연출', build: buildPodium,
                defaults: { text: 'YOUCAN', color: '#0B3D91' },
                params: [txt('text', '앞면 문구'), col('color', '명판 색')] },
  flowers:    { name: '무대앞 조화장식', icon: '💐', group: '장식·연출', build: buildFlowers,
                defaults: { w: 6, h: 0.6, palette: '컬러풀' },
                params: [num('w', '길이', 1, 30, 0.5), num('h', '높이', 0.3, 1.2, 0.1), { key: 'palette', label: '색 구성', type: 'select', options: ['컬러풀', '화이트', '레드'] }],
                dims: (p) => `${p.w}m` },
  photozone:  { name: '포토존 월', icon: '📸', group: '장식·연출', build: buildPhotozone,
                defaults: { w: 3, h: 2.4, color: '#FF8FB1', text: 'PHOTO ZONE', balloons: true },
                params: [num('w', '가로', 1.5, 8, 0.1), num('h', '세로', 1.5, 4, 0.1), col('color', '바탕색'), txt('text', '문구'), chk('balloons', '풍선 장식')],
                dims: (p) => `${p.w}×${p.h}m` },
  airArch:    { name: '에어아치', icon: '🌈', group: '장식·연출', build: buildAirArch,
                defaults: { w: 7, h: 4.5, tube: 0.45, color: '#E53935', text: '' },
                params: [num('w', '가로', 3, 15, 0.5), num('h', '높이', 2.5, 8, 0.5), num('tube', '두께', 0.2, 0.8, 0.05), col('color', '색상'), txt('text', '문구')],
                dims: (p) => `${p.w}m, H${p.h}m` },
  giantBanner:{ name: '자이언트배너', icon: '🚩', group: '장식·연출', build: buildGiantBanner,
                defaults: { h: 5, fw: 0.9, color: '#0B3D91', text: '축제' },
                params: [num('h', '높이', 2, 8, 0.5), num('fw', '폭', 0.5, 1.5, 0.1), col('color', '색상'), txt('text', '세로 문구')],
                dims: (p) => `H${p.h}m` },
  bulbs:      { name: '알전구 줄조명', icon: '✨', group: '장식·연출', build: buildBulbString,
                defaults: { w: 8, h: 3.5, sag: 0.6 },
                params: [num('w', '길이', 2, 30, 0.5), num('h', '높이', 2, 8, 0.1), num('sag', '처짐', 0, 2, 0.1)],
                dims: (p) => `${p.w}m` },
  carpet:     { name: '카펫·데코타일', icon: '▬', group: '장식·연출', build: buildCarpet,
                defaults: { w: 1.5, d: 10, color: '#B3122E' },
                params: [num('w', '가로', 0.5, 30, 0.1), num('d', '세로', 0.5, 40, 0.5), col('color', '색상')],
                dims: (p) => `${p.w}×${p.d}m` },

  chairs:     { name: '객석 의자(열)', icon: '💺', group: '객석·편의', build: buildChairs,
                defaults: { rows: 6, cols: 12, sx: 0.55, sz: 0.95, aisle: 1.2, color: '#1F2A44' },
                params: [num('rows', '줄 수', 1, 40, 1, '줄'), num('cols', '한 줄 좌석', 1, 40, 1, '석'), num('sx', '좌우 간격', 0.5, 1, 0.05), num('sz', '앞뒤 간격', 0.8, 1.5, 0.05), num('aisle', '중앙 통로', 0, 4, 0.1), col('color', '의자 색')],
                dims: (p) => `${p.rows * p.cols}석` },
  roundTable: { name: '원형 테이블 세트', icon: '◯', group: '객석·편의', build: buildRoundTable,
                defaults: { dia: 1.8, seats: 8, color: '#F7F5F0', chairColor: '#C9A86A' },
                params: [num('dia', '지름', 0.9, 2.4, 0.1), num('seats', '의자 수', 0, 12, 1, '석'), col('color', '테이블보'), col('chairColor', '의자 색')],
                dims: (p) => `Ø${p.dia}m · ${p.seats}석` },
  person:     { name: '사람(크기 참고)', icon: '🧍', group: '객석·편의', build: buildPerson,
                defaults: { h: 1.7, color: '#5A6B8C' },
                params: [num('h', '키', 1, 2, 0.05), col('color', '옷 색')] },
};

/* ------------------------------------------------------------------ */
/* 템플릿                                                              */
/* ------------------------------------------------------------------ */
const it = (type, x, z, extra = {}) => ({ type, x, z, y: extra.y || 0, rot: extra.rot || 0, p: { ...CATALOG[type].defaults, ...(extra.p || {}) } });
const TEMPLATES = [
  {
    key: 'gov', name: '관공서 기념식', desc: '단상·배경현수막·조화·객석 128석',
    venue: { w: 32, d: 28, floor: 'asphalt', indoor: false, wallH: 6, night: false },
    items: () => [
      it('stage', 0, -8, { p: { w: 10, d: 5, h: 0.8, led: false } }),
      it('backdrop', 0, -10.3, { y: 0.8, p: { w: 10, h: 3.6, title: '○○시 신청사 개청 기념식', sub: '2027. 3. 15 (월) 10:00 · ○○시청 광장' } }),
      it('podium', 3.2, -7.4, { y: 0.8, p: { text: '○○시' } }),
      it('flowers', 0, -5.25, { p: { w: 10, h: 0.6, palette: '화이트' } }),
      it('speaker', -6, -6.5, { p: { subs: 1, tops: 1 } }),
      it('speaker', 6, -6.5, { p: { subs: 1, tops: 1 } }),
      it('chairs', 0, 1.5, { p: { rows: 8, cols: 16, aisle: 1.6 } }),
      it('carpet', 0, 1.5, { p: { w: 1.4, d: 12 } }),
      it('tent', -11, 0, { p: { w: 5, d: 5 } }),
      it('tent', 11, 0, { p: { w: 5, d: 5 } }),
      it('trussArch', 0, 11, { p: { w: 6, h: 4, text: '신청사 개청을 축하합니다' } }),
      it('giantBanner', -8.5, -10, { p: { text: '개청기념' } }),
      it('giantBanner', 8.5, -10, { p: { text: '개청기념' } }),
      it('console', 0, 9, { rot: 180, p: { w: 2, cover: true } }),
      it('person', 3.2, -7.95, { y: 0.8, p: { color: '#22252B' } }),
    ],
  },
  {
    key: 'festival', name: '야외 축제 무대', desc: '트러스 지붕·LED·라인어레이·무빙라이트(밤)',
    venue: { w: 44, d: 40, floor: 'grass', indoor: false, wallH: 6, night: true },
    items: () => {
      const L = [
        it('stage', 0, -13, { p: { w: 12, d: 8, h: 1.2 } }),
        it('trussRoof', 0, -13, { p: { w: 14, d: 9, h: 8, mid: true, roof: false } }),
        it('led', 0, -16.4, { y: 1.2, p: { w: 9, h: 5, elev: 0.6, title: '2027 ○○ 뮤직 페스티벌', sub: 'YOUCAN STAGE', color: '#5B1FA8' } }),
        it('led', -9.5, -11, { rot: 15, p: { w: 3.5, h: 5, elev: 1.5, title: 'LIVE', color: '#1F4FA8' } }),
        it('led', 9.5, -11, { rot: -15, p: { w: 3.5, h: 5, elev: 1.5, title: 'LIVE', color: '#1F4FA8' } }),
        it('lineArray', -7.6, -8.6, { p: { count: 8, elev: 7.6 } }),
        it('lineArray', 7.6, -8.6, { p: { count: 8, elev: 7.6 } }),
        it('speaker', -4, -8.2, { p: { subs: 2, tops: 0 } }),
        it('speaker', 4, -8.2, { p: { subs: 2, tops: 0 } }),
        it('console', 0, 8, { rot: 180, p: { w: 3, cover: true, tent: true } }),
        it('airArch', 0, 18, { p: { w: 8, h: 5, text: '어서오세요!' } }),
        it('tent', -16, 2, { p: { w: 5, d: 5 } }), it('tent', -16, 8, { p: { w: 5, d: 5 } }),
        it('tent', 16, 2, { p: { w: 5, d: 5, color: '#FFE45C' } }), it('tent', 16, 8, { p: { w: 5, d: 5, color: '#FFE45C' } }),
        it('giantBanner', -12, -16, { p: { h: 6, text: '뮤직페스티벌', color: '#5B1FA8' } }),
        it('giantBanner', 12, -16, { p: { h: 6, text: '뮤직페스티벌', color: '#5B1FA8' } }),
        it('bulbs', 0, 13, { p: { w: 24, h: 4, sag: 0.8 } }),
      ];
      const colors = ['#FF3EA5', '#3EC5FF', '#FFD400', '#3EC5FF', '#FF3EA5', '#FFD400'];
      for (let i = 0; i < 6; i++) L.push(it('movingLight', -6 + i * 2.4, -8.6, { y: 7.55, p: { hang: true, tilt: -25 + (i % 2) * 50, pan: (i - 2.5) * 6, color: colors[i], beam: 8 } }));
      for (let i = 0; i < 4; i++) L.push(it('movingLight', -5.25 + i * 3.5, -16.9, { y: 1.2, p: { tilt: 25 - (i % 2) * 10, pan: (i - 1.5) * 14, color: '#FFFFFF', beam: 5, len: 20 } }));
      for (let i = 0; i < 40; i++) L.push(it('person', -9 + (i % 10) * 2 + Math.sin(i) * 0.6, -4 + Math.floor(i / 10) * 2.2 + Math.cos(i) * 0.5, { rot: 180, p: { color: ['#5A6B8C', '#8C5A5A', '#2F2F37', '#6B8C5A'][i % 4] } }));
      return L;
    },
  },
  {
    key: 'newyear', name: '실내 신년회·연회', desc: '연회장·원형테이블 12조·포토존',
    venue: { w: 28, d: 22, floor: 'carpet', indoor: true, wallH: 6, night: true },
    items: () => {
      const L = [
        it('stage', 0, -8.2, { p: { w: 8, d: 4, h: 0.6 } }),
        it('led', 0, -9.9, { y: 0.6, p: { w: 7, h: 3.6, elev: 0.3, title: '2027 신년회', sub: '함께 만드는 새로운 도약', color: '#0E2A5C' } }),
        it('podium', 2.9, -7, { y: 0.6, p: { text: 'NEW YEAR' } }),
        it('flowers', 0, -6.0, { p: { w: 8, h: 0.5 } }),
        it('speaker', -4.8, -6.5, { p: { subs: 1, tops: 1 } }),
        it('speaker', 4.8, -6.5, { p: { subs: 1, tops: 1 } }),
        it('photozone', -12.5, 6.5, { rot: 90, p: { text: 'HAPPY NEW YEAR 2027', color: '#C9A86A' } }),
        it('tv', 11.5, -5, { rot: -60, p: { inch: 65, text: '좌석 배치도' } }),
        it('console', 0, 9, { rot: 180, p: { w: 2.2, cover: true } }),
        it('bulbs', 0, -1, { p: { w: 22, h: 4.5, sag: 0.7 } }),
        it('bulbs', 0, 5, { p: { w: 22, h: 4.5, sag: 0.7 } }),
      ];
      [-8.4, -2.8, 2.8, 8.4].forEach((x) => [-2.2, 2.4, 7].forEach((z) => L.push(it('roundTable', x, z))));
      [-3, 3].forEach((x, i) => L.push(it('movingLight', x, -6.4, { y: 0.6, p: { tilt: 8, pan: i ? -20 : 20, color: '#FFC56B', beam: 14, len: 10 } })));
      return L;
    },
  },
  { key: 'empty', name: '빈 행사장에서 시작', desc: '직접 하나씩 배치하기', venue: { w: 30, d: 24, floor: 'grass', indoor: false, wallH: 6, night: false }, items: () => [it('person', 0, 0)] },
];

/* ------------------------------------------------------------------ */
/* 상태                                                                */
/* ------------------------------------------------------------------ */
const FLOORS = { grass: '잔디', asphalt: '아스팔트·광장', wood: '실내 마루', carpet: '연회장 카펫', concrete: '콘크리트' };
const state = { venue: { ...TEMPLATES[1].venue }, items: [] };
let uid = 1;
let selectedId = null;
let snap = true, showLabels = false;
let quality = 'lite'; // lite(기본·가벼움) | hq(실시간 고화질) | render(PNG 렌더 중)
let spotLimit = MAX_SPOTS;
let dirty = 2; // 다시 그려야 할 프레임 수
const undoStack = [], future = [];

/* ------------------------------------------------------------------ */
/* Three.js 기본                                                       */
/* ------------------------------------------------------------------ */
const wrap = $('#sp-canvas-wrap');
// 휴대폰·태블릿(터치 위주) 감지 → 더 가볍게
const IS_MOBILE = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 900;
const DPR = window.devicePixelRatio || 1;
const LITE_PR = Math.min(DPR, IS_MOBILE ? 1.25 : 1.5);
const renderer = new THREE.WebGLRenderer({ antialias: !IS_MOBILE, powerPreference: IS_MOBILE ? 'low-power' : 'high-performance' });
renderer.setPixelRatio(LITE_PR);
renderer.shadowMap.enabled = false; // 기본은 가벼운 모드: 그림자는 렌더(PNG) 때만
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
wrap.appendChild(renderer.domElement);
renderer.domElement.tabIndex = 0;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environment = envTex;

const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 600);
camera.position.set(26, 20, 30);

const hemi = new THREE.HemisphereLight('#DDE8FF', '#3A3A2E', 1.2);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#FFF6E5', 2.6);
sun.position.set(-18, 30, 14);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);
const indoorLight = new THREE.AmbientLight('#FFE9CC', 0);
scene.add(indoorLight);

const venueGroup = new THREE.Group(); scene.add(venueGroup);
const itemsGroup = new THREE.Group(); scene.add(itemsGroup);
const labelGroup = new THREE.Group(); scene.add(labelGroup);
const selBox = new THREE.Box3Helper(new THREE.Box3(), 0xFFD400);
selBox.visible = false; scene.add(selBox);

const meshes = new Map(); // id → Object3D

/* ------------------------------------------------------------------ */
/* 행사장(바닥·벽)                                                      */
/* ------------------------------------------------------------------ */
function floorTexture(kind) {
  return canvasTexture(4, 4, (g, W, H) => {
    const base = { grass: '#4E7A3A', asphalt: '#55575C', wood: '#8A6440', carpet: '#3A2B4A', concrete: '#8E8E8A' }[kind];
    g.fillStyle = base; g.fillRect(0, 0, W, H);
    const rnd = (n) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${Math.random() > 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * 0.06})`; g.fillRect(Math.random() * W, Math.random() * H, 2 + Math.random() * 6, 2 + Math.random() * 6); } };
    if (kind === 'wood') {
      for (let y = 0; y < H; y += H / 16) { g.fillStyle = `rgba(0,0,0,${0.05 + Math.random() * 0.08})`; g.fillRect(0, y, W, H / 16 - 2); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, y + H / 16 - 2, W, 2); }
    } else if (kind === 'carpet') {
      g.strokeStyle = 'rgba(201,168,106,.18)'; g.lineWidth = 3;
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.beginPath(); g.arc((i + 0.5) * W / 4, (j + 0.5) * H / 4, W / 12, 0, 7); g.stroke(); }
      rnd(800);
    } else rnd(kind === 'grass' ? 2500 : 1500);
  });
}
function buildVenue() {
  venueGroup.children.slice().forEach((c) => { venueGroup.remove(c); disposeTree(c); });
  const v = state.venue;
  const tex = floorTexture(v.floor);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(v.w / 4, v.d / 4);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(v.w, v.d), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.userData.floor = true;
  venueGroup.add(floor);

  const outer = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: v.indoor ? '#15131B' : (v.floor === 'grass' ? '#3D5E2F' : '#3F4045'), roughness: 1 }));
  outer.rotation.x = -Math.PI / 2; outer.position.y = -0.02; outer.receiveShadow = true;
  venueGroup.add(outer);

  const grid = new THREE.GridHelper(Math.max(v.w, v.d), Math.max(v.w, v.d), 0xffffff, 0xffffff);
  grid.material.transparent = true; grid.material.opacity = 0.07; grid.material.depthWrite = false;
  grid.scale.set(v.w / Math.max(v.w, v.d), 1, v.d / Math.max(v.w, v.d)); grid.position.y = 0.005;
  venueGroup.add(grid);

  // 경계선
  const hw = v.w / 2, hd = v.d / 2;
  const border = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([V(-hw, 0.01, -hd), V(hw, 0.01, -hd), V(hw, 0.01, hd), V(-hw, 0.01, hd)]), new THREE.LineBasicMaterial({ color: '#FFD400', transparent: true, opacity: 0.6 }));
  venueGroup.add(border);

  if (v.indoor) {
    const wm = new THREE.MeshStandardMaterial({ color: '#2A2733', roughness: 0.9 });
    const walls = [
      [v.w, 0, -hd, 0], [v.w, 0, hd, Math.PI], [v.d, -hw, 0, Math.PI / 2], [v.d, hw, 0, -Math.PI / 2],
    ];
    walls.forEach(([len, x, z, ry]) => {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(len, v.wallH), wm); // 안쪽 면만 보임 → 밖에서 들여다볼 수 있음
      w.position.set(x, v.wallH / 2, z); w.rotation.y = ry; w.receiveShadow = true;
      venueGroup.add(w);
    });
  }
  const s = Math.max(v.w, v.d) * 0.75;
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 120 });
  sun.shadow.camera.updateProjectionMatrix();
  applyLighting();
}

function applyLighting() {
  const v = state.venue, night = v.night;
  if (night) {
    scene.background = new THREE.Color(v.indoor ? '#0B0A10' : '#06060D');
    scene.fog = new THREE.Fog(scene.background, 70, 220);
    hemi.intensity = v.indoor ? 0.22 : 0.14; sun.visible = false;
    indoorLight.intensity = v.indoor ? 0.25 : 0;
    scene.environmentIntensity = 0.12;
  } else {
    scene.background = new THREE.Color(v.indoor ? '#1A1822' : '#A9C7E8');
    scene.fog = new THREE.Fog(scene.background, 90, 260);
    hemi.intensity = v.indoor ? 0.8 : 1.2; sun.visible = !v.indoor;
    indoorLight.intensity = v.indoor ? 1.1 : 0;
    scene.environmentIntensity = v.indoor ? 0.6 : 0.8;
  }
  let spots = 0;
  meshes.forEach((obj) => {
    const u = obj.userData;
    if (u.beam) u.beam.visible = night;
    if (u.spot) { u.spot.visible = night && quality !== 'lite' && spots < spotLimit; if (u.spot.visible) spots++; }
    if (u.lens) u.lens.emissiveIntensity = night ? 3 : 0.2;
    if (u.emissive) u.emissive.emissiveIntensity = night ? 1.0 : 1.25;
  });
  invalidate();
  $('#sp-night').textContent = night ? '☀ 낮' : '🌙 밤';
  $('#sp-night').classList.toggle('on', night);
}

/* ------------------------------------------------------------------ */
/* 품목 생성·갱신                                                       */
/* ------------------------------------------------------------------ */
function disposeTree(obj) {
  obj.traverse((o) => {
    if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
    const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    ms.forEach((m) => {
      if (m.userData.shared) return;
      ['map', 'emissiveMap'].forEach((k) => m[k] && m[k] !== beamAlpha && m[k].dispose());
      m.dispose();
    });
    if (o.isInstancedMesh) o.dispose();
  });
}
function placeObject(obj, item) {
  obj.position.set(item.x, item.y, item.z);
  obj.rotation.y = item.rot * DEG;
}
function renderItem(item) {
  const old = meshes.get(item.id);
  if (old) { itemsGroup.remove(old); disposeTree(old); }
  const def = CATALOG[item.type];
  const obj = def.build(item.p);
  obj.userData.itemId = item.id;
  obj.traverse((o) => { o.userData.itemId = item.id; });
  placeObject(obj, item);
  itemsGroup.add(obj);
  meshes.set(item.id, obj);
}
function renderAll() {
  meshes.forEach((m) => { itemsGroup.remove(m); disposeTree(m); });
  meshes.clear();
  state.items.forEach(renderItem);
  applyLighting();
  refreshUI();
}
const getItem = (id) => state.items.find((i) => i.id === id);

function addItem(type, opts = {}) {
  const def = CATALOG[type];
  const item = { id: uid++, type, x: opts.x ?? 0, z: opts.z ?? 0, y: opts.y ?? 0, rot: opts.rot ?? 0, p: { ...def.defaults, ...(opts.p || {}) } };
  state.items.push(item);
  renderItem(item);
  applyLighting();
  select(item.id);
  commit();
  return item;
}
function removeItem(id) {
  const i = state.items.findIndex((x) => x.id === id);
  if (i < 0) return;
  state.items.splice(i, 1);
  const m = meshes.get(id); if (m) { itemsGroup.remove(m); disposeTree(m); meshes.delete(id); }
  if (selectedId === id) select(null);
  applyLighting(); commit();
}
function duplicate(id) {
  const s = getItem(id); if (!s) return;
  addItem(s.type, { x: s.x + 1, z: s.z + 1, y: s.y, rot: s.rot, p: JSON.parse(JSON.stringify(s.p)) });
}
function rotate(id, deg) {
  const s = getItem(id); if (!s) return;
  s.rot = ((s.rot + deg) % 360 + 360) % 360;
  placeObject(meshes.get(id), s); updateSelBox(); refreshProps(); commit();
}

/* ------------------------------------------------------------------ */
/* 선택·드래그                                                         */
/* ------------------------------------------------------------------ */
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let drag = null; // { id, plane, offset, startX, startY, moved }
let downPos = null;

function setPointer(e) {
  const r = renderer.domElement.getBoundingClientRect();
  pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
}
function pickItem() {
  const hits = raycaster.intersectObjects(itemsGroup.children, true);
  for (const h of hits) if (h.object.userData.itemId && !h.object.userData.noPick) return h.object.userData.itemId;
  return null;
}
const snapV = (v) => (snap ? Math.round(v * 2) / 2 : Math.round(v * 100) / 100);

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  setPointer(e);
  downPos = { x: e.clientX, y: e.clientY };
  const id = pickItem();
  if (id) {
    autoRotate(false);
    // 터치에서는 한 번 눌러 선택 → 다시 눌러 끌기 (화면을 돌리다 품목이 밀리는 것 방지)
    if (e.pointerType !== 'mouse' && selectedId !== id) { select(id); toast('선택됨 — 다시 눌러 끌면 이동합니다'); return; }
    const item = getItem(id);
    select(id);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -item.y);
    const hit = new THREE.Vector3();
    raycaster.ray.intersectPlane(plane, hit);
    drag = { id, plane, offset: new THREE.Vector3(item.x - hit.x, 0, item.z - hit.z), moved: false, pid: e.pointerId };
    controls.enabled = false;
    renderer.domElement.setPointerCapture(e.pointerId);
  }
});
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!drag) {
    if (e.pointerType === 'mouse' && !e.buttons) { setPointer(e); renderer.domElement.style.cursor = pickItem() ? 'grab' : ''; }
    return;
  }
  if (e.pointerId !== drag.pid) return;
  setPointer(e);
  const hit = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(drag.plane, hit)) return;
  const item = getItem(drag.id);
  const nx = snapV(hit.x + drag.offset.x), nz = snapV(hit.z + drag.offset.z);
  if (nx !== item.x || nz !== item.z) {
    item.x = nx; item.z = nz; drag.moved = true;
    placeObject(meshes.get(item.id), item); updateSelBox();
  }
  renderer.domElement.style.cursor = 'grabbing';
});
function endDrag(e) {
  if (drag) {
    if (drag.moved) { refreshProps(); commit(); }
    drag = null; controls.enabled = true; renderer.domElement.style.cursor = '';
  } else if (downPos && e && Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) < 5) {
    setPointer(e); if (!pickItem()) select(null);
  }
  downPos = null;
}
renderer.domElement.addEventListener('pointerup', endDrag);
renderer.domElement.addEventListener('pointercancel', () => endDrag(null));

// OrbitControls 는 위의 pointerdown 리스너 뒤에 등록해야 품목 드래그 때 회전이 막힌다
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.maxPolarAngle = Math.PI * 0.495;
controls.minDistance = 2;
controls.maxDistance = 160;
controls.target.set(0, 1.5, -4);
controls.addEventListener('change', () => invalidate());
controls.addEventListener('start', () => autoRotate(false));
controls.autoRotateSpeed = 1.6;

function select(id) {
  selectedId = id;
  updateSelBox();
  refreshProps();
  refreshList();
  const bar = $('#sp-selbar');
  if (id) { bar.hidden = false; $('#sp-selname').textContent = CATALOG[getItem(id).type].name; }
  else bar.hidden = true;
}
function updateSelBox() {
  const m = selectedId && meshes.get(selectedId);
  if (!m) { selBox.visible = false; return; }
  m.updateMatrixWorld(true);
  const b = new THREE.Box3();
  m.traverse((o) => { if (o.isMesh && !o.userData.noPick && o.geometry) { o.geometry.computeBoundingBox(); if (o.isInstancedMesh) { o.computeBoundingBox(); b.union(o.boundingBox.clone().applyMatrix4(o.matrixWorld)); } else b.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); } });
  selBox.box.copy(b).expandByScalar(0.05);
  selBox.visible = true;
}

/* ------------------------------------------------------------------ */
/* 이름표(스프라이트)                                                   */
/* ------------------------------------------------------------------ */
function refreshLabels() {
  labelGroup.children.slice().forEach((c) => { labelGroup.remove(c); c.material.map.dispose(); c.material.dispose(); });
  if (!showLabels) return;
  const counts = {};
  state.items.forEach((item) => {
    if (item.type === 'person') return;
    const def = CATALOG[item.type];
    counts[item.type] = (counts[item.type] || 0) + 1;
    const text = def.name + (def.dims ? ` · ${def.dims(item.p)}` : '');
    const c = document.createElement('canvas'); c.width = 512; c.height = 96;
    const g = c.getContext('2d');
    g.font = '700 34px Pretendard, sans-serif';
    const tw = Math.min(500, g.measureText(text).width + 36);
    g.fillStyle = 'rgba(10,9,16,.85)'; roundRect(g, (512 - tw) / 2, 14, tw, 64, 14); g.fill();
    g.strokeStyle = '#FFD400'; g.lineWidth = 3; g.stroke();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 47, 480);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    const obj = meshes.get(item.id);
    const b = new THREE.Box3().setFromObject(obj);
    sp.position.set(item.x, Math.max(b.max.y, 0.5) + 0.6, item.z);
    sp.scale.set(4, 0.75, 1); sp.renderOrder = 10;
    labelGroup.add(sp);
  });
}
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

/* ------------------------------------------------------------------ */
/* UI                                                                 */
/* ------------------------------------------------------------------ */
function buildPalette() {
  const groups = {};
  Object.entries(CATALOG).forEach(([type, d]) => { (groups[d.group] ||= []).push([type, d]); });
  $('#sp-palette').innerHTML = Object.entries(groups).map(([g, list]) => `
    <div class="sp-cat"><h3>${g}</h3><div class="sp-items">
      ${list.map(([t, d]) => `<button data-add="${t}"><span class="ic">${d.icon}</span>${d.name}</button>`).join('')}
    </div></div>`).join('');
  $('#sp-palette').addEventListener('click', (e) => {
    const b = e.target.closest('[data-add]'); if (!b) return;
    const t = controls.target;
    addItem(b.dataset.add, { x: snapV(t.x), z: snapV(t.z) });
    closePanels();
    toast(`${CATALOG[b.dataset.add].name} 추가 — 끌어서 위치를 옮기세요`);
  });
  $('#sp-templates').innerHTML = TEMPLATES.map((t) => `<button data-tpl="${t.key}"><b>${t.name}</b><span>${t.desc}</span></button>`).join('');
  $('#sp-templates').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tpl]'); if (!b) return;
    if (state.items.length > 1 && !confirm('현재 배치를 지우고 템플릿을 불러올까요?')) return;
    loadTemplate(b.dataset.tpl); closePanels();
  });
}

function fieldHTML(prm, val, prefix) {
  const id = `${prefix}-${prm.key}`;
  if (prm.type === 'num') return `<label class="sp-field"><span>${prm.label}</span><span class="ctrl">
      <input type="range" min="${prm.min}" max="${prm.max}" step="${prm.step}" value="${val}" data-k="${prm.key}" data-t="num">
      <input type="number" min="${prm.min}" max="${prm.max}" step="${prm.step}" value="${val}" data-k="${prm.key}" data-t="num" id="${id}">
      <span class="unit">${prm.unit}</span></span></label>`;
  if (prm.type === 'text') return `<label class="sp-field"><span>${prm.label}</span><span class="ctrl"><input type="text" value="${esc(val)}" data-k="${prm.key}" data-t="text" maxlength="60"></span></label>`;
  if (prm.type === 'color') return `<label class="sp-field"><span>${prm.label}</span><span class="ctrl"><input type="color" value="${val}" data-k="${prm.key}" data-t="color"></span></label>`;
  if (prm.type === 'bool') return `<label class="sp-field"><span>${prm.label}</span><span class="ctrl"><input type="checkbox" ${val ? 'checked' : ''} data-k="${prm.key}" data-t="bool"></span></label>`;
  if (prm.type === 'select') return `<label class="sp-field"><span>${prm.label}</span><span class="ctrl"><select data-k="${prm.key}" data-t="text">${prm.options.map((o) => `<option ${o === val ? 'selected' : ''}>${o}</option>`).join('')}</select></span></label>`;
  return '';
}
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function readField(el) {
  const t = el.dataset.t;
  if (t === 'num') { const v = parseFloat(el.value); return Number.isFinite(v) ? v : null; }
  if (t === 'bool') return el.checked;
  return el.value;
}
function syncPair(container, el) {
  if (el.dataset.t !== 'num') return;
  container.querySelectorAll(`[data-k="${el.dataset.k}"]`).forEach((o) => { if (o !== el) o.value = el.value; });
}

function refreshProps() {
  const box = $('#sp-props');
  const item = selectedId && getItem(selectedId);
  if (!item) { box.innerHTML = '<p class="sp-empty">3D 화면에서 품목을 클릭하면<br>크기·색상·문구를 바꿀 수 있습니다.</p>'; return; }
  const def = CATALOG[item.type];
  const common = [num('x', '좌우 위치', -100, 100, 0.1), num('z', '앞뒤 위치', -100, 100, 0.1), num('y', '설치 높이', 0, 15, 0.1), num('rot', '회전', 0, 359, 1, '°')];
  box.innerHTML = `<p class="sp-props-title">${def.icon} ${def.name}</p>
    <p class="sp-props-dim">${def.dims ? def.dims(item.p) : ''}</p>
    <div data-scope="p">${def.params.map((prm) => fieldHTML(prm, item.p[prm.key], 'pp')).join('')}</div>
    <div data-scope="pos" style="margin-top:10px;padding-top:10px;border-top:1px dashed #2A2636">${common.map((prm) => {
      const f = fieldHTML(prm, item[prm.key], 'pos');
      return prm.key === 'x' || prm.key === 'z' ? f.replace(/<input type="range"[^>]*>/, '') : f;
    }).join('')}</div>`;
}
$('#sp-props').addEventListener('input', (e) => {
  const el = e.target; const item = selectedId && getItem(selectedId); if (!item || !el.dataset.k) return;
  const v = readField(el); if (v === null) return;
  syncPair($('#sp-props'), el);
  const scope = el.closest('[data-scope]').dataset.scope;
  if (scope === 'p') {
    item.p[el.dataset.k] = v;
    if (el.dataset.t !== 'text' || e.type === 'input') renderItem(item);
    applyLighting();
    const d = CATALOG[item.type].dims; $('.sp-props-dim').textContent = d ? d(item.p) : '';
  } else {
    item[el.dataset.k] = v;
    placeObject(meshes.get(item.id), item);
  }
  updateSelBox();
});
$('#sp-props').addEventListener('change', () => { if (selectedId) { refreshList(); commit(); } });

function refreshVenue() {
  const v = state.venue;
  $('#sp-venue').innerHTML = `
    ${fieldHTML(num('w', '가로', 8, 120, 1), v.w, 'v')}
    ${fieldHTML(num('d', '세로', 8, 120, 1), v.d, 'v')}
    <label class="sp-field"><span>바닥</span><span class="ctrl"><select data-k="floor" data-t="text">
      ${Object.entries(FLOORS).map(([k, n]) => `<option value="${k}" ${k === v.floor ? 'selected' : ''}>${n}</option>`).join('')}</select></span></label>
    ${fieldHTML(chk('indoor', '실내(벽)'), v.indoor, 'v')}
    ${v.indoor ? fieldHTML(num('wallH', '천장 높이', 3, 20, 0.5), v.wallH, 'v') : ''}`;
}
let venueTimer;
$('#sp-venue').addEventListener('input', (e) => {
  const el = e.target; if (!el.dataset.k) return;
  const val = readField(el); if (val === null) return;
  syncPair($('#sp-venue'), el);
  state.venue[el.dataset.k] = val;
  clearTimeout(venueTimer);
  venueTimer = setTimeout(() => { buildVenue(); if (el.dataset.k === 'indoor') refreshVenue(); }, 60);
});
$('#sp-venue').addEventListener('change', () => commit());

function refreshList() {
  const ul = $('#sp-list');
  const items = state.items.filter((i) => i.type !== 'person');
  $('#sp-count').textContent = `${items.length}개`;
  if (!items.length) { ul.innerHTML = '<li style="cursor:default"><span>아직 배치한 품목이 없습니다</span></li>'; return; }
  ul.innerHTML = items.map((i) => {
    const d = CATALOG[i.type];
    return `<li data-id="${i.id}" class="${i.id === selectedId ? 'sel' : ''}"><span>${d.icon} ${d.name}</span><span>${d.dims ? d.dims(i.p) : ''}</span></li>`;
  }).join('');
}
$('#sp-list').addEventListener('click', (e) => {
  const li = e.target.closest('[data-id]'); if (!li) return;
  const id = +li.dataset.id; select(id);
  const it2 = getItem(id); flyTo(V(it2.x + 8, it2.y + 6, it2.z + 10), V(it2.x, it2.y + 1, it2.z));
});

function refreshUI() { refreshVenue(); refreshProps(); refreshList(); refreshLabels(); updateUndo(); }

/* ------------------------------------------------------------------ */
/* 히스토리·저장·공유                                                    */
/* ------------------------------------------------------------------ */
const serialize = () => JSON.stringify({ v: 1, venue: state.venue, items: state.items.map(({ id, ...r }) => r) });
function restore(json) {
  const data = typeof json === 'string' ? JSON.parse(json) : json;
  state.venue = { ...TEMPLATES[3].venue, ...data.venue };
  state.items = (data.items || []).filter((i) => CATALOG[i.type]).map((i) => ({ id: uid++, type: i.type, x: +i.x || 0, z: +i.z || 0, y: +i.y || 0, rot: +i.rot || 0, p: { ...CATALOG[i.type].defaults, ...i.p } }));
  selectedId = null; $('#sp-selbar').hidden = true;
  buildVenue(); renderAll(); updateSelBox();
}
function commit() {
  const s = serialize();
  if (undoStack[undoStack.length - 1] !== s) { undoStack.push(s); if (undoStack.length > 80) undoStack.shift(); future.length = 0; }
  try { localStorage.setItem('youcan-stage-preview', s); } catch (_) { /* 저장 공간 없음 */ }
  updateUndo(); refreshList(); refreshLabels();
}
function updateUndo() { $('#sp-undo').disabled = undoStack.length < 2; $('#sp-redo').disabled = !future.length; }
function undo() { if (undoStack.length < 2) return; future.push(undoStack.pop()); restore(undoStack[undoStack.length - 1]); persist(); }
function redo() { if (!future.length) return; const s = future.pop(); undoStack.push(s); restore(s); persist(); }
function persist() { try { localStorage.setItem('youcan-stage-preview', undoStack[undoStack.length - 1]); } catch (_) {} updateUndo(); }

function b64encode(str) { return btoa(String.fromCharCode(...new TextEncoder().encode(str))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function b64decode(s) { const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/')); return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))); }
async function compress(str) {
  if (!window.CompressionStream) return 'j' + b64encode(str);
  const buf = await new Response(new Blob([str]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer();
  let bin = ''; new Uint8Array(buf).forEach((b) => { bin += String.fromCharCode(b); });
  return 'z' + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function decompress(s) {
  if (s[0] === 'j') return b64decode(s.slice(1));
  const bin = atob(s.slice(1).replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
}
async function shareLink() {
  const code = await compress(serialize());
  return `${location.origin}${location.pathname}#s=${code}`;
}

function loadTemplate(key) {
  const t = TEMPLATES.find((x) => x.key === key);
  state.venue = { ...t.venue };
  state.items = t.items().map((i) => ({ ...i, id: uid++ }));
  selectedId = null; $('#sp-selbar').hidden = true;
  buildVenue(); renderAll(); updateSelBox(); commit();
  setView('persp');
}

function summaryText(link) {
  const groups = new Map();
  state.items.filter((i) => i.type !== 'person').forEach((i) => {
    const d = CATALOG[i.type];
    const k = `${d.name}${d.dims ? ` (${d.dims(i.p)})` : ''}`;
    groups.set(k, (groups.get(k) || 0) + 1);
  });
  const v = state.venue;
  return [
    '[3D 무대 프리뷰 구성]',
    `행사장: ${v.w}×${v.d}m · ${FLOORS[v.floor]} · ${v.indoor ? '실내' : '야외'}`,
    ...[...groups].map(([k, n]) => `- ${k} × ${n}`),
    '',
    `프리뷰 보기: ${link}`,
  ].join('\n');
}

/* ------------------------------------------------------------------ */
/* 카메라 시점                                                          */
/* ------------------------------------------------------------------ */
let fly = null;
function flyTo(pos, target, ms = 700) {
  fly = { p0: camera.position.clone(), t0: controls.target.clone(), p1: pos, t1: target, start: performance.now(), ms };
}
function stageCenter() {
  const st = state.items.find((i) => i.type === 'stage');
  return st ? { x: st.x, z: st.z, h: st.p.h, d: st.p.d } : { x: 0, z: -state.venue.d / 4, h: 0, d: 4 };
}
function setView(view) {
  document.querySelectorAll('#sp-views button').forEach((b) => b.classList.toggle('on', b.dataset.view === view));
  const v = state.venue, s = stageCenter(), M2 = Math.max(v.w, v.d);
  if (view === 'persp') flyTo(V(v.w * 0.55, M2 * 0.42, v.d * 0.75), V(s.x * 0.5, 1.5, s.z * 0.5));
  if (view === 'audience') flyTo(V(s.x, 2.2, Math.min(v.d / 2 - 1, s.z + 24)), V(s.x, s.h + 2.5, s.z));
  if (view === 'stage') flyTo(V(s.x, s.h + 1.65, s.z - s.d / 2 + 0.8), V(s.x, 1.2, s.z + 20));
  if (view === 'top') flyTo(V(0, M2 * 1.25, 0.01), V(0, 0, 0));
  if (view === 'side') flyTo(V(v.w * 0.75 + 6, 4, 0), V(0, 2, 0));
}
document.querySelectorAll('#sp-views button').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));

/* ------------------------------------------------------------------ */
/* 버튼·단축키                                                          */
/* ------------------------------------------------------------------ */
$('#sp-night').addEventListener('click', () => { state.venue.night = !state.venue.night; applyLighting(); commit(); });
$('#sp-labels').addEventListener('click', (e) => { showLabels = !showLabels; e.currentTarget.classList.toggle('on', showLabels); refreshLabels(); });
$('#sp-snap').addEventListener('click', (e) => { snap = !snap; e.currentTarget.classList.toggle('on', snap); toast(snap ? '0.5m 격자 맞춤 켜짐' : '격자 맞춤 꺼짐 (1cm 단위)'); });
$('#sp-undo').addEventListener('click', undo);
$('#sp-redo').addEventListener('click', redo);
$('#sp-help-x').addEventListener('click', () => { $('#sp-help').classList.add('hidden'); try { localStorage.setItem('youcan-sp-help', '1'); } catch (_) {} });
try { if (localStorage.getItem('youcan-sp-help')) $('#sp-help').classList.add('hidden'); } catch (_) {}

$('#sp-selbar').addEventListener('click', (e) => {
  const a = e.target.closest('[data-act]')?.dataset.act; if (!a || !selectedId) return;
  if (a === 'rotl') rotate(selectedId, -15);
  if (a === 'rotr') rotate(selectedId, 15);
  if (a === 'dup') duplicate(selectedId);
  if (a === 'del') removeItem(selectedId);
  if (a === 'desel') select(null);
});

window.addEventListener('keydown', (e) => {
  const tag = (e.target.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
  if (!selectedId) return;
  const item = getItem(selectedId);
  const step = e.shiftKey ? 0.1 : 0.5;
  const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
  if (moves[e.key]) {
    e.preventDefault();
    item.x = Math.round((item.x + moves[e.key][0]) * 100) / 100; item.z = Math.round((item.z + moves[e.key][1]) * 100) / 100;
    placeObject(meshes.get(item.id), item); updateSelBox(); refreshProps(); commit();
  } else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeItem(selectedId); }
  else if (e.key.toLowerCase() === 'q') rotate(selectedId, -15);
  else if (e.key.toLowerCase() === 'e') rotate(selectedId, 15);
  else if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicate(selectedId); }
  else if (e.key === 'Escape') select(null);
});

/* ------------------------------------------------------------------ */
/* 화질 모드 · 자동 회전 · PNG 렌더                                      */
/* ------------------------------------------------------------------ */
function refreshMaterials() {
  scene.traverse((o) => { (Array.isArray(o.material) ? o.material : o.material ? [o.material] : []).forEach((m) => { m.needsUpdate = true; }); });
}
function setQuality(q) {
  quality = q;
  const hq = q !== 'lite';
  renderer.shadowMap.enabled = hq;
  renderer.setPixelRatio(hq ? Math.min(DPR, 2) : LITE_PR);
  refreshMaterials(); applyLighting(); resize();
  const b = $('#sp-quality');
  b.textContent = hq ? '✨ 고화질' : '⚡ 가볍게';
  b.classList.toggle('on', hq);
  b.title = hq ? '고화질 실시간 보기(그림자·조명) — 눌러서 가볍게' : '가벼운 보기 — 눌러서 고화질(그림자·조명)';
}
$('#sp-quality').addEventListener('click', () => {
  setQuality(quality === 'lite' ? 'hq' : 'lite');
  toast(quality === 'lite' ? '가벼운 모드: 부드럽게 돌려보기' : '고화질 모드: 그림자·조명 표시 (기기에 따라 느릴 수 있음)');
});

function autoRotate(on) {
  if (controls.autoRotate === on) return;
  controls.autoRotate = on;
  $('#sp-rotate').classList.toggle('on', on);
  if (on) {
    // 무대 중심을 기준으로 돌기
    const s = stageCenter();
    flyTo(camera.position.clone(), V(s.x, Math.max(1.5, s.h + 1), s.z * 0.6), 500);
  }
  invalidate();
}
$('#sp-rotate').addEventListener('click', () => autoRotate(!controls.autoRotate));

const logoImg = new Image();
logoImg.src = '/assets/logo.png';
const RENDER_SIZES = {
  fhd: () => [1920, 1080],
  '4k': () => [3840, 2160],
  screen: () => fitAspect(1920),
  square: () => [2048, 2048],
  story: () => [1080, 1920],
};
function fitAspect(longEdge) {
  const a = camera.aspect;
  return a >= 1 ? [longEdge, Math.round(longEdge / a)] : [Math.round(longEdge * a), longEdge];
}
let lastRender = null;

async function renderPNG(sizeKey, watermark) {
  let [w, h] = RENDER_SIZES[sizeKey]();
  const maxSide = Math.min(renderer.capabilities.maxTextureSize, IS_MOBILE ? 4096 : 8192);
  // 휴대폰은 안티에일리어싱을 끄고 2배로 그린 뒤 줄여서 계단 현상을 없앤다
  let ss = IS_MOBILE ? 2 : 1;
  while (Math.max(w, h) * ss > maxSide && ss > 1) ss -= 0.5;
  if (Math.max(w, h) * ss > maxSide) { const k = maxSide / Math.max(w, h); w = Math.floor(w * k); h = Math.floor(h * k); }
  const rw = Math.round(w * ss), rh = Math.round(h * ss);

  const prev = { q: quality, fov: camera.fov, aspect: camera.aspect, sel: selBox.visible, limit: spotLimit };
  // 화면과 비율이 달라도 좌우 시야는 유지
  const hfov = 2 * Math.atan(Math.tan((camera.fov * DEG) / 2) * camera.aspect);
  const newAspect = rw / rh;
  camera.fov = Math.min(80, (2 * Math.atan(Math.tan(hfov / 2) / newAspect)) / DEG);
  spotLimit = 16;
  sun.shadow.mapSize.set(4096, 4096); sun.shadow.map?.dispose(); sun.shadow.map = null;
  quality = 'render';
  renderer.shadowMap.enabled = true; refreshMaterials(); applyLighting();
  selBox.visible = false;
  renderer.setPixelRatio(1);
  renderer.setSize(rw, rh, false);
  camera.aspect = newAspect; camera.updateProjectionMatrix();
  renderer.render(scene, camera);

  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  const g = out.getContext('2d');
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(renderer.domElement, 0, 0, rw, rh, 0, 0, w, h);

  // 원래 상태로 복구
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.map?.dispose(); sun.shadow.map = null;
  spotLimit = prev.limit;
  camera.fov = prev.fov; camera.aspect = prev.aspect; camera.updateProjectionMatrix();
  setQuality(prev.q);
  selBox.visible = prev.sel;

  if (watermark) {
    const lh = Math.round(h * 0.07);
    const pad = Math.round(h * 0.03);
    if (logoImg.complete && logoImg.naturalWidth) {
      const lw = (logoImg.naturalWidth / logoImg.naturalHeight) * lh;
      g.globalAlpha = 0.92; g.drawImage(logoImg, w - lw - pad, h - lh - pad, lw, lh); g.globalAlpha = 1;
    }
    g.font = `600 ${Math.round(h * 0.018)}px Pretendard, sans-serif`;
    g.fillStyle = 'rgba(255,255,255,.75)'; g.textAlign = 'left'; g.textBaseline = 'bottom';
    g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 6;
    g.fillText('유캔스테이지 3D 무대 프리뷰 · 배치 참고용 이미지', pad, h - pad);
    g.shadowBlur = 0;
  }
  const blob = await new Promise((r) => out.toBlob(r, 'image/png'));
  return { blob, w, h };
}

const rModal = $('#sp-render-modal');
function openRender() {
  closePanels();
  rModal.hidden = false;
  $('#sp-render-msg').textContent = IS_MOBILE ? '휴대폰은 FHD를 권장합니다. 4K는 기기에 따라 오래 걸릴 수 있습니다.' : '';
}
function closeRender() { rModal.hidden = true; }
$('#sp-shot').addEventListener('click', openRender);
$('#sp-render').addEventListener('click', openRender);
document.querySelectorAll('[data-render]').forEach((b) => b.addEventListener('click', openRender));
$('#sp-render-close').addEventListener('click', closeRender);
rModal.addEventListener('click', (e) => { if (e.target === rModal) closeRender(); });
$('#sp-render-go').addEventListener('click', async () => {
  const go = $('#sp-render-go');
  const sizeKey = rModal.querySelector('input[name=rsize]:checked').value;
  go.disabled = true; go.textContent = '렌더링 중…';
  $('#sp-render-msg').textContent = '그림자와 조명을 계산하고 있습니다.';
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 40))); // 안내 문구가 먼저 보이도록
  try {
    const { blob, w, h } = await renderPNG(sizeKey, $('#sp-wm').checked);
    if (lastRender) URL.revokeObjectURL(lastRender.url);
    const name = `유캔스테이지_무대프리뷰_${new Date().toISOString().slice(0, 10)}_${w}x${h}.png`;
    lastRender = { url: URL.createObjectURL(blob), blob, name };
    $('#sp-render-preview').innerHTML = `<img src="${lastRender.url}" alt="렌더 결과">`;
    const dl = $('#sp-render-dl'); dl.href = lastRender.url; dl.download = name; dl.hidden = false;
    const file = new File([blob], name, { type: 'image/png' });
    $('#sp-render-share').hidden = !(navigator.canShare && navigator.canShare({ files: [file] }));
    $('#sp-render-msg').textContent = `${w}×${h} PNG 완성` + (IS_MOBILE ? ' · 이미지를 길게 눌러 사진에 저장할 수도 있습니다.' : '');
  } catch (err) {
    console.error(err);
    $('#sp-render-msg').textContent = '렌더에 실패했습니다. 더 작은 크기(FHD)로 다시 시도해 주세요.';
  } finally {
    go.disabled = false; go.textContent = '다시 렌더';
    invalidate();
  }
});
$('#sp-render-share').addEventListener('click', async () => {
  if (!lastRender) return;
  try { await navigator.share({ files: [new File([lastRender.blob], lastRender.name, { type: 'image/png' })], title: '무대 프리뷰' }); } catch (_) { /* 사용자가 취소 */ }
});
$('#sp-share').addEventListener('click', async () => {
  const link = await shareLink();
  try { await navigator.clipboard.writeText(link); toast('공유 링크를 복사했습니다'); }
  catch (_) { prompt('아래 링크를 복사해 공유하세요', link); }
  window.history.replaceState(null, "", link);
});
$('#sp-clear').addEventListener('click', () => {
  if (!confirm('배치한 품목을 모두 지울까요? (행사장 설정은 유지됩니다)')) return;
  state.items = []; select(null); renderAll(); commit();
});
$('#sp-quote').addEventListener('click', async () => {
  const link = await shareLink();
  try { sessionStorage.setItem('youcan-stage-preview-inquiry', summaryText(link)); } catch (_) {}
  location.href = '/#contact';
});

// 모바일 패널
function closePanels() { document.querySelectorAll('.sp-panel.open').forEach((p) => p.classList.remove('open')); }
document.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => { closePanels(); $('#' + b.dataset.open).classList.add('open'); }));
document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closePanels));

let toastTimer;
function toast(msg) {
  const t = $('#sp-toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

/* ------------------------------------------------------------------ */
/* 렌더 루프                                                           */
/* ------------------------------------------------------------------ */
function resize() {
  const w = wrap.clientWidth, h = wrap.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  invalidate();
}
new ResizeObserver(resize).observe(wrap);

// 화면이 바뀔 때만 다시 그린다(가만히 있을 때는 GPU·배터리를 쓰지 않음)
function invalidate() { dirty = 2; }
['pointerdown', 'pointerup', 'keydown', 'input', 'change', 'click'].forEach((ev) => document.addEventListener(ev, invalidate, { capture: true, passive: true }));
renderer.domElement.addEventListener('pointermove', invalidate, { passive: true });
renderer.domElement.addEventListener('wheel', invalidate, { passive: true });

function tick(now) {
  let changed = false;
  if (fly) {
    const t = Math.min(1, (now - fly.start) / fly.ms), k = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    camera.position.lerpVectors(fly.p0, fly.p1, k);
    controls.target.lerpVectors(fly.t0, fly.t1, k);
    if (t >= 1) fly = null;
    changed = true;
  }
  if (controls.update()) changed = true;
  if (changed || dirty > 0) {
    renderer.render(scene, camera);
    if (dirty > 0) dirty--;
  }
  requestAnimationFrame(tick);
}

/* ------------------------------------------------------------------ */
/* 시작                                                                */
/* ------------------------------------------------------------------ */
async function init() {
  buildPalette();
  try { await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]); } catch (_) {}
  let loaded = false;
  const m = location.hash.match(/#s=([\w-]+)/);
  if (m) {
    try { restore(await decompress(m[1])); loaded = true; toast('공유된 무대 구성을 불러왔습니다'); } catch (err) { console.warn('공유 링크 해석 실패', err); }
  }
  if (!loaded) {
    try { const saved = localStorage.getItem('youcan-stage-preview'); if (saved) { restore(saved); loaded = true; } } catch (_) {}
  }
  if (!loaded) loadTemplate('festival');
  else { commit(); setView('persp'); }
  $('#sp-loading').remove();
  if (IS_MOBILE) $('#sp-help').classList.add('hidden');
  resize();
  requestAnimationFrame(tick);
}
init();

// 디버그·테스트용
window.__stagePreview = { state, addItem, loadTemplate, setView, serialize, select, camera, THREE, renderPNG, setQuality, get quality() { return quality; } };
