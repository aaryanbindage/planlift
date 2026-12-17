/* Planlift app: files, plan editor, viewer, export. */
const KEY = 'planlift:v1', S = { roof: 'hip', pitch: 30, overhang: .45, cut: 1.5, sun: .34, furnish: true, facade: 'brick', wallH: 2.6, unit: 'm' };
const P = { levels: [], active: 0, view: 'cutaway' };
let tool = 'select', sel = null, drag = null, undo = [], redo = [], note = '';
const cur = () => P.levels[P.active];

/* ---------- levels ---------- */
function toLevel(src, sw, sh, name) {
  const pad = 24, big = Math.max(sw, sh), k = big > 1100 ? 1100 / big : big < 700 ? 900 / big : 1, w = Math.round(sw * k) + 2 * pad, h = Math.round(sh * k) + 2 * pad;
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.imageSmoothingQuality = 'high'; g.drawImage(src, pad, pad, w - 2 * pad, h - 2 * pad);
  const q = g.getImageData(pad + 1, pad + 1, 1, 1).data; g.globalCompositeOperation = 'destination-over'; // margin takes the sheet colour
  g.globalCompositeOperation = 'source-over'; g.fillStyle = `rgb(${q[0]},${q[1]},${q[2]})`; g.fillRect(0, 0, w, pad); g.fillRect(0, h - pad, w, pad); g.fillRect(0, 0, pad, h); g.fillRect(w - pad, 0, pad, h);
  return { name, img: c, w, h, seeds: [], openings: [], walls: new Uint8Array(w * h), ts: 9, tb: 18, ppm: 70, ppmFrom: 'walls', opts: { bias: 0, minWall: 0, style: 'auto' } };
}
function trace(L) {
  const d = L.img.getContext('2d').getImageData(0, 0, L.w, L.h).data, gray = new Uint8Array(L.w * L.h);
  for (let i = 0; i < gray.length; i++) gray[i] = d[i * 4] * .299 + d[i * 4 + 1] * .587 + d[i * 4 + 2] * .114;
  const r = V.detect(gray, L.w, L.h, L.opts); Object.assign(L, { walls: r.walls, openings: r.openings, ts: r.ts, tb: r.tb, style: r.style });
  refresh(L);
  for (const o of L.openings) if (o.ext && o.type === 'opening') o.type = V.gap(o) / L.ppm < 1.4 ? 'door' : 'glass';
  refresh(L);
}
function refresh(L) {
  if (L.ppmFrom !== 'you') { const g = V.guessScale(L.openings, L.ts); L.ppm = g.ppm; L.ppmFrom = g.from; }
  L.R = V.rooms(L.walls, L.openings, L.w, L.h, L.ppm); V.classify(L.R.list, L.openings);
  for (const s of L.seeds) { const r = L.R.list.find(r => r.id === L.R.L[(s.y | 0) * L.w + (s.x | 0)]); if (r) { r.seed = s; if (Furn.room(s.type).key === s.type) r.type = s.type; else r.type = 'custom'; } }
  paint(L);
}
const copy = () => ({ active: P.active, levels: P.levels.map(L => ({ ...L, walls: L.walls.slice(), openings: L.openings.map(o => ({ ...o })), seeds: L.seeds.map(s => ({ ...s })), opts: { ...L.opts } })) });
function mark() { undo.push(copy()); if (undo.length > 30) undo.shift(); redo = []; }
function restore(s) { P.levels = s.levels; P.active = Math.min(s.active, s.levels.length - 1); sel = null; P.levels.forEach(refresh); changed(); }

/* ---------- saving ---------- */
const pack = m => { const o = []; let v = 0, n = 0; for (const x of m) if (x === v) n++; else { o.push(n.toString(36)); v = x; n = 1; } o.push(n.toString(36)); return o.join(','); };
const unpack = (s, n) => { const m = new Uint8Array(n); let i = 0, v = 0; for (const t of String(s).split(',')) { const k = parseInt(t, 36) || 0; if (v) m.fill(1, i, i + k); i += k; v ^= 1; } return m; };
const pickS = () => ({ ...S });
const serial = () => ({ planlift: 1, draft: Studio.draft(), S: pickS(), active: P.active, view: P.view === 'walk' ? 'cutaway' : P.view, levels: P.levels.map(L => ({ name: L.name, w: L.w, h: L.h, ts: L.ts, tb: L.tb, ppm: L.ppm, ppmFrom: L.ppmFrom, seeds: L.seeds, opts: L.opts, style: L.style, walls: pack(L.walls), img: L.url ||= L.img.toDataURL('image/jpeg', .75), openings: L.openings.map(({ x0, y0, x1, y1, h, type, hinge, side }) => ({ x0, y0, x1, y1, h, type, hinge, side })) })) });
async function revive(d) {
  if (!d || d.planlift !== 1 || !Array.isArray(d.levels) || !d.levels.length) throw Error('This is not a Planlift project file.');
  if (d.lib) { Furn.load(d.lib); saveLib(); }
  const levels = [];
  for (const q of d.levels.slice(0, 6)) {
    const w = q.w | 0, h = q.h | 0; if (w < 10 || h < 10 || w * h > 4e6 || !/^data:image\//.test(q.img)) throw Error('This project file is damaged.');
    const im = await picture(q.img), c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d', { willReadFrequently: true }).drawImage(im, 0, 0, w, h);
    levels.push({ name: String(q.name), w, h, img: c, url: q.img, ts: +q.ts || 9, tb: +q.tb || 18, ppm: +q.ppm || 70, ppmFrom: q.ppmFrom, seeds: (q.seeds || []).filter(s => s && Number.isFinite(s.x) && Number.isFinite(s.y)).map(s => ({ x: s.x, y: s.y, type: String(s.type), ...(Array.isArray(s.layout) ? { layout: Furn.cleanItems(s.layout) } : {}), ...(Furn.FLOORS[s.floor] ? { floor: s.floor } : {}), ...(Array.isArray(s.add) ? { add: s.add.map(String) } : {}), ...(Array.isArray(s.drop) ? { drop: s.drop.map(String) } : {}) })), opts: { bias: 0, minWall: 0, style: 'auto', ...q.opts }, style: q.style, walls: unpack(q.walls, w * h), openings: (q.openings || []).map(o => ({ ...o })) });
  }
  for (const k in S) if (d.S && typeof d.S[k] === typeof S[k]) S[k] = d.S[k];
  P.levels = levels; P.active = Math.min(d.active | 0, levels.length - 1); P.view = d.view === 'outside' ? 'outside' : 'cutaway'; levels.forEach(refresh);
}
let saveT; function remember() { clearTimeout(saveT); saveT = setTimeout(async () => { const d = serial(); if (await kv('put', 'project', d)) { try { localStorage.removeItem(KEY); } catch { } } else try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { } }, 500); }
// browser storage with room for imported models
let dbp; const kv = async (op, key, val) => { try { const d = await (dbp ||= new Promise((ok, no) => { const q = indexedDB.open('planlift', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); })); return await new Promise((ok, no) => { const t = d.transaction('kv', op === 'get' ? 'readonly' : 'readwrite'), q = op === 'get' ? t.objectStore('kv').get(key) : t.objectStore('kv').put(val, key); t.oncomplete = () => ok(op === 'get' ? q.result : true); t.onerror = t.onabort = () => no(t.error); }); } catch { return null; } };
const saveLib = () => kv('put', 'lib', { pieces: Object.values(Furn.lib.pieces), presets: Object.values(Furn.lib.presets), meshes: Object.entries(Furn.lib.meshes).map(([id, m]) => ({ id, groups: m.groups })) }).then(ok => { if (!ok) say('This browser blocks storage here. Export your presets to a file to keep them.'); });
const picture = url => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(Error('That file could not be read as an image.')); i.src = url; });

