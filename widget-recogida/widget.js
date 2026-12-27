// Vuelo a recoger: a qué hora aterriza, cuánto falta y si va en hora. Posición en directo de adsb.lol (copia: adsb.fi) y ruta de adsbdb.
const settingsOf = ctx => ctx.settings ?? Object.fromEntries(Object.entries(widget.settings).map(([key, s]) => [key, s.default]));
const MIN = 60000, HOUR = 3600000, LOL = "https://api.adsb.lol/v2/", FI = "https://opendata.adsb.fi/api/v2/", DB = "https://api.adsbdb.com/v0/callsign/";
const MAD = { code: "MAD", city: "Madrid", lat: 40.4719, lon: -3.5626 };   // with no flight yet: an example, a plane about to land at Madrid-Barajas
const AIRLINES = { IB: "IBE", I2: "IBS", YW: "ANE", NT: "IBB", UX: "AEA", VY: "VLG", V7: "VOE", PM: "CNF", FR: "RYR", RK: "RUK", U2: "EZY", EC: "EJU", DS: "EZS",
  BA: "BAW", VS: "VIR", LS: "EXS", AF: "AFR", TO: "TVF", KL: "KLM", HV: "TRA", LH: "DLH", EW: "EWG", LX: "SWR", OS: "AUA", SN: "BEL", AZ: "ITY", TP: "TAP", EI: "EIN",
  W6: "WZZ", LO: "LOT", SK: "SAS", AY: "FIN", DY: "NOZ", D8: "NSZ", TK: "THY", PC: "PGT", AA: "AAL", DL: "DAL", UA: "UAL", B6: "JBU", AC: "ACA", AM: "AMX", AV: "AVA",
  LA: "LAN", JJ: "TAM", AR: "ARG", CM: "CMP", EK: "UAE", QR: "QTR", EY: "ETD", AT: "RAM", MS: "MSR", SQ: "SIA", CX: "CPA", NH: "ANA", JL: "JAL", KE: "KAL", CA: "CCA",
  QF: "QFA", AI: "AIC", PU: "PUE", E9: "EVE", EB: "PLM", SU: "AFL", A3: "AEE", OA: "OAL", "2W": "WLF", "4Y": "OCN", WK: "EDW", X3: "TUI", BY: "TOM" };

// from parts.js, as it is
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const system = ({ ground = { light: "#FFFFFF", dark: "#1F1F1F" }, well = { light: "#F4F4F4", dark: "#2C2C2C" }, ink = { light: "#1A1A1A", dark: "#EFEFEF" }, gray = { light: "#1A1A1AB3", dark: "#EFEFEFB3" }, accent = ink, muted = { light: "#1A1A1A9E", dark: "#EFEFEF8C" } } = {}) => {
  const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: ink, lineLimit: 1, ...o }), pill = (label, color, { icon, font = 15, ...o }) => HStack({ spacing: 6, clip: "capsule", ...o }, icon ? Icon(icon, { font: 17, weight: "semibold", color }) : null, t(label, font, "semibold", { color, padding: { trailing: icon ? 4 : 0 } }));
  return { ground, well, ink, gray, accent, muted, t, second: (s, font = 15, o = {}) => t(s, font, "regular", { color: gray, ...o }),
    main: (label, action, args, o) => Button({ action, args, hidden: o?.hidden }, pill(label, ground, { height: 40, padding: { horizontal: 16 }, background: ink, ...o, hidden: undefined })),
    quiet: (label, action, args, o) => Button({ action, args, hidden: o?.hidden }, pill(label, ink, { height: 32, padding: { horizontal: 12 }, border: { color: { color: ink, opacity: 0.2 }, width: 1 }, ...o, hidden: undefined })),
    round: (icon, label, action, args, o) => Button({ action, args, hidden: o?.hidden }, Icon(icon, { label, font: 17, color: gray, width: 32, height: 32, ...o, hidden: undefined })),
    tile: (name, o = {}) => Icon(name, { font: 20, color: accent, width: 36, height: 36, background: well, cornerRadius: 12, ...o }),
    hero: (label, value, font = 34, o = {}) => VStack({ align: "leading", spacing: 2 }, t(label, 15, "regular", { color: gray }), t(value, font, "bold", { contentTransition: "numericText", accentable: true, ...o })),
    pair: (title, line, font = 15, o = {}) => VStack({ align: "leading", spacing: font > 13 ? 6 : 4, maxWidth: "infinity", frameAlign: "leading" }, t(title, font, "semibold", o), line ? t(line, font, "regular", { color: gray, ...o }) : null),
    chip: (value, font = 15, o = {}) => t(value, font, "bold", { color: ground, background: accent, cornerRadius: 10, height: 36, padding: { horizontal: 8 }, ...o }),
    box: (o, ...kids) => VStack({ align: "leading", spacing: 6, padding: 12, background: well, cornerRadius: 16, ...o }, kids),
    root: { containerBackground: { linear: [ground, ground] }, tint: accent, color: ink, lineGap: 3, padding: 4, ...FULL } }; };
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };

