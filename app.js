// Gewinnspiel-Assistent – alles läuft auf dem Gerät (localStorage "gs.v1"). Bei Änderungen APP_VERSION und VERSION in sw.js erhöhen.
"use strict";
const APP_VERSION = "1.6";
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
  filter: { q: "", min: 0, sort: "wert", werbung: true, newsletter: false, registrierung: false, app: false, kauf: true, ohnewert: true, neu: false, schnell: true },
  fv: 3,           // Version der Filter-Voreinstellungen
  pfKey: "",       // Schlüssel fürs verschlüsselte Postfach (nur auf diesem Gerät)
  mailOk: {},      // erledigte Mail-Hinweise: mailId -> Datum
  bmHash: "",      // Profil-Stand beim letzten Kopieren des Lesezeichens
  teil: {},        // id -> {titel, link, wert, ende, taeglich, erst, tage:[...], status: offen|gewonnen|erhalten|nichts, gewDatum, preis}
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
let POST = null;     // entschlüsseltes Postfach {stand, mails}
let POSTERR = "";

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY)) || {};
    const st = { ...DEF, ...s, profil: { ...DEF.profil, ...(s.profil || {}) }, filter: { ...DEF.filter, ...(s.filter || {}) } };
    if ((s.fv || 1) < 2) { st.filter.kauf = true; st.fv = 2; }   // "ohne Kauf" ab Werk aktiv
    if ((st.fv || 1) < 3) { st.filter.schnell = true; st.fv = 3; } // Schnell-Teilnahme ab Werk aktiv
    for (const t of Object.values(st.teil)) if (!t.status) t.status = t.gewonnen ? "gewonnen" : "offen";
    return st;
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

const istSchnell = (g) => { const f = g.flags || {}; return !f.registrierung && !f.frage && !f.app && !f.social && !f.kauf && !f.werbung && !f.umfrage && !f.kalender; };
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
    if (f.schnell && !istSchnell(g)) return false;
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
  if (istSchnell(g)) c.push(`<span class="chip ok">⚡ schnell</span>`);
  if (fl.taeglich) c.push(`<span class="chip ok">täglich</span>`);
  if (fl.frage) c.push(`<span class="chip">Frage</span>`);
  if (fl.newsletter) c.push(`<span class="chip warn">Newsletter</span>`);
  if (fl.registrierung) c.push(`<span class="chip warn">Registrierung</span>`);
  if (fl.app) c.push(`<span class="chip warn">App</span>`);
  if (fl.kauf) c.push(`<span class="chip bad">Kauf</span>`);
  if (fl.social) c.push(`<span class="chip warn">Social Media</span>`);
  if (fl.umfrage) c.push(`<span class="chip warn">Abstimmung/Umfrage</span>`);
  if (fl.kalender) c.push(`<span class="chip">Adventskalender</span>`);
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
    ${g.teilnahme ? `<div class="how"><b>So geht's:</b> ${esc(g.teilnahme)}</div>` : ""}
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
  const ph = $("#profile-hint");
  ph.classList.toggle("hidden", !!(S.profil.vorname && S.profil.email) && !bookmarkVeraltet());
  if (bookmarkVeraltet()) ph.innerHTML = "<b>Lesezeichen aktualisieren:</b> Unter „Profil“ auf „Code kopieren“ tippen und im Lesezeichen „Ausfüllen“ ersetzen.";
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

const STATUS = { offen: "Auslosung offen", gewonnen: "🏆 Gewonnen – Gewinn unterwegs", erhalten: "🎁 Gewinn erhalten", nichts: "Nichts gekommen" };

