// 봇만으로 게임을 끝까지 돌려 규칙 엔진을 검증한다:  node hansutgal/test/sim.test.js
const assert = require('assert');
const G = require('../game.js');

function runGame(nPlayers) {
  const s = G.createGame();
  for (let i = 0; i < nPlayers; i++) assert.ok(G.addBot(s).ok);
  let now = 1000;
  assert.ok(G.startGame(s, now).ok);
  assert.strictEqual(s.pots.length, G.potCountFor(nPlayers));
  let guard = 0;
  const phases = new Set();
  while (s.phase !== 'end' && guard++ < 20000) {
    now += 500;
    G.tick(s, now);
    phases.add(s.phase);
    // talk / reveal 은 봇만 있으면 시간 초과로만 넘어감
    for (const p of s.players) {
      assert.ok(p.score >= 0, 'score never negative');
      assert.strictEqual(p.ghost, p.score === 0 ? true : p.ghost);
    }
  }
  assert.strictEqual(s.phase, 'end', 'game finishes');
  assert.ok(s.final.ranking.length === nPlayers);
  assert.ok(s.history.length >= 1 && s.history.length <= 5);
  return { s, phases };
}

for (const n of [3, 4, 5, 6, 8]) {
  for (let k = 0; k < 30; k++) runGame(n);
}
console.log('random bot games: ok');

// 정산 규칙 단위 테스트
function fixed(cardsPerPot, spoons, nPlayers = 4) {
  const s = G.createGame();
  for (let i = 0; i < nPlayers; i++) G.addPlayer(s, { id: 'p' + i, name: 'P' + i });
  G.startGame(s, 0);
  s.pots = cardsPerPot.map(cards => ({ cards: cards.map((c, j) => ({ type: c[0], owner: c[1], seq: j })) }));
  s.phase = 'spoon';
  s.actions = {};
  spoons.forEach((pot, i) => { if (pot != null) s.actions['p' + i] = { spoon: pot, done: true, spoonTime: 1000 }; });
  G._internal.resolveRound(s, 0);
  return s;
}

// 진미 2 + 특급 1 = 8점, 2명이 나눠 먹으면 4점씩
let s = fixed([[['meat', null], ['meat', 'p3'], ['lobster', 'p2']], [['meat', null]], [['spice', null]]], [0, 0, 1, 2]);
assert.deepStrictEqual(s.players.map(p => p.score), [14, 14, 12, 10]);

// 독: 먹은 사람 각자 -5, 넣은 사람(p3)은 먹은 다른 사람 1명당 +2
s = fixed([[['meat', null], ['poison', 'p3']], [['meat', null]], [['meat', null]]], [0, 0, 1, 2]);
// p0,p1: 2/2=1 - 5 = -4 → 6 ; p2: +2 → 12 ; p3: +2 (pot2) + 4 (reward) → 16
assert.deepStrictEqual(s.players.map(p => p.score), [6, 6, 12, 16]);

// 불고추 ×2 : 진미 2 → 4, 독 1 → 10 피해
s = fixed([[['meat', null], ['poison', 'p3'], ['chili', 'p2']], [['meat', null]], [['meat', null]]], [0, 1, 2, null]);
assert.strictEqual(s.players[0].score, 10 + 4 - 10);
assert.strictEqual(s.players[3].score, 10 + 2);

// 해독초는 셰프 독부터 무효 → p3의 독은 살아 있음
s = fixed([[['poison', null], ['poison', 'p3'], ['herb', 'p2']], [['meat', null]], [['meat', null]]], [0, 1, 2, null]);
assert.strictEqual(s.players[0].score, 5);
assert.strictEqual(s.players[3].score, 12);

// 0점 이하 → 유령, 유령이 독 보상으로 점수를 얻으면 부활
s = fixed([[['poison', null], ['poison', null], ['poison', null]], [['meat', null]], [['meat', null]]], [0, 1, 2, null]);
assert.strictEqual(s.players[0].score, 0);
assert.strictEqual(s.players[0].ghost, true);

// 시식권: 최고가 단독일 때만 낙찰
const b = G.createGame();
for (let i = 0; i < 4; i++) G.addPlayer(b, { id: 'p' + i, name: 'P' + i });
G.startGame(b, 0);
for (let i = 0; i < 4; i++) G.act(b, 'p' + i, { kind: 'cook', card: 0, pot: 0 }, 10);
assert.strictEqual(b.phase, 'bid');
G.act(b, 'p0', { kind: 'bid', amount: 2 }, 20);
G.act(b, 'p1', { kind: 'bid', amount: 2 }, 20);
G.act(b, 'p2', { kind: 'bid', amount: 1 }, 20);
G.act(b, 'p3', { kind: 'bid', amount: 0 }, 20);
assert.strictEqual(b.phase, 'talk', 'tie at top → nobody tastes');
assert.strictEqual(b.tasters.length, 0);

// 비밀 정보 노출 검사: 다른 사람 손패/재료 주인이 view에 없어야 함
const v = G.viewFor(b, 'p1', 30);
const json = JSON.stringify(v);
assert.ok(!/"owner"/.test(json), 'no owners leak');
assert.strictEqual(v.me.id, 'p1');
console.log('scoring rules: ok');
