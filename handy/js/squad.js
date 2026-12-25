// Truppenverwaltung: Charaktere, Laufbahnen, Beförderungen. Das Spiel prüft
// jeden Wunsch selbst; hier wird nur angezeigt und gefragt.
const $ = id => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };

export class SquadView {
  #link; #catalog = { pigs: [], careers: [] }; #squad = null; #confirm = -1;

  constructor(link) {
    this.#link = link;
    link.addEventListener('catalog', ({ detail }) => { this.#catalog = detail; this.#draw(); });
    link.addEventListener('squad', ({ detail }) => { this.#squad = detail; this.#draw(); });
    $('squad-open').addEventListener('click', () => { $('squad').hidden = false; $('squad-list').scrollTop = 0; });
    $('squad-close').addEventListener('click', () => this.close());
  }

  close() { $('squad').hidden = true; this.#confirm = -1; }

  #send(op, pig, id) { this.#confirm = -1; this.#link.send({ t: 'squad', op, pig, id }); }

  #draw() {
    const s = this.#squad;
    if (!s) return;
    $('squad-dot').hidden = !s.pigs.some(p => p.choose);
    $('squad-title').textContent = s.battles ? `${s.wins} von ${s.battles} Schlachten gewonnen` : 'Frisch eingerückt';
    const cards = s.pigs.map((p, i) => this.#card(p, i, s.pigs));
    if (s.fallen.length) {
      const f = el('section', '', 'pig');
      f.append(el('h3', 'Ehrentafel'), ...s.fallen.slice(-8).reverse().map(x => el('p', `${x.name}, ${x.rank}. ${x.battles} Schlachten, ${x.kills} Abschüsse.`)));
      cards.push(f);
    }
    $('squad-list').replaceChildren(...cards);
  }

  #card(p, i, all) {
    const who = this.#catalog.pigs.find(c => c.id === p.id) ?? { name: p.id, trait: '', bio: '' };
    const career = this.#catalog.careers.find(c => c.id === p.career);
    const box = el('section', '', 'pig'), h = el('h3', who.name), acts = el('div', '', 'acts');
    h.append(el('small', p.title));
    const xp = el('div', '', 'xp'), bar = el('i'); bar.style.width = `${Math.round(p.progress * 100)}%`; xp.append(bar);
    box.append(h, el('p', `${who.trait}. ${who.bio}`, 'bio'), xp,
      el('p', p.battles ? `${p.battles} Schlachten · ${p.kills} Abschüsse${p.wounds ? ` · ${p.wounds}× Lazarett` : ''}` : 'Noch keine Schlacht'));
    if (p.news) box.append(el('p', p.news, 'news'));
    if (career) box.append(el('p', `${career.title}: ${career.perks.join('. ')}.`));
    if (p.choose) {
      const list = el('div', '', 'careers');
      list.append(el('p', 'Befördert! Welche Laufbahn soll es sein?', 'news'), ...this.#catalog.careers.map(c => {
        const b = el('button'); b.append(el('b', c.title), el('span', `${c.motto} ${c.perks.join('. ')}.`));
        b.addEventListener('click', () => this.#send('career', i, c.id));
        return b;
      }));
      box.append(list);
    }
    if (i > 0) { const b = el('button', 'Nach vorn'); b.addEventListener('click', () => this.#send('first', i)); acts.append(b); }
    if (p.xp === 0) {
      const pick = el('select'); pick.setAttribute('aria-label', 'Anderes Schwein wählen');
      pick.append(el('option', 'Anderes Schwein …'), ...this.#catalog.pigs.filter(c => !all.some(x => x.id === c.id))
        .map(c => { const o = el('option', `${c.name} (${c.trait})`); o.value = c.id; return o; }));
      pick.addEventListener('change', () => { if (pick.selectedIndex > 0) this.#send('swap', i, pick.value); });
      acts.append(pick);
    } else {
      const sure = this.#confirm === i, b = el('button', sure ? `${who.name} wirklich entlassen?` : 'Entlassen');
      b.addEventListener('click', () => { if (sure) this.#send('dismiss', i); else { this.#confirm = i; this.#draw(); } });
      acts.append(b);
    }
    box.append(acts);
    return box;
  }
}
