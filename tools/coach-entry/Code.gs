// Diamond Athletics coach data entry. Lives inside its own Google Sheet on info@.
// Separate from the order form script. It can only touch the sheet it lives in and the video files it saved itself.
const WEEKS = [1, 4, 8];
const TESTS = { exit: [5, 20, 110], throwing: [6, 20, 100], grounders: [7, 0, 10], jump: [8, 24, 130] }; // column in Results, lowest, highest
const STATUS = ['Here', 'Sore', 'Out'];
const HEAD = {
  Results: ['Athlete ID', 'Athlete', 'Group', 'Week', 'Exit velo (mph)', 'Throwing velo (mph)', 'Clean grounders (of 10)', 'Broad jump (inches)', 'Last coach', 'Last update', 'Test date'],
  Attendance: ['Date', 'Athlete ID', 'Athlete', 'Group', 'Status', 'Last coach', 'Last update'],
  Roster: ['Athlete ID', 'Athlete', 'Group', 'Age'],
  Coaches: ['Coach', 'Code', 'Active (yes or no)'],
  Families: ['Athlete ID', 'Athlete', 'Private key', 'PIN', 'Active (yes or no)'],
  Updates: ['Athlete ID', 'Athlete', 'Week', 'Show to family (yes or no)', 'Coach note', 'Work on', 'Drill (one step per line)', 'Video title', 'Video file ID'],
  'Change log': ['When', 'Coach', 'Athlete', 'What', 'Old', 'New'],
};

