// Player pages for Jamie's hitters. Lives inside its own Google Sheet on info@.
// The pages are baseballreeliq.com/coach/ and baseballreeliq.com/player/. They only talk to this script.
// It writes to its own sheet and to files it made itself. It can read the order folders, so finished
// reels from the website land on the player's page, but it never changes them and never sends email.
const HEAD = {
  Players: ['Player ID', 'Player', 'Private key', 'Password', 'Active (yes or no)', 'Comes from', 'Parent email', 'Combined into', 'Added', 'Photo', 'Hometown', 'State', 'Team', 'Bats (R or L)'],
  Updates: ['Update ID', 'Player ID', 'Player', 'Date', 'Kind', 'Text', 'Details', 'File ID', 'File type', 'File size', 'From', 'Removed (yes or blank)', 'Saved'],
  Orders: ['Order ID', 'Order', 'Player ID', 'Parent email', 'First name', 'Hitting', 'Reel added', 'Seen'],
  Coaches: ['Coach', 'Password', 'Active (yes or no)'],
  Measurements: ['Key', 'Measurement', 'Unit', 'Better when it goes (up or down)', 'Showing (yes or no)', 'Added'],
  Breakdowns: ['Breakdown ID', 'Player ID', 'Player', 'Asked', 'Folder ID', 'Clip ID', 'Clip size', 'Jamie\'s note', 'Status', 'Draft', 'Draft file ID', 'Draft type', 'Draft size', 'Draft words', 'Updated'],
};
const SITE = 'https://baseballreeliq.com/player/#';
// Folders the order script uses, on info@.
const IN_PROGRESS = '1a1s3jVeRgpcp6gGl4rRXzan00ri1GKWg', COACH_CLIPS = '1_oU9-m2suikh3t0AoTECTT6cVQbljkB3';
const CONTACTS = '1n7E4YAIS-k_stHiPHJD93l5oD8_bemuR', PARENT_EMAILS = '15WGiHJaTMRK32dCQE8HdhZZKxyJ5090C';
// Videos that show a drill. The file name is the drill's name, and every page with that drill shows it.
// "High Tee - Left.mp4" is the same drill for players who bat left.
const DRILL_VIDEOS = '1GwHJAKN1NcAj42OlOXZw58y8RRkI2Z7e';
// What the pages start with, and the numbers that make sense for each. Jamie adds and removes measurements from the coach page.
const FIRST = [['exit', 'Exit Velo', 'mph'], ['dist', 'Distance', 'ft'], ['bat', 'Bat Speed', 'mph'], ['line', 'Line Drives', 'of 10'], ['throwing', 'Throwing Velo', 'mph']];
const RANGE = { exit: [15, 125], dist: [1, 500], bat: [15, 100], line: [0, 10], throwing: [15, 105] };
const PIECE = 4 * 1024 * 1024, BIGGEST = 500 * 1024 * 1024;

function doGet() { return ContentService.createTextOutput('ok'); }
function doPost(e) {
  let out;
  try { out = api(JSON.parse(e.postData.contents)); } catch (x) { console.error(x); out = { error: 'bad' }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

// Every call needs the coach's password, or a family's private key plus their password.
// Names ending in _ can't be run from outside, so keep it on every helper.
function api(req) {
  if (!req || typeof req !== 'object') return { error: 'bad' };
  if (req.action === 'rush') return rush_(); // open to all: the website asks it whether rush jobs are on
  if (req.key !== undefined) return family_(req);
  const coach = coach_(req.code);
  if (coach.error) return coach;
  const act = { open: () => everything_(coach.name), add: () => add_(req), post: () => post_(req, coach.name), remove: () => remove_(req), hide: () => hide_(req), combine: () => combine_(req), measure: () => measure_(req), setRush: () => setRush_(req), breakdown: () => breakdown_(req), answer: () => answerDraft_(req),
    start: () => start_(req), piece: () => piece_(req), media: () => media_(req, live_().concat(breakdowns_().filter(b => b[10]).map(b => ['draft-' + b[0] + '-' + b[9], '', '', '', '', '', '', b[10], b[11], b[12]]))) };
  return Object.prototype.hasOwnProperty.call(act, req.action) ? act[req.action]() : { error: 'bad' };
}

const plain_ = s => String(s == null ? '' : s).trim().toLowerCase().replace(/[^a-z0-9]/g, '');
function coach_(code) {
  const cache = CacheService.getScriptCache(), misses = Number(cache.get('misses') || 0);
  if (misses >= 40) return { error: 'wait' };
  const given = plain_(code), row = given.length >= 10 && rows_('Coaches').find(r => plain_(r[1]) === given && /^y/i.test(r[2]));
  if (!row) { cache.put('misses', String(misses + 1), 600); return { error: 'password' }; }
  return { name: row[0] };
}

// ---------- Sheet helpers ----------
const tab_ = n => SpreadsheetApp.getActiveSpreadsheet().getSheetByName(n);
const safe_ = v => typeof v === 'string' && /^[=+\-@']/.test(v) ? "'" + v : v; // typed text must never turn into a formula
function rows_(n) {
  const s = tab_(n), last = s.getLastRow();
  return last < 2 ? [] : s.getRange(2, 1, last - 1, HEAD[n].length).getValues().map(r => r.map(v => String(v).replace(/^'(?=[=+\-@'])/, '')));
}
const append_ = (n, row) => { const s = tab_(n); s.getRange(s.getLastRow() + 1, 1, 1, row.length).setValues([row.map(v => safe_(v == null ? '' : String(v)))]); };
const put_ = (n, i, col, v) => tab_(n).getRange(i + 2, col).setValue(safe_(String(v)));
const today_ = () => Utilities.formatDate(new Date(), 'America/New_York', 'yyyy-MM-dd');
const stamp_ = () => Utilities.formatDate(new Date(), 'America/New_York', 'yyyy-MM-dd HH:mm');
const id_ = () => Utilities.getUuid().replace(/-/g, '');
const clean_ = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
function locked_(work) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { error: 'busy' };
  try { const out = work(); SpreadsheetApp.flush(); return out; } finally { lock.releaseLock(); }
}
const live_ = () => rows_('Updates').filter(u => !/^y/i.test(u[11]));
const update_ = u => ({ id: u[0], player: u[1], date: u[3], kind: u[4], text: u[5], more: u[6] ? JSON.parse(u[6]) : null, file: !!u[7], type: u[8], size: Number(u[9]) || 0, from: u[10] });
const on_ = p => /^y/i.test(p[4]) && !p[7];

