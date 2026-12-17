/* Planlift studio: arrange furniture in one room, model pieces from simple shapes, import models, save rooms as presets. */
const Studio = (() => {
  const F = Furn, lib = F.lib, clone = v => JSON.parse(JSON.stringify(v)), round = v => Math.round(v * 1000) / 1000;
  let st = null, pc = null, grp = null, tc = null, hold = null, mark3 = null, boxes = [], drag = null, sync = [], filter = '', msg = '';

  /* ---------- opening and closing ---------- */
  const span = p => { const x = p.map(q => q[0]), y = p.map(q => q[1]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; };
  function blank(w, d, shape) { // a room on its own, not part of the house
    if (shape) return cutout(shape);
    const ppm = 60, t = 8, m = 60, W = Math.round(w * ppm), D = Math.round(d * ppm), L = { name: 'Room', w: W + 2 * (t + m), h: D + 2 * (t + m), seeds: [], openings: [], ts: t, tb: t, ppm, ppmFrom: 'you', opts: {} };
    L.walls = new Uint8Array(L.w * L.h); V.rect(L.walls, L.w, L.h, { x0: m, y0: m, x1: m + W + 2 * t, y1: m + D + 2 * t }, 1); V.rect(L.walls, L.w, L.h, { x0: m + t, y0: m + t, x1: m + t + W, y1: m + t + D }, 0);
    const a = Math.min(50, W * .6) | 0, o = { x0: m + t + W - a - 14, x1: m + t + W - 14, y0: m + t + D, y1: m + 2 * t + D, h: true, type: 'opening', hinge: 0, side: 1 }; V.rect(L.walls, L.w, L.h, o, 0); L.openings = [o];
    L.seeds = [{ x: m + t + W / 2, y: m + t + D / 2, type: 'custom' }]; refresh(L); return L;
  }
  function cutout(shape) { // a room with any outline: walls run round the outside of it
    const f = Poly.flatten(shape), [x0, y0, x1, y1] = span(f), ppm = 60, t = 8, m = 60, L = { name: 'Room', w: Math.ceil((x1 - x0) * ppm) + 2 * (t + m), h: Math.ceil((y1 - y0) * ppm) + 2 * (t + m), seeds: [], openings: [], ts: t, tb: t, ppm, ppmFrom: 'you', opts: {} }, q = f.map(p => [(p[0] - x0) * ppm + t + m, (p[1] - y0) * ppm + t + m]);
    const { ring, fill } = wallRing(q, L.w, L.h, t); L.walls = ring; let best = null; q.forEach((a, i) => { const b = q[(i + 1) % q.length], h = Math.abs(a[1] - b[1]) < .5, v = Math.abs(a[0] - b[0]) < .5, l = Math.hypot(a[0] - b[0], a[1] - b[1]); if ((!h && !v) || l < 1.1 * ppm) return; const s = l + (h ? 200 : 0) + (h ? a[1] * .3 : 0); if (!best || s > best.s) best = { s, a, b, h, l }; });
    if (best) { const { a, b, h, l } = best, c = h ? Math.round(a[1]) : Math.round(a[0]), e = Math.round(h ? (a[0] + b[0]) / 2 : (a[1] + b[1]) / 2) + Math.round(l / 2 - 40), test = h ? ring[(c + 3) * L.w + e] : ring[e * L.w + c + 3], lo = test ? c : c - t, o = h ? { h, x0: e - 25, x1: e + 25, y0: lo - 1, y1: lo + t + 1 } : { h, y0: e - 25, y1: e + 25, x0: lo - 1, x1: lo + t + 1 }; Object.assign(o, { type: 'opening', hinge: 0, side: 1 }); V.rect(L.walls, L.w, L.h, o, 0); L.openings = [o]; }
    L.seeds = [{ ...middle(fill, L.w, L.h), type: 'custom' }]; refresh(L); return L;
  }
  const roomAt = (L, s) => L.R.list.find(r => r.id === L.R.L[(s.y | 0) * L.w + (s.x | 0)]);
  function start(o) { st = { sel: -1, hist: [], fut: [], ...o }; pc = null; document.body.classList.add('studio'); P.view = 'cutaway'; keys.clear(); ensure(); rebuild(); aim(); render(); keep(); }
  function editRoom(L, r) {
    const a = F.arrange(L, r), p = lib.presets[r.type];
    start({ L, at: { x: r.cx, y: r.cy }, items: clone(a.items), floor: (r.seed && r.seed.floor) || F.room(r.type).floor, name: p ? p.name : '', preset: p ? p.id : null, title: F.room(r.type).name });
    if (a.missed.length) say3(a.missed.join(', ') + ' did not fit.');
  }
  function newRoom(p, o = {}) { const shape = p && p.shape ? clone(p.shape) : null, size = p ? p.size : [4, 3.5], L = blank(...size, shape); start({ ...o, shape, L, at: { ...L.seeds[0] }, scratch: true, size: size.slice(), items: p ? clone(p.items) : [], floor: p ? p.floor : 'wood', name: p ? p.name : '', preset: p ? p.id : null, title: p ? p.name : 'New custom room' }); }
  function close() { tidy(); st = pc = null; document.body.classList.remove('studio'); P.view = 'cutaway'; changed(true); }
  const R = () => roomAt(st.L, st.at);
  function commit(preset) { // write the arrangement back to the plan
    const L = st.L; mark(); const old = R(), s = (old && old.seed) || { x: st.at.x, y: st.at.y }; L.seeds = L.seeds.filter(q => q !== s);
    L.seeds.push(preset ? { x: s.x, y: s.y, type: preset } : { x: s.x, y: s.y, type: s.type || old.type, floor: st.floor, layout: clone(st.items) }); refresh(L);
  }
  function savePreset(asNew) {
    const name = (st.name || '').trim(); if (!name) { say3('Give the room a name first.'); const n = $('s-name'); n && n.focus(); return; }
    const L = st.L, r = R(), id = st.preset && !asNew ? st.preset : F.newId(), c = F.ctx(L, r);
    F.setPreset({ id, name, floor: st.floor, size: [round(c.W), round(c.D)], shape: st.scratch ? st.shape && clone(st.shape) : traced(L, r), items: st.items.map((it, i) => { const q = clone(it); delete q.over; if (F.check(L, r, st.items, i)) q.over = true; return q; }) });
    saveLib(); st.preset = id; if (!st.scratch) commit(id); close(); note = `“${name}” is now in your presets. Pick it as the type of any room.`; inspector(); presetsPanel();
  }

  function traced(L, r) { // outline of a room on the plan, or nothing when it is a plain rectangle
    const m = new Uint8Array(L.w * L.h); for (let y = r.y0; y < r.y1; y++) for (let x = r.x0; x < r.x1; x++) if (L.R.L[y * L.w + x] === r.id) m[y * L.w + x] = 1; const q = V.polygons(m, L.w, L.h, Math.max(1.2, .16 * L.ts)).sort((a, b) => b.a - a.a)[0]; return q && q.outer.length > 4 ? q.outer.map(p => ({ x: round((p[0] - r.x0) / L.ppm), y: round((p[1] - r.y0) / L.ppm), r: 0 })) : null;
  }
  function sketchRoom() { const [w, d] = st.size; Sketch.open({ kind: 'room', title: 'Draw the room outline', closed: true, pts: st.shape || [[0, 0], [w, 0], [w, d], [0, d]].map(p => ({ x: p[0], y: p[1], r: 0 })), done: r => { snap(); reshape(r.pts); } }); }
  function reshape(pts) { // keep furniture where it stood relative to the top left
    const [x0, y0, x1, y1] = span(Poly.flatten(pts)); st.shape = pts.map(p => ({ x: round(p.x - x0), y: round(p.y - y0), r: p.r })); st.size = [round(x1 - x0), round(y1 - y0)]; st.L = blank(...st.size, st.shape); st.at = { ...st.L.seeds[0] }; st.sel = -1; rebuild(); aim(); render(); keep(); const n = st.items.filter((_, i) => F.check(st.L, R(), st.items, i) === 'Goes through a wall').length; if (n) say3(`${n} piece${n > 1 ? 's now cross' : ' now crosses'} a wall. Drag ${n > 1 ? 'them' : 'it'} inside.`);
  }

  /* ---------- scene ---------- */
  function ensure() {
    if (!ren || grp) return; grp = new THREE.Group(); scene.add(grp); hold = new THREE.Group(); scene.add(hold);
    tc = new THREE.TransformControls(cam, $('view')); tc.setSize(.85); tc.setTranslationSnap(.01); tc.setRotationSnap(Math.PI / 36); scene.add(tc);
    tc.addEventListener('change', () => need = true);
    tc.addEventListener('dragging-changed', e => { orbit.enabled = !e.value; if (e.value) { snap(); if (pc.ed) grab(); } else { drawPart(); update(); keep(); } });
    tc.addEventListener('objectChange', () => { if (pc && pc.ed) return morph(); const p = pc && pc.parts[pc.sel], o = tc.object; if (!p || !o) return; p.p = o.position.toArray().map(round); p.r = [o.rotation.x, o.rotation.y, o.rotation.z].map(a => round(a * 180 / Math.PI)); p.z = o.scale.toArray().map(v => Math.max(.005, round(Math.abs(v)))); o.scale.set(...p.z); outline(o); update(); });
  }
  function tidy() { if (!grp) return; tc.detach(); grp.clear(); hold.clear(); outline(); need = true; }
  function outline(o, bad) { if (!scene) return; if (mark3) { scene.remove(mark3); mark3.geometry.dispose(); mark3 = null; } if (o) { o.updateWorldMatrix(true, true); mark3 = new THREE.BoxHelper(o, bad ? '#ff2a10' : '#1f1a0c'); scene.add(mark3); } need = true; }
  const origin = () => { const L = st.L, r = R(); return [(r.x0 - L.ox) / L.ppm, st.scratch ? 0 : P.active * (S.wallH + House.SLAB), (r.y0 - L.oy) / L.ppm]; };
  function rebuild3() { // called by the app in place of its own house build
    if (!ren) return; if (house) { scene.remove(house); house.traverse(o => o.geometry && !o.geometry.shared && o.geometry.dispose()); house = null; }
    if (pc) return drawPart(); const L = st.L, r = R(); if (!r) return;
    r.seed = { ...(r.seed || {}), floor: st.floor }; house = House.build(st.scratch ? [L] : P.levels, { ...S, cut: 1.05 }, 'cutaway', st.scratch ? 0 : P.active, r.id); scene.add(house); shade(); drawItems();
  }
  function shade() { const z = house ? house.userData.size : { x: 4, z: 4 }, d = Math.max(z.x, z.z) * .5 + 5, c = sun.shadow.camera; c.left = c.bottom = -d * 1.2; c.right = c.top = d * 1.2; c.near = 1; c.far = 120; c.updateProjectionMatrix(); light(); hemi.intensity = .66; sun.intensity = .85; }
  const rebuild = () => rebuild3();
  function drawItems() { if (!grp) return; grp.clear(); hold.clear(); tc.detach(); const [x, y, z] = origin(); grp.position.set(x, y + .012, z); boxes = st.items.map(it => { const g = F.item(it) || new THREE.Group(); g.position.set(it.x, it.y || 0, it.z); grp.add(g); return g; }); ring(); }
  function ring() { const g = boxes[st.sel]; outline(g, g && F.check(st.L, R(), st.items, st.sel)); }
  function aim(dir) {
    if (!ren) return; cam.fov = 38; cam.updateProjectionMatrix(); orbit.enabled = true; let c, r;
    if (pc) { const b = F.box(pc.parts.length ? pc.parts : [{ s: 'box', c: '#ffffff', f: 'matte', p: [0, .5, 0], r: [0, 0, 0], z: [1, 1, 1] }]); c = b.getCenter(new THREE.Vector3()); r = Math.max(.5, b.getSize(new THREE.Vector3()).length() / 2); }
    else { const q = R(), o = origin(), k = F.ctx(st.L, q); c = new THREE.Vector3(o[0] + k.W / 2, o[1] + .3, o[2] + k.D / 2); r = Math.hypot(k.W, k.D) / 2 + .4; }
    const d = r / (Math.tan(cam.fov * Math.PI / 360) * Math.min(1, cam.aspect * .9)) * 1.12; orbit.target.copy(c); orbit.minDistance = .3; orbit.maxDistance = d * 4; cam.position.copy(c).addScaledVector(new THREE.Vector3(...(dir || [.35, pc ? .55 : 1.15, pc ? 1 : .85])).normalize(), d); orbit.update(); need = true;
  }

  /* ---------- history and drafts ---------- */
  const T = () => pc || st, shot = () => JSON.stringify(pc ? pc.parts : [st.items, st.floor, st.shape, st.size]);
  function snap() { const t = T(); t.hist.push(shot()); if (t.hist.length > 80) t.hist.shift(); t.fut = []; }
  function back(a, b) { const t = T(); if (!t[a].length) return; t[b].push(shot()); const d = JSON.parse(t[a].pop()); if (pc) { pc.parts = d; pc.sel = Math.min(pc.sel, d.length - 1); if (pc.ed) { pc.ed.sel.clear(); if (!d[pc.sel] || d[pc.sel].s !== 'poly') pc.ed = null; } drawPart(); } else { let sh, sz; [st.items, st.floor, sh, sz] = d; if (st.scratch && JSON.stringify([sh, sz]) !== JSON.stringify([st.shape, st.size])) { st.shape = sh; st.size = sz; st.L = blank(...sz, sh); st.at = { ...st.L.seeds[0] }; } st.sel = Math.min(st.sel, st.items.length - 1); rebuild(); } render(); keep(); }
  const keep = () => remember();
  const draft = () => st && { scratch: !!st.scratch, size: st.size, shape: st.shape, solo: !!st.solo, at: st.at, items: st.items, floor: st.floor, name: st.name, preset: st.preset, title: st.title, pc: pc && { id: pc.id, name: pc.name, parts: pc.parts } };
  function resume(d) {
    if (!d || !d.at) return; const items = F.cleanItems(d.items), o = { at: { x: +d.at.x || 0, y: +d.at.y || 0 }, items, floor: F.FLOORS[d.floor] ? d.floor : 'wood', name: String(d.name || ''), preset: lib.presets[d.preset] ? d.preset : null, title: String(d.title || '') };
    if (d.scratch) { const s = (d.size || [4, 3.5]).map(v => V.clamp(+v || 4, 1, 14)); o.shape = F.cleanShape(d.shape); o.solo = !!d.solo; o.L = blank(...s, o.shape); o.at = { ...o.L.seeds[0] }; o.size = s; o.scratch = true; } else o.L = cur();
    if (!roomAt(o.L, o.at)) return; start(o); if (d.pc) model({ id: d.pc.id || null, name: String(d.pc.name || ''), parts: F.cleanParts(d.pc.parts) });
  }

  /* ---------- arranging ---------- */
  function addPiece(k) { snap(); st.items.push(F.add(st.L, R(), st.items, k)); st.sel = st.items.length - 1; drawItems(); render(); keep(); }
  function change(fn) { const it = st.items[st.sel]; if (!it) return; snap(); fn(it); delete it.over; drawItems(); update(); keep(); }
  const act = {
    turn: a => change(it => { it.r = (it.r + a + 360) % 360; }),
    copy: () => { const it = st.items[st.sel]; if (!it) return; snap(); st.items.push({ ...it, x: it.x + .3, z: it.z + .3 }); st.sel = st.items.length - 1; drawItems(); render(); keep(); },
    drop: () => { if (st.sel < 0) return; snap(); st.items.splice(st.sel, 1); st.sel = -1; drawItems(); render(); keep(); }
  };
  function settle(it) { // snap edges to the walls when close
    const r = R(), c = F.ctx(st.L, r), [hx, hz] = F.half(it), at = (x, z) => { const X = Math.round(x * c.ppm) + 5, Z = Math.round(z * c.ppm) + 5; return c.room(X, Z, X + 1, Z + 1); };
    it.x = V.clamp(it.x, Math.min(hx, c.W / 2), Math.max(c.W - hx, c.W / 2)); it.z = V.clamp(it.z, Math.min(hz, c.D / 2), Math.max(c.D - hz, c.D / 2)); if (!at(it.x, it.z)) return;
    for (const [ax, h, s] of [['x', hx, -1], ['x', hx, 1], ['z', hz, -1], ['z', hz, 1]]) { let d = 0; while (d < h + .16 && at(it.x + (ax === 'x' ? s * d : 0), it.z + (ax === 'z' ? s * d : 0))) d += .01; if (Math.abs(d - h) < .14) it[ax] += s * (d - h - .005); }
  }

  /* ---------- pointer ---------- */
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), tmp = new THREE.Vector3();
  function cast(e) { const b = $('view').getBoundingClientRect(); ray.setFromCamera({ x: (e.clientX - b.left) / b.width * 2 - 1, y: 1 - (e.clientY - b.top) / b.height * 2 }, cam); }
  function pick(e, list) { cast(e); let best = null; list.forEach((g, i) => { const h = ray.intersectObject(g, true)[0]; if (h && (!best || h.distance < best.d)) best = { i, d: h.distance, y: h.point.y }; }); return best; }
  $('view').addEventListener('pointerdown', e => {
    if (!st || !ren || e.button) return;
    if (pc) { if (tc.object && tc.axis) return; if (pc.ed) { touch(e); return; } const h = pick(e, boxes); drag = { tap: h ? h.i : -1, x: e.clientX, y: e.clientY }; return; }
    const h = pick(e, boxes); if (!h) { drag = { tap: -1, x: e.clientX, y: e.clientY }; return; }
    if (st.sel !== h.i) { st.sel = h.i; render(); } ring(); orbit.enabled = false; $('view').setPointerCapture(e.pointerId); plane.constant = -h.y; ray.ray.intersectPlane(plane, tmp); const it = st.items[h.i]; drag = { it, g: boxes[h.i], dx: it.x - tmp.x, dz: it.z - tmp.z, x: e.clientX, y: e.clientY };
  }, true);
  $('view').addEventListener('pointermove', e => {
    if (drag && drag.box && st) return lasso(e); if (!drag || !drag.it || !st) return; if (!drag.on) { if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return; drag.on = true; snap(); }
    cast(e); if (!ray.ray.intersectPlane(plane, tmp)) return; const { it, g } = drag; it.x = tmp.x + drag.dx; it.z = tmp.z + drag.dz; delete it.over; if (!e.shiftKey) settle(it); g.position.set(it.x, it.y || 0, it.z); ring(); update();
  }, true);
  for (const t of ['pointerup', 'pointercancel']) $('view').addEventListener(t, e => {
    if (!drag || !st) return; const d = drag; drag = null; if (d.it) { orbit.enabled = true; if (d.on) keep(); return; } if (d.box) return lassoEnd(d, e);
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) return; if (pc && pc.ed) return choose(e); if (pc) { pc.sel = d.tap; drawPart(); } else { st.sel = -1; ring(); } render();
  }, true);
  function key(e) { // true when handled
    if (!st) return false; const k = e.key.toLowerCase(), z = (e.metaKey || e.ctrlKey);
    if (z && k === 'z') { e.shiftKey ? back('fut', 'hist') : back('hist', 'fut'); return true; } if (z && k === 'd') { pc ? partAct.copy() : act.copy(); return true; } if (z) return false; if (pc && pc.ed) return editKey(k);
    if (k === 'delete' || k === 'backspace') { pc ? partAct.drop() : act.drop(); return true; } if (k === 'escape') { if (pc) pc.sel = -1, drawPart(); else st.sel = -1, ring(); render(); return true; }
    if (pc) { const m = { m: 'translate', t: 'rotate', s: 'scale' }[k]; if (m) { pc.mode = m; tc.setMode(m); render(); return true; } return false; }
    if (st.sel < 0) return false; if (k === 'r') { act.turn(e.shiftKey ? 15 : 90); return true; } const s = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k]; if (s) { change(it => { it.x += s[0] * .05; it.z += s[1] * .05; }); return true; } return false;
  }

  /* ---------- modelling one piece ---------- */
  function model(p, place) { snap0(); pc = { id: p.id || null, name: p.name || '', parts: clone(p.parts || []), sel: p.parts && p.parts.length ? -1 : -1, hist: [], fut: [], mode: 'translate', place }; if (house) { scene.remove(house); house = null; } grp && grp.clear(); drawPart(); aim(); render(); keep(); }
  const snap0 = () => { drag = null; outline(); };
  function drawPart() {
    if (!grp || !pc) return; tc.detach(); grp.clear(); hold.clear(); hold.position.set(0, 0, 0); outline(); F.clip.constant = 1e4; boxes = pc.parts.map(p => { const o = F.part(p); hold.add(o); return o; });
    const b = pc.parts.length ? F.box(pc.parts) : new THREE.Box3(new THREE.Vector3(-.5, 0, -.5), new THREE.Vector3(.5, 1, .5)), s = Math.max(2, Math.ceil(Math.max(b.max.x, -b.min.x, b.max.z, -b.min.z) * 2 + 1)), m = House.materials(), G = new House.Mesher(); // floor grid and the wall behind
    G.box(m.linen, -s / 2, -.04, b.min.z - .06, s / 2, -.002, s / 2); G.box(m.linen, -s / 2, -.04, b.min.z - .06, s / 2, Math.max(1, b.max.y + .3), b.min.z - .02); grp.position.set(0, 0, 0); grp.add(G.group(false)); const grid = new THREE.GridHelper(Math.max(s, 2), Math.max(s, 2) * 4, '#b79d4c', '#dccb8c'); grid.position.y = .001; grp.add(grid);
    const o = boxes[pc.sel]; if (!o) pc.ed = null; if (o) { tc.setMode(pc.mode); if (pc.ed) cage(); else { tc.setSpace('world'); tc.attach(o); outline(o); } } shade(); need = true;
  }

  /* ---------- polygon editing ---------- */
  const tone = p => ({ c: p && p.c || '#b98753', f: p && p.f || 'matte' });
  const ext = p => { if (p.s !== 'poly') return [1, 1, 1]; const [a, b] = Poly.bounds(p.g); return b.map((v, i) => Math.max(1e-4, v - a[i])); };
  function seat(g, p = {}) { const [a, b] = Poly.bounds(g), c = a.map((v, i) => (v + b[i]) / 2); return { s: 'poly', sm: 0, flat: false, r: [0, 0, 0], ...p, g: { ...g, v: g.v.map(q => q.map((v, i) => v - c[i])) }, p: c.map(round), z: [1, 1, 1] }; }
  function newMesh(k, like) { const g = Poly.prim(k), d = { ring: [.5, .5, .5], pipe: [.4, .5, .4], plane: [.6, 1, .6] }[k], q = seat({ ...g, v: g.v.map(v => v.map((x, i) => x * d[i])) }, tone(like)); q.p[1] = k === 'plane' ? .3 : (Poly.bounds(q.g)[1][1]); return q; }
  function toPoly(p) { // any part -> polygon mesh with its size baked in
    if (p.s === 'poly') return { ...p, g: p.z.every(v => v === 1) ? p.g : { ...p.g, v: p.g.v.map(q => q.map((v, i) => v * p.z[i])) }, z: [1, 1, 1] };
    let g, c = tone(p); if (p.s === 'mesh') { const m = lib.meshes[p.m]; if (!m) return 'That model is missing.'; const n = m.groups.reduce((s, q) => s + q.pos.length / 9, 0); if (n > 12000) return `This model has ${Math.round(n).toLocaleString()} triangles. Editing works up to 12,000.`; const v = [], f = [], k = []; for (const q of m.groups) for (let i = 0; i < q.pos.length; i += 9) { const s = v.length; for (let j = 0; j < 9; j += 3) v.push([q.pos[i + j], q.pos[i + j + 1], q.pos[i + j + 2]]); f.push([s, s + 1, s + 2]); k.push(q.color); } g = Poly.merge2(Poly.weld(Poly.make(v, f, k), 1e-5)); c = { c: m.groups[0].color, f: 'matte' }; } else g = Poly.prim(p.s);
    return { s: 'poly', ...c, sm: 0, flat: false, p: p.p.slice(), r: p.r.slice(), z: [1, 1, 1], g: { ...g, v: g.v.map(q => q.map((v, i) => v * p.z[i])) } };
  }
  function enterEdit() { const p = pc.parts[pc.sel]; if (!p) return; const q = toPoly(p); if (typeof q === 'string') return say3(q); snap(); delete q.o; pc.parts[pc.sel] = q; pc.ed = { mode: 'face', sel: new Set(), amt: .1, cuts: 1, col: q.c }; pc.mode = 'translate'; drawPart(); render(); keep(); }
  function leaveEdit() { pc.ed = null; const p = pc.parts[pc.sel]; if (p) { const [a, b] = Poly.bounds(p.g), c = a.map((v, i) => (v + b[i]) / 2), o = boxes[pc.sel], w = o.localToWorld(new THREE.Vector3(...c)); p.g = { ...p.g, v: p.g.v.map(q => q.map((v, i) => v - c[i])) }; p.p = w.toArray().map(round); } pc.mode = 'translate'; drawPart(); render(); keep(); }
  const picked = (g, ed) => { const s = new Set(); for (const q of ed.sel) if (ed.mode === 'vert') s.add(q); else if (ed.mode === 'edge') Poly.ends(q).forEach(a => s.add(a)); else (g.f[q] || []).forEach(a => s.add(a)); return s; };
  const lineMat = new THREE.LineBasicMaterial({ color: '#1f1a0c' }), selMat = new THREE.MeshBasicMaterial({ color: '#e0341c', transparent: true, opacity: .55, side: THREE.DoubleSide, depthWrite: false }), barMat = new THREE.MeshBasicMaterial({ color: '#e0341c' });
  let pivot = null, held = null;
  function cage() { // wire, points and selection drawn over the part being edited
    const o = boxes[pc.sel], ed = pc.ed, p = pc.parts[pc.sel], g = p.g, P3 = a => new THREE.Vector3(...g.v[a]), E = Poly.edges(g), kids = [], geo = (pts, G = new THREE.BufferGeometry()) => G.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const ln = []; for (const e of E.values()) ln.push(...g.v[e.a], ...g.v[e.b]); kids.push(new THREE.LineSegments(geo(ln), lineMat)); const dist = cam.position.distanceTo(o.localToWorld(new THREE.Vector3()));
    if (ed.mode === 'vert') { const a = [], b = []; g.v.forEach((v, i) => (ed.sel.has(i) ? b : a).push(...v)); kids.push(new THREE.Points(geo(a), new THREE.PointsMaterial({ color: '#1f1a0c', size: 7, sizeAttenuation: false })), new THREE.Points(geo(b), new THREE.PointsMaterial({ color: '#e0341c', size: 11, sizeAttenuation: false, depthTest: false }))); }
    if (ed.mode === 'edge') for (const k of ed.sel) { const e = E.get(k); if (!e) continue; const a = P3(e.a), b = P3(e.b), m = new THREE.Mesh(shapeBar, barMat); m.position.copy(a).add(b).multiplyScalar(.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); m.scale.set(dist * .004, a.distanceTo(b), dist * .004); kids.push(m); }
    if (ed.mode === 'face' && ed.sel.size) { const t = []; for (const i of ed.sel) if (g.f[i]) { const s = Poly.make(g.f[i].map(a => g.v[a]), [g.f[i].map((_, j) => j)]); for (const c of Poly.triangles(s).t) t.push(...c.flatMap(j => s.v[j])); } kids.push(new THREE.Mesh(geo(t), selMat)); }
    for (const k of kids) { k.cage = true; o.add(k); } const sel = picked(g, ed); tc.detach(); pivot = null; if (!sel.size) return;
    pivot = new THREE.Object3D(); pivot.cage = true; pivot.position.set(...Poly.mean([...sel].map(a => g.v[a]))); if (ed.mode === 'face') { const n = Poly.mean([...ed.sel].map(i => Poly.normal(g, i))); if (Math.hypot(...n) > .1) pivot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...n).normalize()); } o.add(pivot); pivot.updateWorldMatrix(true, false); tc.setSpace(ed.mode === 'face' ? 'local' : 'world'); if (pc.mode === 'scale') tc.setSpace('local'); tc.attach(pivot);
  }
  const shapeBar = new THREE.BoxGeometry(1, 1, 1); shapeBar.shared = true;
  function grab() { pivot.updateMatrix(); held = { inv: pivot.matrix.clone().invert(), v: pc.parts[pc.sel].g.v, sel: picked(pc.parts[pc.sel].g, pc.ed) }; }
  function morph() { if (!held || !pivot) return; pivot.updateMatrix(); const M = pivot.matrix.clone().multiply(held.inv), p = pc.parts[pc.sel], v = held.v.slice(), t = new THREE.Vector3(); for (const a of held.sel) v[a] = t.set(...held.v[a]).applyMatrix4(M).toArray(); swapMesh({ ...p.g, v }); update(); }
  function swapMesh(g) { // redraw only this part while dragging
    const p = pc.parts[pc.sel], o = boxes[pc.sel], old = p.g; p.g = g; for (const c of o.children.slice()) if (c !== pivot) { o.remove(c); if (c.cage && c.geometry && !c.geometry.shared) c.geometry.dispose(); } for (const c of F.part(p).children.slice()) o.add(c); F.forget(old); const ln = []; for (const e of Poly.edges(g).values()) ln.push(...g.v[e.a], ...g.v[e.b]); const l = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(ln, 3)), lineMat); l.cage = true; o.add(l); need = true;
  }
  const screenOf = a => { const b = $('view').getBoundingClientRect(), v = boxes[pc.sel].localToWorld(new THREE.Vector3(...pc.parts[pc.sel].g.v[a])).project(cam); return [b.left + (v.x + 1) / 2 * b.width, b.top + (1 - v.y) / 2 * b.height, v.z]; };
  function facing() { // faces turned towards the viewer
    const g = pc.parts[pc.sel].g, c = boxes[pc.sel].worldToLocal(cam.position.clone()).toArray(), s = new Set(); g.f.forEach((f, i) => { const n = Poly.normal(g, i), a = g.v[f[0]]; if (n[0] * (c[0] - a[0]) + n[1] * (c[1] - a[1]) + n[2] * (c[2] - a[2]) > 0) s.add(i); }); return s;
  }
  function find(e) {
    const ed = pc.ed, g = pc.parts[pc.sel].g; if (ed.mode === 'face') { cast(e); const h = ray.intersectObjects(boxes[pc.sel].children.filter(c => c.faces), false)[0]; return h ? h.object.faces[h.faceIndex] : null; }
    const vis = facing(), ok = new Set(), E = Poly.edges(g); for (const i of vis) g.f[i].forEach(a => ok.add(a)); const pos = g.v.map((_, i) => ok.has(i) ? screenOf(i) : null), lim = e.pointerType === 'touch' ? 24 : 13; let best = null, bd = lim;
    if (ed.mode === 'vert') pos.forEach((q, i) => { if (!q) return; const d = Math.hypot(q[0] - e.clientX, q[1] - e.clientY) + q[2] * 2; if (d < bd + 2 && (best === null || d < bd)) { bd = d; best = i; } });
    else for (const x of E.values()) { if (!x.f.some(i => vis.has(i)) && x.f.length > 1) continue; const a = pos[x.a] || screenOf(x.a), b = pos[x.b] || screenOf(x.b), dx = b[0] - a[0], dy = b[1] - a[1], t = V.clamp(((e.clientX - a[0]) * dx + (e.clientY - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1), d = Math.hypot(a[0] + dx * t - e.clientX, a[1] + dy * t - e.clientY); if (d < bd) { bd = d; best = x.k; } } return best;
  }
  function touch(e) { drag = { tap: 0, x: e.clientX, y: e.clientY }; if (e.shiftKey && find(e) === null) { drag.box = el('div', { className: 'lasso' }); document.body.append(drag.box); orbit.enabled = false; $('view').setPointerCapture(e.pointerId); } }
  function lasso(e) { const d = drag; Object.assign(d.box.style, { left: Math.min(d.x, e.clientX) + 'px', top: Math.min(d.y, e.clientY) + 'px', width: Math.abs(d.x - e.clientX) + 'px', height: Math.abs(d.y - e.clientY) + 'px' }); }
  function lassoEnd(d, e) { d.box.remove(); orbit.enabled = true; const ed = pc.ed, g = pc.parts[pc.sel].g, x0 = Math.min(d.x, e.clientX), x1 = Math.max(d.x, e.clientX), y0 = Math.min(d.y, e.clientY), y1 = Math.max(d.y, e.clientY), vis = facing(), ok = new Set(); for (const i of vis) g.f[i].forEach(a => ok.add(a)); const inn = new Set(g.v.map((_, i) => i).filter(i => { if (!ok.has(i)) return false; const q = screenOf(i); return q[0] > x0 && q[0] < x1 && q[1] > y0 && q[1] < y1; })); if (ed.mode === 'vert') inn.forEach(i => ed.sel.add(i)); else if (ed.mode === 'edge') { for (const q of Poly.edges(g).values()) if (inn.has(q.a) && inn.has(q.b)) ed.sel.add(q.k); } else for (const i of vis) if (g.f[i].every(a => inn.has(a))) ed.sel.add(i); drawPart(); render(); }
  function choose(e) { const ed = pc.ed, h = find(e); if (h === null) { if (!e.shiftKey) ed.sel.clear(); } else if (e.shiftKey || ed.many) ed.sel.has(h) ? ed.sel.delete(h) : ed.sel.add(h); else { ed.sel.clear(); ed.sel.add(h); } drawPart(); render(); }
  $('view').addEventListener('dblclick', e => { if (pc && pc.ed && pc.ed.mode === 'edge') { const k = find(e); if (k) { pc.ed.sel = Poly.loop(pc.parts[pc.sel].g, k); drawPart(); render(); } } });
  function setMode(m) { const ed = pc.ed, g = pc.parts[pc.sel].g, s = picked(g, ed); ed.mode = m; ed.sel = m === 'vert' ? s : m === 'edge' ? new Set([...Poly.edges(g).values()].filter(e => s.has(e.a) && s.has(e.b)).map(e => e.k)) : new Set(g.f.map((_, i) => i).filter(i => g.f[i].every(a => s.has(a)))); drawPart(); render(); }
  function op(fn, done) { const p = pc.parts[pc.sel], ed = pc.ed, r = fn(p.g, ed.sel); if (typeof r === 'string') { msg = r; return render(); } if (r.g.f.length > 20000) { msg = 'That would make more than 20,000 faces.'; return render(); } snap(); p.g = r.g; ed.mode = r.mode || ed.mode; ed.sel = new Set(r.sel); msg = done || ''; drawPart(); render(); keep(); }
  const run = {
    extrude: () => op((g, s) => pc.ed.mode === 'edge' ? Poly.pull(g, s, pc.ed.amt) : pc.ed.mode === 'face' ? Poly.extrude(g, s, pc.ed.amt) : 'Switch to Faces to extrude.'), inset: () => op((g, s) => pc.ed.mode === 'face' ? Poly.inset(g, s, Math.abs(pc.ed.amt)) : 'Switch to Faces to inset.'), divide: () => op(Poly.subdivide), bridge: () => op(Poly.bridge), cut: () => op((g, s) => pc.ed.mode === 'edge' && s.size ? Poly.loopCut(g, [...s][0], pc.ed.cuts) : 'Switch to Edges and select one to cut across.'), loop: () => { const ed = pc.ed, g = pc.parts[pc.sel].g, o = new Set(); for (const k of ed.sel) for (const q of Poly.loop(g, k)) o.add(q); ed.sel = o; drawPart(); render(); },
    dissolve: () => op(Poly.dissolve), merge: () => op(Poly.merge), fill: () => op((g, s) => Poly.fill(g, picked(g, pc.ed))), drop: () => op((g, s) => s.size ? Poly.remove(g, s, pc.ed.mode) : 'Select something to delete.'), flip: () => op((g, s) => ({ g: Poly.flip(g, s.size ? s : null), sel: [...s] })), bevel: () => op(g => Poly.bevel(g, Math.abs(pc.ed.amt) / 4)), mirror: () => op(Poly.mirror),
    all: () => { const ed = pc.ed, g = pc.parts[pc.sel].g, a = ed.mode === 'vert' ? g.v.map((_, i) => i) : ed.mode === 'edge' ? [...Poly.edges(g).keys()] : g.f.map((_, i) => i); ed.sel = ed.sel.size === a.length ? new Set() : new Set(a); drawPart(); render(); }
  };
  function editKey(k) { const m = { m: 'translate', t: 'rotate', s: 'scale' }[k]; if (m) { pc.mode = m; drawPart(); render(); return true; } if ('123'.includes(k) && k) { setMode(['vert', 'edge', 'face'][k - 1]); return true; } const f = { e: run.extrude, i: run.inset, c: run.cut, f: run.fill, l: run.loop, a: run.all, b: run.bevel, x: run.drop, delete: run.drop, backspace: run.drop }[k]; if (f) { f(); return true; } if (k === 'escape') { if (pc.ed.sel.size) { pc.ed.sel.clear(); drawPart(); render(); } else leaveEdit(); return true; } return false; }
  const surface = p => [el('label', { textContent: 'Smoothing' }, [el('input', { type: 'range', id: 's-sm', min: 0, max: 3, step: 1, value: p.sm || 0, onchange: e => { const v = +e.target.value; snap(); p.sm = v; drawPart(); update(); keep(); } })]), el('label', { className: 'chk' }, [el('input', { type: 'checkbox', id: 's-flat', checked: !!p.flat, onchange: e => { snap(); p.flat = e.target.checked; drawPart(); update(); keep(); } }), ' Faceted'])];
  function editPanel(p) {
    const ed = pc.ed, n = ed.sel.size, b = (t, f, o = {}) => btn(t, f, o), md = (m, t) => b(t, () => setMode(m), { 'aria-pressed': String(ed.mode === m), id: 'e-' + m }), gz = (m, t) => b(t, () => { pc.mode = m; drawPart(); render(); }, { 'aria-pressed': String(pc.mode === m) }), word = { vert: 'point', edge: 'edge', face: 'face' }[ed.mode], g = p.g, sel = picked(g, ed), mid = i => sel.size ? Poly.mean([...sel].map(a => g.v[a]))[i] : 0;
    const shift = (i, v) => { const s = picked(p.g, ed), d = v - Poly.mean([...s].map(a => p.g.v[a]))[i]; snap(); p.g = { ...p.g, v: p.g.v.map((q, a) => s.has(a) ? q.map((x, j) => j === i ? x + d : x) : q) }; drawPart(); update(); keep(); };
    return [el('div', { className: 'row' }, [b('Finish editing', leaveEdit, { className: 'main', id: 'e-done' })]), el('div', { className: 'row' }, [md('vert', 'Points'), md('edge', 'Edges'), md('face', 'Faces'), b('Select all', run.all, { id: 'e-all' }), b('Pick several', () => { ed.many = !ed.many; render(); }, { 'aria-pressed': String(!!ed.many) })]), el('div', { className: 'row' }, [gz('translate', 'Move'), gz('rotate', 'Turn'), gz('scale', 'Stretch')]),
      el('p', { id: 'e-count', textContent: n ? `${n} ${word}${n > 1 ? 's' : ''} selected. The whole shape has ${g.f.length} faces.` : `Click a ${word} to select it. Hold Shift to add more, or Shift-drag a box.` }),
      n ? el('div', { className: 'grid three' }, [num('Sideways', 'e-0', () => { const s = picked(p.g, ed); return Poly.mean([...s].map(a => p.g.v[a]))[0]; }, v => shift(0, v)), num('Up', 'e-1', () => { const s = picked(p.g, ed); return Poly.mean([...s].map(a => p.g.v[a]))[1]; }, v => shift(1, v)), num('Forward', 'e-2', () => { const s = picked(p.g, ed); return Poly.mean([...s].map(a => p.g.v[a]))[2]; }, v => shift(2, v))]) : null,
      el('div', { className: 'grid' }, [num('Amount', 'e-amt', () => ed.amt, v => { ed.amt = v; }, { min: -5, max: 5 }), ed.mode === 'edge' ? num('Cuts', 'e-cuts', () => ed.cuts, v => { ed.cuts = Math.round(v); }, { raw: 1, min: 1, max: 20, step: 1 }) : null].filter(Boolean)),
      el('div', { className: 'chips', id: 'e-ops' }, (ed.mode === 'face' ? [['Extrude', run.extrude], ['Inset', run.inset], ['Divide', run.divide], ['Bridge two', run.bridge], ['Flip', run.flip], ['Delete', run.drop]] : ed.mode === 'edge' ? [['Loop cut', run.cut], ['Select loop', run.loop], ['Extrude', run.extrude], ['Dissolve', run.dissolve], ['Fill hole', run.fill], ['Delete', run.drop]] : [['Merge', run.merge], ['Fill hole', run.fill], ['Delete', run.drop]]).map(([t, f]) => b(t, f))),
      ed.mode === 'face' ? el('div', { className: 'grid' }, [el('label', { textContent: 'Face colour' }, [el('input', { type: 'color', id: 'e-col', value: ed.col, onchange: e => { ed.col = e.target.value; } })]), b('Paint selected faces', () => op((g, s) => s.size ? { g: { ...g, k: g.k.map((c, i) => s.has(i) ? ed.col : c) }, sel: [...s] } : 'Select faces to paint.'), { id: 'e-paint' })]) : null,
      el('h3', { textContent: 'Whole shape' }), el('div', { className: 'chips' }, [b('Bevel every edge', run.bevel, { id: 'e-bevel' }), b('Mirror right to left', run.mirror, { id: 'e-mirror' })]), el('div', { className: 'grid' }, surface(p)), el('details', {}, [el('summary', { textContent: 'Keyboard shortcuts' }), el('p', { textContent: '1 points, 2 edges, 3 faces. M move, T turn, S stretch. E extrude, I inset, C loop cut, L select loop, F fill, B bevel, A all, X delete. Double-click an edge to select its loop.' })])].filter(Boolean);
  }
  function combinePanel(p) {
    const names = {}; pc.parts.forEach((q, i) => { if (i !== pc.sel) names[i] = `${i + 1}. ${q.s === 'mesh' ? 'Imported model' : F.SHAPES[q.s]}`; }); const keys = Object.keys(names); if (!names[pc.mate]) pc.mate = keys[keys.length - 1];
    const go = (kind, ok) => { const i = pc.sel, j = +pc.mate, a = world(pc.parts[i]), b = world(pc.parts[j]); const err = [a, b].find(x => typeof x === 'string'); if (err) return say3(err); if (a.f.length + b.f.length > 6000) return say3('Those shapes are too detailed to combine. Keep the pair under 6,000 faces.'); const paint = (g, c) => ({ ...g, k: g.k.map(x => x || c) }), c = pc.parts[i].c || a.k[0] || '#b98753', bc = pc.parts[j].c || b.k[0] || c, B2 = kind === 'cut' || bc === c ? b : paint(b, bc), r = kind === 'group' ? { g: Poly.join(a, B2) } : Poly.boolean(a, B2, kind); if (typeof r === 'string') return say3(r); snap(); const q = seat(r.g, { c, f: pc.parts[i].f || 'matte' }); pc.parts = pc.parts.filter((_, k) => k !== i && k !== j); pc.parts.push(q); pc.sel = pc.parts.length - 1; msg = ok; drawPart(); render(); keep(); };
    return [el('h3', { textContent: 'Combine with another shape' }), select('s-mate', names, pc.mate, v => { pc.mate = v; }, 'Other shape'), el('div', { className: 'chips', id: 's-bool' }, [btn('Cut it out of this', () => go('cut', 'Cut out.')), btn('Fuse together', () => go('join', 'Fused.')), btn('Keep the overlap', () => go('overlap', 'Kept the overlap.')), btn('Group as one', () => go('group', 'Grouped.'))])];
  }
  function world(p) { const q = toPoly(p); if (typeof q === 'string') return q; const o = new THREE.Object3D(); F.pose(o, q); const t = new THREE.Vector3(); let g = q.g; for (let i = 0; i < (q.sm || 0); i++) g = Poly.smooth(g).g; return { ...g, v: g.v.map(v => t.set(...v).applyMatrix4(o.matrixWorld).toArray()) }; }
  function sketchPart(p) {
    Sketch.open({ title: p ? 'Edit the outline' : 'Draw an outline to model', kind: p ? p.o.kind : 'solid', pts: p ? p.o.pts : [], closed: p ? p.o.closed : false, amount: p ? p.o.amount : null, done: r => {
      const g = r.kind === 'solid' ? Poly.solid(r.flat, r.amount) : r.kind === 'spin' ? Poly.spin(r.flat, r.amount, r.closed) : Poly.sweep(r.flat, r.amount / 2, 12, r.closed), q = seat(g, { ...tone(p || pc.parts[pc.sel]), o: { kind: r.kind, pts: r.pts, closed: r.closed, amount: r.amount } }); if (!p) return addPart(q); snap(); Object.assign(p, { g: q.g, o: q.o }); drawPart(); render(); keep();
    } });
  }
  function modelOnly(p) { newRoom(null, { solo: true }); model(p || {}, false); }
  function pieceFile(p) { const g = F.item({ p: p.id, x: 0, z: 0, r: 0, w: F.spec(p.id).w, d: F.spec(p.id).d, h: 1 }); new THREE.GLTFExporter().parse(g, b => save(p.name.replace(/[^\w -]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() + '.glb' , new Blob([b], { type: 'model/gltf-binary' })), () => say('The model could not be exported.'), { binary: true }); }

  const FRESH = { box: [.5, .5, .5], cylinder: [.4, .5, .4], cone: [.4, .5, .4], ball: [.4, .4, .4], wedge: [.5, .4, .5] };
  function addPart(p) { snap(); pc.parts.push(p); pc.sel = pc.parts.length - 1; drawPart(); render(); keep(); }
  const partAct = {
    copy() { const p = pc.parts[pc.sel]; if (p) { const q = clone(p); q.p[0] = round(q.p[0] + .1); addPart(q); } },
    mirror() { const p = pc.parts[pc.sel]; if (p) { const q = clone(p); q.p[0] = -q.p[0]; q.r[1] = -q.r[1]; q.r[2] = -q.r[2]; addPart(q); } },
    drop() { if (pc.sel < 0) return; snap(); pc.parts.splice(pc.sel, 1); pc.sel = -1; drawPart(); render(); keep(); }
  };
  function changePart(fn) { const p = pc.parts[pc.sel]; if (!p) return; snap(); fn(p); drawPart(); update(); keep(); }
  const low = p => F.box([p]).min.y;
  let savePiece = function () {
    if (!pc.parts.length) return say3('Add a shape or import a model first.'); const name = pc.name.trim() || 'My piece', b = F.box(pc.parts), lift = -b.min.y, fresh = !pc.id, id = pc.id || F.newId();
    const old = !fresh && F.spec(id), parts = clone(pc.parts); if (Math.abs(lift) > .001) for (const p of parts) p.p[1] = round(p.p[1] + lift); // stand it on the floor
    pc.ed = null; lib.pieces[id] = { id, name, parts }; lib.rev++; const s = F.spec(id), all = [st.items, ...Object.values(lib.presets).map(p => p.items), ...P.levels.flatMap(L => L.seeds.map(q => q.layout || []))];
    if (old) for (const list of all) for (const it of list) if (it.p === id) { it.w = round(it.w / old.w * s.w); it.d = round(it.d / old.d * s.d); } // placed copies follow the new size
    saveLib(); const place = pc.place; pc = null; grp.clear(); hold.clear(); rebuild(); aim(); if (fresh || place) addPiece(id); else render(); keep();
  };
  function leavePiece() { pc = null; delete st.swap; if (st.solo) return close(); tidy(); rebuild(); aim(); render(); keep(); }

  /* ---------- importing models ---------- */
  async function importModel(f) {
    if (!f || !st) return; say3('Reading ' + f.name + '…');
    try { pc && (pc.ed = null); const { id, size } = bake(await parse(f), /\.stl$/i.test(f.name)); const p = { s: 'mesh', m: id, p: [0, round(size[1] / 2), 0], r: [0, 0, 0], z: size.map(round) }, name = f.name.replace(/\.\w+$/, '').slice(0, 60);
      if (pc) { addPart(p); say3('Imported. Use Stretch or the size boxes if the scale is off.'); } else { model({ name, parts: [p] }, true); snap0(); pc.sel = 0; drawPart(); render(); say3('Check the size and which way is up, then save it into the room.'); } saveLib();
    } catch (e) { say3(e.known ? e.message : 'That model could not be read. Try exporting it as GLB, OBJ or STL.'); }
  }
  const fail = m => Object.assign(Error(m), { known: true });
  async function parse(f) {
    const ext = (f.name.match(/\.(\w+)$/) || [])[1]?.toLowerCase(); if (f.size > 80e6) throw fail('That file is over 80 MB. Simplify the model first.');
    if (ext === 'obj') return new THREE.OBJLoader().parse(await f.text()); if (ext === 'stl') return new THREE.Mesh(new THREE.STLLoader().parse(await f.arrayBuffer()), new THREE.MeshStandardMaterial({ color: '#c9c2b4' }));
    if (ext !== 'glb' && ext !== 'gltf') throw fail('Use a GLB, glTF, OBJ or STL file.'); let buf = await f.arrayBuffer(), j;
    if (new DataView(buf).getUint32(0, true) === 0x46546C67) j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, new DataView(buf).getUint32(12, true)))); else { j = JSON.parse(new TextDecoder().decode(buf)); buf = pack(j); }
    if ((j.extensionsRequired || []).some(x => /draco|meshopt|basisu/i.test(x))) throw fail('This model is compressed (Draco, Meshopt or KTX2). Export it again without compression.');
    if ((j.images || []).some(i => i.uri && !/^data:/.test(i.uri))) throw fail('This model keeps its textures in separate files. Export it as a single GLB.');
    const keepBitmap = self.createImageBitmap; let g; try { self.createImageBitmap = undefined; g = new Promise((ok, no) => new THREE.GLTFLoader().parse(buf, '', q => ok(q.scene || q.scenes[0]), no)); } finally { self.createImageBitmap = keepBitmap; } return g; // plain <img> decoding works under any page policy
  }
  function pack(j) { // glTF with embedded buffers -> one GLB
    const parts = []; let off = 0; const at = (j.buffers || []).map(b => { const m = /^data:[^,]*;base64,(.*)$/s.exec(b.uri || ''); if (!m) throw fail('This glTF keeps its data in a separate .bin file. Export it as a single GLB.'); const u = Uint8Array.from(atob(m[1]), c => c.charCodeAt(0)), o = off; parts.push([o, u]); off += u.length + 3 & ~3; return o; });
    for (const v of j.bufferViews || []) { v.byteOffset = (v.byteOffset || 0) + at[v.buffer]; v.buffer = 0; } j.buffers = [{ byteLength: off }]; let t = new TextEncoder().encode(JSON.stringify(j)); const n = t.length + 3 & ~3, out = new Uint8Array(28 + n + off), d = new DataView(out.buffer); out.fill(32, 20, 20 + n); out.set(t, 20);
    d.setUint32(0, 0x46546C67, true); d.setUint32(4, 2, true); d.setUint32(8, out.length, true); d.setUint32(12, n, true); d.setUint32(16, 0x4E4F534A, true); d.setUint32(20 + n, off, true); d.setUint32(24 + n, 0x004E4942, true); for (const [o, u] of parts) out.set(u, 28 + n + o); return out.buffer;
  }
  function bake(root, zUp) { // flatten to unit-sized meshes grouped by material
    if (zUp) root.rotation.x = -Math.PI / 2; root.updateMatrixWorld(true); const by = new Map(), b = new THREE.Box3(), v = new THREE.Vector3(); let tris = 0;
    root.traverse(o => {
      if (!o.isMesh || !o.geometry.attributes.position) return; const src = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(), mats = Array.isArray(o.material) ? o.material : [o.material]; if (!src.attributes.normal) src.computeVertexNormals(); src.applyMatrix4(o.matrixWorld);
      const n = src.attributes.position.count; tris += n / 3; if (tris > 400000) throw fail('That model has over 400,000 triangles. Simplify it first.');
      for (const g of src.groups.length && mats.length > 1 ? src.groups : [{ start: 0, count: n, materialIndex: 0 }]) { const m = mats[g.materialIndex] || mats[0]; let q = by.get(m); if (!q) by.set(m, q = { p: [], n: [], u: [], tex: !!m.map }); const { position: A, normal: N, uv: U } = src.attributes; for (let i = g.start; i < Math.min(n, g.start + g.count); i++) { q.p.push(A.getX(i), A.getY(i), A.getZ(i)); q.n.push(N.getX(i), N.getY(i), N.getZ(i)); q.u.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0); b.expandByPoint(v.set(A.getX(i), A.getY(i), A.getZ(i))); } }
    });
    if (!tris) throw fail('There are no surfaces in that file.'); const c = b.getCenter(new THREE.Vector3()).toArray(), s = b.getSize(new THREE.Vector3()).toArray().map(x => Math.max(x, 1e-6)), big = Math.max(...s); // guess the unit: metres, inches, cm, mm
    const unit = [1, .01, .001, .0254].find(u => big * u >= .25 && big * u <= 4.5) || 1 / big, id = F.newId();
    const groups = [...by].map(([m, q]) => { const pos = new Float32Array(q.p.length), nor = new Int8Array(q.n.length); for (let i = 0; i < pos.length; i += 3) { const k = [q.n[i] * s[0], q.n[i + 1] * s[1], q.n[i + 2] * s[2]], l = Math.hypot(...k) || 1; for (let a = 0; a < 3; a++) { pos[i + a] = (q.p[i + a] - c[a]) / s[a]; nor[i + a] = Math.round(k[a] / l * 127); } }
      let map = null; if (m.map && m.map.image) try { const im = m.map.image, z = Math.min(1, 1024 / Math.max(im.width, im.height)), cv = document.createElement('canvas'); cv.width = Math.max(1, im.width * z); cv.height = Math.max(1, im.height * z); cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height); map = cv.toDataURL(m.transparent || m.alphaTest ? 'image/png' : 'image/jpeg', .85); } catch { }
      return { pos, nor, uv: map ? new Float32Array(q.u) : null, color: '#' + (m.color || new THREE.Color('#cccccc')).getHexString(), rough: m.roughness ?? .8, metal: Math.min(.8, m.metalness ?? 0), opacity: m.transparent ? Math.max(.1, m.opacity) : 1, map, flip: m.map ? m.map.flipY : false, cut: !!m.alphaTest }; });
    lib.meshes[id] = { groups }; return { id, size: s.map(x => x * unit) };
  }

  /* ---------- panel ---------- */
  function say3(t) { msg = t; const m = $('s-msg'); if (m) m.textContent = t; }
  const btn = (t, fn, p = {}) => el('button', { textContent: t, onclick: fn, ...p }), ft = () => S.unit === 'ft' ? 3.2808 : 1;
  function num(label, id, get, set, o = {}) { // lengths are shown in the chosen unit
    const k = o.raw ? 1 : ft(), i = el('input', { type: 'number', id, step: o.step || (o.raw ? 5 : k > 1 ? .1 : .01) }); const show = () => { i.value = +(get() * k).toFixed(o.raw ? 0 : 2); }; show(); sync.push(() => document.activeElement !== i && show());
    i.onchange = () => { const v = parseFloat(i.value); if (Number.isFinite(v)) set(V.clamp(v / k, o.min ?? -50, o.max ?? 50)); show(); }; return el('label', { textContent: label + (o.raw ? '' : ` (${S.unit})`) }, [i]);
  }
  const select = (id, opts, val, fn, label) => { const s = el('select', { id, onchange: () => fn(s.value), 'aria-label': label || id }, Object.entries(opts).map(([v, t]) => el('option', { value: v, textContent: t, selected: v === val }))); return s; };
  function update() { sync.forEach(f => f()); const w = $('s-warn'); if (w && st && !pc) w.textContent = st.sel >= 0 ? F.check(st.L, R(), st.items, st.sel) : ''; for (const [id, k] of [['s-undo', 'hist'], ['s-redo', 'fut']]) if ($(id)) $(id).disabled = !T()[k].length; }
  function render() { const b = $('studio'), top = b.scrollTop; b.textContent = ''; sync = []; if (!st) return; b.append(...(pc ? piecePanel() : roomPanel()).filter(Boolean)); b.scrollTop = top; update(); msg = ''; }
  const heads = () => [el('div', { className: 'row' }, [btn('Undo', () => back('hist', 'fut'), { id: 's-undo' }), btn('Redo', () => back('fut', 'hist'), { id: 's-redo' })]), el('p', { id: 's-msg', textContent: msg, 'aria-live': 'polite' })];
  const importBtn = () => el('button', { textContent: 'Import a model', id: 's-import', onclick: () => $('model').click() });
  function roomPanel() {
    const it = st.items[st.sel], s = it && F.spec(it.p), mine = it && lib.pieces[it.p], out = [el('h2', { textContent: st.title || 'Room' })];
    const name = el('input', { type: 'text', id: 's-name', value: st.name, placeholder: 'Such as Craft room', maxLength: 60, oninput: e => { st.name = e.target.value; keep(); } });
    out.push(el('div', { className: 'row' }, [st.scratch ? null : btn('Done', () => { commit(); close(); }, { className: 'main', id: 's-done' }), btn(st.scratch ? 'Close' : 'Cancel', close, { id: 's-cancel' })].filter(Boolean)), ...heads());
    if (it) {
      out.push(el('h3', { textContent: s.name }), el('p', { id: 's-warn', className: 'warn' }), el('div', { className: 'row' }, [btn('Turn', () => act.turn(90)), btn('Duplicate', act.copy), btn(mine ? 'Edit model' : 'Edit a copy', () => mine ? model(mine) : copyOf(it), { id: 's-model' }), btn('Remove', act.drop)]),
        el('div', { className: 'grid three' }, [num('Width', 's-w', () => it.w, v => change(i => { i.w = v; }), { min: .05 }), num('Depth', 's-d', () => it.d, v => change(i => { i.d = v; }), { min: .05 }), num('Height', 's-h', () => (it.h || 1) * s.h, v => change(i => { i.h = v / s.h; }), { min: .01 }), num('Angle', 's-r', () => it.r, v => change(i => { i.r = (v % 360 + 360) % 360; }), { raw: 1, min: -720, max: 720 }), num('Off floor', 's-y', () => it.y || 0, v => change(i => { i.y = v; }), { min: 0, max: 6 })]));
    } else out.push(el('p', { textContent: 'Drag furniture to move it. Click a piece to change it, or add one below.' }));
    const list = el('div', { className: 'chips', id: 's-list' }), fill = () => { list.textContent = ''; const q = filter.toLowerCase(), all = Object.keys(lib.pieces).concat(Object.keys(F.SPEC)); for (const k of all) { const p = F.spec(k); if (q && !(p.name.toLowerCase().includes(q) || p.words.some(w => w.includes(q)))) continue; list.append(btn(p.name, () => addPiece(k), { className: lib.pieces[k] ? 'own' : '' })); } if (!list.childNodes.length) list.append(el('p', { textContent: 'Nothing by that name. Model it or import it.' })); };
    out.push(el('h3', { textContent: 'Add furniture' }), el('div', { className: 'row' }, [btn('Model a new piece', () => model({}, true), { id: 's-new' }), importBtn()]), el('input', { type: 'search', id: 's-find', placeholder: 'Search pieces', value: filter, 'aria-label': 'Search pieces', oninput: e => { filter = e.target.value; fill(); } }), list); fill();
    const size = (i, v) => { if (st.shape) { const k = v / st.size[i]; st.shape = st.shape.map(p => ({ ...p, [i ? 'y' : 'x']: round(p[i ? 'y' : 'x'] * k) })); } st.size[i] = v; const a = st.items; st.L = blank(...st.size, st.shape); st.at = { ...st.L.seeds[0] }; st.items = a; rebuild(); aim(); keep(); };
    out.push(el('h3', { textContent: 'Room' }), ...(st.scratch ? [el('div', { className: 'row' }, [btn('Draw the room shape', sketchRoom, { id: 's-shape', className: st.shape ? '' : 'main' })])] : []), el('div', { className: 'grid' }, [st.scratch && num('Room width', 's-rw', () => st.size[0], v => size(0, v), { min: 1, max: 14 }), st.scratch && num('Room depth', 's-rd', () => st.size[1], v => size(1, v), { min: 1, max: 14 }), el('label', { textContent: 'Floor' }, [select('s-floor', F.FLOORS, st.floor, v => { snap(); st.floor = v; rebuild(); update(); keep(); }, 'Floor')])].filter(Boolean)),
      el('h3', { textContent: 'Save as a preset' }), el('label', { className: 'stackl', textContent: 'Room name' }, [name]), el('div', { className: 'row' }, [btn(st.preset ? 'Update preset' : 'Save preset', () => savePreset(false), { id: 's-save', className: st.scratch ? 'main' : '' }), st.preset && btn('Save as a new one', () => savePreset(true))].filter(Boolean)), el('p', { textContent: 'Saved rooms appear in the room type list and refit themselves to rooms of other sizes.' }));
    return out;
  }
  function copyOf(it) { const s = F.spec(it.p), parts = F.toParts(it.p, it.w, it.d); st.swap = st.sel; model({ name: s.name + ' copy', parts }, true); }
  function piecePanel() {
    const p = pc.parts[pc.sel], out = [el('h2', { textContent: pc.id ? 'Edit piece' : 'Model a piece' })];
    out.push(el('label', { className: 'stackl', textContent: 'Piece name' }, [el('input', { type: 'text', id: 's-pname', value: pc.name, maxLength: 60, placeholder: 'Such as Corner desk', oninput: e => { pc.name = e.target.value; keep(); } })]), el('div', { className: 'row' }, [btn(pc.id ? 'Save piece' : 'Save and place', () => savePiece(), { className: 'main', id: 's-psave' }), btn('Cancel', leavePiece)]), ...heads(),
      el('div', { className: 'row' }, [['Front', [0, .12, 1]], ['Side', [1, .12, .001]], ['Top', [0, 1, .001]], ['Corner', [.6, .6, 1]]].map(([t, d]) => btn(t, () => aim(d)))));
    if (pc.ed) { out.push(...editPanel(p)); return out; }
    out.push(el('h3', { textContent: 'Add a shape' }), el('div', { className: 'row' }, [btn('Draw an outline', () => sketchPart(), { id: 's-sketch', className: 'main' })]), el('div', { className: 'chips', id: 's-shapes' }, Object.entries(F.SHAPES).filter(q => q[0] !== 'poly').concat([['ring', 'Ring'], ['pipe', 'Tube'], ['plane', 'Sheet']]).map(([k, t]) => btn(t, () => !FRESH[k] ? addPart(newMesh(k, p)) : addPart({ s: k, p: [0, FRESH[k][1] / 2, 0], r: [0, 0, 0], z: FRESH[k].slice(), c: p && p.c || '#b98753', f: p && p.f || 'matte' }))).concat(importBtn())));
    if (p) {
      const mode = (m, t) => btn(t, () => { pc.mode = m; tc && tc.setMode(m); render(); }, { 'aria-pressed': String(pc.mode === m) });
      out.push(el('h3', { textContent: p.s === 'mesh' ? 'Imported model' : F.SHAPES[p.s] }), el('div', { className: 'row' }, [mode('translate', 'Move'), mode('rotate', 'Turn'), mode('scale', 'Stretch')]),
        el('div', { className: 'grid three' }, [...['Width', 'Height', 'Depth'].map((t, i) => num(t, 's-z' + i, () => p.z[i] * ext(p)[i], v => changePart(q => { v /= ext(q)[i]; if (p.s === 'mesh' && $('s-lock') && $('s-lock').checked) { const k = v / q.z[i]; q.z = q.z.map(a => round(a * k)); } else q.z[i] = v; }), { min: .005 })), num('Sideways', 's-p0', () => p.p[0], v => changePart(q => { q.p[0] = v; })), num('Off floor', 's-p1', () => low(p), v => changePart(q => { q.p[1] = round(q.p[1] + v - low(q)); })), num('Forward', 's-p2', () => p.p[2], v => changePart(q => { q.p[2] = v; })), ...['Tip', 'Spin', 'Lean'].map((t, i) => num(t + ' (°)', 's-r' + i, () => p.r[i], v => changePart(q => { q.r[i] = v; }), { raw: 1, min: -720, max: 720 }))]));
      out.push(el('div', { className: 'row' }, [btn('Edit points, edges and faces', () => enterEdit(), { className: 'main', id: 's-edit' }), p.o && btn('Edit the outline', () => sketchPart(p), { id: 's-outline' })].filter(Boolean)));
      if (pc.parts.length > 1) out.push(...combinePanel(p));
      if (p.s === 'mesh') out.push(el('label', { className: 'chk' }, [el('input', { type: 'checkbox', id: 's-lock', checked: true }), ' Keep proportions']), el('div', { className: 'row' }, [btn('Stand it up', () => changePart(q => { q.r[0] = (q.r[0] - 90) % 360; q.p[1] = round(q.p[1] - low(q)); })), btn('Face forward', () => changePart(q => { q.r[1] = (q.r[1] + 90) % 360; }))]));
      else out.push(el('div', { className: 'grid' }, [el('label', { textContent: 'Colour' }, [el('input', { type: 'color', id: 's-col', value: p.c, onchange: e => changePart(q => { q.c = e.target.value; }) })]), el('label', { textContent: 'Finish' }, [select('s-fin', { matte: 'Matte', satin: 'Satin', fabric: 'Fabric', metal: 'Metal', glass: 'Glass' }, p.f, v => changePart(q => { q.f = v; }), 'Finish')]), ...(p.s === 'poly' ? surface(p) : [])]));
      out.push(el('div', { className: 'row' }, [btn('Duplicate', partAct.copy), btn('Mirror copy', partAct.mirror), btn('Delete', partAct.drop)]));
    } else out.push(el('p', { textContent: pc.parts.length ? 'Click a shape to move, turn or stretch it.' : 'Build the piece from shapes, or import a model. Its back goes against the pale wall.' }));
    return out;
  }
  // editing a copy of a built-in replaces the original in this room
  const place0 = savePiece; savePiece = function () { const w = st.swap, had = st.items.length, nm = pc.name.trim() || 'My piece'; place0(); if (pc) return; if (st.solo) { close(); note = `\u201c${nm}\u201d is saved. Add it to any room from Edit furniture in 3D.`; inspector(); return; } if (w !== undefined && st.items.length > had) { const o = st.items[w], n = st.items.pop(); st.items[w] = { ...n, x: o.x, z: o.z, y: o.y, r: o.r }; st.sel = w; drawItems(); render(); keep(); } delete st.swap; };
  $('model').onchange = e => { importModel(e.target.files[0]); e.target.value = ''; };
  return { get on() { return !!st; }, get state() { return { st, pc, mark3, boxes, tc }; }, rebuild: rebuild3, render, editRoom, newRoom, modelOnly, pieceFile, enterEdit, screenOf, span, close, key, draft, resume, importModel, shade };
})();

