/* Planlift mesh core: polygon modelling on {v: [[x,y,z]], f: [[vertex ids, counter-clockwise]], k: [face colour or null]}.
   Every operation returns a new mesh. Pure functions, no DOM, no three.js. */
const Poly = (() => {
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = a => Math.hypot(a[0], a[1], a[2]), unit = a => { const l = len(a) || 1; return mul(a, 1 / l); }, lerp = (a, b, t) => add(a, mul(sub(b, a), t));
  const mean = p => mul(p.reduce(add, [0, 0, 0]), 1 / p.length), ek = (a, b) => a < b ? a + '_' + b : b + '_' + a, ends = k => k.split('_').map(Number);
  const make = (v, f, k) => ({ v, f, k: f.map((_, i) => (k && k[i]) || null) });
  const area2 = p => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0);
  function normalOf(p) { let n = [0, 0, 0]; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]); } return unit(n); }
  const pts = (g, i) => g.f[i].map(j => g.v[j]), normal = (g, i) => normalOf(pts(g, i));
  function edges(g) { const m = new Map(); g.f.forEach((f, i) => f.forEach((a, j) => { const b = f[(j + 1) % f.length], k = ek(a, b); let e = m.get(k); if (!e) m.set(k, e = { k, a, b, f: [] }); e.f.push(i); })); return m; }
  function halves(g) { const m = new Map(); g.f.forEach((f, i) => f.forEach((a, j) => m.set(a + '_' + f[(j + 1) % f.length], i))); return m; }
  const closed = g => { const h = new Map(); for (const f of g.f) for (let j = 0; j < f.length; j++) { const k = f[j] + '_' + f[(j + 1) % f.length]; h.set(k, (h.get(k) || 0) + 1); } for (const [k, n] of h) { const [a, b] = ends(k); if (n !== 1 || h.get(b + '_' + a) !== 1) return false; } return g.f.length > 0; };
  function compact(g) { // drop collapsed faces and unused points
    const f = [], k = [], map = new Map(), v = []; g.f.forEach((q, i) => { const r = q.filter((a, j) => a !== q[(j + 1) % q.length]); if (new Set(r).size !== r.length || r.length < 3) return; f.push(r); k.push(g.k[i]); });
    const F = f.map(q => q.map(a => { if (!map.has(a)) { map.set(a, v.length); v.push(g.v[a]); } return map.get(a); })); return { g: make(v, F, k), map };
  }

  /* ---------- triangles ---------- */
  function ears(p) { // triangulate one polygon, concave allowed -> index triples
    const n = p.length; if (n === 3) return [[0, 1, 2]]; const N = normalOf(p), a = Math.abs(N[0]) > Math.abs(N[1]) ? (Math.abs(N[0]) > Math.abs(N[2]) ? 0 : 2) : Math.abs(N[1]) > Math.abs(N[2]) ? 1 : 2, u = (a + 1) % 3, w = (a + 2) % 3, s = N[a] < 0 ? -1 : 1, q = p.map(c => [c[u] * s, c[w]]);
    const t = (A, B, C) => (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]); const out = [], id = p.map((_, i) => i);
    while (id.length > 3) {
      let best = -1, bs = -1; for (let i = 0; i < id.length; i++) { const A = q[id[(i + id.length - 1) % id.length]], B = q[id[i]], C = q[id[(i + 1) % id.length]], cr = t(A, B, C); if (cr <= 1e-14) continue;
        if (id.some((j, m) => { if (m === i || m === (i + 1) % id.length || m === (i + id.length - 1) % id.length) return false; const P = q[j]; return t(A, B, P) >= -1e-14 && t(B, C, P) >= -1e-14 && t(C, A, P) >= -1e-14 && !(P[0] === A[0] && P[1] === A[1]) && !(P[0] === C[0] && P[1] === C[1]); })) continue;
        const d = (x, y) => Math.hypot(x[0] - y[0], x[1] - y[1]), qn = cr / (d(A, B) ** 2 + d(B, C) ** 2 + d(C, A) ** 2); if (qn > bs) { bs = qn; best = i; } if (n > 60) break; }
      if (best < 0) best = id.findIndex((_, i) => Math.abs(t(q[id[(i + id.length - 1) % id.length]], q[id[i]], q[id[(i + 1) % id.length]])) < 1e-12); if (best < 0) best = 0;
      out.push([id[(best + id.length - 1) % id.length], id[best], id[(best + 1) % id.length]]); id.splice(best, 1);
    }
    out.push(id); return out;
  }
  function triangles(g) { const t = [], of = []; g.f.forEach((f, i) => { for (const e of ears(pts(g, i))) { t.push(e.map(j => f[j])); of.push(i); } }); return { t, of }; }
  const volume = g => triangles(g).t.reduce((s, [a, b, c]) => s + dot(g.v[a], cross(g.v[b], g.v[c])) / 6, 0);
  const flip = (g, sel) => ({ ...g, f: g.f.map((f, i) => !sel || sel.has(i) ? f.slice().reverse() : f) }), outward = g => volume(g) < 0 ? flip(g) : g;
  function bounds(g) { const a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9]; for (const p of g.v) for (let i = 0; i < 3; i++) { a[i] = Math.min(a[i], p[i]); b[i] = Math.max(b[i], p[i]); } return [a, b]; }

  function weld(g, eps = 1e-5) {
    const cell = new Map(), to = [], v = [], q = x => Math.floor(x / eps / 2); g.v.forEach((p, i) => { const c = p.map(q); for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) for (const j of cell.get([c[0] + x, c[1] + y, c[2] + z].join()) || []) if (len(sub(v[j], p)) <= eps) { to[i] = j; return; } to[i] = v.length; const k = c.join(); cell.has(k) ? cell.get(k).push(v.length) : cell.set(k, [v.length]); v.push(p); });
    return compact(make(v, g.f.map(f => f.map(a => to[a])), g.k)).g;
  }

  /* ---------- starting shapes, one metre or less, centred ---------- */
  function ring(n, r, y, ph = 0) { return Array.from({ length: n }, (_, i) => { const a = (i + ph) / n * 2 * Math.PI; return [Math.cos(a) * r, y, -Math.sin(a) * r]; }); } // counter-clockwise seen from above
  function prim(s, n = 24) {
    if (s === 'plane') return make([[-.5, 0, .5], [.5, 0, .5], [.5, 0, -.5], [-.5, 0, -.5]], [[0, 1, 2, 3]]);
    if (s === 'wedge') return make([[-.5, -.5, -.5], [.5, -.5, -.5], [.5, -.5, .5], [-.5, -.5, .5], [-.5, .5, -.5], [.5, .5, -.5]], [[0, 1, 2, 3], [0, 4, 5, 1], [3, 2, 5, 4], [0, 3, 4], [1, 5, 2]]);
    if (s === 'cylinder') { const v = [...ring(n, .5, -.5), ...ring(n, .5, .5)], f = [Array.from({ length: n }, (_, i) => n - 1 - i), Array.from({ length: n }, (_, i) => n + i)]; for (let i = 0; i < n; i++) { const j = (i + 1) % n; f.push([i, j, n + j, n + i]); } return make(v, f); }
    if (s === 'cone') { const v = [...ring(n, .5, -.5), [0, .5, 0]], f = [Array.from({ length: n }, (_, i) => n - 1 - i)]; for (let i = 0; i < n; i++) f.push([i, (i + 1) % n, n]); return make(v, f); }
    if (s === 'ball') { const p = []; for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + i / 10 * Math.PI; p.push([i % 10 ? Math.cos(a) * .5 : 0, Math.sin(a) * .5]); } return spin(p, 16); }
    if (s === 'ring') return spin(Array.from({ length: 10 }, (_, i) => [.36 + .14 * Math.cos(i / 10 * 2 * Math.PI), .14 * Math.sin(i / 10 * 2 * Math.PI)]), n, true);
    if (s === 'pipe') return spin([[.4, -.5], [.5, -.5], [.5, .5], [.4, .5]], n, true);
    return make([[-.5, -.5, .5], [.5, -.5, .5], [.5, -.5, -.5], [-.5, -.5, -.5], [-.5, .5, .5], [.5, .5, .5], [.5, .5, -.5], [-.5, .5, -.5]], [[3, 2, 1, 0], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]);
  }
  /* ---------- sketches to solids: 2D points [x, y] ---------- */
  function solid(p, d) { if (area2(p) < 0) p = p.slice().reverse(); const n = p.length, v = [...p.map(q => [q[0], q[1], d / 2]), ...p.map(q => [q[0], q[1], -d / 2])], f = [p.map((_, i) => i), p.map((_, i) => 2 * n - 1 - i)]; for (let i = 0; i < n; i++) { const j = (i + 1) % n; f.push([i, n + i, n + j, j]); } return make(v, f); }
  function spin(p, n = 24, loop) { // revolve around the vertical axis
    const v = [], at = p.map(([x, y]) => { const s = v.length; if (Math.abs(x) < 1e-6) { v.push([0, y, 0]); return () => s; } v.push(...ring(n, Math.abs(x), y)); return i => s + i % n; }), f = [], m = p.length;
    for (let i = 0; i < (loop ? m : m - 1); i++) { const A = at[i], B = at[(i + 1) % m]; for (let j = 0; j < n; j++) f.push([A(j), A(j + 1), B(j + 1), B(j)]); } let g = compact(make(v, f)).g;
    if (!loop) { const E = edges(g), open = [...E.values()].filter(e => e.f.length === 1); if (open.length) { const t = fillHoles(g); if (p.every((q, i) => !i || true) && p.length === 2 && p[0][1] === p[1][1]) return g; g = t; } } return outward(g);
  }
  function sweep(p, r, n = 12, loop) { // round bar along a drawn line
    const m = p.length, v = [], f = []; for (let i = 0; i < m; i++) {
      const a = p[(i + m - 1) % m], b = p[i], c = p[(i + 1) % m], d1 = unit([b[0] - a[0], b[1] - a[1], 0]), d2 = unit([c[0] - b[0], c[1] - b[1], 0]), s = !loop && i === 0 ? d2 : !loop && i === m - 1 ? d1 : unit(add(d1, d2)), k = 1 / Math.max(.35, dot(s, !loop && i === 0 ? d2 : d1)), N = [-s[1], s[0], 0];
      for (let j = 0; j < n; j++) { const t = j / n * 2 * Math.PI; v.push([b[0] + N[0] * Math.cos(t) * r * k, b[1] + N[1] * Math.cos(t) * r * k, Math.sin(t) * r]); } }
    for (let i = 0; i < (loop ? m : m - 1); i++) for (let j = 0; j < n; j++) { const q = (i + 1) % m, k = (j + 1) % n; f.push([i * n + j, q * n + j, q * n + k, i * n + k]); }
    if (!loop) f.push(Array.from({ length: n }, (_, j) => j), Array.from({ length: n }, (_, j) => (m - 1) * n + n - 1 - j)); return outward(make(v, f));
  }

  /* ---------- face operations ---------- */
  function extrude(g, sel, d) {
    if (!sel.size) return 'Select one or more faces to extrude.'; const E = edges(g), v = g.v.slice(), up = new Map(), f = g.f.slice(), k = g.k.slice(), dir = new Map(); let lone = true;
    for (const i of sel) { const n = normal(g, i); for (const a of g.f[i]) (dir.get(a) || dir.set(a, []).get(a)).push(n); }
    for (const [a, ns] of dir) { const n = unit(ns.reduce(add)), s = Math.max(.3, dot(n, ns[0])); up.set(a, v.length); v.push(add(g.v[a], mul(n, d / s))); }
    for (const i of sel) g.f[i].forEach((a, j) => { const b = g.f[i][(j + 1) % g.f[i].length], e = E.get(ek(a, b)), inner = e.f.filter(q => sel.has(q)).length; if (inner > 1) return; if (e.f.length > 1) lone = false; f.push([a, b, up.get(b), up.get(a)]); k.push(g.k[i]); });
    if (lone && !closed(g)) for (const i of sel) { f.push(g.f[i].slice().reverse()); k.push(g.k[i]); } // a loose sheet becomes a solid
    for (const i of sel) f[i] = g.f[i].map(a => up.get(a)); return tidy(make(v, f, k), sel);
  }
  const tidy = (g, faces) => { const keep = g.f.map((f, i) => i), c = compact(g); if (c.g.f.length === g.f.length) return { g: c.g, sel: [...faces] }; return { g: c.g, sel: [] }; };
  function inner(p, n, t) { return p.map((b, i) => { const a = p[(i + p.length - 1) % p.length], c = p[(i + 1) % p.length], x = unit(cross(n, sub(b, a))), y = unit(cross(n, sub(c, b))); return add(b, mul(add(x, y), t / Math.max(.15, 1 + dot(x, y)))); }); }
  const room = p => Math.min(...p.map((a, i) => len(sub(a, p[(i + 1) % p.length])))) / 2.05;
  function inset(g, sel, t) {
    if (!sel.size) return 'Select one or more faces to inset.'; const v = g.v.slice(), f = g.f.slice(), k = g.k.slice(); for (const i of sel) { const p = pts(g, i), q = inner(p, normal(g, i), Math.min(t, room(p))), s = v.length; v.push(...q); g.f[i].forEach((a, j) => { const m = g.f[i].length; f.push([a, g.f[i][(j + 1) % m], s + (j + 1) % m, s + j]); k.push(g.k[i]); }); f[i] = q.map((_, j) => s + j); } return { g: make(v, f, k), sel: [...sel] };
  }
  function bevel(g, t) { // every edge becomes a flat strip
    if (!closed(g)) return 'Bevel needs a closed shape. Fill the open holes first.'; const H = halves(g), v = [], f = [], k = [], at = []; let m = t; g.f.forEach((_, i) => { m = Math.min(m, room(pts(g, i))); });
    g.f.forEach((q, i) => { const o = {}; inner(pts(g, i), normal(g, i), m).forEach((p, j) => { o[q[j]] = v.length; v.push(p); }); at.push(o); f.push(q.map(a => o[a])); k.push(g.k[i]); });
    for (const [h, i] of H) { const [a, b] = ends(h); if (a > b) continue; const j = H.get(b + '_' + a); f.push([at[i][b], at[i][a], at[j][a], at[j][b]]); k.push(g.k[i]); }
    const seen = new Set(); g.f.forEach((q, i) => q.forEach(a => { if (seen.has(a)) return; seen.add(a); const r = []; let c = i, n = 0; do { r.push(at[c][a]); const F = g.f[c], p = F[(F.indexOf(a) + F.length - 1) % F.length]; c = H.get(a + '_' + p); } while (c !== i && c !== undefined && ++n < 99); if (r.length > 2) { f.push(r); k.push(g.k[i]); } })); return { g: weld(make(v, f, k), 1e-7), sel: [] };
  }
  function splitIn(g, mids, skip) { return g.f.map((f, i) => skip.has(i) ? null : f.flatMap((a, j) => { const b = f[(j + 1) % f.length], m = mids.get(ek(a, b)); return m ? [a, ...(m.a === a ? m.ids : m.ids.slice().reverse())] : [a]; })); }
  function subdivide(g, sel) {
    if (!sel.size) return 'Select one or more faces to divide.'; const v = g.v.slice(), mids = new Map(); for (const i of sel) g.f[i].forEach((a, j) => { const b = g.f[i][(j + 1) % g.f[i].length], k = ek(a, b); if (!mids.has(k)) { mids.set(k, { a, ids: [v.length] }); v.push(lerp(g.v[a], g.v[b], .5)); } });
    const rest = splitIn(g, mids, sel), f = [], k = [], out = []; rest.forEach((q, i) => { if (q) { f.push(q); k.push(g.k[i]); } }); for (const i of sel) { const c = v.length, q = g.f[i], m = q.length; v.push(mean(pts(g, i))); q.forEach((a, j) => { out.push(f.length); f.push([a, mids.get(ek(a, q[(j + 1) % m])).ids[0], c, mids.get(ek(q[(j + m - 1) % m], a)).ids[0]]); k.push(g.k[i]); }); } return { g: make(v, f, k), sel: out };
  }
  function bridge(g, sel) {
    const [x, y] = [...sel]; if (sel.size !== 2 || g.f[x].length !== g.f[y].length) return 'Select two faces with the same number of sides to bridge.'; const A = g.f[x], B = g.f[y], n = A.length; if (A.some(a => B.includes(a))) return 'Those two faces already touch.'; let best = 0, bd = 1e99;
    for (let s = 0; s < n; s++) { let d = 0; for (let i = 0; i < n; i++) d += len(sub(g.v[A[i]], g.v[B[(s - i + 2 * n) % n]])); if (d < bd) { bd = d; best = s; } } const b = i => B[(best - i + 2 * n) % n], f = g.f.filter((_, i) => !sel.has(i)), k = g.k.filter((_, i) => !sel.has(i)), out = []; for (let i = 0; i < n; i++) { out.push(f.length); f.push([A[i], A[(i + 1) % n], b(i + 1), b(i)]); k.push(g.k[x]); } return { g: make(g.v, f, k), sel: out };
  }
  function remove(g, sel, mode) { const ok = f => mode === 'vert' ? !f.some(a => sel.has(a)) : !f.some((a, j) => sel.has(ek(a, f[(j + 1) % f.length]))), keep = g.f.map((f, i) => mode === 'face' ? !sel.has(i) : ok(f)); if (!keep.some(Boolean)) return 'That would remove everything. Delete the whole shape instead.'; return { g: compact(make(g.v, g.f.filter((_, i) => keep[i]), g.k.filter((_, i) => keep[i]))).g, sel: [] }; }

  /* ---------- edge and point operations ---------- */
  function loopCut(g, key, n = 1) { // cut around the strip of quads that crosses an edge
    const E = edges(g), e0 = E.get(key); if (!e0) return 'Select an edge to cut across.'; const cuts = new Map([[key, [e0.a, e0.b]]]), quads = new Map();
    for (const s of e0.f) { let pr = [e0.a, e0.b], c = s; while (c !== undefined && g.f[c].length === 4 && !quads.has(c)) { const F = g.f[c], i = F.indexOf(pr[0]), fw = F[(i + 1) % 4] === pr[1], S = fw ? F[(i + 3) % 4] : F[(i + 1) % 4], R = F[(i + 2) % 4], k = ek(S, R); quads.set(c, [pr[0], pr[1], R, S, fw]); if (cuts.has(k)) break; cuts.set(k, [S, R]); pr = [S, R]; const o = E.get(k).f; c = o.length === 2 ? o.find(z => z !== c) : undefined; } }
    if (!quads.size) return 'A loop cut needs four-sided faces beside that edge.'; const v = g.v.slice(), mids = new Map(); for (const [k, [p, q]] of cuts) { const ids = []; for (let i = 1; i <= n; i++) { ids.push(v.length); v.push(lerp(g.v[p], g.v[q], i / (n + 1))); } mids.set(k, { a: p, ids }); }
    const f = [], k = [], out = new Set(); splitIn(g, mids, new Set(quads.keys())).forEach((q, i) => { if (q) { f.push(q); k.push(g.k[i]); } }); const row = (p, q) => { const m = mids.get(ek(p, q)); return [p, ...(m.a === p ? m.ids : m.ids.slice().reverse()), q]; };
    for (const [c, [p, q, r, s, fw]] of quads) { const a = row(p, q), b = row(s, r); for (let i = 0; i <= n; i++) { const z = [a[i], a[i + 1], b[i + 1], b[i]]; f.push(fw ? z : z.reverse()); k.push(g.k[c]); if (i) out.add(ek(a[i], b[i])); } } return { g: make(v, f, k), sel: [...out], mode: 'edge' };
  }
  function loop(g, key) { // follow an edge straight through four-way corners
    const E = edges(g), at = new Map(); for (const e of E.values()) for (const a of [e.a, e.b]) (at.get(a) || at.set(a, []).get(a)).push(e); const out = new Set([key]), e0 = E.get(key); if (!e0) return out;
    for (let v of [e0.a, e0.b]) { let e = e0; for (;;) { const l = at.get(v); if (l.length !== 4 && !(e.f.length === 1 && l.filter(x => x.f.length === 1).length === 2)) break; const x = e.f.length === 1 ? l.find(q => q !== e && q.f.length === 1) : l.find(q => q !== e && !q.f.some(i => e.f.includes(i))); if (!x || out.has(x.k)) break; out.add(x.k); v = x.a === v ? x.b : x.a; e = x; } } return out;
  }
  function pull(g, sel, d) { // extrude open edges into new faces
    const E = edges(g), open = [...sel].map(k => E.get(k)).filter(e => e && e.f.length === 1); if (!open.length) return 'Only open edges can be extruded. To grow a solid, extrude a face.'; const v = g.v.slice(), up = new Map(), f = g.f.slice(), k = g.k.slice(), out = [], dir = new Map();
    for (const e of open) { const n = cross(sub(...(g.f[e.f[0]].indexOf(e.b) === (g.f[e.f[0]].indexOf(e.a) + 1) % g.f[e.f[0]].length ? [g.v[e.b], g.v[e.a]] : [g.v[e.a], g.v[e.b]])), normal(g, e.f[0])); for (const a of [e.a, e.b]) (dir.get(a) || dir.set(a, []).get(a)).push(unit(n)); }
    for (const [a, ns] of dir) { up.set(a, v.length); v.push(add(g.v[a], mul(unit(ns.reduce(add)), d))); } for (const e of open) { const F = g.f[e.f[0]], fw = F[(F.indexOf(e.a) + 1) % F.length] === e.b, [a, b] = fw ? [e.a, e.b] : [e.b, e.a]; f.push([b, a, up.get(a), up.get(b)]); k.push(g.k[e.f[0]]); out.push(ek(up.get(a), up.get(b))); } return { g: make(v, f, k), sel: out };
  }
  function dissolve(g, sel) { // remove edges but keep the surface
    let f = g.f.slice(), k = g.k.slice(), did = 0; for (const key of sel) { const [a, b] = ends(key), i = f.findIndex(q => q && q.some((x, j) => x === a && q[(j + 1) % q.length] === b)), j = f.findIndex(q => q && q.some((x, m) => x === b && q[(m + 1) % q.length] === a)); if (i < 0 || j < 0 || i === j) continue; const turn = (q, s) => [...q.slice(q.indexOf(s)), ...q.slice(0, q.indexOf(s))], A = turn(f[i], b), B = turn(f[j], a), m = [...A, ...B.slice(1, -1)]; if (new Set(m).size !== m.length) continue; f[i] = m; f[j] = null; did++; }
    if (!did) return 'Those edges cannot be dissolved.'; const r = make(g.v, f.filter(Boolean), k.filter((_, i) => f[i])), use = new Map(); r.f.forEach((q, i) => q.forEach(a => (use.get(a) || use.set(a, []).get(a)).push(i))); r.f = r.f.map(q => { const t = q.filter((a, j) => { if (use.get(a).length > 2) return true; const p = g.v[q[(j + q.length - 1) % q.length]], n = g.v[q[(j + 1) % q.length]]; return len(cross(unit(sub(g.v[a], p)), unit(sub(n, g.v[a])))) > 1e-4; }); return t.length > 2 ? t : q; }); return { g: compact(r).g, sel: [] };
  }
  function holes(g) { const nx = new Map(), out = []; for (const e of edges(g).values()) if (e.f.length === 1) { const F = g.f[e.f[0]], fw = F[(F.indexOf(e.a) + 1) % F.length] === e.b; nx.set(fw ? e.b : e.a, fw ? e.a : e.b); } while (nx.size) { const s = nx.keys().next().value, l = []; let a = s; while (nx.has(a)) { l.push(a); const b = nx.get(a); nx.delete(a); a = b; } if (a === s && l.length > 2) out.push(l); } return out; }
  function fillHoles(g, verts) { const H = holes(g).filter(l => !verts || !verts.size || l.some(a => verts.has(a))); return H.length ? make(g.v, g.f.concat(H), g.k.concat(H.map(() => null))) : g; }
  function fill(g, verts) { const n = g.f.length, r = fillHoles(g, verts); return r === g ? 'There is no open hole there to fill.' : { g: r, sel: r.f.map((_, i) => i).slice(n), mode: 'face' }; }
  function merge(g, verts) { if (verts.size < 2) return 'Select two or more points to merge.'; const a = [...verts], v = g.v.slice(), c = mean(a.map(i => v[i])); v[a[0]] = c; const r = compact(make(v, g.f.map(f => f.map(i => verts.has(i) ? a[0] : i)), g.k)); return r.g.f.length ? { g: r.g, sel: r.map.has(a[0]) ? [r.map.get(a[0])] : [] } : 'That would collapse the whole shape.'; }
  function mirror(g) { // keep the right half and reflect it
    const v = [], f = [], k = []; g.f.forEach((_, i) => { for (const t of g.f[i].length > 4 ? ears(pts(g, i)) : [g.f[i].map((_, j) => j)]) { const p = t.map(j => g.v[g.f[i][j]]), q = []; p.forEach((a, j) => { const b = p[(j + 1) % p.length]; if (a[0] >= -1e-7) q.push(a); if ((a[0] < -1e-7 && b[0] > 1e-7) || (a[0] > 1e-7 && b[0] < -1e-7)) { const c = lerp(a, b, a[0] / (a[0] - b[0])); c[0] = 0; q.push(c); } }); if (q.length < 3 || q.every(a => Math.abs(a[0]) < 1e-6)) continue; const s = v.length; v.push(...q, ...q.map(a => [-a[0], a[1], a[2]])); f.push(q.map((_, j) => s + j), q.map((_, j) => s + 2 * q.length - 1 - j)); k.push(g.k[i], g.k[i]); } });
    return f.length ? { g: merge2(weld(make(v, f, k), 1e-5)), sel: [] } : 'Nothing lies on the right-hand side to mirror.';
  }

  /* ---------- Catmull-Clark smoothing; src keeps track of the original face ---------- */
  function smooth(g, src) {
    src = src || g.f.map((_, i) => i); const E = edges(g), v = [], fp = g.f.map((_, i) => mean(pts(g, i))), at = g.v.map(() => ({ f: [], e: [] })); g.f.forEach((f, i) => f.forEach(a => at[a].f.push(i))); for (const e of E.values()) { e.m = lerp(g.v[e.a], g.v[e.b], .5); at[e.a].e.push(e); at[e.b].e.push(e); }
    g.v.forEach((p, i) => { const { f, e } = at[i], open = e.filter(x => x.f.length === 1), n = e.length; if (!n) return v.push(p); if (open.length) return v.push(open.length === 2 ? add(mul(p, .5), mul(add(open[0].m, open[1].m), .25)) : p); v.push(mul(add(add(mean(f.map(j => fp[j])), mul(mean(e.map(x => x.m)), 2)), mul(p, n - 3)), 1 / n)); });
    for (const e of E.values()) { e.i = v.length; v.push(e.f.length === 2 ? mean([g.v[e.a], g.v[e.b], fp[e.f[0]], fp[e.f[1]]]) : e.m); } const f = [], k = [], s = []; g.f.forEach((q, i) => { const c = v.length, m = q.length; v.push(fp[i]); q.forEach((a, j) => { f.push([a, E.get(ek(a, q[(j + 1) % m])).i, c, E.get(ek(q[(j + m - 1) % m], a)).i]); k.push(g.k[i]); s.push(src[i]); }); }); return { g: make(v, f, k), src: s };
  }

  /* ---------- solid booleans by BSP trees ---------- */
  const EPS = 1e-6;
  class Node3 {
    constructor(p) { this.pl = null; this.a = this.b = null; this.p = []; if (p) this.build(p); }
    static split(pl, p, cf, cb, f, b) { let t = 0; const ty = p.v.map(q => { const d = dot(pl.n, q) - pl.w, s = d < -EPS ? 2 : d > EPS ? 1 : 0; t |= s; return s; }); if (!t) return (dot(pl.n, p.pl.n) > 0 ? cf : cb).push(p); if (t === 1) return f.push(p); if (t === 2) return b.push(p); const F = [], B = []; p.v.forEach((q, i) => { const j = (i + 1) % p.v.length, r = p.v[j]; if (ty[i] !== 2) F.push(q); if (ty[i] !== 1) B.push(q); if ((ty[i] | ty[j]) === 3) { const x = lerp(q, r, (pl.w - dot(pl.n, q)) / dot(pl.n, sub(r, q))); F.push(x); B.push(x); } }); if (F.length > 2) f.push({ ...p, v: F }); if (B.length > 2) b.push({ ...p, v: B }); }
    invert() { const st = [this]; while (st.length) { const n = st.pop(); n.p = n.p.map(flipP); if (n.pl) n.pl = { n: mul(n.pl.n, -1), w: -n.pl.w }; [n.a, n.b] = [n.b, n.a]; if (n.a) st.push(n.a); if (n.b) st.push(n.b); } }
    clip(l) { if (!this.pl) return l; let f = [], b = []; for (const p of l) Node3.split(this.pl, p, f, b, f, b); f = this.a ? this.a.clip(f) : f; b = this.b ? this.b.clip(b) : []; return f.concat(b); }
    clipTo(o) { const st = [this]; while (st.length) { const n = st.pop(); n.p = o.clip(n.p); if (n.a) st.push(n.a); if (n.b) st.push(n.b); } }
    all() { const out = [], st = [this]; while (st.length) { const n = st.pop(); out.push(...n.p); if (n.a) st.push(n.a); if (n.b) st.push(n.b); } return out; }
    build(l) { const st = [[this, l]]; while (st.length) { const [n, q] = st.pop(); if (!q.length) continue; if (!n.pl) n.pl = q[q.length >> 1].pl; const f = [], b = []; for (const p of q) Node3.split(n.pl, p, n.p, n.p, f, b); if (f.length) st.push([n.a ||= new Node3(), f]); if (b.length) st.push([n.b ||= new Node3(), b]); } }
  }
  const flipP = p => ({ ...p, v: p.v.slice().reverse(), pl: { n: mul(p.pl.n, -1), w: -p.pl.w } });
  function boolean(x, y, op) { // op: cut | join | overlap
    if (!closed(x) || !closed(y)) return 'Both shapes must be closed solids. Fill any open holes first.'; const P = g => { const out = []; const { t, of } = triangles(g); t.forEach((q, i) => { const v = q.map(a => g.v[a]), c = cross(sub(v[1], v[0]), sub(v[2], v[0])); if (len(c) < 1e-12) return; const n = unit(c); out.push({ v, pl: { n, w: dot(n, v[0]) }, k: g.k[of[i]] }); }); return out; };
    const a = new Node3(P(x)), b = new Node3(P(y)); if (op === 'join') { a.clipTo(b); b.clipTo(a); b.invert(); b.clipTo(a); b.invert(); a.build(b.all()); } else if (op === 'cut') { a.invert(); a.clipTo(b); b.clipTo(a); b.invert(); b.clipTo(a); b.invert(); a.build(b.all()); a.invert(); } else { a.invert(); b.clipTo(a); b.invert(); a.clipTo(b); b.clipTo(a); a.build(b.all()); a.invert(); }
    const r = a.all(); if (!r.length) return op === 'overlap' ? 'Those shapes do not overlap.' : 'Nothing would be left.'; const v = [], f = []; for (const p of r) { f.push(p.v.map((_, i) => v.length + i)); v.push(...p.v); } return { g: merge2(stitch(weld(make(v, f, r.map(p => p.k)), 2e-5))), sel: [] };
  }
  function stitch(g) { // put a point wherever one face's corner lands on another's edge
    for (let pass = 0; pass < 3; pass++) { const open = [...edges(g).values()].filter(e => e.f.length === 1); if (!open.length) break; const cand = [...new Set(open.flatMap(e => [e.a, e.b]))], mids = new Map(); for (const e of open) { const A = g.v[e.a], d = sub(g.v[e.b], A), l = len(d), on = []; for (const c of cand) { if (c === e.a || c === e.b) continue; const w = sub(g.v[c], A), t = dot(w, d) / l / l; if (t > 1e-6 && t < 1 - 1e-6 && len(sub(w, mul(d, t))) < 4e-5) on.push([t, c]); } if (on.length) mids.set(e.k, { a: e.a, ids: on.sort((p, q) => p[0] - q[0]).map(o => o[1]) }); } if (!mids.size) break; g = compact(make(g.v, splitIn(g, mids, new Set()), g.k)).g; } return g;
  }
  function merge2(g) { // rejoin flat neighbours of the same colour where the result has a single outline
    const E = edges(g), N = g.f.map((_, i) => normal(g, i)), id = g.f.map((_, i) => i), find = i => id[i] === i ? i : id[i] = find(id[i]); for (const e of E.values()) if (e.f.length === 2 && g.k[e.f[0]] === g.k[e.f[1]] && dot(N[e.f[0]], N[e.f[1]]) > 1 - 1e-7) id[find(e.f[0])] = find(e.f[1]);
    const by = new Map(); g.f.forEach((_, i) => { const r = find(i); (by.get(r) || by.set(r, []).get(r)).push(i); }); const f = [], k = []; for (const l of by.values()) { let one = null; if (l.length > 1) { const s = new Set(l), nx = new Map(); let ok = true; for (const i of l) g.f[i].forEach((a, j) => { const b = g.f[i][(j + 1) % g.f[i].length]; if (E.get(ek(a, b)).f.filter(x => s.has(x)).length === 1) { if (nx.has(a)) ok = false; nx.set(a, b); } }); if (ok && nx.size > 2) { const st = nx.keys().next().value, o = []; let a = st; do { o.push(a); a = nx.get(a); } while (a !== st && a !== undefined && o.length <= nx.size); if (a === st && o.length === nx.size) one = o; } } if (one) { f.push(one); k.push(g.k[l[0]]); } else for (const i of l) { f.push(g.f[i]); k.push(g.k[i]); } }
    const use = new Map(); f.forEach((q, i) => q.forEach(a => (use.get(a) || use.set(a, []).get(a)).push(i))); const flat = a => use.get(a).length === 2 && use.get(a).every(i => { const q = f[i], j = q.indexOf(a), p = g.v[q[(j + q.length - 1) % q.length]], n = g.v[q[(j + 1) % q.length]]; return q.length > 3 && len(cross(unit(sub(g.v[a], p)), unit(sub(n, g.v[a])))) < 1e-5; }), gone = new Set([...use.keys()].filter(flat)); const F = f.map(q => { const r = q.filter(a => !gone.has(a)); return r; }); return F.every(q => q.length > 2) ? compact(make(g.v, F, k)).g : compact(make(g.v, f, k)).g;
  }
  const join = (a, b) => make(a.v.concat(b.v), a.f.concat(b.f.map(f => f.map(i => i + a.v.length))), a.k.concat(b.k));

  /* ---------- corner normals: smooth below 40 degrees, crisp above ---------- */
  function corners(g, flat) { const N = g.f.map((_, i) => normal(g, i)); if (flat) return g.f.map((f, i) => f.map(() => N[i])); const at = g.v.map(() => []); g.f.forEach((f, i) => f.forEach(a => at[a].push(i))); return g.f.map((f, i) => f.map(a => unit(at[a].reduce((s, j) => dot(N[i], N[j]) > .766 ? add(s, N[j]) : s, [0, 0, 0])))); }

  /* ---------- 2D outlines: [{x, y, r}], r = corner radius ---------- */
  function flatten(p, loop = true) {
    const out = [], n = p.length; p.forEach((b, i) => { if (!(b.r > 0) || (!loop && (!i || i === n - 1)) || n < 3) return out.push([b.x, b.y]); const a = p[(i + n - 1) % n], c = p[(i + 1) % n], u = [a.x - b.x, a.y - b.y], w = [c.x - b.x, c.y - b.y], lu = Math.hypot(...u), lw = Math.hypot(...w), co = V2(u, w) / lu / lw; if (!lu || !lw || Math.abs(co) > .9999) return out.push([b.x, b.y]); const h = Math.acos(co) / 2, t = Math.min(b.r / Math.tan(h), lu * .499, lw * .499), r = t * Math.tan(h), A = [b.x + u[0] / lu * t, b.y + u[1] / lu * t], B = [b.x + w[0] / lw * t, b.y + w[1] / lw * t], m = [(u[0] / lu + w[0] / lw), (u[1] / lu + w[1] / lw)], lm = Math.hypot(...m), C = [b.x + m[0] / lm * r / Math.sin(h), b.y + m[1] / lm * r / Math.sin(h)]; let s = Math.atan2(A[1] - C[1], A[0] - C[0]), d = Math.atan2(B[1] - C[1], B[0] - C[0]) - s; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; const k = Math.max(2, Math.ceil(Math.abs(d) / .2)); for (let j = 0; j <= k; j++) out.push([C[0] + r * Math.cos(s + d * j / k), C[1] + r * Math.sin(s + d * j / k)]); });
    return out.filter((a, i) => { const b = out[(i + 1) % out.length]; return (!loop && i === out.length - 1) || Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-5; });
  }
  const V2 = (a, b) => a[0] * b[0] + a[1] * b[1];
  function crosses(p, loop = true) { const n = p.length, m = loop ? n : n - 1, t = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])); for (let i = 0; i < m; i++) for (let j = i + 2; j < m; j++) { if (loop && !i && j === n - 1) continue; const a = p[i], b = p[(i + 1) % n], c = p[j], d = p[(j + 1) % n]; if (t(a, b, c) * t(a, b, d) < 0 && t(c, d, a) * t(c, d, b) < 0) return true; } return false; }
  return { make, prim, solid, spin, sweep, extrude, inset, bevel, subdivide, bridge, remove, loopCut, loop, pull, dissolve, fill, merge, mirror, smooth, boolean, weld, merge2, flip, join, edges, holes, closed, volume, triangles, corners, normal, normalOf, mean, bounds, ek, ends, flatten, crosses, area2 };
})();
if (typeof module !== 'undefined') module.exports = Poly;
