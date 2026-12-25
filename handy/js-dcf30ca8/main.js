import { Link, store } from './net.js';
import { Pad, haptic } from './input.js';
import { SquadView } from './squad.js';

const $ = id => document.getElementById(id);
const COLORS = ['#d8402f', '#3f7fd6', '#e8b92e', '#57a83f', '#35bdb2', '#7d5a9e'];
const TEAMS = ['Team Speck', 'Team Schwarte']; // wie src/match/match_rules.gd // wie src/core/palette.gd
const REASONS = {
  code: 'Der Einsatzcode stimmt nicht. Schau noch mal aufs iPad.',
  full: 'Die Truppe ist voll. Mehr als fünf passen nicht in den Schützengraben.',
  version: 'Diese Seite ist veraltet. Bitte neu laden.',
  replaced: 'Du steuerst dein Schwein jetzt in einem anderen Tab.',
};
const link = new Link();
const pad = new Pad($('pad'), msg => link.send(msg));
const squadView = new SquadView(link);
let mySlot = -1, amReady = false, wasLive = false;

const show = screen => { document.body.dataset.screen = screen; };

$('name').value = store.get('name');
$('code').value = (new URLSearchParams(location.search).get('c') ?? '').toUpperCase().slice(0, 4);

$('join-form').addEventListener('submit', e => {
  e.preventDefault();
  const code = $('code').value.trim().toUpperCase();
  if (code.length !== 4) { $('join-msg').textContent = 'Der Einsatzcode hat vier Zeichen.'; $('code').focus(); return; }
  document.activeElement?.blur();
  store.set('name', $('name').value.trim());
  store.set('code', code);
  $('join-msg').textContent = 'Funke das Hauptquartier an …';
  link.join(code, $('name').value.trim());
});

link.addEventListener('welcome', ({ detail: m }) => {
  mySlot = m.slot;
  document.body.style.setProperty('--slot', COLORS[m.slot]);
  $('me').textContent = m.name;
  $('lost').hidden = true;
  show('pad');
  pad.sync();
  keepAwake();
});
link.addEventListener('ping', ({ detail: ms }) => { $('net').textContent = `${ms} ms`; });
link.addEventListener('lost', ({ detail: tries }) => {
  $('net').textContent = 'getrennt';
  if (mySlot < 0) {
    $('join-msg').textContent = tries < 3 ? 'Funke das Hauptquartier an …' : 'Keine Antwort. Ist das Handy im selben WLAN wie das iPad?';
    return;
  }
  $('lost').hidden = false;
  $('lost-msg').textContent = tries < 4 ? 'Suche Hauptquartier …' : 'Das iPad ist nicht da. Ist das Spiel dort offen und das Handy im selben WLAN?';
});
link.addEventListener('rejected', ({ detail: reason }) => {
  mySlot = -1; $('lost').hidden = true;
  $('join-msg').textContent = REASONS[reason] ?? 'Beitritt abgelehnt.';
  show('join');
});
let outcome = '', phase = 'lobby';
link.addEventListener('result', ({ detail: m }) => {
  outcome = m.feldzug ? (m.feldzug.won ? 'Auftrag erfüllt!' : 'Auftrag vergeigt!')
    : m.winner < 0 ? 'Unentschieden!' : m.winners.includes(mySlot) ? 'Sieg! Orden für alle!' : `${m.name} ${m.winners.length > 1 ? 'siegen' : 'siegt'}. Kartoffeln schälen!`;
  $('outcome').textContent = outcome; $('outcome').hidden = false;
});
link.addEventListener('arms', ({ detail: m }) => {
  $('arms-list').replaceChildren(...m.list.map(w => {
    const b = document.createElement('button'), n = document.createElement('b');
    b.append(w.name, n); n.textContent = w.n < 0 ? '∞' : `×${w.n}`;
    b.classList.toggle('sel', w.i === m.sel); b.disabled = w.n === 0;
    b.addEventListener('click', () => { link.send({ t: 'weapon', i: w.i }); haptic(12); $('arms').hidden = true; });
    return b;
  }));
});
$('gear').addEventListener('click', () => { pad.release(); $('arms').hidden = false; });
$('arms-close').addEventListener('click', () => { $('arms').hidden = true; });
link.addEventListener('lobby', ({ detail: m }) => {
  const me = m.players.find(p => p.slot === mySlot);
  if (!me) return;
  phase = m.phase;
  const menu = phase !== 'game'; // Lobby, Karte, Film oder Ergebnis
  if ($('lobby').hidden === menu) pad.release();
  if (menu) { $('turn').textContent = ''; $('wait').hidden = $('arms').hidden = true; $('pad').classList.remove('idle', 'mine'); }
  $('lobby').hidden = !menu;
  if (!menu) squadView.close();
  if (m.phase !== 'result') $('outcome').hidden = true;
  $('me').textContent = me.name;
  amReady = me.ready;
  $('ready').textContent = phase === 'film' ? 'Film überspringen' : amReady ? 'Bereit – doch nicht?' : phase === 'result' && m.info ? 'Weiter!' : 'Kampfbereit!';
  $('side').hidden = !(m.teams && phase === 'lobby');
  $('side').textContent = `${TEAMS[me.side]} – wechseln`;
  $('squad-open').hidden = phase === 'film';
  $('ready').classList.toggle('on', amReady);
  $('roster').replaceChildren(...m.players.map(p => {
    const li = document.createElement('li'), st = document.createElement('span');
    li.style.setProperty('--c', COLORS[p.slot]); li.classList.toggle('off', !p.on);
    li.append(p.name + (p.slot === mySlot ? ' (du)' : ''), st);
    const team = m.teams && phase === 'lobby' ? ` · ${TEAMS[p.side]}` : '';
    st.textContent = (!p.on ? 'Funkloch' : p.bot ? 'Computer' : p.ready ? 'bereit' : 'putzt Stiefel') + team;
    return li;
  }));
  $('lobby-msg').textContent = m.countdown ? 'Gleich geht es los!'
    : phase === 'film' ? 'Film läuft. Popcorn ist aus, es gibt Knäckebrot.'
      : phase === 'result' ? (m.info ? 'Weiter, sobald alle bereit sind.' : 'Revanche, sobald alle bereit sind.')
        : m.info ? `${m.info}. Es geht los, sobald alle bereit sind.` : 'Es geht los, sobald alle bereit sind.';
});
link.addEventListener('turn', ({ detail: m }) => {
  const mine = m.slot === mySlot, live = mine && m.s !== 'resolve';
  if (wasLive && !live) pad.release(); // nichts Gehaltenes in den nächsten Zug mitnehmen
  wasLive = live;
  $('pad').classList.toggle('idle', !live);
  $('pad').classList.toggle('mine', live);
  pad.charges = live && m.s === 'active' && m.power;
  $('wait').hidden = live;
  $('wait-who').textContent = mine ? 'Zug vorbei' : `${m.pig} ist dran`;
  $('turn').textContent = !live ? `Runde ${m.round}` : m.s === 'ready' ? 'Lauf los!'
    : m.s === 'retreat' ? `${m.steer ? 'Lenken!' : 'Lauf!'} ${m.left} s` : `${m.left} s · ${Math.round(m.march)} m`;
  $('gear').disabled = !(live && m.s === 'active');
  if (!live || m.s !== 'active') $('arms').hidden = true;
  $('gear').textContent = `${m.weapon}${m.n < 0 ? '' : ` ×${m.n}`} ▾`;
});
link.addEventListener('fx', ({ detail: m }) => {
  haptic(Math.min(400, Number(m.ms) || 0));
  // iPhones haben im Browser keine Vibration, deshalb blitzt zusätzlich die Lampe.
  $('led').animate([{ transform: 'scale(1.9)', filter: 'brightness(2)' }, { transform: 'none' }], 260);
});

