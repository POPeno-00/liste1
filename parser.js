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
    return list.slice().sort(up);
  }

  const api = { norm: norm, lev: lev, matchKnown: matchKnown, parse: parse,
                addrKey: addrKey, cmpNr: cmpNr, sortNumbers: sortNumbers, nrParts: nrParts };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.AddrParser = api;
})(typeof window !== 'undefined' ? window : globalThis);