function doGet(e) {
  const family = e && e.parameter && e.parameter.page === 'player';
  return HtmlService.createHtmlOutputFromFile(family ? 'Player' : 'Page').setTitle(family ? 'Diamond Athletics player page' : 'Diamond Athletics coach page')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
function doPost(e) {
  let out;
  try { out = api(JSON.parse(e.postData.contents)); } catch (x) { out = { error: 'bad' }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

// The page calls this. Every call needs a coach's code. Names ending in _ can't be reached from the web, so keep it on every helper.
function api(req) {
  if (req && req.visit !== undefined) return visit_(req.visit);
  if (req && req.key !== undefined) return family_(req);
  const coach = coachFor_(req && req.code);
  if (coach.error) return coach;
  if (req.action === 'open') return Object.assign({ coach: coach.name }, everything_());
  if (req.action === 'save') return save_(coach.name, req.items);
  return { error: 'bad' };
}

function coachFor_(code) {
  const cache = CacheService.getScriptCache(), misses = Number(cache.get('misses') || 0);
  if (misses >= 30) return { error: 'wait' };
  code = String(code || '').trim();
  const row = /^\d{6}$/.test(code) && rows_('Coaches').find(r => String(r[1]).padStart(6, '0') === code && /^y/i.test(String(r[2])));
  if (!row) { cache.put('misses', String(misses + 1), 600); return { error: 'code' }; }
  return { name: String(row[0]) };
}

// ---------- Visits to the demo and teaser ----------
// One row per visit, newest on top. It keeps no names or addresses, only what is listed here, and never touches the other tabs.
const VISITS = ['Last seen', 'Who', 'Device', 'Opened', 'Minutes', 'Furthest step', 'Tapped Yes on Your Choices', 'Teaser watched (%)', 'Opened coach page', 'Opened player page', 'Tapped Tell Mark', 'First seen', 'Device ID', 'Visit ID'];
const STEPS = ['First screen', '1. Stations', '2. What Parents Get', '3. Emails', '4. Check-In', '5. Test Day', '6. Growth', '7. Player Page', '8. Connections', '9. Finish'];
function visit_(v) {
  if (!v || !/^[a-f0-9]{16}$/.test(v.id) || !/^[a-f0-9]{16}$/.test(v.device)) return { error: 'bad' };
  const cache = CacheService.getScriptCache(), busy = Number(cache.get('visits') || 0);
  if (busy >= 600) return { error: 'wait' };
  cache.put('visits', String(busy + 1), 600);
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { error: 'busy' };
  try {
    let s = tab_('Visits');
    if (!s) {
      const book = SpreadsheetApp.getActiveSpreadsheet();
      s = book.insertSheet('Visits', book.getSheets().length);
      s.getRange('A:N').setNumberFormat('@'); s.getRange('E:E').setNumberFormat('0.0'); s.getRange('H:H').setNumberFormat('0');
      s.getRange(1, 1, 1, VISITS.length).setValues([VISITS]); style_(s, 1, VISITS.length);
    }
    const n = s.getLastRow() - 1, ids = n > 0 ? s.getRange(2, 14, n, 1).getValues().map(r => String(r[0])) : [], i = ids.indexOf(v.id);
    if (i < 0 && n >= 3000) return { error: 'full' };
    const now = Utilities.formatDate(new Date(), 'America/New_York', "EEE, MMM d, h:mm a");
    if (i < 0) { if (n > 0) s.insertRowsBefore(2, 1); s.getRange(2, 1, 1, VISITS.length).setValues([[now, 'Visitor', '', '', 0, '', '', '', '', '', '', now, v.device, v.id]]); s.getRange(2, 1, 1, VISITS.length).setBackground(null).setFontColor(null).setFontWeight('normal'); }
    const at = i < 0 ? 2 : i + 2, row = s.getRange(at, 1, 1, VISITS.length).getValues()[0], most = (x, hi) => Math.min(hi, Math.max(0, Number(x) || 0));
    // Messages can arrive out of order, so every value only ever goes up.
    row[0] = now;
    if (['Mark', 'Test'].includes(v.who)) row[1] = v.who;
    if (['iPhone', 'iPad', 'Android phone', 'Android tablet', 'Computer'].includes(v.kind)) row[2] = v.kind;
    row[3] = ['Teaser', 'Demo'].filter(p => String(row[3]).includes(p) || (v.pages || []).includes(p)).join(' and ');
    row[4] = Math.max(Number(row[4]) || 0, Math.round(most(v.seconds, 36000) / 6) / 10);
    const step = Math.max(STEPS.indexOf(String(row[5])), Number.isInteger(v.step) && v.step < STEPS.length ? v.step : -1);
    row[5] = step < 0 ? '' : STEPS[step];
    if (v.choices === true) row[6] = 'Yes';
    if (v.teaser) row[7] = Math.max(Number(row[7]) || 0, Math.round(most(v.teaser, 100)));
    ['coach', 'player', 'tell'].forEach((k, j) => { if (v[k] === true) row[8 + j] = 'Yes'; });
    s.getRange(at, 1, 1, VISITS.length).setValues([row]);
    return { ok: true };
  } finally { lock.releaseLock(); }
}

const tab_ = n => SpreadsheetApp.getActiveSpreadsheet().getSheetByName(n);
function rows_(n) {
  const s = tab_(n), last = s.getLastRow();
  return last < 2 ? [] : s.getRange(2, 1, last - 1, HEAD[n].length).getValues();
}
const today_ = () => Utilities.formatDate(new Date(), 'America/New_York', 'yyyy-MM-dd');
const day_ = d => d instanceof Date ? Utilities.formatDate(d, 'America/New_York', 'yyyy-MM-dd') : String(d);
const num_ = v => v === '' || v == null ? null : Number(v);

function everything_() {
  const results = {}, here = {}, now = today_();
  rows_('Results').forEach(r => { results[r[0] + '|' + r[3]] = { exit: num_(r[4]), throwing: num_(r[5]), grounders: num_(r[6]), jump: num_(r[7]) }; });
  rows_('Attendance').forEach(r => { if (day_(r[0]) === now) here[r[1]] = r[4]; });
  return { today: now, roster: rows_('Roster').filter(r => r[0] !== '').map(r => ({ id: String(r[0]), name: String(r[1]), group: Number(r[2]) })), results, here };
}

// Saving the same entry twice changes nothing, so a phone can safely send again after bad signal.
function save_(coach, items) {
  if (!Array.isArray(items) || items.length > 400) return { error: 'bad' };
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { error: 'busy' };
  try {
    const kids = {}; rows_('Roster').forEach(r => { kids[String(r[0])] = r; });
    const spots = { Results: {}, Attendance: {} };
    rows_('Results').forEach((r, i) => { spots.Results[r[0] + '|' + r[3]] = i + 2; });
    rows_('Attendance').forEach((r, i) => { spots.Attendance[day_(r[0]) + '|' + r[1]] = i + 2; });
    const done = [], refused = [], log = [];
    items.forEach(it => {
      const kid = it && kids[String(it.kid)], when = new Date();
      let sheet, key, fresh, col, value, what;
      if (kid && it.kind === 'test' && WEEKS.includes(it.week) && Object.prototype.hasOwnProperty.call(TESTS, it.field)) {
        const [c, lo, hi] = TESTS[it.field];
        if (it.value !== null && !(Number.isInteger(it.value) && it.value >= lo && it.value <= hi)) { refused.push(it.id); return; }
        sheet = 'Results'; key = kid[0] + '|' + it.week; fresh = [kid[0], kid[1], kid[2], it.week, '', '', '', '', '', '', ''];
        col = c; value = it.value === null ? '' : it.value; what = 'Week ' + it.week + ' ' + HEAD.Results[c - 1];
      } else if (kid && it.kind === 'here' && /^\d{4}-\d\d-\d\d$/.test(it.date) && STATUS.includes(it.value)) {
        sheet = 'Attendance'; key = it.date + '|' + kid[0]; fresh = [it.date, kid[0], kid[1], kid[2], '', '', ''];
        col = 5; value = it.value; what = 'Attendance ' + it.date;
      } else { refused.push(it && it.id); return; }
      const s = tab_(sheet), by = sheet === 'Results' ? 9 : 6; // the Last coach column
      let at = spots[sheet][key];
      if (!at) { s.appendRow(fresh); at = spots[sheet][key] = s.getLastRow(); }
      const cell = s.getRange(at, col), old = cell.getValue();
      if (old !== value) {
        cell.setValue(value); s.getRange(at, by, 1, 2).setValues([[coach, when]]);
        // The first number typed for a week sets the test date. Change it in the sheet if it was typed on another day.
        if (sheet === 'Results' && value !== '' && s.getRange(at, 11).getValue() === '') s.getRange(at, 11).setValue(today_());
        log.push([when, coach, kid[1], what, old, value]);
      }
      done.push(it.id);
    });
    if (log.length) { const s = tab_('Change log'); s.getRange(s.getLastRow() + 1, 1, log.length, 6).setValues(log); }
    SpreadsheetApp.flush();
    return { done, refused };
  } finally { lock.releaseLock(); }
}

// ---------- Player pages ----------
// A family needs both the private key in their link and their PIN. They only ever see their own athlete,
// and only the weeks marked yes in the Updates tab.
function family_(req) {
  const key = String(req.key), pin = String(req.pin || '').trim();
  const row = /^[a-f0-9]{32}$/.test(key) && rows_('Families').find(r => r[2] === key && /^y/i.test(String(r[4])));
  if (!row) return { error: 'pin' };
  const cache = CacheService.getScriptCache(), slot = 'pin' + key, misses = Number(cache.get(slot) || 0);
  if (misses >= 8) return { error: 'wait' };
  if (!/^\d{6}$/.test(pin) || String(row[3]).padStart(6, '0') !== pin) { cache.put(slot, String(misses + 1), 900); return { error: 'pin' }; }
  const id = String(row[0]), updates = rows_('Updates').filter(u => String(u[0]) === id && /^y/i.test(String(u[3])));
  if (req.action === 'video') {
    const u = updates.find(x => Number(x[2]) === req.week);
    if (!u || !u[8]) return { error: 'bad' };
    const f = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(u[8]) + '?alt=media', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } });
    return { data: Utilities.base64Encode(f.getContent()) };
  }
  if (req.action !== 'open') return { error: 'bad' };
  const ok = updates.map(u => Number(u[2])), results = {}, dates = {};
  rows_('Results').forEach(r => { if (String(r[0]) === id && (r[3] === 1 || ok.includes(r[3]))) { results[r[3]] = { exit: num_(r[4]), throwing: num_(r[5]), grounders: num_(r[6]), jump: num_(r[7]) }; if (/^\d{4}-\d\d-\d\d$/.test(day_(r[10]))) dates[r[3]] = day_(r[10]); } });
  return { name: String(row[1]).split(' ')[0], results, dates, updates: updates.map(u => ({ week: Number(u[2]), note: String(u[4]), focus: String(u[5]), drill: String(u[6]).split('\n').filter(Boolean), video: u[8] ? String(u[7]) : '' })).sort((a, b) => b.week - a.week) };
}

