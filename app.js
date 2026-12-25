const $ = (s, el = document) => el.querySelector(s);
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
};
const walk = $('#walk');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const all = ROOMS.flatMap(r => r.photos.map(p => Object.assign(p, { room: r })));
const byId = Object.fromEntries(all.map(p => [p.id, p]));

// Notes and the chosen last photo live only in this browser.
const store = {
  read() { try { return JSON.parse(localStorage.getItem('porto-museum')) || {}; } catch { return {}; } },
  write(change) {
    try { localStorage.setItem('porto-museum', JSON.stringify({ ...this.read(), ...change })); return true; }
    catch { return false; }
  },
};
const notes = store.read().notes || {};
let lastId = byId[store.read().last] ? store.read().last : 'home-15-9';

const when = d => new Date(d.replace(' ', 'T')).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const short = d => new Date(d.replace(' ', 'T')).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

// Photos arrive one room at a time, as photos/<room>.json: an array of { id, src }.
const packs = {};
const srcs = {};
function load(roomId) {
  packs[roomId] ||= fetch(`photos/${roomId}.json?v=${ROOMS.find(r => r.id === roomId).v}`)
    .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(list => {
      for (const { id, src } of list) {
        srcs[id] = src;
        document.querySelectorAll(`img[data-photo="${id}"]`).forEach(m => { m.src = src; });
      }
    })
    .catch(() => { delete packs[roomId]; }); // tried again the next time the room is near
  return packs[roomId];
}
function photo(p) {
  const m = el('img', { width: p.w, height: p.h, alt: p.t, draggable: false });
  m.dataset.photo = p.id;
  if (srcs[p.id]) m.src = srcs[p.id];
  return m;
}
function work(p, h) {
  const b = el('button', { className: 'work', onclick: () => openView(p) });
  b.style.setProperty('--h', h);
  b.style.setProperty('--r', (p.w / p.h).toFixed(4));
  b.dataset.id = p.id;
  b.append(el('span', { className: 'frame' }, photo(p)), el('span', { className: 'tag' }));
  if (p.video) $('.frame', b).append(clip(p));
  tag(b, p);
  return b;
}
// Videos hang like photos and play, without sound, while they are in sight.
let clipsOn = store.read().clips ?? !calm.matches;
const inSight = new Set();
const wallClips = new IntersectionObserver(entries => {
  for (const { target, isIntersecting } of entries) {
    if (isIntersecting) inSight.add(target); else inSight.delete(target);
    playOrPause(target);
  }
}, { threshold: .3 });
function playOrPause(v) {
  if (!inSight.has(v) || !clipsOn || $('dialog[open]')) { v.pause(); return; }
  if (!v.src) v.src = v.dataset.clip;
  v.play().catch(() => {}); // the still stays up if the browser refuses
}
const refreshClips = () => inSight.forEach(playOrPause);
function clip(p) {
  const v = el('video', { muted: true, loop: true, playsInline: true, preload: 'none', tabIndex: -1 });
  v.setAttribute('aria-hidden', 'true');
  v.dataset.clip = p.video;
  v.addEventListener('playing', () => v.classList.add('on'));
  wallClips.observe(v);
  return v;
}
function tag(b, p) {
  const t = $('.tag', b);
  t.replaceChildren(p.t, el('time', { textContent: short(p.d) + (p.video ? ', video' : '') }));
  if (notes[p.id]) t.append(el('span', { className: 'mine', textContent: notes[p.id] }));
}

