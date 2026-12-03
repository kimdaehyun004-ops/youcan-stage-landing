/*
 * 한 숟갈 — 일러스트 세트 (인라인 SVG)
 * 굵은 갈색 외곽선 + 따뜻한 플랫 컬러 스타일. 외부 이미지 파일 없이 동작.
 */
(function () {
  'use strict';
  const OL = '#2a1406';
  const S = `stroke="${OL}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;
  const S2 = `stroke="${OL}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"`;

  const svg = (vb, body, cls) => `<svg class="art ${cls || ''}" viewBox="${vb}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${body}</svg>`;

  /* ---------- 재료 ---------- */
  const ITEMS = {
    meat: `
      <ellipse cx="50" cy="90" rx="30" ry="4" fill="rgba(0,0,0,.25)"/>
      <path d="M58 58 L78 78" stroke="${OL}" stroke-width="12" stroke-linecap="round"/>
      <path d="M58 58 L78 78" stroke="#fff3df" stroke-width="6" stroke-linecap="round"/>
      <circle cx="83" cy="74" r="7" fill="#fff3df" ${S}/>
      <circle cx="74" cy="84" r="7" fill="#fff3df" ${S}/>
      <path d="M78 79 L80 77" stroke="#fff3df" stroke-width="6"/>
      <path d="M28 20 C48 8 76 24 72 46 C70 60 60 66 48 68 C32 70 18 58 17 43 C16 32 20 24 28 20Z" fill="#c8622a" ${S}/>
      <path d="M27 27 C40 18 58 22 64 32" stroke="#f2a663" stroke-width="5" fill="none" stroke-linecap="round"/>
      <path d="M24 46 C30 56 42 60 54 58" stroke="#93421a" stroke-width="3" fill="none" stroke-linecap="round" opacity=".7"/>
      <circle cx="40" cy="38" r="2.4" fill="#93421a"/><circle cx="52" cy="44" r="2" fill="#93421a"/><circle cx="34" cy="48" r="1.8" fill="#93421a"/>`,

    lobster: `
      <ellipse cx="50" cy="92" rx="28" ry="4" fill="rgba(0,0,0,.25)"/>
      <path d="M44 30 C34 16 28 10 18 8" stroke="${OL}" stroke-width="2.5" fill="none" stroke-linecap="round"/>
      <path d="M56 30 C66 16 72 10 82 8" stroke="${OL}" stroke-width="2.5" fill="none" stroke-linecap="round"/>
      <path d="M38 46 C22 44 12 30 18 16 C24 24 30 26 34 22 C30 32 34 38 40 40Z" fill="#e8483a" ${S}/>
      <path d="M62 46 C78 44 88 30 82 16 C76 24 70 26 66 22 C70 32 66 38 60 40Z" fill="#e8483a" ${S}/>
      <path d="M40 74 C40 82 60 82 60 74 L58 66 L42 66Z" fill="#d43a2e" ${S}/>
      <path d="M38 82 L50 92 L62 82 C58 86 42 86 38 82Z" fill="#e8483a" ${S}/>
      <ellipse cx="50" cy="52" rx="15" ry="19" fill="#ef5a45" ${S}/>
      <path d="M38 58 h24 M39 64 h22" stroke="#b42d22" stroke-width="2.5"/>
      <path d="M43 42 C46 38 54 38 57 42" stroke="#ff9a85" stroke-width="3" fill="none" stroke-linecap="round"/>
      <circle cx="44" cy="33" r="4" fill="#fff" ${S}/><circle cx="56" cy="33" r="4" fill="#fff" ${S}/>
      <circle cx="44.5" cy="33.5" r="1.6" fill="${OL}"/><circle cx="56.5" cy="33.5" r="1.6" fill="${OL}"/>
      <path d="M32 54 L24 60 M32 62 L25 68 M68 54 L76 60 M68 62 L75 68" stroke="${OL}" stroke-width="2.5" stroke-linecap="round"/>`,

    poison: `
      <ellipse cx="50" cy="92" rx="28" ry="4" fill="rgba(0,0,0,.25)"/>
      <path d="M40 18 h20 v16 C72 40 80 52 78 64 C76 80 64 88 50 88 C36 88 24 80 22 64 C20 52 28 40 40 34Z" fill="#3b2c52" ${S}/>
      <path d="M25 58 C34 52 44 62 52 56 C60 50 68 56 76 56 C78 74 66 86 50 86 C34 86 22 76 25 58Z" fill="#9a5cf0"/>
      <path d="M40 18 h20 v16 C72 40 80 52 78 64 C76 80 64 88 50 88 C36 88 24 80 22 64 C20 52 28 40 40 34Z" fill="none" ${S}/>
      <rect x="37" y="8" width="26" height="12" rx="3" fill="#b07a48" ${S}/>
      <path d="M30 50 C28 58 28 66 32 72" stroke="#ffffff" stroke-width="3.5" fill="none" stroke-linecap="round" opacity=".55"/>
      <circle cx="50" cy="63" r="11" fill="#f4eefe" ${S}/>
      <rect x="44" y="70" width="12" height="7" rx="2" fill="#f4eefe" ${S}/>
      <circle cx="46" cy="62" r="2.8" fill="${OL}"/><circle cx="54" cy="62" r="2.8" fill="${OL}"/>
      <path d="M48 73 v4 M52 73 v4" stroke="${OL}" stroke-width="1.8"/>
      <circle cx="62" cy="46" r="3" fill="#c79bff" opacity=".9"/><circle cx="68" cy="38" r="2" fill="#c79bff" opacity=".7"/>`,

    chili: `
      <ellipse cx="52" cy="92" rx="28" ry="4" fill="rgba(0,0,0,.25)"/>
      <path d="M30 32 C22 54 34 78 64 86 C72 88 76 82 70 77 C52 70 44 52 47 35 C48 26 35 22 30 32Z" fill="#e8392d" ${S}/>
      <path d="M33 38 C30 52 36 66 50 74" stroke="#ff8a6e" stroke-width="4" fill="none" stroke-linecap="round"/>
      <path d="M27 32 C28 24 38 20 48 25 C46 32 38 34 27 32Z" fill="#4caf50" ${S}/>
      <path d="M38 24 C38 16 44 10 52 10" stroke="${OL}" stroke-width="7" fill="none" stroke-linecap="round"/>
      <path d="M38 24 C38 16 44 10 52 10" stroke="#3d8b40" stroke-width="3.5" fill="none" stroke-linecap="round"/>
      <path d="M72 40 C66 34 70 26 74 22 C74 30 82 30 80 40 C79 46 73 46 72 40Z" fill="#ffb547" ${S}/>
      <path d="M84 56 C80 52 82 46 85 44 C85 49 90 50 89 56 C88 59 85 59 84 56Z" fill="#ff7a45" ${S}/>`,

    herb: `
      <ellipse cx="50" cy="92" rx="26" ry="4" fill="rgba(0,0,0,.25)"/>
      <path d="M50 86 C50 70 50 56 48 40" stroke="${OL}" stroke-width="6" fill="none" stroke-linecap="round"/>
      <path d="M50 86 C50 70 50 56 48 40" stroke="#4d8f3a" stroke-width="3" fill="none" stroke-linecap="round"/>
      <path d="M48 42 C30 40 18 26 22 10 C38 12 50 24 48 42Z" fill="#6cc04a" ${S}/>
      <path d="M48 40 C40 30 32 22 24 13" stroke="#3f7f2c" stroke-width="2.5" fill="none" stroke-linecap="round"/>
      <path d="M50 58 C66 58 80 46 80 28 C62 28 50 40 50 58Z" fill="#8fd65f" ${S}/>
      <path d="M51 56 C58 46 66 38 77 31" stroke="#4d8f3a" stroke-width="2.5" fill="none" stroke-linecap="round"/>
      <path d="M50 72 C38 74 28 68 24 58 C36 54 46 60 50 72Z" fill="#6cc04a" ${S}/>
      <path d="M40 74 h20" stroke="#c99a5b" stroke-width="7" stroke-linecap="round"/>
      <path d="M40 74 h20" stroke="${OL}" stroke-width="1.5" stroke-linecap="round" opacity=".5"/>
      <path d="M78 62 l3 -9 l3 9 l9 3 l-9 3 l-3 9 l-3 -9 l-9 -3Z" fill="#fff6b0" ${S2}/>`,

    spice: `
      <ellipse cx="50" cy="92" rx="24" ry="4" fill="rgba(0,0,0,.25)"/>
      <path d="M40 26 C30 18 40 10 34 2" stroke="#b48cff" stroke-width="4" fill="none" stroke-linecap="round" opacity=".85"/>
      <path d="M56 24 C64 16 54 10 62 2" stroke="#b48cff" stroke-width="4" fill="none" stroke-linecap="round" opacity=".6"/>
      <path d="M34 34 h32 l4 50 C70 88 30 88 30 84Z" fill="#e8ddd0" ${S}/>
      <path d="M32 56 h36 l1.5 22 h-39Z" fill="#7a5a9a"/>
      <path d="M34 34 h32 l4 50 C70 88 30 88 30 84Z" fill="none" ${S}/>
      <path d="M34 22 h32 v12 h-32Z" fill="#9aa3ad" ${S}/>
      <path d="M36 22 C36 14 64 14 64 22Z" fill="#b8c0c8" ${S}/>
      <circle cx="44" cy="18" r="1.6" fill="${OL}"/><circle cx="50" cy="17" r="1.6" fill="${OL}"/><circle cx="56" cy="18" r="1.6" fill="${OL}"/>
      <text x="50" y="72" text-anchor="middle" font-size="16" font-weight="900" fill="#f4eefe" font-family="sans-serif">?</text>
      <path d="M38 40 v12" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".6"/>`,
  };

  const CARD_BG = {
    meat: ['#5a3418', '#3a2010'],
    lobster: ['#5a1f1a', '#3a1210'],
    poison: ['#3a2560', '#21143a'],
    chili: ['#5c1c14', '#3a0f0a'],
    herb: ['#244a22', '#142c14'],
    spice: ['#3d3448', '#241e2c'],
  };

  function item(type, cls) {
    return svg('0 0 100 100', ITEMS[type] || '', 'item ' + (cls || ''));
  }

  /* ---------- 냄비 ---------- */
  function wisp(x, color, delay) {
    return `<path class="wisp" style="animation-delay:${delay}s" d="M${x} 26 C${x - 7} 18 ${x + 7} 12 ${x} 2" stroke="${color}" stroke-width="4.5" fill="none" stroke-linecap="round"/>`;
  }

  /*
   * opts: { open:bool, suspicious:number, chili:bool, steam:bool, soup:'good'|'bad'|'mixed'|'empty' }
   */
  function pot(opts) {
    const o = opts || {};
    let steam = '';
    if (!o.open) {
      const colors = [];
      const sus = Math.min(3, o.suspicious || 0);
      for (let i = 0; i < sus; i++) colors.push('#b48cff');
      if (o.chili) colors.push('#ff5a3c');
      if (o.steam && colors.length < 2) while (colors.length < 2) colors.push('rgba(255,240,225,.75)');
      const xs = [[60], [48, 72], [40, 60, 80], [34, 52, 70, 88]][Math.max(0, colors.length - 1)] || [];
      steam = colors.map((c, i) => wisp(xs[i], c, i * 0.35)).join('');
    }
    const soupColor = { good: '#f0a040', bad: '#8a4fd8', mixed: '#c0703f', empty: '#5a3a26' }[o.soup || 'good'];
    const lid = o.open
      ? `<ellipse cx="60" cy="46" rx="40" ry="6.5" fill="${soupColor}" ${S}/>
         <path d="M34 46 C40 43 48 43 52 46" stroke="#fff" stroke-width="2.5" opacity=".45" fill="none" stroke-linecap="round"/>
         ${o.soup === 'bad' ? `<circle cx="70" cy="45" r="3" fill="#c79bff"/><circle cx="78" cy="47" r="2" fill="#c79bff"/>` : ''}`
      : `<path d="M20 44 C24 26 96 26 100 44Z" fill="#b8703f" ${S}/>
         <path d="M30 38 C38 31 52 29 62 30" stroke="#e8a676" stroke-width="3.5" fill="none" stroke-linecap="round"/>
         <ellipse cx="60" cy="27" rx="9" ry="5" fill="#6b3a1e" ${S}/>
         <ellipse cx="60" cy="44" rx="41" ry="5" fill="#9a5a32" ${S}/>`;
    return svg('0 0 120 100', `
      <ellipse cx="60" cy="92" rx="42" ry="5" fill="rgba(0,0,0,.3)"/>
      ${steam}
      <path d="M6 52 h16 v10 h-16 a5 5 0 0 1 0-10Z" fill="#6b3a1e" ${S}/>
      <path d="M114 52 h-16 v10 h16 a5 5 0 0 0 0-10Z" fill="#6b3a1e" ${S}/>
      <path d="M17 46 L22 78 C24 90 96 90 98 78 L103 46Z" fill="#c4743f" ${S}/>
      <path d="M27 54 C29 66 32 74 38 80" stroke="#eaa774" stroke-width="4" fill="none" stroke-linecap="round"/>
      <path d="M20 62 C40 66 80 66 100 62" stroke="#9a5a32" stroke-width="3" fill="none"/>
      ${o.chili && !o.open ? `<path d="M50 74 C46 70 49 64 52 62 C52 66 57 67 56 72 C55 76 51 76 50 74Z M64 74 C61 71 63 66 66 64 C66 67 70 68 69 72 C68 75 65 75 64 74Z" fill="#ff7a45" ${S2}/>` : ''}
      ${lid}`, 'pot-art' + (o.open ? ' open' : ''));
  }

  /* ---------- 로고 / 캐릭터 ---------- */
  const logo = () => svg('0 0 120 120', `
    <ellipse cx="62" cy="110" rx="34" ry="5" fill="rgba(0,0,0,.3)"/>
    <path class="wisp" d="M36 26 C30 18 42 12 36 4" stroke="#fff0e1" stroke-width="4" fill="none" stroke-linecap="round" opacity=".8"/>
    <path class="wisp" style="animation-delay:.4s" d="M52 22 C46 14 58 8 52 0" stroke="#b48cff" stroke-width="4" fill="none" stroke-linecap="round" opacity=".9"/>
    <path d="M60 58 L98 102" stroke="${OL}" stroke-width="14" stroke-linecap="round"/>
    <path d="M60 58 L98 102" stroke="#d9c2a7" stroke-width="8" stroke-linecap="round"/>
    <path d="M66 66 L94 98" stroke="#fff6ea" stroke-width="2.5" stroke-linecap="round" opacity=".7"/>
    <ellipse cx="44" cy="46" rx="32" ry="24" transform="rotate(-38 44 46)" fill="#e8d6c0" ${S}/>
    <ellipse cx="44" cy="45" rx="25" ry="18" transform="rotate(-38 44 45)" fill="#f0a040" ${S}/>
    <path d="M30 46 C34 38 42 34 50 34" stroke="#ffd59a" stroke-width="3.5" fill="none" stroke-linecap="round"/>
    <circle cx="50" cy="48" r="4.5" fill="#9a5cf0" ${S2}/>
    <circle cx="40" cy="52" r="3" fill="#c8622a"/><circle cx="46" cy="40" r="2.4" fill="#4caf50"/>
    <path d="M92 22 l3 -9 l3 9 l9 3 l-9 3 l-3 9 l-3 -9 l-9 -3Z" fill="#ffd36b" ${S2}/>`, 'logo-art');

  const ghost = () => svg('0 0 60 60', `
    <path d="M14 52 V30 a16 16 0 0 1 32 0 V52 l-5 -4 -5 4 -5 -4 -6 4 -5 -4Z" fill="#ece4fb" ${S}/>
    <circle cx="22" cy="14" r="7" fill="#fff" ${S}/><circle cx="38" cy="14" r="7" fill="#fff" ${S}/><circle cx="30" cy="10" r="8" fill="#fff" ${S}/>
    <rect x="18" y="16" width="24" height="7" rx="2" fill="#fff" ${S}/>
    <ellipse cx="24" cy="33" rx="2.6" ry="3.4" fill="${OL}"/><ellipse cx="36" cy="33" rx="2.6" ry="3.4" fill="${OL}"/>
    <ellipse cx="20" cy="39" rx="3" ry="1.8" fill="#ffb3c7"/><ellipse cx="40" cy="39" rx="3" ry="1.8" fill="#ffb3c7"/>
    <path d="M27 40 C29 42 31 42 33 40" stroke="${OL}" stroke-width="2" fill="none" stroke-linecap="round"/>`, 'ghost-art');

  const chef = (color) => svg('0 0 60 60', `
    <circle cx="30" cy="38" r="16" fill="${color}" ${S}/>
    <circle cx="20" cy="14" r="7" fill="#fff" ${S}/><circle cx="40" cy="14" r="7" fill="#fff" ${S}/><circle cx="30" cy="10" r="8" fill="#fff" ${S}/>
    <rect x="17" y="16" width="26" height="8" rx="2" fill="#fff" ${S}/>
    <circle cx="24" cy="37" r="2.4" fill="${OL}"/><circle cx="36" cy="37" r="2.4" fill="${OL}"/>
    <path d="M26 44 C28 46 32 46 34 44" stroke="${OL}" stroke-width="2" fill="none" stroke-linecap="round"/>`, 'chef-art');

  const bot = () => svg('0 0 60 60', `
    <path d="M30 6 v8" stroke="${OL}" stroke-width="3"/><circle cx="30" cy="6" r="4" fill="#ffb547" ${S}/>
    <rect x="12" y="16" width="36" height="32" rx="9" fill="#9fb3c8" ${S}/>
    <rect x="18" y="24" width="24" height="12" rx="5" fill="#26323e" ${S2}/>
    <circle cx="25" cy="30" r="2.6" fill="#7bd88f"/><circle cx="35" cy="30" r="2.6" fill="#7bd88f"/>
    <path d="M24 42 h12" stroke="${OL}" stroke-width="2.5" stroke-linecap="round"/>`, 'chef-art');

  const CHEF_COLORS = ['#ffcf9e', '#9ed8ff', '#c7f29b', '#ffb3c7', '#d7b8ff', '#ffe28a', '#9ff0d8', '#ffa98a'];

  /* 문장 안에 넣는 작은 아이콘 */
  function icon(type) {
    return `<span class="ic">${item(type)}</span>`;
  }

  window.HansutgalArt = { item, pot, logo, ghost, chef, bot, icon, CARD_BG, CHEF_COLORS };
})();