// ---------- Jamie's side ----------
function everything_(coach) {
  const players = rows_('Players').filter(on_), ids = players.map(p => p[0]);
  return { coach, today: today_(), tests: tests_(), rush: rush_().on, players: players.map(p => ({ id: p[0], name: p[1], about: [[p[10], p[11]].filter(Boolean).join(', '), p[12]].filter(Boolean).join(' · '), link: SITE + p[2], password: p[3], from: p[5], site: !!p[6] || p[5] === 'Website' })),
    breakdowns: breakdowns_().filter(b => ids.includes(b[1])).map(b => ({ id: b[0], player: b[1], date: b[3], note: b[7], status: b[8], draft: Number(b[9]) || 0, type: b[11], size: Number(b[12]) || 0, words: b[13] ? JSON.parse(b[13]) : null })),
    updates: live_().filter(u => ids.includes(u[1])).map(update_) };
}
function newPlayer_(name, from, email, id) {
  const p = [id || 'P' + id_().slice(0, 8), name, id_(), String(100000 + parseInt(id_().slice(0, 12), 16) % 900000), 'yes', from, email || '', '', today_()];
  append_('Players', p);
  return p;
}
function add_(req) {
  const name = clean_(req.name, 30);
  if (!name || !/^[a-z0-9]{12,40}$/.test(req.id)) return { error: 'bad' };
  return locked_(() => { const p = rows_('Players').find(x => x[0] === 'P' + req.id) || newPlayer_(name, 'Jamie', '', 'P' + req.id); SpreadsheetApp.flush(); return Object.assign({ id: p[0] }, everything_('')); });
}
function post_(req, coach) {
  const kinds = ['voice', 'note', 'video', 'photo', 'numbers', 'drill'];
  if (!kinds.includes(req.kind) || !/^[a-z0-9]{12,40}$/.test(req.id)) return { error: 'bad' };
  let more = '', file = ['', '', ''];
  const text = clean_(req.text, 3000);
  if (req.kind === 'numbers') {
    const nums = {};
    tests_().filter(t => t.on).forEach(t => { const v = req.more && req.more[t.id]; if (typeof v === 'number' && v >= t.lo && v <= t.hi) nums[t.id] = Math.round(v * 100) / 100; });
    if (!Object.keys(nums).length) return { error: 'bad' };
    more = JSON.stringify(nums);
  } else if (req.kind === 'drill') {
    const d = { name: clean_(req.more && req.more.name, 60), how: clean_(req.more && req.more.how, 600), much: clean_(req.more && req.more.much, 60) };
    if (!d.name) return { error: 'bad' };
    more = JSON.stringify(d);
  } else if (req.kind === 'note') { if (!text) return { error: 'bad' }; }
  else {
    const up = JSON.parse(CacheService.getScriptCache().get('up' + req.upload) || 'null');
    if (!up || !up.file) return { error: 'upload' };
    if ({ voice: 'audio', video: 'video', photo: 'image' }[req.kind] !== up.type.split('/')[0]) return { error: 'bad' };
    file = [up.file, up.type, String(up.size)];
  }
  return locked_(() => {
    const p = rows_('Players').find(x => x[0] === req.player && on_(x));
    if (!p) return { error: 'bad' };
    // The same post sent twice, after bad signal, is only saved once.
    if (!rows_('Updates').some(u => u[0] === req.id)) append_('Updates', [req.id, p[0], p[1], today_(), req.kind, text, more, file[0], file[1], file[2], coach, '', stamp_()]);
    SpreadsheetApp.flush();
    return everything_(coach);
  });
}
function remove_(req) {
  return locked_(() => { const i = rows_('Updates').findIndex(u => u[0] === req.id); if (i < 0) return { error: 'bad' }; put_('Updates', i, 12, req.undo ? '' : 'yes'); SpreadsheetApp.flush(); return everything_(''); });
}
function hide_(req) {
  return locked_(() => { const i = rows_('Players').findIndex(p => p[0] === req.player); if (i < 0) return { error: 'bad' }; put_('Players', i, 5, 'no'); SpreadsheetApp.flush(); return everything_(''); });
}
// A lesson player who also orders on the website starts as two pages. Jamie says they're the same player,
// and both links open the one page from then on. It is never done by guessing from the name.
function combine_(req) {
  return locked_(() => {
    const ps = rows_('Players'), a = ps.findIndex(p => p[0] === req.player && on_(p)), b = ps.findIndex(p => p[0] === req.other && on_(p));
    if (a < 0 || b < 0 || a === b || (ps[a][6] && ps[b][6])) return { error: 'bad' };
    rows_('Updates').forEach((u, i) => { if (u[1] === ps[b][0]) { put_('Updates', i, 2, ps[a][0]); put_('Updates', i, 3, ps[a][1]); } });
    if (tab_('Breakdowns')) rows_('Breakdowns').forEach((x, i) => { if (x[1] === ps[b][0]) { put_('Breakdowns', i, 2, ps[a][0]); put_('Breakdowns', i, 3, ps[a][1]); } });
    rows_('Orders').forEach((o, i) => { if (o[2] === ps[b][0]) put_('Orders', i, 3, ps[a][0]); });
    if (ps[b][6]) put_('Players', a, 7, ps[b][6]);
    put_('Players', b, 8, ps[a][0]);
    SpreadsheetApp.flush();
    return Object.assign({ id: ps[a][0] }, everything_(''));
  });
}