// Run once. Adds the player page tabs, a key and PIN for each athlete, and Dani's sample update.
function setupFamilies() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  if (book.getSheetByName('Families')) throw new Error('Already set up. Nothing was changed.');
  const video = Drive.Files.create({ name: 'Sample swing tip and drill.mp4', mimeType: 'video/mp4' },
    UrlFetchApp.fetch('https://raw.githubusercontent.com/carolinalefthander/baseballreels/5b8dca85d657414fd2bae43ece62cdd997680723/diamond-athletics/tip.mp4').getBlob().setContentType('video/mp4'));
  ['Families', 'Updates'].forEach(n => {
    const s = book.insertSheet(n, book.getSheets().length);
    s.getRange(1, 1, 1, HEAD[n].length).setValues([HEAD[n]]); style_(s, 1, HEAD[n].length);
  });
  const kids = rows_('Roster').filter(r => r[0] !== '');
  tab_('Families').getRange('D:D').setNumberFormat('000000');
  tab_('Families').getRange(2, 1, kids.length, 5).setValues(kids.map(k => [k[0], k[1], Utilities.getUuid().replace(/-/g, ''), 100000 + Math.floor(Math.random() * 900000), 'yes']));
  tab_('Updates').getRange(2, 1, 1, 9).setValues([['A04', 'Dani R.', 4, 'yes', 'Great effort at every station. Really listening and making adjustments.', 'Keep your head back when you step',
    'Step and pull your hands back at the same time, with no bat.\nGo slow. Feel the stretch and keep your head back.\nTake it to the tee. Same move, now with a ball.', 'Swing tip and drill', video.id]]);
}

