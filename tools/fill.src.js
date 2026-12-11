// Ausfüll-Lesezeichen (Quelltext). Wird mit terser zu fill.min.js verkleinert (tools/build.sh).
// Die App setzt davor: var P = {...Profil...};  Füllt nur leere Felder, setzt KEINE Häkchen und schickt NICHTS ab.
(function (P) {
  if (!P) { alert("Kein Profil im Lesezeichen."); return; }
  var hp = location.hostname.split("."), host = (hp.length > 1 ? hp[hp.length - 2] : hp[0]).replace(/[^a-z0-9]/gi, "").toLowerCase();
  var mail = P.email || "";
  if (P.plus && host && mail.indexOf("@") > 0) mail = mail.replace("@", "+" + host + "@");
  var g = (P.geb || "").split("-"); // YYYY-MM-DD
  var gD = g[2] || "", gM = g[1] || "", gY = g[0] || "";
  var gebDE = gD ? gD + "." + gM + "." + gY : "";
  var voll = ((P.vorname || "") + " " + (P.nachname || "")).trim();
  var strNr = ((P.strasse || "") + " " + (P.hausnr || "")).trim();
  var n = 0, first = null, filled = [];

  // Feldart aus autocomplete-Attribut
  var AC = { "given-name": "vorname", "family-name": "nachname", "name": "voll", "email": "email", "tel": "telefon",
    "tel-national": "telefon", "street-address": "strasse", "address-line1": "strasse", "postal-code": "plz",
    "address-level2": "ort", "country": "land", "country-name": "land", "bday": "geb", "bday-day": "gebT",
    "bday-month": "gebM", "bday-year": "gebJ", "honorific-prefix": "anrede", "sex": "anrede" };
  // Feldart aus Name/ID/Platzhalter/Beschriftung (Reihenfolge = Priorität)
  var RX = [
    ["plz", /plz|postleit|zip|postal|post.?code|postcode/],
    ["skip", /captcha|passw|kennwort|iban|bic|konto|karte|card|cvc|coupon|gutschein|promo|such|search|kommentar|nachricht|message|antwort|answer|l(ö|oe)sung|frage|question|firma|company|unternehmen/],
    ["email", /e-?mail|mail/],
    ["gebT", /(geb|birth|dob|bday).*(tag|day|dd\b)|^(tag|day|dd)$/],
    ["gebM", /(geb|birth|dob|bday).*(monat|month|mm\b)|^(monat|month|mm)$/],
    ["gebJ", /(geb|birth|dob|bday).*(jahr|year|yy)|^(jahr|year|yyyy)$/],
    ["geb", /geburt|birth|bday|dob|geb\.?datum/],
    ["hausnr", /haus-?n|hausnr|house.?n|street.?n(o|um)|hnr|^nr\.?$|nummer$/],
    ["plz", /plz|postleit|zip|postal|post.?code|postcode/],
    ["strasse", /stra(ss|ß)e|street|adresse|address|anschrift/],
    ["ort", /(^|[^a-z])ort|stadt|city|town|locality|wohnort/],
    ["land", /^(?!.*bundesland).*(land|country|staat)/],
    ["telefon", /tel|phone|mobil|handy|fon/],
    ["vorname", /vor-?name|first.?name|given|fname|firstname|prename/],
    ["nachname", /nach-?name|last.?name|family|surname|lname|lastname|zuname/],
    ["anrede", /anrede|salutation|gender|geschlecht|^title$|honorific/],
    ["voll", /^name$|^ihr name|^dein name|full.?name|vollst.*name|^name\b/]
  ];

  function lbl(el, d) {
    var t = [];
    if (el.id) { var l = d.querySelector('label[for="' + el.id.replace(/"/g, '\\"') + '"]'); if (l) t.push(l.textContent); }
    var p = el.closest && el.closest("label"); if (p) t.push(p.textContent);
    if (el.getAttribute("aria-label")) t.push(el.getAttribute("aria-label"));
    var lb = el.getAttribute("aria-labelledby");
    if (lb) lb.split(/\s+/).forEach(function (i) { var x = d.getElementById(i); if (x) t.push(x.textContent); });
    return t.join(" ");
  }
  function kind(el, d) {
    var ac = (el.getAttribute("autocomplete") || "").toLowerCase().split(/\s+/).pop();
    if (AC[ac]) return AC[ac];
    if (el.type === "email") return "email";
    if (el.type === "tel") return "telefon";
    if (el.type === "date") return "geb";
    var s = [el.name, el.id, el.getAttribute("placeholder"), el.getAttribute("data-name"), lbl(el, d)].join(" ")
      .toLowerCase().replace(/[_\[\]]/g, " ").replace(/\s+/g, " ").trim();
    if (!s) return null;
    for (var i = 0; i < RX.length; i++) if (RX[i][1].test(s)) return RX[i][0];
    return null;
  }
  function visible(el) {
    var r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none";
  }
  function setVal(el, v) {
    var proto = el.tagName === "SELECT" ? HTMLSelectElement.prototype : el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    var desc = Object.getOwnPropertyDescriptor(proto, "value");
    el.focus && el.focus();
    if (desc && desc.set) desc.set.call(el, v); else el.value = v;
    ["input", "change", "blur"].forEach(function (e) { el.dispatchEvent(new Event(e, { bubbles: true })); });
    el.style.backgroundColor = "#dcf5e3";
    filled.push(el);
    n++;
  }
  function pickOpt(sel, tests) {
    for (var t = 0; t < tests.length; t++)
      for (var i = 0; i < sel.options.length; i++) {
        var o = sel.options[i], s = (o.text + " " + o.value).trim().toLowerCase();
        if (o.disabled || !s) continue;
        if (typeof tests[t] === "string" ? (o.value.toLowerCase() === tests[t] || o.text.trim().toLowerCase() === tests[t]) : tests[t].test(s)) {
          if (sel.selectedIndex !== i) { setVal(sel, o.value); } return true;
        }
      }
    return false;
  }
  var frau = /^(frau|w|f)$/i.test(P.anrede || "") || /frau/i.test(P.anrede || "");
  var divers = /divers|d$/i.test(P.anrede || "");
  var ANR = divers ? [/divers|^d\b|keine/] : frau ? [/frau|^mrs|^ms|weibl|female|^w\b|^f\b/] : [/herr|^mr\b|^mr\.|männl|maennl|^male|^m\b/];

  function val(k) {
    switch (k) {
      case "email": return mail; case "vorname": return P.vorname; case "nachname": return P.nachname; case "voll": return voll;
      case "strasse": return null; case "hausnr": return P.hausnr; case "plz": return P.plz; case "ort": return P.ort;
      case "telefon": return P.telefon; case "land": return P.land || "Deutschland"; case "geb": return gebDE;
      case "gebT": return gD; case "gebM": return gM; case "gebJ": return gY;
    }
    return null;
  }

  function run(d) {
    var els = [].slice.call(d.querySelectorAll("input,select,textarea"));
    var hasNr = els.some(function (e) { return kind(e, d) === "hausnr" && visible(e); });
    var radiosDone = {};
    els.forEach(function (el) {
      var t = (el.type || "").toLowerCase();
      if (el.disabled || el.readOnly || /hidden|password|checkbox|submit|button|file|image|reset|search|range|color/.test(t)) return;
      if (!visible(el) && t !== "radio") return;
      var k = kind(el, d);
      if (t === "radio") { // Anrede als Optionsfeld
        var s = (el.value + " " + lbl(el, d) + " " + el.name).toLowerCase();
        if (!radiosDone[el.name] && /anrede|salutation|gender|geschlecht|title|herr|frau/.test(s) && ANR[0].test((el.value + " " + lbl(el, d)).trim().toLowerCase())) {
          if (!el.checked) { el.click(); n++; } radiosDone[el.name] = 1;
        }
        return;
      }
      if (!k || k === "skip") { if (!first && el.required && !el.value) first = el; return; }
      if (el.tagName === "SELECT") {
        var v = val(k);
        if (k === "anrede") pickOpt(el, ANR);
        else if (k === "land") pickOpt(el, ["de", "deu", "germany", /deutschland/, /germany/]);
        else if (k === "gebT" || k === "gebM") pickOpt(el, [String(+v), ("0" + (+v)).slice(-2)]);
        else if (v) pickOpt(el, [String(v).toLowerCase()]);
        return;
      }
      if (el.value && el.value.trim()) return; // vorhandene Eingaben nicht überschreiben
      var w = k === "strasse" ? (hasNr ? P.strasse : strNr) : k === "anrede" ? (frau ? "Frau" : divers ? "Divers" : "Herr") : val(k);
      if (k === "geb" && el.type === "date") w = P.geb;
      if (w) setVal(el, w);
      else if (!first && el.required) first = el;
    });
    // erstes noch offenes Pflichtfeld / Pflicht-Häkchen anzeigen
    if (!first) first = d.querySelector('input[type=checkbox][required]:not(:checked)');
    d.querySelectorAll("iframe").forEach(function (f) { try { if (f.contentDocument) run(f.contentDocument); } catch (e) { } });
  }
  // ---- Formular finden, ausfüllen, Häkchen und Absenden-Knopf zeigen (es wird NICHTS angehakt oder abgeschickt) ----
  var TXT_START = /jetzt teilnehmen|zum gewinnspiel|am gewinnspiel teilnehmen|mitmachen|teilnehmen|jetzt mitspielen|zur teilnahme/i;
  var TXT_SEND = /teilnehmen|absenden|abschicken|senden|mitmachen|gewinn|jetzt|weiter|submit|los/i;
  function txt(e) { return ((e.innerText || e.value || e.getAttribute("aria-label") || "") + "").trim(); }
  function felderSichtbar() {
    return [].slice.call(document.querySelectorAll("input,select,textarea")).some(function (e) {
      return !/hidden|submit|button|checkbox|radio|search/.test(e.type || "") && visible(e);
    });
  }
  function startKnopf() { // z. B. „Jetzt teilnehmen“, das erst das Formular aufklappt – nur wenn noch KEIN Formular zu sehen ist
    var c = [].slice.call(document.querySelectorAll("a,button,[role=button]")).filter(function (e) {
      return visible(e) && TXT_START.test(txt(e)) && txt(e).length < 40 && !e.closest("form") && e.type !== "submit";
    });
    return c[0] || null;
  }
  function sendKnopf(form) {
    var r = form || document;
    var c = [].slice.call(r.querySelectorAll('button[type=submit],input[type=submit],button:not([type]),button[type=button],[role=button],a.button,a.btn'))
      .filter(function (e) { return visible(e) && (e.type === "submit" || TXT_SEND.test(txt(e))) && txt(e).length < 50; });
    return c[c.length - 1] || null;
  }
  function blink(e, farbe) {
    e.style.outline = "4px solid " + farbe; e.style.outlineOffset = "3px"; e.style.borderRadius = e.style.borderRadius || "6px";
    e.scrollIntoView({ block: "center", behavior: "smooth" });
  }
  function leiste(form) {
    var alt = document.getElementById("__gs_leiste"); if (alt) alt.remove();
    var r = form || document;
    var boxes = [].slice.call(r.querySelectorAll("input[type=checkbox]")).filter(function (e) {
      var l = e.closest("label") || (e.id && document.querySelector('label[for="' + e.id + '"]')) || e.parentElement;
      return !e.checked && (visible(e) || (l && visible(l)));
    });
    boxes.forEach(function (e) { var l = e.closest("label") || (e.id && document.querySelector('label[for="' + e.id + '"]')); (l || e).style.background = "#fff3b0"; });
    var send = sendKnopf(form);
    var bar = document.createElement("div"); bar.id = "__gs_leiste";
    bar.style.cssText = "position:fixed;left:8px;right:8px;bottom:max(12px,env(safe-area-inset-bottom));z-index:2147483647;background:#3b1f5c;color:#fff;" +
      "padding:10px 12px;border-radius:16px;font:600 14px/1.3 -apple-system,system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.35);display:flex;gap:8px;align-items:center";
    var info = document.createElement("div"); info.style.flex = "1";
    var offen = boxes.filter(function (e) { return !e.checked; }).length;
    info.textContent = (n ? "✓ " + n + " Felder" : "Keine Felder gefunden") + (offen ? " · ☐ " + offen + " Häkchen" : "");
    bar.appendChild(info);
    function knopf(t, fn, hell) {
      var b = document.createElement("button"); b.textContent = t;
      b.style.cssText = "border:0;border-radius:10px;padding:9px 11px;font:700 13px -apple-system,system-ui,sans-serif;" + (hell ? "background:#f0bd45;color:#2a1a00" : "background:rgba(255,255,255,.15);color:#fff");
      b.onclick = function (ev) { ev.preventDefault(); ev.stopPropagation(); fn(); }; bar.appendChild(b); return b;
    }
    var i = 0;
    if (offen) knopf("Häkchen ↓", function () {
      var rest = boxes.filter(function (e) { return !e.checked; });
      if (!rest.length) { info.textContent = "✓ alle Häkchen gesetzt"; return; }
      var e = rest[i++ % rest.length]; var l = e.closest("label") || (e.id && document.querySelector('label[for="' + e.id + '"]')) || e;
      blink(l, "#f0bd45");
    });
    if (send) knopf("Absenden ↓", function () { blink(send, "#4ac26b"); }, true);
    knopf("✕", function () { bar.remove(); });
    document.body.appendChild(bar);
    var ziel = first || (filled[0]) || null;
    if (ziel && ziel.scrollIntoView) ziel.scrollIntoView({ block: "center", behavior: "smooth" });
  }
  function fertig() {
    var form = null;
    for (var k = 0; k < filled.length && !form; k++) form = filled[k].closest && filled[k].closest("form");
    leiste(form);
  }
  if (!felderSichtbar() && startKnopf()) {
    startKnopf().click(); // klappt nur das Formular auf, schickt nichts ab
    setTimeout(function () { run(document); fertig(); }, 1600);
  } else {
    run(document); fertig();
  }
})(typeof P !== "undefined" ? P : null);