// The arrivals board: amber figures on black, the state as a colored word, the route as a line with the plane on it
const INK = "#F4F1E8", AMBER = "#FFB020", GREEN = "#3DDC84", RED = "#FF7A6B", TRACK = "#F4F1E82E";
const S = system({ ground: "#0C0D10", well: "#F4F1E81F", ink: INK, gray: "#F4F1E8B3", accent: AMBER, muted: "#F4F1E88C" }), { t, gray, muted } = S, ROOT = { ...S.root, design: "rounded" };
const LEFT = { maxWidth: "infinity", frameAlign: "leading" };

// Geometry on the sphere, in km and degrees
const R = 6371, rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
const km = (a, b) => 2 * R * Math.asin(Math.min(1, Math.sqrt(Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2)));
const bearing = (a, b) => (deg(Math.atan2(Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat)), Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon)))) + 360) % 360;
const along = (a, b, f) => { const d = km(a, b) / R; if (d < 1e-6) return a; const A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d), [p1, l1, p2, l2] = [a.lat, a.lon, b.lat, b.lon].map(rad);
  const x = A * Math.cos(p1) * Math.cos(l1) + B * Math.cos(p2) * Math.cos(l2), y = A * Math.cos(p1) * Math.sin(l1) + B * Math.cos(p2) * Math.sin(l2), z = A * Math.sin(p1) + B * Math.sin(p2);
  return { lat: deg(Math.atan2(z, Math.hypot(x, y))), lon: deg(Math.atan2(y, x)) }; };
// minutes to landing, as the web app does: cruise speed while far, plus the approach
const etaMin = (left, kt) => left / ((left > 150 ? Math.max(kt, 430) : Math.max(kt, 120)) * 1.852) * 60 + Math.min(12, left / 25);
// 0: on the route and heading to it; 1 or more: not this flight (or the route is stale)
const fit = (a, r) => { const P = { lat: a.lat, lon: a.lon }, L = km(r.from, r.to), dO = km(r.from, P), dD = km(P, r.to);
  if (a.alt_baro === "ground") return dO < 15 ? 0.5 : dD < 15 ? 0.6 : 9;
  const turn = Math.abs(((a.track ?? bearing(P, r.to)) - bearing(P, r.to) + 540) % 360 - 180);
  return 4 * (dO + dD - L) / Math.max(L, 300) + (dO > 60 && dD > 100 && turn > 100 ? 9 : turn / 400); };

// "UX6097", "ux 6097", "AEA27FA", and a planned arrival after it: "UX6097 19:30", "FR1234 7:45 pm"
const parse = raw => {
  const m = String(raw ?? "").toUpperCase().trim().match(/^([A-Z]{3}|[A-Z0-9]{2})\s?(\d[0-9A-Z]{0,4})\b\s*(.*)$/);
  if (!m || !/[A-Z]/.test(m[1])) return null;
  const icao = m[1].length === 3 ? m[1] : AIRLINES[m[1]], tm = m[3].match(/^(\d{1,2})(?:[:.H](\d{2}))?\s*(?:([AP])\.?\s?M\.?)?$/);
  let at = null;
  if (tm && +tm[1] < (tm[3] ? 13 : 24) && +(tm[2] ?? 0) < 60) at = (+tm[1] % (tm[3] ? 12 : 24) + (tm[3] === "P" ? 12 : 0)) * 60 + +(tm[2] ?? 0);
  return { code: m[1] + m[2], icao, at, cs: icao ? [icao + m[2], /^\d{1,3}$/.test(m[2]) ? icao + m[2].padStart(4, "0") : null].filter(Boolean) : [] };
};
// the planned arrival as a moment: the day nearest to what we know, else the next one that is not long past
const schedAt = (mins, now, near) => { const d = new Date(now), b = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, mins).getTime(), all = [b - 864e5, b, b + 864e5];
  return near ? all.sort((x, y) => Math.abs(x - near) - Math.abs(y - near))[0] : all.find(x => x > now - 4 * HOUR); };

