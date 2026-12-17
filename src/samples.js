/* Sample plans, drawn to a bitmap with ordinary drafting symbols. The detector only ever sees the pixels. */
const Samples = (() => {
  const list = {
    cottage: { name: 'Cottage, solid walls', size: [11, 8],
      walls: [[0, 0, 11, 0, .3], [11, 0, 11, 8, .3], [11, 8, 0, 8, .3], [0, 8, 0, 0, .3], [0, 3.6, 11, 3.6, .13], [4.2, 0, 4.2, 3.6, .13], [6.6, 0, 6.6, 3.6, .13], [8, 3.6, 8, 8, .13]],
      open: [['door', 3.4, 3.6, .84, 'h', 1, -1], ['door', 5.5, 3.6, .76, 'h', 0, -1], ['door', 7.3, 3.6, .84, 'h', 0, -1], ['opening', 8, 5.6, 1.5, 'v'], ['door', 4.2, 8, .95, 'h', 0, -1], ['door', 9.4, 8, .88, 'h', 1, -1],
        ['window', 1.9, 0, 1.6, 'h'], ['window', 5.4, 0, .8, 'h'], ['window', 8.9, 0, 1.6, 'h'], ['window', 0, 5.8, 1.8, 'v'], ['window', 1.8, 8, 1.8, 'h'], ['window', 6.4, 8, 1.5, 'h'], ['window', 11, 5.8, 1.5, 'v']],
      text: [['BEDROOM 1', 1.9, 1.7], ['BATH', 5.4, 1.7], ['BEDROOM 2', 8.9, 1.7], ['LIVING ROOM', 3.4, 5.6], ['KITCHEN', 9.6, 5.6]] },
    lshape: { name: 'L-shaped house, outlined walls', size: [14, 10], hollow: true,
      walls: [[0, 0, 14, 0, .28], [14, 0, 14, 6, .28], [14, 6, 8, 6, .28], [8, 6, 8, 10, .28], [8, 10, 0, 10, .28], [0, 10, 0, 0, .28], [0, 4.2, 9.5, 4.2, .16], [5, 0, 5, 4.2, .16], [7.2, 0, 7.2, 4.2, .16], [9.5, 0, 9.5, 6, .16]],
      open: [['door', 4.1, 4.2, .84, 'h', 1, -1], ['door', 6, 4.2, .8, 'h', 0, -1], ['opening', 8.4, 4.2, 1.3, 'h'], ['door', 9.5, 5.2, .84, 'v', 0, 1], ['door', 8, 8.2, .95, 'v', 0, -1],
        ['window', 2.4, 0, 1.8, 'h'], ['window', 6.1, 0, .8, 'h'], ['window', 8.4, 0, 1.2, 'h'], ['window', 11.8, 0, 2, 'h'], ['window', 14, 3, 1.8, 'v'], ['window', 0, 7, 2, 'v'], ['window', 4, 10, 2.4, 'h'], ['window', 0, 2.1, 1.2, 'v']],
      text: [['BED 2', 2.4, 2.1], ['BATH', 6.1, 2.1], ['KITCHEN', 8.35, 2.1], ['MAIN BEDROOM', 11.8, 3], ['LIVING / DINING', 3.8, 7]] },
    corner: { name: 'Angled corner, grey scan', size: [12.5, 9], grey: true,
      walls: [[0, 0, 9, 0, .26], [9, 0, 12.5, 3.5, .26], [12.5, 3.5, 12.5, 9, .26], [12.5, 9, 0, 9, .26], [0, 9, 0, 0, .26], [0, 4, 7.6, 4, .14], [4, 0, 4, 4, .14], [7.6, 0, 7.6, 4, .14], [8.2, 5.6, 8.2, 9, .14], [8.2, 5.6, 12.5, 5.6, .14]],
      open: [['door', 3.2, 4, .84, 'h', 1, -1], ['door', 4.8, 4, .84, 'h', 0, -1], ['door', 9.2, 5.6, .8, 'h', 0, 1], ['double', 2.2, 9, 1.6, 'h', 0, -1],
        ['window', 2, 0, 1.5, 'h'], ['window', 5.8, 0, 1.5, 'h'], ['window', 0, 2, 1.2, 'v'], ['window', 0, 6.5, 1.8, 'v'], ['window', 5.8, 9, 1.8, 'h'], ['window', 12.5, 7.4, 1, 'v']],
      text: [['BEDROOM', 2, 2], ['STUDY', 5.8, 2], ['LIVING', 4, 6.4], ['BATH', 10.4, 7.4]] }
  };
  function draw(key) {
    const s = list[key], k = 70, M = 95, c = document.createElement('canvas'); c.width = s.size[0] * k + 2 * M; c.height = s.size[1] * k + 2 * M;
    const g = c.getContext('2d'), X = x => M + x * k, wall = s.grey ? '#4b4a48' : '#111', paper = s.grey ? '#e8e5dc' : '#fff', thin = s.grey ? '#5b5a57' : '#222';
    g.fillStyle = paper; g.fillRect(0, 0, c.width, c.height); g.lineCap = 'square'; g.lineJoin = 'miter';
    const walls = (col, d) => { g.strokeStyle = col; for (const [a, b, x, y, t] of s.walls) { const w = t * k - d, e = w / 2, L = Math.hypot(x - a, y - b), u = (x - a) / L, v = (y - b) / L; g.lineCap = 'butt'; g.lineWidth = w; const diag = Math.abs(u * v) > .01, z = diag ? -e * .42 : e; g.beginPath(); g.moveTo(X(a) - u * e * (diag ? .42 : 1), X(b) - v * e * (diag ? .42 : 1)); g.lineTo(X(x) + u * (diag ? e * .42 : z), X(y) + v * (diag ? e * .42 : z)); g.stroke(); } };
    walls(wall, 0); if (s.hollow) walls(paper, 4);
    g.strokeStyle = thin; g.lineWidth = 1.5;
    for (const [type, x, y, len, o, hinge, side] of s.open) {
      g.save(); g.translate(X(x), X(y)); if (o === 'v') g.transform(0, 1, 1, 0, 0, 0);
      const w = s.walls.find(q => o === 'h' ? q[1] === y && q[3] === y && Math.min(q[0], q[2]) <= x && Math.max(q[0], q[2]) >= x : q[0] === x && q[2] === x && Math.min(q[1], q[3]) <= y && Math.max(q[1], q[3]) >= y), t = w[4] * k / 2, a = len * k / 2;
      g.fillStyle = paper; g.fillRect(-a, -t - 1, 2 * a, 2 * t + 2);
      const line = (...p) => { g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(p[2], p[3]); g.stroke(); };
      if (s.hollow) { g.lineWidth = 2; line(-a, -t, -a, t); line(a, -t, a, t); g.lineWidth = 1.5; }
      if (type === 'window') for (const z of [-t + .7, 0, t - .7]) line(-a, z, a, z);
      const leaf = (h, r) => { const hx = h ? a : -a, d = h ? -1 : 1; line(hx, side * t, hx, side * (t + r)); g.beginPath(); g.arc(hx, side * t, r, side > 0 ? (d > 0 ? 0 : Math.PI / 2) : (d > 0 ? -Math.PI / 2 : Math.PI), side > 0 ? (d > 0 ? Math.PI / 2 : Math.PI) : (d > 0 ? 0 : 1.5 * Math.PI)); g.stroke(); };
      if (type === 'door') leaf(hinge, 2 * a); if (type === 'double') { leaf(0, a); leaf(1, a); }
      g.restore();
    }
    g.fillStyle = thin; g.font = '15px Helvetica, Arial, sans-serif'; g.textAlign = 'center'; for (const [t, x, y] of s.text) g.fillText(t, X(x), X(y));
    g.lineWidth = 1; const dim = M - 48; g.beginPath(); g.moveTo(X(0), dim); g.lineTo(X(s.size[0]), dim); for (const x of [0, s.size[0]]) { g.moveTo(X(x), dim - 7); g.lineTo(X(x), dim + 7); } g.stroke(); g.fillText(s.size[0].toFixed(2) + ' m', X(s.size[0] / 2), dim - 8);
    if (s.grey) { const d = g.getImageData(0, 0, c.width, c.height); let q = 5; for (let i = 0; i < d.data.length; i += 4) { q = (q * 16807) % 2147483647; const n = (q / 2147483647 - .5) * 34; for (let j = 0; j < 3; j++) d.data[i + j] += n; } g.putImageData(d, 0, 0); }
    return c;
  }
  return { list, draw };
})();