// Hanging: large works alone, neighbouring small landscapes stacked in pairs, upright works at two heights.
function hangWall(wall, photos) {
  let low = true;
  for (let i = 0; i < photos.length; i++) {
    const p = photos[i], q = photos[i + 1];
    const wide = x => x && !x.big && !x.video && x.w / x.h > 1.2;
    const hang = el('div', { className: 'hang' });
    if (wide(p) && wide(q)) { hang.append(work(p, 25), work(q, 25)); i++; }
    else if (p.big || p.w > p.h * 1.05) hang.append(work(p, p.big ? 60 : 40));
    else { low = !low; hang.append(work(p, low ? 41 : 50)); }
    wall.append(hang);
  }
}
const small = p => el('button', { onclick: () => openView(p) }, photo(p), el('span', { textContent: p.t }));
let nextBridge = () => {}; // auto walk turns the bridge through time as it passes
const hangers = {
  wall: hangWall,
  bridge(wall, photos) {
    const imgs = photos.map(p => photo(p));
    const cap = el('p');
    let at = 0;
    const show = i => {
      at = i;
      imgs.forEach((m, k) => m.classList.toggle('on', k === i));
      cap.textContent = `${photos[i].t}, ${when(photos[i].d)}`;
      range.setAttribute('aria-valuetext', cap.textContent);
      stage.setAttribute('aria-label', `Open: ${photos[i].t}`);
    };
    const stage = el('button', { className: 'stage', onclick: () => openView(photos[at]) }, ...imgs);
    const range = el('input', { type: 'range', min: 0, max: photos.length - 1, value: 0, ariaLabel: 'Move through time', oninput: e => show(+e.target.value) });
    show(0);
    nextBridge = () => {
      const { left, right } = stage.getBoundingClientRect(), mid = (left + right) / 2;
      if (mid > 0 && mid < innerWidth) { range.value = (at + 1) % photos.length; show(+range.value); }
    };
    wall.append(el('div', { className: 'bridge' }, stage, range, cap));
  },
  shelves: (wall, photos) => wall.append(el('div', { className: 'shelves' }, ...photos.map(small))),
  shoes: (wall, photos) => wall.append(el('div', { className: 'shoes' }, ...photos.map(small))),
  cats: (wall, photos) => wall.append(el('div', { className: 'cats' }, ...photos.map(p => work(p, 24)))),
};

for (const r of ROOMS) {
  const wall = el('div', { className: 'wall' },
    el('div', { className: 'intro' },
      el('h2', { textContent: r.title }),
      el('p', { className: 'where' }, r.place, el('br'), r.dates),
      el('p', { className: 'text', textContent: r.text })));
  hangers[r.kind](wall, r.photos);
  const room = el('section', { className: `room ${r.kind}-room`, id: r.id }, wall, el('div', { className: 'floor' }));
  room.dataset.paint = r.paint;
  room.dataset.title = r.title;
  walk.append(room);
}

// Last room
const lastWall = el('div', { className: 'wall' });
const lastRoom = el('section', { className: 'room last', id: 'last' }, lastWall, el('div', { className: 'floor' }));
lastRoom.dataset.paint = 'plaster';
lastRoom.dataset.title = 'The last photo';
walk.append(lastRoom);
function hangLast() {
  const n = Object.keys(notes).length;
  const save = el('button', { textContent: 'Copy my labels', onclick: copyLabels, disabled: !n });
  lastWall.replaceChildren(
    el('div', { className: 'intro' }, el('h2', { textContent: 'The last photo' }),
      el('p', { className: 'text', textContent: 'One picture for the whole semester. Open any photo or video in the galleries and choose “Hang this in the last room” to replace it.' })),
    el('div', { className: 'hang' }, work(byId[lastId], 56)),
    el('div', { className: 'out' },
      el('p', { textContent: n ? `You have written ${n} of ${all.length} labels. They are stored in this browser only, so copy them somewhere safe.` : `None of the ${all.length} photos and videos has a label in your own words yet. Open one and write what it leaves out.` }),
      save, el('button', { textContent: 'Back to the entrance', onclick: () => go(0) })));
}
hangLast();
async function copyLabels(e) {
  const text = all.filter(p => notes[p.id]).map(p => `${p.t}\n${p.room.title}, ${when(p.d)} (${p.id})\n${notes[p.id]}\n`).join('\n');
  const b = e.currentTarget;
  try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; }
  catch { b.textContent = 'Copying is blocked in this browser'; }
}