/* ---------- plan drawing ---------- */
function paint(L) { // static overlay: rooms and walls
  const c = L.over ||= document.createElement('canvas'); c.width = L.w; c.height = L.h; const g = c.getContext('2d'), d = g.createImageData(L.w, L.h), by = new Map(L.R.list.map(r => [r.id, Furn.room(r.type).tint]));
  for (let i = 0, j = 0; i < L.walls.length; i++, j += 4) {
    if (L.walls[i]) { d.data[j] = 31; d.data[j + 1] = 26; d.data[j + 2] = 12; d.data[j + 3] = 255; }
    else { const t = by.get(L.R.L[i]); if (t) { d.data[j] = t[0]; d.data[j + 1] = t[1]; d.data[j + 2] = t[2]; d.data[j + 3] = 62; } }
  }
  g.putImageData(d, 0, 0);
}
const size = a => S.unit === 'ft' ? Math.round(a * 10.764) + ' sq ft' : a.toFixed(1) + ' m²';
const long = l => S.unit === 'ft' ? (l * 3.2808).toFixed(1) + ' ft' : l.toFixed(2) + ' m';
function draw() {
  const L = cur(), c = $('draw'); if (!L) return; if (c.width !== L.w || c.height !== L.h) { c.width = L.w; c.height = L.h; }
  const g = c.getContext('2d'), k = L.w / Math.max(200, c.clientWidth); g.fillStyle = '#fffdf2'; g.fillRect(0, 0, L.w, L.h);
  g.globalAlpha = .4; g.drawImage(L.img, 0, 0); g.globalAlpha = 1; g.drawImage(L.over, 0, 0);
  for (const o of L.openings) {
    const on = sel && sel.o === o, col = /window|glass/.test(o.type) ? '#1c7f99' : '#d1301b', w = o.x1 - o.x0, h = o.y1 - o.y0;
    g.fillStyle = '#fffdf2'; g.fillRect(o.x0, o.y0, w, h); g.strokeStyle = g.fillStyle = col; g.lineWidth = 1.6 * k;
    if (/window|glass/.test(o.type)) { g.globalAlpha = .35; g.fillRect(o.x0, o.y0, w, h); g.globalAlpha = 1; g.beginPath(); if (o.h) { g.moveTo(o.x0, o.y0 + h / 2); g.lineTo(o.x1, o.y0 + h / 2); } else { g.moveTo(o.x0 + w / 2, o.y0); g.lineTo(o.x0 + w / 2, o.y1); } g.stroke(); }
    else if (o.type === 'opening') { g.setLineDash([4 * k, 4 * k]); g.strokeRect(o.x0, o.y0, w, h); g.setLineDash([]); }
    else {
      g.save(); g.transform(...(o.h ? [1, 0, 0, 1, 0, 0] : [0, 1, 1, 0, 0, 0])); const [a, b, e, f] = o.h ? [o.x0, o.x1, o.y0, o.y1] : [o.y0, o.y1, o.x0, o.x1], z = o.side > 0 ? f : e;
      const leaf = (hg, r) => { const x = hg ? b : a, s = hg ? -1 : 1; g.beginPath(); for (let i = 0; i <= 12; i++) { const t = i / 12 * Math.PI / 2, X = x + s * r * Math.cos(t), Y = z + o.side * r * Math.sin(t); i ? g.lineTo(X, Y) : g.moveTo(X, Y); } g.lineTo(x, z); g.closePath(); g.globalAlpha = .16; g.fill(); g.globalAlpha = 1; g.stroke(); };
      if (o.type === 'double') { leaf(0, (b - a) / 2); leaf(1, (b - a) / 2); } else leaf(o.hinge, b - a); g.restore();
    }
    if (on) { g.strokeStyle = '#d1301b'; g.lineWidth = 3 * k; g.strokeRect(o.x0 - 5 * k, o.y0 - 5 * k, w + 10 * k, h + 10 * k); }
  }
  g.textAlign = 'center'; g.lineJoin = 'round';
  for (const r of L.R.list) {
    const on = sel && sel.r && sel.r.id === r.id, fit = Math.min(1, (r.x1 - r.x0) / (92 * k)); if (fit < .45) continue; const f = Math.max(10, 14 * fit) * k;
    const put = (t, y, w) => { g.font = `${w} ${f}px "Familjen Grotesk",system-ui,sans-serif`; g.lineWidth = 4 * k; g.strokeStyle = 'rgba(255,253,242,.94)'; g.strokeText(t, r.cx, y); g.fillStyle = on ? '#b3220f' : '#1f1a0c'; g.fillText(t, r.cx, y); };
    put(Furn.room(r.type).name, r.cy - f * .1, 700); put(size(r.area), r.cy + f * 1.05, 500);
  }
  if (tool === 'room' && run2.length) { const all = ghost ? [...run2, [ghost.x, ghost.y]] : run2; g.lineJoin = 'miter'; g.strokeStyle = 'rgba(31,26,12,.55)'; g.lineWidth = Math.max(4, L.ts); g.beginPath(); all.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.stroke(); g.font = `700 ${14 * k}px "Familjen Grotesk",system-ui,sans-serif`; for (let i = 1; i < all.length; i++) { const a = all[i - 1], b = all[i], t = long(Math.hypot(a[0] - b[0], a[1] - b[1]) / L.ppm); g.lineWidth = 4 * k; g.strokeStyle = '#fffdf2'; g.strokeText(t, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 8 * k); g.fillStyle = '#b3220f'; g.fillText(t, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 8 * k); } run2.forEach((p, i) => { g.beginPath(); g.arc(p[0], p[1], (i ? 5 : 8) * k, 0, 7); g.fillStyle = i ? '#fffdf2' : '#d1301b'; g.fill(); g.lineWidth = 2 * k; g.strokeStyle = '#1f1a0c'; g.stroke(); }); }
  if (tool === 'stamp' && ghost) { const { q } = stampShape(ghost); g.beginPath(); q.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.closePath(); g.fillStyle = 'rgba(196,60,110,.28)'; g.fill(); g.strokeStyle = 'rgba(31,26,12,.7)'; g.lineWidth = Math.max(4, L.ts); g.stroke(); }
  if (drag && drag.box) { const b = drag.box; g.lineWidth = 2 * k; g.strokeStyle = '#d1301b'; g.fillStyle = tool === 'erase' ? 'rgba(209,48,27,.22)' : 'rgba(31,26,12,.55)'; g.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); g.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); }
}
function inspector() {
  const L = cur(), b = $('inspect'); b.textContent = '';  const choose = (id, opts, val, fn) => { const s = el('select', { id, onchange: () => fn(s.value) }, Object.entries(opts).map(([v, t]) => el('option', { value: v, textContent: t, selected: v === val }))); s.setAttribute('aria-label', 'Type'); return s; };
  const btn = (t, fn) => el('button', { textContent: t, onclick: fn });
  const edit = fn => { mark(); fn(); refresh(L); changed(); };
  if (sel && sel.o) {
    const o = sel.o; b.append(el('p', { textContent: long(V.gap(o) / L.ppm) + ' wide' }), choose('otype', { door: 'Door', double: 'Double door', window: 'Window', glass: 'Glass door', opening: 'Open doorway' }, o.type, v => edit(() => { o.type = v; })));
    if (o.type === 'door') b.append(btn('Swap hinge', () => edit(() => { o.hinge = o.hinge ? 0 : 1; })));
    if (/door|double/.test(o.type)) b.append(btn('Swap side', () => edit(() => { o.side = -o.side; })));
    b.append(btn('Brick it up', () => edit(() => { V.rect(L.walls, L.w, L.h, o, 1); L.openings = L.openings.filter(q => q !== o); sel = null; })));
  } else if (sel && sel.r) {
    const r = sel.r, put = s => { mark(); const at = { x: r.seed ? r.seed.x : r.cx, y: r.seed ? r.seed.y : r.cy }; L.seeds = L.seeds.filter(q => L.R.L[(q.y | 0) * L.w + (q.x | 0)] !== r.id); L.seeds.push({ ...at, ...s }); refresh(L); const n = L.R.list.find(q => q.id === L.R.L[(at.y | 0) * L.w + (at.x | 0)]); sel = n ? { r: n } : null; changed(); };
    const groups = { 'Your presets': Object.values(Furn.lib.presets) }; for (const q of Object.values(Furn.ROOMS)) (groups[q.group] ||= []).push(q);
    const type = el('select', { id: 'rtype', 'aria-label': 'Room type' }, Object.entries(groups).filter(g => g[1].length).map(([g, l]) => el('optgroup', { label: g }, l.map(q => el('option', { value: q.key, textContent: q.name, selected: q.key === r.type }))))); type.onchange = () => put({ type: type.value });
    const words = el('input', { type: 'text', id: 'rwords', placeholder: 'half bath with a plant', maxLength: 200 }), go = () => { const d = Furn.describe(words.value); if (!d.type && !d.add.length && !d.drop.length) return say('No room or furniture recognised. Try \u201chalf bath with a plant\u201d or \u201coffice with two desks, no shelf\u201d.'); const t = d.type || r.type, keep = !d.type && r.seed || {}; if (keep.layout) { let items = keep.layout.filter(i => !d.drop.includes(i.p)); for (const k of d.add) items = [...items, Furn.add(L, r, items, k)]; return put({ ...keep, layout: items }); } put({ type: t, add: [...(keep.add || []), ...d.add], drop: [...(keep.drop || []), ...d.drop], ...(keep.floor ? { floor: keep.floor } : {}) }); };
    words.onkeydown = e => { if (e.key === 'Enter') go(); }; const fit = Furn.arrange(L, r);
    b.append(el('p', { textContent: size(r.area) }), type, btn('Edit furniture in 3D', () => Studio.editRoom(L, r)), el('label', { className: 'describe', textContent: 'Or describe it' }, [words]), btn('Apply', go));
    const got = {}; for (const i of fit.items) { const q = Furn.spec(i.p); if (q) got[q.name] = (got[q.name] || 0) + 1; } const lst = Object.entries(got).map(([n, c]) => c > 1 ? `${c} \u00d7 ${n.toLowerCase()}` : n.toLowerCase()).join(', ');
    b.append(el('p', { className: 'wide', textContent: note || (lst ? 'Has ' + lst + '.' : 'No furniture.') + (fit.missed.length ? ' No space for ' + fit.missed.join(', ').toLowerCase() + '.' : '') })); note = '';
  } else {
    const n = t => L.openings.filter(o => t.test(o.type)).length, w = (c, s) => `${c} ${s}${c === 1 ? '' : 's'}`;
    const how = { select: L.R.list.length ? `${w(L.R.list.length, 'room')}, ${w(n(/door|double|opening/), 'door')}, ${w(n(/window|glass/), 'window')}. Click one to change it.` : 'No closed rooms yet. Close the gaps with the Wall tool, or adjust tracing below.', wall: 'Drag to add a wall.', door: 'Drag along a wall to cut a door.', window: 'Drag along a wall to cut a window.', erase: 'Drag over walls, doors or windows to remove them.', room: run2.length ? 'Click the first corner to close the room. Backspace removes a corner.' : 'Click each corner of the room. Corners snap to walls and right angles; hold Shift to place freely.', stamp: 'Click the plan to place the room.' }[tool];
    b.append(el('p', { textContent: note || how })); note = '';
    if (tool === 'room' && run2.length) b.append(btn('Close the room', shutRoom), btn('Undo corner', () => { run2.pop(); draw(); inspector(); }), btn('Cancel', () => { run2 = []; draw(); inspector(); }));
    if (tool === 'stamp') b.append(btn('Turn', () => { stamp.turn = (stamp.turn + 1) % 4; draw(); }), btn('Cancel', () => { stamp = null; tool = 'select'; panel(); draw(); inspector(); }));
  }
}
function panel() {
  const L = cur(), f = $('floors'); f.textContent = '';
  P.levels.forEach((l, i) => { const b = document.createElement('button'); b.textContent = l.name; b.setAttribute('aria-pressed', i === P.active); b.onclick = () => { P.active = i; sel = null; changed(); }; f.append(b); });
  const add = document.createElement('button'); add.textContent = 'Add floor above'; add.disabled = P.levels.length > 3; add.onclick = () => {
    mark(); const t = P.levels[P.levels.length - 1], c = { ...copy().levels[P.levels.length - 1], over: null, name: 'Floor ' + (P.levels.length + 1) };
    for (const o of c.openings) if (o.ext && o.type !== 'window') o.type = 'window'; // no front door upstairs
    c.ppmFrom = 'you'; P.levels.push(c); P.active = P.levels.length - 1; refresh(c); note = 'This floor starts as a copy of the one below. Edit it, or open another image to replace it.'; changed();
  }; f.append(add);
  if (P.levels.length > 1) { const r = document.createElement('button'); r.textContent = 'Remove floor'; r.onclick = () => { mark(); P.levels.splice(P.active, 1); P.levels.forEach((l, i) => l.name = 'Floor ' + (i + 1)); P.active = Math.max(0, P.active - 1); sel = null; changed(); }; f.append(r); }
  document.querySelectorAll('#tools [data-t]').forEach(b => b.setAttribute('aria-pressed', b.dataset.t === tool));
  document.querySelectorAll('#views button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === P.view));
  $('undo').disabled = !undo.length; $('redo').disabled = !redo.length;
  for (const k of ['cut', 'sun', 'roof', 'pitch', 'facade', 'wallH', 'unit']) $(k).value = S[k]; $('furnish').checked = S.furnish; $('cut').max = S.wallH;
  $('style').value = L.opts.style; $('bias').value = L.opts.bias; $('minWall').value = L.opts.minWall;
  if (document.activeElement !== $('width')) $('width').value = (L.bw * (S.unit === 'ft' ? 3.2808 : 1)).toFixed(1);
  $('cutbox').hidden = P.view !== 'cutaway'; $('pad').hidden = P.view !== 'walk';
  $('hint').textContent = P.view === 'walk' ? 'Drag to look. Walk with W A S D, the arrow keys or the pad.' : L.ppmFrom === 'doors' ? 'Scaled from the door widths.' : L.ppmFrom === 'walls' ? 'Scale is a guess from wall thickness. Set the building width to fix it.' : '';
}

/* ---------- plan editing ---------- */
const spot = e => { const b = $('draw').getBoundingClientRect(), L = cur(); return { x: V.clamp((e.clientX - b.left) / b.width * L.w, 0, L.w - 1), y: V.clamp((e.clientY - b.top) / b.height * L.h, 0, L.h - 1), k: L.w / b.width }; };
function shape(a, b) {
  const L = cur(), x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
  if (tool === 'erase') return { x0: x0 | 0, y0: y0 | 0, x1: x1 | 0, y1: y1 | 0 };
  const h = x1 - x0 >= y1 - y0, W = (x, y) => { x |= 0; y |= 0; return x >= 0 && y >= 0 && x < L.w && y < L.h && L.walls[y * L.w + x]; };
  if (tool === 'wall') {
    const t = Math.max(4, L.ts), c = h ? a.y : a.x; let m = Math.round(c - t / 2), s = h ? x0 : y0, e = h ? x1 : y1; const reach = t * 1.6;
    const S1 = (x, y) => { x |= 0; y |= 0; return x >= 0 && y >= 0 && x < L.w && y < L.h && L.R.sealed[y * L.w + x]; }, solid = p => h ? S1(p, c) : S1(c, p); // run the ends into walls they nearly touch
    for (let i = 0; i < reach; i++) { if (solid(s - i)) { s -= i + 1; break; } } for (let i = 0; i < reach; i++) { if (solid(e + i)) { e += i + 1; break; } }
    return h ? { h, x0: s | 0, x1: Math.ceil(e), y0: m, y1: m + t } : { h, y0: s | 0, y1: Math.ceil(e), x0: m, x1: m + t };
  }
  const mid = h ? (x0 + x1) / 2 : (y0 + y1) / 2, from = h ? a.y : a.x, at = q => h ? W(mid, q) : W(q, mid); let c = null;
  for (let i = 0; i < L.tb * 1.5 && c === null; i++) c = at(from + i) ? from + i : at(from - i) ? from - i : null;
  if (c === null) return null; let p = c | 0, q = c | 0; while (at(p - 1)) p--; while (at(q + 1)) q++;
  const even = [.08, .5, .92].every(t => { const m = h ? x0 + (x1 - x0) * t : y0 + (y1 - y0) * t; return [p + 1, q - 1].every(v => h ? solidAt(L, m, v) : solidAt(L, v, m)); }); if (!even && q - p <= 3 * L.tb) return undefined;
  return q - p > 3 * L.tb ? null : h ? { h, x0: x0 | 0, x1: x1 | 0, y0: p, y1: q + 1 } : { h, y0: y0 | 0, y1: y1 | 0, x0: p, x1: q + 1 };
}
$('draw').onpointerdown = e => {
  const L = cur(), p = spot(e); e.preventDefault();
  if (tool === 'room') { const c = corner(p, e.shiftKey); if (c.shut) return shutRoom(); const a = run2[run2.length - 1]; if (!a || Math.hypot(a[0] - c.x, a[1] - c.y) > 4) run2.push([c.x, c.y]); draw(); inspector(); return; }
  if (tool === 'stamp') return placeStamp(p);
  if (tool !== 'select') { drag = { a: p }; $('draw').setPointerCapture(e.pointerId); return; }
  let best = 14 * p.k, o = null; for (const q of L.openings) { const d = Math.hypot(Math.max(q.x0 - p.x, 0, p.x - q.x1), Math.max(q.y0 - p.y, 0, p.y - q.y1)); if (d < best) { best = d; o = q; } }
  const r = L.R.list.find(r => r.id === L.R.L[(p.y | 0) * L.w + (p.x | 0)]); sel = o ? { o } : r ? { r } : null; draw(); inspector();
};
$('draw').onpointerleave = () => { if (ghost) { ghost = null; draw(); } };
$('draw').onpointermove = e => { if (tool === 'room' || tool === 'stamp') { const p = spot(e); ghost = tool === 'room' ? corner(p, e.shiftKey) : p; draw(); return; } if (drag) { drag.box = shape(drag.a, spot(e)); draw(); } };
$('draw').onpointercancel = () => { drag = null; draw(); };
$('draw').onpointerup = e => {
  if (!drag) return; const b = drag.box, L = cur(), moved = b && Math.max(b.x1 - b.x0, b.y1 - b.y0) > .25 * L.ppm, hit = (o, b) => o.x0 < b.x1 && o.x1 > b.x0 && o.y0 < b.y1 && o.y1 > b.y0; const on = drag.box !== null, skew = 'box' in drag && b === undefined; drag = null; if (skew) { note = 'Doors and windows need a straight horizontal or vertical stretch of wall.'; draw(); return inspector(); }
  if (!moved) { if (!on) note = 'Start on a wall, then drag along it.'; draw(); inspector(); return; }
  mark(); delete b.box;
  if (tool === 'wall') { V.rect(L.walls, L.w, L.h, b, 1); for (const o of L.openings) V.rect(L.walls, L.w, L.h, o, 0); }
  else if (tool === 'erase') { V.rect(L.walls, L.w, L.h, b, 0); L.openings = L.openings.filter(o => !hit(o, b)); }
  else { L.openings = L.openings.filter(o => { if (hit(o, b)) { V.rect(L.walls, L.w, L.h, o, 1); return false; } return true; }); V.rect(L.walls, L.w, L.h, b, 0); const o = { ...b, type: tool, hinge: 0, side: 1 }; if (tool === 'door' && V.gap(o) / L.ppm > 1.35) o.type = 'double'; L.openings.push(o); sel = { o }; tool = 'select'; }
  refresh(L); if (sel && sel.o && sel.o.ext && /door|double/.test(sel.o.type)) sel.o.side = -sel.o.ext; changed();
};

// walls that follow any outline (pixel coordinates). inside: the outline is the room's face; otherwise it is the wall's centre line
function wallRing(q, w, h, t, centre) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }), path = () => { g.beginPath(); q.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); }, grab = () => { const d = g.getImageData(0, 0, w, h).data, m = new Uint8Array(w * h); for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] > 127 ? 1 : 0; return m; };
  path(); g.fill(); const fill = grab(); g.clearRect(0, 0, w, h); path(); g.lineJoin = 'miter'; g.miterLimit = 4; g.lineWidth = centre ? t : 2 * t; g.stroke(); const ring = grab(); if (!centre) for (let i = 0; i < ring.length; i++) if (fill[i]) ring[i] = 0; return { ring, fill };
}
function middle(m, w, h) { // the point deepest inside a mask
  const d = new Uint16Array(w * h); let b = 0, k = 0; for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (m[i]) d[i] = Math.min(d[i - 1], d[i - w], d[i - w - 1], d[i - w + 1]) + 1; } for (let y = h - 2; y > 0; y--) for (let x = w - 2; x > 0; x--) { const i = y * w + x; if (m[i]) { d[i] = Math.min(d[i], d[i + 1] + 1, d[i + w] + 1, d[i + w + 1] + 1, d[i + w - 1] + 1); if (d[i] > b) { b = d[i]; k = i; } } } return { x: k % w, y: (k / w) | 0 };
}
let run2 = [], ghost = null, stamp = null;
const solidAt = (L, x, y) => { x |= 0; y |= 0; return x >= 0 && y >= 0 && x < L.w && y < L.h && L.R.sealed[y * L.w + x]; };
function corner(p, free) { // snap a drawn corner: first corner, existing walls, then right angles
  const L = cur(), a = run2[run2.length - 1]; let { x, y } = p; if (run2.length > 2 && Math.hypot(x - run2[0][0], y - run2[0][1]) < 14 * p.k) return { x: run2[0][0], y: run2[0][1], shut: true }; if (free) return { x, y };
  const line = (v, at) => { for (let i = 0; i < 12 * p.k; i++) for (const s of [v + i, v - i]) if (at(s)) { let a = s | 0, b = a; while (at(a - 1)) a--; while (at(b + 1)) b++; if (b - a < 2.2 * L.tb) return (a + b + 1) / 2; } return null; }; const wx = line(x, v => solidAt(L, v, y)), wy = line(y, v => solidAt(L, x, v)); let fx = wx !== null, fy = wy !== null; if (fx) x = wx; if (fy) y = wy;
  for (const q of run2) { if (!fx && Math.abs(q[0] - x) < 9 * p.k) { x = q[0]; fx = true; } if (!fy && Math.abs(q[1] - y) < 9 * p.k) { y = q[1]; fy = true; } } if (a && !fx && !fy && Math.abs(Math.abs(x - a[0]) - Math.abs(y - a[1])) < 9 * p.k) y = a[1] + Math.sign(y - a[1]) * Math.abs(x - a[0]); return { x, y };
}
function addRoom(q, seed, inside) {
  const L = cur(), { ring, fill } = wallRing(q, L.w, L.h, Math.max(4, L.ts), !inside), n = L.R.list.length; mark(); if (inside) { for (let i = 0; i < ring.length; i++) if (fill[i]) L.walls[i] = 0; L.openings = L.openings.filter(o => !fill[((o.y0 + o.y1) >> 1) * L.w + ((o.x0 + o.x1) >> 1)]); L.seeds = L.seeds.filter(s => !fill[(s.y | 0) * L.w + (s.x | 0)]); }
  for (let i = 0; i < ring.length; i++) if (ring[i]) L.walls[i] = 1; for (const o of L.openings) V.rect(L.walls, L.w, L.h, o, 0); if (seed) { for (let i = 0; i < ring.length; i++) if (ring[i]) fill[i] = 0; L.seeds.push({ ...middle(fill, L.w, L.h), ...seed }); } if (L.ppmFrom !== 'you' && !L.openings.some(o => o.type === 'door')) L.ppmFrom = 'you'; refresh(L); return L.R.list.length - n;
}
function shutRoom() { if (run2.length < 3) { note = 'Place at least three corners first.'; return inspector(); } if (Poly.crosses(run2)) { note = 'The outline crosses itself. Undo a corner and go around.'; return inspector(); } const q = run2; run2 = []; ghost = null; const m = q.reduce((s, p) => [s[0] + p[0] / q.length, s[1] + p[1] / q.length], [0, 0]); addRoom(q); tool = 'select'; const L = cur(), r = L.R.list.find(r => r.id === L.R.L[(m[1] | 0) * L.w + (m[0] | 0)]); sel = r ? { r } : null; note = r ? 'Room added. Choose what it is, and cut a door with the Door tool.' : 'Walls added.'; changed(); }
function startStamp(p) { stamp = { p, turn: 0 }; tool = 'stamp'; sel = null; ghost = null; panel(); draw(); inspector(); $('sheet').scrollIntoView({ block: 'nearest' }); }
function stampShape(at) { // preset outline in pixels, centred on the pointer and nudged onto neighbouring walls
  const L = cur(), { p, turn } = stamp, sh = p.shape || [[0, 0], [p.size[0], 0], [p.size[0], p.size[1]], [0, p.size[1]]].map(a => ({ x: a[0], y: a[1], r: 0 })); let q = Poly.flatten(sh), [w, d] = p.size, items = p.items.map(i => ({ ...i })); for (let i = 0; i < turn; i++) { q = q.map(a => [d - a[1], a[0]]); items = items.map(a => ({ ...a, x: d - a.z, z: a.x, r: (a.r + 90) % 360 })); [w, d] = [d, w]; }
  const px = q.map(a => [a[0] * L.ppm, a[1] * L.ppm]), ox = at.x - w * L.ppm / 2, oy = at.y - d * L.ppm / 2, t = Math.max(4, L.ts) / 2, pts = []; px.forEach((a, i) => { const b = px[(i + 1) % px.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), s = Poly.area2(px) > 0 ? 1 : -1, nx = (b[1] - a[1]) / l * s, ny = -(b[0] - a[0]) / l * s; for (let k = 2; k < l; k += 6) pts.push([a[0] + (b[0] - a[0]) * k / l + nx * t, a[1] + (b[1] - a[1]) * k / l + ny * t, Math.abs(nx) > Math.abs(ny)]); });
  const best = v => { let o = 0, m = 4; for (let i = 0; i <= 14; i++) for (const s of i ? [i, -i] : [0]) { let n = 0; for (const a of pts) if (a[2] === v && solidAt(L, ox + a[0] + (v ? s : 0), oy + a[1] + (v ? 0 : s))) n++; if (n > m) { m = n; o = s; } } return o; }, sx = Math.round(ox) + best(true), sy = Math.round(oy) + best(false); return { q: px.map(a => [a[0] + sx, a[1] + sy]), items };
}
function placeStamp(p) { const L = cur(), s = stampShape(p); if (s.q.some(a => a[0] < 12 || a[1] < 12 || a[0] > L.w - 12 || a[1] > L.h - 12)) { note = 'That runs off the sheet. Move it inward.'; return inspector(); } const st = stamp; addRoom(s.q, { type: st.p.id, floor: st.p.floor, layout: s.items.map(({ over, ...i }) => i) }, true); const r = L.R.list.find(r => r.type === st.p.id && r.seed === L.seeds[L.seeds.length - 1]); stamp = ghost = null; tool = 'select'; sel = r ? { r } : null; note = 'Room added. Cut a door into it with the Door tool.'; changed(); }
const planKey = k => { if (tool === 'room' && run2.length) { if (k === 'Enter') shutRoom(); else if (k === 'Backspace' || k === 'Delete') { run2.pop(); draw(); inspector(); } else if (k === 'Escape') { run2 = []; draw(); inspector(); } else return false; return true; } if (tool === 'stamp') { if (k === 'r') { stamp.turn = (stamp.turn + 1) % 4; draw(); } else if (k === 'Escape') { stamp = null; tool = 'select'; panel(); draw(); inspector(); } else return false; return true; } return false; };

