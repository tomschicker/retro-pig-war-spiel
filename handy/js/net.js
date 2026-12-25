// Verbindung zum Spiel. Protokoll: docs/PROTOKOLL.md
export const VERSION = 1;
const PING_MS = 2000, DEAD_MS = 6000, CONNECT_MS = 5000;
const RETRY = [300, 700, 1500, 2500];
// Diese Ablehnungen sind endgültig; alles andere wird weiter versucht.
const FINAL = new Set(['code', 'full', 'version']);

const memory = {};
export const store = {
  get(k) { try { return localStorage.getItem('rpw.' + k) ?? memory[k] ?? ''; } catch { return memory[k] ?? ''; } },
  set(k, v) { memory[k] = v; try { localStorage.setItem('rpw.' + k, v); } catch { /* privater Modus */ } },
};

export class Link extends EventTarget {
  #ws = null; #timer = 0; #ping = 0; #tries = 0; #lastRx = 0; #want = false; #welcomed = false; #rtt = -1; #gen = 0;
  code = ''; name = '';

  join(code, name) {
    this.code = code; this.name = name; this.#want = true; this.#tries = 0;
    this.#open();
  }

  leave() {
    this.send({ t: 'leave' });
    store.set('token', '');
    // Nicht sofort schließen: Godot verwirft beim Verbindungsende ungelesene
    // Nachrichten, das "leave" käme nie an. Normalerweise schließt der Host.
    const ws = this.#ws; this.#ws = null;
    if (ws) { ws.onclose = ws.onmessage = ws.onerror = null; setTimeout(() => ws.close(), 1000); }
    this.#stop();
  }

  send(msg) {
    if (this.#ws?.readyState === 1 && (this.#welcomed || msg.t === 'hello')) this.#ws.send(JSON.stringify(msg));
  }

  /** Nach dem Entsperren sofort prüfen, statt auf den nächsten Takt zu warten. */
  wake() {
    if (!this.#want) return;
    if (this.#ws?.readyState === 1 && Date.now() - this.#lastRx < PING_MS * 1.5) return;
    this.#tries = 0; this.#open();
  }

  #emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }

  #stop() { this.#want = false; this.#gen++; clearTimeout(this.#timer); clearInterval(this.#ping); this.#drop(); }

  #drop() {
    const ws = this.#ws; this.#ws = null; this.#welcomed = false;
    if (ws) { ws.onopen = ws.onclose = ws.onmessage = ws.onerror = null; ws.close(); }
  }

  async #open() {
    clearTimeout(this.#timer); clearInterval(this.#ping); this.#drop();
    const gen = ++this.#gen; // nur der neueste Versuch darf etwas bewirken
    const failed = () => { if (gen === this.#gen) this.#retry(); };
    let ws;
    try {
      const cfg = await (await fetch('config.json', { cache: 'no-store', signal: AbortSignal.timeout(CONNECT_MS) })).json();
      if (gen !== this.#gen) return;
      if (cfg.mode === 'p2p') { // Spiel liegt auf einer reinen Webseite: direkt zum iPad
        const { PeerSocket } = await import('./peer_socket.js');
        if (gen !== this.#gen) return;
        ws = this.#ws = new PeerSocket(this.code, cfg.broker, Boolean(store.get('token')));
        return this.#wire(ws, failed);
      }
      const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
      const url = cfg.mode === 'relay'
        ? `${scheme}://${location.host}${cfg.wsPath}?code=${encodeURIComponent(this.code)}`
        : `${scheme}://${location.hostname}:${cfg.wsPort}/`;
      ws = this.#ws = new WebSocket(url);
    } catch { return failed(); }
    this.#wire(ws, failed);
  }

  #wire(ws, failed) {
    this.#timer = setTimeout(failed, ws instanceof WebSocket ? CONNECT_MS : CONNECT_MS * 2.5);
    ws.onopen = () => {
      this.#lastRx = Date.now();
      this.send({ t: 'hello', v: VERSION, code: this.code, name: this.name, token: store.get('token') });
    };
    ws.onclose = failed;
    ws.onmessage = e => {
      this.#lastRx = Date.now();
      let m; try { m = JSON.parse(e.data); } catch { return; }
      this.#receive(m);
    };
  }

  #receive(m) {
    switch (m.t) {
      case 'welcome':
        clearTimeout(this.#timer);
        this.#welcomed = true; this.#tries = 0; this.name = m.name;
        store.set('token', m.token);
        this.#ping = setInterval(() => {
          if (Date.now() - this.#lastRx > DEAD_MS) return this.#retry();
          this.send({ t: 'ping', c: Math.round(performance.now()), rtt: this.#rtt });
        }, PING_MS);
        this.send({ t: 'ping', c: Math.round(performance.now()), rtt: this.#rtt });
        this.#emit('welcome', m);
        break;
      case 'pong':
        this.#rtt = Math.round(performance.now()) - m.c;
        this.#emit('ping', this.#rtt);
        break;
      case 'reject':
        if (FINAL.has(m.reason)) { this.#stop(); this.#emit('rejected', m.reason); }
        break;
      case 'replaced':
        this.#stop(); this.#emit('rejected', 'replaced');
        break;
      default: this.#emit(m.t, m);
    }
  }

  #retry() {
    clearTimeout(this.#timer); clearInterval(this.#ping); this.#drop();
    this.#gen++;
    if (!this.#want) return;
    this.#emit('lost', this.#tries);
    this.#timer = setTimeout(() => this.#open(), RETRY[Math.min(this.#tries++, RETRY.length - 1)]);
  }
}