// Walking
const rooms = [...walk.children];
let here = 0;
let target = null;
function go(i, focus) {
  i = Math.max(0, Math.min(rooms.length - 1, i));
  target = null;
  wait(2500); // time to arrive and read before Auto walk goes on
  // Own glide for the next room, the same one the wheel and arrow keys use
  if (calm.matches || Math.abs(i - here) > 1) walk.scrollLeft = rooms[i].offsetLeft;
  else step(rooms[i].offsetLeft - walk.scrollLeft);
  locate();
  if (focus) walk.focus({ preventScroll: true });
}
const goId = id => go(rooms.findIndex(r => r.id === id), true);
function step(dx) {
  const max = walk.scrollWidth - walk.clientWidth;
  if (calm.matches) { walk.scrollLeft += dx; return; }
  const idle = target === null;
  target = Math.max(0, Math.min(max, (idle ? walk.scrollLeft : target) + dx));
  if (idle) { last = performance.now(); requestAnimationFrame(glide); }
}
let last = 0;
function glide(now) {
  if (target === null) return;
  const ease = 1 - Math.exp(-Math.max(1, now - last) / 95);
  last = now;
  const d = target - walk.scrollLeft;
  if (Math.abs(d) < 2) { walk.scrollLeft = target; target = null; return; }
  walk.scrollLeft += Math.sign(d) * Math.max(1, Math.abs(d) * ease);
  requestAnimationFrame(glide);
}
walk.addEventListener('wheel', e => {
  if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
  e.preventDefault();
  step(e.deltaY * (e.deltaMode === 1 ? 36 : 1.3));
}, { passive: false });
walk.addEventListener('pointerdown', () => { target = null; });
addEventListener('keydown', e => {
  if ($('dialog[open]') || e.target.matches('input, textarea')) return;
  const w = innerWidth;
  const moves = { ArrowRight: w * .4, ArrowLeft: -w * .4, PageDown: w * .85, PageUp: -w * .85 };
  if (moves[e.key]) { e.preventDefault(); step(moves[e.key]); }
  if (e.key === 'Home') go(0);
  if (e.key === 'End') go(rooms.length - 1);
});
function locate() {
  const x = walk.scrollLeft + innerWidth * .4;
  here = Math.max(0, rooms.findLastIndex(r => r.offsetLeft <= x));
  // Fetch this room and its neighbours before they are reached
  rooms.slice(Math.max(0, here - 1), here + 3).forEach(r => {
    if (r.id === 'last') load(byId[lastId].room.id);
    else if (r.id !== 'entrance') load(r.id);
  });
  // Only when it changes: this runs on every scroll, and new text costs a layout
  if ($('#here').textContent !== rooms[here].dataset.title) $('#here').textContent = rooms[here].dataset.title;
  $('#prev').disabled = here === 0;
  $('#next').disabled = here === rooms.length - 1;
}
walk.addEventListener('scroll', locate, { passive: true });
addEventListener('resize', locate);
$('#enter').onclick = () => go(1, true);
$('#prev').onclick = () => go(here - 1);
$('#next').onclick = () => go(here + 1);