/* ---------- presets and pieces list on the main panel ---------- */
function presetsPanel() {
  const b = $('mine'); if (!b) return; b.textContent = ''; const F = Furn, lib = F.lib, uses = id => P.levels.reduce((n, L) => n + L.R.list.filter(r => r.type === id || (r.seed && ((r.seed.layout || []).some(i => i.p === id) || (r.seed.add || []).includes(id)))).length, 0) + Object.values(lib.presets).filter(p => p.items.some(i => i.p === id)).length;
  const del = (id, fn) => { const q = el('button', { textContent: 'Delete' }); q.onclick = () => { if (!q.sure) { q.sure = 1; const n = uses(id); q.textContent = n ? `Delete? Used ${n} time${n > 1 ? 's' : ''}` : 'Really delete?'; return; } fn(); lib.rev++; saveLib(); P.levels.forEach(refresh); sel = null; changed(); }; return q; };
  for (const p of Object.values(lib.presets)) b.append(el('div', { className: 'item' }, [el('strong', { textContent: p.name }), el('button', { textContent: 'Add to plan', onclick: () => startStamp(p) }), el('button', { textContent: 'Edit', onclick: () => Studio.newRoom(p) }), del(p.id, () => { // rooms using it keep their furniture
    for (const L of P.levels) for (const r of L.R.list) if (r.type === p.id && r.seed) { r.seed.layout = JSON.parse(JSON.stringify(F.arrange(L, r).items)); r.seed.floor = p.floor; r.seed.type = 'custom'; } delete lib.presets[p.id]; })]));
  if (!Object.keys(lib.presets).length) b.append(el('p', { textContent: 'None yet. Make a room from scratch, or click a room on the plan and edit its furniture.' }));
  const own = Object.values(lib.pieces); if (own.length) b.append(el('h3', { textContent: 'Your furniture' })); for (const p of own) b.append(el('div', { className: 'item' }, [el('strong', { textContent: p.name }), el('button', { textContent: 'Edit', onclick: () => Studio.modelOnly(p) }), el('button', { textContent: 'Save GLB', onclick: () => Studio.pieceFile(p) }), del(p.id, () => { delete lib.pieces[p.id]; for (const q of Object.values(lib.presets)) q.items = q.items.filter(i => i.p !== p.id); const used = new Set(Object.values(lib.pieces).flatMap(q => q.parts.map(a => a.m))); for (const m in lib.meshes) if (!used.has(m)) delete lib.meshes[m]; })]));
  $('x-lib').disabled = !own.length && !Object.keys(lib.presets).length;
}