const get = async (url, name) => { const r = await fetch(url); if (!r.ok) throw new Error("HTTP " + r.status + " for " + name + ": " + (await r.text()).slice(0, 200)); return r.json(); };
const live = async path => { try { return (await get(LOL + path, "adsb.lol " + path.split("/")[0])).ac ?? []; }
  catch (e) { return (await get(FI + path.replace(/^point\/([^/]+)\/([^/]+)\/(\d+)$/, "lat/$1/lon/$2/dist/$3"), "adsb.fi " + path.split("/")[0])).ac ?? []; } };
const place = a => a && { code: a.iata_code || a.icao_code, city: a.municipality || a.name, lat: a.latitude, lon: a.longitude };
const routeOf = async cs => { const r = await fetch(DB + encodeURIComponent(cs)); if (r.status === 404) return null;
  if (!r.ok) throw new Error("HTTP " + r.status + " for adsbdb route: " + (await r.text()).slice(0, 200));
  const fr = (await r.json())?.response?.flightroute; return fr?.origin && fr?.destination ? { cs: fr.callsign_icao ?? null, air: fr.airline?.name ?? null, from: place(fr.origin), to: place(fr.destination) } : null; };
// Many airlines fly under another call sign (UX6097 as AEA27FA): look along the route for one of theirs that adsbdb puts on the same route
const scan = async (icao, r) => {
  const L = km(r.from, r.to), n = Math.max(2, Math.min(4, Math.ceil(L / 700) + 1)), nm = Math.min(250, Math.round(L / (n - 1) / 2 / 1.852 * 1.2 + 20));
  const lists = await Promise.all(Array.from({ length: n }, (_, i) => along(r.to, r.from, i / (n - 1))).map(p => live("point/" + p.lat.toFixed(2) + "/" + p.lon.toFixed(2) + "/" + nm)));
  const pool = new Map(); for (const a of lists.flat()) { const c = (a.flight ?? "").trim(); if (c.startsWith(icao) && /[A-Z]/.test(c.slice(3)) && a.lat != null && fit(a, r) < 1) pool.set(a.hex, a); }
  const cands = [...pool.values()].sort((x, y) => fit(x, r) - fit(y, r)).slice(0, 4), routes = await Promise.all(cands.map(a => routeOf(a.flight.trim()).catch(() => null)));
  return cands.find((a, i) => routes[i]?.from?.code === r.from.code && routes[i]?.to?.code === r.to.code) ?? null;
};
// what one sighting tells: where it is, when it lands, or that it has landed
const track = (s, a, now) => {
  const r = s.route ?? {}, f = s.fix;
  if (a) {
    const P = { lat: a.lat, lon: a.lon }, ground = a.alt_baro === "ground", left = r.to ? km(P, r.to) : null, odd = !!(r.from && r.to && fit(a, r) >= 1), t = Math.round(now - (a.seen_pos ?? a.seen ?? 0) * 1000);
    s.fix = { t, lat: P.lat, lon: P.lon, alt: ground ? 0 : a.alt_baro, gs: Math.round(a.gs ?? 0), vr: a.baro_rate ?? a.geom_rate ?? 0, ground, left: left == null ? null : Math.round(left), home: !!r.from && km(P, r.from) < 15, cs: (a.flight ?? "").trim(), type: a.t ?? null, reg: a.r ?? null };
    s.odd = odd; s.prog = r.from && left != null ? km(r.from, P) / (km(r.from, P) + left) : null;
    if (ground && left != null && left < 15) { s.landed = s.landed ?? (s.eta && s.eta < now ? s.eta : now); s.eta = null; }
    else if (!ground && left != null && !odd) { s.eta = Math.round(t + etaMin(left, a.gs ?? 0) * MIN); s.landed = null; s.up = true; }
    else s.eta = null;
  } else if (f && !s.landed && !f.ground && f.left != null && f.left < 40 && f.alt < 9000 && now - f.t > 6 * MIN) { s.landed = Math.min(s.eta ?? f.t, now); s.eta = null; s.prog = 1; }
  s.at = now;
};

