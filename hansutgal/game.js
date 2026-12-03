/*
 * 한 숟갈 — 게임 규칙 엔진 (호스트 기기에서만 실행)
 * 브라우저와 Node(테스트) 양쪽에서 동작하도록 UMD 형태로 작성.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HansutgalGame = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const CARDS = {
    meat:    { name: '진미',          emoji: '🍖', desc: '냄비 점수 +2' },
    lobster: { name: '특급 진미',     emoji: '🦞', desc: '냄비 점수 +4' },
    poison:  { name: '맹독',          emoji: '☠️', desc: '먹은 사람 각자 −5. 넣은 사람은 먹은 다른 사람 1명당 +2' },
    chili:   { name: '불고추',        emoji: '🌶️', desc: '냄비 점수 ×2 (독 피해도 ×2)' },
    herb:    { name: '해독초',        emoji: '🌿', desc: '맹독 1개 무효' },
    spice:   { name: '수상한 향신료', emoji: '🧂', desc: '효과 없음. 독과 같은 "수상한 향"을 냄' },
  };

  const WEIGHTS = [['meat', 40], ['lobster', 10], ['poison', 20], ['chili', 10], ['herb', 10], ['spice', 10]];

  const CONFIG = {
    rounds: 5,
    startScore: 10,
    handSize: 4,
    poisonDamage: 5,
    poisonReward: 2,
    maxBid: 3,
    minPlayers: 3,
    maxPlayers: 8,
    durations: { cook: 25000, bid: 15000, taste: 12000, talk: 45000, spoon: 15000, reveal: 30000 },
  };

  const BOT_NAMES = ['봇 김치', '봇 두부', '봇 만두', '봇 떡볶이', '봇 순대', '봇 호떡', '봇 잡채', '봇 빈대떡'];

  function rand() { return Math.random(); }
  function pick(arr) { return arr[Math.floor(rand() * arr.length)]; }
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  function drawCard() {
    const total = WEIGHTS.reduce((s, w) => s + w[1], 0);
    let r = rand() * total;
    for (const [type, w] of WEIGHTS) {
      if ((r -= w) < 0) return type;
    }
    return 'meat';
  }

  function potCountFor(n) { return Math.floor(n / 2) + 1; }

  function createGame(opts) {
    const cfg = Object.assign({}, CONFIG, opts || {});
    cfg.durations = Object.assign({}, CONFIG.durations, (opts && opts.durations) || {});
    return {
      cfg,
      version: 0,
      phase: 'lobby',
      round: 0,
      players: [],
      pots: [],
      deadline: 0,
      phaseStart: 0,
      actions: {},
      tasters: [],
      chat: [],
      history: [],
      lastResult: null,
      final: null,
      stats: {},
      seq: 0,
    };
  }

  function bump(s) { s.version++; }
  function getPlayer(s, id) { return s.players.find(p => p.id === id); }
  function alivePlayers(s) { return s.players.filter(p => !p.ghost); }

  function addPlayer(s, { id, name, bot, host }) {
    if (s.phase !== 'lobby') return { ok: false, error: '이미 게임이 진행 중이에요.' };
    if (getPlayer(s, id)) return { ok: true };
    if (s.players.length >= s.cfg.maxPlayers) return { ok: false, error: '방이 가득 찼어요 (최대 8명).' };
    const clean = String(name || '').trim().slice(0, 10) || '손님';
    s.players.push({
      id, name: clean, bot: !!bot, host: !!host,
      score: s.cfg.startScore, ghost: false, hand: [], connected: true, ready: false, botDelay: 0,
    });
    s.stats[id] = { poisonReward: 0, poisonEaten: 0, cookTimes: [], spoonTimes: [], gained: 0 };
    bump(s);
    return { ok: true };
  }

  function addBot(s) {
    const used = new Set(s.players.map(p => p.name));
    const name = BOT_NAMES.find(n => !used.has(n)) || ('봇 ' + (s.players.length + 1));
    return addPlayer(s, { id: 'bot-' + Math.random().toString(36).slice(2, 8), name, bot: true });
  }

  function removePlayer(s, id) {
    if (s.phase !== 'lobby') return false;
    const i = s.players.findIndex(p => p.id === id);
    if (i < 0) return false;
    s.players.splice(i, 1);
    delete s.stats[id];
    bump(s);
    return true;
  }

  function setConnected(s, id, connected) {
    const p = getPlayer(s, id);
    if (p && p.connected !== connected) { p.connected = connected; bump(s); }
  }

  /* ---------- 단계 전환 ---------- */

  function setPhase(s, phase, now) {
    s.phase = phase;
    s.phaseStart = now;
    s.deadline = s.cfg.durations[phase] ? now + s.cfg.durations[phase] : 0;
    s.actions = {};
    for (const p of s.players) {
      p.ready = false;
      p.botDelay = 1200 + Math.floor(rand() * 5000);
    }
    bump(s);
  }

  function startGame(s, now) {
    if (s.phase !== 'lobby') return { ok: false, error: '이미 시작했어요.' };
    if (s.players.length < s.cfg.minPlayers) return { ok: false, error: `최소 ${s.cfg.minPlayers}명이 필요해요. 봇을 추가해 보세요.` };
    s.round = 0;
    s.history = [];
    for (const p of s.players) { p.score = s.cfg.startScore; p.ghost = false; }
    enterCook(s, now);
    return { ok: true };
  }

  function cooksNeeded(p) { return p.ghost ? 2 : 1; }

  function enterCook(s, now) {
    s.round++;
    s.tasters = [];
    s.lastResult = null;
    const n = potCountFor(s.players.length);
    s.pots = [];
    for (let i = 0; i < n; i++) {
      s.pots.push({ cards: [{ type: drawCard(), owner: null, seq: s.seq++ }] });
    }
    for (const p of s.players) {
      p.hand = [];
      for (let i = 0; i < s.cfg.handSize; i++) p.hand.push(drawCard());
    }
    setPhase(s, 'cook', now);
    for (const p of s.players) s.actions[p.id] = { plays: [] };
  }

  function enterBid(s, now) {
    setPhase(s, 'bid', now);
  }

  function bidders(s) { return s.players.filter(p => !p.ghost && p.score > 1); }
  function maxBidFor(s, p) { return Math.max(0, Math.min(s.cfg.maxBid, p.score - 1)); }

  function resolveBid(s, now) {
    const slots = s.players.length >= 6 ? 2 : 1;
    const entries = bidders(s).map(p => ({ p, bid: (s.actions[p.id] && s.actions[p.id].bid) || 0 }));
    const winners = entries.filter(e => e.bid > 0 && entries.filter(o => o.bid >= e.bid).length <= slots);
    s.bidResult = entries.map(e => ({ id: e.p.id, bid: e.bid, won: winners.includes(e) }));
    if (winners.length === 0) {
      s.tasters = [];
      enterTalk(s, now, '시식권 동점 또는 입찰 없음 — 이번 라운드는 아무도 시식하지 못했어요.');
      return;
    }
    s.tasters = winners.map(e => {
      e.p.score -= e.bid;
      return { id: e.p.id, bid: e.bid, pot: null, seen: null };
    });
    setPhase(s, 'taste', now);
  }

  function enterTalk(s, now, notice) {
    setPhase(s, 'talk', now);
    s.notice = notice || null;
  }

  function enterSpoon(s, now) {
    s.notice = null;
    setPhase(s, 'spoon', now);
  }

  function resolveRound(s, now) {
    const results = [];
    const deltas = {};
    for (const p of s.players) deltas[p.id] = 0;

    s.pots.forEach((pot, idx) => {
      const eaters = s.players.filter(p => !p.ghost && s.actions[p.id] && s.actions[p.id].spoon === idx).map(p => p.id);
      const count = t => pot.cards.filter(c => c.type === t).length;
      const mult = count('chili') > 0 ? 2 : 1;
      const positive = (count('meat') * 2 + count('lobster') * 4) * mult;
      // 해독초는 셰프(시스템) 독부터, 그다음 먼저 넣은 독부터 무효화
      const poisons = pot.cards.filter(c => c.type === 'poison')
        .sort((a, b) => (a.owner === null ? -1 : 0) - (b.owner === null ? -1 : 0) || a.seq - b.seq);
      const neutralized = Math.min(poisons.length, count('herb'));
      const effective = poisons.slice(neutralized);
      const damage = effective.length * s.cfg.poisonDamage * mult;
      const share = eaters.length ? Math.floor(positive / eaters.length) : 0;

      for (const id of eaters) {
        deltas[id] += share - damage;
        s.stats[id].poisonEaten += effective.length;
      }
      const rewards = {};
      for (const c of effective) {
        if (!c.owner || !getPlayer(s, c.owner)) continue;
        const others = eaters.filter(id => id !== c.owner).length;
        const r = others * s.cfg.poisonReward;
        if (r > 0) {
          deltas[c.owner] += r;
          rewards[c.owner] = (rewards[c.owner] || 0) + r;
          s.stats[c.owner].poisonReward += r;
        }
      }
      results.push({
        pot: idx,
        cards: pot.cards.map(c => c.type),
        eaters,
        mult,
        positive,
        share,
        effectivePoison: effective.length,
        neutralized,
        damage,
        rewards,
      });
    });

    const changes = [];
    for (const p of s.players) {
      const before = p.score;
      p.score = Math.max(0, p.score + deltas[p.id]);
      const wasGhost = p.ghost;
      if (p.score <= 0) p.ghost = true;
      else if (p.ghost && p.score > 0) p.ghost = false;
      s.stats[p.id].gained += p.score - before;
      changes.push({ id: p.id, before, after: p.score, becameGhost: !wasGhost && p.ghost, revived: wasGhost && !p.ghost });
    }

    const times = s.players.map(p => {
      const a = s.actions[p.id] || {};
      return { id: p.id, cook: s.lastCookTimes ? s.lastCookTimes[p.id] : null, spoon: a.spoonTime != null ? a.spoonTime : null };
    });
    for (const t of times) if (t.spoon != null) s.stats[t.id].spoonTimes.push(t.spoon);

    s.history.push({
      round: s.round,
      pots: s.pots.map((pot, i) => ({ cards: pot.cards.map(c => ({ type: c.type, owner: c.owner })), eaters: results[i].eaters })),
      tasters: s.tasters.map(t => ({ id: t.id, pot: t.pot })),
    });

    s.lastResult = { round: s.round, pots: results, changes, times };
    setPhase(s, 'reveal', now);
  }

  function endGame(s, now) {
    const ranking = s.players.slice().sort((a, b) => b.score - a.score).map(p => ({ id: p.id, name: p.name, score: p.score }));
    const titles = [];
    const maxBy = (fn, min) => {
      let best = null, val = min;
      for (const p of s.players) { const v = fn(p); if (v > val) { val = v; best = p; } }
      return best ? { id: best.id, value: val } : null;
    };
    if (ranking[0]) titles.push({ emoji: '🏆', title: '미슐랭', id: ranking[0].id, detail: `${ranking[0].score}점으로 1등` });
    const killer = maxBy(p => s.stats[p.id].poisonReward, 0);
    if (killer) titles.push({ emoji: '☠️', title: '독살마', id: killer.id, detail: `독으로 ${killer.value}점 획득` });
    const iron = maxBy(p => s.stats[p.id].poisonEaten, 0);
    if (iron) titles.push({ emoji: '🍽️', title: '철위장', id: iron.id, detail: `독을 ${iron.value}번 먹음` });
    const avg = arr => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
    const slow = maxBy(p => avg(s.stats[p.id].cookTimes), 0);
    if (slow) titles.push({ emoji: '🤔', title: '고민왕', id: slow.id, detail: `요리 결정 평균 ${(slow.value / 1000).toFixed(1)}초` });
    s.final = { ranking, titles, history: s.history };
    setPhase(s, 'end', now);
  }

  function resetToLobby(s) {
    s.phase = 'lobby';
    s.round = 0;
    s.pots = [];
    s.tasters = [];
    s.history = [];
    s.lastResult = null;
    s.final = null;
    s.deadline = 0;
    s.actions = {};
    for (const p of s.players) {
      p.score = s.cfg.startScore; p.ghost = false; p.hand = []; p.ready = false;
      s.stats[p.id] = { poisonReward: 0, poisonEaten: 0, cookTimes: [], spoonTimes: [], gained: 0 };
    }
    bump(s);
  }

  /* ---------- 행동 처리 ---------- */

  function act(s, id, a, now) {
    const p = getPlayer(s, id);
    if (!p || !a) return { ok: false, error: '알 수 없는 플레이어' };

    if (a.kind === 'chat') {
      const text = String(a.text || '').trim().slice(0, 80);
      if (!text) return { ok: false };
      s.chat.push({ id, name: p.name, text, at: now });
      if (s.chat.length > 60) s.chat.shift();
      bump(s);
      return { ok: true };
    }

    switch (s.phase) {
      case 'cook': {
        if (a.kind !== 'cook') break;
        const st = s.actions[id];
        if (st.plays.length >= cooksNeeded(p)) return { ok: false, error: '이미 재료를 넣었어요.' };
        const ci = a.card | 0, pi = a.pot | 0;
        if (ci < 0 || ci >= p.hand.length || p.hand[ci] == null) return { ok: false, error: '잘못된 카드' };
        if (pi < 0 || pi >= s.pots.length) return { ok: false, error: '잘못된 냄비' };
        const type = p.hand[ci];
        p.hand[ci] = null;
        s.pots[pi].cards.push({ type, owner: id, seq: s.seq++ });
        st.plays.push({ type, pot: pi });
        if (st.plays.length >= cooksNeeded(p)) {
          st.done = true;
          st.time = now - s.phaseStart;
          s.stats[id].cookTimes.push(st.time);
        }
        bump(s);
        maybeAdvance(s, now);
        return { ok: true };
      }
      case 'bid': {
        if (a.kind !== 'bid') break;
        if (p.ghost || p.score <= 1) return { ok: false, error: '입찰할 수 없어요.' };
        const amt = Math.max(0, Math.min(maxBidFor(s, p), a.amount | 0));
        s.actions[id] = { bid: amt, done: true };
        bump(s);
        maybeAdvance(s, now);
        return { ok: true };
      }
      case 'taste': {
        if (a.kind !== 'taste') break;
        const t = s.tasters.find(x => x.id === id);
        if (!t || t.pot != null) return { ok: false, error: '시식권이 없어요.' };
        const pi = a.pot | 0;
        if (pi < 0 || pi >= s.pots.length) return { ok: false, error: '잘못된 냄비' };
        doTaste(s, t, pi);
        bump(s);
        maybeAdvance(s, now);
        return { ok: true };
      }
      case 'spoon': {
        if (a.kind !== 'spoon') break;
        if (p.ghost) return { ok: false, error: '유령 셰프는 먹을 수 없어요.' };
        const pi = a.pot | 0;
        if (pi < 0 || pi >= s.pots.length) return { ok: false, error: '잘못된 냄비' };
        const prev = s.actions[id];
        s.actions[id] = { spoon: pi, done: true, spoonTime: prev && prev.spoonTime != null ? prev.spoonTime : now - s.phaseStart, changes: prev ? (prev.changes || 0) + 1 : 0 };
        bump(s);
        maybeAdvance(s, now);
        return { ok: true };
      }
    }

    if (a.kind === 'ready' && (s.phase === 'talk' || s.phase === 'reveal')) {
      p.ready = !p.ready;
      bump(s);
      maybeAdvance(s, now);
      return { ok: true };
    }
    return { ok: false, error: '지금은 할 수 없는 행동이에요.' };
  }

  function doTaste(s, t, pi) {
    const pot = s.pots[pi];
    const notMine = pot.cards.filter(c => c.owner !== t.id);
    const pool = notMine.length ? notMine : pot.cards;
    t.pot = pi;
    t.seen = pick(pool).type;
  }

  /* 모두 행동을 마쳤으면 다음 단계로 */
  function phaseComplete(s) {
    switch (s.phase) {
      case 'cook': return s.players.every(p => s.actions[p.id] && s.actions[p.id].done);
      case 'bid': return bidders(s).every(p => s.actions[p.id] && s.actions[p.id].done);
      case 'taste': return s.tasters.every(t => t.pot != null);
      case 'spoon': return alivePlayers(s).every(p => s.actions[p.id] && s.actions[p.id].done);
      case 'talk':
      case 'reveal': {
        const humans = s.players.filter(p => !p.bot && p.connected);
        return humans.length > 0 && humans.every(p => p.ready);
      }
    }
    return false;
  }

  function advance(s, now) {
    switch (s.phase) {
      case 'cook':
        s.lastCookTimes = {};
        for (const p of s.players) {
          const a = s.actions[p.id];
          while (a.plays.length < cooksNeeded(p)) {
            const idxs = p.hand.map((c, i) => (c ? i : -1)).filter(i => i >= 0);
            const ci = pick(idxs);
            const pi = Math.floor(rand() * s.pots.length);
            const type = p.hand[ci];
            p.hand[ci] = null;
            s.pots[pi].cards.push({ type, owner: p.id, seq: s.seq++ });
            a.plays.push({ type, pot: pi, auto: true });
          }
          if (a.time == null) a.time = s.cfg.durations.cook;
          s.lastCookTimes[p.id] = a.time;
        }
        s.myPlays = {};
        for (const p of s.players) s.myPlays[p.id] = s.actions[p.id].plays;
        enterBid(s, now);
        break;
      case 'bid':
        resolveBid(s, now);
        break;
      case 'taste':
        for (const t of s.tasters) if (t.pot == null) doTaste(s, t, Math.floor(rand() * s.pots.length));
        enterTalk(s, now);
        break;
      case 'talk':
        enterSpoon(s, now);
        break;
      case 'spoon':
        for (const p of alivePlayers(s)) {
          if (!s.actions[p.id] || s.actions[p.id].spoon == null) {
            s.actions[p.id] = { spoon: Math.floor(rand() * s.pots.length), auto: true, spoonTime: s.cfg.durations.spoon };
          }
        }
        resolveRound(s, now);
        break;
      case 'reveal':
        if (s.round >= s.cfg.rounds || alivePlayers(s).length === 0) endGame(s, now);
        else enterCook(s, now);
        break;
    }
  }

  function maybeAdvance(s, now) {
    if (phaseComplete(s)) advance(s, now);
  }

  /* ---------- 봇 ---------- */

  function botAct(s, p, now) {
    switch (s.phase) {
      case 'cook': {
        const st = s.actions[p.id];
        if (st.done) return;
        const idxs = p.hand.map((c, i) => (c ? i : -1)).filter(i => i >= 0);
        const poisonIdx = idxs.find(i => p.hand[i] === 'poison');
        let ci;
        let pi;
        if (poisonIdx != null && rand() < 0.55) {
          ci = poisonIdx;
          // 사람이 몰릴 만한 (재료가 많은) 냄비에 독
          pi = s.pots.map((pt, i) => [pt.cards.length + rand(), i]).sort((a, b) => b[0] - a[0])[0][1];
        } else {
          const prefer = ['lobster', 'meat', 'chili', 'herb', 'spice', 'poison'];
          ci = idxs.slice().sort((a, b) => prefer.indexOf(p.hand[a]) - prefer.indexOf(p.hand[b]))[0];
          if (rand() < 0.3) ci = pick(idxs);
          pi = Math.floor(rand() * s.pots.length);
        }
        act(s, p.id, { kind: 'cook', card: ci, pot: pi }, now);
        return;
      }
      case 'bid': {
        if (s.actions[p.id] || p.ghost || p.score <= 1) return;
        const amt = rand() < 0.5 ? 0 : Math.min(maxBidFor(s, p), 1 + Math.floor(rand() * 3));
        act(s, p.id, { kind: 'bid', amount: amt }, now);
        return;
      }
      case 'taste': {
        const t = s.tasters.find(x => x.id === p.id);
        if (!t || t.pot != null) return;
        const pi = s.pots.map((pt, i) => [pt.cards.length + rand() * 2, i]).sort((a, b) => b[0] - a[0])[0][1];
        act(s, p.id, { kind: 'taste', pot: pi }, now);
        if (rand() < 0.6) {
          const truth = rand() < 0.6;
          const seen = truth ? t.seen : pick(['meat', 'lobster', 'poison']);
          act(s, p.id, { kind: 'chat', text: `${pi + 1}번 냄비 시식했는데 ${CARDS[seen].emoji} ${CARDS[seen].name} 있더라` }, now);
        }
        return;
      }
      case 'spoon': {
        if (p.ghost || (s.actions[p.id] && s.actions[p.id].done)) return;
        const mine = (s.myPlays && s.myPlays[p.id]) || [];
        const myTaste = s.tasters.find(t => t.id === p.id);
        const scored = s.pots.map((pt, i) => {
          const sus = pt.cards.filter(c => c.type === 'poison' || c.type === 'spice').length;
          let v = pt.cards.length * 1.2 - sus * 2.2 + rand() * 3;
          for (const m of mine) {
            if (m.pot === i && m.type === 'poison') v -= 8;
            if (m.pot === i && (m.type === 'meat' || m.type === 'lobster')) v += 2;
          }
          if (myTaste && myTaste.pot === i) {
            if (myTaste.seen === 'poison') v -= 4;
            if (myTaste.seen === 'lobster' || myTaste.seen === 'meat') v += 2;
          }
          return [v, i];
        }).sort((a, b) => b[0] - a[0]);
        act(s, p.id, { kind: 'spoon', pot: scored[0][1] }, now);
        return;
      }
    }
  }

  const BOT_LINES = ['난 진미 넣었어 ㅎㅎ', '2번 냄비 냄새 수상한데?', '이번엔 안 속는다', '나 믿어도 돼', '독? 난 몰라~', '다들 어디 먹을 거야?', '1번 냄비 맛있어 보인다', '조용한 사람이 범인이야'];

  function tick(s, now) {
    if (s.phase === 'lobby' || s.phase === 'end') return;
    for (const p of s.players) {
      if (!p.bot) continue;
      if (now - s.phaseStart >= p.botDelay) botAct(s, p, now);
      if (s.phase === 'talk' && rand() < 0.004) act(s, p.id, { kind: 'chat', text: pick(BOT_LINES) }, now);
    }
    if (s.deadline && now >= s.deadline) advance(s, now);
  }

  /* ---------- 플레이어별 화면 정보 (비밀 정보 가림) ---------- */

  function doneFlag(s, p) {
    switch (s.phase) {
      case 'cook': return !!(s.actions[p.id] && s.actions[p.id].done);
      case 'bid': return p.ghost || p.score <= 1 ? null : !!(s.actions[p.id] && s.actions[p.id].done);
      case 'taste': { const t = s.tasters.find(x => x.id === p.id); return t ? t.pot != null : null; }
      case 'spoon': return p.ghost ? null : !!(s.actions[p.id] && s.actions[p.id].done);
      case 'talk':
      case 'reveal': return p.bot ? null : p.ready;
    }
    return null;
  }

  function viewFor(s, id, now) {
    const me = getPlayer(s, id);
    const showAroma = ['bid', 'taste', 'talk', 'spoon'].includes(s.phase);
    const v = {
      phase: s.phase,
      round: s.round,
      rounds: s.cfg.rounds,
      remaining: s.deadline ? Math.max(0, s.deadline - now) : 0,
      duration: s.cfg.durations[s.phase] || 0,
      notice: s.notice || null,
      players: s.players.map(p => ({
        id: p.id, name: p.name, bot: p.bot, host: p.host, score: p.score, ghost: p.ghost,
        connected: p.connected, done: doneFlag(s, p),
      })),
      pots: s.pots.map(pt => showAroma
        ? {
          count: pt.cards.length,
          suspicious: pt.cards.filter(c => c.type === 'poison' || c.type === 'spice').length,
          chili: pt.cards.some(c => c.type === 'chili'),
        }
        : { count: s.phase === 'cook' ? null : pt.cards.length }),
      tasters: s.tasters.map(t => ({ id: t.id, pot: t.pot, bid: t.bid })),
      bidResult: ['taste', 'talk'].includes(s.phase) ? (s.bidResult || []).filter(b => b.won) : [],
      chat: s.chat.slice(-40),
      lastResult: s.phase === 'reveal' ? s.lastResult : null,
      final: s.phase === 'end' ? s.final : null,
      me: null,
    };
    if (me) {
      const a = s.actions[id] || {};
      const t = s.tasters.find(x => x.id === id);
      v.me = {
        id,
        score: me.score,
        ghost: me.ghost,
        hand: s.phase === 'cook' ? me.hand : [],
        cooksNeeded: cooksNeeded(me),
        plays: s.phase === 'cook' ? (a.plays || []) : ((s.myPlays && s.myPlays[id]) || []),
        bid: s.phase === 'bid' ? (a.bid != null ? a.bid : null) : null,
        taste: t ? { pot: t.pot, seen: t.seen, bid: t.bid } : null,
        spoon: s.phase === 'spoon' ? (a.spoon != null ? a.spoon : null) : null,
        ready: me.ready,
        maxBid: maxBidFor(s, me),
      };
    }
    return v;
  }

  return {
    CARDS, CONFIG, potCountFor, createGame, addPlayer, addBot, removePlayer, setConnected,
    startGame, act, tick, viewFor, resetToLobby, getPlayer,
    _internal: { advance, resolveRound, drawCard },
  };
});