/* ---------- viewer ---------- */
THREE.ColorManagement.legacyMode = false;
let ren, scene, cam, orbit, sun, hemi, house, shadow, need = true, lost = false; const me = { x: 0, z: 0, yaw: 0, pitch: 0 }, keys = new Set();
function initView() {
  ren = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, preserveDrawingBuffer: true }); ren.localClippingEnabled = true; ren.outputEncoding = THREE.sRGBEncoding; ren.shadowMap.enabled = true; ren.shadowMap.type = THREE.PCFSoftShadowMap; ren.setPixelRatio(Math.min(2, devicePixelRatio));
  scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(38, 1, .05, 400); orbit = new THREE.OrbitControls(cam, $('view')); orbit.enableDamping = true; orbit.maxPolarAngle = 1.53; orbit.addEventListener('change', () => need = true);
  hemi = new THREE.HemisphereLight('#ffffff', '#cdb98c', .72); sun = new THREE.DirectionalLight('#fff3da', .95); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -.0004; sun.shadow.normalBias = .02; scene.add(hemi, sun, sun.target);
  shadow = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.ShadowMaterial({ opacity: .2 })); shadow.rotation.x = -Math.PI / 2; shadow.position.y = -.76; shadow.receiveShadow = true; scene.add(shadow);
  const fit = () => { const c = $('view'), w = c.clientWidth, h = c.clientHeight; if (!w || !h) return; ren.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); need = true; }; const ro = new ResizeObserver(() => { fit(); draw(); }); ro.observe($('view')); ro.observe($('sheet')); fit();
  const theme = () => { scene.background = new THREE.Color(getComputedStyle(document.body).backgroundColor); need = true; }; theme(); new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); matchMedia('(prefers-color-scheme:dark)').addEventListener('change', theme);
  let t0 = 0; ren.setAnimationLoop(t => { const dt = Math.min(.05, (t - t0) / 1000); t0 = t; if (P.view === 'walk') step(dt); else orbit.update(); if (need) { need = false; ren.render(scene, cam); } });
}
function light() { hemi.intensity = P.view === 'walk' ? 1.05 : .72; sun.intensity = .95; const a = (S.sun - .5) * 2.7, r = 40, el = .35 + .75 * Math.cos(a * 1.05); sun.position.set(Math.sin(a) * r, Math.max(.22, el) * r * .95, Math.cos(a) * r * .62 + 8); const warm = 1 - Math.min(1, el); sun.color.setRGB(1, .93 - warm * .25, .8 - warm * .45); need = true; }
function rebuild() {
  if (Studio.on) return Studio.rebuild(); if (!ren) return; if (house) { scene.remove(house); house.traverse(o => o.geometry && !o.geometry.shared && o.geometry.dispose()); }
  house = House.build(P.levels, S, P.view, P.active); scene.add(house); const d = Math.max(house.userData.size.x, house.userData.size.z) * .5 + 6, c = sun.shadow.camera; c.left = c.bottom = -d * 1.25; c.right = c.top = d * 1.25; c.near = 1; c.far = 120; c.updateProjectionMatrix(); light(); need = true;
}
function frame() {
  const { size, height } = house.userData, out = P.view === 'outside', r = Math.hypot(size.x + 5, size.z + 5) / 2, f = Math.tan(cam.fov * Math.PI / 360) * Math.min(1, cam.aspect * (out ? .8 : .88)), d = r / f * (out ? 1 : 1.06), dir = out ? new THREE.Vector3(.62, .42, 1) : new THREE.Vector3(.36, 1.05, .8);
  cam.fov = 38; cam.updateProjectionMatrix(); orbit.enabled = true; orbit.target.set(0, out ? height * .35 : P.active * (S.wallH + House.SLAB), 0); orbit.minDistance = 3; orbit.maxDistance = d * 2.5; cam.position.copy(orbit.target).addScaledVector(dir.normalize(), d); orbit.update(); need = true;
}
function enter() {
  const L = cur(), r = L.R.list.slice().sort((a, b) => b.area - a.area)[0]; orbit.enabled = false; me.x = r ? (r.cx - L.ox) / L.ppm : 0; me.z = r ? (r.cy - L.oy) / L.ppm : 0; me.pitch = -.06;
  if (r) { const ray = a => { let d = 0; while (d < 20 && !blocked(me.x - Math.sin(a) * d, me.z - Math.cos(a) * d)) d += .1; return d; }; // stand back from the longest view in the room
    let b = 0; for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12, d = ray(a); if (d > b) { b = d; me.yaw = a; } } const back = Math.max(0, ray(me.yaw + Math.PI) - .3); me.x += Math.sin(me.yaw) * back; me.z += Math.cos(me.yaw) * back; }
  cam.fov = 68; cam.updateProjectionMatrix(); look();
}
function look() { cam.position.set(me.x, P.active * (S.wallH + House.SLAB) + 1.62, me.z); cam.rotation.set(me.pitch, me.yaw, 0, 'YXZ'); need = true; }
function blocked(x, z) { const L = cur(), q = .2; for (const [a, b] of [[q, 0], [-q, 0], [0, q], [0, -q], [.14, .14], [-.14, .14], [.14, -.14], [-.14, -.14]]) { const X = Math.round((x + a) * L.ppm + L.ox), Y = Math.round((z + b) * L.ppm + L.oy); if (X < 0 || Y < 0 || X >= L.w || Y >= L.h) continue; if (L.walls[Y * L.w + X] || L.openings.some(o => o.type === 'window' && X >= o.x0 && X < o.x1 && Y >= o.y0 && Y < o.y1)) return true; } return false; }
function step(dt) {
  if (!keys.size) return; const k = (...a) => a.some(x => keys.has(x)) ? 1 : 0, f = k('w', 'ArrowUp') - k('s', 'ArrowDown'), s = k('d') - k('a'), t = k('ArrowLeft', 'q') - k('ArrowRight', 'e'); me.yaw += t * dt * 1.9; const v = 2.4 * dt, dx = (-Math.sin(me.yaw) * f + Math.cos(me.yaw) * s) * v, dz = (-Math.cos(me.yaw) * f - Math.sin(me.yaw) * s) * v;
  const R = Math.max(house.userData.size.x, house.userData.size.z) / 2 + 3; if (!blocked(me.x + dx, me.z)) me.x = V.clamp(me.x + dx, -R, R); if (!blocked(me.x, me.z + dz)) me.z = V.clamp(me.z + dz, -R, R); look();
}
{ const c = $('view'); let d = null; c.addEventListener('pointerdown', e => { c.focus({ preventScroll: true }); if (P.view === 'walk') { d = [e.clientX, e.clientY]; c.setPointerCapture(e.pointerId); } }); c.addEventListener('pointermove', e => { if (!d || P.view !== 'walk') return; me.yaw += (e.clientX - d[0]) * .0045; me.pitch = V.clamp(me.pitch + (e.clientY - d[1]) * .0045, -1.2, 1.2); d = [e.clientX, e.clientY]; look(); }); for (const t of ['pointerup', 'pointercancel']) c.addEventListener(t, () => d = null); }
const typing = e => /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && e.target.type !== 'checkbox';
addEventListener('keydown', e => {
  if (Sketch.on) { if (!typing(e) && Sketch.key(e)) e.preventDefault(); return; }
  if (!Studio.on && !typing(e) && !e.metaKey && !e.ctrlKey && P.view !== 'walk' && planKey(e.key.length === 1 ? e.key.toLowerCase() : e.key)) { e.preventDefault(); return; }
  if (Studio.on) { if (!(typing(e) && e.target.type !== 'range' && e.target.type !== 'color') && Studio.key(e)) e.preventDefault(); return; }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !(typing(e) && e.target.type === 'number')) { e.preventDefault(); $(e.shiftKey ? 'redo' : 'undo').click(); return; }
  if (typing(e) || e.metaKey || e.ctrlKey) return; const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (P.view === 'walk') { if (k === 'Escape') setView('cutaway'); else if (/^(w|a|s|d|q|e|Arrow\w+)$/.test(k)) { keys.add(k); e.preventDefault(); } }
  else if (k === 'Escape') { sel = null; tool = 'select'; panel(); draw(); inspector(); }
});
addEventListener('keyup', e => keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key)); addEventListener('blur', () => keys.clear());
document.querySelectorAll('#pad button').forEach(b => { b.onpointerdown = e => { e.preventDefault(); b.setPointerCapture(e.pointerId); keys.add(b.dataset.k); }; b.onpointerup = b.onpointercancel = () => keys.delete(b.dataset.k); b.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') keys.add(b.dataset.k); }; b.onkeyup = () => keys.delete(b.dataset.k); });
function setView(v) { P.view = v; keys.clear(); rebuild(); if (ren) v === 'walk' ? enter() : frame(); panel(); remember(); }

/* ---------- wiring ---------- */
function changed(reframe) { if (Studio.on) return; rebuild(); presetsPanel(); if (ren && reframe) P.view === 'walk' ? enter() : frame(); else if (ren && P.view === 'walk') look(); panel(); draw(); inspector(); remember(); }
function say(t) { note = t; inspector(); }
async function openFile(f) {
  if (!f) return;
  if (/\.(glb|gltf|obj|stl)$/i.test(f.name)) { if (!Studio.on) Studio.newRoom(); return Studio.importModel(f); } if (Studio.on) return;
  try {
    if (/json$/i.test(f.name)) { const d = JSON.parse(await f.text()); if (d.planliftLibrary === 1) { Furn.load(d); saveLib(); P.levels.forEach(refresh); changed(); return say('Presets and furniture added.'); } if (P.levels.length) mark(); await revive(d); sel = null; return changed(true); }
    const url = URL.createObjectURL(f); try { const im = await picture(url); use(im, im.naturalWidth || 1000, im.naturalHeight || 1000); } finally { URL.revokeObjectURL(url); }
  } catch (e) { say(e instanceof SyntaxError ? 'This project file is damaged.' : e.message); }
}
function use(src, w, h, fresh) {
  if (P.levels.length) mark(); const L = toLevel(src, w, h, fresh || !P.levels.length ? 'Floor 1' : cur().name); trace(L);
  if (fresh) { P.levels = [L]; P.active = 0; } else P.levels[P.active] = L; sel = null; tool = 'select'; if (P.view === 'walk') P.view = 'cutaway'; changed(true);
}
$('file').onchange = e => { openFile(e.target.files[0]); e.target.value = ''; };
addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => { e.preventDefault(); openFile(e.dataTransfer.files[0]); });
addEventListener('paste', e => { const f = [...e.clipboardData.files][0]; if (f) openFile(f); });
for (const k in Samples.list) $('sample').append(new Option(Samples.list[k].name, k)); $('sample').append(new Option('Your plan', '')); $('sample').lastChild.hidden = true;
const sample = k => { const c = Samples.draw(k); use(c, c.width, c.height, true); };
$('sample').onchange = e => { if (e.target.value) sample(e.target.value); };
$('blank').onclick = () => { const c = document.createElement('canvas'); c.width = 1000; c.height = 760; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 1000, 760); if (P.levels.length) mark(); const L = toLevel(c, 1000, 760, 'Floor 1'); L.ppmFrom = 'you'; L.ts = 11; refresh(L); P.levels = [L]; P.active = 0; sel = null; tool = 'wall'; $('sample').value = ''; P.view = 'cutaway'; changed(true); };
$('tools').onclick = e => { const t = e.target.dataset.t; if (t) { tool = t; sel = null; run2 = []; ghost = stamp = null; $('sheet').scrollIntoView({ block: 'nearest' }); panel(); draw(); inspector(); } };
$('undo').onclick = () => { if (undo.length) { redo.push(copy()); restore(undo.pop()); } }; $('redo').onclick = () => { if (redo.length) { undo.push(copy()); restore(redo.pop()); } };
$('views').onclick = e => { if (e.target.dataset.v) setView(e.target.dataset.v); };
let rt; const soon = () => { cancelAnimationFrame(rt); rt = requestAnimationFrame(() => { rebuild(); if (P.view === 'walk') look(); remember(); }); };
for (const k of ['cut', 'pitch']) $(k).oninput = () => { S[k] = +$(k).value; soon(); };
$('sun').oninput = () => { S.sun = +$('sun').value; light(); remember(); };
for (const k of ['roof', 'facade']) $(k).onchange = () => { S[k] = $(k).value; if (P.view === 'cutaway') setView('outside'); else soon(); };
$('pitch').onchange = () => { if (P.view === 'cutaway') setView('outside'); };
$('furnish').onchange = () => { S.furnish = $('furnish').checked; soon(); };
$('wallH').onchange = () => { S.wallH = V.clamp(+$('wallH').value || 2.6, 2.2, 5); S.cut = Math.min(S.cut, S.wallH); changed(); };
$('unit').onchange = () => { S.unit = $('unit').value; panel(); draw(); inspector(); remember(); };
$('width').onchange = () => { const v = +$('width').value / (S.unit === 'ft' ? 3.2808 : 1), L = cur(); if (!(v >= 1 && v <= 300)) { panel(); return; } mark(); const k = L.bw * L.ppm / v / L.ppm; for (const l of P.levels) { l.ppm *= k; l.ppmFrom = 'you'; refresh(l); } sel = null; changed(true); };
for (const k of ['style', 'bias', 'minWall']) $(k).onchange = () => { const L = cur(); mark(); L.opts = { ...L.opts, [k]: k === 'style' ? $(k).value : +$(k).value }; L.seeds = []; if (L.ppmFrom !== 'you') L.ppmFrom = ''; trace(L); sel = null; changed(); };

