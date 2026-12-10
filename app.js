// Gewinnspiel-Assistent – alles läuft auf dem Gerät (localStorage "gs.v1"). Bei Änderungen APP_VERSION und VERSION in sw.js erhöhen.
"use strict";
const APP_VERSION = "1.0";
const KEY = "gs.v1";
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const heute = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const fmtEuro = (v) => v == null ? "" : Math.round(v).toLocaleString("de-DE") + " €";
const fmtDat = (s) => { if (!s) return ""; const [y, m, d] = s.split("-"); return `${d}.${m}.${y}`; };
const tageBis = (s) => s ? Math.round((new Date(s + "T23:59:59") - new Date()) / 864e5) : null;

const DEF = {
  profil: { anrede: "Herr", vorname: "", nachname: "", email: "", strasse: "", hausnr: "", plz: "", ort: "", land: "Deutschland", telefon: "", geb: "", plus: false },
  filter: { q: "", min: 0, sort: "wert", werbung: true, newsletter: false, registrierung: false, app: false, kauf: false, ohnewert: true, neu: false },
  teil: {},        // id -> {titel, link, wert, ende, taeglich, erst, tage:[...], gewonnen}
  weg: {},         // ausgeblendet: id -> Datum
  eigene: [],      // selbst hinzugefügte Gewinnspiele
  seen: [],        // bekannte IDs (für "neu")
  pending: null,   // {id, t, daily}
};
let S = load();
let DATA = { gewinnspiele: [] };
let NEU = new Set();
let FILL = "";       // Quelltext Lesezeichen
let shown = 40;

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY)) || {};
    return { ...DEF, ...s, profil: { ...DEF.profil, ...(s.profil || {}) }, filter: { ...DEF.filter, ...(s.filter || {}) } };
  } catch { return structuredClone(DEF); }
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { toast("Speichern nicht möglich"); } }
function toast(t) { const el = $("#toast"); el.textContent = t; el.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove("show"), 2200); }

// ---------- Daten ----------
async function laden(manuell) {
  const btn = $("#refresh"); btn.classList.add("spin");
  try {
    const r = await fetch("data/gewinnspiele.json?t=" + Date.now(), { cache: "no-store" });
    if (!r.ok) throw new Error(r.status);
    DATA = await r.json();
    const ids = DATA.gewinnspiele.map((g) => g.id);
    if (S.seen.length) { const alt = new Set(S.seen); NEU = new Set(ids.filter((i) => !alt.has(i))); }
    S.seen = ids; save();
    if (manuell) toast(`${DATA.anzahl} Gewinnspiele geladen`);
  } catch (e) {
    toast("Keine Verbindung – zeige gespeicherte Daten");
  } finally { btn.classList.remove("spin"); }
  renderAll();
}

function alle() {
  const eig = S.eigene.map((g) => ({ ...g, quelle: "Eigene", flags: { taeglich: g.taeglich } }));
  return [...eig, ...DATA.gewinnspiele];
}

