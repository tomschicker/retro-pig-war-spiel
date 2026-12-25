// Handyseite der Direktverbindung: sieht für net.js aus wie ein WebSocket.
let peer = null;

const ready = broker => {
  if (peer && !peer.destroyed && !peer.disconnected) return Promise.resolve(peer);
  peer?.destroy();
  peer = new globalThis.Peer(broker ?? {});
  return new Promise((ok, bad) => { peer.once('open', () => ok(peer)); peer.once('error', bad); });
};

export class PeerSocket {
  readyState = 0; onopen = null; onclose = null; onmessage = null; onerror = null; #c = null;

  constructor(code, broker, known) {
    ready(broker).then(p => {
      if (this.readyState === 3) return;
      const c = this.#c = p.connect(`retropigwar-${code}`, { reliable: true, serialization: 'raw' });
      const missing = e => {
        if (e.type !== 'peer-unavailable') return;
        p.off('error', missing);
        // War das Handy schon einmal drin, ist das iPad nur kurz weg.
        this.onmessage?.({ data: JSON.stringify({ t: 'reject', reason: known ? 'host' : 'code' }) });
        this.#end();
      };
      p.on('error', missing);
      c.on('open', () => { p.off('error', missing); this.readyState = 1; this.onopen?.(); });
      c.on('data', d => this.onmessage?.({ data: d }));
      c.on('close', () => { p.off('error', missing); this.#end(); });
      c.on('iceStateChanged', s => { if (s === 'failed') this.#end(); });
    }).catch(() => this.#end());
  }

  send(text) { this.#c?.send(text); }
  close() { this.readyState = 3; this.onclose = null; const c = this.#c; setTimeout(() => c?.close(), 100); }
  #end() { if (this.readyState === 3) return; this.readyState = 3; this.onclose?.(); }
}