function renderDone() {
  const l = Object.entries(S.teil).map(([id, t]) => ({ id, ...t })).sort((a, b) => (b.letzt || b.erst || "") > (a.letzt || a.erst || "") ? 1 : -1);
  const m = heute().slice(0, 7);
  const anz = l.reduce((s, t) => s + Math.max(1, (t.tage || []).length), 0);
  const monat = l.reduce((s, t) => s + (t.tage || [t.erst]).filter((d) => d && d.startsWith(m)).length, 0);
  const won = l.filter((t) => t.status === "gewonnen" || t.status === "erhalten").length;
  $("#stats").innerHTML = `<div><b>${anz}</b><span>Teilnahmen</span></div><div><b>${monat}</b><span>diesen Monat</span></div><div><b>${won}</b><span>Gewinne 🏆</span></div>`;
  $("#done").innerHTML = l.length ? l.map((t) => `<div class="card row-done ${t.status === "gewonnen" || t.status === "erhalten" ? "won" : ""}" data-id="${esc(t.id)}">
      <div class="t"><b>${esc(t.titel)}</b><span>${STATUS[t.status] || ""} · ${fmtDat(t.letzt || t.erst)}${t.wert ? " · " + fmtEuro(t.wert) : ""}${(t.tage || []).length > 1 ? " · " + t.tage.length + "×" : ""}</span></div>
      <button class="btn small" data-act="stat">Status</button>
      <button class="btn small" data-act="undo" aria-label="Entfernen">✕</button>
    </div>`).join("")
    : `<div class="empty">Noch keine Teilnahmen. Viel Glück! 🍀</div>`;
}

// ---- Offene Posten ----
const kern = (host) => { const p = String(host || "").toLowerCase().replace(/^www\./, "").split("."); return p.length > 1 ? p[p.length - 2] : p[0]; };
const linkKern = (u) => { try { return kern(new URL(u).hostname); } catch { return ""; } };
function zuordnen(mail) {   // passende Teilnahme zu einer Mail (über +Kürzel oder Absender-Domain)
  const dk = kern(mail.domain);
  for (const [id, t] of Object.entries(S.teil)) {
    const lk = linkKern(t.link);
    if (lk && (lk === mail.tag || lk === dk)) return id;
  }
  return null;
}
function mailHinweise() {
  if (!POST) return [];
  return POST.mails.filter((m) => (m.art === "gewinn" || m.art === "bestaetigung") && !S.mailOk[m.id]);
}
function auslosungVorbei() {
  const h = heute(), d30 = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  return Object.entries(S.teil).filter(([, t]) => t.status === "offen" && (t.ende ? t.ende < h : (t.letzt || t.erst) < d30))
    .map(([id, t]) => ({ id, ...t }));
}
function offenAnzahl() {
  return Object.values(S.teil).filter((t) => t.status === "gewonnen").length + mailHinweise().length + auslosungVorbei().length;
}

function renderOffen() {
  const unterwegs = Object.entries(S.teil).filter(([, t]) => t.status === "gewonnen").map(([id, t]) => ({ id, ...t }));
  const hinweise = mailHinweise(), vorbei = auslosungVorbei();
  const laufend = Object.entries(S.teil).filter(([, t]) => t.status === "offen").length - vorbei.length;
  const n = offenAnzahl();
  for (const id of ["#badge-offen", "#badge-done"]) { const b = $(id); b.textContent = n; b.classList.toggle("hidden", !n); }
  let h = "";
  if (hinweise.length) {
    h += `<h3 class="sec">📧 Aus dem Postfach</h3>` + hinweise.map((m) => {
      const tid = zuordnen(m), t = tid && S.teil[tid];
      return `<div class="card mail ${m.art}" data-mail="${esc(m.id)}">
        <div class="mhead">${m.art === "gewinn" ? "🏆 Mögliche Gewinnmitteilung" : "✉️ Bestätigung nötig"}${m.spam ? ` <span class="chip warn">im Spam</span>` : ""}</div>
        <b>${esc(m.betreff)}</b><div class="sub">${esc(m.von)} · ${fmtDat(m.datum)}${t ? " · zu: " + esc(t.titel) : ""}</div>
        ${m.auszug ? `<div class="auszug">${esc(m.auszug)}</div>` : ""}
        <div class="actions">
          ${m.art === "gewinn" ? `<button class="btn gold" data-m="win">Als Gewinn eintragen</button>` : m.link ? `<a class="btn primary" href="${esc(m.link)}" target="_blank" rel="noopener" data-m="link">Bestätigen ↗</a>` : `<span class="small muted">Link in der Mail öffnen</span>`}
          <button class="btn" data-m="ok">Erledigt</button>
        </div></div>`;
    }).join("");
  }
  if (unterwegs.length) {
    h += `<h3 class="sec">🏆 Gewinn unterwegs</h3>` + unterwegs.map((t) => {
      const tage = t.gewDatum ? Math.floor((Date.now() - new Date(t.gewDatum)) / 864e5) : null;
      return `<div class="card row-done won" data-id="${esc(t.id)}">
        <div class="t"><b>${esc(t.titel)}</b><span>${t.preis ? esc(t.preis) + " · " : ""}gewonnen ${t.gewDatum ? "am " + fmtDat(t.gewDatum) : ""}${tage != null && tage > 42 ? ` · <b class="warnt">seit ${tage} Tagen – beim Veranstalter nachfragen?</b>` : ""}</span></div>
        <button class="btn small primary" data-act="erhalten">Angekommen</button>
        <button class="btn small" data-act="nichts">Nichts kam</button>
      </div>`;
    }).join("");
  }
  if (vorbei.length) {
    h += `<h3 class="sec">⏳ Auslosung vorbei – etwas gekommen?</h3>` + vorbei.map((t) => `<div class="card row-done" data-id="${esc(t.id)}">
        <div class="t"><b>${esc(t.titel)}</b><span>${t.ende ? "Ende " + fmtDat(t.ende) : "teilgenommen " + fmtDat(t.erst)}${t.wert ? " · " + fmtEuro(t.wert) : ""}</span></div>
        <button class="btn small gold" data-act="gewonnen">Gewonnen</button>
        <button class="btn small" data-act="nichts">Nichts</button>
      </div>`).join("");
  }
  if (!h) h = `<div class="empty">Nichts Offenes. 👍<br>${laufend > 0 ? warten(laufend) : ""}</div>`;
  else if (laufend > 0) h += `<p class="small muted center">Außerdem: ${warten(laufend)}</p>`;
  $("#seg-offen").innerHTML = h;
}

