
(function (root) {
"use strict";
var TZ = "America/New_York", H = 3600e3, HUE = {g:"g", gy:"g", y:"y", yr:"y", r:"r"}, LIMIT = {surfLate:1.1, surfOld:3, waterOld:9, forecastOld:12};
function et(t) {
  var o = {}; new Intl.DateTimeFormat("en-US", {timeZone:TZ, hourCycle:"h23", year:"numeric", month:"numeric", day:"numeric", hour:"numeric", minute:"numeric", weekday:"long"})
    .formatToParts(new Date(t)).forEach(function (p) { o[p.type] = p.value; });
  var p2 = function (n) { return (n < 10 ? "0" : "") + +n; };
  return {key:o.year + "-" + p2(o.month) + "-" + p2(o.day), hour:+o.hour, minute:+o.minute, weekday:o.weekday, day:+o.day};
}
function clock(t) { return new Date(t).toLocaleTimeString("en-US", {timeZone:TZ, hour:"numeric", minute:"2-digit"}).replace(/\u202f/g, " "); }
function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }
function title(s) { return String(s || "").replace(/(^|[\s(])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); }); }
function cond(c) { return ({clean:"clean", "clean to fair":"clean", fair:"semi bumpy", "fair to choppy":"semi bumpy", choppy:"choppy"})[c] || String(c || "").replace(/\bfair\b/g, "semi bumpy"); }
function num(v) { return String(Math.round(v * 10) / 10); }
function half(v) { return num(Math.max(.5, Math.round(v * 2) / 2)); }
function mph(kt) { return Math.round(kt * 1.15078); }
function now(N, t) {
  if (!N || !N.surf || !N.wind) return null;
  var s = N.surf, w = N.wind, sw = (N.partitions || []).filter(function (p) { return p.breaking_ft > 0; })
    .sort(function (a, b) { return b.breaking_ft - a.breaking_ft; })[0], age = (t - new Date(N.wave_ob_utc)) / H;
  return {low:s.low_ft, peak:s.peak_ft, size:s.peak_ft < .5 ? "Flat" : half(s.low_ft) === half(s.peak_ft) ? half(s.peak_ft) : half(s.low_ft) + " to " + half(s.peak_ft),
    body:title(s.rung_text || s.peak_rung || "").replace(/ to /g, " To "), swell:sw ? {name:sw.kind === "wind wave" ? "Wind Wave" : "Swell", point:sw.point, period:Math.round(sw.period_s)} : null,
    buoy:(N.partitions || []).map(function (p) { return {name:({swell:"Swell", "wind wave":"Wind Wave"})[p.kind] || "Swell And Wind Wave", ft:num(p.hs_ft), point:p.point, period:Math.round(p.period_s)}; }),
    wind:{point:w.point, mph:mph(w.speed_kt), calm:w.speed_kt < 1, deg:w.dir_deg, at:N.wind_ob_utc ? clock(N.wind_ob_utc) : ""}, cond:cond(w.condition), hue:HUE[w.colour] || "y",
    air:N.air && N.air.f != null && (t - new Date(N.air.ob_utc)) / H <= LIMIT.surfOld ? {deg:Math.floor(N.air.f + .5), at:clock(N.air.ob_utc)} : null,
    lb:N.fun_factor.longboard, sb:N.fun_factor.shortboard, time:N.wave_ob_utc, at:clock(N.wave_ob_utc), age:age,
    tide:N.tide && N.tide.next ? {state:N.tide.state, next:N.tide.next.type === "H" ? "High" : "Low", at:clock(N.tide.next.t)} : null, late:age > LIMIT.surfLate, old:age > LIMIT.surfOld, rough:!!N.degraded};
}
function past(N, t) {
  var n = now(N, t); if (!n || !N.trend) return null;
  var end = +new Date(N.wave_ob_utc), late = +new Date(N.issued_utc) % H, seen = {}, out = [];
  N.trend.forEach(function (r) { if (r && r.ft != null && r.kt != null && r.dir_deg != null) seen[+new Date(r.t)] = r; });
  var keys = Object.keys(seen).map(Number).filter(function (k) { return k <= end - H / 3 && k > end - 25.5 * H; }).sort(function (a, b) { return a - b; }); if (keys.length < 2) return null;
  for (var k = keys[0]; k <= keys[keys.length - 1]; k += H) { var r = seen[k];
    out.push(r ? {t:k, ft:r.ft, mph:mph(r.kt), point:r.pt, deg:r.dir_deg, hue:HUE[r.colour] || "", cond:cond(r.cond)} : {t:k, miss:true}); }
  for (k = keys[keys.length - 1] + H; end - (k - H + late) > 1.5 * H; k += H) if (k < end - H / 3) out.push({t:k, miss:true}); else break;
  out.push({t:end, ft:n.peak, mph:n.wind.mph, point:n.wind.point, deg:n.wind.deg, hue:n.hue, cond:n.cond, last:true, name:n.late ? n.at : "Now"});
  return out;
}
function curve(q) {
  var m = [], d = [], i, s; for (i = 0; i < q.length - 1; i++) d.push((q[i + 1][1] - q[i][1]) / (q[i + 1][0] - q[i][0]));
  for (i = 0; i < q.length; i++) m.push(!i || i === q.length - 1 ? (d[Math.min(i, d.length - 1)] || 0) : d[i - 1] * d[i] <= 0 ? 0 : 2 / (1 / d[i - 1] + 1 / d[i]));
  s = "M" + q[0][0].toFixed(1) + " " + q[0][1].toFixed(1);
  for (i = 0; i < q.length - 1; i++) { var w = (q[i + 1][0] - q[i][0]) / 3; s += "C" + [q[i][0] + w, q[i][1] + m[i] * w, q[i + 1][0] - w, q[i + 1][1] - m[i + 1] * w, q[i + 1][0], q[i + 1][1]].map(function (v) { return v.toFixed(1); }).join(" "); }
  return s;
}
var DIRS = {N:"north",NNE:"north-northeast",NE:"northeast",ENE:"east-northeast",E:"east",ESE:"east-southeast",SE:"southeast",SSE:"south-southeast",S:"south",SSW:"south-southwest",SW:"southwest",WSW:"west-southwest",W:"west",WNW:"west-northwest",NW:"northwest",NNW:"north-northwest"};
function feet(s) { return s === "Flat" ? "flat" : s + (s === "1" ? " foot" : " feet"); }
function longDate(t) { return new Date(t).toLocaleDateString("en-US", {timeZone:TZ, weekday:"long", month:"long", day:"numeric"}); }
function board(l, s) {
  if (l == null || s == null) return "";
  return !l && !s ? "Not much for either board" : l > s ? "Better on a longboard" : s - l >= 2 ? "A shortboard day" : "Either board works";
}
function nextUp(days, t) {
  for (var i = 0; i < days.length; i++) { var d = days[i];
    if (d.am && d.am.cond && new Date(d.am.t) > t + 3.5 * H) return Object.assign({key:d.key, day:d.day, part:"morning"}, d.am);
    if (d.pm && d.pm.cond && new Date(d.pm.t) > t + H) return Object.assign({key:d.key, day:d.day, part:"afternoon"}, d.pm); }
  return null;
}
function when(q, t) { return q.key === et(t).key ? "this " + q.part : q.key === et(t + 24 * H).key ? "tomorrow " + q.part : q.day + " " + q.part; }
function best(days, t, b) { var flag = b ? "best_" + b : "best"; var o = null; days.forEach(function (d) { d.slots.forEach(function (q) { if (!o && q[flag] && +new Date(q.t) + 1.5 * H > t) o = Object.assign({key:d.key, day:d.day, part:part(q.t)}, q); }); }); return o; }
function part(t) { return et(t).hour < 12 ? "morning" : "afternoon"; }
function versus(n, v, t) {
  var w = v && v.week, o = null; if (!n || n.old || !w || !w.hours || (t - new Date(w.at)) / H > LIMIT.forecastOld) return null;
  w.hours.forEach(function (q) { var g = Math.abs(new Date(q[0]) - new Date(n.time)); if (g <= 1.5 * H && (!o || g < o.g)) o = {g:g, t:q[0], f:q[1]}; });
  if (!o) return null; var d = Math.round((n.peak - o.f) * 2) / 2, a = Math.abs(d);
  return {ft:num(o.f), peak:num(n.peak), at:clock(o.t), diff:d, words:a < .5 ? "Right on the forecast" : (a === .5 ? "Half a foot" : "About " + num(a) + " ft") + (d > 0 ? " above" : " below") + " the forecast"};
}
function story(n, v, t, brd) {
  var hr = et(t).hour, P = [], hi = "Good " + (hr < 12 ? "morning" : hr < 17 ? "afternoon" : "evening") + ", Wrightsville Beach. ", w = v && v.week, q = v && v.water, fresh = w && (t - new Date(w.at)) / H <= LIMIT.forecastOld;
  if (n && n.old) n = null; if (q && (t - new Date(q.time)) / H > LIMIT.waterOld) q = null;
  var a = fresh ? nextUp(w.days, t) : null, z = fresh ? best(w.days, t, brd) : null, nm = brd === "sb" ? "shortboard" : "longboard";
  if (!n && !a && !q) return [hi + "The readings and the forecast are both late, so there's no report yet."];
  if (n) {
    var sw = n.swell ? DIRS[n.swell.point] + (n.swell.name === "Wind Wave" ? " wind waves at " : " swell at ") + n.swell.period + " seconds and " : "";
    P.push(hi + "At " + n.at + " the surf " + (n.late ? "was " : "is ") + (n.size === "Flat" ? "flat" : (n.body ? n.body.toLowerCase() + " high, " : "") + n.size + (n.size === "1" ? " foot" : " feet")) + " and " + n.cond + ", with " + sw + (n.wind.calm ? "almost no wind" : DIRS[n.wind.point] + " wind around " + n.wind.mph + " mph") + ". " + (brd ? "That rates " + n[brd] + " out of 5 on a " + nm : board(n.lb, n.sb)) + ".");
  } else P.push(hi + "The live reading is late, so here is the forecast only.");
  P.push(a ? cap(when(a, t)) + " looks " + (a.size === "Flat" ? "flat" : "like " + feet(a.size)) + " and " + a.cond + ", with " + DIRS[a.point] + " wind around " + a.mph + " mph." : "The forecast is late.");
  P.push(q ? "The water is " + q.deg + " degrees. " + q.words : "There's no fresh water temperature.");
  if (z && brd && !z[brd]) P.push("There's not much for a " + nm + " this week."); else if (z) P.push("The best " + (brd ? nm + " " : "") + "window ahead is " + when(z, t) + ", " + (z.size === "Flat" ? "flat" : feet(z.size)) + " and " + z.cond + ".");
  return P;
}
function swellPath(w, y, b, amp, len, ph) { var s = "M0 " + b; for (var x = 0; x <= w + 8; x += 8) s += "L" + x + " " + (y + amp * Math.sin(x / len * 6.283 + ph)).toFixed(1); return s + "L" + (w + 8) + " " + b + "Z"; }
function onBody(o) {
  var x = o.x, p = o.p, sand = o.sand, y = function (f) { return sand - f * p; }, k = o.size, at = '<g transform="translate(' + x + " " + sand + ')">', flat = o.hi < .5, bx = x - p * 1.15, hi = Math.min(y(o.hi), y(o.lo) - 6), mid = (y(o.lo) + hi) / 2,
    w = flat ? ["Flat"] : o.body ? o.body.split(/ (?=To )/) : [o.label], lh = k * 1.08, ty = Math.min(mid - (w.length - 1) * lh / 2, sand - 4 - (w.length - 1) * lh), tx = bx - k * 1.15, mark = '';
  [["Knee", 1.5], ["Waist", 3], ["Head", 5]].forEach(function (m) { if (Math.abs(y(m[1]) - (ty + (w.length - 1) * lh / 2)) < k * (w.length * .55 + .75)) return;
    mark += '<text x="' + tx + '" y="' + (y(m[1]) + k * .24).toFixed(1) + '" text-anchor="end" font-size="' + (k * .66).toFixed(1) + '" font-weight="600" fill="' + (m[1] < o.hi ? "#fff" : "#231f20") + '" opacity=".75">' + m[0] + "</text>"; });
  var tw = Math.max.apply(null, w.map(function (q) { return q.length; })) * k * .66 + k * .9, th = w.length * lh + k * .5;
  return '<clipPath id="' + o.id + '">' + o.clip + "</clipPath>" + at + lumina(p, DRY, outfit(o.wear)) + '</g><g clip-path="url(#' + o.id + ')">' + at + lumina(p, WET, outfit(o.wear)) + "</g></g>" + mark +
    (flat ? "" : '<path d="M' + (bx + k * .35) + " " + hi.toFixed(1) + "H" + bx + "V" + y(o.lo).toFixed(1) + "H" + (bx + k * .35) + '" fill="none" stroke="#fff" stroke-width="' + (k * .2).toFixed(1) + '"/>') +
    '<rect x="' + (tx + k * .45 - tw).toFixed(1) + '" y="' + (ty - k * .78).toFixed(1) + '" width="' + tw.toFixed(1) + '" height="' + th.toFixed(1) + '" fill="#fff"/><path d="M' + (tx + k * .45) + " " + (ty - k * .78 + th / 2).toFixed(1) + "L" + bx + " " + mid.toFixed(1) + '" stroke="#fff" stroke-width="' + (k * .2).toFixed(1) + '"/>' +
    w.map(function (q, i) { return '<text x="' + tx + '" y="' + (ty + i * lh + k * .2).toFixed(1) + '" text-anchor="end" font-size="' + k + '" font-weight="800" style="font-stretch:112%" letter-spacing="' + (-k * .03).toFixed(2) + '" fill="#144876">' + q + "</text>"; }).join("");
}
var DRY = ["#5b3a26", "#eab892", "#231f20", "#afcbdd", "#144876", "#144876"], WET = ["#8d6b56", "#f0cdb1", "#e6eff5", "#4b7497", "#4b7497", "#88acc4"];
function outfit(w) {
  var s = w && w.suit ? w.suit[0] : "3/2", yes = function (q) { return !!(w && w[q] && (w[q][1] === "yes" || w[q] === "yes")); };
  return {full:/\d/.test(s), spring:s === "Spring Suit", trunks:/^Trunks/.test(s), boots:yes("boots"), gloves:yes("gloves"), hood:yes("hood")};
}
function outfitWords(w) {
  var o = outfit(w), x = []; if (o.boots) x.push(w.boots[0] + " Boots"); if (o.gloves) x.push("Gloves"); if (o.hood) x.push("Hood");
  return w.suit.join(" Or ") + (x.length ? ", " + (x.length > 1 ? x.slice(0, -1).join(", ") + " And " + x[x.length - 1] : x[0]) : "");
}
function lumina(p, c, k) {
  var f = function (x, y) { return (x * p).toFixed(1) + " " + (-y * p).toFixed(1); }, P = function (d, fill) { return '<path d="' + d + '" fill="' + fill + '"/>'; },
    L = function (w, q, k) { return '<path d="M' + q.map(function (z) { return f(z[0], z[1]); }).join("L") + '" fill="none" stroke="' + k + '" stroke-width="' + (w * p).toFixed(1) + '" stroke-linecap="round" stroke-linejoin="round"/>'; },
    O = function (x, y, r, k) { return '<circle cx="' + (x * p).toFixed(1) + '" cy="' + (-y * p).toFixed(1) + '" r="' + (r * p).toFixed(1) + '" fill="' + k + '"/>'; };
  var brd = !k.short ? P("M" + f(1.08, 0) + "C" + f(.9, .7) + " " + f(.84, 1.6) + " " + f(.84, 3) + "V" + (-5.6 * p).toFixed(1) + "C" + f(.84, 6.75) + " " + f(1.02, 7.2) + " " + f(1.34, 7.2) + "C" + f(1.66, 7.2) + " " + f(1.84, 6.75) + " " + f(1.84, 5.6) + "V" + (-3 * p).toFixed(1) + "C" + f(1.84, 1.6) + " " + f(1.78, .7) + " " + f(1.6, 0) + "Z", "#fff") +
    P("M" + f(.84, 5.75) + "H" + (1.84 * p).toFixed(1) + "V" + (-5.4 * p).toFixed(1) + "H" + (.84 * p).toFixed(1) + "Z", c[4]) + P("M" + f(.84, 5.25) + "H" + (1.84 * p).toFixed(1) + "V" + (-5.12 * p).toFixed(1) + "H" + (.84 * p).toFixed(1) + "Z", c[4]) + L(.05, [[1.34, .1], [1.34, 7.1]], c[4]) :
    P("M" + f(1.1, 0) + "C" + f(.86, .9) + " " + f(.78, 2.1) + " " + f(.82, 3.1) + "C" + f(.88, 4.5) + " " + f(1.1, 5.4) + " " + f(1.34, 5.9) + "C" + f(1.58, 5.4) + " " + f(1.8, 4.5) + " " + f(1.86, 3.1) + "C" + f(1.9, 2.1) + " " + f(1.82, .9) + " " + f(1.58, 0) + "Z", "#fff") + L(.05, [[1.34, .1], [1.34, 5.7]], c[4]) +
    P("M" + f(1.02, .95) + "L" + f(1.66, .95) + "L" + f(1.62, .6) + "L" + f(1.06, .6) + "Z", c[4]);
  return brd +
    P("M" + f(0, 5) + "C" + f(-.72, 5) + " " + f(-.5, 4.2) + " " + f(-.72, 3.3) + "C" + f(-.4, 3.12) + " " + f(.4, 3.12) + " " + f(.72, 3.3) + "C" + f(.5, 4.2) + " " + f(.72, 5) + " " + f(0, 5) + "Z", c[0]) +
    L(.24, [[0, 4.2], [0, 3.8]], k.hood ? c[2] : c[1]) + [-1, 1].map(function (m) {
      var foot = [[m * .19, .3], [m * .27, .1]], leg = [[m * .18, 2.4], [m * .2, 1.35], [m * .18, .42]], arm = m < 0 ? [[-.36, 3.7], [-.64, 3.05], [-.55, 2.5]] : [[.36, 3.7], [.68, 3.18], [.95, 2.97]], hand = m < 0 ? [-.54, 2.36] : [1.06, 2.93];
      return L(.2, foot, c[1]) + (k.full ? L(.33, leg, c[2]) : L(.29, leg, c[1]) + L(.36, [[m * .18, 2.4], [m * .19, 1.75]], k.trunks ? c[4] : c[2])) +
        (k.boots ? L(.36, [[m * .18, .72], [m * .19, .22]], c[5]) + L(.26, [[m * .19, .16], [m * .32, .13]], c[5]) + L(.07, [[m * .18 - .16, .9], [m * .18 + .16, .9]], c[3]) : "") +
        (k.gloves ? O(hand[0], hand[1], .15, c[5]) : O(hand[0], hand[1], .11, c[1])) + (k.full ? L(.21, arm, c[2]) : L(.18, arm, c[1]) + L(.23, [arm[0], [m * .52, 3.34]], c[2]));
    }).join("") +
    P("M" + f(-.42, 3.84) + "Q" + f(0, 3.68) + " " + f(.42, 3.84) + "Q" + f(.34, 3.3) + " " + f(.26, 3.02) + "Q" + f(.36, 2.7) + " " + f(.35, 2.3) + "L" + f(-.35, 2.3) + "Q" + f(-.36, 2.7) + " " + f(-.26, 3.02) + "Q" + f(-.34, 3.3) + " " + f(-.42, 3.84) + "Z", c[2]) + L(.1, [[-.3, 3.42], [.3, 3.42]], c[3]) + (k.trunks ? P("M" + f(-.31, 2.86) + "L" + f(.31, 2.86) + "L" + f(.37, 2.25) + "L" + f(-.37, 2.25) + "Z", c[4]) : "") +
    (k.hood ? O(0, 4.5, .47, c[2]) + L(.4, [[0, 4.1], [0, 3.8]], c[2]) + O(0, 4.45, .33, c[1]) : O(0, 4.47, .37, c[1]) + P("M" + f(-.42, 4.42) + "C" + f(-.5, 5.06) + " " + f(.5, 5.06) + " " + f(.42, 4.42) + "C" + f(.36, 4.7) + " " + f(.14, 4.78) + " " + f(-.08, 4.76) + "C" + f(-.24, 4.72) + " " + f(-.36, 4.62) + " " + f(-.42, 4.42) + "Z", c[0])) +
    O(-.14, 4.46, .045, "#231f20") + O(.14, 4.46, .045, "#231f20") + '<path d="M' + f(-.12, 4.31) + "Q" + f(0, 4.2) + " " + f(.12, 4.31) + '" fill="none" stroke="#231f20" stroke-width="' + (.05 * p).toFixed(1) + '" stroke-linecap="round"/>';
}
var ROSE = ["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"];
function hourPicture(z, w, brd) {
  return picture({size:z.size.replace("\u2013", " to "), low:z.lo, peak:z.f, body:z.body, cond:z.cond || "", hue:z.hue, wind:{point:z.point, mph:z.mph, calm:!z.mph, deg:ROSE.indexOf(z.point) < 0 ? null : ROSE.indexOf(z.point) * 22.5}}, w && {deg:w.deg, wear:w}, "wet2", brd);
}
function marker(w, brd) { return '<svg class="her" viewBox="-7 -60 24 60" aria-hidden="true">' + lumina(8, DRY, Object.assign(outfit(w), {short:brd === "sb"})) + "</svg>"; }
function picture(n, q, id, brd) {
  id = id || "wet"; var W = 350, sand = 163, air = n.air, H = q && air ? 212 : q || air ? 194 : 172, k = Object.assign(outfit(q && q.wear), {short:brd === "sb"}), hi = n.peak, lo = n.low, p = 154 / Math.max(7.3, hi + 1.4), x = 211, y = function (f) { return sand - f * p; }, flat = hi < .5, esc = function (q) { return String(q).replace(/[&<>]/g, ""); };
  var wave = swellPath(W, y(hi), H, 2, 150, 1), at = '<g transform="translate(' + x + " " + sand + ')">', bx = x - p * 1.15 - 3, top = Math.min(y(hi), y(lo) - 5), mid = (y(lo) + top) / 2, lines = !n.body || flat ? [] : n.body.length > 18 ? n.body.split(/ (?=To )/) : [n.body], bh = 44 + lines.length * 16, by = Math.max(2, Math.min(sand + 3 - bh, mid - bh / 2));
  var T = function (tx, ty, z, f, q, al, wt) { return '<text x="' + tx + '" y="' + ty.toFixed(1) + '" font-size="' + z.toFixed(1) + '" fill="' + f + '" text-anchor="' + (al || "start") + '" font-weight="' + (wt || 800) + '" style="font-stretch:' + (wt ? 100 : 112) + '%" letter-spacing="' + (-z * .03).toFixed(2) + '">' + esc(q) + "</text>"; };
  var hood = q && air && air.deg < 50 && !k.hood ? "Cold Air, Consider A Hood" : "", words = q ? outfitWords(q.wear) : "", num = n.size === "Flat" ? "Flat" : n.size.replace(" to ", "\u2013") + " ft", body = esc(n.body);
  var C = {g:"#4fb233", y:"#f7cf3d", r:"#e8544a"}[n.hue] || "#fff", cx = 304, cy = 46, R = 43, w = n.wind.calm ? "Calm" : n.wind.point + " " + n.wind.mph + " mph", calm = n.wind.calm || n.wind.deg == null;
  var th = ((n.wind.deg || 0) + 90) * Math.PI / 180, ax = Math.cos(th), ay = Math.sin(th);
  var flag = '<circle cx="' + cx + '" cy="' + cy + '" r="' + R + '" fill="#e6eff5"/>' + [0, 90, 180, 270].map(function (g) { return g ? '<path d="M0 ' + (4 - R) + "V" + (9 - R) + '" stroke="#4b7497" stroke-width="2" transform="translate(' + cx + " " + cy + ") rotate(" + g + ')"/>' : ""; }).join("") +
    (calm ? T(cx, cy + 7, 15, "#231f20", "Calm", "middle") : '<path transform="translate(' + cx + " " + (cy + 1) + ") rotate(" + (n.wind.deg + 90) + ')" d="M34 0L-29 -18L-22 0L-29 18Z" fill="' + C + '" stroke="#231f20" stroke-width="2.5" stroke-linejoin="round"/>' + T(cx + ax * -10, cy + 6 + ay * -10, String(n.wind.mph).length > 2 ? 11 : 14.5, "#231f20", n.wind.mph, "middle")) +
    T(cx, 13, 11, "#144876", "N", "middle") + '<rect x="258" y="93" width="92" height="38" fill="' + C + '"/>' + T(cx, 109, Math.min(12.5, 78 / (w.length * .64)), "#231f20", calm ? "No Wind" : w, "middle") + T(cx, 125, Math.min(13, 80 / (n.cond.length * .58)), "#231f20", title(n.cond), "middle", 600);
  return '<svg class="pic" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + num + (body ? ", " + body : "") + ". Wind " + w + ", " + n.cond + (air ? ". Air " + air.deg + " degrees" : "") + (q ? ". Water " + q.deg + " degrees, " + words : "") + (hood ? ". " + hood : "") + '."><path d="' + wave + '" fill="#4b7497"/><path d="' + swellPath(W, y(lo), H, 2, 190, 3.4) + '" fill="#144876"/><path d="M0 ' + H + "V" + (sand + 3) + "H" + W + "V" + H + 'Z" fill="#144876"/>' + flag +
    '<clipPath id="' + id + '"><path d="' + wave + '"/></clipPath>' + at + lumina(p, DRY, k) + '</g><g clip-path="url(#' + id + ')">' + at + lumina(p, WET, k) + "</g></g>" +
    (flat ? "" : '<path d="M' + (bx + 6) + " " + top.toFixed(1) + "H" + bx + "V" + y(lo).toFixed(1) + "H" + (bx + 6) + '" fill="none" stroke="#fff" stroke-width="3.5"/><path d="M150 ' + (by + bh / 2).toFixed(1) + "L" + bx + " " + mid.toFixed(1) + '" stroke="#fff" stroke-width="3.5"/>') +
    '<rect x="0" y="' + by.toFixed(1) + '" width="158" height="' + bh + '" fill="#fff"/>' +
    T(9, by + 32, Math.min(27, 140 / (num.length * .52)), "#144876", num) + lines.map(function (q, i) { return T(9, by + 51 + i * 16, Math.min(14, 140 / (q.length * .62)), "#144876", q); }).join("") + (air ? T(9, q ? H - 28 : H - 9, 15, "#fff", "Air " + air.deg + "\u00b0") : "") + (q ? T(9, H - 9, 15, "#fff", "Water " + q.deg + "\u00b0") + (hood ? T(W - 9, H - 28, 13.5, "#fff", hood, "end") : "") + T(W - 9, air && !hood ? H - 18 : H - 9, Math.min(13.5, 225 / (words.length * .54)), "#fff", words, "end", 600) : "") + "</svg>";
}
var API = {past:past, curve:curve, ROSE:ROSE, DRY:DRY, outfit:outfit, marker:marker, hourPicture:hourPicture, lumina:lumina, picture:picture, versus:versus, part:part, DIRS:DIRS, feet:feet, longDate:longDate, board:board, nextUp:nextUp, when:when, best:best, story:story, onBody:onBody, et:et, clock:clock, cap:cap, title:title, cond:cond, now:now, swellPath:swellPath, LIMIT:LIMIT, HUE:HUE};
if (typeof module !== "undefined" && module.exports) module.exports = API; else root.View = API;
})(this);