// What to draw, from the state and the clock
const see = ctx => {
  const s = ctx.state, now = ctx.now, raw = String(settingsOf(ctx).flightNumber ?? "").trim(), f = parse(raw), x = s.fix, r = s.route ?? {};
  const m = { s, x, now, ex: !raw, code: f?.code ?? (raw ? "" : x?.cs ?? ""), air: r.air ?? null, from: r.from ?? null, to: r.to ?? null, prog: s.prog };
  const at = near => f?.at != null ? schedAt(f.at, now, near) : null;
  if (raw && !f) return { ...m, kind: "bad", prog: null };
  if (!s.at) return { ...m, kind: "load", prog: null };
  if (!raw && !x) return { ...m, kind: "none", prog: null };
  if (s.landed && now - s.landed < 8 * HOUR) { const a = at(s.landed); return { ...m, kind: "landed", time: s.up ? s.landed : null, at: a, late: a && s.up ? Math.round((s.landed - a) / MIN) : null, prog: m.from ? 1 : null }; }
  if (s.eta && now - s.eta < 2 * HOUR) { const a = at(s.eta), p = s.prog ?? 0, k = Math.min(1, Math.max(0, (now - x.t) / Math.max(MIN, s.eta - x.t)));
    return { ...m, kind: "air", time: s.eta, at: a, late: a ? Math.round((s.eta - a) / MIN) : null, prog: s.prog == null ? null : p + (1 - p) * k, lost: now - x.t > 15 * MIN }; }
  const fresh = x && now - x.t < 30 * MIN, a = at();
  if (fresh && !x.ground) return { ...m, kind: "fly", prog: null };   // in the air, but not on a route that we know
  const home = !!(fresh && x.ground && x.home && m.from && m.to), soon = home ? now + 10 * MIN + etaMin(km(m.from, m.to), 430) * MIN : null;
  return { ...m, kind: home ? "ground" : "wait", time: a, at: a, late: soon && a && soon > a + 5 * MIN ? Math.round((soon - a) / MIN) : null, soon, prog: m.from ? 0 : null };
};
const WORDS = { load: "Buscando…", bad: "No es un vuelo", none: "Sin vuelo", wait: "Aún sin señal", ground: "Sin despegar", landed: "Ha aterrizado", fly: "En el aire", air: "En el aire" };
const dur = n => n < 60 ? n + " min" : Math.floor(n / 60) + " h" + (n % 60 ? " " + (n % 60) + " min" : "");
const verdict = m => m.kind === "ground" && m.at ? (m.late ? { t: "Llegará tarde", c: AMBER } : { t: "Aún a tiempo", c: GREEN })
  : m.late == null || (m.kind !== "air" && m.kind !== "landed") ? null : Math.abs(m.late) <= 5 ? { t: "En hora", c: GREEN } : m.late < 0 ? { t: dur(-m.late) + " antes", c: GREEN } : { t: dur(m.late) + " tarde", c: m.late >= 15 ? RED : AMBER };
const label = m => m.kind === "air" ? "Llegada estimada" : m.kind === "landed" && m.time ? "Aterrizó a las" : m.time ? "Llegada prevista" : "Estado";
const phase = x => x.vr < -400 ? "Descendiendo" : x.vr > 400 ? "Subiendo" : x.alt > 20000 ? "En crucero" : "En vuelo";
const statusText = (m, short) => { const c = p => p ? (short ? p.code : p.city) : "";
  return ({ air: "Aterrizando ahora", landed: m.to ? "En " + c(m.to) : "En tierra", ground: (m.x?.gs > 3 ? "Rodando en " : "En tierra en ") + c(m.from),
    wait: m.time ? "Aún sin señal" : m.from ? "Sale de " + c(m.from) : "Sin datos del vuelo", fly: m.x ? phase(m.x) : "En el aire", bad: short ? "Ej.: UX6097" : "Ej.: UX6097 o IB716", none: short ? "Ninguno cerca" : "Ninguno llegando a Madrid", load: "Un momento" })[m.kind]; };
const NF = new Map(), num = (ctx, n) => { if (!NF.has(ctx.locale)) NF.set(ctx.locale, new Intl.NumberFormat(ctx.locale, { maximumFractionDigits: 0 })); return NF.get(ctx.locale).format(n); };
const unitsOf = ctx => ctx.units?.system === "metric"
  ? { alt: ft => num(ctx, Math.round(ft * 0.3048 / 50) * 50) + " m", spd: kt => num(ctx, Math.round(kt * 1.852 / 10) * 10) + " km/h", dist: k => num(ctx, Math.round(k)) + " km" }
  : { alt: ft => num(ctx, Math.round(ft / 100) * 100) + " ft", spd: kt => num(ctx, Math.round(kt * 1.15078 / 10) * 10) + " mph", dist: k => num(ctx, Math.round(k * 0.621371)) + " mi" };
