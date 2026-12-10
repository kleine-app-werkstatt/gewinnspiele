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
  var n = 0, first = null;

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
  run(document);
  var box = document.createElement("div");
  box.textContent = n ? "✓ " + n + " Felder ausgefüllt – bitte prüfen, Häkchen setzen, absenden." : "Keine passenden Felder gefunden.";
  box.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483647;background:#3b1f5c;color:#fff;" +
    "padding:12px 16px;border-radius:14px;font:600 15px/1.3 -apple-system,system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.3);max-width:90vw;text-align:center";
  document.body.appendChild(box);
  setTimeout(function () { box.remove(); }, 4000);
  if (first && first.scrollIntoView) first.scrollIntoView({ block: "center", behavior: "smooth" });
})(typeof P !== "undefined" ? P : null);