// ---------- Measurements and the rush switch ----------
function tests_() {
  return rows_('Measurements').filter(r => r[0]).map(r => ({ id: r[0], name: r[1], unit: r[2], low: /^d/i.test(r[3]), on: /^y/i.test(r[4]), lo: (RANGE[r[0]] || [0])[0], hi: (RANGE[r[0]] || [0, 100000])[1] }));
}
// Removing one only stops showing it. The numbers stay in the sheet, so Add Back brings them all back.
function measure_(req) {
  return locked_(() => {
    const all = rows_('Measurements'), name = clean_(req.name, 30);
    const i = all.findIndex(r => req.id ? r[0] === req.id : plain_(r[1]) === plain_(name) && plain_(name));
    if (i >= 0) put_('Measurements', i, 5, req.id && !req.on ? 'no' : 'yes');
    else if (req.id || !plain_(name) || all.length >= 40) return { error: 'bad' };
    else append_('Measurements', ['m' + id_().slice(0, 8), name, clean_(req.unit, 12), req.low ? 'down' : 'up', 'yes', today_()]);
    SpreadsheetApp.flush();
    return everything_('');
  });
}
const rush_ = () => JSON.parse(PropertiesService.getScriptProperties().getProperty('rush') || '{"on":false,"since":0}');
function setRush_(req) {
  if (typeof req.on !== 'boolean') return { error: 'bad' };
  return locked_(() => { if (rush_().on !== req.on) PropertiesService.getScriptProperties().setProperty('rush', JSON.stringify({ on: req.on, since: Date.now() })); return everything_(''); });
}

// ---------- Files: sent and read in pieces, and never open by link ----------
const auth_ = () => ({ Authorization: 'Bearer ' + ScriptApp.getOAuthToken() });
function filesFolder_() {
  const props = PropertiesService.getScriptProperties();
  let id = props.getProperty('files');
  if (!id) { id = Drive.Files.create({ name: 'Player page files (private)', mimeType: 'application/vnd.google-apps.folder' }).id; props.setProperty('files', id); }
  return id;
}
function start_(req) {
  const type = String(req.type || '').split(';')[0].toLowerCase(), size = Number(req.size);
  if (!/^(audio|video|image)\/[a-z0-9.+-]{2,40}$/.test(type) || type === 'image/svg+xml' || !Number.isInteger(size) || size < 1) return { error: 'bad' };
  if (size > BIGGEST) return { error: 'big' };
  const r = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: Object.assign({ 'X-Upload-Content-Type': type, 'X-Upload-Content-Length': String(size) }, auth_()),
    payload: JSON.stringify({ name: today_() + ' ' + clean_(req.name, 60), mimeType: type, parents: [filesFolder_()] }) });
  const h = r.getHeaders(), url = h.Location || h.location;
  if (r.getResponseCode() !== 200 || !url) { console.error(r.getContentText()); return { error: 'upload' }; }
  const id = id_();
  CacheService.getScriptCache().put('up' + id, JSON.stringify({ url, size, type, next: 0 }), 21600);
  return { upload: id, piece: PIECE };
}
// The answer says which byte to send next, so a phone that lost signal carries on from the right place.
function piece_(req) {
  const cache = CacheService.getScriptCache(), slot = 'up' + req.upload, up = JSON.parse(cache.get(slot) || 'null');
  if (!up) return { error: 'upload' };
  if (up.file) return { done: true };
  const ask = (range, payload) => UrlFetchApp.fetch(up.url, { method: 'put', contentType: up.type, headers: { 'Content-Range': range }, payload, followRedirects: false, muteHttpExceptions: true });
  let r;
  if (req.start === up.next && typeof req.data === 'string') {
    const bytes = Utilities.base64Decode(req.data), end = up.next + bytes.length;
    if (!bytes.length || end > up.size || (end < up.size && bytes.length !== PIECE)) return { error: 'bad' };
    r = ask('bytes ' + up.next + '-' + (end - 1) + '/' + up.size, bytes);
  }
  if (!r || ![200, 201, 308].includes(r.getResponseCode())) r = ask('bytes */' + up.size, '');
  const code = r.getResponseCode();
  if (code === 200 || code === 201) up.file = JSON.parse(r.getContentText()).id;
  else if (code === 308) { const h = r.getHeaders(), got = h.Range || h.range; up.next = got ? Number(got.split('-')[1]) + 1 : 0; }
  else return { error: 'upload' };
  cache.put(slot, JSON.stringify(up), 21600);
  return up.file ? { done: true } : { next: up.next };
}
function media_(req, allowed) {
  const u = allowed.find(x => x[0] === req.id), start = Number(req.start), size = u ? Number(u[9]) : 0;
  if (!u || !u[7] || !Number.isInteger(start) || start < 0 || start >= size) return { error: 'bad' };
  const end = Math.min(start + PIECE, size) - 1;
  const r = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(u[7]) + '?alt=media', { headers: Object.assign({ Range: 'bytes=' + start + '-' + end }, auth_()), muteHttpExceptions: true });
  if (![200, 206].includes(r.getResponseCode())) return { error: 'file' };
  return { data: Utilities.base64Encode(r.getContent()) };
}