const clock = (ctx, ms) => { const h12 = ctx.units?.hours === 12, p = formatOf(ctx.locale, { hour: h12 ? "numeric" : "2-digit", minute: "2-digit", hour12: h12, timeZone: ctx.timeZone }).formatToParts(ms);
  return { all: p.map(q => q.value).join(""), hm: p.filter(q => q.type !== "dayPeriod").map(q => q.value).join("").trim(), ap: p.find(q => q.type === "dayPeriod")?.value }; };
const hm = (ctx, ms) => clock(ctx, ms).all;

// PARTS
// the time as the board shows it, in amber; small writes it in 1 piece
const hero = (ctx, m, font, h, words) => { if (!m.time) return t(WORDS[m.kind], words, "bold", { height: h, minScale: 0.8, accentable: true, ...LEFT });
  const c = clock(ctx, m.time), o = { color: AMBER, accentable: true, contentTransition: "numericText" };
  return font < 34 ? t(c.all, font, "bold", { ...o, height: h, minScale: 0.75, ...LEFT })
    : HStack({ spacing: 6, align: "baseline", height: h }, t(c.hm, font, "bold", { ...o, fixedSize: true }), c.ap ? t(c.ap, 15, "semibold", { color: gray, fixedSize: true }) : null); };
const head = (m, wide) => HStack({ spacing: 6, height: 20, ...LEFT, padding: { trailing: wide ? 36 : 0 } },
  Icon(m.kind === "landed" ? "airplane-landing" : "airplane-in-flight", { font: 17, color: AMBER, label: m.kind === "landed" ? "Aterrizado" : "Vuelo" }), t(m.code || "Vuelo", 15, "semibold", { minScale: 0.87 }),
  wide && m.air ? t(m.air, 15, "regular", { color: gray, minScale: 0.87 }) : null);
const status = (m, font, short) => m.kind === "air" && m.now < m.time
  ? HStack({ spacing: 4, ...LEFT }, t(font < 17 ? "Faltan" : "Aterriza en", font, "regular", { color: gray, fixedSize: true }), Text({ timerInterval: [m.x.t, m.time], countsDown: true }, { font, weight: "semibold", color: INK, monospacedDigit: true, lineLimit: 1, minScale: 0.8 }))
  : m.kind === "landed" && m.time && !short ? HStack({ spacing: 4, ...LEFT }, t("Aterrizó hace", font, "regular", { color: gray, fixedSize: true }), Text({ date: m.time, style: "relative" }, { font, weight: "semibold", color: INK, lineLimit: 1, minScale: 0.8 }))
  : t(statusText(m, short), font, "regular", { color: gray, minScale: 0.8, ...LEFT });
const line2 = (m, font, short, o = {}) => { const v = verdict(m), quiet = ["bad", "load", "none"].includes(m.kind);
  const s = v?.t ?? (quiet ? "" : m.ex ? "Ejemplo" : short ? (m.from && m.to ? m.from.code + " → " + m.to.code : "") : m.kind === "fly" ? "Sin hora estimada" : m.at ? "Por confirmar" : "Sin hora prevista");
  return t(s || "·", font, "semibold", { color: v?.c ?? muted, hidden: !s, minScale: 0.8, ...o }); };
const onRoute = m => !!(m.from && m.to && m.kind !== "fly");
const route = (m, W, u) => {
  if (!onRoute(m)) return t(m.kind === "fly" && m.from ? "Ruta sin confirmar" : m.to && m.x?.left != null ? "A " + u.dist(m.x.left) + " de " + m.to.city : "Ruta desconocida", 15, "regular", { color: gray, height: 20, hidden: ["bad", "load", "none"].includes(m.kind), ...LEFT });
  const w = W - 96, p = Math.min(1, Math.max(0, m.prog ?? 0)), x0 = Math.round(p * (w - 20)), a = x0 - 4, b = w - x0 - 24;   // the line stops short of the plane
  return HStack({ spacing: 8, height: 20, ...LEFT }, t(m.from.code, 15, "bold", { width: 40 }),
    ZStack({ align: "leading", width: w, height: 20 }, Capsule({ fill: AMBER, width: Math.max(4, a), height: 4, hidden: a < 4 }), Capsule({ fill: TRACK, width: Math.max(4, b), height: 4, offset: { x: x0 + 24 }, hidden: b < 4 }),
      Icon("airplane", { font: 17, color: AMBER, style: "fill", rotation: 90, width: 20, height: 20, offset: { x: x0 }, label: "Avión al " + Math.round(p * 100) + " % del trayecto" })),
    t(m.to.code, 15, "bold", { width: 40, textAlign: "trailing", frameAlign: "trailing" })); };
