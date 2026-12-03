/*
 * 한 숟갈 — P2P 네트워크 (PeerJS / WebRTC)
 * 방장 기기가 서버 역할을 하고, 참가자는 방 코드로 방장에게 직접 연결한다.
 * 별도 게임 서버가 필요 없고, PeerJS 공개 시그널링 서버(0.peerjs.com)만 연결 중개에 쓴다.
 *
 * 테스트용으로 시그널링 서버를 바꾸려면 URL에 ?peerHost=localhost&peerPort=9000&peerPath=/ 를 붙인다.
 */
(function () {
  'use strict';

  const PREFIX = 'hansutgal-v1-';
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

  function peerOptions() {
    const q = new URLSearchParams(location.search);
    const opts = { debug: 1 };
    if (q.get('peerHost')) {
      opts.host = q.get('peerHost');
      opts.port = Number(q.get('peerPort') || 9000);
      opts.path = q.get('peerPath') || '/';
      opts.secure = q.get('peerSecure') === '1';
    }
    return opts;
  }

  function randomCode() {
    let c = '';
    for (let i = 0; i < 4; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    return c;
  }

  function friendlyError(err) {
    const type = err && err.type;
    if (type === 'peer-unavailable') return '그 방을 찾을 수 없어요. 방 코드를 다시 확인해 주세요.';
    if (type === 'network' || type === 'server-error' || type === 'socket-error') return '연결 서버에 접속하지 못했어요. 인터넷 연결을 확인해 주세요.';
    if (type === 'browser-incompatible') return '이 브라우저는 지원되지 않아요. 크롬이나 사파리 최신 버전을 써 주세요.';
    return '연결 오류가 발생했어요. (' + (type || (err && err.message) || '알 수 없음') + ')';
  }

  /* ---------- 방장 ---------- */
  class Host {
    constructor(handlers) {
      this.h = handlers; // { onHello(conn, msg) -> pid|null, onAction(pid, a), onLeave(pid) }
      this.peer = null;
      this.code = null;
      this.byPid = new Map();
    }

    start(attempt = 0) {
      return new Promise((resolve, reject) => {
        const code = randomCode();
        const peer = new Peer(PREFIX + code.toLowerCase(), peerOptions());
        let opened = false;
        peer.on('open', () => {
          opened = true;
          this.peer = peer;
          this.code = code;
          resolve(code);
        });
        peer.on('connection', conn => this._accept(conn));
        peer.on('disconnected', () => {
          // 시그널링 서버와만 끊긴 것: 기존 연결은 유지되지만 새 참가를 위해 재접속
          if (!peer.destroyed) setTimeout(() => { try { peer.reconnect(); } catch (e) { /* ignore */ } }, 1500);
        });
        peer.on('error', err => {
          if (!opened) {
            peer.destroy();
            if (err.type === 'unavailable-id' && attempt < 5) this.start(attempt + 1).then(resolve, reject);
            else reject(new Error(friendlyError(err)));
          } else {
            console.warn('[host] peer error', err);
          }
        });
      });
    }

    _accept(conn) {
      let pid = null;
      conn.on('data', msg => {
        if (!msg || typeof msg !== 'object') return;
        if (msg.t === 'hello') {
          const res = this.h.onHello(msg);
          if (!res.ok) {
            conn.send({ t: 'error', msg: res.error, fatal: true });
            setTimeout(() => conn.close(), 300);
            return;
          }
          pid = msg.pid;
          const old = this.byPid.get(pid);
          if (old && old !== conn) { try { old.close(); } catch (e) { /* ignore */ } }
          this.byPid.set(pid, conn);
          conn.send({ t: 'welcome', pid, code: this.code });
          this.h.onJoined(pid);
        } else if (msg.t === 'act' && pid) {
          this.h.onAction(pid, msg.a);
        }
      });
      const gone = () => {
        if (pid && this.byPid.get(pid) === conn) {
          this.byPid.delete(pid);
          this.h.onLeave(pid);
        }
      };
      conn.on('close', gone);
      conn.on('error', gone);
    }

    send(pid, msg) {
      const conn = this.byPid.get(pid);
      if (conn && conn.open) {
        try { conn.send(msg); } catch (e) { console.warn('[host] send failed', e); }
      }
    }

    kick(pid) {
      const conn = this.byPid.get(pid);
      if (conn) {
        this.send(pid, { t: 'error', msg: '방장이 내보냈어요.', fatal: true });
        this.byPid.delete(pid);
        setTimeout(() => conn.close(), 300);
      }
    }

    destroy() { if (this.peer) this.peer.destroy(); }
  }

  /* ---------- 참가자 ---------- */
  class Client {
    constructor(handlers) {
      this.h = handlers; // { onMessage(msg), onStatus(status, detail) }
      this.peer = null;
      this.conn = null;
      this.closedByUser = false;
      this.retry = 0;
    }

    connect(code, hello) {
      this.code = code.toUpperCase();
      this.hello = hello;
      this.closedByUser = false;
      return new Promise((resolve, reject) => {
        const peer = new Peer(peerOptions());
        this.peer = peer;
        let settled = false;
        peer.on('open', () => this._open(resolve, reject, () => settled, v => (settled = v)));
        peer.on('error', err => {
          if (!settled) { settled = true; reject(new Error(friendlyError(err))); }
          else if (err.type === 'peer-unavailable') this.h.onStatus('lost', '방장이 나갔거나 연결이 끊겼어요.');
        });
        peer.on('disconnected', () => {
          if (!peer.destroyed && !this.closedByUser) setTimeout(() => { try { peer.reconnect(); } catch (e) { /* ignore */ } }, 1500);
        });
      });
    }

    _open(resolve, reject, isSettled, setSettled) {
      const conn = this.peer.connect(PREFIX + this.code.toLowerCase(), { reliable: true, serialization: 'json' });
      this.conn = conn;
      const timer = setTimeout(() => {
        if (!isSettled()) { setSettled(true); reject(new Error('방장에게 연결하지 못했어요. 같은 와이파이·데이터 상태를 확인하고 다시 시도해 주세요.')); }
      }, 15000);
      conn.on('open', () => {
        conn.send(Object.assign({ t: 'hello' }, this.hello));
      });
      conn.on('data', msg => {
        if (msg && msg.t === 'welcome' && !isSettled()) {
          setSettled(true);
          clearTimeout(timer);
          this.retry = 0;
          this.h.onStatus('connected');
          resolve(msg);
        }
        if (msg && msg.t === 'error' && msg.fatal && !isSettled()) {
          setSettled(true);
          clearTimeout(timer);
          reject(new Error(msg.msg));
          return;
        }
        this.h.onMessage(msg);
      });
      conn.on('close', () => {
        if (this.closedByUser || !isSettled()) return;
        this.h.onStatus('reconnecting');
        this._reconnect();
      });
    }

    _reconnect() {
      if (this.closedByUser) return;
      this.retry++;
      if (this.retry > 10) { this.h.onStatus('lost', '방장과 연결이 끊겼어요.'); return; }
      setTimeout(() => {
        if (this.closedByUser || !this.peer || this.peer.destroyed) return;
        const conn = this.peer.connect(PREFIX + this.code.toLowerCase(), { reliable: true, serialization: 'json' });
        this.conn = conn;
        conn.on('open', () => conn.send(Object.assign({ t: 'hello' }, this.hello)));
        conn.on('data', msg => {
          if (msg && msg.t === 'welcome') { this.retry = 0; this.h.onStatus('connected'); }
          this.h.onMessage(msg);
        });
        conn.on('close', () => { if (!this.closedByUser) { this.h.onStatus('reconnecting'); this._reconnect(); } });
      }, 2000);
    }

    send(a) {
      if (this.conn && this.conn.open) this.conn.send({ t: 'act', a });
    }

    close() {
      this.closedByUser = true;
      if (this.peer) this.peer.destroy();
    }
  }

  window.HansutgalNet = { Host, Client, friendlyError };
})();
