/* 한 숟갈 — 화면/조작 */
(function () {
  'use strict';
  const G = window.HansutgalGame;
  const { Host, Client } = window.HansutgalNet;
  const CARDS = G.CARDS;
  const ART = window.HansutgalArt;

  const $ = sel => document.querySelector(sel);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const card = t => `${ART.icon(t)}${CARDS[t].name}`;

  const PHASES = {
    lobby: '🏠 대기실', cook: '👩‍🍳 몰래 요리', bid: '💰 시식권 경매', taste: '🥄 시식',
    talk: '💬 수다 타임', spoon: '🍽️ 숟가락 놓기', reveal: '🔔 공개', end: '🏁 결과',
  };

  const app = {
    mode: null,       // 'host' | 'client' | 'local'
    pid: null,
    view: null,
    game: null,       // host/local 전용
    host: null,
    client: null,
    code: null,
    deadline: 0,
    selCard: null,
    lastPhaseKey: '',
    chatSeen: 0,
    lastVersion: -1,
  };

  /* ---------- 공통 ---------- */
  function myPid() {
    // 탭마다 다른 ID (새로고침하면 같은 ID로 재접속)
    let id = sessionStorage.getItem('hsg-pid');
    if (!id) { id = 'p-' + Math.random().toString(36).slice(2, 10); sessionStorage.setItem('hsg-pid', id); }
    return id;
  }
  function myName() {
    const n = $('#name-input').value.trim();
    if (n) localStorage.setItem('hsg-name', n);
    return n;
  }
  function toast(msg, ms = 2200) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => (t.hidden = true), ms);
  }
  function homeError(msg) {
    const e = $('#home-error');
    e.textContent = msg || '';
    e.hidden = !msg;
  }
  function show(screen) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    $('#screen-' + screen).classList.add('active');
  }
  function busy(on) {
    ['#btn-create', '#btn-join', '#btn-local'].forEach(s => ($(s).disabled = on));
  }

  function send(a) {
    if (app.mode === 'client') app.client.send(a);
    else {
      const r = G.act(app.game, app.pid, a, Date.now());
      if (r && r.error) toast(r.error);
      hostSync();
    }
  }

  /* ---------- 방장 / 혼자 연습 ---------- */
  function startHosting(local) {
    const name = myName();
    if (!name) { homeError('닉네임을 먼저 입력해 주세요.'); $('#name-input').focus(); return; }
    homeError('');
    app.pid = myPid();
    // ?fast=1 : 테스트용 짧은 타이머
    const fast = new URLSearchParams(location.search).get('fast') === '1';
    app.game = G.createGame(fast ? { durations: { cook: 6000, bid: 5000, taste: 5000, talk: 6000, spoon: 5000, reveal: 6000 } } : undefined);
    G.addPlayer(app.game, { id: app.pid, name, host: true });
    app.mode = local ? 'local' : 'host';

    if (local) {
      for (let i = 0; i < 3; i++) G.addBot(app.game);
      enterGameScreen();
      return;
    }

    busy(true);
    toast('방을 만드는 중…');
    app.host = new Host({
      onHello(msg) {
        const s = app.game;
        if (G.getPlayer(s, msg.pid)) return { ok: true };
        return G.addPlayer(s, { id: msg.pid, name: msg.name });
      },
      onJoined(pid) { G.setConnected(app.game, pid, true); hostSync(true); },
      onLeave(pid) {
        if (app.game.phase === 'lobby') G.removePlayer(app.game, pid);
        else G.setConnected(app.game, pid, false);
        hostSync();
      },
      onAction(pid, a) {
        // 방장 전용 행동은 참가자에게 허용하지 않음
        if (!a || ['start', 'addBot', 'kick', 'restart'].includes(a.kind)) return;
        const r = G.act(app.game, pid, a, Date.now());
        if (r && r.error) app.host.send(pid, { t: 'toast', msg: r.error });
        hostSync();
      },
    });
    app.host.start().then(code => {
      busy(false);
      $('#toast').hidden = true;
      app.code = code;
      history.replaceState(null, '', withParams({ room: null }));
      enterGameScreen();
    }).catch(err => {
      busy(false);
      homeError(err.message + ' — 인터넷이 안 되면 "봇이랑 혼자 연습하기"로 먼저 해 볼 수 있어요.');
    });
  }

  function enterGameScreen() {
    show('game');
    app.loop = setInterval(() => {
      G.tick(app.game, Date.now());
      hostSync();
    }, 250);
    hostSync(true);
  }

  function hostSync(force) {
    const s = app.game;
    if (!s || (!force && s.version === app.lastVersion)) return;
    app.lastVersion = s.version;
    const now = Date.now();
    if (app.host) {
      for (const p of s.players) {
        if (p.bot || p.id === app.pid) continue;
        app.host.send(p.id, { t: 'state', v: G.viewFor(s, p.id, now), code: app.code });
      }
    }
    onView(G.viewFor(s, app.pid, now));
  }

  function hostCommand(kind, arg) {
    const s = app.game;
    const now = Date.now();
    if (kind === 'addBot') { const r = G.addBot(s); if (!r.ok) toast(r.error); }
    if (kind === 'kick') { G.removePlayer(s, arg); if (app.host) app.host.kick(arg); }
    if (kind === 'start') { const r = G.startGame(s, now); if (!r.ok) toast(r.error); }
    if (kind === 'restart') {
      // 연결이 끊긴 사람은 정리하고 대기실로
      for (const p of s.players.slice()) if (!p.bot && !p.connected) { s.phase = 'lobby'; G.removePlayer(s, p.id); }
      G.resetToLobby(s);
    }
    hostSync(true);
  }

  /* ---------- 참가자 ---------- */
  function join(codeRaw) {
    const name = myName();
    const code = String(codeRaw || '').trim().toUpperCase();
    if (!name) { homeError('닉네임을 먼저 입력해 주세요.'); $('#name-input').focus(); return; }
    if (!/^[A-Z]{4}$/.test(code)) { homeError('방 코드 4글자를 입력해 주세요.'); return; }
    homeError('');
    busy(true);
    app.pid = myPid();
    app.mode = 'client';
    app.code = code;
    app.client = new Client({
      onMessage(msg) {
        if (msg.t === 'state') onView(msg.v);
        else if (msg.t === 'toast') toast(msg.msg);
        else if (msg.t === 'error') {
          toast(msg.msg, 3500);
          if (msg.fatal) leave(msg.msg);
        }
      },
      onStatus(status, detail) {
        const b = $('#conn-banner');
        if (status === 'connected') b.hidden = true;
        else if (status === 'reconnecting') { b.hidden = false; b.textContent = '연결이 끊겨서 다시 연결하는 중…'; }
        else if (status === 'lost') { b.hidden = false; b.textContent = detail || '연결이 끊겼어요.'; }
      },
    });
    app.client.connect(code, { pid: app.pid, name }).then(() => {
      busy(false);
      show('game');
    }).catch(err => {
      busy(false);
      app.client.close();
      app.mode = null;
      homeError(err.message);
    });
  }

  function leave(reason) {
    if (app.loop) clearInterval(app.loop);
    if (app.host) app.host.destroy();
    if (app.client) app.client.close();
    Object.assign(app, { mode: null, view: null, game: null, host: null, client: null, loop: null, lastVersion: -1, lastPhaseKey: '', chatSeen: 0 });
    $('#chat-log').innerHTML = '';
    $('#chat').classList.add('collapsed');
    document.body.classList.remove('chat-open');
    show('home');
    if (reason) homeError(reason);
  }

  function withParams(changes) {
    const q = new URLSearchParams(location.search);
    for (const [k, v] of Object.entries(changes)) { if (v == null) q.delete(k); else q.set(k, v); }
    const qs = q.toString();
    return location.pathname + (qs ? '?' + qs : '');
  }

  /* ---------- 렌더링 ---------- */
  function onView(v) {
    app.view = v;
    app.deadline = v.remaining ? Date.now() + v.remaining : 0;
    const key = v.phase + ':' + v.round;
    if (key !== app.lastPhaseKey) {
      app.lastPhaseKey = key;
      app.selCard = null;
      if (navigator.vibrate && v.phase !== 'lobby') navigator.vibrate(60);
      const chat = $('#chat');
      if (v.phase === 'talk') chat.classList.remove('collapsed');
      else if (v.phase !== 'spoon') chat.classList.add('collapsed');
      syncChatClass();
      window.scrollTo(0, 0);
    }
    render();
  }

  function render() {
    const v = app.view;
    if (!v) return;
    $('#phase-label').textContent = PHASES[v.phase] || v.phase;
    $('#round-label').textContent = v.round && v.phase !== 'end' ? `${v.round} / ${v.rounds} 라운드` : (app.code && v.phase === 'lobby' ? `방 ${app.code}` : '');
    $('#my-score').innerHTML = v.me ? (v.me.ghost ? `<span class="ic">${ART.ghost()}</span>` : '') + v.me.score + '점' : '';
    renderPlayers(v);
    renderChat(v);
    const stage = $('#stage');
    const fn = { lobby: renderLobby, cook: renderCook, bid: renderBid, taste: renderTaste, talk: renderTalk, spoon: renderSpoon, reveal: renderReveal, end: renderEnd }[v.phase];
    stage.innerHTML = fn ? fn(v) : '';
    updateTimer();
  }

  function avatar(p) {
    if (!p) return '';
    if (p.bot) return `<span class="av">${ART.bot()}</span>`;
    if (p.ghost) return `<span class="av">${ART.ghost()}</span>`;
    const i = app.view.players.findIndex(x => x.id === p.id);
    return `<span class="av">${ART.chef(ART.CHEF_COLORS[i % ART.CHEF_COLORS.length])}</span>`;
  }
  const bigArt = html => `<span class="big-art">${html}</span>`;

  function nameOf(id) {
    const p = app.view.players.find(x => x.id === id);
    return p ? p.name : '?';
  }

  function renderPlayers(v) {
    $('#players').innerHTML = v.players.map(p => {
      const cls = ['pchip', p.id === app.pid ? 'me' : '', p.ghost ? 'ghost' : '', p.connected ? '' : 'off'].join(' ');
      const st = p.done === true ? '<span class="ok">✓</span>' : p.done === false ? '<span class="wait">…</span>' : '';
      return `<div class="${cls}">${avatar(p)}${p.host ? '👑' : ''}${esc(p.name)} <span class="sc">${p.score}</span>${st}${p.connected ? '' : '📵'}</div>`;
    }).join('');
  }

  function renderChat(v) {
    const log = $('#chat-log');
    const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 30;
    log.innerHTML = v.chat.map(m => `<div class="m ${m.id === app.pid ? 'mine' : ''}"><b>${esc(m.name)}</b>${esc(m.text)}</div>`).join('');
    if (atBottom) log.scrollTop = log.scrollHeight;
    const total = v.chat.length ? v.chat[v.chat.length - 1].at : 0;
    const collapsed = $('#chat').classList.contains('collapsed');
    const unread = v.chat.filter(m => m.at > app.chatSeen && m.id !== app.pid).length;
    if (!collapsed) app.chatSeen = total;
    const badge = $('#chat-badge');
    badge.hidden = !collapsed || unread === 0;
    badge.textContent = unread;
  }

  function potsHtml(v, opts) {
    return `<div class="pots">${v.pots.map((pt, i) => {
      const chosen = opts.chosen === i;
      const tasters = v.tasters.filter(t => t.pot === i).map(t => nameOf(t.id));
      const cls = ['pot', opts.clickable ? 'clickable' : 'disabled', chosen ? 'chosen' : ''].join(' ');
      const aroma = pt.suspicious != null
        ? `<div class="aroma"><span>재료 ${pt.count}</span><span class="sus">🟣 ${pt.suspicious}</span>${pt.chili ? '<span class="hot">🔥 매운 김</span>' : ''}</div>`
        : (pt.count != null ? `<div class="aroma"><span>재료 ${pt.count}</span></div>` : '<div class="aroma"><span>뚜껑 닫힘</span></div>');
      const extra = opts.extra ? opts.extra(i) : '';
      const art = ART.pot({ suspicious: pt.suspicious || 0, chili: !!pt.chili, steam: pt.count != null && pt.count > 0 });
      return `<div class="${cls}" data-pot="${i}">
        <div class="pe">${art}</div><div class="pn">${i + 1}번 냄비</div>${aroma}
        ${tasters.length ? `<div class="aroma"><span>🥄 ${tasters.map(esc).join(', ')} 시식</span></div>` : ''}${extra}</div>`;
    }).join('')}</div>`;
  }

  function secretHtml(v) {
    const me = v.me;
    if (!me) return '';
    const lines = [];
    if (me.plays.length) lines.push('내가 넣은 재료: ' + me.plays.map(p => `${card(p.type)} → ${p.pot + 1}번${p.auto ? ' (시간 초과, 자동)' : ''}`).join(', '));
    if (me.taste && me.taste.seen) lines.push(`시식 결과: ${me.taste.pot + 1}번 냄비에 <b>${card(me.taste.seen)}</b>`);
    if (!lines.length) return '';
    return `<div class="secret"><div class="tt">🤫 나만 아는 정보</div>${lines.join('<br>')}</div>`;
  }

  function renderLobby(v) {
    const isHost = app.mode !== 'client';
    const shareUrl = location.origin + withParams({ room: app.code });
    const list = v.players.map(p => `<div class="row"><span class="who-row">${avatar(p)}${p.host ? '👑 ' : ''}${esc(p.name)}${p.id === app.pid ? ' (나)' : ''}</span>
      ${isHost && p.id !== app.pid ? `<button class="x" data-kick="${esc(p.id)}" aria-label="내보내기">✕</button>` : ''}</div>`).join('');
    const codeBox = app.mode === 'local'
      ? `<div class="lobby-code"><div>🤖 혼자 연습 모드</div><div class="hint">봇들과 한 판 해 보세요. 친구와 하려면 홈에서 "방 만들기"를 누르세요.</div></div>`
      : `<div class="lobby-code"><div class="hint">친구에게 방 코드를 알려 주세요</div><div class="lc">${esc(app.code)}</div>
         <button class="btn small" id="btn-share" data-url="${esc(shareUrl)}">🔗 초대 링크 공유</button></div>`;
    return `${codeBox}
      <h3>참가자 ${v.players.length} / 8</h3><div class="lobby-list">${list}</div>
      ${isHost
        ? `<div class="actions"><button class="btn" id="btn-addbot" ${v.players.length >= 8 ? 'disabled' : ''}>🤖 봇 추가</button>
           <button class="btn primary" id="btn-start" ${v.players.length < 3 ? 'disabled' : ''}>게임 시작</button></div>
           ${v.players.length < 3 ? '<p class="hint" style="text-align:center">최소 3명이 필요해요. 사람이 부족하면 봇을 넣어 보세요.</p>' : ''}`
        : '<div class="waiting">${bigArt(ART.logo())}방장이 게임을 시작하길 기다리는 중…</div>'}
      <div class="actions"><button class="btn ghost" id="btn-rules2">📖 규칙</button><button class="btn ghost" id="btn-leave">나가기</button></div>`;
  }

  function renderCook(v) {
    const me = v.me;
    const left = me.cooksNeeded - me.plays.length;
    if (left <= 0) {
      return `<div class="waiting">${bigArt(ART.pot({ steam: true }))}재료를 넣었어요! 다른 셰프들을 기다리는 중…</div>${secretHtml(v)}${potsHtml(v, { clickable: false })}`;
    }
    const hand = me.hand.map((t, i) => t
      ? `<div class="card ${app.selCard === i ? 'sel' : ''}" data-card="${i}" style="--c1:${ART.CARD_BG[t][0]};--c2:${ART.CARD_BG[t][1]}"><span class="em">${ART.item(t)}</span><span class="nm">${CARDS[t].name}</span></div>`
      : '<div class="card used"><span class="em"></span><span class="nm">사용함</span></div>').join('');
    const desc = app.selCard != null && me.hand[app.selCard] ? CARDS[me.hand[app.selCard]].desc : '카드를 먼저 고르세요';
    return `${me.ghost ? '<div class="notice ghost-note">${ART.ghost()}<span>유령 셰프예요. 먹을 수는 없지만 재료를 <b>2장</b> 넣을 수 있어요. 내가 넣은 독을 누가 먹으면 점수를 얻고 부활해요!</span></div>' : ''}
      <p class="hint"><b>① 카드</b>를 고르고 <b>② 냄비</b>를 탭해서 몰래 넣으세요${left > 1 ? ` (${left}장 남음)` : ''}. 냄비마다 시스템 재료가 1장씩 숨어 있어요.</p>
      <div class="hand">${hand}</div><p class="card-desc">${esc(desc)}</p>
      <h3>냄비</h3>${potsHtml(v, { clickable: app.selCard != null })}${secretHtml(v)}`;
  }

  function renderBid(v) {
    const me = v.me;
    const canBid = me && !me.ghost && me.maxBid > 0;
    let body;
    if (!canBid) body = `<div class="waiting"><span class="big-em">👀</span>${me && me.ghost ? '유령 셰프는 입찰할 수 없어요.' : '점수가 부족해서 입찰할 수 없어요.'}</div>`;
    else {
      const btns = [];
      for (let i = 0; i <= 3; i++) btns.push(`<button class="btn ${me.bid === i ? 'on' : ''}" data-bid="${i}" ${i > me.maxBid ? 'disabled' : ''}>${i}</button>`);
      body = `<div class="bids">${btns.join('')}</div>${me.bid != null ? `<p class="hint" style="text-align:center">${me.bid}점 걸었어요. 결과를 기다리는 중…</p>` : ''}`;
    }
    const slots = v.players.length >= 6 ? 2 : 1;
    return `<p class="hint">몇 점을 걸까요? <b>가장 많이 건 ${slots}명</b>만 냄비 하나를 몰래 맛볼 수 있어요. <b>동점이면 아무도 못 봐요.</b> 낙찰되면 건 점수를 내요.</p>
      ${body}<h3>👃 냄비 향</h3>${potsHtml(v, { clickable: false })}
      <p class="public-info">🟣 = 수상한 향 (맹독 또는 수상한 향신료) · 🔥 = 불고추 들어감 (점수와 피해 ×2)</p>${secretHtml(v)}`;
  }

  function renderTaste(v) {
    const me = v.me;
    const mine = me && me.taste;
    const winners = v.tasters.map(t => `${esc(nameOf(t.id))} (${t.bid}점)`).join(', ');
    let top = `<div class="notice">💰 시식권 낙찰: ${winners}</div>`;
    if (mine && mine.pot == null) {
      return `${top}<p class="hint">🥄 <b>맛볼 냄비</b>를 탭하세요. 재료 1장을 몰래 볼 수 있어요 (내가 넣은 재료는 빼고).</p>${potsHtml(v, { clickable: true })}${secretHtml(v)}`;
    }
    if (mine) top += `<div class="waiting"><span class="big-em">😋</span>${mine.pot + 1}번 냄비를 맛봤어요!</div>`;
    else top += '<div class="waiting"><span class="big-em">🥄</span>시식 중… 누가 어느 냄비를 고르는지 잘 보세요.</div>';
    return top + secretHtml(v) + potsHtml(v, { clickable: false });
  }

  function renderTalk(v) {
    const me = v.me;
    return `${v.notice ? `<div class="notice">${esc(v.notice)}</div>` : ''}
      <p class="hint">아래 채팅이나 직접 말로 떠보세요. <b>거짓말 OK.</b> 다 됐으면 "준비"를 누르세요.</p>
      <div class="actions" style="margin:0 0 4px"><button class="btn ${me && me.ready ? 'on' : ''}" id="btn-ready">${me && me.ready ? '✓ 준비됨 (취소)' : '🙋 준비 — 숟가락 놓으러 가기'}</button></div>
      ${secretHtml(v)}${potsHtml(v, { clickable: false })}`;
  }

  function renderSpoon(v) {
    const me = v.me;
    if (me && me.ghost) return `<div class="waiting">${bigArt(ART.ghost())}유령 셰프는 먹을 수 없어요. 누가 내 독을 먹을지 지켜보세요…</div>${secretHtml(v)}${potsHtml(v, { clickable: false })}`;
    return `<p class="hint">🍽️ <b>먹을 냄비</b>를 탭하세요. 진미는 같이 먹은 사람끼리 <b>나누고</b>, 독은 <b>각자 전부</b> 맞아요.</p>
      ${potsHtml(v, { clickable: me && me.spoon == null, chosen: me ? me.spoon : null })}
      ${me && me.spoon != null ? `<div class="waiting"><span class="big-em">🥄</span>${me.spoon + 1}번 냄비에 숟가락을 놓았어요. 두근두근…</div>` : ''}${secretHtml(v)}`;
  }

  function renderReveal(v) {
    const r = v.lastResult;
    if (!r) return '';
    const pots = r.pots.map((p, k) => {
      const cards = p.cards.map((t, j) => `<span class="tok" style="animation-delay:${k * 0.6 + j * 0.18}s;--c1:${ART.CARD_BG[t][0]};--c2:${ART.CARD_BG[t][1]}" title="${CARDS[t].name}">${ART.item(t)}</span>`).join('');
      const soup = p.effectivePoison ? 'bad' : p.positive > 0 ? 'good' : 'empty';
      const calc = [];
      if (p.positive > 0) calc.push(`진미 ${p.positive}점${p.mult > 1 ? ' (🌶️×2)' : ''}`);
      else calc.push('진미 없음');
      if (p.eaters.length > 1 && p.positive > 0) calc.push(`${p.eaters.length}명이 나눠서 1인당 ${p.share}점`);
      if (p.effectivePoison) calc.push(`☠️×${p.effectivePoison} → 각자 −${p.damage}`);
      if (p.neutralized) calc.push(`🌿 해독 ${p.neutralized}개`);
      const rewards = Object.entries(p.rewards || {});
      return `<div class="reveal-pot" style="animation-delay:${k * 0.6}s">
        <div class="rp-head"><span class="rp-pot">${ART.pot({ open: true, soup })}</span><span>${p.pot + 1}번 냄비</span></div>
        <div class="rp-cards">${cards}</div>
        <div class="rp-calc">${calc.join(' · ')}</div>
        <div class="rp-eaters">${p.eaters.length ? '🥄 ' + p.eaters.map(id => esc(nameOf(id))).join(', ') : '아무도 안 먹음'}</div>
        ${rewards.length ? `<div class="rp-calc">☠️ 누군가 독으로 점수를 챙겼어요 (총 +${rewards.reduce((a, b) => a + b[1], 0)})</div>` : ''}
      </div>`;
    }).join('');
    const deltas = r.changes.map(c => {
      const d = c.after - c.before;
      const cls = d > 0 ? 'up' : d < 0 ? 'down' : 'zero';
      const tag = c.becameGhost ? ' → 유령' : c.revived ? ' ✨부활' : '';
      return `<span class="who-row">${avatar(app.view.players.find(x => x.id === c.id))}${esc(nameOf(c.id))}${tag}</span><span class="${cls}">${d > 0 ? '+' : ''}${d}</span><span>${c.after}점</span>`;
    }).join('');
    const sec = ms => (ms == null ? '-' : (ms / 1000).toFixed(1) + '초');
    const times = r.times.map(t => `<tr><td>${esc(nameOf(t.id))}</td><td>${sec(t.cook)}</td><td>${sec(t.spoon)}</td></tr>`).join('');
    const me = v.me;
    return `${pots}<h3>점수 변화</h3><div class="delta-list">${deltas}</div>
      <h3>⏱️ 망설임 기록</h3><div class="times"><table><tr><td></td><td>요리 결정</td><td>숟가락 결정</td></tr>${times}</table></div>
      <p class="public-info">누가 어떤 재료를 넣었는지는 게임이 끝나야 공개돼요.</p>
      <div class="actions"><button class="btn ${me && me.ready ? 'on' : ''}" id="btn-ready">${me && me.ready ? '✓ 준비됨' : v.round >= v.rounds ? '🏁 결과 보기' : '▶ 다음 라운드'}</button></div>`;
  }

  function renderEnd(v) {
    const f = v.final;
    if (!f) return '';
    const medal = ['🥇', '🥈', '🥉'];
    const rank = f.ranking.map((r, i) => `<div class="row"><span class="pos">${medal[i] || i + 1}</span><span class="rn who-row">${avatar(v.players.find(x => x.id === r.id))}${esc(r.name)}${r.id === app.pid ? ' (나)' : ''}</span><span class="rs">${r.score}점</span></div>`).join('');
    const titles = f.titles.map(t => `<div class="t">${t.emoji} <b>${t.title}</b>${esc(nameOf(t.id))}<br><span class="public-info">${esc(t.detail)}</span></div>`).join('');
    const hist = f.history.map(h => `<details><summary>${h.round}라운드</summary>${h.pots.map((p, i) => `<div class="hp"><b>${i + 1}번 냄비</b> — ${p.cards.map(c => `${ART.icon(c.type)}<span class="who">(${c.owner ? esc(nameOf(c.owner)) : '셰프'})</span>`).join(' ')}<br><span class="who">먹은 사람: ${p.eaters.length ? p.eaters.map(id => esc(nameOf(id))).join(', ') : '없음'}</span></div>`).join('')}${h.tasters.length ? `<div class="hp who">🥄 시식: ${h.tasters.map(t => `${esc(nameOf(t.id))}→${t.pot + 1}번`).join(', ')}</div>` : ''}</details>`).join('');
    const isHost = app.mode !== 'client';
    return `<h3>순위</h3><div class="rank">${rank}</div>
      <h3>칭호</h3><div class="titles">${titles}</div>
      <h3>📜 전체 레시피 공개</h3><div class="history">${hist}</div>
      <div class="actions">${isHost ? '<button class="btn primary" id="btn-restart">🔁 복수전 (다시 하기)</button>' : '<div class="hint">방장이 다시 시작하면 바로 이어서 할 수 있어요.</div>'}
      <button class="btn ghost" id="btn-leave">나가기</button></div>`;
  }

  function updateTimer() {
    const v = app.view;
    const bar = $('#timer-bar');
    const txt = $('#timer-text');
    if (!v || !app.deadline || !v.duration) { bar.style.width = '0'; txt.textContent = ''; return; }
    const left = Math.max(0, app.deadline - Date.now());
    bar.style.width = (100 * left / v.duration) + '%';
    bar.classList.toggle('urgent', left < 5000);
    txt.classList.toggle('urgent', left < 5000);
    txt.textContent = Math.ceil(left / 1000) + '초';
  }
  setInterval(updateTimer, 250);

  /* ---------- 이벤트 ---------- */
  $('#stage').addEventListener('click', e => {
    const v = app.view;
    if (!v) return;
    const t = e.target.closest('[data-card],[data-pot],[data-bid],[data-kick],button');
    if (!t) return;

    if (t.dataset.card != null && v.phase === 'cook') {
      app.selCard = Number(t.dataset.card);
      render();
      return;
    }
    if (t.dataset.pot != null) {
      const pot = Number(t.dataset.pot);
      if (v.phase === 'cook' && app.selCard != null) {
        const ci = app.selCard;
        app.selCard = null;
        send({ kind: 'cook', card: ci, pot });
      } else if (v.phase === 'cook') toast('카드를 먼저 고르세요');
      else if (v.phase === 'taste' && v.me && v.me.taste && v.me.taste.pot == null) send({ kind: 'taste', pot });
      else if (v.phase === 'spoon' && v.me && !v.me.ghost && v.me.spoon == null) send({ kind: 'spoon', pot });
      return;
    }
    if (t.dataset.bid != null) { send({ kind: 'bid', amount: Number(t.dataset.bid) }); return; }
    if (t.dataset.kick != null) { hostCommand('kick', t.dataset.kick); return; }

    switch (t.id) {
      case 'btn-ready': send({ kind: 'ready' }); break;
      case 'btn-addbot': hostCommand('addBot'); break;
      case 'btn-start': hostCommand('start'); break;
      case 'btn-restart': hostCommand('restart'); break;
      case 'btn-leave':
        if (app.mode !== 'client' && app.game && app.game.players.some(p => !p.bot && p.id !== app.pid) && !confirm('방장이 나가면 모두의 게임이 끝나요. 나갈까요?')) return;
        leave();
        break;
      case 'btn-rules2': $('#rules-modal').hidden = false; break;
      case 'btn-share': {
        const url = t.dataset.url;
        if (navigator.share) navigator.share({ title: '한 숟갈', text: `한 숟갈 같이 하자! 방 코드: ${app.code}`, url }).catch(() => {});
        else if (navigator.clipboard) navigator.clipboard.writeText(url).then(() => toast('초대 링크를 복사했어요'), () => toast(url, 5000));
        else toast(url, 5000);
        break;
      }
    }
  });

  function syncChatClass() {
    document.body.classList.toggle('chat-open', !$('#chat').classList.contains('collapsed'));
  }
  $('#chat-toggle').addEventListener('click', () => {
    $('#chat').classList.toggle('collapsed');
    syncChatClass();
    if (app.view) renderChat(app.view);
  });
  $('#chat-form').addEventListener('submit', e => {
    e.preventDefault();
    const inp = $('#chat-input');
    const text = inp.value.trim();
    if (!text) return;
    send({ kind: 'chat', text });
    inp.value = '';
  });
  document.querySelectorAll('.quick button').forEach(b => b.addEventListener('click', () => send({ kind: 'chat', text: b.dataset.q })));

  $('#btn-create').addEventListener('click', () => startHosting(false));
  $('#btn-local').addEventListener('click', () => startHosting(true));
  $('#btn-join').addEventListener('click', () => join($('#code-input').value));
  $('#code-input').addEventListener('keydown', e => { if (e.key === 'Enter') join($('#code-input').value); });
  $('#btn-rules').addEventListener('click', () => ($('#rules-modal').hidden = false));
  $('#rules-close').addEventListener('click', () => ($('#rules-modal').hidden = true));

  // 일러스트 채우기
  $('#logo').innerHTML = ART.logo();
  document.querySelectorAll('[data-art]').forEach(el => (el.innerHTML = ART.icon(el.dataset.art)));

  // 초기값: 저장된 닉네임, 초대 링크의 방 코드
  $('#name-input').value = localStorage.getItem('hsg-name') || '';
  const room = new URLSearchParams(location.search).get('room');
  if (room) {
    $('#code-input').value = room.toUpperCase().slice(0, 4);
    if (!$('#name-input').value) $('#name-input').focus();
  }

  window.addEventListener('beforeunload', e => {
    if (app.mode === 'host' && app.game && app.game.phase !== 'lobby') { e.preventDefault(); e.returnValue = ''; }
  });

  window.__hsg = app; // 디버그용
})();
