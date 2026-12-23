// Listening test after Caracalla & Roebel (ICASSP 2020): per texture, the original, then the hidden versions in a
// random order, each rated on test.json's scale, 1 (unrecognisable) to 10 (perfect), for how similar it sounds to the
// original. Caracalla & Roebel used 0-100 on a slider; here it is ten buttons, nothing picked until the listener picks.
// Nothing about the listener is asked or stored: a random session id, the ratings, which sounds were heard,
// how often each was played and how long each texture took. One completed test per browser.
{
const KEY = 'listening-test-state', DONE = 'listening-test-done';
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
const $ = id => document.getElementById(id);
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
const uuid = () => crypto.randomUUID ? crypto.randomUUID()
  : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c =>
      (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

let test, state, shownAt = 0, LO = 1, HI = 10;

// ---- sound: one at a time ----
const audio = new Audio();
audio.preload = 'auto';
let playingBtn = null, playingOn = null;
function stop() {
  audio.pause();
  if (playingBtn) { playingBtn.classList.remove('on'); const l = playingBtn.querySelector('.label'); if (l) l.textContent = 'Play'; }
  playingBtn = playingOn = null;
}
audio.addEventListener('ended', stop);
function toggle(btn, id, onPlay) {
  if (playingBtn === btn) { stop(); return; }
  stop();
  audio.src = `sounds/${id}.wav`;
  audio.currentTime = 0;
  audio.play().then(() => {
    btn.classList.add('on', 'heard'); playingBtn = btn;
    const l = btn.querySelector('.label'); if (l) l.textContent = 'Stop';
    onPlay && onPlay();
  })
    .catch(() => {});
}
const preload = ids => ids.forEach(id => { const a = new Audio(); a.preload = 'auto'; a.src = `sounds/${id}.wav`; });

// ---- screens ----
function show(id) {
  for (const s of ['intro', 'trial', 'done', 'already', 'loading']) $(s).hidden = s !== id;
  window.scrollTo(0, 0);
}
function progress() {
  const n = test.trials.length, k = state && state.started ? Math.min(state.current, n) : 0;
  $('progress-text').textContent = state && state.started && state.current < n ? `Sound ${k + 1} of ${n}` : '';
  $('bar-fill').style.width = `${100 * k / n}%`;
}

function newState() {
  // the order of the textures, and of each texture's versions, is drawn once per listener; so is the seed shown
  // for a method with several outputs (one file of each slot)
  return {
    session: uuid(), version: test.version, started: false, current: 0, seconds: 0,
    trials: shuffle(test.trials.map(t => ({
      clip: t.id, reference: t.reference, seconds: 0,
      samples: shuffle(t.slots.map(ids => ({ stimulus: ids[Math.floor(Math.random() * ids.length)], rating: null, plays: 0 })))
        .map((s, i) => ({ ...s, letter: LETTERS[i] })),
    }))),
  };
}

function renderTrial() {
  const t = state.trials[state.current];
  shownAt = performance.now();
  progress();
  $('next').textContent = state.current === state.trials.length - 1 ? 'Finish' : 'Next';
  const ol = $('versions');
  ol.textContent = '';
  for (const s of t.samples) {
    const li = document.createElement('li');
    li.className = 'version';
    li.innerHTML = `<span class="letter"></span>
      <button class="play" type="button"><span class="icon"></span><span class="label">Play</span></button>
      <div class="rating"><div class="rate" role="group"></div><div class="ends"><span>${LO} · unrecognisable</span><span>${HI} · perfect</span></div></div>`;
    const [letter, btn, rate] = [li.querySelector('.letter'), li.querySelector('.play'), li.querySelector('.rate')];
    letter.textContent = s.letter;
    btn.setAttribute('aria-label', `Play version ${s.letter}`);
    if (s.plays) btn.classList.add('heard');
    rate.setAttribute('aria-label', `Rating for version ${s.letter}, ${LO} unrecognisable to ${HI} perfect`);
    const marks = [];
    for (let v = LO; v <= HI; v++) {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = v; b.disabled = !s.plays;
      b.setAttribute('aria-label', `Version ${s.letter}: ${v}`);
      b.addEventListener('click', () => { s.rating = v; showRating(); save(); check(); });
      marks.push(b); rate.appendChild(b);
    }
    const showRating = () => marks.forEach((b, i) => b.setAttribute('aria-pressed', LO + i === s.rating));
    showRating();
    btn.addEventListener('click', () => toggle(btn, s.stimulus, () => {
      s.plays++; marks.forEach(b => b.disabled = false); save(); check();
    }));
    ol.appendChild(li);
  }
  const ob = $('original-play');
  ob.classList.toggle('heard', !!t.originalPlays);
  ob.onclick = () => toggle(ob, t.reference, () => { t.originalPlays = (t.originalPlays || 0) + 1; save(); });
  check();
  const nextT = state.trials[state.current + 1];
  preload([t.reference, ...t.samples.map(s => s.stimulus), ...(nextT ? [nextT.reference] : [])]);
  show('trial');
}

function check() {
  const t = state.trials[state.current];
  const left = t.samples.filter(s => !s.plays || s.rating == null).length;
  $('next').disabled = left > 0;
  $('hint').textContent = left ? `Play every version and give each a rating to go on (${left} left).` : '';
}

function save() {
  if (state.started && state.current < state.trials.length && shownAt) {
    const now = performance.now();
    state.trials[state.current].seconds += (now - shownAt) / 1000;
    state.seconds += (now - shownAt) / 1000;
    shownAt = now;
  }
  store.set(KEY, state);
}

// ---- sending: one row per version heard, nothing else ----
function payload() {
  return {
    session: state.session, version: state.version, seconds: Math.round(state.seconds),
    trials: state.trials.map(t => ({
      clip: t.clip, seconds: Math.round(t.seconds), original_plays: t.originalPlays || 0,
      samples: t.samples.map(s => ({ letter: s.letter, stimulus: s.stimulus, rating: s.rating, plays: s.plays })),
    })),
  };
}
async function send() {
  show('done');
  $('done-title').textContent = 'Saving your answers…';
  $('done-text').textContent = '';
  $('retry').hidden = true;
  try {
    if (!test.endpoint) throw new Error('no endpoint');
    const r = await fetch(test.endpoint, { method: 'POST', body: JSON.stringify(payload()) });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || 'refused');
    state.sent = true;
    store.set(KEY, state);
    store.set(DONE, { session: state.session });
    $('done-title').textContent = 'Thank you';
    $('done-text').textContent = 'Your ratings are saved. You can close this page.';
  } catch (e) {
    $('done-title').textContent = 'Your answers are not saved yet';
    $('done-text').textContent = 'They could not be sent. Check your connection and try again; they are kept in this browser until they go through.';
    $('retry').hidden = false;
  }
}

// ---- start ----
async function boot() {
  try {
    test = await (await fetch('test.json', { cache: 'no-store' })).json();
    [LO, HI] = test.scale || [LO, HI];
    const n = test.trials[0].slots.length;
    $('n-versions').textContent = ['one', 'two', 'three', 'four', 'five', 'six', 'seven'][n - 1] || n;
    $('minutes').textContent = 2 * n + 2;
  } catch {
    $('loading').firstElementChild.textContent = 'The test could not be loaded. Please reload the page.';
    return;
  }
  if (store.get(DONE)) { show('already'); return; }
  state = store.get(KEY);
  if (!state || state.version !== test.version) state = newState();
  if (state.current >= state.trials.length) { progress(); send(); return; }   // finished, not yet sent
  if (state.started) { renderTrial(); return; }
  store.set(KEY, state);
  progress();
  const vb = $('volume-play');
  vb.onclick = () => toggle(vb, state.trials[0].reference);
  $('start').onclick = () => { stop(); state.started = true; store.set(KEY, state); renderTrial(); };
  show('intro');
}

$('next').addEventListener('click', () => {
  stop(); save();
  state.current++;
  shownAt = 0;
  store.set(KEY, state);
  if (state.current >= state.trials.length) { progress(); send(); } else renderTrial();
});
$('retry').addEventListener('click', send);
document.addEventListener('visibilitychange', () => { if (document.hidden && state && state.started) save(); });
boot();
}
