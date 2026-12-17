// Bundles src/ and vendor/ into one self-contained HTML file. No dependencies.
const fs = require('fs'), r = f => fs.readFileSync(__dirname + '/' + f, 'utf8'), safe = s => s.replace(/<\/script/gi, '<\\/script');
const put = (s, k, v) => s.replace(k, () => v);
let h = r('src/index.html');
h = put(h, '/*CSS*/', r('src/style.css'));
h = put(h, '/*LIBS*/', safe(['three.min.js', 'OrbitControls.js', 'GLTFExporter.js', 'TransformControls.js', 'GLTFLoader.js', 'OBJLoader.js', 'STLLoader.js'].map(f => r('vendor/' + f)).join('\n;')));
h = put(h, '/*APP*/', safe(['vision.js', 'mesh.js', 'build3d.js', 'furniture.js', 'samples.js', 'ui.js', 'sketch.js', 'studio.js', 'app.js'].map(f => r('src/' + f)).join('\n')));
fs.mkdirSync(__dirname + '/dist', { recursive: true }); fs.writeFileSync(__dirname + '/dist/planlift.html', h);
console.log('dist/planlift.html', (h.length / 1024 | 0) + ' KB');