const warten = (n) => n === 1 ? "1 Teilnahme wartet noch auf die Auslosung." : n + " Teilnahmen warten noch auf die Auslosung.";

function setStatus(id, st, extra) {
  const t = S.teil[id]; if (!t) return;
  t.status = st;
  if (st === "gewonnen" && !t.gewDatum) t.gewDatum = heute();
  if (st === "erhalten") t.erhDatum = heute();
  Object.assign(t, extra || {});
  save(); renderAll();
}

function statusSheet(id) {
  const t = S.teil[id];
  sheet(`<h2>Status</h2><p class="small">${esc(t.titel)}</p>
    <label>Was hast du gewonnen? (optional)<input id="s-preis" value="${esc(t.preis || "")}" placeholder="z. B. 50 € Gutschein"></label>
    <div class="btns">
      <button class="btn" data-st="offen">Auslosung offen</button>
      <button class="btn gold" data-st="gewonnen">🏆 Gewonnen – Gewinn unterwegs</button>
      <button class="btn primary" data-st="erhalten">🎁 Gewinn erhalten</button>
      <button class="btn" data-st="nichts">Nichts gekommen</button>
    </div>`);
  $("#sheet").dataset.id = id;
}

// ---- Postfach (verschlüsselt im Repo, Entschlüsselung nur hier) ----
const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function postfachLaden() {
  POSTERR = "";
  if (!S.pfKey) { POST = null; renderAll(); return; }
  try {
    const r = await fetch("data/postfach.enc?t=" + Date.now(), { cache: "no-store" });
    if (r.status === 404) { POST = null; POSTERR = "Noch keine Postfach-Daten – die Einrichtung auf GitHub ist noch nicht fertig oder der erste Abruf läuft noch."; renderAll(); return; }
    const e = await r.json();
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(S.pfKey), "PBKDF2", false, ["deriveKey"]);
    const key = await crypto.subtle.deriveKey({ name: "PBKDF2", salt: b64(e.salt), iterations: e.iter, hash: "SHA-256" }, base,
      { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(e.iv) }, key, b64(e.data));
    POST = JSON.parse(new TextDecoder().decode(pt));
  } catch (err) {
    POST = null;
    POSTERR = err && err.name === "OperationError" ? "Schlüssel passt nicht zu den Daten. Ist auf GitHub derselbe Schlüssel hinterlegt?" : "Postfach konnte nicht geladen werden (offline?).";
  }
  renderAll();
}
function neuerSchluessel() {
  const z = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", a = crypto.getRandomValues(new Uint8Array(32));
  return [...a].map((x) => z[x % z.length]).join("").replace(/(.{8})(?!$)/g, "$1-");
}

