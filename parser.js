/* Adress-Erkennung: nimmt den Text aus der Texterkennung (OCR) und holt
   nur Straße, Hausnummer, Postleitzahl und Ort heraus.
   Name und Firma werden nie übernommen. Läuft im Browser und in Node (Tests). */
(function (root) {
  'use strict';

  // Vergleichsschlüssel einer Straße: "Musterstr." und "Musterstraße" werden gleich
  function norm(s) {
    return String(s || '').toLowerCase()
      .replace(/stra(ß|ss|b)e/g, 'str').replace(/str\./g, 'str')
      .replace(/ß/g, 'ss').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue')
      .replace(/[^a-z0-9]/g, '');
  }

  function lev(a, b) {
    if (a === b) return 0;
    const m = a.length, n = b.length;
    if (!m) return n; if (!n) return m;
    let prev = new Array(n + 1), cur = new Array(n + 1);
    for (let j = 0; j <= n; j++) prev[j] = j;
    for (let i = 1; i <= m; i++) {
      cur[0] = i;
      for (let j = 1; j <= n; j++) {
        const c = a[i - 1] === b[j - 1] ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + c);
      }
      const t = prev; prev = cur; cur = t;
    }
    return prev[n];
  }

  // Passt die gelesene Straße zu einer schon bekannten? (korrigiert Lesefehler)
  // known: Liste von Straßennamen. Ergebnis: bekannter Name oder null.
  function matchKnown(street, known) {
    const key = norm(street);
    if (!key || !known || !known.length) return null;
    let best = null, bestD = 99;
    for (const k of known) {
      const kk = norm(k);
      const d = lev(key, kk);
      const tol = kk.length >= 10 ? 2 : (kk.length >= 5 ? 1 : 0);
      if (d <= tol && d < bestD) { best = k; bestD = d; }
    }
    return best;
  }

  const SENDER = /postfach|packstation|absender|retoure|rücksendung|·|\bTel\b|\bFax\b|www\.|@/i;
  const PLZ = /^(.*?)(?:^|\s)(?:D[-\s]?)?(\d{5})\s+([A-ZÄÖÜ][^\d]{1,40})$/;
  const STREET = /^(.{3,}?)[\s,]+(\d{1,4}\s?[a-zA-Z]?(?:\s?[-–\/]\s?\d{1,4}\s?[a-zA-Z]?)?)$/;

  function letters(s) { return (s.match(/[A-Za-zÄÖÜäöüß]/g) || []).length; }

  function cleanStreet(s) {
    return s.replace(/^[^A-Za-zÄÖÜäöüß0-9]+/, '').replace(/[\s,.\-–]+$/, '')
      .replace(/stra[B]e\b/g, 'straße')                  // typischer Lesefehler ß -> B
      .replace(/([a-zäöüß])str\.?$/i, '$1straße')        // "Bahnhofstr." -> "Bahnhofstraße"
      .replace(/\s+/g, ' ').trim();
  }
  function cleanCity(s) {
    return s.replace(/[^A-Za-zÄÖÜäöüß)\s.\-\/(]+$/g, '').replace(/\s+/g, ' ').trim();
  }
  function cleanNr(s) {
    return s.replace(/\s+/g, '').replace(/[–]/g, '-');
  }

  // GROSSBUCHSTABEN in Normalschrift, "…strasse" zu "…straße"
  function fixCase(s) {
    if (s.length > 3 && s === s.toUpperCase() && /[A-ZÄÖÜ]/.test(s)) {
      s = s.toLowerCase().replace(/(^|[\s\-])([a-zäöü])/g, function (m, a, b) { return a + b.toUpperCase(); });
    }
    return s.replace(/([a-zäöü])strasse$/i, '$1straße');
  }

  function matchStreetLine(line) {
    const m = line.match(STREET);
    if (!m) return null;
    const street = fixCase(cleanStreet(m[1]));
    if (letters(street) < 3) return null;
    if (/\d{5}/.test(street)) return null;
    return { street: street, nr: cleanNr(m[2]) };
  }

  // Findet eine Zeile "Straße Nr", deren Straße zu einer bekannten passt. Ohne PLZ-Zeile.
  function parseKnownOnly(lines, known) {
    if (!known || !known.length) return null;
    let res = null;
    for (let i = 0; i < lines.length; i++) {
      if (SENDER.test(lines[i])) continue;
      const sm = matchStreetLine(lines[i]);
      if (!sm) continue;
      const kn = matchKnown(sm.street, known);
      if (kn) res = { street: sm.street, nr: sm.nr, plz: '', city: '' };
    }
    return res;
  }

  // Hauptfunktion. Gibt {street, nr, plz, city, known} oder null zurück.
  function parse(text, known) {
    const lines = String(text || '').replace(/\r/g, '').split('\n')
      .map(function (l) { return l.replace(/[|_]+/g, ' ').replace(/\s+/g, ' ').trim(); })
      .filter(function (l) { return l.length > 2; });

    let found = null;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (SENDER.test(line)) continue;
      const m = line.match(PLZ);
      if (!m) continue;
      const plz = m[2];
      const city = cleanCity(m[3]);
      if (city.length < 2) continue;

      let sm = null;
      const prefix = (m[1] || '').replace(/[\s,]+$/, '');
      if (prefix.length > 3) sm = matchStreetLine(prefix);          // alles in einer Zeile
      for (let k = i - 1; !sm && k >= Math.max(0, i - 2); k--) {    // Straße steht darüber
        if (SENDER.test(lines[k])) break;
        sm = matchStreetLine(lines[k]);
      }
      if (sm) found = { street: sm.street, nr: sm.nr, plz: plz, city: city }; // die letzte gewinnt
    }
    if (!found) found = parseKnownOnly(lines, known);   // Schnellpfad: bekannte Straße reicht, PLZ-Zeile nicht nötig
    if (!found) return null;

    found.rawStreet = found.street;                       // so wie gelesen (für das Lernen)
    const kn = matchKnown(found.street, known);
    found.known = !!kn;
    if (kn) found.street = kn;
    return found;
  }

  function addrKey(a) { return norm(a.street) + '|' + String(a.nr).toLowerCase() + '|' + a.plz; }

  // Hausnummer als Zahl und Zusatz, zum Sortieren
  function nrParts(nr) {
    const m = String(nr).match(/^(\d+)\s*([a-zA-Z]?)/);
    return m ? { n: parseInt(m[1], 10), s: m[2].toLowerCase() } : { n: 0, s: '' };
  }
  function cmpNr(a, b) {
    const x = nrParts(a), y = nrParts(b);
    return x.n - y.n || (x.s < y.s ? -1 : x.s > y.s ? 1 : 0);
  }
  // Reihenfolge innerhalb einer Straße. mode: asc | oddeven | evenodd
  function sortNumbers(list, mode, getNr) {
    const g = getNr || function (x) { return x; };
    const up = function (a, b) { return cmpNr(g(a), g(b)); };
    const down = function (a, b) { return cmpNr(g(b), g(a)); };
    const odd = list.filter(function (x) { return nrParts(g(x)).n % 2 === 1; });
    const even = list.filter(function (x) { return nrParts(g(x)).n % 2 === 0; });
    if (mode === 'oddeven') return odd.sort(up).concat(even.sort(down));
    if (mode === 'evenodd') return even.sort(up).concat(odd.sort(down));
    if (mode === 'u') return odd.sort(up).concat(even.sort(up));      // U-Straße: ungerade auf, dann gerade auf
    return list.slice().sort(up);
  }

  /* ---------- Spracheingabe ---------- */
  const UNITS = { ein: 1, eins: 1, eine: 1, zwei: 2, zwo: 2, drei: 3, vier: 4, 'fünf': 5, fuenf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9 };
  const TEENS = { zehn: 10, elf: 11, 'zwölf': 12, zwoelf: 12, dreizehn: 13, vierzehn: 14, 'fünfzehn': 15, fuenfzehn: 15, sechzehn: 16, siebzehn: 17, achtzehn: 18, neunzehn: 19 };
  const TENS = { zwanzig: 20, 'dreißig': 30, dreissig: 30, vierzig: 40, 'fünfzig': 50, fuenfzig: 50, sechzig: 60, siebzig: 70, achtzig: 80, neunzig: 90 };
  function below100(s) {
    if (s === '') return 0;
    if (s in UNITS) return UNITS[s];
    if (s in TEENS) return TEENS[s];
    if (s in TENS) return TENS[s];
    const m = s.match(/^(.+?)und(.+)$/);
    if (m && (m[1] in UNITS) && (m[2] in TENS)) return UNITS[m[1]] + TENS[m[2]];
    return null;
  }
  // "zwölf" -> 12, "hundertachtundzwanzig" -> 128, sonst null
  function wordNum(w) {
    if (!w) return null;
    const i = w.indexOf('hundert');
    if (i >= 0) {
      const pre = w.slice(0, i), post = w.slice(i + 7);
      const h = pre === '' ? 1 : UNITS[pre];
      const r = below100(post);
      return h && r !== null ? h * 100 + r : null;
    }
    const r = below100(w);
    return r ? r : null;
  }
  // Kategorie-Wörter hinter einer Hausnummer (Brief ist Standard und wird über die Knöpfe gewählt)
  const CAT = { 'groß': 'gross', gross: 'gross', 'großbrief': 'gross', 'großbriefe': 'gross', grossbrief: 'gross', grossbriefe: 'gross',
                katalog: 'katalog', kataloge: 'katalog', paket: 'paket', pakete: 'paket', 'päckchen': 'paket', paeckchen: 'paket' };
  const CAT_BEFORE = { 'großbrief': 1, grossbrief: 1, katalog: 1, paket: 1, 'päckchen': 1 };   // dürfen auch vor der Nummer stehen ("groß" nicht: Großer Weg)
  const FILL = { nummer: 1, hausnummer: 1, nr: 1, und: 1, noch: 1, dann: 1, bitte: 1, plus: 1, die: 1, der: 1, in: 1, im: 1, ist: 1 };
  const UNDO = /^(zurück|rückgängig|falsch|löschen|weg|zurueck)$/;

  // passende Straße zu einem gesprochenen Namen
  function matchStreet(raw, streets) {
    const key = norm(raw);
    if (key.length < 3 || !streets || !streets.length) return null;
    const exact = streets.filter(function (s) { return norm(s) === key; })[0];
    if (exact) return exact;
    const fz = matchKnown(raw, streets);
    if (fz) return fz;
    if (key.length >= 4) {                                   // "Sebastian" passt zu "Sebastianstraße"
      const pre = streets.filter(function (s) { return norm(s).indexOf(key) === 0; });
      if (pre.length === 1) return pre[0];
    }
    return null;
  }

  // Gesprochenen Text zerlegen. Ergebnis: { cmd: 'undo' | null, ops: [{ street, raw, nr, count }] }
  // street: erkannte bekannte Straße (oder null = aktuelle Straße), raw: gesprochener Straßenname, wenn unbekannt
  function parseSpeech(text, streets) {
    let t = String(text || '').toLowerCase().replace(/[×]/g, ' x').replace(/[,.;:!?"„“]/g, ' ').replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
    if (!t) return { cmd: null, ops: [] };
    if (t.split(' ').every(function (w) { return UNDO.test(w) || w === 'bitte'; })) return { cmd: 'undo', ops: [] };
    const toks = t.split(' ').map(function (w) {
      if (/^\d+[a-h]?$/.test(w)) return { n: w };
      const xm = w.match(/^x(\d+)$/); if (xm) return { cnt: parseInt(xm[1], 10) };
      const wn = wordNum(w); if (wn !== null) return { n: String(wn) };
      const mm = w.match(/^(.+)mal$/); if (mm && (wordNum(mm[1]) || /^\d+$/.test(mm[1]))) return { cnt: wordNum(mm[1]) || parseInt(mm[1], 10) };
      if (w === 'doppelt') return { cnt: 2 };
      return { w: w };
    });
    const ops = []; let words = [], street = null, raw = null, last = null, pendCat = null;
    function flushWords() {
      if (!words.length) return;
      const r = words.join(' '); words = [];
      const m = matchStreet(r, streets);
      if (m) { street = m; raw = null; } else { street = null; raw = r.replace(/(^|\s)\w/g, function (c) { return c.toUpperCase(); }); }
    }
    for (let i = 0; i < toks.length; i++) {
      const k = toks[i];
      if (k.w !== undefined) {
        if (k.w === 'brief' || k.w === 'briefe' || k.w === 'mal' || FILL[k.w]) continue;
        if (CAT[k.w] && last && !words.length) { last.cat = CAT[k.w]; continue; }      // "16 Paket"
        if (CAT_BEFORE[k.w] && !words.length) { pendCat = CAT[k.w]; continue; }           // "Paket Lindenallee 9", "Paket 16"
        if (/^[a-h]$/.test(k.w) && last && !/[a-h]$/.test(last.nr)) { last.nr += k.w; continue; }   // "12 a"
        words.push(k.w); continue;
      }
      if (k.cnt) { if (last) last.count = k.cnt; continue; }
      const nx = toks[i + 1] || {}, pv = toks[i - 1] || {};
      const num = parseInt(k.n, 10);
      if (last && /^\d+$/.test(k.n) && num <= 20 && ((nx.w === 'brief' || nx.w === 'briefe') || pv.w === 'mal')) { last.count = num; continue; }
      if (last && /^\d+$/.test(k.n) && num <= 20 && nx.w && CAT[nx.w] && nx.w !== 'groß' && nx.w !== 'gross') { last.count = num; last.cat = CAT[nx.w]; i++; continue; }   // "16, zwei Pakete"
      flushWords();
      last = { street: street, raw: raw, nr: k.n, count: 1 };
      if (pendCat) { last.cat = pendCat; pendCat = null; }
      ops.push(last);
    }
    if (!ops.length && words.length) { flushWords(); return { cmd: null, ops: [], street: street, raw: raw }; }  // nur Straße gesagt
    return { cmd: null, ops: ops };
  }

  // Aus mehreren Hör-Varianten der Spracherkennung die nehmen, die am besten zur Route passt.
  // alts: Texte (beste zuerst), streets: bekannte Straßennamen, nrsFor(straße|null): bekannte Hausnummern dieser Straße
  function pickSpeech(alts, streets, nrsFor) {
    let best = null, bestScore = -Infinity;
    (alts || []).forEach(function (text, i) {
      text = String(text || '').trim(); if (!text) return;
      const r = parseSpeech(text, streets || []);
      let sc = -i * 0.5;                                     // Reihenfolge des iPhones zählt ein wenig
      if (r.cmd) sc += 3;
      else if (!r.ops.length) sc += r.street ? 2 : -3;
      r.ops.forEach(function (o) {
        sc += 1;
        if (o.street) sc += 3; else if (o.raw) sc -= 2;
        const known = nrsFor ? (nrsFor(o.street) || []) : [];
        if (known.map(function (x) { return String(x).toLowerCase(); }).indexOf(String(o.nr).toLowerCase()) >= 0) sc += 3;
      });
      if (sc > bestScore) { best = text; bestScore = sc; }
    });
    return best === null ? '' : best;
  }

  const api = { norm: norm, lev: lev, matchKnown: matchKnown, parse: parse, parseSpeech: parseSpeech, pickSpeech: pickSpeech, matchStreet: matchStreet, wordNum: wordNum,
                addrKey: addrKey, cmpNr: cmpNr, sortNumbers: sortNumbers, nrParts: nrParts };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.AddrParser = api;
})(typeof window !== 'undefined' ? window : globalThis);