/* ---------- export ---------- */
async function save(filename, blob) {
  $('export').open = false;
  if (window.claude && claude.use) {
    const d = await claude.use('downloads'); if (!d) return say('Saving files is not available in this view.');
    if (/\.glb$/.test(filename)) { blob = zip(filename, new Uint8Array(await blob.arrayBuffer())); filename = filename.replace('.glb', '.zip'); }
    try { await d.save({ filename, data: blob }); } catch (e) { if (e.code !== 'declined') say('The file could not be saved. Try again in a moment.'); } return;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function zip(name, data) { // single stored entry
  let c = ~0; for (const b of data) { c ^= b; for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xEDB88320 : 0); } c = ~c >>> 0;
  const n = new TextEncoder().encode(name), common = v => { const a = new DataView(new ArrayBuffer(26)); a.setUint16(0, 20, true); a.setUint16(8, 0x21, true); a.setUint32(10, c, true); a.setUint32(14, data.length, true); a.setUint32(18, data.length, true); a.setUint16(22, n.length, true); return a.buffer; };
  const u32 = v => new Uint8Array(new Uint32Array([v]).buffer), head = 30 + n.length, end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, 1, true); end.setUint16(10, 1, true); end.setUint32(12, 46 + n.length, true); end.setUint32(16, head + data.length, true);
  return new Blob([u32(0x04034b50), common(), n, data, u32(0x02014b50), new Uint8Array([20, 0]), common(), new Uint8Array(14), n, end.buffer]);
}
const full = () => House.build(P.levels, S, 'walk', P.active); // complete house, whatever the current view
$('x-glb').onclick = () => { const g = full(); new THREE.GLTFExporter().parse(g, b => save('house.glb', new Blob([b], { type: 'model/gltf-binary' })), () => say('The model could not be exported.'), { binary: true }); };
$('x-stl').onclick = () => {
  const g = full(); g.remove(g.children.find(c => c.name === 'Plot')); g.updateMatrixWorld(true); const T = []; g.traverse(o => { if (!o.isMesh || o.material.name === 'glass') return; const p = o.geometry.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); T.push(v.x * 10, -v.z * 10, v.y * 10); } });
  const n = T.length / 9, d = new DataView(new ArrayBuffer(84 + n * 50)); d.setUint32(80, n, true); for (let i = 0; i < n; i++) for (let j = 0; j < 9; j++) d.setFloat32(84 + i * 50 + 12 + j * 4, T[i * 9 + j], true); save('house-1-100.stl', new Blob([d.buffer], { type: 'model/stl' }));
};
$('x-png').onclick = () => { ren.render(scene, cam); $('view').toBlob(b => save('house.png', b)); };
$('x-lib').onclick = () => save('planlift-presets.json', new Blob([JSON.stringify({ planliftLibrary: 1, ...Furn.dump() })], { type: 'application/json' })); $('newroom').onclick = () => Studio.newRoom(); $('modeller').onclick = () => Studio.modelOnly();
$('x-json').onclick = () => save('house-plan.json', new Blob([JSON.stringify({ ...serial(), lib: Furn.dump() })], { type: 'application/json' }));

/* ---------- start ---------- */
async function start(d) {
  if (innerWidth > 860) $('tune').open = true;
  try { initView(); } catch { ren = null; }
  let ok = false, draft = null; try { Furn.load(await kv('get', 'lib')); } catch { }
  for (const get of [() => d && d.planlift ? d : null, () => kv('get', 'project'), () => JSON.parse(localStorage.getItem(KEY))]) { if (ok) break; try { const s = await get(); if (s) { await revive(s); ok = true; draft = s.draft; } } catch { } }
  if (ok) { $('sample').value = ''; changed(true); } else sample('cottage');
  undo = []; panel(); if (draft && ren) try { Studio.resume(draft); } catch { } if (!ren) { $('hint').textContent = 'This browser has WebGL turned off, so the 3D view cannot be drawn. The plan still works.'; }
}
window.claude?.hot?.snapshot?.(() => P.levels.length ? serial() : {});
if (window.claude?.hot?.ready) claude.hot.ready(start); else start(window.claude?.hot?.data);
window.__planlift = { Sketch, Poly, startStamp, Furn, Studio, get cam() { return cam; }, P, S, Samples, me, zip, sample, setView, use, refresh, frame, get stats() { return ren.info.render; } };
