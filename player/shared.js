// Shared by /coach/ and /player/. Everything is saved by the script in tools/player-pages.
const API = 'https://script.google.com/macros/s/AKfycbykNCcQb34A_RiuV8N7ug5Hw5zWRwDKiZfbz10vF8ceNMK2Lf1BoUN2LxegS-IZxN8PGQ/exec';
const $ = i => document.getElementById(i), esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const get = k => { try { return localStorage.getItem(k); } catch { return null; } }, put = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} };
const post = (req, ms = 90000) => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); return fetch(API, { method: 'POST', body: JSON.stringify(req), credentials: 'omit', signal: c.signal }).then(r => r.json()).finally(() => clearTimeout(t)); };
const sleep = n => new Promise(y => setTimeout(y, n));
// Reading, and posts with an id, are safe to send again, so a dropped signal gets a few more tries.
async function call(req, tries = 3) { for (let i = 1; ; i++) { try { const r = await post(req); if (r.error == 'busy' && i < tries) throw Error('busy'); if (r.error) throw { code: r.error }; return r; } catch (e) { if (e.code || i >= tries) throw e.code ? e : { code: 'signal' }; await sleep(1200 * i); } } }
const SAY = { wait: 'Too many wrong tries. Wait 15 minutes and try again.', signal: "Couldn't connect. Check your signal and try again.", busy: 'Busy right now. Try again in a minute.', big: 'That video is too long. Trim it in Photos first, then add it.', upload: "That file didn't go through. Try it again.", file: "This file couldn't be opened." };
const say = e => SAY[e?.code] || 'Something went wrong. Try again.';
const day = (s, o = { month: 'short', day: 'numeric' }) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-US', o); };
// What Jamie measures: key -> { name, unit, lo, hi, low (true when lower is better), on }. Comes from the script.
let TESTS = {}; const setTests = l => TESTS = Object.fromEntries(l.map(t => [t.id, t]));
const withUnit = (k, v) => `${v}${TESTS[k].unit ? ' ' + TESTS[k].unit : ''}`;
// The numbers in one update, as words. Anything from our reels is an estimate and says so.
const numbersIn = u => Object.keys(TESTS).filter(k => u.more[k] != null).map(k => [TESTS[k].name, withUnit(k, u.more[k]) + (u.more.sample ? ' (sample)' : u.more.est ? ' est.' : '')]);
// Videos, photos and voice messages come down in pieces, a few at a time, then play from the phone.
const PIECE = 4 * 1024 * 1024, got = {};
function media(u, who, note) {
  return got[u.id] ||= (async () => {
    const n = Math.ceil(u.size / PIECE), parts = Array(n); let next = 0, done = 0;
    await Promise.all([1, 2, 3].map(async () => { while (next < n) { const i = next++, r = await call({ ...who, action: 'media', id: u.id, start: i * PIECE }); parts[i] = Uint8Array.from(atob(r.data), c => c.charCodeAt(0)); note?.(Math.round(++done / n * 100)); } }));
    const blob = new Blob(parts, { type: u.type == 'video/quicktime' ? 'video/mp4' : u.type }); return { blob, url: URL.createObjectURL(blob) };
  })().catch(e => { delete got[u.id]; throw e; });
}
// Fills <div data-media="id"> when it comes on screen.
const seen = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { seen.unobserve(e.target); show(e.target); } }), { rootMargin: '300px' });
let lookup = () => null, asWho = () => ({});
async function show(box) {
  const u = lookup(box.dataset.media); if (!u) return; const word = u.kind == 'voice' ? 'voice message' : u.kind == 'photo' ? 'photo' : 'video';
  box.textContent = `Loading the ${word}...`;
  try { const m = await media(u, asWho(), p => { if (!box.firstElementChild) box.textContent = `Loading the ${word}... ${p}%`; }); if (!box.isConnected) return;
    box.innerHTML = u.kind == 'voice' ? `<audio controls src="${m.url}"></audio>` : u.kind == 'photo' ? `<img src="${m.url}" alt="Photo from Jamie">` : `<video ${u.loop ? 'loop muted autoplay ' : ''}controls playsinline preload="metadata" src="${m.url}#t=0.1"></video>`;
    const el = box.firstElementChild; el.onerror = () => { box.innerHTML = '<p>This phone can\'t play this file.</p>'; }; box.dispatchEvent(new Event('ready'));
  } catch (e) { if (!box.isConnected) return; box.innerHTML = `<button>${esc(say(e))} Tap to try again.</button>`; box.firstChild.onclick = () => show(box); }
}
const slot = u => `<div class="media ${u.kind}" data-media="${esc(u.id)}"></div>`;
const watch = root => root.querySelectorAll('[data-media]').forEach(b => seen.observe(b));