$('ready').addEventListener('click', () => link.send(phase === 'film' ? { t: 'film' } : { t: 'ready', r: !amReady }));
$('side').addEventListener('click', () => link.send({ t: 'side' }));
$('menu').addEventListener('click', () => { pad.release(); $('rename').value = $('me').textContent; $('sheet').hidden = false; });
$('sheet-ok').addEventListener('click', () => {
  const name = $('rename').value.trim();
  if (name && name !== $('me').textContent) { link.name = name; store.set('name', name); link.send({ t: 'name', name }); }
  $('sheet').hidden = true;
});
$('leave').addEventListener('click', () => { link.leave(); store.set('code', ''); mySlot = -1; $('sheet').hidden = true; $('join-msg').textContent = 'Du hast die Truppe verlassen.'; show('join'); });
const page = document.documentElement;
const enterFull = page.requestFullscreen ?? page.webkitRequestFullscreen; // fehlt auf iPhones
const explainFull = () => { $('tip').hidden = false; };
$('fullscreen').hidden = Boolean(navigator.standalone) || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
$('fullscreen').addEventListener('click', () => {
  if (document.fullscreenElement ?? document.webkitFullscreenElement) (document.exitFullscreen ?? document.webkitExitFullscreen).call(document);
  else if (!enterFull) explainFull();
  else try { enterFull.call(page, { navigationUI: 'hide' })?.catch(explainFull); } catch { explainFull(); }
});
$('tip-ok').addEventListener('click', () => { $('tip').hidden = true; });

// Bildschirm wach halten: Browser erlauben das nur auf HTTPS-Seiten (Relay).
async function keepAwake() { try { await navigator.wakeLock?.request('screen'); } catch { /* dann eben nicht */ } }
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pad.release(); else { link.wake(); if (mySlot >= 0) keepAwake(); }
});
addEventListener('pageshow', () => link.wake());
addEventListener('online', () => link.wake());
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('dblclick', e => e.preventDefault());

// iPhones laden Hintergrund-Tabs gern neu: ohne erneutes Tippen zurück ins Spiel.
if (store.get('token') && $('code').value.length === 4 && $('code').value === store.get('code')) $('join-form').requestSubmit();