// Auto walk: a steady pace to the last room. It stands still while the screen is held or the mouse
// is on a picture, and goes on when let go. After a swipe it takes over as soon as the swipe slows to its own pace.
// After opening something or going to a room it waits a moment first.
const auto = $('#auto');
let autoOn = false, held = false, heldSince = 0, over = false, waitUntil = 0, lock = null;
const wait = ms => { waitUntil = Math.max(waitUntil, performance.now() + ms); };
function setAuto(on) {
  if (on === autoOn) return;
  autoOn = on;
  auto.textContent = on ? 'Auto walk: on' : 'Auto walk: off';
  auto.setAttribute('aria-pressed', on);
  walk.classList.toggle('auto', on);
  keepAwake();
  if (!on) return;
  if (walk.scrollLeft >= walk.scrollWidth - walk.clientWidth - 2) go(0);
  const pace = () => Math.max(55, innerWidth * .1); // pixels a second
  let at = walk.scrollLeft, before = performance.now(), turned = before, speed = pace();
  waitUntil = 0;
  requestAnimationFrame(function stroll(now) {
    if (!autoOn) return;
    const dt = Math.min(250, Math.max(0, now - before));
    before = now;
    const moved = walk.scrollLeft - at; // by someone else since the last frame
    if ($('dialog[open]')) wait(1200);
    else if (target !== null) wait(60);
    else if (held) wait(100);
    else if (over && (over = onPicture(document.elementFromPoint(mouse.x, mouse.y)))) wait(250); // long enough to cross to the next frame
    else if (Math.abs(moved) > Math.max(2, pace() * 1.3 * dt / 1000)) wait(80); // still coasting after a swipe
    if (now < waitUntil) {
      at = walk.scrollLeft;
      const coasting = !held && !over && dt ? Math.max(-1500, Math.min(1500, moved / dt * 1000)) : 0;
      speed = (speed + coasting) / 2;
      if (Math.abs(speed) < pace()) speed = pace();
    } else {
      speed = pace() + (speed - pace()) * Math.exp(-dt / 300); // from the speed of the swipe down to a walk
      at += speed * dt / 1000;
      walk.scrollLeft = at;
      if (now - turned > 1300) { turned = now; nextBridge(); }
      if (at >= walk.scrollWidth - walk.clientWidth) { setAuto(false); return; }
    }
    requestAnimationFrame(stroll);
  });
}
auto.onclick = () => setAuto(!autoOn);
walk.addEventListener('input', () => wait(2500));
// Scrolling on is leaving the picture, even if the mouse ends up on the next one
walk.addEventListener('wheel', () => { over = false; wait(80); }, { passive: true });
function hold(on) {
  if (on && !held) heldSince = performance.now();
  held = on;
}
// Only a mouse that is really moved onto a picture counts, not a picture that drifts under a resting one
const mouse = { x: -1, y: -1 };
const onPicture = n => !!n?.closest?.('.work, .bridge, .shelves, .shoes, .poster');
document.addEventListener('pointermove', e => {
  if (e.pointerType === 'touch' || (e.clientX === mouse.x && e.clientY === mouse.y)) return;
  mouse.x = e.clientX;
  mouse.y = e.clientY;
  over = onPicture(e.target);
});
document.documentElement.addEventListener('mouseleave', () => { over = false; });
// Touch events for fingers, because pointer events end as soon as a swipe starts to scroll
walk.addEventListener('touchstart', () => hold(true), { passive: true });
['touchend', 'touchcancel'].forEach(t => addEventListener(t, e => hold(e.touches.length > 0), { passive: true }));
walk.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button === 0) hold(true); });
['pointerup', 'pointercancel', 'blur'].forEach(t => addEventListener(t, e => { if (e.pointerType !== 'touch') hold(false); }));
// Holding a photo to stop is not a wish to open it, nor to get the browser's image menu
walk.addEventListener('click', e => {
  if (autoOn && !over && e.detail && performance.now() - heldSince > 400) { e.preventDefault(); e.stopPropagation(); }
}, true);
walk.addEventListener('contextmenu', e => { if (autoOn && held) e.preventDefault(); });
addEventListener('keydown', e => { if (e.key === 'Tab') wait(8000); }); // time to reach a photo by keyboard
// A phone would otherwise dim its screen halfway through a room
async function keepAwake() {
  try {
    if (autoOn && !document.hidden) {
      const l = await navigator.wakeLock.request('screen');
      if (autoOn) { lock?.release(); lock = l; } else l.release();
    } else { lock?.release(); lock = null; }
  } catch {} // not offered by every browser
}
document.addEventListener('visibilitychange', keepAwake);

// Floor plan
const plan = $('#plan');
rooms.forEach((r, i) => {
  const info = ROOMS.find(x => x.id === r.id);
  $('#plan-list').append(el('li', {}, el('button', { onclick: () => { plan.close(); go(i, true); } },
    r.dataset.title, el('small', { textContent: info ? info.place : '' }))));
});
$('#plan-open').onclick = () => {
  locate();
  [...$('#plan-list').children].forEach((li, i) => i === here ? li.firstChild.setAttribute('aria-current', 'true') : li.firstChild.removeAttribute('aria-current'));
  plan.showModal();
  refreshClips();
};

const clipSwitch = $('#clips');
function labelClips() {
  clipSwitch.textContent = clipsOn ? 'Videos on the walls: playing' : 'Videos on the walls: still';
  clipSwitch.setAttribute('aria-pressed', clipsOn);
}
clipSwitch.onclick = () => { clipsOn = !clipsOn; store.write({ clips: clipsOn }); labelClips(); };
labelClips();

