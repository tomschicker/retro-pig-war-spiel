// Spielseite der Direktverbindung (WebRTC). Der Vermittler hilft nur beim Finden;
// danach laufen alle Spieldaten direkt zwischen iPad und Handy.
// Gleiche Rahmen wie beim Relay: open, msg, close, room, status.
(() => {
  const RETRY_MS = 2500, TAKEN_MAX = 8;
  let peer = null, code = '', inbox = [], next = 1, taken = 0, timer = 0, stopped = true;
  const phones = new Map();
  const push = f => inbox.push(f);
  const later = () => { clearTimeout(timer); if (!stopped) timer = setTimeout(open, RETRY_MS); };

  function open() {
    if (stopped) return;
    if (peer && !peer.destroyed) {
      // Vermittler kurz weg? Bestehende Handys bleiben verbunden.
      if (peer.disconnected) { try { peer.reconnect(); return; } catch { /* neu aufbauen */ } } else return;
    }
    peer = new Peer(`retropigwar-${code}`, window.rpwConfig.broker ?? {});
    peer.on('open', () => { taken = 0; push({ k: 'room' }); });
    peer.on('connection', c => {
      const id = next++;
      c.on('open', () => { phones.set(id, c); push({ k: 'open', c: id }); });
      c.on('data', d => { if (typeof d === 'string' && d.length <= 1024 && phones.has(id)) push({ k: 'msg', c: id, d }); });
      const gone = () => { if (phones.delete(id)) push({ k: 'close', c: id }); };
      c.on('close', gone); c.on('error', gone);
      c.on('iceStateChanged', s => { if (s === 'failed' || s === 'closed') { gone(); c.close(); } });
    });
    peer.on('disconnected', () => { push({ k: 'status', up: false }); later(); });
    peer.on('error', e => {
      if (e.type === 'unavailable-id') { // nach dem Neuladen gibt der Vermittler den Namen erst nach Sekunden frei
        peer.destroy();
        if (++taken >= TAKEN_MAX) { sessionStorage.removeItem('rpw.room'); location.reload(); return; }
      }
      push({ k: 'status', up: peer.open && !peer.disconnected });
      later();
    });
  }

  window.rpwPeer = {
    start(c) { code = c; stopped = false; open(); },
    take() { const out = inbox.length ? JSON.stringify(inbox) : ''; inbox = []; return out; },
    send(id, text) { const c = phones.get(id); if (c?.open) c.send(text); },
    close(id) { const c = phones.get(id); phones.delete(id); setTimeout(() => c?.close(), 150); },
    stop() { stopped = true; clearTimeout(timer); peer?.destroy(); phones.clear(); },
  };
})();
