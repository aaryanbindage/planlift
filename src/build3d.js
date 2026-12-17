/* Planlift geometry: traced plan -> textured 3D house. */
const House = (() => {
  const V = Vision, DOOR = 2.05, SILL = .9, SLAB = .25;
  const rnd = s => () => (s = (s * 16807) % 2147483647) / 2147483647;

  /* ---------- procedural textures: [pixels per tile, metres per tile, painter] ---------- */
  function tex(px, m, paint, k = [1, 1]) {
    const c = document.createElement('canvas'); c.width = c.height = px;
    paint(c.getContext('2d'), px, rnd(7));
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / m * k[0], 1 / m * k[1]);
    t.encoding = THREE.sRGBEncoding; t.anisotropy = 8; return t;
  }
  const grey = v => `rgb(${v | 0},${v | 0},${v | 0})`;
  const P = {
    brick(g, n, r) {
      g.fillStyle = '#d9cfc4'; g.fillRect(0, 0, n, n);
      const R = 16, C = 5, h = n / R, w = n / C;
      for (let y = 0; y < R; y++) for (let x = -1; x < C; x++) {
        const l = 38 + r() * 9; g.fillStyle = `hsl(${10 + r() * 7},${42 + r() * 10}%,${l}%)`;
        const X = x * w + (y % 2 ? w / 2 : 0); for (const o of [0, n]) g.fillRect(X + 1.5 + (X < 0 ? o : 0), y * h + 1.5, w - 3, h - 3);
      }
    },
    siding(g, n) { const R = 8, h = n / R; for (let y = 0; y < R; y++) { const q = g.createLinearGradient(0, y * h, 0, y * h + h); q.addColorStop(0, '#fff'); q.addColorStop(.85, '#ececec'); q.addColorStop(.9, '#9d9d9d'); q.addColorStop(1, '#cfcfcf'); g.fillStyle = q; g.fillRect(0, y * h, n, h); } },
    plaster(g, n, r) { g.fillStyle = '#fff'; g.fillRect(0, 0, n, n); for (let i = 0; i < 5000; i++) { g.fillStyle = grey(236 + r() * 19); g.fillRect(r() * n, r() * n, 2, 2); } },
    shingle(g, n, r) {
      const R = 8, C = 8, h = n / R, w = n / C; g.fillStyle = '#777'; g.fillRect(0, 0, n, n);
      for (let y = 0; y < R; y++) for (let x = 0; x < C; x++) {
        const X = x * w + (y % 2 ? w / 2 : 0); g.fillStyle = grey(205 + r() * 50);
        for (const o of [0, -n]) g.fillRect(X + 1 + o, y * h, w - 2, h - 4);
      }
    },
    wood(g, n, r) {
      const R = 8, h = n / R; for (let y = 0; y < R; y++) { let x = -r() * n * .5; while (x < n) { const w = n * (.35 + r() * .4), l = 58 + r() * 10; g.fillStyle = `hsl(${30 + r() * 5},42%,${l}%)`; g.fillRect(x, y * h, w, h); g.fillStyle = 'rgba(70,40,10,.07)'; for (let k = 0; k < 5; k++) g.fillRect(x, y * h + r() * h, w, 1.5); g.fillStyle = 'rgba(60,35,10,.5)'; g.fillRect(x, y * h, 1.5, h); x += w; } g.fillRect(0, y * h, n, 1.5); }
    },
    tile(g, n) { g.fillStyle = '#b9bdbb'; g.fillRect(0, 0, n, n); const s = n / 4; for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = (x + y) % 2 ? '#eef0ec' : '#e2e6e2'; g.fillRect(x * s + 2, y * s + 2, s - 4, s - 4); } },
    carpet(g, n, r) { g.fillStyle = '#d8cdbd'; g.fillRect(0, 0, n, n); for (let i = 0; i < 16000; i++) { g.fillStyle = `hsl(35,${18 + r() * 10}%,${74 + r() * 14}%)`; g.fillRect(r() * n, r() * n, 2, 2); } },
    lawn(g, n, r) { g.fillStyle = '#93a65c'; g.fillRect(0, 0, n, n); for (let i = 0; i < 12000; i++) { g.fillStyle = `hsl(${72 + r() * 12},${28 + r() * 10}%,${46 + r() * 12}%)`; g.fillRect(r() * n, r() * n, 1.5, 4); } }
  };
  let M = null;
  function materials() {
    if (M) return M;
    const L = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .9, metalness: 0, ...o });
    M = {
      inner: L('#f7f3ea'), cut: L('#2a2723'), slab: L('#cfc6b6'), trim: L('#fbfaf6', { roughness: .6 }), ceiling: L('#faf8f2', { emissive: '#faf3e2', emissiveIntensity: .38 }),
      glass: L('#a9cfd8', { transparent: true, opacity: .34, roughness: .08, metalness: .1, depthWrite: false }),
      door: L('#c99a62', { roughness: .65 }), front: L('#c8321f', { roughness: .5 }), metal: L('#8d8f8f', { roughness: .35, metalness: .7 }),
      roof: L('#8f4a36', { map: tex(512, 2, P.shingle), side: THREE.DoubleSide }), fascia: L('#f4efe4', { side: THREE.DoubleSide }),
      wood: L('#fff', { map: tex(512, 1.6, P.wood), roughness: .6 }), tile: L('#fff', { map: tex(256, 1.6, P.tile), roughness: .4 }), carpet: L('#fff', { map: tex(256, 1.5, P.carpet) }),
      concrete: L('#b9b5ab', { map: tex(512, 2, P.plaster) }), rubber: L('#4a4a48', { map: tex(512, 1, P.plaster) }),
      stone: L('#d8d2c6'), lawn: L('#fff', { map: tex(512, 3, P.lawn) }), soil: L('#8a6a48'), path: L('#ded7c9'),
      fabric: L('#3f6f78'), fabric2: L('#e2ddd0'), linen: L('#fdfcf8'), blanket: L('#d08a3c'), oak: L('#b98753', { roughness: .7 }), dark: L('#3a3733', { roughness: .6 }),
      white: L('#ffffff', { roughness: .35 }), water: L('#9fcdd6', { roughness: .15 }), rug: L('#b8452f'), leaf: L('#6f8a3f', { flatShading: true }), leaf2: L('#879c4c', { flatShading: true }), bark: L('#6d5138'),
      F: {
        brick: L('#fff', { map: tex(512, 1.15, P.brick) }), siding: L('#e9ece8', { map: tex(256, 1.2, P.siding) }),
        plaster: L('#f3ead8', { map: tex(512, 2, P.plaster) }), timber: L('#9a6a3e', { map: tex(256, 1.2, P.siding) })
      }
    };
    for (const k in M) if (M[k].isMaterial) M[k].name = k; for (const k in M.F) M.F[k].name = k;
    return M;
  }

  /* ---------- triangle buckets, one per material ---------- */
  class Mesher {
    constructor() { this.b = new Map(); }
    tri(mat, a, b, c, n, ua, ub, uc) {
      let k = this.b.get(mat); if (!k) this.b.set(mat, k = { p: [], n: [], u: [] });
      const x1 = b[0] - a[0], y1 = b[1] - a[1], z1 = b[2] - a[2], x2 = c[0] - a[0], y2 = c[1] - a[1], z2 = c[2] - a[2];
      const X = y1 * z2 - z1 * y2, Y = z1 * x2 - x1 * z2, Z = x1 * y2 - y1 * x2, l = Math.hypot(X, Y, Z); if (l < 1e-9) return;
      if (X * n[0] + Y * n[1] + Z * n[2] < 0) { [b, c] = [c, b];[ub, uc] = [uc, ub]; }
      k.p.push(...a, ...b, ...c); k.n.push(...n, ...n, ...n); k.u.push(...ua, ...ub, ...uc);
    }
    quad(mat, a, b, c, d, n, ua, ub, uc, ud) { this.tri(mat, a, b, c, n, ua, ub, uc); this.tri(mat, a, c, d, n, ua, uc, ud); }
    box(mat, x0, y0, z0, x1, y1, z1, T) { // T maps local -> world point and normal
      const f = T || (p => p), C = (i, j, k) => [i ? x1 : x0, j ? y1 : y0, k ? z1 : z0];
      for (const [n, q] of [[[1, 0, 0], [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]]], [[-1, 0, 0], [[0, 0, 0], [0, 1, 0], [0, 1, 1], [0, 0, 1]]], [[0, 1, 0], [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]]], [[0, -1, 0], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]]], [[0, 0, 1], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]], [[0, 0, -1], [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]]]]) {
        const v = q.map(c => C(...c)), uv = v.map(p => n[0] ? [p[2], p[1]] : n[1] ? [p[0], p[2]] : [p[0], p[1]]);
        this.quad(mat, ...v.map(p => f(p)), f(n, true), ...uv);
      }
    }
    group(cast) {
      const g = new THREE.Group();
      for (const [mat, k] of this.b) {
        const q = new THREE.BufferGeometry();
        q.setAttribute('position', new THREE.Float32BufferAttribute(k.p, 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(k.n, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(k.u, 2));
        const m = new THREE.Mesh(q, mat); m.name = mat.name || 'part'; m.receiveShadow = !mat.transparent; m.castShadow = cast !== false && !mat.transparent; g.add(m);
      }
      return g;
    }
  }

  /* ---------- flat and vertical faces from traced polygons ---------- */
  function cap(G, mat, polys, X, Z, y, up) {
    for (const p of polys) {
      const o = p.outer.map(q => new THREE.Vector2(q[0], q[1])), hs = p.holes.map(h => h.map(q => new THREE.Vector2(q[0], q[1])));
      if (THREE.ShapeUtils.isClockWise(o)) o.reverse(); for (const h of hs) if (!THREE.ShapeUtils.isClockWise(h)) h.reverse();
      const all = o.concat(...hs);
      for (const f of THREE.ShapeUtils.triangulateShape(o, hs)) {
        const v = f.map(i => [X(all[i].x), y, Z(all[i].y)]); G.tri(mat, ...v, [0, up ? 1 : -1, 0], ...v.map(a => [a[0], a[2]]));
      }
    }
  }
  function sides(G, polys, X, Z, y0, y1, pick) {
    for (const p of polys) for (const r of [p.outer, ...p.holes]) r.forEach((a, i) => {
      const b = r[(i + 1) % r.length], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); if (l < .2) return;
      const nx = dy / l, ny = -dx / l, A = [X(a[0]), Z(a[1])], B = [X(b[0]), Z(b[1])], horiz = Math.abs(dx) > Math.abs(dy);
      const u0 = horiz ? A[0] : A[1], u1 = u0 + (horiz ? Math.sign(dx) : Math.sign(dy)) * Math.hypot(B[0] - A[0], B[1] - A[1]);
      G.quad(pick(a, b, nx, ny), [A[0], y0, A[1]], [B[0], y0, B[1]], [B[0], y1, B[1]], [A[0], y1, A[1]], [nx, 0, ny], [u0, y0], [u1, y0], [u1, y1], [u0, y1]);
    });
  }

  /* ---------- one storey ---------- */
  function storey(L, S, o) {
    const m = materials(), G = new Mesher(), { w, h, ppm } = L, sx = L.ox, sy = L.oy;
    const X = x => (x - sx) / ppm, Z = y => (y - sy) / ppm, eps = Math.max(1.2, .16 * L.ts), H = S.wallH, cut = Math.min(H, o.cut);
    const Y = o.base, facade = m.F[S.facade], A = L.walls.slice(), C = L.walls.slice();
    for (const q of L.openings) { V.rect(C, w, h, q, 1); if (q.type === 'window') V.rect(A, w, h, q, 1); }
    const pick = (a, b, nx, ny) => {
      let n = 0; for (const t of [.25, .5, .75]) { const x = Math.round(a[0] + (b[0] - a[0]) * t + nx * 3 - .5), y = Math.round(a[1] + (b[1] - a[1]) * t + ny * 3 - .5); n += x < 0 || y < 0 || x >= w || y >= h || L.R.out[y * w + x] ? 1 : 0; }
      return n > 1 ? facade : m.inner;
    };
    const layers = [[A, 0, SILL], [L.walls, SILL, DOOR], [C, DOOR, H]];
    layers.forEach(([mask, y0, y1], i) => {
      const t = Math.min(y1, cut); if (t <= y0 + .01) return;
      const P = V.polygons(mask, w, h, eps); sides(G, P, X, Z, Y + y0, Y + t, pick);
      const top = t >= cut - .001; if (top || i === 0) cap(G, top ? m.cut : m.trim, P, X, Z, Y + t, true);
      if (i === 2) cap(G, m.trim, P, X, Z, Y + y0, false);
    });
    // floors
    const foot = V.polygons(L.R.foot, w, h, eps); L.foot = foot;
    cap(G, m.oak, foot, X, Z, Y + .002, true); cap(G, m.slab, foot, X, Z, Y - SLAB, false);
    sides(G, foot, X, Z, Y - SLAB, Y + .002, () => o.base > .5 ? facade : m.stone);
    for (const r of L.R.list) {
      const rm = new Uint8Array(w * h); for (let y = r.y0; y < r.y1; y++) for (let x = r.x0; x < r.x1; x++) if (L.R.L[y * w + x] === r.id) rm[y * w + x] = 1;
      cap(G, m[(r.seed && r.seed.floor) || Furn.room(r.type).floor] || m.wood, V.polygons(rm, w, h, eps), X, Z, Y + .012, true);
    }
    for (const q of L.openings) fitting(G, m, q, X, Z, Y, cut, o, ppm);
    const g = G.group();
    if (S.furnish) for (const r of L.R.list) if (r.id !== o.skip) for (const it of Furn.arrange(L, r).items) {
      const q = Furn.item(it, cut); if (!q) continue; q.position.set(X(r.x0) + it.x, Y + .012 + (it.y || 0), Z(r.y0) + it.z); g.add(q);
    }
    if (cut >= H - .001 && o.ceiling) { const K = new Mesher(); cap(K, m.ceiling, foot, X, Z, Y + H - .01, false); g.add(K.group(false)); }
    return g;
  }

  function fitting(G, m, q, X, Z, Y, cut, o, ppm) {
    const len = V.gap(q) / ppm, th = (q.h ? q.y1 - q.y0 : q.x1 - q.x0) / ppm, cx = (X(q.x0) + X(q.x1)) / 2, cz = (Z(q.y0) + Z(q.y1)) / 2;
    // local frame: x along the opening, z across the wall
    const T = (p, n) => q.h ? [p[0] + (n ? 0 : cx), p[1] + (n ? 0 : Y), p[2] + (n ? 0 : cz)] : [p[2] + (n ? 0 : cx), p[1] + (n ? 0 : Y), p[0] + (n ? 0 : cz)];
    const B = (mat, x0, y0, z0, x1, y1, z1, F = T) => { if (y0 < cut - .01) G.box(mat, x0, y0, z0, x1, Math.min(y1, cut), z1, F); };
    const a = len / 2, f = .055, lip = .02;
    if (q.type === 'window' || q.type === 'glass') {
      const y0 = q.type === 'window' ? SILL : 0, d = Math.min(.05, th / 2);
      B(m.trim, -a, y0, -d, a, y0 + f, d); B(m.trim, -a, DOOR - f, -d, a, DOOR, d);
      const n = Math.max(1, Math.round(len / 1.0)); for (let i = 0; i <= n; i++) { const x = V.clamp(-a + i * len / n, -a + f / 2, a - f / 2); B(m.trim, x - f / 2, y0, -d, x + f / 2, DOOR, d); }
      B(m.glass, -a, y0 + f, -.006, a, DOOR - f, .006);
      if (q.type === 'window' && q.ext) { const s = q.ext * (th / 2); B(m.trim, -a - .06, SILL - .06, Math.min(s, s + q.ext * .07), a + .06, SILL, Math.max(s, s + q.ext * .07)); }
      return;
    }
    const z = th / 2 + lip;
    for (const s of [-1, 1]) B(m.trim, Math.min(s * a, s * (a - .04)), 0, -z, Math.max(s * a, s * (a - .04)), DOOR, z);
    B(m.trim, -a, DOOR - .04, -z, a, DOOR, z);
    if (q.type === 'opening') return;
    const leaf = (hinge, l) => {
      const ang = (q.ext && !o.openDoors ? 0 : 78) * Math.PI / 180, s = hinge ? -1 : 1, hx = hinge ? a - .04 : -a + .04, hz = q.side * (th / 2 - .02) * (ang ? 1 : 0), c = Math.cos(ang), n = Math.sin(ang);
      const F = (p, nn) => { const lx = s * p[0], x = lx * c - 0, zz = p[0] * n * q.side; return T(nn ? [s * p[0] * c - p[2] * n * s * q.side, p[1], p[0] * n * q.side + p[2] * c] : [hx + x - p[2] * n * s * q.side, p[1], hz + zz + p[2] * c], nn); };
      B(q.ext ? m.front : m.door, 0, .012, -.02, l, DOOR - .05, .02, F);
      B(m.metal, l - .1, .98, -.06, l - .06, 1.02, .06, F);
    };
    if (q.type === 'double') { leaf(0, a - .045); leaf(1, a - .045); } else leaf(q.hinge, len - .09);
  }

  /* ---------- roof ----------
     Height above the eaves = slope x distance to the nearest eave. With Chebyshev distance the
     level sets are mitred offsets of the outline, so for right-angled footprints the surface is
     exactly the straight-skeleton (hip) roof. Dropping the short end walls gives gables. */
  function roof(L, S, baseY) {
    const m = materials(), G = new Mesher(), { w, h, ppm } = L, r = Math.round(S.overhang * ppm), close = Math.round(.35 * ppm);
    const X = x => (x - L.ox) / ppm, Z = y => (y - L.oy) / ppm, pad = r + close + 4, W = w + 2 * pad, Hh = h + 2 * pad;
    let k = new Uint8Array(W * Hh); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) k[(y + pad) * W + x + pad] = L.R.foot[y * w + x];
    k = V.dilate(k, W, Hh, r + close, r + close); k = V.erode(k, W, Hh, 2 * close + 1, close);
    const polys = V.polygons(k, W, Hh, Math.max(2, .2 * ppm)), slope = Math.tan(S.pitch * Math.PI / 180);
    if (S.roof === 'flat') {
      cap(G, m.stone, polys, x => X(x - pad), y => Z(y - pad), baseY + .22, true); cap(G, m.fascia, polys, x => X(x - pad), y => Z(y - pad), baseY, false);
      sides(G, polys, x => X(x - pad), y => Z(y - pad), baseY, baseY + .22, () => m.fascia); return G.group();
    }
    for (const p of polys) {
      let rs = [p.outer, ...p.holes].map(q => q.map(a => [X(a[0] - pad), Z(a[1] - pad)]));
      const ext = Math.max(...rs[0].map(a => a[0])) - Math.min(...rs[0].map(a => a[0])), c = Math.max(.1, Math.ceil(ext / 20) / 10 * .5), sn = 2 * c;
      const rect = rs.every(q => q.every((a, i) => { const b = q[(i + 1) % q.length]; return Math.abs(a[0] - b[0]) < .02 || Math.abs(a[1] - b[1]) < .02; }));
      if (rect) rs = rs.map(q => q.map(a => [Math.round(a[0] / sn) * sn, Math.round(a[1] / sn) * sn]));
      const E = [];
      rs.forEach((q, hi) => q.forEach((a, i) => {
        const n = q.length, b = q[(i + 1) % n], z = q[(i + n - 1) % n], d = q[(i + 2) % n], cr = (o, p1, p2) => (p1[0] - o[0]) * (p2[1] - p1[1]) - (p1[1] - o[1]) * (p2[0] - p1[0]);
        const len = (u, v) => Math.hypot(u[0] - v[0], u[1] - v[1]), l = len(a, b); if (l < .01) return;
        const gable = S.roof === 'gable' && !hi && cr(z, a, b) > 0 && cr(a, b, d) > 0 && l < 1.02 * Math.max(len(z, a), len(b, d)) && l > 1.5 && Math.min(len(z, a), len(b, d)) > .8;
        E.push({ a, b, l, gable });
      }));
      { // shortest ends win: two gables never meet at a corner
        const took = [], meet = (e, f) => [[e.a, f.b], [e.b, f.a]].some(([p, q]) => Math.hypot(p[0] - q[0], p[1] - q[1]) < .01);
        for (const e of E.filter(e => e.gable).sort((p, q) => p.l - q.l)) if (took.some(f => meet(e, f))) e.gable = false; else took.push(e);
      }
      if (E.filter(e => !e.gable).length < 2) E.forEach(e => e.gable = false);
      const eav = E.filter(e => !e.gable);
      const dist = (x, z) => { let d = 1e9; for (const { a, b } of eav) { const q = rect ? Math.max(Math.max(Math.min(a[0], b[0]) - x, x - Math.max(a[0], b[0]), 0), Math.max(Math.min(a[1], b[1]) - z, z - Math.max(a[1], b[1]), 0)) : (() => { const dx = b[0] - a[0], dz = b[1] - a[1], t = V.clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1); return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz); })(); if (q < d) d = q; } return d; };
      const ht = (x, z) => dist(x, z) * slope, y0 = baseY - S.overhang * slope + .06;
      const inn = (x, z) => V.inside(rs[0], x, z) && !rs.slice(1).some(q => V.inside(q, x, z));
      const xs = rs[0].map(a => a[0]), zs = rs[0].map(a => a[1]), x0 = Math.floor(Math.min(...xs) / c + 1e-6), x1 = Math.ceil(Math.max(...xs) / c - 1e-6), z0 = Math.floor(Math.min(...zs) / c + 1e-6), z1 = Math.ceil(Math.max(...zs) / c - 1e-6);
      const nx = x1 - x0 + 1, hh = new Float64Array(nx * (z1 - z0 + 1)); for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) hh[(j - z0) * nx + i - x0] = ht(i * c, j * c);
      const face = (pts) => { // pts: [x, height, z], planar
        for (let i = 1; i + 1 < pts.length; i++) {
          const [a, b, d] = [pts[0], pts[i], pts[i + 1]], ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
          let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const l = Math.hypot(...n); if (l < 1e-9) continue; n = n.map(t => t / l * (n[1] < 0 ? -1 : 1));
          const g = Math.hypot(n[0], n[2]), ax = g > .02 ? -n[2] / g : 1, az = g > .02 ? n[0] / g : 0, uv = q => [q[0] * ax + q[2] * az, q[1] * Math.sqrt(1 + 1 / slope ** 2)];
          G.tri(m.roof, ...[a, b, d].map(q => [q[0], y0 + q[1], q[2]]), n, uv(a), uv(b), uv(d));
        }
      };
      for (let j = z0; j < z1; j++) {
        let run = null; const flush = () => { if (run) { const A = run.i * c, B = run.e * c, z = j * c, Q = z + c; face([[A, run.h00, z], [B, run.h10, z], [B, run.h11, Q], [A, run.h01, Q]]); run = null; } };
        for (let i = x0; i < x1; i++) {
          const x = i * c, z = j * c, o = (j - z0) * nx + i - x0, h00 = hh[o], h10 = hh[o + 1], h01 = hh[o + nx], h11 = hh[o + nx + 1];
          const s = [[.02, .02], [.98, .02], [.98, .98], [.02, .98]].map(([u, v]) => inn(x + u * c, z + v * c)), cnt = s.filter(Boolean).length;
          if (!cnt && !inn(x + c / 2, z + c / 2)) { flush(); continue; }
          if (cnt < 4) { // trim the cell against outline edges that cross it
            flush(); let q = [[x, z], [x + c, z], [x + c, z + c], [x, z + c]];
            for (const { a, b, l } of E) {
              if (Math.max(a[0], b[0]) < x || Math.min(a[0], b[0]) > x + c || Math.max(a[1], b[1]) < z || Math.min(a[1], b[1]) > z + c) continue;
              const f = p => ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / l, t = [];
              q.forEach((p, n) => { const r = q[(n + 1) % q.length], fp = f(p), fr = f(r); if (fp >= 0) t.push(p); if (fp * fr < 0) { const u = fp / (fp - fr); t.push([p[0] + (r[0] - p[0]) * u, p[1] + (r[1] - p[1]) * u]); } }); q = t;
            }
            if (q.length > 2) face(q.map(p => [p[0], ht(p[0], p[1]), p[1]])); continue;
          }
          const mid = ht(x + c / 2, z + c / 2), flat = Math.abs(h00 + h11 - h10 - h01) < 1e-6 && Math.abs(mid - (h00 + h11) / 2) < 1e-6;
          if (flat) { if (run && run.e === i && Math.abs((h10 - h00) - run.g) < 1e-6 && Math.abs((h01 - h00) - run.k) < 1e-6) { run.e = i + 1; run.h10 = h10; run.h11 = h11; } else { flush(); run = { i, e: i + 1, h00, h10, h01, h11, g: h10 - h00, k: h01 - h00 }; } continue; }
          flush(); const a = [x, h00, z], b = [x + c, h10, z], d = [x + c, h11, z + c], e = [x, h01, z + c];
          if (Math.abs(mid - (h00 + h11) / 2) <= Math.abs(mid - (h10 + h01) / 2)) { face([a, b, d]); face([a, d, e]); } else { face([a, b, e]); face([b, d, e]); }
        }
        flush();
      }
      for (const e of E) { // fascia boards and gable walls
        const n = Math.max(1, Math.round(e.l / c)), nx2 = (e.b[1] - e.a[1]) / e.l, nz = -(e.b[0] - e.a[0]) / e.l, at = t => [e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t];
        const step = e.gable ? 1 : n;
        for (let i = 0; i < n; i += step) {
          const p = at(i / n), q = at((i + step) / n), hp = y0 + ht(...p), hq = y0 + ht(...q), f = [nx2, 0, nz];
          G.quad(m.fascia, [p[0], hp - .2, p[1]], [q[0], hq - .2, q[1]], [q[0], hq + .01, q[1]], [p[0], hp + .01, p[1]], f, [0, 0], [1, 0], [1, 1], [0, 1]);
          if (e.gable) {
            const o = S.overhang, P2 = [p[0] - nx2 * o, p[1] - nz * o], Q2 = [q[0] - nx2 * o, q[1] - nz * o], u = Math.abs(nx2) > .5 ? 1 : 0;
            const a = y0 + ht(...P2) - .01, b = y0 + ht(...Q2) - .01; if (a <= baseY + .005 && b <= baseY + .005) continue;
            for (const [sg, off] of [[1, 0], [-1, .12]]) { const A = [P2[0] - nx2 * off, P2[1] - nz * off], B = [Q2[0] - nx2 * off, Q2[1] - nz * off]; G.quad(m.F[S.facade], [A[0], baseY, A[1]], [B[0], baseY, B[1]], [B[0], Math.max(baseY, b), B[1]], [A[0], Math.max(baseY, a), A[1]], [nx2 * sg, 0, nz * sg], [A[u], baseY], [B[u], baseY], [B[u], Math.max(baseY, b)], [A[u], Math.max(baseY, a)]); }
          }
        }
      }
    }
    return G.group();
  }

  /* ---------- plot: lawn slab, path to the doors, trees ---------- */
  function site(L, size) {
    const m = materials(), G = new Mesher(), { w, h, ppm } = L, X = x => (x - L.ox) / ppm, Z = y => (y - L.oy) / ppm;
    const bx = size.x / 2 + 3.2, bz = size.z / 2 + 3.2, y = -SLAB;
    G.box(m.lawn, -bx, y - .02, -bz, bx, y, bz); G.box(m.soil, -bx, y - .5, -bz, bx, y - .02, bz);
    const clear = [];
    for (const q of L.openings) if (q.ext && /door|double|glass/.test(q.type)) {
      const cx = (X(q.x0) + X(q.x1)) / 2, cz = (Z(q.y0) + Z(q.y1)) / 2, a = Math.max(.6, V.gap(q) / ppm / 2 + .1), t = (q.h ? q.y1 - q.y0 : q.x1 - q.x0) / ppm / 2, end = q.h ? bz : bx;
      let d = t; while (d < end + 9) { const px = q.h ? q.x0 + q.x1 >> 1 : (q.ext > 0 ? q.x1 : q.x0) + q.ext * d * ppm | 0, py = q.h ? (q.ext > 0 ? q.y1 : q.y0) + q.ext * d * ppm | 0 : q.y0 + q.y1 >> 1; if (px >= 0 && py >= 0 && px < w && py < h && L.R.foot[py * w + px]) break; d += .1; if (Math.abs((q.h ? cz : cx) + q.ext * d) >= end) { d = null; break; } }
      const from = (q.h ? cz : cx) + q.ext * t, far = d === null ? q.ext * end : from + q.ext * 1.2, s0 = Math.min(from, far), s1 = Math.max(from, far);
      if (q.h) G.box(m.path, cx - a, y, s0, cx + a, y + .03, s1); else G.box(m.path, s0, y, cz - a, s1, y + .03, cz + a);
      const st = from + q.ext * .42; if (q.h) G.box(m.stone, cx - a, y, Math.min(from, st), cx + a, y + .13, Math.max(from, st)); else G.box(m.stone, Math.min(from, st), y, cz - a, Math.max(from, st), y + .13, cz + a);
      clear.push(q.h ? [cx - a, s0, cx + a, s1] : [s0, cz - a, s1, cz + a]);
    }
    const g = G.group(), r = rnd(91); let n = 0;
    for (let i = 0; i < 80 && n < 7; i++) {
      const side = (r() * 4) | 0, u = r() * 2 - 1, x = side < 2 ? u * (bx - 1.3) : (side - 2.5) * 2 * (bx - 1.4), z = side < 2 ? (side - .5) * 2 * (bz - 1.4) : u * (bz - 1.3), s = .75 + r() * .45;
      if (clear.some(c => x > c[0] - 1.2 && x < c[2] + 1.2 && z > c[1] - 1.2 && z < c[3] + 1.2) || g.children.some(t => t.tree && Math.hypot(t.position.x - x, t.position.z - z) < 2.6)) continue;
      const t = new THREE.Group(); t.tree = true; t.position.set(x, y, z);
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(.06, .09, 1.1, 7), m.bark); tr.position.y = .55; t.add(tr);
      for (const [dx, dy, dz, q] of [[0, 1.7, 0, .85], [.35, 1.35, .2, .55], [-.3, 1.45, -.25, .58]]) { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(q, 1), n % 2 ? m.leaf : m.leaf2); b.position.set(dx, dy, dz); t.add(b); }
      t.scale.setScalar(s); t.rotation.y = r() * 6; t.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); g.add(t); n++;
    }
    return g;
  }

  /** levels -> THREE.Group. view: 'cutaway' | 'outside' | 'walk' */
  function build(levels, S, view, active, skip) {
    const root = new THREE.Group(), size = { x: 0, z: 0 }, top = view === 'cutaway' ? active : levels.length - 1;
    for (const L of levels) {
      let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0; const f = L.R.foot;
      for (let y = 0, i = 0; y < L.h; y++) for (let x = 0; x < L.w; x++, i++) if (f[i]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 < x0) { x0 = y0 = 0; x1 = L.w; y1 = L.h; }
      L.ox = (x0 + x1 + 1) / 2; L.oy = (y0 + y1 + 1) / 2; L.bw = (x1 + 1 - x0) / L.ppm; L.bh = (y1 + 1 - y0) / L.ppm; size.x = Math.max(size.x, L.bw); size.z = Math.max(size.z, L.bh);
    }
    Furn.clip.constant = view === 'cutaway' && skip === undefined ? top * (S.wallH + SLAB) + S.cut : 1e4;
    levels.forEach((L, i) => {
      if (i > top) return;
      const g = storey(L, S, { skip: i === active ? skip : undefined, base: i * (S.wallH + SLAB), cut: view === 'cutaway' && i === top ? S.cut : 99, openDoors: view !== 'outside', ceiling: view !== 'cutaway' || i < top }); g.name = L.name; root.add(g);
    });
    if (view !== 'cutaway' && S.roof !== 'none') { const g = roof(levels[top], S, top * (S.wallH + SLAB) + S.wallH); g.name = 'Roof'; root.add(g); }
    const s = site(levels[0], size); s.name = 'Plot'; root.add(s);
    root.userData = { size, height: (top + 1) * (S.wallH + SLAB) }; return root;
  }
  return { build, SLAB, Mesher, materials };
})();
