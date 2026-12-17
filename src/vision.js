/* Planlift vision core: raster floor plan -> walls, openings, rooms. Pure functions, no DOM. */
const Vision = (() => {
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  function otsu(gray) {
    const h = new Float64Array(256);
    for (const g of gray) h[g]++;
    let sum = 0, n = gray.length, sb = 0, wb = 0, best = -1, lo = 128, hi = 128;
    for (let i = 0; i < 256; i++) sum += i * h[i];
    for (let i = 0; i < 256; i++) {
      wb += h[i]; if (!wb) continue;
      const wf = n - wb; if (!wf) break;
      sb += i * h[i];
      const d = sb / wb - (sum - sb) / wf, v = wb * wf * d * d;
      if (v > best * 1.000001) { best = v; lo = hi = i; } else if (v >= best * 0.999999) hi = i;
    }
    return (lo + hi) / 2 + 1;
  }

  // length of the horizontal and vertical run of `val` through each pixel
  function runs(m, w, h, val) {
    const H = new Uint16Array(w * h), V = new Uint16Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w;) {
      if (m[y * w + x] !== val) { x++; continue; }
      let e = x; while (e < w && m[y * w + e] === val) e++;
      for (let i = x; i < e; i++) H[y * w + i] = e - x;
      x = e;
    }
    for (let x = 0; x < w; x++) for (let y = 0; y < h;) {
      if (m[y * w + x] !== val) { y++; continue; }
      let e = y; while (e < h && m[e * w + x] === val) e++;
      for (let i = y; i < e; i++) V[i * w + x] = e - y;
      y = e;
    }
    return { H, V };
  }

  function integral(m, w, h, f) {
    const I = new Uint32Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) {
      let r = 0;
      for (let x = 0; x < w; x++) {
        r += f ? +f(m[y * w + x], y * w + x) : m[y * w + x];
        I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + r;
      }
    }
    const W = w + 1;
    return (x0, y0, x1, y1) => {
      x0 = clamp(x0 | 0, 0, w); x1 = clamp(x1 | 0, 0, w); y0 = clamp(y0 | 0, 0, h); y1 = clamp(y1 | 0, 0, h);
      return x1 <= x0 || y1 <= y0 ? 0 : I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0];
    };
  }
  function erode(m, w, h, k, at = 0) {
    const s = integral(m, w, h), o = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
      if (m[y * w + x] || at) o[y * w + x] = s(x - at, y - at, x - at + k, y - at + k) === k * k ? 1 : 0;
    return o;
  }
  function dilate(m, w, h, a, b) { // window [-a, +b]
    const s = integral(m, w, h), o = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[y * w + x] = s(x - a, y - a, x + b + 1, y + b + 1) ? 1 : 0;
    return o;
  }
  const open = (m, w, h, k) => dilate(erode(m, w, h, k), w, h, k - 1, 0);

  function label(m, w, h, val) { // 4-connected components
    const L = new Int32Array(w * h), comps = [null], st = new Int32Array(w * h);
    for (let i = 0; i < w * h; i++) {
      if (m[i] !== val || L[i]) continue;
      const id = comps.length, c = { id, area: 0, x0: w, y0: h, x1: 0, y1: 0, edge: false, seed: i };
      let n = 0; st[n++] = i; L[i] = id;
      while (n) {
        const p = st[--n], x = p % w, y = (p - x) / w;
        c.area++;
        if (x < c.x0) c.x0 = x; if (x >= c.x1) c.x1 = x + 1; if (y < c.y0) c.y0 = y; if (y >= c.y1) c.y1 = y + 1;
        if (!x || !y || x === w - 1 || y === h - 1) c.edge = true;
        if (x && m[p - 1] === val && !L[p - 1]) { L[p - 1] = id; st[n++] = p - 1; }
        if (x < w - 1 && m[p + 1] === val && !L[p + 1]) { L[p + 1] = id; st[n++] = p + 1; }
        if (y && m[p - w] === val && !L[p - w]) { L[p - w] = id; st[n++] = p - w; }
        if (y < h - 1 && m[p + w] === val && !L[p + w]) { L[p + w] = id; st[n++] = p + w; }
      }
      comps.push(c);
    }
    return { L, comps };
  }

  // Two wall weights (outer, inner) are normal, so return the smallest and largest significant ones.
  function thickness(ink, w, h) {
    const { H, V } = runs(ink, w, h, 1), A = new Float64Array(64), thin = new Float64Array(8);
    for (let i = 0; i < w * h; i++) {
      const a = Math.min(H[i], V[i]), b = Math.max(H[i], V[i]);
      if (a && a < 8 && b > 6 * a) thin[a] += 1 / a;
      if (a >= 3 && a < 60 && b >= 5 * a) A[a]++;
    }
    let lw = 1; for (let i = 1; i < 4; i++) if (thin[i] > thin[lw]) lw = i;
    const lo = Math.max(4, Math.ceil(2.2 * lw)), S = A.map((v, i) => v + (A[i - 1] || 0) + (A[i + 1] || 0));
    let mx = 0, mass = 0; for (let i = lo; i < 60; i++) { mx = Math.max(mx, S[i]); mass += A[i]; }
    let a = 0, b = 0;
    for (let i = lo; i < 60; i++) if (mx && S[i] >= .12 * mx && A[i] >= S[i] * .34) { if (!a) a = i; b = i; }
    return { lw, ts: a || 8, tb: b || 8, mass, H, V };
  }

  function hollow(ink, w, h) { // walls drawn as two parallel outlines
    const { L, comps } = label(ink, w, h, 0), { H, V } = runs(ink, w, h, 0);
    const hist = comps.map(() => null), cap = Math.min(44, Math.max(w, h) / 14);
    for (let i = 0; i < w * h; i++) if (L[i]) {
      const r = Math.min(H[i], V[i]); (hist[L[i]] ||= new Uint32Array(80))[Math.min(79, r)]++;
    }
    const c = comps.filter(c => {
      if (!c || c.edge) return false;
      let n = 0, r = 0; while (n < c.area / 2) n += hist[c.id][r++];
      c.t = r - 1;
      return c.t >= 4 && c.t <= cap && c.area >= .8 * c.t * c.t;
    });
    const long = c.filter(q => q.area > 5 * q.t * q.t).sort((a, b) => a.t - b.t);
    const tot = long.reduce((s, q) => s + q.area, 0);
    let n = 0, t = 0; for (const q of long) { n += q.area; t = q.t; if (n >= tot / 2) break; }
    const bw = q => q.x1 - q.x0, bh = q => q.y1 - q.y0;
    const keep = new Set(c.filter(q => {
      if (q.t < .34 * t || q.t > 1.9 * t) return false;
      return !c.some(p => { // window panes and stair treads: near-identical strips stacked side by side
        if (p === q || Math.abs(bw(p) - bw(q)) > 4 || Math.abs(bh(p) - bh(q)) > 4) return false;
        const dx = Math.abs(p.x0 - q.x0), dy = Math.abs(p.y0 - q.y0);
        return bw(q) > bh(q) ? dx < 4 && dy < 1.7 * q.t : dy < 4 && dx < 1.7 * q.t;
      });
    }).map(q => q.id));
    const fill = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) if (keep.has(L[i])) fill[i] = 1;
    return { fill, area: tot, t };
  }

  function findOpenings(walls, ink, w, h, ts, tb) {
    const out = [];
    for (const horiz of [true, false]) {
      const N = horiz ? h : w, M = horiz ? w : h;
      const W = (a, b) => a < 0 || b < 0 || a >= M || b >= N ? 0 : walls[horiz ? b * w + a : a * w + b];
      const K = (a, b) => a < 0 || b < 0 || a >= M || b >= N ? 0 : ink[horiz ? b * w + a : a * w + b];
      const gmin = 2.2 * ts, gmax = Math.min(34 * ts, M / 2.2);
      let live = []; const done = [];
      for (let b = 0; b <= N; b++) {
        const gaps = [];
        if (b < N) for (let a = 0, last = -1; a < M; a++) if (W(a, b)) {
          if (last >= 0 && a - last - 1 >= gmin && a - last - 1 <= gmax) gaps.push([last + 1, a]);
          last = a;
        }
        const next = [];
        for (const [s, e] of gaps) {
          const g = live.find(g => !g.hit && Math.abs(g.s - s) <= 3 && Math.abs(g.e - e) <= 3);
          if (g) { g.hit = 1; g.b1 = b + 1; g.S.push(s); g.E.push(e); g.s = s; g.e = e; next.push(g); }
          else next.push({ s, e, b0: b, b1: b + 1, S: [s], E: [e], hit: 1 });
        }
        for (const g of live) if (!g.hit) done.push(g);
        for (const g of next) g.hit = 0;
        live = next;
      }
      const med = a => a.sort((x, y) => x - y)[a.length >> 1];
      for (const g of done) {
        const th = g.b1 - g.b0; if (th < .6 * ts || th > 1.5 * tb + 2) continue;
        const a0 = med(g.S), a1 = med(g.E), len = a1 - a0, mid = (g.b0 + g.b1) >> 1;
        let r0 = 0, r1 = 0; while (W(a0 - 1 - r0, mid)) r0++; while (W(a1 + r1, mid)) r1++;
        // a wall running alongside means this is room space beside a stub, not a hole in a wall
        let along = 0; for (const b of [g.b0 - 2, g.b1 + 1]) { let n = 0; for (let a = a0; a < a1; a++) n += W(a, b) ? 1 : 0; along = Math.max(along, n / len); }
        if (along > .5) continue;
        // glazing: lines that run the whole gap inside the wall band
        let lines = 0, was = false;
        for (let b = g.b0 - 1; b <= g.b1; b++) {
          let n = 0; for (let a = a0 + 1; a < a1 - 1; a++) n += K(a, b) && !W(a, b) ? 1 : 0;
          const on = n >= .86 * (len - 2); if (on && !was) lines++; was = on;
        }
        // swing arc: quarter circle centred on a jamb
        const arc = (R0, R1, hinge, side) => {
          let best = 0; const c = hinge ? a1 : a0, s = hinge ? -1 : 1;
          for (const hb of [g.b0, mid, g.b1]) for (let r = R0; r <= R1; r += 1) {
            let hit = 0;
            for (let i = 0; i < 26; i++) {
              const t = (12 + i * 2.7) * Math.PI / 180, a = Math.round(c + s * r * Math.cos(t)), b = Math.round(hb + side * r * Math.sin(t));
              if ((K(a, b) || K(a + 1, b) || K(a - 1, b) || K(a, b + 1) || K(a, b - 1)) && !W(a, b)) hit++;
            }
            best = Math.max(best, hit / 26);
          }
          return best;
        };
        let sw = { v: 0 }, dbl = { v: 0 };
        if (len < 18 * ts + 20) for (const side of [-1, 1]) {
          const L = arc(len * .42, len * .56, 0, side), R = arc(len * .42, len * .56, 1, side), v = Math.min(L, R);
          if (v > dbl.v) dbl = { v, side };
          for (const hinge of [0, 1]) { const v = arc(len * .86, len * 1.12, hinge, side); if (v > sw.v) sw = { v, hinge, side }; }
        }
        let type = 'opening', hinge = 0, side = 1, score = 0;
        if (sw.v >= .74) { type = 'door'; hinge = sw.hinge; side = sw.side; score = 3; }
        else if (dbl.v >= .74) { type = 'double'; side = dbl.side; score = 3; }
        else if (lines) { type = 'window'; score = 2; }
        else if (Math.max(r0, r1) < 1.5 * Math.max(ts, th) || len > 15 * ts) continue;
        out.push({ ...(horiz ? { x0: a0, x1: a1, y0: g.b0, y1: g.b1 } : { y0: a0, y1: a1, x0: g.b0, x1: g.b1 }), h: horiz, type, hinge, side, score, len });
      }
    }
    out.sort((a, b) => b.score - a.score || a.len - b.len);
    const keep = [];
    for (const o of out) if (!keep.some(k => o.x0 < k.x1 && o.x1 > k.x0 && o.y0 < k.y1 && o.y1 > k.y0)) keep.push(o);
    return keep;
  }

  /** gray: Uint8 w*h, already padded with paper. opts: {bias, minWall, style} */
  function detect(gray, w, h, opts = {}) {
    const thr = clamp(otsu(gray) + (opts.bias || 0), 8, 250);
    let ink = new Uint8Array(w * h), n = 0;
    for (let i = 0; i < w * h; i++) n += ink[i] = gray[i] < thr ? 1 : 0;
    if (n > .55 * w * h) for (let i = 0; i < w * h; i++) ink[i] ^= 1;
    const T = thickness(ink, w, h); let { ts, tb } = T, walls, style = opts.style || 'auto', hol = null;
    if (style !== 'solid') hol = hollow(ink, w, h);
    if (style === 'auto') style = hol.area > 1.2 * T.mass && hol.t ? 'outlined' : 'solid';
    if (style === 'outlined' && hol.t) {
      const lw = T.lw + 1, near = dilate(hol.fill, w, h, lw, lw);
      walls = new Uint8Array(w * h);
      for (let i = 0; i < w * h; i++) walls[i] = hol.fill[i] || (near[i] && ink[i]) ? 1 : 0;
      const t = thickness(walls, w, h); ts = t.ts; tb = t.tb;
      walls = open(walls, w, h, Math.max(3, opts.minWall || Math.floor(.6 * ts)));
    } else walls = open(ink, w, h, Math.max(3, opts.minWall || Math.floor(.65 * ts)));
    if (opts.minWall) { ts = Math.max(ts, opts.minWall); tb = Math.max(tb, ts); }

    { // drop lettering, symbols and solid blobs
      const { L, comps } = label(walls, w, h, 1), { H, V } = runs(walls, w, h, 1), s = new Float64Array(comps.length);
      for (let i = 0; i < w * h; i++) if (L[i]) s[L[i]] += Math.min(H[i], V[i]);
      const bad = comps.map(c => {
        if (!c) return false;
        const bw = c.x1 - c.x0, bh = c.y1 - c.y0, t = s[c.id] / c.area;
        if (t > 3 * tb) return true;
        return !(Math.max(bw, bh) >= 4 * ts || (c.area > .85 * bw * bh && Math.min(bw, bh) >= .7 * ts && Math.max(bw, bh) >= 1.3 * ts));
      });
      for (let i = 0; i < w * h; i++) if (bad[L[i]]) walls[i] = 0;
    }
    let openings = findOpenings(walls, ink, w, h, ts, tb);
    { // keep the building, drop legends and title blocks
      const m = walls.slice(); for (const o of openings) rect(m, w, h, o, 1);
      const { L, comps } = label(m, w, h, 1), ext = c => (c.x1 - c.x0) * (c.y1 - c.y0);
      const main = comps.reduce((a, c) => c && (!a || ext(c) > ext(a)) ? c : a, null);
      if (main) {
        const ok = comps.map(c => c && (ext(c) >= .12 * ext(main) ||
          ((c.x0 + c.x1) / 2 > main.x0 && (c.x0 + c.x1) / 2 < main.x1 && (c.y0 + c.y1) / 2 > main.y0 && (c.y0 + c.y1) / 2 < main.y1)));
        for (let i = 0; i < w * h; i++) if (L[i] && !ok[L[i]]) walls[i] = 0;
        openings = openings.filter(o => ok[L[((o.y0 + o.y1) >> 1) * w + ((o.x0 + o.x1) >> 1)]]);
      }
    }
    return { walls, openings, ts, tb, style, thr };
  }

  function rect(m, w, h, o, v) {
    for (let y = Math.max(0, o.y0 | 0); y < Math.min(h, o.y1); y++) for (let x = Math.max(0, o.x0 | 0); x < Math.min(w, o.x1); x++) m[y * w + x] = v;
  }
  const gap = o => o.h ? o.x1 - o.x0 : o.y1 - o.y0;

  function guessScale(openings, ts) { // pixels per metre
    const d = openings.filter(o => o.type === 'door').map(gap).sort((a, b) => a - b);
    return d.length ? { ppm: d[d.length >> 1] / .84, from: 'doors' } : { ppm: ts / .13, from: 'walls' };
  }

  /** rooms = background regions once walls and openings are sealed */
  function rooms(walls, openings, w, h, ppm) {
    const m = walls.slice(); for (const o of openings) rect(m, w, h, o, 1);
    const { L, comps } = label(m, w, h, 0), out = new Uint8Array(w * h), list = [];
    const { H, V } = runs(m, w, h, 0);
    for (const c of comps) if (c && !c.edge && c.area >= .9 * ppm * ppm) list.push({ id: c.id, area: c.area / ppm / ppm, x0: c.x0, y0: c.y0, x1: c.x1, y1: c.y1, best: -1, cx: 0, cy: 0, slim: 0 });
    const by = new Map(list.map(r => [r.id, r]));
    const edge = comps.map(c => !!c && c.edge);
    for (let i = 0; i < w * h; i++) {
      if (edge[L[i]]) { out[i] = 1; continue; }
      const r = by.get(L[i]); if (!r) continue;
      const x = i % w, y = (i / w) | 0; let l = 0, u = 0;
      if ((x + y) % 3) continue; // label anchor: centre of the widest clear cross
      while (L[i - l] === r.id && l < H[i]) l++; while (L[i - u * w] === r.id && u < V[i]) u++;
      const p = Math.min(l, H[i] - l), z = 1.7 * Math.min(u, V[i] - u), q = Math.min(p, z) + .15 * (p + z);
      r.slim += Math.min(H[i], V[i]); r.n = (r.n || 0) + 1;
      if (q > r.best) { r.best = q; r.cx = x; r.cy = y; }
    }
    for (const r of list) { const t = r.slim / (r.n || 1) / ppm; r.long = r.area / (t * t); r.wide = t; }
    const at = (x, y) => { x |= 0; y |= 0; return x < 0 || y < 0 || x >= w || y >= h ? 0 : L[y * w + x]; };
    for (const o of openings) {
      const mx = (o.x0 + o.x1) >> 1, my = (o.y0 + o.y1) >> 1;
      o.a = o.h ? at(mx, o.y0 - 3) : at(o.x0 - 3, my);
      o.b = o.h ? at(mx, o.y1 + 3) : at(o.x1 + 3, my);
      const oa = !o.a ? true : edge[o.a], ob = !o.b ? true : edge[o.b];
      o.ext = oa !== ob ? (oa ? -1 : 1) : 0; // which side is outdoors
    }
    const foot = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) foot[i] = out[i] ? 0 : 1;
    return { L, list, out, foot, sealed: m };
  }

  function classify(list, openings) {
    const rest = list.slice().sort((a, b) => b.area - a.area);
    for (const r of rest) r.type = '';
    if (rest[0]) rest[0].type = 'living';
    for (const r of rest) if (!r.type) r.type = r.area < 2 ? 'storage' : r.long > 3.4 && r.wide < 2.2 ? 'hall' : r.area < 6.2 ? 'bath' : '';
    const small = rest[rest.length - 1];
    if (rest.length > 3 && small && !small.type && small.area < 10 && !rest.some(r => r.type === 'bath')) small.type = 'bath';
    const free = rest.filter(r => !r.type);
    const joined = r => openings.some(o => o.type === 'opening' && [o.a, o.b].includes(r.id) && [o.a, o.b].includes(rest[0].id));
    const k = free.find(joined) || free.find(r => openings.some(o => o.ext && /door|double/.test(o.type) && [o.a, o.b].includes(r.id))) || (free.length > 2 ? free[free.length - 1] : null);
    if (k) k.type = 'kitchen';
    for (const r of rest) if (!r.type) r.type = 'bedroom';
    const wet = rest.filter(r => r.type === 'bath'); // small ones cannot hold a tub
    wet.forEach((r, i) => { if (r.area < 3 && i) r.type = 'half'; else if (r.area < 4) r.type = 'shower'; });
  }

  /** boundary loops of a mask: outer loops have positive area, holes negative */
  function rings(m, w, h) {
    const W = w + 1, E = new Uint8Array(W * (h + 1)), at = (x, y) => x >= 0 && y >= 0 && x < w && y < h && m[y * w + x];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) {
      if (!at(x, y - 1)) E[y * W + x] |= 1;
      if (!at(x + 1, y)) E[y * W + x + 1] |= 2;
      if (!at(x, y + 1)) E[(y + 1) * W + x + 1] |= 4;
      if (!at(x - 1, y)) E[(y + 1) * W + x] |= 8;
    }
    const D = [1, W, -1, -W], res = [];
    for (let v = 0; v < E.length; v++) while (E[v]) {
      let p = v, d = 0; while (!(E[v] & (1 << d))) d++; const d0 = d;
      const pts = []; let prev = -1;
      for (;;) {
        E[p] &= ~(1 << d);
        if (d !== prev) pts.push([p % W, (p / W) | 0]);
        prev = d; p += D[d];
        let nd = -1; for (const t of [1, 0, 3]) if (p === v && ((d + t) & 3) === d0) break; else if (E[p] & (1 << ((d + t) & 3))) { nd = (d + t) & 3; break; }
        if (nd < 0) break; d = nd;
      }
      if (pts.length > 3) res.push(pts);
    }
    return res;
  }
  const area = r => { let s = 0; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };

  function simplify(r, eps) {
    const far = p => { let b = 0, k = 0; r.forEach((q, i) => { const d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2; if (d > b) { b = d; k = i; } }); return k; };
    const i0 = far([r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length]);
    r = [...r.slice(i0), ...r.slice(0, i0)]; r.push(r[0]);
    const k = far(r[0]), keep = new Uint8Array(r.length); keep[0] = keep[k] = keep[r.length - 1] = 1;
    const st = [[0, k], [k, r.length - 1]];
    while (st.length) {
      const [a, b] = st.pop(); if (b - a < 2) continue;
      const [ax, ay] = r[a], dx = r[b][0] - ax, dy = r[b][1] - ay, l = Math.hypot(dx, dy) || 1; let m = 0, q = -1;
      for (let i = a + 1; i < b; i++) { const d = Math.abs((r[i][0] - ax) * dy - (r[i][1] - ay) * dx) / l; if (d > m) { m = d; q = i; } }
      if (m > eps) { keep[q] = 1; st.push([a, q], [q, b]); }
    }
    const p = r.filter((_, i) => keep[i] && i < r.length - 1), n = p.length;
    if (n < 3) return null;
    // square up edges that are nearly horizontal or vertical
    const kind = p.map((a, i) => { const b = p[(i + 1) % n], dx = Math.abs(b[0] - a[0]), dy = Math.abs(b[1] - a[1]); return dy <= dx * .13 || (dy <= 2 && dx > dy) ? 'h' : dx <= dy * .13 || (dx <= 2 && dy > dx) ? 'v' : 'd'; });
    let s = 0; while (s < n && kind[s] !== 'd' && kind[s] === kind[(s + n - 1) % n]) s++;
    if (s === n) return null;
    const groups = [];
    for (let j = 0; j < n; j++) {
      const i = (s + j) % n, a = p[i], b = p[(i + 1) % n], c = kind[i], g = groups[groups.length - 1];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]), mid = c === 'h' ? (a[1] + b[1]) / 2 : (a[0] + b[0]) / 2;
      if (g && c !== 'd' && g.c === c) { g.s += mid * len; g.l += len; } else groups.push({ c, s: mid * len, l: len, a });
    }
    const q = groups.map((g, i) => {
      const f = groups[(i + groups.length - 1) % groups.length], v = g.a.slice();
      for (const e of [f, g]) { if (e.c === 'h') v[1] = e.s / e.l; if (e.c === 'v') v[0] = e.s / e.l; }
      return v;
    });
    return q.length > 2 && Math.abs(area(q)) > 2 ? q : null;
  }
  const inside = (r, x, y) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };

  /** mask -> [{outer, holes}] in pixel coordinates */
  function polygons(m, w, h, eps) {
    const R = rings(m, w, h).map(r => ({ raw: r, r: simplify(r, eps), a: area(r) })).filter(o => o.r);
    const P = R.filter(o => o.a > 0).map(o => ({ outer: o.r, holes: [], a: o.a, raw: o.raw }));
    for (const q of R) if (q.a < 0 && q.a < -3) {
      const [x, y] = q.raw[0]; let b = null;
      for (const p of P) if (p.a > -q.a && (!b || p.a < b.a) && (inside(p.raw, x + .5, y + .5) || inside(p.raw, x - .5, y - .5) || inside(p.raw, x + .5, y - .5))) b = p;
      if (b) b.holes.push(q.r);
    }
    return P;
  }

  return { detect, rooms, classify, guessScale, polygons, dilate, erode, integral, rect, gap, area, inside, clamp };
})();
if (typeof module !== 'undefined') module.exports = Vision;