// Run once on a sheet made before test dates were added. It adds the column and fills it from the change log's first entry,
// or from the sample dates for made-up numbers. It never changes a date that is already there.
function addTestDates() {
  SpreadsheetApp.getUi(); // stops this from running from the web page
  const s = tab_('Results'), log = rows_('Change log'), n = s.getLastRow() - 1;
  s.getRange(1, 11).setValue('Test date'); style_(s, 1, 11); s.getRange('K:K').setNumberFormat('yyyy-mm-dd');
  const dates = rows_('Results').map(r => {
    if (r[10] !== '') return [r[10]];
    if (r[8] === 'Sample') return [day_(new Date(new Date(r[9]) - (r[3] === 1 ? 21 * 864e5 : 0)))];
    const first = log.find(l => l[2] === r[1] && String(l[3]).indexOf('Week ' + r[3] + ' ') === 0 && l[5] !== '');
    return [first ? day_(first[0]) : ''];
  });
  if (n > 0) s.getRange(2, 11, n, 1).setValues(dates);
}

// Run from the editor to check saving and a player page for real. It removes everything it added.
function selfTest() {
  SpreadsheetApp.getUi(); // stops this from running from the web page
  const res = tab_('Results'), log = tab_('Change log'), a = res.getLastRow(), b = log.getLastRow();
  const id = 'A04', out = save_('Self test', [{ id: 1, kind: 'test', kid: id, week: 8, field: 'exit', value: 63 }]);
  const saved = rows_('Results').find(r => r[0] === id && r[3] === 8), grew = tab_('Growth').getRange(6, 4, 1, 2).getValues()[0];
  if (res.getLastRow() > a) res.deleteRows(a + 1, res.getLastRow() - a);
  if (log.getLastRow() > b) log.deleteRows(b + 1, log.getLastRow() - b);
  const f = rows_('Families').find(r => r[0] === id), req = { key: f[2], pin: String(f[3]), action: 'open' }, page = family_(req);
  const video = family_(Object.assign(req, { action: 'video', week: 4 }));
  console.log(JSON.stringify({ out, saved: saved && saved[4], grew, page, videoSize: (video.data || '').length, start: (video.data || '').slice(0, 12) }));
}