// ---------- A family's page ----------
function family_(req) {
  const key = String(req.key), cache = CacheService.getScriptCache(), slot = 'pw' + key;
  const players = rows_('Players'), row = /^[a-f0-9]{32}$/.test(key) && players.find(p => p[2] === key && /^y/i.test(p[4]));
  if (!row) return { error: 'password' };
  const misses = Number(cache.get(slot) || 0);
  if (misses >= 8) return { error: 'wait' };
  if (String(req.password || '').replace(/\D/g, '') !== row[3]) { cache.put(slot, String(misses + 1), 900); return { error: 'password' }; }
  const p = row[7] ? players.find(x => x[0] === row[7] && on_(x)) : row;
  if (!p) return { error: 'password' };
  const mine = live_().filter(u => u[1] === p[0]);
  if (req.action === 'media') return media_(req, String(req.id).startsWith('drill-') ? drillVideos_().map(v => [v.id, '', '', '', '', '', '', v.file, v.type, v.size]) : mine);
  if (req.action === 'seePhoto') return p[9] ? { data: Utilities.base64Encode(UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + p[9] + '?alt=media', { headers: auth_() }).getContent()) } : { error: 'bad' };
  if (req.action === 'photo') return photo_(req, p);
  if (req.action === 'about') return about_(req, p);
  if (req.action !== 'open') return { error: 'bad' };
  const shown = mine.map(update_), videos = drillVideos_();
  shown.forEach(u => {
    const name = u.kind === 'drill' ? plain_(u.more.name) : u.more && u.more.drill ? plain_(u.more.drill) : '';
    const v = name && videos.filter(x => u.kind === 'drill' ? x.name === name : name.startsWith(x.name)).sort((a, b) => b.name.length - a.name.length || (b.left === (p[13] === 'L')) - (a.left === (p[13] === 'L')))[0];
    if (v) u.clip = { id: v.id, type: v.type, size: v.size };
  });
  return { name: p[1].split(' ')[0], full: p[1], town: p[10], state: p[11], team: p[12], bats: p[13], photo: p[9].slice(-8), tests: tests_().filter(t => t.on), updates: shown };
}
function drillVideos_() {
  const cache = CacheService.getScriptCache(), known = cache.get('drills');
  if (known) return JSON.parse(known);
  let all = [];
  try {
    all = Drive.Files.list({ q: "'" + DRILL_VIDEOS + "' in parents and trashed = false", orderBy: 'modifiedTime desc', fields: 'files(id, name, mimeType, size)', pageSize: 200 }).files
      .filter(f => /^video\//.test(f.mimeType)).map(f => { const whole = f.name.replace(/\.\w+$/, ''), name = plain_(whole.replace(/ - left$/i, '')), left = / - left$/i.test(whole); return { id: 'drill-' + name + (left ? '-left' : ''), name, left, file: f.id, type: f.mimeType, size: Number(f.size) }; })
      .filter((v, i, l) => v.name && l.findIndex(x => x.id === v.id) === i);
  } catch (err) { console.error('Drill videos: ' + err); } // the page still opens without them
  cache.put('drills', JSON.stringify(all), 600);
  return all;
}
// A family can change two things. First: hometown, state, team and which side they bat from.
function about_(req, p) {
  const cache = CacheService.getScriptCache(), slot = 'about' + p[0], n = Number(cache.get(slot) || 0);
  const town = clean_(req.town, 40), state = clean_(req.state, 2).toUpperCase(), team = clean_(req.team, 40), bats = ['R', 'L'].includes(req.bats) ? req.bats : '';
  if (state && !/^[A-Z]{2}$/.test(state)) return { error: 'bad' };
  if (n >= 30) return { error: 'wait' };
  cache.put(slot, String(n + 1), 21600);
  return locked_(() => { const i = rows_('Players').findIndex(x => x[0] === p[0]); put_('Players', i, 11, town); put_('Players', i, 12, state); put_('Players', i, 13, team); put_('Players', i, 14, bats); SpreadsheetApp.flush(); return family_(Object.assign({}, req, { action: 'open' })); });
}
// Second: their player's photo. The page shrinks it to a small JPEG first. Empty data takes it off.
function photo_(req, p) {
  const cache = CacheService.getScriptCache(), slot = 'pic' + p[0], n = Number(cache.get(slot) || 0);
  if (typeof req.data !== 'string' || req.data.length > 2000000) return { error: 'bad' };
  if (n >= 30) return { error: 'wait' };
  let file = '';
  if (req.data) {
    const bytes = Utilities.base64Decode(req.data);
    if ((bytes[0] & 255) !== 255 || (bytes[1] & 255) !== 216 || (bytes[2] & 255) !== 255) return { error: 'bad' };
    file = Drive.Files.create({ name: today_() + ' ' + p[1] + ' photo', mimeType: 'image/jpeg', parents: [filesFolder_()] }, Utilities.newBlob(bytes, 'image/jpeg')).id;
  }
  cache.put(slot, String(n + 1), 21600);
  return locked_(() => { put_('Players', rows_('Players').findIndex(x => x[0] === p[0]), 10, file); return { photo: file.slice(-8) }; });
}

// ---------- Reels from the website ----------
// Runs by itself every 10 minutes. A new hitting order makes the player's page, and a note with the link and
// password goes in "Player page links (private)" so it can go in the parent's email. Once Mark has OK'd the
// final and the parent's email is sent, the video and its coaching points land on the page.
const list_ = (folder, extra) => {
  let out = [], page;
  do { const r = Drive.Files.list({ q: "'" + folder + "' in parents and trashed = false" + (extra || ''), fields: 'nextPageToken, files(id, name, mimeType, size)', pageSize: 200, pageToken: page }); out = out.concat(r.files || []); page = r.nextPageToken; } while (page);
  return out;
};
const FOLDERS = " and mimeType = 'application/vnd.google-apps.folder'";
const read_ = id => UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + id + '?alt=media', { headers: auth_() }).getContentText('UTF-8');
const answer_ = (text, question) => ((text.replace(/\r/g, '').split('\n\n').find(b => b.split('\n')[0] === question) || '').split('\n').slice(1).join(' ')).trim();
function checkOrders() {
  const out = locked_(() => { newOrders_(); finishedReels_(); return {}; });
  if (out.error) console.log('Busy, will try again in 10 minutes.');
  sendClips_();
  readDrafts_();
}
function newOrders_() {
  const seen = rows_('Orders').map(o => o[0]);
  let contacts;
  [IN_PROGRESS, COACH_CLIPS].forEach(place => list_(place, FOLDERS).filter(f => !seen.includes(f.id)).forEach(f => {
    try {
      const details = list_(f.id).find(x => x.name === 'Order details.txt');
      if (!details) return; // still being made, or the old example folder
      const text = read_(details.id), full = answer_(text, 'Player name');
      if (!full) return;
      if (/^test\b/i.test(full)) { append_('Orders', [f.id, f.name, '', '', '', '', 'test', stamp_()]); return; } // our own test orders never make a page
      const bought = answer_(text, 'What did you buy?'), side = answer_(text, 'Check, pack or breakdown? Is it hitting or fielding?');
      const hitting = bought === 'Reel + Swing Check' || bought === 'Rush Swing Check' || side === 'Hitting';
      contacts = contacts || list_(CONTACTS);
      const c = contacts.find(x => x.name === f.id + '.txt'), email = c ? ((read_(c.id).match(/^EMAIL: (.*)$/m) || [])[1] || '').trim().toLowerCase() : '';
      const name = clean_(full.replace(/\s+/g, ' '), 30), first = plain_(name.split(' ')[0]);
      let p = email && rows_('Players').find(x => x[6] === email && !x[7] && plain_(x[1].split(' ')[0]) === first);
      if (!p && hitting) p = newPlayer_(name, 'Website', email);
      append_('Orders', [f.id, f.name, p ? p[0] : '', email, first, hitting ? 'yes' : '', '', stamp_()]);
      if (p) linkNote_(f, p);
    } catch (err) { console.error(f.name + ': ' + err); }
  }));
}
function linkNote_(order, p) {
  const props = PropertiesService.getScriptProperties();
  let id = props.getProperty('links');
  if (!id) { id = Drive.Files.create({ name: 'Player page links (private)', mimeType: 'application/vnd.google-apps.folder' }).id; props.setProperty('links', id); }
  Drive.Files.create({ name: order.id + '.txt', mimeType: 'text/plain', parents: [id] }, Utilities.newBlob('ORDER: ' + order.name + '\nPLAYER: ' + p[1] + '\nPAGE: ' + SITE + p[2] + '\nPASSWORD: ' + p[3], 'text/plain'));
}
function finishedReels_() {
  const orders = rows_('Orders'), waiting = orders.filter(o => !o[6]);
  if (!waiting.length) return;
  const players = rows_('Players');
  list_(PARENT_EMAILS, FOLDERS + " and name contains 'SENT'").filter(f => /^SENT /.test(f.name)).forEach(f => {
    try {
      const cache = CacheService.getScriptCache(), known = cache.get('mail' + f.id);
      if (known && !waiting.some(o => o[0] === known)) return;
      const files = list_(f.id), ready = files.find(x => x.name === 'READY.txt'), mail = files.find(x => x.name === 'email.html');
      if (!ready || !mail) return;
      const orderId = known || read_(ready.id).trim(), i = orders.findIndex(o => o[0] === orderId);
      cache.put('mail' + f.id, orderId, 21600);
      if (i < 0 || orders[i][6]) return;
      const o = orders[i];
      // A reel-only order has no page of its own. It waits here and joins the page if the family has one, or gets one later.
      const pid = o[2] || (o[3] && (players.find(p => p[6] === o[3] && !p[7] && plain_(p[1].split(' ')[0]) === o[4]) || [])[0]);
      const p = pid && players.find(x => x[0] === pid);
      if (!p) return;
      const html = read_(mail.id), video = (html.match(/href="https:\/\/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?[^"]*?id=)([\w-]{20,})/) || [])[1];
      if (!video) { console.error('No Drive video in ' + f.name); return; }
      const info = Drive.Files.get(video, { fields: 'id, mimeType, size' });
      const says = t => { const m = html.match(new RegExp(t + '</div>\\s*<div[^>]*>([\\s\\S]*?)</div>')); return m ? m[1].replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&rsquo;|&#39;/g, "'").replace(/&quot;|&[lr]dquo;/g, '"').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').trim().slice(0, 600) : ''; };
      const what = o[1].split(', ').slice(1, -1).join(', ') || 'Video';
      append_('Updates', ['order' + plain_(orderId).slice(0, 30), p[0], p[1], today_(), 'reel', what, JSON.stringify({ good: says("WHAT'S WORKING"), work: says('WHAT TO WORK ON'), drill: says('DRILL TO DO AT HOME') }), info.id, info.mimeType, String(info.size), 'Website', '', stamp_()]);
      const nums = files.find(x => x.name === 'numbers.txt');
      if (nums) addHits_(p, 'hits' + plain_(orderId).slice(0, 30), today_(), read_(nums.id).split('\n').map(l => l.split('|').map(x => x.trim())));
      put_('Orders', i, 7, today_()); put_('Orders', i, 3, p[0]); o[6] = 'yes';
    } catch (err) { console.error(f.name + ': ' + err); }
  });
}

