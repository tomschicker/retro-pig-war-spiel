// Übersetzt Berührungen in den Eingabezustand: links laufen, wischen zielt,
// Feuer halten lädt auf. Beschreibung: docs/PROTOKOLL.md
const STICK_MS = 33;   // Richtungsänderungen höchstens ~30-mal je Sekunde
const REPEAT_MS = 250; // gehaltene Eingaben zur Sicherheit wiederholen
const DEAD_ZONE = 0.16;
const FIRE = 1;
const CANCEL_PX = 45;  // so weit neben dem Feuerknopf losgelassen, bricht ab

export function haptic(ms) { try { navigator.vibrate?.(ms); } catch { /* nicht erlaubt */ } }
const capture = (el, id) => { try { el.setPointerCapture(id); } catch { /* Zeiger schon weg */ } };
const round = v => Math.round(v * 100) / 100;

export class Pad {
  /** Lädt die aktuelle Waffe auf, solange Feuer gehalten wird? */
  #charges = false;
  #send; #state = { x: 0, y: 0, b: 0 }; #dx = 0; #dy = 0; #timer = 0; #last = 0; #holders = new Map(); #stop = []; #fire;

  constructor(root, send) {
    this.#send = send;
    this.#fire = root.querySelector('.fire');
    for (const el of root.querySelectorAll('[data-btn]')) this.#button(el);
    this.#stick(root.querySelector('#stick'));
    this.#aim(root.querySelector('#aim'));
    setInterval(() => { if (this.#state.b || this.#state.x || this.#state.y) this.#flush(); }, REPEAT_MS);
    addEventListener('blur', () => this.release());
    addEventListener('contextmenu', e => e.preventDefault());
  }

  set charges(on) {
    this.#charges = on;
    this.#fire.parentElement.classList.toggle('charges', on);
    if (!this.#holders.has(this.#fire)) this.#label();
  }

  /** Alles loslassen, z. B. bei gesperrtem Bildschirm oder offenem Menü. Schießt nicht. */
  release() {
    for (const el of this.#holders.keys()) el.classList.remove('held', 'off');
    this.#holders.clear(); for (const stop of this.#stop) stop();
    this.#state.b = this.#state.x = this.#state.y = 0;
    this.#label(); this.#flush({ c: 1 });
  }

  /** Aktuellen Stand senden, z. B. direkt nach einer Neuverbindung. */
  sync() { this.#flush(); }

  #flush(extra = {}) {
    clearTimeout(this.#timer); this.#timer = 0; this.#last = performance.now();
    const msg = { t: 'in', m: 1, ...this.#state, ...extra };
    if (this.#dx || this.#dy) { msg.dx = round(this.#dx); msg.dy = round(this.#dy); this.#dx = this.#dy = 0; }
    this.#send(msg);
  }

  #soon() {
    if (this.#timer) return;
    this.#timer = setTimeout(() => this.#flush(), Math.max(0, STICK_MS - (performance.now() - this.#last)));
  }

  #label(text = 'Feuer', hint = this.#charges ? 'gedrückt halten' : '') {
    this.#fire.querySelector('b').textContent = text;
    this.#fire.querySelector('small').textContent = hint;
  }

  #button(el) {
    const bit = Number(el.dataset.btn), fire = bit === FIRE;
    const outside = e => {
      const r = el.getBoundingClientRect();
      return e.clientX < r.left - CANCEL_PX || e.clientX > r.right + CANCEL_PX || e.clientY < r.top - CANCEL_PX || e.clientY > r.bottom + CANCEL_PX;
    };
    const up = e => {
      if (this.#holders.get(el) !== e.pointerId) return;
      const off = el.classList.contains('off') || e.type === 'pointercancel';
      this.#holders.delete(el); el.classList.remove('held', 'off');
      this.#state.b &= ~bit; this.#flush(off ? { c: 1 } : {});
      if (fire) this.#label();
    };
    el.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (this.#holders.has(el)) return;
      capture(el, e.pointerId);
      this.#holders.set(el, e.pointerId); el.classList.add('held');
      if (fire && this.#charges) this.#label('Loslassen!', 'wegziehen bricht ab');
      this.#state.b |= bit; this.#flush(); haptic(12);
    });
    if (fire) el.addEventListener('pointermove', e => {
      if (!this.#charges || this.#holders.get(el) !== e.pointerId) return;
      const off = outside(e);
      if (el.classList.toggle('off', off) !== off) return;
      this.#label(off ? 'Abbruch' : 'Loslassen!', off ? '' : 'wegziehen bricht ab');
    });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, up);
  }

  #stick(el) {
    const well = el.querySelector('#well'), nub = el.querySelector('#nub');
    let id = null, ox = 0, oy = 0, reach = 50;
    const set = (x, y) => {
      const len = Math.hypot(x, y), k = len < DEAD_ZONE ? 0 : Math.min(1, len) / len;
      x = round(x * k); y = round(y * k);
      nub.style.transform = `translate(${x * reach}px, ${y * reach}px)`;
      if (x === this.#state.x && y === this.#state.y) return;
      this.#state.x = x; this.#state.y = y;
      if (x || y) this.#soon(); else this.#flush(); // Loslassen nie verzögern
    };
    const at = e => set((e.clientX - ox) / reach, (e.clientY - oy) / reach);
    const stop = () => { id = null; well.style.transform = ''; set(0, 0); };
    this.#stop.push(stop);
    el.addEventListener('pointerdown', e => {
      if (id !== null) return;
      e.preventDefault(); id = e.pointerId; capture(el, id);
      // Wo der Daumen landet, ist die Mitte. So geht es, ohne aufs Handy zu
      // schauen. Nur wer am Rand auftippt, läuft sofort in diese Richtung.
      const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      reach = Math.min(r.width, r.height) * 0.27;
      const dx = e.clientX - cx, dy = e.clientY - cy, k = Math.min(1, reach / (Math.hypot(dx, dy) || 1));
      ox = cx + dx * k; oy = cy + dy * k;
      well.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
      haptic(8); at(e);
    });
    el.addEventListener('pointermove', e => { if (e.pointerId === id) at(e); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, e => { if (e.pointerId === id) stop(); });
  }

  /** Langsam wischen zielt fein, schnell wischen dreht weit. */
  #aim(el) {
    let id = null, x = 0, y = 0, t = 0;
    const stop = () => { id = null; el.classList.remove('held'); };
    this.#stop.push(stop);
    el.addEventListener('pointerdown', e => {
      if (id !== null) return;
      e.preventDefault(); id = e.pointerId; capture(el, id);
      x = e.clientX; y = e.clientY; t = e.timeStamp; el.classList.add('held');
    });
    el.addEventListener('pointermove', e => {
      if (e.pointerId !== id) return;
      const dx = e.clientX - x, dy = e.clientY - y, speed = Math.hypot(dx, dy) / Math.max(8, e.timeStamp - t);
      const gain = 0.14 + 0.41 * Math.min(1, speed / 0.8);
      x = e.clientX; y = e.clientY; t = e.timeStamp;
      this.#dx += dx * gain; this.#dy -= dy * gain * 0.7;
      this.#soon();
    });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, e => { if (e.pointerId === id) stop(); });
  }
}