const cities = (m, W) => HStack({ ...LEFT, padding: { top: 10 }, hidden: !onRoute(m) }, t(m.from?.city ?? "·", 13, "regular", { color: gray, maxWidth: W / 2 - 8, frameAlign: "leading" }),
  Spacer(), t(m.to?.city ?? "·", 13, "regular", { color: gray, maxWidth: W / 2 - 8, frameAlign: "trailing", textAlign: "trailing" }));
// the route as an arc, flown part in amber, the plane where it is now
const arc = (m, W, H) => {
  const p = Math.min(1, Math.max(0, m.prog ?? 0)), C = [[0.04, 0.84], [0.5, -0.24], [0.96, 0.84]], at = v => [0, 1].map(i => (1 - v) ** 2 * C[0][i] + 2 * (1 - v) * v * C[1][i] + v * v * C[2][i]);
  const pts = Array.from({ length: 33 }, (_, i) => at(i / 32)), len = [0];
  for (let i = 1; i < 33; i++) len.push(len[i - 1] + Math.hypot((pts[i][0] - pts[i - 1][0]) * W, (pts[i][1] - pts[i - 1][1]) * H));
  const i = Math.min(32, Math.max(1, len.findIndex(l => l >= p * len[32] - 1e-9))), [x, y] = pts[i], [x0, y0] = pts[i - 1], d = [["M", ...C[0]], ["Q", ...C[1], ...C[2]]], g = 20 / len[32];
  const end = (pl, align) => VStack({ align, spacing: 8 }, t(pl.code, 15, "bold"), t(pl.city, 13, "regular", { color: gray, maxWidth: W / 2 - 8, frameAlign: align, textAlign: align }));
  return VStack({ align: "leading", spacing: 8, ...LEFT },
    ZStack({ align: "topLeading", width: W, height: H },   // both lines stop short of the plane
      Path({ d, stroke: TRACK, lineWidth: 3, lineCap: "round", dash: [1, 7], trim: [Math.min(1, p + g), 1], width: W, height: H, hidden: p + g >= 1 }),
      Path({ d, stroke: AMBER, lineWidth: 3, lineCap: "round", trim: [0, Math.max(0, p - g)], width: W, height: H, hidden: p - g <= 0 }),
      Icon("airplane", { font: 28, color: AMBER, style: "fill", width: 32, height: 32, rotation: Math.round(deg(Math.atan2((y - y0) * H, (x - x0) * W)) + 90), offset: { x: Math.round(x * W - 16), y: Math.round(y * H - 16) }, label: "Avión al " + Math.round(p * 100) + " % del trayecto" })),
    HStack({ ...LEFT }, end(m.from, "leading"), Spacer(), end(m.to, "trailing")));
};
const facts = (ctx, m, u) => {
  const x = m.x, rows = [], land = m.kind === "air" || m.kind === "landed" ? m.time : m.at;
  if ((m.kind === "air" || m.kind === "fly") && x) rows.push([x.vr < -400 ? "arrow-down-right" : x.vr > 400 ? "arrow-up-right" : "arrow-right", m.lost ? "Sin señal desde las " + hm(ctx, x.t) : m.kind === "fly" ? "Altura y velocidad" : phase(x), u.alt(x.alt) + " · " + u.spd(x.gs)]);
  if (m.kind === "landed" && x && m.now - x.t < 20 * MIN) rows.push(["airplane-taxiing", x.gs > 3 ? "Rodando hacia la puerta" : "Ya se ha parado", "Visto a las " + hm(ctx, x.t)]);
  if (m.kind === "ground" && m.soon) rows.push(["airplane-taxiing", "Como pronto llega a las " + hm(ctx, m.soon), "Si despega en unos 10 min"]);
  if (!["bad", "load", "none"].includes(m.kind)) rows.push(["person-simple-walk", land ? "Pasajeros fuera desde ~" + hm(ctx, land + 15 * MIN) : "Pasajeros fuera", land ? "Suelen tardar de 15 a 40 min" : "De 15 a 40 min tras aterrizar"]);
  if (x?.type || x?.reg) rows.push(["airplane-tilt", x.type ? "Avión " + x.type : "Matrícula " + x.reg, [x.type && x.reg ? "Matrícula " + x.reg : null, x.cs && x.cs !== m.code ? "Indicativo " + x.cs : null].filter(Boolean).join(" · ") || null]);
  return rows;
};
const fact = ([icon, a, b]) => HStack({ spacing: 12, ...LEFT }, Icon(icon, { font: 17, color: gray, width: 20 }), S.pair(a, b, 15));
const REFRESH = S.round("arrow-clockwise", "Actualizar", "refresh", undefined, { frameAlign: "topTrailing" });

