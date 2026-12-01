// Membuat lapisan jalan tambahan dari data jalan BIG (RBI): HANYA bagian yang tidak ada di OSM.
//   node tools/jalan_big.js <roads_BIG.geojson> [jarakMin_m=20] > data/samarinda_jalan_big.json
// Bagian BIG yang ≤ jarakMin dari jalan OSM dianggap jalan yang sama (sering bergeser 5–30 m) dan dibuang.
// Ujung potongan yang dekat simpul OSM disambungkan ke simpul itu supaya simpang terbentuk.
const fs = require('fs'), path = require('path'), vm = require('vm');
const REPO = path.resolve(__dirname, '..'), CORE = require(REPO + '/src/core.js');
const [, , fBig, dMinArg] = process.argv, DMIN = +(dMinArg || 20);
const APP = fs.readFileSync(REPO + '/src/app.js', 'utf8');
const ambil = n => { const i = APP.indexOf('function ' + n + '('); let d = 0; for (let k = APP.indexOf('{', i); k < APP.length; k++) { if (APP[k] === '{') d++; else if (APP[k] === '}' && --d === 0) return APP.slice(i, k + 1); } };
const sb = { Float64Array, Math }; vm.createContext(sb); vm.runInContext(ambil('decodeJalan'), sb);
const D = sb.decodeJalan(JSON.parse(fs.readFileSync(REPO + '/data/samarinda_jalan.json')));
const lat0 = -0.5, lon0 = 117.15, P = CORE.makeProj(lat0, lon0), inv = (x, y) => [lat0 + y / 110574, lon0 + x / (111320 * Math.cos(lat0 * Math.PI / 180))];
// indeks sampel OSM (tiap 3 m) dan simpul OSM
const cs = 25, G = new Map(), GN = new Map(), key = (x, y) => Math.floor(x / cs) + ',' + Math.floor(y / cs);
const put = (M, x, y, v) => { const k = key(x, y); (M.get(k) || M.set(k, []).get(k)).push(v); };
const XY = new Float64Array(D.lat.length * 2); for (let i = 0; i < D.lat.length; i++) { const q = P.fwd(D.lat[i], D.lon[i]); XY[2 * i] = q[0]; XY[2 * i + 1] = q[1]; put(GN, q[0], q[1], i); }
for (const w of D.ways) for (let k = 1; k < w.nodes.length; k++) {
  const a = w.nodes[k - 1], b = w.nodes[k], ax = XY[2 * a], ay = XY[2 * a + 1], dx = XY[2 * b] - ax, dy = XY[2 * b + 1] - ay, n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 3));
  for (let j = 0; j <= n; j++) put(G, ax + dx * j / n, ay + dy * j / n, [ax + dx * j / n, ay + dy * j / n]);
}
const near = (M, x, y, r, f) => { let best = null, bd = r; const i0 = Math.floor(x / cs), j0 = Math.floor(y / cs), m = Math.ceil(r / cs);
  for (let i = i0 - m; i <= i0 + m; i++) for (let j = j0 - m; j <= j0 + m; j++) for (const v of M.get(i + ',' + j) || []) { const p = f(v), d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; best = v; } } return { v: best, d: bd }; };
const big = JSON.parse(fs.readFileSync(fBig));
const out = []; let tot = 0, ambilM = 0;
for (const f of big.features) {
  const g = f.geometry, L = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
  for (const l of L) {
    const s = []; // sampel tiap 4 m
    for (let k = 1; k < l.length; k++) { const a = P.fwd(l[k - 1][1], l[k - 1][0]), b = P.fwd(l[k][1], l[k][0]), n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4)); for (let j = (k === 1 ? 0 : 1); j <= n; j++) s.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]); }
    const baru = s.map(p => near(G, p[0], p[1], DMIN, v => v).v === null);
    for (let i = 1; i < s.length; i++) tot += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]);
    for (let i = 0; i < s.length;) {
      if (!baru[i]) { i++; continue; }
      let j = i; while (j + 1 < s.length && baru[j + 1]) j++;
      const a = Math.max(0, i - 1), b = Math.min(s.length - 1, j + 1), pts = s.slice(a, b + 1);
      let len = 0; for (let k = 1; k < pts.length; k++) len += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
      if (len >= 15) {
        // sederhanakan: buang titik segaris (simpangan < 0,7 m)
        const sim = [pts[0]]; for (let k = 1; k < pts.length - 1; k++) { const A = sim[sim.length - 1], B = pts[k + 1], C = pts[k], dx = B[0] - A[0], dy = B[1] - A[1], dl = Math.hypot(dx, dy) || 1; if (Math.abs((C[0] - A[0]) * dy - (C[1] - A[1]) * dx) / dl > 0.7) sim.push(C); } sim.push(pts[pts.length - 1]);
        const ujung = [sim[0], sim[sim.length - 1]].map(p => { const r = near(GN, p[0], p[1], DMIN + 10, i2 => [XY[2 * i2], XY[2 * i2 + 1]]); return r.v === null ? null : r.v + 1; });
        out.push({ hw: 'big', name: '', u: ujung, p: sim.map(q => inv(q[0], q[1]).map(v => +v.toFixed(6))) }); ambilM += len;
      }
      i = j + 1;
    }
  }
}
process.stdout.write(JSON.stringify({ v: 1, sumber: 'BIG RBI Ruas Jalan (bagian yang tidak ada di OSM, jarak > ' + DMIN + ' m)', dibuat: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC', jarakMin: DMIN, osmDibuat: D.dibuat, ways: out }));
process.stderr.write(`BIG total ${(tot / 1000).toFixed(0)} km; diambil ${(ambilM / 1000).toFixed(0)} km dalam ${out.length} potongan; ujung tersambung ke OSM: ${out.reduce((a, w) => a + w.u.filter(Boolean).length, 0)}\n`);
