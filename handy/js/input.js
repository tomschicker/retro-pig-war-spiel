// Übersetzt Berührungen in den Eingabezustand {x, y, b, p}.
const STICK_MS = 33;   // Richtungsänderungen höchstens ~30-mal je Sekunde
const REPEAT_MS = 250; // gehaltene Eingaben zur Sicherheit wiederholen
const DEAD_ZONE = 0.18;

export function haptic(ms) { try { navigator.vibrate?.(ms); } catch { /* nicht erlaubt */ } }

export class Pad {
  #send; #state = { x: 0, y: 0, b: 0, p: 0.5 }; #timer = 0; #last = 0; #holders = new Map(); #stick = null;

  constructor(root, send) {
    this.#send = send;
    for (const el of root.querySelectorAll('[data-btn]')) this.#button(el);
    this.#dpad(root.querySelector('#dpad'));
    this.#slider(root.querySelector('#power'), root.querySelector('#power-val'));
    setInterval(() => { if (this.#state.b || this.#state.x || this.#state.y) this.#flush(); }, REPEAT_MS);
    addEventListener('blur', () => this.release());
    addEventListener('contextmenu', e => e.preventDefault());
  }

  /** Alles loslassen, z. B. bei gesperrtem Bildschirm oder offenem Menü. */
  release() {
    for (const el of this.#holders.keys()) el.classList.remove('held');
    this.#holders.clear(); this.#stick?.();
    this.#state.b = 0; this.#state.x = this.#state.y = 0;
    this.#flush();
  }

  /** Aktuellen Stand senden, z. B. direkt nach einer Neuverbindung. */
  sync() { this.#flush(); }

  #flush() {
    clearTimeout(this.#timer); this.#timer = 0; this.#last = performance.now();
    this.#send({ t: 'in', ...this.#state });
  }

  #soon() {
    if (this.#timer) return;
    this.#timer = setTimeout(() => this.#flush(), Math.max(0, STICK_MS - (performance.now() - this.#last)));
  }

  #button(el) {
    const bit = Number(el.dataset.btn);
    const up = e => {
      if (this.#holders.get(el) !== e.pointerId) return;
      this.#holders.delete(el); el.classList.remove('held');
      this.#state.b &= ~bit; this.#flush();
    };
    el.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (this.#holders.has(el)) return;
      try { el.setPointerCapture(e.pointerId); } catch { /* Zeiger schon weg */ }
      this.#holders.set(el, e.pointerId); el.classList.add('held');
      this.#state.b |= bit; this.#flush(); haptic(12);
    });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, up);
  }

  #dpad(el) {
    const nub = el.querySelector('#nub'), arrows = [...el.querySelectorAll('.arrow')];
    let id = null;
    const set = (x, y) => {
      const len = Math.hypot(x, y), k = len < DEAD_ZONE ? 0 : Math.min(1, len) / len;
      x = Math.round(x * k * 100) / 100; y = Math.round(y * k * 100) / 100;
      nub.setAttribute('cx', 100 + x * 62); nub.setAttribute('cy', 100 + y * 62);
      const on = { up: y < -0.38, down: y > 0.38, left: x < -0.38, right: x > 0.38 };
      for (const a of arrows) a.classList.toggle('on', on[a.dataset.dir]);
      if (x === this.#state.x && y === this.#state.y) return;
      this.#state.x = x; this.#state.y = y;
      if (x || y) this.#soon(); else this.#flush(); // Loslassen nie verzögern
    };
    const at = e => {
      const r = el.getBoundingClientRect(), half = r.width / 2 * 0.72;
      set((e.clientX - r.left - r.width / 2) / half, (e.clientY - r.top - r.height / 2) / half);
    };
    this.#stick = () => { id = null; set(0, 0); };
    el.addEventListener('pointerdown', e => {
      if (id !== null) return;
      e.preventDefault(); id = e.pointerId;
      try { el.setPointerCapture(id); } catch { /* Zeiger schon weg */ }
      haptic(8); at(e);
    });
    el.addEventListener('pointermove', e => { if (e.pointerId === id) at(e); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      el.addEventListener(t, e => { if (e.pointerId === id) this.#stick(); });
    }
  }

  #slider(el, label) {
    const bar = el.firstElementChild;
    const set = p => {
      p = Math.round(Math.min(1, Math.max(0, p)) * 100) / 100;
      bar.style.width = `${p * 100}%`; bar.style.setProperty('--full', `${100 / Math.max(p, .01)}%`);
      el.setAttribute('aria-valuenow', label.textContent = Math.round(p * 100));
      if (p !== this.#state.p) { this.#state.p = p; this.#soon(); }
    };
    const at = e => { const r = el.getBoundingClientRect(); set((e.clientX - r.left - 6) / (r.width - 12)); };
    el.addEventListener('pointerdown', e => { e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch { /* */ } at(e); });
    el.addEventListener('pointermove', e => { if (el.hasPointerCapture(e.pointerId)) at(e); });
  }
}