function renderPost() {
  const nb = POST ? POST.mails.filter((m) => m.art !== "sonst" && !S.mailOk[m.id]).length : 0;
  const b = $("#badge-post"); b.textContent = nb; b.classList.toggle("hidden", !nb);
  let h = `<div class="card"><h2>Gewinnspiel-Postfach</h2>`;
  if (!S.pfKey) {
    h += `<p class="small">Die App kann dein Gewinnspiel-Postfach auswerten: Gewinnmitteilungen und Bestätigungs-Mails erscheinen dann unter „Offen“.
      Ein Skript auf GitHub liest das Postfach (nur lesend) und speichert eine <b>verschlüsselte</b> Übersicht. Lesen kann sie nur diese App mit deinem Schlüssel.</p>
      <button class="btn primary wide" id="pf-new">Einrichten: Schlüssel erzeugen</button>
      <details class="small"><summary>Ich habe schon einen Schlüssel</summary>
        <label>Schlüssel<input id="pf-key" autocomplete="off" autocapitalize="characters"></label>
        <button class="btn wide" id="pf-set">Übernehmen</button></details>`;
  } else {
    h += `<p class="small">Schlüssel: <code>${esc(S.pfKey)}</code></p>
      <div class="grid2"><button class="btn" id="pf-copy">Schlüssel kopieren</button><button class="btn" id="pf-reload">Neu laden</button></div>
      ${POSTERR ? `<p class="small warnt">${esc(POSTERR)}</p>` : POST ? `<p class="small muted">Stand: ${new Date(POST.stand).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" })} · ${POST.mails.length} Mails ausgewertet (letzte 60 Tage)</p>` : ""}
      <details class="small"><summary>Einrichtung auf GitHub (einmalig)</summary>
        <ol class="steps">
          <li><b>iCloud (empfohlen ohne Gmail):</b> Einstellungen → [dein Name] → iCloud → iCloud Mail → E-Mail-Aliasse → neue Adresse
            (z. B. max.gewinnt@icloud.com). Dann auf account.apple.com → Anmelden und Sicherheit → <b>App-spezifische Passwörter</b> → neues Passwort „Gewinnspiele“.
            <br><b>Gmail:</b> Bestätigung in zwei Schritten + App-Passwort (Google-Konto → Sicherheit → App-Passwörter).</li>
          <li>GitHub → Repository <b>gewinnspiele</b> → Settings → Secrets and variables → Actions → <b>New repository secret</b>:
            <br><code>MAIL_USER</code> = Anmelde-Adresse (iCloud: deine Haupt-Adresse @icloud.com, nicht der Alias)
            <br><code>MAIL_PASS</code> = das App-Passwort
            <br><code>POSTFACH_SCHLUESSEL</code> = der Schlüssel oben
            <br><code>MAIL_HOST</code> = iCloud: imap.mail.me.com · GMX: imap.gmx.net · web.de: imap.web.de · Gmail: weglassen
            <br><code>MAIL_NUR_AN</code> = iCloud: die Alias-Adresse – dann werden <b>nur</b> Mails an diese Adresse ausgewertet, deine privaten Mails nicht</li>
          <li>Actions → „Postfach auswerten“ → <b>Run workflow</b>. Danach hier „Neu laden“.</li>
        </ol></details>
      <button class="btn small" id="pf-del">Schlüssel auf diesem Gerät löschen</button>`;
  }
  h += `</div>`;
  if (POST && POST.mails.length) {
    const gr = { gewinn: "🏆 Gewinnmitteilungen", bestaetigung: "✉️ Bestätigungen", teilnahme: "✓ Teilnahme-Bestätigungen", sonst: "Sonstige (Newsletter usw.)" };
    for (const art of Object.keys(gr)) {
      const ms = POST.mails.filter((m) => m.art === art); if (!ms.length) continue;
      h += `<h3 class="sec">${gr[art]} (${ms.length})</h3>` + ms.map((m) => `<div class="card mailrow ${S.mailOk[m.id] ? "ok" : ""}">
        <b>${esc(m.betreff)}</b><div class="sub">${esc(m.von)} · ${fmtDat(m.datum)}${m.spam ? " · im Spam" : ""}</div></div>`).join("");
    }
  }
  $("#seg-post").innerHTML = h;
}
function renderProfil() {
  for (const k of Object.keys(DEF.profil)) {
    const el = $("#p-" + k); if (!el) continue;
    if (el.type === "checkbox") el.checked = !!S.profil[k]; else el.value = S.profil[k] || "";
  }
  const p = S.profil;
  const felder = [["Vorname", p.vorname], ["Nachname", p.nachname], ["E-Mail", p.email], ["Straße", p.strasse], ["Hausnummer", p.hausnr],
    ["Straße + Nr.", `${p.strasse} ${p.hausnr}`.trim()], ["PLZ", p.plz], ["Ort", p.ort], ["Telefon", p.telefon], ["Geburtsdatum", p.geb ? fmtDat(p.geb) : ""]];
  $("#bm-stale").classList.toggle("hidden", !bookmarkVeraltet());
  $("#copylist").innerHTML = felder.filter(([, v]) => v).map(([k, v]) => `<button class="btn" data-copy="${esc(v)}"><span>${esc(v)}</span><i>${k}</i></button>`).join("")
    || `<p class="muted">Erst Daten eintragen und speichern.</p>`;
}

function renderFilter() {
  const f = S.filter;
  $("#q").value = f.q; $("#f-min").value = String(f.min); $("#f-sort").value = f.sort;
  for (const k of ["werbung", "newsletter", "registrierung", "app", "kauf", "ohnewert", "neu", "schnell"]) $("#f-" + k).checked = !!f[k];
}

function renderAll() { renderList(); renderDaily(); renderDone(); renderOffen(); renderPost(); }

// ---------- Aktionen ----------
function finde(id) { return alle().find((g) => g.id === id) || (S.teil[id] && { id, ...S.teil[id] }); }

const standalone = () => window.navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
function oeffnen(g, daily) {
  S.pending = { id: g.id, t: Date.now(), daily: !!daily }; save();
  // Vom Home-Bildschirm aus direkt im richtigen Safari öffnen (mit Adressleiste und Favoriten „Ausfüllen“).
  // iOS kennt dafür das Schema x-safari-https://. Klappt das nicht, normal öffnen.
  if (standalone() && S.safari !== false && /^https?:\/\//.test(g.link) && /iPhone|iPad|iPod/.test(navigator.userAgent)) {
    let weg = false;
    const merk = () => { weg = true; };
    document.addEventListener("visibilitychange", merk, { once: true });
    location.href = "x-safari-" + g.link;
    setTimeout(() => { document.removeEventListener("visibilitychange", merk); if (!weg && document.visibilityState === "visible") window.open(g.link, "_blank", "noopener"); }, 1500);
    return;
  }
  window.open(g.link, "_blank", "noopener");
}

function teilnehmen(id) {
  const g = finde(id); if (!g) return;
  const h = heute();
  const t = S.teil[id] || { titel: g.titel, link: g.link, wert: g.wert ?? null, ende: g.ende || null, taeglich: !!(g.flags || {}).taeglich || !!g.taeglich, erst: h, tage: [], status: "offen" };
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
  const st = e.target.closest("[data-st]");
  if (st) { const id = $("#sheet").dataset.id; const preis = ($("#s-preis") || {}).value || ""; sheetZu(); setStatus(id, st.dataset.st, { preis: preis.trim() }); return; }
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
  if (b.dataset.act === "stat") { statusSheet(id); return; }
  if (b.dataset.act === "undo") { if (!confirm("Teilnahme entfernen? Das Gewinnspiel erscheint dann wieder in der Liste.")) return; delete S.teil[id]; save(); renderAll(); }
});
$("#seg-offen").addEventListener("click", (e) => {
  const b = e.target.closest("[data-act],[data-m]"); if (!b) return;
  if (b.dataset.act) {
    const id = b.closest("[data-id]").dataset.id;
    if (b.dataset.act === "erhalten") { setStatus(id, "erhalten"); toast("Super – Gewinn erhalten 🎁"); }
    if (b.dataset.act === "nichts") setStatus(id, "nichts");
    if (b.dataset.act === "gewonnen") { setStatus(id, "gewonnen"); toast("Glückwunsch! 🎉"); }
    return;
  }
  const mid = b.closest("[data-mail]").dataset.mail, m = POST.mails.find((x) => x.id === mid);
  if (b.dataset.m === "ok" || b.dataset.m === "link") { S.mailOk[mid] = heute(); save(); setTimeout(renderAll, b.dataset.m === "link" ? 500 : 0); }
  if (b.dataset.m === "win") {
    let id = zuordnen(m);
    if (!id) { id = "m" + mid; S.teil[id] = { titel: m.betreff, link: "https://" + m.domain, wert: null, ende: null, taeglich: false, erst: m.datum || heute(), tage: [m.datum || heute()], status: "offen" }; }
    S.mailOk[mid] = heute(); setStatus(id, "gewonnen", { gewDatum: m.datum || heute() }); toast("Als Gewinn eingetragen 🎉");
  }
});
$("#seg-post").addEventListener("click", (e) => {
  const id = e.target.id;
  if (id === "pf-new") {
    S.pfKey = neuerSchluessel(); save(); renderPost(); kopiere(S.pfKey, "Schlüssel erzeugt und kopiert");
    const d = $("#seg-post details"); if (d) d.open = true;
  }
  if (id === "pf-set") { const v = $("#pf-key").value.trim().toUpperCase(); if (v.length < 20) { toast("Schlüssel zu kurz"); return; } S.pfKey = v; save(); postfachLaden(); }
  if (id === "pf-copy") kopiere(S.pfKey, "Schlüssel kopiert");
  if (id === "pf-reload") { postfachLaden(); toast("Postfach wird geladen …"); }
  if (id === "pf-del" && confirm("Schlüssel auf diesem Gerät löschen? Ohne ihn kann die App das Postfach nicht mehr lesen.")) { S.pfKey = ""; POST = null; save(); renderAll(); }
});
$("#seg").addEventListener("click", (e) => {
  const b = e.target.closest("[data-seg]"); if (!b) return;
  $$("#seg button").forEach((x) => x.classList.toggle("active", x === b));
  for (const k of ["offen", "post", "alle"]) $("#seg-" + k).classList.toggle("hidden", k !== b.dataset.seg);
});

// Filter
let qT;
$("#q").addEventListener("input", (e) => { clearTimeout(qT); qT = setTimeout(() => { S.filter.q = e.target.value; save(); shown = 40; renderList(); }, 200); });
$("#f-min").addEventListener("change", (e) => { S.filter.min = +e.target.value; save(); shown = 40; renderList(); });
$("#f-sort").addEventListener("change", (e) => { S.filter.sort = e.target.value; save(); renderList(); });
for (const k of ["werbung", "newsletter", "registrierung", "app", "kauf", "ohnewert", "neu", "schnell"])
  $("#f-" + k).addEventListener("change", (e) => { S.filter[k] = e.target.checked; save(); shown = 40; renderList(); });

// Tabs
const TITEL = { list: "Gewinnspiele", daily: "Täglich", done: "Meine Teilnahmen", prof: "Profil", more: "Mehr" };
$$(".tabs button").forEach((b) => b.addEventListener("click", () => {
  $$(".tabs button").forEach((x) => x.classList.toggle("active", x === b));
  $$(".view").forEach((v) => v.classList.toggle("active", v.id === "v-" + b.dataset.v));
  $("#title").textContent = TITEL[b.dataset.v];
  window.scrollTo(0, 0);
}));
$("#refresh").addEventListener("click", () => { laden(true); postfachLaden(); });

// Profil
$("#p-save").addEventListener("click", () => {
  for (const k of Object.keys(DEF.profil)) {
    const el = $("#p-" + k); if (!el) continue;
    S.profil[k] = el.type === "checkbox" ? el.checked : el.value.trim();
  }
  const ohnePlus = /@(web\.de|gmx\.(de|net|at|ch)|t-online\.de|freenet\.de|yahoo\.)/i.test(S.profil.email);
  if (S.profil.plus && ohnePlus) { S.profil.plus = false; }
  save(); renderProfil(); renderList();
  toast(ohnePlus && !S.profil.plus && $("#p-plus").checked ? "Gespeichert – „+Seitenname“ ausgeschaltet (geht bei diesem Anbieter nicht)" : "Gespeichert – Lesezeichen-Code neu kopieren");
});

const FILL_VERSION = 2;   // erhöhen, wenn sich fill.min.js ändert → App erinnert ans Neu-Kopieren des Lesezeichens
const profilHash = () => FILL_VERSION + JSON.stringify(S.profil);
function bookmarkVeraltet() { return !!S.bmHash && S.bmHash !== profilHash(); }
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
  S.bmHash = profilHash(); save(); renderProfil(); renderList();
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
laden(false); ladeFill(); postfachLaden();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
setTimeout(frageNachRueckkehr, 800);
