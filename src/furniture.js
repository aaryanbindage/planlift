/* Planlift furniture: room presets, pieces, the placement search, and plain-language room descriptions. */
const Furn = (() => {
  const V = Vision, RAD = Math.PI / 180;
  const lib = { pieces: {}, meshes: {}, presets: {}, rev: 0 }; // everything the user made
  const clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e4); // cutaway height for user-made pieces

  /* ---------- rooms: [name, group, floor, pieces, words that describe it] ---------- */
  const ROOMS = {}, GROUPS = { Living: [224, 150, 60], Cooking: [214, 92, 62], Sleeping: [120, 150, 70], Bathrooms: [70, 150, 165], Work: [150, 110, 160], Service: [150, 145, 130] };
  for (const [k, name, group, floor, items, words] of [
    ['living', 'Living room', 'Living', 'wood', 'sofa media table:11 shelf armchair:20 plant:16', 'living room|lounge|sitting room|family room|den|great room'],
    ['media', 'Media room', 'Living', 'carpet', 'sofa screen armchair armchair', 'media room|home theater|home theatre|home cinema|cinema|tv room|theater|theatre'],
    ['games', 'Games room', 'Living', 'wood', 'pool bar shelf armchair', 'games room|game room|rec room|pool room|billiard room|playroom for adults'],
    ['music', 'Music room', 'Living', 'wood', 'piano armchair shelf lamp rug', 'music room|piano room|recording studio'],
    ['sunroom', 'Sunroom', 'Living', 'tile', 'armchair armchair plant plant plant', 'sunroom|sun room|conservatory|solarium|garden room'],
    ['kitchen', 'Kitchen', 'Cooking', 'tile', 'counter fridge island:15 table:11', 'kitchen|kitchenette|cook room'],
    ['dining', 'Dining room', 'Cooking', 'wood', 'longtable console plant', 'dining room|dining|breakfast room|eating area'],
    ['pantry', 'Pantry', 'Cooking', 'tile', 'shelf shelf shelf', 'pantry|larder'],
    ['bedroom', 'Bedroom', 'Sleeping', 'carpet', 'bed wardrobe nightstand desk:10', 'bedroom|bed room'],
    ['primary', 'Main bedroom', 'Sleeping', 'carpet', 'bed nightstand nightstand wardrobe dresser armchair:16', 'main bedroom|master bedroom|primary bedroom|master suite|primary suite'],
    ['guest', 'Guest room', 'Sleeping', 'carpet', 'single nightstand wardrobe', 'guest room|guest bedroom|spare room|spare bedroom|single bedroom'],
    ['kids', 'Kids’ room', 'Sleeping', 'carpet', 'bunk desk toybox shelf rug', 'kids room|kids’ room|kid’s room|children’s room|childrens room|child’s room|kids bedroom'],
    ['nursery', 'Nursery', 'Sleeping', 'carpet', 'crib dresser armchair toybox rug', 'nursery|baby room|baby’s room'],
    ['closet', 'Walk-in closet', 'Sleeping', 'carpet', 'rail rail dresser', 'walk-in closet|walk in closet|walk-in wardrobe|walk in wardrobe|dressing room|closet'],
    ['bath', 'Full bathroom', 'Bathrooms', 'tile', 'tub toilet basin', 'full bathroom|full bath|family bathroom|bathroom|bath'],
    ['mainbath', 'Main bathroom', 'Bathrooms', 'tile', 'tub shower vanity toilet', 'main bathroom|master bathroom|master bath|primary bathroom|primary bath|en suite|ensuite|luxury bathroom'],
    ['shower', 'Shower room', 'Bathrooms', 'tile', 'shower toilet basin', 'three-quarter bathroom|three quarter bathroom|three-quarter bath|three quarter bath|3/4 bathroom|3/4 bath|shower room|wet room'],
    ['half', 'Half bathroom', 'Bathrooms', 'tile', 'toilet basin', 'half bathroom|half bath|half-bath|1/2 bathroom|1/2 bath|powder room|guest toilet|cloakroom|restroom|toilet room|washroom|wc'],
    ['office', 'Office', 'Work', 'wood', 'desk shelf shelf plant', 'home office|office|study|workspace'],
    ['library', 'Library', 'Work', 'wood', 'shelf shelf shelf shelf armchair lamp rug', 'library|reading room'],
    ['gym', 'Gym', 'Work', 'rubber', 'treadmill weights bench mat', 'home gym|gym|workout room|exercise room|fitness room|weight room'],
    ['workshop', 'Workshop', 'Work', 'concrete', 'workbench workbench shelf', 'workshop|tool room|maker room'],
    ['entry', 'Entry', 'Service', 'tile', 'hallbench console plant', 'entry|entryway|entrance|foyer|mudroom|mud room|lobby|porch'],
    ['hall', 'Hall', 'Service', 'wood', 'console', 'hall|hallway|corridor|landing|passage'],
    ['laundry', 'Laundry', 'Service', 'tile', 'washer dryer sink shelf', 'laundry room|laundry|utility sink room'],
    ['utility', 'Utility room', 'Service', 'concrete', 'heater washer shelf', 'utility room|utility|boiler room|mechanical room|plant room'],
    ['garage', 'Garage', 'Service', 'concrete', 'car workbench shelf', 'garage|car port|carport'],
    ['storage', 'Storage', 'Service', 'carpet', 'shelf', 'storage room|storage|cupboard|box room|store room'],
    ['custom', 'Empty room', 'Service', 'wood', '', 'empty room|custom room|empty|blank room']
  ]) ROOMS[k] = { key: k, name, group, floor, tint: GROUPS[group], items: items.split(' ').filter(Boolean), words: words.split('|') };

  /* ---------- pieces: width, depth, height, clear space in front, options ----------
     alt: smaller widths to try; mid: stands free in the room; tall: avoid windows; centre: likes the middle of a wall;
     near / face: sit beside / opposite another piece; flat: can be walked over */
  const SPEC = {};
  for (const [k, name, w, d, h, front, o, words] of [
    ['sofa', 'Sofa', 2.1, .9, .85, 1.1, { alt: [2.1, 1.6], centre: 1 }, 'sofa|couch|settee'],
    ['armchair', 'Armchair', .85, .85, .85, .5, { near: 'sofa' }, 'armchair|arm chair|recliner|easy chair|rocking chair'],
    ['media', 'TV unit', 1.6, .4, 1.36, .5, { centre: 1, face: 'sofa', tall: 1 }, 'tv unit|tv stand|television|tv'],
    ['screen', 'Cinema screen', 2.6, .12, 2.1, .9, { alt: [2.6, 1.9], centre: 1, face: 'sofa', tall: 1 }, 'cinema screen|projector|projector screen|screen'],
    ['shelf', 'Bookcase', 1, .32, 1.9, .4, { tall: 1 }, 'bookcase|bookshelf|shelves|shelving|shelf'],
    ['table', 'Table for four', 1.9, 1.9, .88, 0, { mid: 1, alt: [1.9, 1.5] }, 'table for four|small table|table'],
    ['longtable', 'Dining table', 2.6, 2, .9, 0, { mid: 1, alt: [2.6, 2] }, 'dining table|long table'],
    ['console', 'Console', 1, .3, 1.6, .6, {}, 'console table|console|side table'],
    ['lamp', 'Floor lamp', .4, .4, 1.6, 0, { near: 'armchair' }, 'floor lamp|lamp'],
    ['plant', 'Plant', .5, .5, 1.3, 0, {}, 'potted plant|plant|fern'],
    ['rug', 'Rug', 2.2, 1.5, .02, 0, { mid: 1, flat: 1, alt: [2.2, 1.6] }, 'rug|carpet'],
    ['pool', 'Pool table', 2.5, 1.4, .85, .0, { mid: 1 }, 'pool table|billiard table|snooker table'],
    ['bar', 'Bar', 1.8, 1.1, 1.1, .3, {}, 'home bar|bar'],
    ['piano', 'Piano', 1.5, 1.15, 1.25, .2, { tall: 1 }, 'upright piano|piano|keyboard'],
    ['counter', 'Kitchen counter', 2.6, .62, 1.2, .8, { alt: [3.4, 2.6, 1.9] }, 'kitchen counter|counter|worktop|stove|cooker|hob'],
    ['fridge', 'Fridge', .7, .7, 1.85, .6, { tall: 1, near: 'counter' }, 'refrigerator|fridge|freezer'],
    ['island', 'Kitchen island', 1.8, 1.4, .92, 0, { mid: 1 }, 'kitchen island|island'],
    ['bed', 'Double bed', 1.7, 2.1, 1, .5, { alt: [1.7, 1.4], centre: 1 }, 'double bed|king bed|queen bed|bed'],
    ['single', 'Single bed', 1, 2.1, 1, .5, {}, 'single bed|twin bed|day bed|daybed'],
    ['bunk', 'Bunk bed', 1.05, 2.1, 1.75, .5, { tall: 1 }, 'bunk bed|bunk beds|bunk'],
    ['crib', 'Crib', 1.3, .75, 1, .5, {}, 'crib|cot|bassinet'],
    ['nightstand', 'Nightstand', .45, .4, .85, 0, { near: 'bed single' }, 'nightstand|night stand|bedside table'],
    ['dresser', 'Dresser', 1.2, .5, .85, .6, {}, 'dresser|chest of drawers|drawers|changing table'],
    ['wardrobe', 'Wardrobe', 1.5, .6, 2.05, .6, { tall: 1, alt: [1.5, 1] }, 'wardrobe|armoire'],
    ['rail', 'Clothes rail', 1.6, .55, 2, .5, { tall: 1, alt: [2.4, 1.6, 1] }, 'clothes rail|clothes rack|hanging rail'],
    ['toybox', 'Toy box', .8, .45, .5, .4, {}, 'toy box|toy chest|toys'],
    ['tub', 'Bathtub', 1.65, .78, .68, .3, { alt: [1.65, 1.4] }, 'bathtub|bath tub|tub|jacuzzi'],
    ['shower', 'Shower', .95, .95, 2.1, .4, { tall: 1, corner: 1 }, 'walk-in shower|shower'],
    ['toilet', 'Toilet', .5, .7, .8, .4, {}, 'toilet|loo'],
    ['basin', 'Basin', .65, .46, 1.85, .5, { tall: 1, alt: [.65, .5] }, 'basin|washbasin|bathroom sink'],
    ['vanity', 'Double vanity', 1.4, .5, 1.85, .6, { tall: 1 }, 'double vanity|double sink|vanity'],
    ['desk', 'Desk', 1.2, .6, 1.16, .7, {}, 'desk|computer desk'],
    ['workbench', 'Workbench', 1.8, .65, 1.7, .7, { tall: 1, alt: [1.8, 1.2] }, 'workbench|work bench|tool bench'],
    ['treadmill', 'Treadmill', .85, 1.8, 1.35, .3, {}, 'treadmill|running machine'],
    ['weights', 'Dumbbell rack', 1.3, .5, .95, .7, {}, 'dumbbell rack|dumbbells|weights|weight rack'],
    ['bench', 'Weight bench', 1.3, 1.5, 1.15, .2, {}, 'weight bench|bench press'],
    ['mat', 'Exercise mat', .7, 1.8, .02, 0, { mid: 1, flat: 1 }, 'exercise mat|yoga mat|mat'],
    ['hallbench', 'Hall bench and hooks', 1.1, .42, 1.85, .5, { tall: 1 }, 'hall bench|coat hooks|coat rack|shoe bench|hooks'],
    ['washer', 'Washing machine', .62, .62, .87, .6, {}, 'washing machine|washer'],
    ['dryer', 'Dryer', .62, .62, .87, .6, { near: 'washer' }, 'tumble dryer|dryer'],
    ['sink', 'Utility sink', .6, .55, 1.15, .5, { near: 'washer' }, 'utility sink|laundry sink|sink'],
    ['heater', 'Water heater', .65, .65, 1.7, .3, { tall: 1, corner: 1 }, 'water heater|boiler|hot water tank'],
    ['car', 'Car', 1.85, 4.3, 1.45, 0, { mid: 1 }, 'car|vehicle']
  ]) SPEC[k] = { key: k, name, w, d, h, front, ...o, words: words.split('|') };

  /* ---------- built-in shapes. Local frame: centre at 0, floor at 0, back towards -z ---------- */
  const rnd = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
  const legs = (B, mat, a, d, h, t = .05) => { for (const x of [-a, a - t]) for (const z of [-d, d - t]) B(mat, x, 0, z, x + t, h, z + t); };
  const MAKE = {
    bed(B, m, w, d) { const a = w / 2, b = d / 2; B(m.oak, -a, 0, -b, a, 1, -b + .07); B(m.oak, -a, .1, -b, a, .3, b); B(m.linen, -a + .04, .3, -b + .08, a - .04, .52, b - .03); B(m.blanket, -a + .02, .3, -b + .75, a - .02, .55, b - .01); const n = w > 1.4 ? 2 : 1, q = (w - .2) / n; for (let i = 0; i < n; i++) B(m.white, -a + .12 + i * q, .52, -b + .14, -a + .04 + (i + 1) * q, .64, -b + .52); },
    wardrobe(B, m, w, d) { const a = w / 2, b = d / 2; B(m.fabric2, -a, 0, -b, a, 2.05, b); for (let i = 0; i < 3; i++) { const q = w / 3; B(m.trim, -a + i * q + .012, .08, b, -a + (i + 1) * q - .012, 2, b + .015); B(m.metal, -a + (i + 1) * q - .07, .95, b + .015, -a + (i + 1) * q - .05, 1.15, b + .035); } },
    desk(B, m, w, d) { const a = w / 2, b = d / 2; B(m.oak, -a, .71, -b, a, .75, b); legs(B, m.dark, a, b, .71, .04); B(m.dark, -.28, .82, -b + .08, .28, 1.16, -b + .11); B(m.dark, -.03, .75, -b + .07, .03, .84, -b + .1); B(m.fabric, -.22, .42, b - .1, .22, .48, b + .34); B(m.fabric, -.2, .48, b + .3, .2, .92, b + .35); B(m.dark, -.03, 0, b + .09, .03, .42, b + .15); },
    sofa(B, m, w, d) { const a = w / 2, b = d / 2; B(m.fabric, -a, .06, -b, a, .4, b); B(m.fabric, -a, .4, -b, a, .84, -b + .22); for (const x of [-a, a - .18]) B(m.fabric, x, .4, -b, x + .18, .62, b); const n = w > 1.8 ? 3 : 2, q = (w - .4) / n; for (let i = 0; i < n; i++) B(m.fabric, -a + .2 + i * q + .01, .4, -b + .22, -a + .2 + (i + 1) * q - .01, .52, b - .01); B(m.blanket, -a + .24, .52, -b + .22, -a + .62, .86, -b + .36); B(m.rug, -a, 0, b + .15, a, .012, b + 1.35); B(m.oak, -.5, .34, b + .45, .5, .38, b + .95); for (const x of [-.46, .42]) for (const z of [.49, .87]) B(m.oak, x, 0, b + z, x + .04, .34, b + z + .04); },
    media(B, m, w, d) { const a = w / 2, b = d / 2; B(m.oak, -a, .12, -b, a, .5, b); B(m.dark, -.62, .62, -b + .1, .62, 1.36, -b + .14); B(m.dark, -.12, .5, -b + .06, .12, .62, -b + .2); },
    table(B, m, w) { const a = w / 2 - .48; B(m.oak, -a - .06, .7, -a, a + .06, .75, a); legs(B, m.oak, a, a, .7, .06); for (const [x, z, o] of [[-.0, -a - .28, 0], [0, a + .28, 2], [-a - .32, 0, 3], [a + .32, 0, 1]]) { B(m.dark, x - .2, .42, z - .2, x + .2, .46, z + .2); for (const i of [-.2, .17]) for (const k of [-.2, .17]) B(m.dark, x + i, 0, z + k, x + i + .03, .42, z + k + .03); if (o === 0) B(m.dark, x - .2, .46, z - .2, x + .2, .88, z - .17); if (o === 2) B(m.dark, x - .2, .46, z + .17, x + .2, .88, z + .2); if (o === 3) B(m.dark, x - .2, .46, z - .2, x - .17, .88, z + .2); if (o === 1) B(m.dark, x + .17, .46, z - .2, x + .2, .88, z + .2); } },
    shelf(B, m, w, d) { const a = w / 2, b = d / 2, r = rnd(31), k = [m.rug, m.fabric, m.blanket, m.linen, m.dark]; B(m.oak, -a, 0, -b, a, 1.9, -b + .02); for (const x of [-a, a - .03]) B(m.oak, x, 0, -b, x + .03, 1.9, b); for (let i = 0; i < 6; i++) { const y = i * .374; B(m.oak, -a, y, -b, a, y + .03, b); if (i < 5) for (let x = -a + .05; x < a - .12;) { const t = .03 + r() * .05; B(k[(r() * 5) | 0], x, y + .03, -b + .03, x + t - .004, y + .2 + r() * .1, b - .06); x += t + (r() > .85 ? .12 : 0); } } },
    counter(B, m, w, d) { const a = w / 2, b = d / 2; B(m.trim, -a, .08, -b, a, .88, b - .03); B(m.stone, -a, .88, -b, a, .92, b); const n = Math.round(w / .6); for (let i = 0; i < n; i++) { const q = w / n; B(m.white, -a + i * q + .01, .12, b - .03, -a + (i + 1) * q - .01, .85, b - .012); B(m.metal, -a + i * q + q * .3, .78, b - .012, -a + i * q + q * .7, .8, b + .008); } B(m.metal, -a + .35, .9, -b + .14, -a + .95, .925, b - .12); B(m.metal, -a + .62, .92, -b + .06, -a + .66, 1.2, -b + .1); B(m.metal, -a + .62, 1.17, -b + .06, -a + .66, 1.2, -b + .28); B(m.dark, a - .85, .92, -b + .07, a - .25, .93, b - .08); },
    fridge(B, m, w, d) { const a = w / 2, b = d / 2; B(m.fabric2, -a, .03, -b, a, 1.85, b - .04); B(m.white, -a, .06, b - .04, a, 1.15, b); B(m.white, -a, 1.17, b - .04, a, 1.85, b); B(m.metal, -a + .05, .7, b, -a + .08, 1.1, b + .035); B(m.metal, -a + .05, 1.22, b, -a + .08, 1.5, b + .035); },
    tub(B, m, w, d) { const a = w / 2, b = d / 2, t = .07; B(m.white, -a, 0, -b, a, .3, b); for (const z of [-b, b - t]) B(m.white, -a, .3, z, a, .56, z + t); for (const x of [-a, a - t]) B(m.white, x, .3, -b, x + t, .56, b); B(m.water, -a + t, .3, -b + t, a - t, .44, b - t); B(m.metal, -a + .02, .56, -.03, -a + .18, .68, .03); },
    toilet(B, m, w, d) { const a = .2, b = d / 2; B(m.white, -a, .38, -b, a, .8, -b + .18); B(m.white, -.13, 0, -b + .05, .13, .36, b - .14); B(m.white, -.19, .36, -b + .18, .19, .43, b); B(m.water, -.1, .425, -b + .28, .1, .435, b - .08); },
    basin(B, m, w, d) { const a = w / 2, b = d / 2; B(m.oak, -a + .03, .2, -b, a - .03, .78, b - .04); B(m.white, -a, .78, -b, a, .88, b); B(m.water, -a + .12, .875, -b + .12, a - .12, .885, b - .06); B(m.metal, -.02, .88, -b + .04, .02, 1.02, -b + .16); B(m.metal, -a + .05, 1.15, -b, a - .05, 1.85, -b + .02); },
    console(B, m, w, d) { const a = w / 2, b = d / 2; B(m.oak, -a, .72, -b, a, .76, b); legs(B, m.dark, a, b, .72, .04); B(m.rug, -a + .12, .76, -.07, -a + .26, 1.02, .07); B(m.oak, -a + .35, 1.1, -b, a - .1, 1.6, -b + .02); }
  };
  Object.assign(MAKE, {
    armchair(B, m, w, d) { const a = w / 2, b = d / 2; B(m.blanket, -a, .1, -b, a, .4, b); B(m.blanket, -a, .4, -b, a, .85, -b + .2); for (const x of [-a, a - .15]) B(m.blanket, x, .4, -b, x + .15, .6, b); B(m.fabric2, -a + .15, .4, -b + .2, a - .15, .5, b); legs(B, m.oak, a, b, .1, .05); },
    screen(B, m, w) { const a = w / 2; B(m.dark, -a, .55, -.06, a, 2.1, -.03); B(m.white, -a + .05, .6, -.03, a - .05, 2.05, -.02); B(m.dark, -a, .05, -.06, a, .22, .06); },
    longtable(B, m, w, d) { const a = w / 2, b = d / 2 - .5; B(m.oak, -a, .7, -b, a, .75, b); legs(B, m.oak, a, b, .7, .08); const n = Math.max(2, Math.round(w / .75)); for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const x = -a + (i + .5) * w / n, z = s * (b + .22); B(m.dark, x - .2, .42, z - .2, x + .2, .46, z + .2); for (const p of [-.2, .17]) for (const q of [-.2, .17]) B(m.dark, x + p, 0, z + q, x + p + .03, .42, z + q + .03); const k = s > 0 ? z + .17 : z - .2; B(m.dark, x - .2, .46, k, x + .2, .9, k + .03); } },
    lamp(B, m, w, d, C) { C(m.dark, 0, 0, 0, w * .35, .03); C(m.dark, 0, .03, 0, .015, 1.3); C(m.linen, 0, 1.28, 0, w * .48, 1.6, w * .34); },
    plant(B, m, w, d, C) { C(m.rug, 0, 0, 0, w * .26, .36, w * .34); C(m.bark, 0, .36, 0, .03, .75); for (const [x, y, z, r] of [[0, .95, 0, .46], [.1, .7, .08, .34], [-.1, .76, -.06, .34]]) { C(y > .9 ? m.leaf : m.leaf2, x * w, y - r * .5, z * w, r * w * .55, y + .02, r * w); C(y > .9 ? m.leaf : m.leaf2, x * w, y + .02, z * w, r * w, y + r * .75, r * w * .3); } },
    rug(B, m, w, d) { B(m.rug, -w / 2, 0, -d / 2, w / 2, .012, d / 2); B(m.fabric2, -w / 2 + .12, .012, -d / 2 + .12, w / 2 - .12, .016, d / 2 - .12); B(m.rug, -w / 2 + .18, .016, -d / 2 + .18, w / 2 - .18, .02, d / 2 - .18); },
    pool(B, m, w, d, C) { const a = w / 2, b = d / 2; B(m.oak, -a, .55, -b, a, .78, b); B(m.leaf, -a + .12, .78, -b + .12, a - .12, .8, b - .12); for (const z of [-b, b - .12]) B(m.oak, -a, .78, z, a, .85, z + .12); for (const x of [-a, a - .12]) B(m.oak, x, .78, -b, x + .12, .85, b); legs(B, m.oak, a - .1, b - .1, .55, .14); [[.5, 0, m.rug], [.58, .05, m.blanket], [.58, -.05, m.fabric], [.66, .1, m.dark], [.66, 0, m.rug], [.66, -.1, m.blanket], [-.6, 0, m.white]].forEach(([x, z, k]) => C(k, x, .8, z, .03, .855, .02)); },
    bar(B, m, w, d, C) { const a = w / 2, b = d / 2; B(m.oak, -a, 0, b - .75, a, 1.05, b - .4); B(m.dark, -a - .0, 1.05, b - .8, a, 1.1, b - .33); B(m.oak, -a, .9, -b, a, .94, -b + .2); B(m.oak, -a, .5, -b, a, .54, -b + .2); for (let i = 0; i < 8; i++) C([m.leaf, m.glass, m.rug, m.blanket][i % 4], -a + .15 + i * (w - .3) / 7, i % 2 ? .94 : .54, -b + .1, .035, (i % 2 ? .94 : .54) + .16, .015); for (let i = 0; i < 3; i++) { const x = -a + (i + .5) * w / 3; C(m.metal, x, 0, b - .17, .015, .7); C(m.rug, x, .7, b - .17, .16, .76); C(m.metal, x, 0, b - .17, .15, .02); } },
    piano(B, m, w, d) { const a = w / 2, b = d / 2; B(m.dark, -a, 0, -b, a, 1.25, -b + .32); B(m.dark, -a, .62, -b + .32, a, .72, -b + .62); B(m.white, -a + .06, .72, -b + .42, a - .06, .735, -b + .6); for (let i = 0; i < 22; i++) if (![2, 6].includes(i % 7)) B(m.dark, -a + .1 + i * (w - .2) / 22, .735, -b + .42, -a + .125 + i * (w - .2) / 22, .75, -b + .52); for (const x of [-a, a - .06]) B(m.dark, x, 0, -b + .55, x + .06, .62, -b + .61); B(m.dark, -.4, .42, b - .36, .4, .5, b); legs((k, ...p) => B(k, p[0], p[1], p[2] + b - .18, p[3], p[4], p[5] + b - .18), m.dark, .38, .16, .42, .04); },
    island(B, m, w, d, C) { const a = w / 2, b = d / 2; B(m.fabric, -a + .05, .06, -b, a - .05, .88, b - .65); B(m.stone, -a, .88, -b - .0, a, .92, b - .4); for (let i = 0; i < 3; i++) { const x = -a + (i + .5) * w / 3; C(m.metal, x, 0, b - .2, .15, .02); C(m.metal, x, .02, b - .2, .015, .62); C(m.oak, x, .62, b - .2, .17, .67); } },
    single(B, m, w, d) { MAKE.bed(B, m, w, d); },
    bunk(B, m, w, d) { const a = w / 2, b = d / 2; for (const y of [.25, 1.2]) { B(m.oak, -a, y, -b, a, y + .1, b); B(m.linen, -a + .05, y + .1, -b + .05, a - .05, y + .25, b - .05); B(y < 1 ? m.fabric : m.blanket, -a + .04, y + .12, -b + .6, a - .04, y + .28, b - .04); B(m.white, -a + .15, y + .25, -b + .1, a - .15, y + .35, -b + .45); } legs(B, m.oak, a, b, 1.75, .07); for (const x of [-a, a - .04]) B(m.oak, x, 1.55, -b, x + .04, 1.65, x < 0 ? b : .2); for (let i = 1; i < 6; i++) B(m.oak, a - .04, i * .27, b - .5, a, i * .27 + .04, b - .05); },
    crib(B, m, w, d) { const a = w / 2, b = d / 2; B(m.white, -a, .3, -b, a, .36, b); B(m.linen, -a + .04, .36, -b + .04, a - .04, .48, b - .04); legs(B, m.white, a, b, 1, .05); for (const z of [-b, b - .04]) { B(m.white, -a, .94, z, a, 1, z + .04); for (let i = 1; i < 14; i++) B(m.white, -a + i * w / 14 - .01, .36, z + .01, -a + i * w / 14 + .01, .94, z + .03); } for (const x of [-a, a - .04]) B(m.white, x, .3, -b, x + .04, 1, b); B(m.blanket, 0, .48, -b + .08, a - .08, .5, b - .08); },
    nightstand(B, m, w, d, C) { const a = w / 2, b = d / 2; B(m.oak, -a, .1, -b, a, .5, b); B(m.metal, -.06, .33, b, .06, .35, b + .02); legs(B, m.dark, a, b, .1, .04); C(m.dark, 0, .5, 0, .05, .52); C(m.dark, 0, .52, 0, .012, .66); C(m.linen, 0, .64, 0, .12, .85, .08); },
    dresser(B, m, w, d) { const a = w / 2, b = d / 2; B(m.oak, -a, .08, -b, a, .82, b - .02); B(m.oak, -a - .0, .82, -b, a, .85, b); for (let y = 0; y < 3; y++) for (const s of [0, 1]) { const x = -a + s * a; B(m.fabric2, x + .015, .11 + y * .235, b - .02, x + a - .015, .33 + y * .235, b); B(m.dark, x + a / 2 - .05, .21 + y * .235, b, x + a / 2 + .05, .23 + y * .235, b + .02); } legs(B, m.dark, a, b, .08, .05); },
    rail(B, m, w, d) { const a = w / 2, b = d / 2, k = [m.fabric, m.rug, m.fabric2, m.blanket, m.dark, m.linen]; B(m.oak, -a, 0, -b, a, .1, b); B(m.oak, -a, 1.95, -b, a, 2, b); for (const x of [-a, a - .03]) B(m.oak, x, 0, -b, x + .03, 2, b); B(m.metal, -a, 1.78, -.015, a, 1.81, .015); const n = Math.round(w / .075); for (let i = 1; i < n; i++) if (i % 9) B(k[(i * 7) % 6], -a + i * w / n - .02, .75 + (i * 5 % 4) * .12, -.2, -a + i * w / n + .02, 1.74, .2); for (let i = 0; i < Math.floor(w / .28); i++) B(k[(i * 5 + 1) % 6], -a + .07 + i * .28, .1, -.02, -a + .27 + i * .28, .2, .24); },
    toybox(B, m, w, d) { const a = w / 2, b = d / 2; B(m.fabric, -a, 0, -b, a, .4, b); B(m.blanket, -a - .0, .4, -b, a, .44, b); B(m.rug, -.25, .44, -.08, -.1, .5, .08); B(m.fabric2, .05, .44, -.06, .17, .5, .06); },
    shower(B, m, w, d, C) { const a = w / 2, b = d / 2; B(m.white, -a, 0, -b, a, .08, b); B(m.glass, -a, .08, b - .02, a, 2, b); B(m.glass, a - .02, .08, -b, a, 2, b); B(m.metal, a - .03, 0, b - .03, a, 2.03, b); B(m.metal, -a, 2, b - .03, a, 2.03, b); B(m.metal, -.015, 1, -b, .015, 2.1, -b + .03); B(m.metal, -.015, 2.07, -b, .015, 2.1, -b + .32); C(m.metal, 0, 2.04, -b + .32, .11, 2.07); C(m.metal, 0, .08, 0, .05, .085); },
    vanity(B, m, w, d) { const a = w / 2, b = d / 2; B(m.oak, -a, .2, -b, a, .78, b - .03); B(m.white, -a, .78, -b, a, .86, b); for (const s of [-1, 1]) { const x = s * a / 2; B(m.water, x - .2, .855, -b + .12, x + .2, .865, b - .06); B(m.metal, x - .015, .86, -b + .04, x + .015, 1.02, -b + .16); B(m.metal, x - a / 2 + .06, 1.15, -b, x + a / 2 - .06, 1.85, -b + .02); B(m.metal, x - .08, .6, b - .03, x + .08, .62, b - .01); } },
    workbench(B, m, w, d) { const a = w / 2, b = d / 2; B(m.oak, -a, .84, -b, a, .92, b); legs(B, m.oak, a, b, .84, .09); B(m.oak, -a + .05, .25, -b + .05, a - .05, .28, b - .05); B(m.fabric2, -a, 1, -b, a, 1.7, -b + .025); [[-.6, .4, m.rug], [-.35, .3, m.metal], [-.1, .42, m.dark], [.15, .28, m.metal], [.4, .36, m.blanket], [.65, .3, m.rug]].forEach(([x, h, k]) => B(k, x * w / 1.8 - .02, 1.6 - h, -b + .025, x * w / 1.8 + .02, 1.6, -b + .05)); B(m.metal, a - .4, .92, -.08, a - .18, 1.08, .12); B(m.rug, -a + .12, .28, -.15, -a + .55, .5, .12); },
    treadmill(B, m, w, d) { const a = w / 2, b = d / 2; B(m.dark, -a + .06, .05, -b + .1, a - .06, .18, b); B(m.rug, -a, .05, -b + .1, -a + .06, .2, b); B(m.rug, a - .06, .05, -b + .1, a, .2, b); for (const x of [-a, a - .05]) { B(m.metal, x, .1, -b + .2, x + .05, 1.2, -b + .27); B(m.metal, x, .95, -b + .27, x + .05, 1, -b + .75); } B(m.dark, -a, 1.12, -b + .16, a, 1.35, -b + .24); },
    weights(B, m, w, d, C, W) { const a = w / 2, b = d / 2; for (const x of [-a, a - .05]) B(m.metal, x, 0, -b, x + .05, .95, b); for (const y of [.25, .6, .88]) { B(m.metal, -a, y, -b + .06, a, y + .03, b - .06); const n = 4; for (let i = 0; i < n; i++) { const x = -a + (i + .5) * w / n, r = .05 + (1 - y) * .05; W(m.metal, x - .1, x + .1, y + .03 + r, 0, .015); for (const s of [-1, 1]) W(m.dark, x + s * .1 - .03, x + s * .1 + .03, y + .03 + r, 0, r); } } },
    bench(B, m, w, d, C, W) { const a = w / 2, b = d / 2; B(m.dark, -.14, .42, -b + .25, .14, .5, b); B(m.metal, -.03, 0, -b + .4, .03, .42, -b + .46); B(m.metal, -.2, 0, b - .2, .2, .42, b - .15); for (const x of [-.42, .38]) B(m.metal, x, 0, -b + .2, x + .04, 1, -b + .26); W(m.metal, -a, a, 1.03, -b + .23, .015); for (const s of [-1, 1]) W(m.dark, s * (a - .12) - .03, s * (a - .12) + .03, 1.03, -b + .23, .2); },
    mat(B, m, w, d) { B(m.fabric, -w / 2, 0, -d / 2, w / 2, .015, d / 2); },
    hallbench(B, m, w, d) { const a = w / 2, b = d / 2; B(m.oak, -a, .42, -b, a, .47, b); B(m.oak, -a, .12, -b, a, .15, b); for (const x of [-a, a - .04]) B(m.oak, x, 0, -b, x + .04, .42, b); B(m.oak, -a, 1.5, -b, a, 1.66, -b + .03); const k = [m.rug, 0, m.fabric, m.blanket, 0]; for (let i = 0; i < 5; i++) { const x = -a + (i + .5) * w / 5; B(m.metal, x - .01, 1.56, -b + .03, x + .01, 1.59, -b + .1); if (k[i]) B(k[i], x - .09, .75, -b + .04, x + .09, 1.54, -b + .13); } for (const x of [-a + .12, -a + .42, .1]) { B(m.dark, x, .15, -.1, x + .09, .23, .16); B(m.dark, x + .11, .15, -.1, x + .2, .23, .16); } },
    washer(B, m, w, d, C) { const a = w / 2, b = d / 2; B(m.white, -a, .02, -b, a, .87, b - .02); B(m.dark, -a + .05, .74, b - .02, a - .05, .83, b - .01); B(m.metal, -.2, .2, b - .02, .2, .6, b); B(m.dark, -.15, .25, b, .15, .55, b + .008); },
    dryer(B, m, w, d, C) { MAKE.washer(B, m, w, d, C); B(m.fabric2, -w / 2 + .08, .87, -.2, w / 2 - .08, 1.02, .15); },
    sink(B, m, w, d) { const a = w / 2, b = d / 2, t = .04; B(m.white, -a, .5, -b, a, .6, b); for (const z of [-b, b - t]) B(m.white, -a, .6, z, a, .88, z + t); for (const x of [-a, a - t]) B(m.white, x, .6, -b, x + t, .88, b); B(m.water, -a + t, .6, -b + t, a - t, .7, b - t); legs(B, m.metal, a, b, .5, .04); B(m.metal, -.015, .88, -b, .015, 1.15, -b + .03); B(m.metal, -.015, 1.12, -b, .015, 1.15, -b + .2); },
    heater(B, m, w, d, C) { C(m.white, 0, .08, 0, w * .44, 1.45); C(m.metal, 0, 0, 0, w * .4, .08); C(m.metal, 0, 1.45, 0, w * .4, 1.52, w * .2); for (const x of [-.12, .12]) C(m.blanket, x, 1.46, 0, .018, 1.7); B(m.dark, -.09, .3, w * .4, .09, .5, w * .46); },
    car(B, m, w, d, C, W) { const a = w / 2, b = d / 2; B(m.rug, -a, .28, -b, a, .82, b); B(m.dark, -a + .12, .82, -b * .62, a - .12, 1.36, b * .38); B(m.rug, -a + .14, 1.36, -b * .56, a - .14, 1.42, b * .3); for (const x of [-a + .04, a - .1]) for (const z of [-b * .3, b * .02]) B(m.rug, x + .03, .82, z, x + .05, 1.38, z + .07); B(m.metal, -a, .3, b, a, .42, b + .03); for (const s of [-1, 1]) { B(m.linen, s * a * .68 - .18, .58, b, s * a * .68 + .18, .7, b + .02); B(m.blanket, s * a * .72 - .16, .6, -b - .02, s * a * .72 + .16, .7, -b); for (const z of [-b * .62, b * .62]) { W(m.dark, s * a - .12, s * a + .1 * (s > 0 ? .2 : .2), .32, z, .32); W(m.metal, s * a - .14, s * a + .035, .32, z, .17); } } }
  });

  /* ---------- user-made pieces: lists of simple parts, some of which may be imported meshes ---------- */
  const SHAPES = { box: 'Box', cylinder: 'Cylinder', cone: 'Cone', ball: 'Ball', wedge: 'Wedge', poly: 'Mesh' }, unit = {}, shells = new Map(), bounds = new WeakMap();
  function shape(s) {
    if (unit[s]) return unit[s]; let g;
    if (s === 'cylinder') g = new THREE.CylinderGeometry(.5, .5, 1, 28); else if (s === 'cone') g = new THREE.ConeGeometry(.5, 1, 28); else if (s === 'ball') g = new THREE.SphereGeometry(.5, 24, 16);
    else if (s === 'wedge') { const p = new THREE.Shape([[-.5, -.5], [.5, -.5], [-.5, .5]].map(q => new THREE.Vector2(...q))); g = new THREE.ExtrudeGeometry(p, { depth: 1, bevelEnabled: false }); g.translate(0, 0, -.5); g.rotateY(-Math.PI / 2); }
    else g = new THREE.BoxGeometry(1, 1, 1);
    g = g.index ? g.toNonIndexed() : g; g.clearGroups(); g.shared = true; return unit[s] = g;
  }
  const skins = new WeakMap(); // polygon mesh -> geometry per colour, remembered until the mesh changes
  function skin(g, sm = 0, flat = false) {
    let m = skins.get(g); const key = sm + (flat ? 'f' : 's'); if (m && m[key]) return m[key]; let q = g, src = null; for (let i = 0; i < sm && q.f.length < 12000; i++) { const r = Poly.smooth(q, src); q = r.g; src = r.src; }
    const N = Poly.corners(q, flat), by = new Map(); const { t, of } = trisBy(q); t.forEach((c, i) => { const f = of[i], k = q.k[f] || ''; let b = by.get(k); if (!b) by.set(k, b = { p: [], n: [], f: [] }); for (const j of c) { b.p.push(...q.v[q.f[f][j]]); b.n.push(...N[f][j]); } b.f.push(src ? src[f] : f); });
    const out = [...by].map(([color, b]) => { const e = new THREE.BufferGeometry(); e.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); e.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3)); e.shared = true; return { color, geometry: e, faces: b.f }; }); if (!m) skins.set(g, m = {}); return m[key] = out;
  }
  const trisBy = g => { const t = [], of = []; g.f.forEach((f, i) => { const { t: e } = Poly.triangles(Poly.make(f.map(a => g.v[a]), [f.map((_, j) => j)])); for (const c of e) { t.push(c); of.push(i); } }); return { t, of }; };
  const forget = g => { const m = skins.get(g); if (m) for (const k in m) for (const q of m[k]) q.geometry.dispose(); skins.delete(g); };
  const FINISH = { matte: [.9, 0], satin: [.45, 0], fabric: [1, 0], metal: [.3, .8], glass: [.08, .1] }, paints = new Map();
  function paint(c, f, two) { const k = c + f + (two ? 2 : ''); if (!paints.has(k)) { const [roughness, metalness] = FINISH[f] || FINISH.matte; const m = new THREE.MeshStandardMaterial({ color: c, roughness, metalness, clippingPlanes: [clip], ...(two ? { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 } : {}), ...(f === 'glass' ? { transparent: true, opacity: .35, depthWrite: false } : {}) }); m.name = f === 'glass' ? 'glass' : 'paint ' + c; paints.set(k, m); } return paints.get(k); }
  function shell(id) { // imported mesh -> [{geometry, material}], shared by every copy
    if (shells.has(id)) return shells.get(id); const q = lib.meshes[id]; if (!q) return [];
    const out = q.groups.map((g, i) => {
      const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.BufferAttribute(g.pos, 3)); b.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(g.nor, v => v / 127), 3)); if (g.uv) b.setAttribute('uv', new THREE.BufferAttribute(g.uv, 2)); b.shared = true;
      const m = new THREE.MeshStandardMaterial({ color: g.color, roughness: g.rough, metalness: g.metal, side: THREE.DoubleSide, clippingPlanes: [clip], transparent: g.opacity < 1, opacity: g.opacity, alphaTest: g.map && g.cut ? .5 : 0 }); m.name = 'import ' + i;
      if (g.map) { const im = new Image(), t = new THREE.Texture(im); t.encoding = THREE.sRGBEncoding; t.flipY = !!g.flip; t.wrapS = t.wrapT = THREE.RepeatWrapping; im.onload = () => { t.needsUpdate = true; need = true; }; im.src = g.map; m.map = t; }
      return { geometry: b, material: m };
    }); shells.set(id, out); return out;
  }
  function part(p) { // -> Object3D whose position, rotation and scale are exactly the part's numbers
    const o = new THREE.Group(), add = (g, m) => { const q = new THREE.Mesh(g, m); q.castShadow = !m.transparent; q.receiveShadow = true; o.add(q); return q; };
    if (p.s === 'mesh') for (const q of shell(p.m)) add(q.geometry, q.material); else if (p.s === 'poly') for (const q of skin(p.g, p.sm, p.flat)) add(q.geometry, paint(q.color || p.c, p.f, true)).faces = q.faces; else add(shape(p.s), paint(p.c, p.f));
    pose(o, p); return o;
  }
  function pose(o, p) { o.position.set(...p.p); o.rotation.set(...p.r.map(a => a * RAD)); o.scale.set(...p.z); o.updateMatrixWorld(true); }
  function box(parts) { // exact bounds of a list of parts
    const b = new THREE.Box3(), v = new THREE.Vector3(); for (const p of parts) { const o = part(p); o.traverse(q => { if (!q.isMesh) return; const a = q.geometry.attributes.position, st = Math.max(1, a.count / 6000 | 0); for (let i = 0; i < a.count; i += st) b.expandByPoint(v.fromBufferAttribute(a, i).applyMatrix4(q.matrixWorld)); }); } return b;
  }
  const extent = pc => { let b = bounds.get(pc); if (!b) bounds.set(pc, b = box(pc.parts)); return b; };
  function spec(k) {
    if (Object.hasOwn(SPEC, k)) return SPEC[k]; const pc = lib.pieces[k]; if (!pc) return null; if (!pc.parts.length) return { key: k, name: pc.name, w: .1, d: .1, h: .1, front: 0, words: [] };
    const b = extent(pc), r = v => Math.max(.02, Math.round(v * 1000) / 1000), h = r(b.max.y - Math.max(0, b.min.y) ); return { key: k, name: pc.name, w: r(b.max.x - b.min.x), d: r(b.max.z - b.min.z), h: r(b.max.y), front: .35, tall: h > 1.3, flat: b.max.y < .03, words: [pc.name.toLowerCase()] };
  }
  /** one placed piece -> Group turned to face its way. it: {p, x, z, y, r, w, d, h} (h = height multiplier) */
  function item(it, cut = 99) {
    const q = spec(it.p); if (!q) return null; const g = new THREE.Group(); g.name = q.name; g.rotation.y = -it.r * RAD;
    if (lib.pieces[it.p] && !SPEC[it.p]) { const pc = lib.pieces[it.p]; if (!pc.parts.length) return g; const b = extent(pc), k = new THREE.Group(), s = new THREE.Group(); for (const p of pc.parts) k.add(part(p)); k.position.set(-(b.min.x + b.max.x) / 2, 0, -(b.min.z + b.max.z) / 2); s.add(k); s.scale.set(it.w / q.w, it.h || 1, it.d / q.d); g.add(s); return g; }
    const G = new House.Mesher(), hs = it.h || 1, top = (cut - (it.y || 0)) / hs - .01, T = (p, n) => n ? p : [p[0], p[1] * hs, p[2]];
    const B = (m, x0, y0, z0, x1, y1, z1) => { if (y0 < top) G.box(m, x0, y0, z0, x1, Math.min(y1, top), z1, T); };
    const disc = (m, at, r0, r1, n = 14) => { // at(u, t): t 0/1 = ends
      const P = (i, t) => { const a = i / n * 2 * Math.PI, r = t ? r1 : r0; return at(Math.cos(a) * r, Math.sin(a) * r, t); }, c0 = at(0, 0, 0), c1 = at(0, 0, 1), ax = [c1[0] - c0[0], c1[1] - c0[1], c1[2] - c0[2]], l = Math.hypot(...ax) || 1, u = ax.map(v => v / l), un = u.map(v => -v), z = [0, 0];
      for (let i = 0; i < n; i++) { const a = P(i, 0), b = P(i + 1, 0), c = P(i + 1, 1), d = P(i, 1), k = at(Math.cos((i + .5) / n * 2 * Math.PI), Math.sin((i + .5) / n * 2 * Math.PI), 0).map((v, j) => v - c0[j]); G.quad(m, a, b, c, d, k, z, z, z, z); G.tri(m, c0, a, b, un, z, z, z); G.tri(m, c1, d, c, u, z, z, z); }
    };
    const C = (m, x, y0, z, r0, y1, r1 = r0) => { if (y0 < top) disc(m, (a, b, t) => [x + a, (t ? Math.min(y1, top) : y0) * hs, z + b], r0, r1); };
    const W = (m, x0, x1, y, z, r) => { if (y < top) disc(m, (a, b, t) => [t ? x1 : x0, (y + a) * hs, z + b], r, r, 18); };
    MAKE[it.p](B, House.materials(), it.w, it.d, C, W); g.add(G.group()); return g;
  }
  /** turn a built-in piece into editable parts */
  function toParts(k, w, d) {
    const out = [], col = m => ({ c: '#' + m.color.getHexString(), f: m.name === 'glass' ? 'glass' : m.name === 'metal' ? 'metal' : 'matte' }), n = v => Math.round(v * 1000) / 1000;
    const B = (m, a, b, c, x, y, z) => out.push({ s: 'box', p: [n((a + x) / 2), n((b + y) / 2), n((c + z) / 2)], r: [0, 0, 0], z: [x - a, y - b, z - c].map(v => Math.max(.002, n(v))), ...col(m) });
    const C = (m, x, a, z, r0, b, r1 = r0) => out.push({ s: 'cylinder', p: [n(x), n((a + b) / 2), n(z)], r: [0, 0, 0], z: [n(r0 + r1), n(b - a), n(r0 + r1)], ...col(m) });
    const W = (m, a, b, y, z, r) => out.push({ s: 'cylinder', p: [n((a + b) / 2), n(y), n(z)], r: [0, 0, 90], z: [2 * r, n(b - a), 2 * r], ...col(m) });
    MAKE[k](B, House.materials(), w || SPEC[k].w, d || SPEC[k].d, C, W); return out;
  }

  /* ---------- placement ----------
     1. Each door keeps a clear zone in front of it.
     2. Each piece, biggest first, tries every spot and all four directions with its back flat on a wall.
     3. Spots that overlap, block a door or lack room in front are thrown out; the rest are scored. */
  const room = k => (Object.hasOwn(ROOMS, k) && ROOMS[k]) || lib.presets[k] || ROOMS.custom;
  const half = it => { const c = Math.abs(Math.cos(it.r * RAD)), s = Math.abs(Math.sin(it.r * RAD)); return [(it.w * c + it.d * s) / 2, (it.w * s + it.d * c) / 2]; };
  const MG = 5;
  function ctx(L, r) {
    if (r.ctx && r.ctx.ppm === L.ppm) return r.ctx; const { ppm } = L, ox = r.x0 - MG, oy = r.y0 - MG, w = r.x1 - r.x0 + 2 * MG, h = r.y1 - r.y0 + 2 * MG, inR = new Uint8Array(w * h), wall = new Uint8Array(w * h), win = new Uint8Array(w * h), door = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const X = x + ox, Y = y + oy; if (X < 0 || Y < 0 || X >= L.w || Y >= L.h) continue; const i = Y * L.w + X; if (L.R.L[i] === r.id) inR[y * w + x] = 1; if (L.walls[i]) wall[y * w + x] = 1; }
    for (const q of L.openings) {
      const o = { x0: q.x0 - ox, x1: q.x1 - ox, y0: q.y0 - oy, y1: q.y1 - oy }; if (q.type === 'window') { V.rect(win, w, h, o, 1); continue; }
      const d = Math.round((q.type === 'door' ? .85 : .6) * ppm); V.rect(door, w, h, q.h ? { ...o, y0: o.y0 - d, y1: o.y1 + d } : { ...o, x0: o.x0 - d, x1: o.x1 + d }, 1);
    }
    return r.ctx = { ppm, w, h, room: V.integral(inR, w, h), clear: V.integral(inR, w, h, (v, i) => v && !door[i]), wall: V.integral(wall, w, h), win: V.integral(win, w, h), W: (r.x1 - r.x0) / ppm, D: (r.y1 - r.y0) / ppm, cx: (r.cx - r.x0) / ppm, cz: (r.cy - r.y0) / ppm };
  }
  const px = (c, it, e = 0) => { const [a, b] = half(it), k = c.ppm; return [Math.round((it.x - a) * k) + MG + e, Math.round((it.z - b) * k) + MG + e, Math.round((it.x + a) * k) + MG - e, Math.round((it.z + b) * k) + MG - e]; };
  const area = q => Math.max(0, q[2] - q[0]) * Math.max(0, q[3] - q[1]), hit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  const solid = it => { const s = spec(it.p); return s && !s.flat && (it.y || 0) < .4; };

  function seek(c, kind, placed, relaxed) {
    const s = spec(kind); if (!s) return null; const k = c.ppm, step = Math.max(2, Math.round(.06 * k)), rects = placed.filter(p => p.solid);
    for (const W of s.alt || [s.w]) {
      const D = kind === 'table' ? W : s.d, pw = Math.round(W * k), pd = Math.round(D * k), pf = relaxed ? 0 : Math.round(s.front * k); let best = null;
      for (let o = 0; o < 4; o++) { // which side the back is on: 0 top, 1 right, 2 bottom, 3 left
        if (s.mid && o > 1) break; const bw = o % 2 ? pd : pw, bh = o % 2 ? pw : pd, sx = s.mid || !(o % 2) ? step : 1, sy = s.mid || o % 2 ? step : 1;
        for (let y = MG; y + bh <= c.h - MG; y += sy) for (let x = MG; x + bw <= c.w - MG; x += sx) {
          const q = [x, y, x + bw, y + bh], cx = (x + bw / 2 - MG) / k, cz = (y + bh / 2 - MG) / k; let v = 0, fr = null;
          if (s.mid) { if ((s.flat ? c.room : c.clear)(...q) !== bw * bh) continue; v = -Math.hypot(cx - c.cx, cz - c.cz) - .05 * o; if (kind === 'car') v += o ? 0 : .05; }
          else {
            const back = o === 0 ? [x, y - 3, x + bw, y] : o === 1 ? [x + bw, y, x + bw + 3, y + bh] : o === 2 ? [x, y + bh, x + bw, y + bh + 3] : [x - 3, y, x, y + bh], ba = area(back), g = c.win(...back) / ba;
            if (c.wall(...back) / ba + g < .86 || c.clear(...q) !== bw * bh) continue;
            fr = o === 0 ? [x, y + bh, x + bw, y + bh + pf] : o === 1 ? [x - pf, y, x, y + bh] : o === 2 ? [x, y - pf, x + bw, y] : [x + bw, y, x + bw + pf, y + bh];
            if (pf && c.room(...fr) < .97 * area(fr)) continue;
            v = -(s.tall ? 4 : kind === 'counter' ? -.5 : .6) * g; const e = (o % 2 ? Math.min(y - MG, c.h - MG - y - bh) : Math.min(x - MG, c.w - MG - x - bw)) / k;
            v += s.centre ? Math.min(e, 1.2) * .5 : -Math.min(e, 2) * (s.corner ? 1.2 : .5);
          }
          if (!s.flat && rects.some(p => hit(q, p.q) || (!relaxed && ((p.f && hit(q, p.f)) || (pf && fr && hit(fr, p.q)))))) continue;
          for (const p of placed) {
            const d = Math.hypot(cx - p.it.x, cz - p.it.z);
            if (s.face && s.face.split(' ').includes(p.it.p)) v += (p.o === (o + 2) % 4 ? 4 - 2 * Math.abs(o % 2 ? cz - p.it.z : cx - p.it.x) : 0) - Math.abs(d - 3) * .4;
            else if (s.near && s.near.split(' ').includes(p.it.p)) v += (p.o === o ? .6 : 0) - d * .8; else v += Math.min(d, 3) * (s.mid ? .5 : .15);
          }
          if (!best || v > best.v) best = { v, o, q, f: pf ? fr : null, it: { p: kind, x: cx, z: cz, y: 0, r: o * 90, w: W, d: D, h: 1 } };
        }
      }
      if (best) { best.solid = !s.flat; return best; }
    }
    return null;
  }
  // move a saved preset into a room of another size: keep each piece's distance to its nearest walls, then slide to the closest legal spot
  function refit(c, pr, i, placed) {
    const a = pr.items[i], s = spec(a.p); if (!s) return null; const it = { ...a }, [hx, hz] = half(it), same = Math.abs(pr.size[0] - c.W) < .02 * c.W + .03 && Math.abs(pr.size[1] - c.D) < .02 * c.D + .03;
    const map = (x, e, s0, s1) => { const l = x - e, r = s0 - x - e; return same ? x + (r < l ? s1 - s0 : 0) : Math.abs(l - r) < .15 * s0 ? s1 / 2 + x - s0 / 2 : l < r ? x : s1 - (s0 - x); };
    it.x = map(a.x, hx, pr.size[0], c.W); it.z = map(a.z, hz, pr.size[1], c.D); const sol = solid(it), mates = placed.filter(p => p.solid && !(p.i >= 0 && overlap(a, pr.items[p.i])));
    if (same && a.over) return { it, i, q: px(c, it), solid: sol };
    const ok = q => { const n = area(q); return n > 0 && (sol ? c.clear : c.room)(...q) >= n && !(sol && mates.some(p => hit(q, p.q))); };
    const hug = [a.x - hx, pr.size[0] - a.x - hx, a.z - hz, pr.size[1] - a.z - hz].some(v => v < .12), q0 = px(c, it, 1); if (ok(q0)) return { it, i, q: q0, solid: sol };
    const bw = q0[2] - q0[0], bh = q0[3] - q0[1]; let best = null;
    for (let y = MG; y + bh <= c.h - MG + 1; y += 2) for (let x = MG; x + bw <= c.w - MG + 1; x += 2) {
      let v = Math.hypot(x - q0[0], y - q0[1]) / c.ppm; if (best && v >= best.v) continue; const q = [x, y, x + bw, y + bh]; if (!ok(q)) continue;
      if (hug && Math.max(c.wall(x - 4, y, x, y + bh) / (4 * bh), c.wall(x + bw, y, x + bw + 4, y + bh) / (4 * bh), c.wall(x, y - 4, x + bw, y) / (4 * bw), c.wall(x, y + bh, x + bw, y + bh + 4) / (4 * bw)) < .4) v += 3;
      if (!best || v < best.v) best = { v, q };
    }
    if (!best) return null; it.x += (best.q[0] - q0[0]) / c.ppm; it.z += (best.q[1] - q0[1]) / c.ppm; return { it, i, q: best.q, solid: sol };
  }
  function overlap(a, b) { const [p, q] = half(a), [u, v] = half(b); return Math.abs(a.x - b.x) < p + u - .02 && Math.abs(a.z - b.z) < q + v - .02; }

  /** -> {items, missed} for a room, honouring hand edits, its preset and any described extras */
  function arrange(L, r) {
    const sd = r.seed || {}; if (sd.layout) return { items: sd.layout, missed: [] };
    const key = JSON.stringify([r.type, sd.add, sd.drop, lib.rev, L.ppm]); if (r.set && r.set.key === key) return r.set;
    const c = ctx(L, r), def = room(r.type), placed = [], missed = [], drop = (sd.drop || []).slice(), gone = k => drop.includes(k);
    if (def.size) def.items.forEach((a, i) => { if (gone(a.p)) return; const p = refit(c, def, i, placed); if (p) placed.push(p); else if (spec(a.p)) missed.push(spec(a.p).name); });
    const list = (def.size ? [] : def.items.filter(k => !gone(k.split(':')[0])).filter(k => r.area > (+k.split(':')[1] || 0)).map(k => [k.split(':')[0], 0])).concat((sd.add || []).map(k => [k, 1]));
    for (const [k] of list) { const p = seek(c, k, placed) || seek(c, k, placed, true); if (p) placed.push(p); else if (spec(k)) missed.push(spec(k).name); }
    return r.set = { key, items: placed.map(p => p.it), missed };
  }
  function add(L, r, items, kind) { // one more piece among hand-placed ones
    const c = ctx(L, r), placed = items.map(it => ({ it, q: px(c, it), o: Math.round(it.r / 90) & 3, solid: solid(it) })), p = seek(c, kind, placed) || seek(c, kind, placed, true), s = spec(kind);
    return p ? p.it : { p: kind, x: c.cx, z: c.cz, y: 0, r: 0, w: s.w, d: s.d, h: 1 };
  }
  function check(L, r, items, i) {
    const c = ctx(L, r), it = items[i], q = px(c, it, 2), n = area(q); if (c.room(...q) < n * .995) return 'Goes through a wall'; if (!solid(it)) return '';
    if (c.clear(...q) < n * .98) return 'Blocks a door'; const j = items.findIndex((b, k) => k !== i && solid(b) && overlap(it, b)); return j < 0 ? '' : 'Overlaps ' + spec(items[j].p).name.toLowerCase();
  }

  /* ---------- "half bath with a plant, no mirror" -> preset plus changes ---------- */
  const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, couple: 2, pair: 2 };
  function describe(text) {
    let t = ' ' + String(text).toLowerCase().replace(/'/g, '’').replace(/[^\w’/\- ]+/g, ' , ').replace(/\s+/g, ' ') + ' '; const esc = s => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    const find = (defs) => { const all = []; for (const d of defs) for (const w of d.words) if (w) all.push([w, d.key]); return all.sort((a, b) => b[0].length - a[0].length); };
    const mine = Object.values(lib.presets).map(p => ({ key: p.id, words: [p.name.toLowerCase().replace(/'/g, '’')] })); let type = null;
    const head = t.split(/ with | without | plus | but | no | , /)[0] + ' '; // the room is named before its contents
    for (const src of [head, t]) { for (const [w, k] of find(mine).concat(find(Object.values(ROOMS)))) { if (src.includes(' ' + w + ' ')) { type = k; t = t.replace(' ' + w + ' ', ' , '); break; } } if (type) break; }
    const add = [], drop = [];
    for (const [w, k] of find(Object.keys(lib.pieces).map(spec).filter(Boolean)).concat(find(Object.values(SPEC)))) {
      const re = new RegExp('(\\S+ )?(\\S+ )?' + '(?<= )' + esc(w) + '(?:s|es)? '); let m;
      while ((m = re.exec(t))) {
        const pre = ((m[1] || '') + (m[2] || '')).trim().split(' '), neg = /\b(no|without|minus|remove|not)\b/.test(t.slice(Math.max(0, m.index - 12), m.index) + ' ' + pre.join(' ')), last = pre[pre.length - 1], n = Math.min(6, NUM[last] || NUM[pre[0]] || +last || 1);
        if (neg) drop.push(k); else for (let i = 0; i < n; i++) add.push(k); t = t.slice(0, m.index) + (neg ? ' no , ' : ' , ') + t.slice(m.index + m[0].length); if (t[0] !== ' ') t = ' ' + t;
      }
    }
    if (type && !lib.presets[type]) for (const k of ROOMS[type].items.map(k => k.split(':')[0])) { const i = add.indexOf(k); if (i >= 0 && add.filter(a => a === k).length === 1) add.splice(i, 1); } // already part of the preset
    return { type, add, drop };
  }

  /* ---------- library as JSON ---------- */
  const b64 = a => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
  const un64 = (s, T) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new T(u.buffer, 0, u.length / T.BYTES_PER_ELEMENT | 0); };
  const dump = () => ({ pieces: Object.values(lib.pieces), presets: Object.values(lib.presets), meshes: Object.entries(lib.meshes).map(([id, m]) => ({ id, groups: m.groups.map(g => ({ ...g, pos: b64(g.pos), nor: b64(g.nor), uv: g.uv ? b64(g.uv) : null })) })) });
  const okId = s => typeof s === 'string' && /^u-[\w-]{1,40}$/.test(s), num = (v, d = 0) => Number.isFinite(+v) ? V.clamp(+v, -1e3, 1e3) : d, hex = c => /^#[0-9a-f]{6}$/i.test(c) ? c : '#cccccc', tri = (a, d) => [0, 1, 2].map(i => num(a && a[i], d)), title = s => String(s || 'Untitled').slice(0, 60);
  const cleanMesh = g => { if (!g || !Array.isArray(g.v) || !Array.isArray(g.f) || g.v.length > 60000 || g.f.length > 40000) return null; const n = g.v.length, f = [], k = []; g.f.forEach((q, i) => { if (Array.isArray(q) && q.length > 2 && q.length < 1000 && q.every(a => Number.isInteger(a) && a >= 0 && a < n)) { f.push(q.slice()); k.push(g.k && g.k[i] ? hex(g.k[i]) : null); } }); return f.length ? Poly.make(g.v.map(p => tri(p, 0)), f, k) : null; };
  const cleanShape = a => { const p = (Array.isArray(a) ? a : []).slice(0, 400).map(q => ({ x: num(q && q.x), y: num(q && q.y), r: Math.max(0, num(q && q.r)) })); return p.length > 2 ? p : null; };
  const cleanParts = a => (Array.isArray(a) ? a : []).slice(0, 600).filter(p => p && (p.s === 'mesh' ? okId(p.m) : p.s === 'poly' ? cleanMesh(p.g) : SHAPES[p.s])).map(p => ({ s: p.s, ...(p.s === 'mesh' ? { m: p.m } : { c: hex(p.c), f: FINISH[p.f] ? p.f : 'matte' }), ...(p.s === 'poly' ? { g: cleanMesh(p.g), sm: V.clamp(num(p.sm) | 0, 0, 3), flat: !!p.flat, ...(p.o && cleanShape(p.o.pts) || (p.o && Array.isArray(p.o.pts) && p.o.pts.length === 2) ? { o: { kind: ['solid', 'spin', 'pipe'].includes(p.o.kind) ? p.o.kind : 'solid', closed: !!p.o.closed, amount: num(p.o.amount, .05), pts: p.o.pts.slice(0, 400).map(q => ({ x: num(q.x), y: num(q.y), r: Math.max(0, num(q.r)) })) } } : {}) } : {}), p: tri(p.p, 0), r: tri(p.r, 0), z: tri(p.z, 1).map(v => Math.max(.001, Math.abs(v))) }));
  const cleanItems = a => (Array.isArray(a) ? a : []).slice(0, 300).filter(i => i && (Object.hasOwn(SPEC, i.p) || okId(i.p))).map(i => ({ p: i.p, x: num(i.x), z: num(i.z), y: num(i.y), r: num(i.r), w: Math.max(.02, num(i.w, 1)), d: Math.max(.02, num(i.d, 1)), h: V.clamp(num(i.h, 1), .05, 20), ...(i.over ? { over: true } : {}) }));
  const FLOORS = { wood: 'Wood', tile: 'Tile', carpet: 'Carpet', concrete: 'Concrete', rubber: 'Rubber' };
  function load(d) { // adds to the library; same ids are replaced
    if (!d) return; for (const m of d.meshes || []) if (okId(m.id) && Array.isArray(m.groups)) { lib.meshes[m.id] = { groups: m.groups.map(g => ({ pos: typeof g.pos === 'string' ? un64(g.pos, Float32Array) : g.pos, nor: typeof g.nor === 'string' ? un64(g.nor, Int8Array) : g.nor, uv: typeof g.uv === 'string' ? un64(g.uv, Float32Array) : g.uv || null, color: hex(g.color), rough: V.clamp(num(g.rough, .8), 0, 1), metal: V.clamp(num(g.metal), 0, 1), opacity: V.clamp(num(g.opacity, 1), .05, 1), map: /^data:image\/(png|jpeg|webp);/.test(g.map) ? g.map : null, flip: !!g.flip, cut: !!g.cut })) }; shells.delete(m.id); }
    for (const p of d.pieces || []) if (p && okId(p.id)) lib.pieces[p.id] = { id: p.id, name: title(p.name), parts: cleanParts(p.parts) };
    for (const p of d.presets || []) if (p && okId(p.id)) setPreset({ id: p.id, name: title(p.name), floor: FLOORS[p.floor] ? p.floor : 'wood', size: [Math.max(.5, num(p.size && p.size[0], 4)), Math.max(.5, num(p.size && p.size[1], 4))], items: cleanItems(p.items), shape: cleanShape(p.shape) });
    lib.rev++;
  }
  const setPreset = p => { lib.presets[p.id] = { id: p.id, name: p.name, floor: p.floor, size: p.size, shape: p.shape || null, items: p.items, key: p.id, tint: [196, 60, 110], group: 'Yours' }; lib.rev++; };
  const newId = () => 'u-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  return { lib, clip, ROOMS, GROUPS, SPEC, SHAPES, FINISH, FLOORS, room, spec, item, part, pose, box, toParts, arrange, add, check, half, describe, dump, load, setPreset, newId, cleanItems, cleanParts, cleanShape, skin, forget, ctx };
})();