// Photo view
const view = $('#view');
const viewImg = el('img');
const viewClip = el('video', { controls: true, playsInline: true, hidden: true });
// Opened videos play once with their own sound, and the music steps aside until they stop.
let hushed = false;
let onHush = () => {};
function hush() {
  const now = view.open && !viewClip.hidden && !viewClip.paused && !viewClip.ended && !viewClip.muted && viewClip.volume > 0;
  if (now !== hushed) { hushed = now; onHush(); }
}
['playing', 'play', 'pause', 'ended', 'volumechange', 'emptied'].forEach(t => viewClip.addEventListener(t, hush));
$('.view-photo').append(viewImg, viewClip);
let open = null;
function openView(p) {
  open = p;
  viewImg.dataset.photo = p.id;
  if (srcs[p.id]) viewImg.src = srcs[p.id];
  else { viewImg.removeAttribute('src'); load(p.room.id); }
  viewImg.alt = p.t;
  viewImg.hidden = !!p.video;
  viewClip.hidden = !p.video;
  if (p.video) {
    viewClip.poster = viewImg.src;
    viewClip.src = p.video;
    viewClip.setAttribute('aria-label', p.t);
    if (!view.open) view.showModal(); // the music only steps aside for an open view
    if (!calm.matches) viewClip.play().catch(() => {}); // if refused, the play button is there
  } else { viewClip.pause(); viewClip.removeAttribute('src'); viewClip.load(); }
  $('#view-title').textContent = p.t;
  $('#view-meta').textContent = `${when(p.d)}, ${p.d.slice(11)}. ${p.room.title}.`;
  $('#note').value = notes[p.id] || '';
  $('#saved').textContent = '';
  setHang();
  if (!view.open) view.showModal();
  refreshClips();
}
function setHang() {
  const on = open.id === lastId;
  $('#hang').textContent = on ? 'Hanging in the last room' : 'Hang this in the last room';
  $('#hang').disabled = on;
}
const turn = n => openView(all[(all.indexOf(open) + n + all.length) % all.length]);
$('#v-prev').onclick = () => turn(-1);
$('#v-next').onclick = () => turn(1);
$('#hang').onclick = () => {
  lastId = open.id;
  $('#saved').textContent = store.write({ last: lastId }) ? 'Hung in the last room.' : 'Hung for now, but this browser is not allowing it to be saved.';
  setHang();
  hangLast();
};
$('#note').oninput = e => {
  const v = e.target.value;
  if (v.trim()) notes[open.id] = v; else delete notes[open.id];
  $('#saved').textContent = store.write({ notes }) ? 'Saved in this browser.' : 'Not saved: this browser is blocking storage. Copy your text before closing.';
  hangLast();
  document.querySelectorAll(`.work[data-id="${open.id}"]`).forEach(b => tag(b, open));
};
view.addEventListener('keydown', e => {
  if (e.target.matches('textarea, video')) return;
  if (e.key === 'ArrowRight') turn(1);
  if (e.key === 'ArrowLeft') turn(-1);
});
view.addEventListener('close', () => {
  viewClip.pause();
  hush();
  const r = rooms.findIndex(x => x.id === open.room.id);
  if (r !== here && here !== rooms.length - 1) go(r);
});
document.querySelectorAll('dialog').forEach(d => {
  $('.close', d).onclick = () => d.close();
  d.addEventListener('close', refreshClips);
  d.addEventListener('click', e => { if (e.target === d) d.close(); });
});