widget = {
  layout: 2,
  settings: { flightNumber: { title: "Número de vuelo", type: "text", default: "", reload: true } },
  perSettings: ["route", "fix", "eta", "landed", "up", "alias", "scanAt", "dbAt", "at", "prog", "odd"],
  initialState: { route: null, fix: null, eta: null, landed: null, up: false, alias: null, scanAt: 0, dbAt: 0, at: 0, prog: null, odd: false },
  refreshMinutes: 10,
  async load(ctx) {
    const s = ctx.state, now = ctx.now, raw = String(settingsOf(ctx).flightNumber ?? "").trim(), f = parse(raw);
    if ((s.landed || s.fix) && now - Math.max(s.landed ?? 0, s.fix?.t ?? 0) > 8 * HOUR) Object.assign(s, { fix: null, eta: null, landed: null, up: false, alias: null, prog: null, odd: false });
    if (!raw) {   // the example: of the planes coming down to Madrid, the farthest, so that its countdown runs longest
      const near = (await live("point/40.47/-3.56/60")).filter(a => /^[A-Z]{3}\d/.test((a.flight ?? "").trim()) && typeof a.alt_baro === "number" && a.alt_baro < 15000 && (a.baro_rate ?? a.geom_rate ?? 0) < -200 && a.lat != null && km(a, MAD) < 110).sort((x, y) => km(y, MAD) - km(x, MAD));
      let pick = null, route = null;
      for (const a of near.slice(0, 3)) { const cs = a.flight.trim(), r = s.route?.cs === cs ? s.route : await routeOf(cs).catch(() => null);
        if (r?.from && r.to?.code === "MAD" && fit(a, r) < 1) { pick = a; route = r; break; } }
      s.route = route ?? { cs: null, air: null, from: null, to: MAD }; track(s, pick ?? near[0] ?? null, now); return;
    }
    if (!f) return;
    if (!s.route && (!s.dbAt || now - s.dbAt > 3 * HOUR)) { try { s.route = await routeOf(f.code); s.dbAt = now; } catch (e) { s.route = null; } }
    const names = [...new Set([s.alias, s.route?.cs, ...f.cs].filter(Boolean))], r = s.route?.from ? s.route : null;
    const list = names.length ? (await live("callsign/" + names.join(","))).filter(a => a.lat != null) : [];
    let a = r ? list.sort((x, y) => fit(x, r) - fit(y, r))[0] : list[0];
    if (!a && r && f.icao && !s.landed && now - s.scanAt > 30 * MIN) { s.scanAt = now; a = await scan(f.icao, r); if (a) s.alias = a.flight.trim(); }
    track(s, a ?? null, now);
  },
  render(ctx) {
    const m = see(ctx), f = ctx.family, W = ctx.width - 40, u = unitsOf(ctx), pair = (font, short) => [status(m, font, short), line2(m, font, short, LEFT)];
    if (f === "small") return VStack({ ...ROOT, align: "leading", spacing: 0 }, head(m, false), Spacer({ minLength: 4 }), hero(ctx, m, 28, 36, 17), Spacer({ minLength: 4 }), VStack({ align: "leading", spacing: 8, ...LEFT }, pair(15, true)));
    if (f === "medium") return ZStack({ ...ROOT, align: "topTrailing" }, VStack({ align: "leading", spacing: 0, ...FULL }, head(m, true), Spacer({ minLength: 6 }),
      HStack({ align: "bottom", spacing: 14, ...LEFT }, VStack({ align: "leading", spacing: 0, width: 150 }, t(label(m), 15, "regular", { color: gray, minScale: 0.87 }), hero(ctx, m, 34, 44, 20)),
        VStack({ align: "leading", spacing: 8, ...LEFT }, pair(15, true))), Spacer({ minLength: 8 }), route(m, W, u)), REFRESH);
    const top = [t(label(m), 15, "regular", { color: gray }), hero(ctx, m, 48, 58, WORDS[m.kind].length > 13 ? 20 : 28), HStack({ spacing: 8, ...LEFT, padding: { top: 10 } }, status(m, 17, false), Spacer({ minLength: 8 }), line2(m, 17, false, { fixedSize: true }))];
    const rows = facts(ctx, m, u).map(fact), list = (a, b) => VStack({ align: "leading", spacing: 12, ...LEFT }, rows.slice(a, b)), map = H => onRoute(m) ? arc(m, W, H) : [route(m, W, u), cities(m, W)];
    if (f === "extraWide") { const C = (W - 32) / 2;
      return ZStack({ ...ROOT, align: "topTrailing" }, VStack({ align: "leading", spacing: 0, ...FULL }, head(m, true), Spacer({ minLength: 10 }), HStack({ align: "top", spacing: 32, ...FULL },
        VStack({ align: "leading", spacing: 0, width: C, maxHeight: "infinity" }, top, Spacer({ minLength: 16 }), list(0, 2)),
        VStack({ align: "leading", spacing: 0, width: C, maxHeight: "infinity" }, onRoute(m) ? arc(m, C, 110) : [route(m, C, u), cities(m, C)], Spacer({ minLength: 16 }), list(2, 4)))), REFRESH); }
    const xl = f === "extraLarge";
    return ZStack({ ...ROOT, align: "topTrailing" }, VStack({ align: "leading", spacing: 0, ...FULL }, head(m, true), Spacer({ minLength: 10 }), top, Spacer({ minLength: 14 }),
      xl ? map(90) : [route(m, W, u), cities(m, W)], Spacer({ minLength: 14 }), list(0, xl ? 3 : 2)), REFRESH);
  },
  extraWide: ctx => widget.render(ctx),
  timeline(ctx) { const s = ctx.state, out = [];
    if (s.eta) { for (let k = 1; k <= 6; k++) out.push(ctx.now + k * 10 * MIN); out.push(s.eta + 1000); }
    if (s.landed) out.push(s.landed + 30 * MIN, s.landed + 8 * HOUR + MIN);
    return [...new Set(out)].filter(at => at > ctx.now).sort((a, b) => a - b).map(at => ({ at, state: {} })); },
  relevantNow(ctx) { const s = ctx.state, n = ctx.now; return !!(s.eta && s.eta - n < 90 * MIN && n - s.eta < 30 * MIN || s.landed && n - s.landed < 45 * MIN); },
  actions: { async refresh(ctx) { ctx.state.scanAt = 0; ctx.state.dbAt = 0; await widget.load(ctx); } },
  leftOut: { small: ["refresh"] },
  lockScreen: {
    circular: ctx => { const m = see(ctx); return VStack({ spacing: 1 }, Icon(m.kind === "landed" ? "airplane-landing" : "airplane-in-flight", { font: 17, label: m.kind === "landed" ? "Aterrizado" : "Vuelo" }), Text(m.time ? clock(ctx, m.time).hm : m.code || "Vuelo", { font: 13, weight: "semibold", lineLimit: 1, minScale: 0.6 })); },
    rectangular: ctx => { const m = see(ctx), v = verdict(m);
      return VStack({ align: "leading", spacing: 0, ...LEFT }, Text((m.code || "Vuelo") + (m.to ? " · " + m.to.code : ""), { font: 15, weight: "semibold", lineLimit: 1 }),
        Text(m.kind === "air" ? "Llega " + hm(ctx, m.time) + (v ? " · " + v.t : "") : m.kind === "landed" ? (m.time ? "Aterrizó " + hm(ctx, m.time) : "Ha aterrizado") + (v ? " · " + v.t : "") : m.time ? "Prevista " + hm(ctx, m.time) : WORDS[m.kind], { font: 15, lineLimit: 1, minScale: 0.6 }),
        m.kind === "air" && m.prog != null ? Progress({ value: m.prog, total: 1 }) : Text(statusText(m, true), { font: 15, color: "secondary", lineLimit: 1, minScale: 0.6 })); },
    inline: ctx => { const m = see(ctx); return Text(m.kind === "bad" ? "Vuelo no válido" : (m.code || "Vuelo") + " " + (m.kind === "air" ? "llega " + hm(ctx, m.time) : m.kind === "landed" ? "en tierra" : m.time ? "prevista " + hm(ctx, m.time) : WORDS[m.kind].toLowerCase())); },
  },
};