// Estimates from a reel, one line per hit: what it was | exit velo in mph | distance in ft | practice. Leave a number out if it wasn't measured,
// and the last word out for game hits. Practice is kept apart from games.
// The best of each goes in the player's numbers, always marked as an estimate.
function addHits_(p, id, date, lines) {
  const num = (v, k) => { const n = parseFloat(v); return n >= RANGE[k][0] && n <= RANGE[k][1] ? n : null; };
  const hits = lines.map(l => [clean_(l[0], 24), num(l[1], 'exit'), num(l[2], 'dist')]).filter(h => h[0] && (h[1] || h[2])).slice(0, 6);
  if (!hits.length || rows_('Updates').some(u => u[0] === id)) return;
  const more = Object.assign({ est: true, hits }, lines.some(l => /^practice$/i.test(l[3])) ? { practice: true } : {}), exit = Math.max(...hits.map(h => h[1] || 0)), dist = Math.max(...hits.map(h => h[2] || 0));
  if (exit) more.exit = exit;
  if (dist) more.dist = dist;
  append_('Updates', [id, p[0], p[1], date, 'numbers', '', JSON.stringify(more), '', '', '', 'Reel', '', stamp_()]);
}

// ---------- Full breakdowns ----------
// Jamie can send a clip for the full breakdown instead of posting it. Each one gets a private folder, and everything is passed in files:
//   from here   Details.txt, the clip (in pieces when it's big), READY.txt last
//   from us     DRAFT 1.txt, then DRAFT 1.mp4
//   from Jamie  CHANGES 1.txt or APPROVED 1.txt, and so on with 2, 3. CANCELLED.txt calls it off.
//   from us     FINAL OK.txt with the draft's number, once Mark has OK'd it. Only then does the family's page show it.
// Status goes: sending, making, ready, approved, posted (or cancelled).
const breakdowns_ = () => tab_('Breakdowns') ? rows_('Breakdowns').filter(b => !['posted', 'cancelled'].includes(b[8])) : [];
const CLIP_PIECE = 7 * 1024 * 1024;
function breakdownsFolder_() {
  const props = PropertiesService.getScriptProperties();
  let id = props.getProperty('breakdowns');
  if (!id) { id = Drive.Files.create({ name: 'Jamie breakdowns (private)', mimeType: 'application/vnd.google-apps.folder' }).id; props.setProperty('breakdowns', id); }
  return id;
}
const note_ = (folder, name, text) => Drive.Files.create({ name, mimeType: 'text/plain', parents: [folder] }, Utilities.newBlob(text, 'text/plain'));
function breakdown_(req) {
  if (!/^[a-z0-9]{12,40}$/.test(req.id)) return { error: 'bad' };
  const up = JSON.parse(CacheService.getScriptCache().get('up' + req.upload) || 'null');
  if (!up || !up.file) return { error: 'upload' };
  if (!/^video\//.test(up.type)) return { error: 'bad' };
  return locked_(() => {
    const p = rows_('Players').find(x => x[0] === req.player && on_(x)), text = clean_(req.text, 1000), where = req.where === 'game' ? 'Game' : 'Practice';
    if (!p) return { error: 'bad' };
    if (!rows_('Breakdowns').some(b => b[0] === req.id)) {
      const folder = Drive.Files.create({ name: (/\(sample\)/i.test(p[1]) ? 'TEST ' : '') + today_() + ' ' + p[1], mimeType: 'application/vnd.google-apps.folder', parents: [breakdownsFolder_()] }).id;
      note_(folder, 'Details.txt', ['PLAYER: ' + p[1], 'TEAM: ' + (p[12] || 'not known'), 'BATS: ' + (p[13] || 'not known'), 'CLIP FROM: ' + where, 'SENT: ' + stamp_(), 'JAMIE\'S NOTE: ' + (text || 'none')].join('\n'));
      append_('Breakdowns', [req.id, p[0], p[1], today_(), folder, up.file, up.size, text, 'sending', '', '', '', '', '', stamp_()]);
    }
    SpreadsheetApp.flush();
    return everything_('');
  });
}
// Jamie's answer to a draft. It only counts for the draft Jamie was looking at.
function answerDraft_(req) {
  return locked_(() => {
    const i = rows_('Breakdowns').findIndex(b => b[0] === req.id), b = rows_('Breakdowns')[i], text = clean_(req.text, 3000);
    if (i < 0) return { error: 'bad' };
    if (req.cancel) { if (!['posted', 'cancelled'].includes(b[8])) { note_(b[4], 'CANCELLED.txt', stamp_()); put_('Breakdowns', i, 9, 'cancelled'); } }
    else if (b[8] === 'ready' && Number(b[9]) === req.draft && (req.ok === true || text)) {
      note_(b[4], (req.ok === true ? 'APPROVED ' : 'CHANGES ') + req.draft + '.txt', req.ok === true ? stamp_() : text);
      put_('Breakdowns', i, 9, req.ok === true ? 'approved' : 'making'); put_('Breakdowns', i, 15, stamp_());
    }
    SpreadsheetApp.flush();
    return everything_('');
  });
}
const setBreakdown_ = (id, from, cells) => locked_(() => { // from: the status it must still have, so an answer that came in meanwhile wins
  const i = rows_('Breakdowns').findIndex(b => b[0] === id && b[8] === from);
  if (i >= 0) Object.keys(cells).forEach(c => put_('Breakdowns', i, Number(c), cells[c]));
  return {};
});
// Copies the clip into its folder, in pieces small enough to pick up. A long one carries on in the next run.
function sendClips_() {
  const stop = Date.now() + 200000;
  breakdowns_().filter(b => b[8] === 'sending').forEach(b => {
    try {
      const size = Number(b[6]), n = Math.ceil(size / CLIP_PIECE), have = list_(b[4]).map(f => f.name);
      for (let k = 1; k <= n; k++) {
        const name = n === 1 ? 'clip.mp4' : 'clip.mp4.part' + k + 'of' + n, at = (k - 1) * CLIP_PIECE;
        if (have.includes(name)) continue;
        if (Date.now() > stop) return;
        const r = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + b[5] + '?alt=media', { headers: Object.assign({ Range: 'bytes=' + at + '-' + (Math.min(at + CLIP_PIECE, size) - 1) }, auth_()) });
        Drive.Files.create({ name, mimeType: 'application/octet-stream', parents: [b[4]] }, Utilities.newBlob(r.getContent(), 'application/octet-stream'));
      }
      if (!have.includes('READY.txt')) note_(b[4], 'READY.txt', n + (n === 1 ? ' file, ' : ' pieces, ') + size + ' bytes');
      setBreakdown_(b[0], 'sending', { 9: 'making', 15: stamp_() });
    } catch (err) { console.error('Clip for ' + b[2] + ': ' + err); }
  });
}
function draftWords_(text) {
  const out = {}, keys = { TITLE: 'title', "WHAT'S WORKING": 'good', 'WHAT TO WORK ON': 'work', 'DRILL TO DO AT HOME': 'drill', NUMBERS: 'numbers' };
  let key = '';
  text.replace(/\r|^\uFEFF/g, '').replace(/\u2019/g, "'").split('\n').forEach(line => { const k = keys[line.trim().replace(/:$/, '')]; if (k) { key = k; out[k] = ''; } else if (key) out[key] += line + '\n'; });
  Object.keys(out).forEach(k => out[k] = out[k].trim().slice(0, 1200));
  return out;
}
function readDrafts_() {
  breakdowns_().filter(b => ['making', 'approved'].includes(b[8])).forEach(b => {
    try {
      const files = list_(b[4]), find = name => files.find(f => f.name === name);
      if (b[8] === 'making') {
        const n = Math.max(0, ...files.map(f => Number((f.name.match(/^DRAFT (\d+)\.mp4$/) || [])[1] || 0))), words = find('DRAFT ' + n + '.txt');
        if (!n || !words || n <= (Number(b[9]) || 0)) return;
        const v = find('DRAFT ' + n + '.mp4');
        setBreakdown_(b[0], 'making', { 9: 'ready', 10: n, 11: v.id, 12: 'video/mp4', 13: v.size, 14: JSON.stringify(draftWords_(read_(words.id))), 15: stamp_() });
        return;
      }
      const ok = find('FINAL OK.txt');
      if (!ok || read_(ok.id).replace(/\D/g, '') !== b[9]) return;
      const w = JSON.parse(b[13] || '{}');
      locked_(() => {
        const all = rows_('Breakdowns'), i = all.findIndex(x => x[0] === b[0] && x[8] === 'approved'), p = i >= 0 && rows_('Players').find(x => x[0] === all[i][1]);
        if (!p) return {};
        if (!rows_('Updates').some(u => u[0] === b[0])) append_('Updates', [b[0], p[0], p[1], today_(), 'reel', clean_(w.title, 60) || 'Swing Breakdown', JSON.stringify({ good: w.good || '', work: w.work || '', drill: w.drill || '' }), b[10], b[11], b[12], 'Jamie', '', stamp_()]);
        if (w.numbers) addHits_(p, 'hits' + b[0].slice(0, 30), b[3], w.numbers.split('\n').map(l => l.split('|').map(x => x.trim())));
        put_('Breakdowns', i, 9, 'posted'); put_('Breakdowns', i, 15, stamp_());
        return {};
      });
    } catch (err) { console.error('Breakdown for ' + b[2] + ': ' + err); }
  });
}