// Route diagram: a line map, not to scale
(() => {
  const blue = '#23447a', red = '#8f3344';
  const stop = (x, y, name, sub, room, big, side = 1) => `<a href="#${room}" data-room="${room}" aria-label="${name}, ${sub}"><circle cx="${x}" cy="${y}" r="${big ? 15 : 8}" fill="#faf8f2" stroke="${big ? blue : '#1c1f24'}" stroke-width="${big ? 7 : 4}"/><text x="${x + side * (big ? 28 : 18)}" y="${y - 1}" text-anchor="${side > 0 ? 'start' : 'end'}">${name}</text><text class="sub" x="${x + side * (big ? 28 : 18)}" y="${y + 17}" text-anchor="${side > 0 ? 'start' : 'end'}">${sub}</text></a>`;
  const trips = [['Lisbon', '10 Nov', 'lisbon'], ['Barcelona', '14 Nov', 'barcelona'], ['Rome, Florence', '17 Nov', 'italy'], ['Aveiro', '14 Dec', 'aveiro'], ['Zürich, Grindelwald', '1 Feb', 'switzerland']];
  $('#route').innerHTML = `<svg viewBox="0 0 640 520" role="group" aria-label="Route from Padang to Porto and back">
    <path d="M150 30V215L200 265" fill="none" stroke="${blue}" stroke-width="7"/>
    <path d="M200 265L150 315V490" fill="none" stroke="${red}" stroke-width="7"/>
    ${trips.map((t, i) => `<path d="M200 265H${330}L${380} ${65 + i * 100}H430" fill="none" stroke="#1c1f24" stroke-width="3"/>`).join('')}
    ${stop(150, 30, 'Padang', '16 Sept', 'departures', 0, -1)}${stop(150, 92, 'Jakarta', '16 Sept', 'departures', 0, -1)}
    ${stop(150, 154, 'Bangkok', '17 Sept', 'departures', 0, -1)}${stop(150, 215, 'Istanbul', '18 Sept', 'departures', 0, -1)}
    ${stop(150, 325, 'Amsterdam', '15 Feb', 'farewell', 0, -1)}${stop(150, 407, 'Jakarta', '16 Feb', 'home', 0, -1)}${stop(150, 490, 'Padang', '18 Feb', 'home', 0, -1)}
    ${trips.map((t, i) => stop(430, 65 + i * 100, ...t)).join('')}
    <a href="#september" data-room="september" aria-label="Porto, 150 days"><circle cx="200" cy="265" r="17" fill="#faf8f2" stroke="${blue}" stroke-width="8"/><text x="228" y="250" style="font-size:24px;font-weight:700">Porto</text><text class="sub" x="228" y="288">150 days</text></a>
  </svg>`;
  $('#route').addEventListener('click', e => {
    const a = e.target.closest('a');
    if (a) { e.preventDefault(); goId(a.dataset.room); }
  });
})();
locate();

// Background music. Browsers only allow sound after a click or key press, so it starts with the first one.
(() => {
  const song = $('#song'), button = $('#music');
  const LOUD = 0.35;
  let wanted = store.read().music !== false;
  let fade = 0;
  song.volume = 0;
  function fadeTo(level, done) {
    clearInterval(fade);
    let steps = 0; // iPhones ignore volume changes, so the fade also ends by count
    fade = setInterval(() => {
      const d = level - song.volume;
      if (Math.abs(d) <= 0.02 || ++steps > 20) { song.volume = level; clearInterval(fade); if (done) done(); }
      else song.volume += Math.sign(d) * 0.02;
    }, 60);
  }
  function label(on) {
    button.textContent = on ? 'Music: on' : 'Music: off';
    button.setAttribute('aria-pressed', on);
  }
  async function start() {
    try { await song.play(); label(true); if (hushed) onHush(); else fadeTo(LOUD); return true; }
    catch { label(false); return false; }
  }
  function stop() { label(false); fadeTo(0, () => song.pause()); }
  onHush = () => {
    if (hushed) fadeTo(0, () => song.pause());
    else if (button.getAttribute('aria-pressed') === 'true' && !document.hidden) start();
  };
  button.onclick = () => {
    wanted = button.getAttribute('aria-pressed') !== 'true';
    store.write({ music: wanted });
    if (wanted) start(); else stop();
  };
  async function first(e) {
    if (button.contains(e.target)) { off(); return; }
    if (!wanted || await start()) off();
  }
  const off = () => ['click', 'keydown'].forEach(t => removeEventListener(t, first, true));
  ['click', 'keydown'].forEach(t => addEventListener(t, first, true));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { viewClip.pause(); clearInterval(fade); song.pause(); }
    else if (button.getAttribute('aria-pressed') === 'true') start();
  });
  song.addEventListener('error', () => { button.textContent = 'Music unavailable'; button.disabled = true; });
})();