function gefiltert() {
  const f = S.filter, h = heute();
  const q = f.q.trim().toLowerCase();
  let l = alle().filter((g) => {
    if (S.teil[g.id] || S.weg[g.id]) return false;
    if (g.ende && g.ende < h) return false;
    const fl = g.flags || {};
    if (f.werbung && fl.werbung) return false;
    if (f.newsletter && fl.newsletter) return false;
    if (f.registrierung && fl.registrierung) return false;
    if (f.app && fl.app) return false;
    if (f.kauf && fl.kauf) return false;
    if (g.wert == null ? !f.ohnewert : g.wert < f.min) return false;
    if (f.neu && !NEU.has(g.id)) return false;
    if (q && !`${g.titel} ${g.gewinn} ${g.anbieter}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const by = {
    wert: (a, b) => (b.wert ?? -1) - (a.wert ?? -1),
    ende: (a, b) => (a.ende || "9999") < (b.ende || "9999") ? -1 : 1,
    neu: (a, b) => (NEU.has(b.id) - NEU.has(a.id)) || ((b.neu_seit || "") > (a.neu_seit || "") ? 1 : -1),
  };
  return l.sort(by[f.sort] || by.wert);
}

// ---------- Darstellung ----------
function chips(g) {
  const fl = g.flags || {}, c = [];
  if (NEU.has(g.id)) c.push(`<span class="chip new">NEU</span>`);
  const t = tageBis(g.ende);
  if (t != null && t <= 2) c.push(`<span class="chip bad">${t <= 0 ? "endet heute" : t === 1 ? "endet morgen" : "noch 2 Tage"}</span>`);
  if (fl.taeglich) c.push(`<span class="chip ok">täglich</span>`);
  if (fl.frage) c.push(`<span class="chip">Frage</span>`);
  if (fl.newsletter) c.push(`<span class="chip warn">Newsletter</span>`);
  if (fl.registrierung) c.push(`<span class="chip warn">Registrierung</span>`);
  if (fl.app) c.push(`<span class="chip warn">App</span>`);
  if (fl.kauf) c.push(`<span class="chip bad">Kauf</span>`);
  if (fl.social) c.push(`<span class="chip warn">Social Media</span>`);
  if (fl.werbung) c.push(`<span class="chip bad">Werbung/Adressdaten</span>`);
  return c.join("");
}

function karte(g) {
  const val = g.wert != null ? `<div class="val">${fmtEuro(g.wert)}<small>Wert</small></div>` : `<div class="val none">?<small>Wert</small></div>`;
  const sub = [g.anbieter && !g.titel.includes(g.anbieter) ? g.anbieter.replace(/ - Gewinnspiel$/, "") : "", g.ende ? "bis " + fmtDat(g.ende) : "ohne Enddatum", g.quelle]
    .filter(Boolean).map(esc).join(" · ");
  return `<div class="card gs" data-id="${esc(g.id)}">
    <div class="head">${val}<div><h3>${esc(g.titel)}</h3><div class="sub">${sub}</div></div></div>
    ${g.gewinn && g.gewinn !== g.titel ? `<div class="prize">${esc(g.gewinn)}</div>` : ""}
    ${g.teilnahme ? `<div class="how"><b>Teilnahme:</b> ${esc(g.teilnahme)}</div>` : ""}
    <div class="chips">${chips(g)}</div>
    <div class="actions">
      <button class="btn primary" data-act="go">Mitmachen ↗</button>
      <button class="btn icon" data-act="done" title="Schon teilgenommen" aria-label="Schon teilgenommen">✓</button>
      <button class="btn icon" data-act="hide" title="Ausblenden" aria-label="Ausblenden">✕</button>
    </div></div>`;
}

function renderList() {
  const l = gefiltert();
  const aktiv = ["werbung", "newsletter", "registrierung", "app", "kauf", "neu"].filter((k) => S.filter[k]).length + (S.filter.ohnewert ? 0 : 1);
  $("#fsum").textContent = "Filter" + (aktiv ? ` (${aktiv} aktiv)` : "");
  const st = DATA.stand ? new Date(DATA.stand) : null;
  $("#status").textContent = `${l.length} passende Gewinnspiele` + (NEU.size ? ` · ${NEU.size} neu` : "") +
    (st ? ` · Stand ${st.toLocaleDateString("de-DE")} ${st.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}` : "");
  $("#list").innerHTML = l.length
    ? l.slice(0, shown).map(karte).join("") + (l.length > shown ? `<button class="btn wide more-btn" id="more">Weitere ${Math.min(40, l.length - shown)} anzeigen</button>` : "")
    : `<div class="empty">Keine Gewinnspiele für diese Filter.<br>Filter lockern oder später aktualisieren.</div>`;
  $("#profile-hint").classList.toggle("hidden", !!(S.profil.vorname && S.profil.email));
}

function dailyList() {
  const h = heute();
  return Object.entries(S.teil).filter(([, t]) => t.taeglich && (!t.ende || t.ende >= h))
    .map(([id, t]) => ({ id, ...t, heute: (t.tage || []).includes(h) }))
    .sort((a, b) => a.heute - b.heute || (b.wert || 0) - (a.wert || 0));
}

function renderDaily() {
  const l = dailyList();
  const offen = l.filter((t) => !t.heute).length;
  const b = $("#badge-daily"); b.textContent = offen; b.classList.toggle("hidden", !offen);
  $("#daily").innerHTML = l.length ? l.map((t) => `<div class="card row-done" data-id="${esc(t.id)}">
      <div class="t"><b>${esc(t.titel)}</b><span>${t.heute ? "✓ heute erledigt" : "heute noch offen"} · ${(t.tage || []).length}× teilgenommen${t.ende ? " · bis " + fmtDat(t.ende) : ""}</span></div>
      ${t.heute ? `<button class="btn small" data-act="dgo">Öffnen</button>` : `<button class="btn small primary" data-act="dgo">Heute ↗</button>`}
    </div>`).join("")
    : `<div class="empty">Noch keine täglichen Gewinnspiele.<br>Sobald du bei einem mitmachst, das „täglich“ erlaubt, erscheint es hier.</div>`;
}

function renderDone() {
  const l = Object.entries(S.teil).map(([id, t]) => ({ id, ...t })).sort((a, b) => (b.letzt || b.erst || "") > (a.letzt || a.erst || "") ? 1 : -1);
  const m = heute().slice(0, 7);
  const anz = l.reduce((s, t) => s + Math.max(1, (t.tage || []).length), 0);
  const monat = l.reduce((s, t) => s + (t.tage || [t.erst]).filter((d) => d && d.startsWith(m)).length, 0);
  const won = l.filter((t) => t.gewonnen).length;
  $("#stats").innerHTML = `<div><b>${anz}</b><span>Teilnahmen</span></div><div><b>${monat}</b><span>diesen Monat</span></div><div><b>${won}</b><span>Gewinne 🏆</span></div>`;
  $("#done").innerHTML = l.length ? l.map((t) => `<div class="card row-done ${t.gewonnen ? "won" : ""}" data-id="${esc(t.id)}">
      <div class="t"><b>${t.gewonnen ? "🏆 " : ""}${esc(t.titel)}</b><span>${fmtDat(t.letzt || t.erst)}${t.wert ? " · " + fmtEuro(t.wert) : ""}${(t.tage || []).length > 1 ? " · " + t.tage.length + "×" : ""}</span></div>
      <button class="btn small" data-act="won">${t.gewonnen ? "kein Gewinn" : "Gewonnen!"}</button>
      <button class="btn small" data-act="undo" aria-label="Entfernen">✕</button>
    </div>`).join("")
    : `<div class="empty">Noch keine Teilnahmen. Viel Glück! 🍀</div>`;
}

function renderProfil() {
  for (const k of Object.keys(DEF.profil)) {
    const el = $("#p-" + k); if (!el) continue;
    if (el.type === "checkbox") el.checked = !!S.profil[k]; else el.value = S.profil[k] || "";
  }
  const p = S.profil;
  const felder = [["Vorname", p.vorname], ["Nachname", p.nachname], ["E-Mail", p.email], ["Straße", p.strasse], ["Hausnummer", p.hausnr],
    ["Straße + Nr.", `${p.strasse} ${p.hausnr}`.trim()], ["PLZ", p.plz], ["Ort", p.ort], ["Telefon", p.telefon], ["Geburtsdatum", p.geb ? fmtDat(p.geb) : ""]];
  $("#copylist").innerHTML = felder.filter(([, v]) => v).map(([k, v]) => `<button class="btn" data-copy="${esc(v)}"><span>${esc(v)}</span><i>${k}</i></button>`).join("")
    || `<p class="muted">Erst Daten eintragen und speichern.</p>`;
}

function renderFilter() {
  const f = S.filter;
  $("#q").value = f.q; $("#f-min").value = String(f.min); $("#f-sort").value = f.sort;
  for (const k of ["werbung", "newsletter", "registrierung", "app", "kauf", "ohnewert", "neu"]) $("#f-" + k).checked = !!f[k];
}

function renderAll() { renderList(); renderDaily(); renderDone(); }

// ---------- Aktionen ----------
function finde(id) { return alle().find((g) => g.id === id) || (S.teil[id] && { id, ...S.teil[id] }); }

function oeffnen(g, daily) {
  S.pending = { id: g.id, t: Date.now(), daily: !!daily }; save();
  window.open(g.link, "_blank", "noopener");
}

function teilnehmen(id) {
  const g = finde(id); if (!g) return;
  const h = heute();
  const t = S.teil[id] || { titel: g.titel, link: g.link, wert: g.wert ?? null, ende: g.ende || null, taeglich: !!(g.flags || {}).taeglich || !!g.taeglich, erst: h, tage: [] };
  if (!t.tage.includes(h)) t.tage.push(h);
  t.letzt = h;
  S.teil[id] = t; save();
}

function sheet(html) { $("#sheet-body").innerHTML = html; $("#sheet").classList.remove("hidden"); }
function sheetZu() { $("#sheet").classList.add("hidden"); }

function frageNachRueckkehr() {
  const p = S.pending;
  if (!p || Date.now() - p.t < 4000) return;
  if (Date.now() - p.t > 6 * 3600e3) { S.pending = null; save(); return; }
  const g = finde(p.id); if (!g) { S.pending = null; save(); return; }
  sheet(`<h2>Teilgenommen?</h2><p class="small">${esc(g.titel)}</p>
    <div class="btns">
      <button class="btn primary" data-s="ja">✓ Ja, teilgenommen</button>
      ${p.daily ? "" : `<button class="btn" data-s="tgl">✓ Ja – und täglich wiederholen</button>`}
      <button class="btn" data-s="spaeter">Nein, später</button>
      ${p.daily ? "" : `<button class="btn" data-s="weg">Nicht interessant – ausblenden</button>`}
    </div>`);
}

$("#sheet").addEventListener("click", (e) => {
  if (e.target.id === "sheet") { sheetZu(); return; }
  const b = e.target.closest("[data-s]"); if (!b) return;
  const p = S.pending; S.pending = null;
  if (p) {
    if (b.dataset.s === "ja" || b.dataset.s === "tgl") {
      teilnehmen(p.id);
      if (b.dataset.s === "tgl") S.teil[p.id].taeglich = true;
      toast("Gespeichert ✓");
    } else if (b.dataset.s === "weg") { S.weg[p.id] = heute(); toast("Ausgeblendet"); }
  }
  save(); sheetZu(); renderAll();
});

document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") setTimeout(frageNachRueckkehr, 300); });
window.addEventListener("focus", () => setTimeout(frageNachRueckkehr, 300));

$("#list").addEventListener("click", (e) => {
  if (e.target.id === "more") { shown += 40; renderList(); return; }
  const card = e.target.closest(".gs"); if (!card) return;
  const id = card.dataset.id, b = e.target.closest("[data-act]");
  if (!b) { card.classList.toggle("open"); return; }
  const g = finde(id);
  if (b.dataset.act === "go") oeffnen(g);
  if (b.dataset.act === "done") { teilnehmen(id); toast("Als erledigt markiert"); renderAll(); }
  if (b.dataset.act === "hide") { S.weg[id] = heute(); save(); toast("Ausgeblendet"); renderList(); }
});

$("#daily").addEventListener("click", (e) => {
  const b = e.target.closest("[data-act=dgo]"); if (!b) return;
  const id = b.closest("[data-id]").dataset.id;
  oeffnen({ id, ...S.teil[id] }, true);
});

$("#done").addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]"); if (!b) return;
  const id = b.closest("[data-id]").dataset.id;
  if (b.dataset.act === "won") { S.teil[id].gewonnen = !S.teil[id].gewonnen; if (S.teil[id].gewonnen) toast("Glückwunsch! 🎉"); }
  if (b.dataset.act === "undo") { if (!confirm("Teilnahme entfernen? Das Gewinnspiel erscheint dann wieder in der Liste.")) return; delete S.teil[id]; }
  save(); renderAll();
});

// Filter
let qT;
$("#q").addEventListener("input", (e) => { clearTimeout(qT); qT = setTimeout(() => { S.filter.q = e.target.value; save(); shown = 40; renderList(); }, 200); });
$("#f-min").addEventListener("change", (e) => { S.filter.min = +e.target.value; save(); shown = 40; renderList(); });
$("#f-sort").addEventListener("change", (e) => { S.filter.sort = e.target.value; save(); renderList(); });
for (const k of ["werbung", "newsletter", "registrierung", "app", "kauf", "ohnewert", "neu"])
  $("#f-" + k).addEventListener("change", (e) => { S.filter[k] = e.target.checked; save(); shown = 40; renderList(); });

// Tabs
const TITEL = { list: "Gewinnspiele", daily: "Täglich", done: "Erledigt", prof: "Profil", more: "Mehr" };
$$(".tabs button").forEach((b) => b.addEventListener("click", () => {
  $$(".tabs button").forEach((x) => x.classList.toggle("active", x === b));
  $$(".view").forEach((v) => v.classList.toggle("active", v.id === "v-" + b.dataset.v));
  $("#title").textContent = TITEL[b.dataset.v];
  window.scrollTo(0, 0);
}));
$("#refresh").addEventListener("click", () => laden(true));

// Profil
$("#p-save").addEventListener("click", () => {
  for (const k of Object.keys(DEF.profil)) {
    const el = $("#p-" + k); if (!el) continue;
    S.profil[k] = el.type === "checkbox" ? el.checked : el.value.trim();
  }
  save(); renderProfil(); renderList();
  toast("Gespeichert – Lesezeichen-Code neu kopieren");
});

function bookmarklet() {
  const P = {}; for (const [k, v] of Object.entries(S.profil)) if (v) P[k] = v;
  return "javascript:" + encodeURIComponent(`(function(){var P=${JSON.stringify(P)};${FILL}})();void 0`);
}
async function kopiere(text, msg) {
  try { await navigator.clipboard.writeText(text); toast(msg); }
  catch {
    const ta = document.createElement("textarea"); ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy"); ta.remove(); toast(ok ? msg : "Kopieren nicht möglich");
  }
}
$("#bm-copy").addEventListener("click", () => {
  if (!S.profil.vorname || !S.profil.email) { toast("Erst Vorname und E-Mail eintragen und speichern"); return; }
  if (!FILL) { toast("Lesezeichen lädt noch – gleich nochmal tippen"); ladeFill(); return; }
  kopiere(bookmarklet(), "Code kopiert – jetzt im Lesezeichen einfügen");
});
$("#copylist").addEventListener("click", (e) => { const b = e.target.closest("[data-copy]"); if (b) kopiere(b.dataset.copy, "Kopiert: " + b.dataset.copy); });

async function ladeFill() {
  try { const r = await fetch("fill.min.js?v=" + APP_VERSION); if (r.ok) FILL = (await r.text()).trim(); } catch { /* offline */ }
}

// Eigene Gewinnspiele
$("#m-add").addEventListener("click", () => {
  const link = $("#m-link").value.trim(), titel = $("#m-titel").value.trim();
  if (!/^https?:\/\//.test(link)) { toast("Bitte einen Link mit https:// eingeben"); return; }
  const w = parseFloat($("#m-wert").value.replace(/\./g, "").replace(",", "."));
  S.eigene.unshift({ id: "e" + Date.now(), titel: titel || new URL(link).hostname, link, wert: isFinite(w) ? w : null, ende: $("#m-ende").value || null,
    taeglich: $("#m-taeglich").checked, gewinn: "", anbieter: "", neu_seit: heute() });
  save(); ["#m-link", "#m-titel", "#m-wert", "#m-ende"].forEach((s) => ($(s).value = "")); $("#m-taeglich").checked = false;
  renderList(); toast("Hinzugefügt – steht oben in der Liste");
});

// Sicherung
$("#b-export").addEventListener("click", async () => {
  const daten = JSON.stringify({ app: "gewinnspiele", version: 1, datum: heute(), ...S, seen: [] }, null, 1);
  const file = new File([daten], `gewinnspiele-sicherung-${heute()}.json`, { type: "application/json" });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch { /* abgebrochen */ } }
  const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
});
$("#b-import").addEventListener("change", async (e) => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (d.app !== "gewinnspiele") throw new Error();
    if (!confirm("Sicherung vom " + fmtDat(d.datum) + " laden? Aktuelle Daten werden ersetzt.")) return;
    S = { ...DEF, profil: { ...DEF.profil, ...d.profil }, filter: { ...DEF.filter, ...d.filter }, teil: d.teil || {}, weg: d.weg || {}, eigene: d.eigene || [], seen: S.seen, pending: null };
    save(); renderFilter(); renderProfil(); renderAll(); toast("Sicherung geladen ✓");
  } catch { toast("Keine gültige Sicherungsdatei"); }
  e.target.value = "";
});

// Start
$("#ver").textContent = "Version " + APP_VERSION;
renderFilter(); renderProfil(); renderAll();
laden(false); ladeFill();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
setTimeout(frageNachRueckkehr, 800);