// ---------- One-time setup. It refuses to run twice, so it can't wipe anything. ----------
function setup() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  if (book.getSheetByName('Players')) throw new Error('Already set up. Nothing was changed.');
  Object.keys(HEAD).forEach((n, i) => {
    const s = i ? book.insertSheet(n, book.getSheets().length) : book.getSheets()[0].setName(n), w = HEAD[n].length;
    s.getRange(1, 1, 1000, w).setNumberFormat('@');
    s.getRange(1, 1, 1, w).setValues([HEAD[n]]).setBackground('#0b1730').setFontColor('#f4f8fc').setFontWeight('bold').setWrap(true); s.setFrozenRows(1);
  });
  const words = ['curve', 'slider', 'double', 'triple', 'bunt', 'glove', 'dugout', 'inning', 'plate', 'outfield', 'pitcher', 'catcher', 'rally', 'helmet', 'batter', 'walkoff', 'swing', 'fastball', 'homer', 'single', 'rookie', 'captain', 'slugger', 'closer'];
  const n = parseInt(id_().slice(0, 12), 16);
  append_('Coaches', ['Jamie', words[n % 24] + '-' + words[Math.floor(n / 24) % 24] + '-' + (10000 + Math.floor(n / 576) % 90000), 'yes']);
  FIRST.forEach(t => append_('Measurements', [...t, 'up', 'yes', today_()]));
  sample_();
  ScriptApp.newTrigger('checkOrders').timeBased().everyMinutes(10).create();
}
// Run from the editor, safe to run again. Brings a sheet made before January 1, 2027, 2 PM up to date, and adds the estimates from
// reviews made before these pages. Those are not in this code: they come from the private Drive file "reel numbers.json".
function upgrade() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  if (!tab_('Measurements')) {
    const s = book.insertSheet('Measurements', book.getSheets().length), w = HEAD.Measurements.length;
    s.getRange(1, 1, 1000, w).setNumberFormat('@');
    s.getRange(1, 1, 1, w).setValues([HEAD.Measurements]).setBackground('#0b1730').setFontColor('#f4f8fc').setFontWeight('bold').setWrap(true); s.setFrozenRows(1);
    FIRST.forEach(t => append_('Measurements', [...t, 'up', 'yes', today_()]));
  }
  if (!tab_('Breakdowns')) {
    const s = book.insertSheet('Breakdowns', book.getSheets().length), w = HEAD.Breakdowns.length;
    s.getRange(1, 1, 1000, w).setNumberFormat('@');
    s.getRange(1, 1, 1, w).setValues([HEAD.Breakdowns]).setBackground('#0b1730').setFontColor('#f4f8fc').setFontWeight('bold').setWrap(true); s.setFrozenRows(1);
  }
  console.log('Breakdowns folder: ' + breakdownsFolder_());
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('rush')) props.setProperty('rush', JSON.stringify({ on: true, since: Date.now() })); // Mark, January 1, 2027: start with rush jobs on
  const ps = tab_('Players');
  ps.getRange(1, 10, 1000, 1).setNumberFormat('@');
  ps.getRange(1, 10).setValue('Photo').setBackground('#0b1730').setFontColor('#f4f8fc').setFontWeight('bold');
  ps.getRange(1, 11, 1000, 4).setNumberFormat('@');
  ps.getRange(1, 11, 1, 4).setValues([HEAD.Players.slice(10)]).setBackground('#0b1730').setFontColor('#f4f8fc').setFontWeight('bold');
  rows_('Players').forEach((p, i) => { if (/\(Test\)$/.test(p[1]) && on_(p)) { put_('Players', i, 5, 'no'); console.log(p[1] + ' taken off'); } });
  const file = Drive.Files.list({ q: "name = 'reel numbers.json' and trashed = false", fields: 'files(id)' }).files[0], past = file ? JSON.parse(read_(file.id)) : {};
  rows_('Players').filter(p => past[p[1]] && on_(p)).forEach(p => { addHits_(p, 'hits' + p[0].toLowerCase(), past[p[1]].date, past[p[1]].hits); console.log(p[1] + ' numbers in'); });
}
// A made-up player, so Jamie has one to practice on.
function sample_() {
  const p = newPlayer_('Sam (Sample)', 'Jamie'), day = n => Utilities.formatDate(new Date(Date.now() - n * 864e5), 'America/New_York', 'yyyy-MM-dd');
  [[68, 'numbers', '', { exit: 58, bat: 50, line: 4 }], [68, 'note', 'Good first day. Sam stays through the ball and has quick hands. The head drifts forward with the step, so that is where we start.'],
    [47, 'numbers', '', { exit: 59, bat: 51, line: 5 }], [2, 'numbers', '', { exit: 62, bat: 53, line: 7 }], [2, 'note', 'Big difference from day one. The head stays back and the ball is coming off harder.'],
    [2, 'drill', '', { name: 'Step and Pull Back', how: 'Step and pull your hands back at the same time, with no bat. Go slow and feel the stretch. Then do the same move off a tee.', much: '' }]]
    .forEach(([n, kind, text, more]) => append_('Updates', [id_(), p[0], p[1], day(n), kind, text, more ? JSON.stringify(more) : '', '', '', '', 'Jamie', '', stamp_()]));
}