// ---------- One-time setup with made-up athletes ----------
const SAMPLE = [['Avery M.', 10], ['Brooks T.', 12], ['Carter L.', 9], ['Dani R.', 13], ['Eli P.', 11], ['Harper S.', 9], ['Jordan B.', 12], ['Mason K.', 14], ['Quinn A.', 10], ['Reese W.', 11], ['Alex D.', 9], ['Bailey N.', 13], ['Cam H.', 10], ['Drew F.', 12], ['Emery J.', 14], ['Finn O.', 10], ['Hayden C.', 11], ['Kai V.', 13], ['Logan G.', 12], ['Parker E.', 10], ['Blake Y.', 14], ['Casey U.', 11], ['Devin Q.', 9], ['Ellis R.', 12], ['Gray T.', 10], ['Taylor L.', 13], ['Kendall P.', 9], ['Micah S.', 11], ['Riley Z.', 12], ['Sawyer K.', 14]];
const BY_AGE = { 9: [48, 43, 5, 50], 10: [51, 47, 5, 55], 11: [55, 50, 6, 60], 12: [59, 54, 6, 64], 13: [62, 57, 6, 69], 14: [67, 62, 7, 75] };

// Run once. It stops if the sheet is already set up, so it can't wipe real results.
function setup() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  if (book.getSheetByName('Roster')) throw new Error('Already set up. Nothing was changed.');
  const growth = book.getSheets()[0].setName('Growth');
  Object.keys(HEAD).filter(n => n !== 'Families' && n !== 'Updates').forEach(n => {
    const s = book.insertSheet(n, book.getSheets().length);
    s.getRange(1, 1, 1, HEAD[n].length).setValues([HEAD[n]]); style_(s, 1, HEAD[n].length);
  });
  tab_('Coaches').getRange('B:B').setNumberFormat('000000');
  tab_('Attendance').getRange('A:A').setNumberFormat('@');
  tab_('Results').getRange('K:K').setNumberFormat('yyyy-mm-dd');
  tab_('Roster').getRange(2, 1, 30, 4).setValues(SAMPLE.map(([n, a], i) => ['A' + String(i + 1).padStart(2, '0'), n, Math.floor(i / 10) + 1, a]));
  const code = () => 100000 + Math.floor(Math.random() * 900000);
  tab_('Coaches').getRange(2, 1, 3, 3).setValues([['Coach 1', code(), 'yes'], ['Coach 2', code(), 'yes'], ['Coach 3', code(), 'yes']]);
  sampleResults_();
  const g = [['', 'Exit velo (mph)', '', '', '', 'Throwing velo (mph)', '', '', '', 'Clean grounders (of 10)', '', '', '', 'Broad jump (inches)', '', '', ''],
    ['Athlete'].concat(...[0, 1, 2, 3].map(() => ['Week 1', 'Week 4', 'Week 8', 'Change']))];
  growth.getRange(1, 1, 2, 17).setValues(g); style_(growth, 2, 17);
  const L = n => String.fromCharCode(64 + n), f = [];
  for (let r = 3; r <= 42; r++) {
    const line = ['=IF(Roster!B' + (r - 1) + '="","",Roster!B' + (r - 1) + ')'];
    [0, 1, 2, 3].forEach(m => {
      const c = 2 + m * 4, src = L(5 + m);
      WEEKS.forEach(w => line.push('=IFERROR(FILTER(Results!$' + src + '$2:$' + src + ',Results!$A$2:$A=Roster!$A' + (r - 1) + ',Results!$D$2:$D=' + w + '),"")'));
      const a = L(c) + r, b = L(c + 1) + r, d = L(c + 2) + r;
      line.push('=IF(' + a + '="","",IF(' + d + '<>"",' + d + '-' + a + ',IF(' + b + '<>"",' + b + '-' + a + ',"")))');
    });
    f.push(line);
  }
  growth.getRange(3, 1, 40, 17).setFormulas(f);
  [5, 9, 13, 17].forEach(c => growth.getRange(3, c, 40, 1).setNumberFormat('+0;-0;0').setFontWeight('bold').setBackground('#f3efe6'));
  growth.setFrozenColumns(1); growth.setColumnWidths(2, 16, 62); growth.getRange('B1:Q42').setHorizontalAlignment('center');
  [2, 6, 10, 14].forEach(c => growth.getRange(1, c, 1, 4).merge());
}
function sampleResults_() {
  const out = [], when = new Date(), week1 = day_(new Date(when - 21 * 864e5)), h = (i, k, m) => (i * 7 + k * 11 + i * i * 3 + k * k * 5) % m;
  SAMPLE.forEach(([n, age], i) => {
    const id = 'A' + String(i + 1).padStart(2, '0'), grp = Math.floor(i / 10) + 1;
    const b = i === 3 ? [61, 56, 6, 70] : BY_AGE[age].map((v, k) => v + h(i, k, 3) - 1);
    const w4 = b.map((v, k) => k === 2 ? Math.min(10, v + (i % 4 ? 1 : 0)) : v + (k === 3 ? h(i, k + 1, 3) : (i * 5 + k) % 4 > 1 ? 1 : 0));
    out.push([id, n, grp, 1, ...b, 'Sample', when, week1]);
    if (i !== 3) out.push([id, n, grp, 4, ...w4, 'Sample', when, today_()]); // Dani's week 4 is left empty to type in live
  });
  tab_('Results').getRange(2, 1, out.length, 11).setValues(out);
}
// Puts the made-up numbers back after a demo. It refuses if the roster isn't the made-up one.
function resetDemo() {
  const ui = SpreadsheetApp.getUi(); // only works from the sheet's own menu, never from the web page
  if (ui.alert('Put the sample numbers back?', 'This clears the results, attendance and change log.', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  const r = rows_('Roster');
  if (r.length !== 30 || r.some((x, i) => x[1] !== SAMPLE[i][0])) throw new Error('This roster is not the sample one. Nothing was changed.');
  ['Results', 'Attendance', 'Change log'].forEach(n => { const s = tab_(n), l = s.getLastRow(); if (l > 1) s.getRange(2, 1, l - 1, HEAD[n].length).clearContent(); });
  sampleResults_();
}
function style_(s, n, w) {
  s.getRange(1, 1, n, w).setBackground('#0b1422').setFontColor('#f3efe6').setFontWeight('bold').setWrap(true); s.setFrozenRows(n);
}
function onOpen() { SpreadsheetApp.getUi().createMenu('Demo').addItem('Put the sample numbers back', 'resetDemo').addToUi(); }
