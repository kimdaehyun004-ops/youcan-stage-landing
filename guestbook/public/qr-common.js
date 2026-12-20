// QR 공용 함수 — /qr 안내 화면과 /display 모서리 QR에서 함께 사용
// 의존: /vendor/qrcode.js (qrcode-generator, MIT, Kazuhiko Arase)
(function (global) {
  'use strict';
  qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8']; // 한글 SSID 대응

  // QR을 SVG 문자열로 (어떤 크기로 키워도 선명함 → LED/인쇄 모두 OK)
  function qrSvg(text, { dark = '#000', light = '#fff', margin = 2, ecc = 'M' } = {}) {
    const qr = qrcode(0, ecc);
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    const size = n + margin * 2;
    let d = '';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (qr.isDark(r, c)) d += `M${c + margin},${r + margin}h1v1h-1z`;
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" style="display:block;width:100%;height:100%">` +
      `<rect width="${size}" height="${size}" fill="${light}"/><path d="${d}" fill="${dark}"/></svg>`;
  }

  // 휴대폰 카메라로 찍으면 Wi-Fi에 바로 연결되는 표준 포맷
  // WIFI:T:WPA;S:<이름>;P:<비밀번호>;;  — 특수문자(\ ; , : ")는 역슬래시로 이스케이프
  function wifiString(s) {
    const esc = (v) => String(v || '').replace(/([\\;,:"])/g, '\\$1');
    const t = s.security === 'nopass' || !s.password ? 'nopass' : s.security || 'WPA';
    return `WIFI:T:${t};S:${esc(s.ssid)};${t === 'nopass' ? '' : `P:${esc(s.password)};`};`;
  }

  // QR에 넣을 작성 페이지 주소: 지금 IP 주소로 접속 중이면 그 주소를, localhost면 서버가 알려준 공유기 주소를 사용
  async function loadQrInfo() {
    const [info, settings] = await Promise.all([
      fetch('/api/info', { cache: 'no-store' }).then((r) => r.json()),
      fetch('/api/settings', { cache: 'no-store' }).then((r) => r.json()),
    ]);
    let padUrl = info.padUrl;
    const h = location.hostname;
    if (!settings.host && h !== 'localhost' && h !== '127.0.0.1' && h !== '::1') padUrl = `${location.protocol}//${location.host}/pad`;
    return { info, settings, padUrl };
  }

  global.GuestbookQR = { qrSvg, wifiString, loadQrInfo };
})(window);
