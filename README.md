# Planlift

Turns a floor plan image into a furnished 3D house, in the browser, with ordinary algorithms: no AI model, no server.

**Use it at https://aaryanbindage.github.io/planlift/**, or open `dist/planlift.html` on your computer. Everything except the web font is inside that one file.

## How it works

| Step | Method | File |
|---|---|---|
| Ink from paper | Otsu threshold, automatic inversion | `src/vision.js` |
| Wall weight | Histogram of run lengths, separating inner and outer walls from thin lines | `src/vision.js` |
| Walls | Morphological opening; two-line walls are filled first | `src/vision.js` |
| Doors and windows | Wall-thick gaps, then a quarter-circle fit (door) or lines across the gap (window) | `src/vision.js` |
| Rooms | Flood fill once the openings are sealed | `src/vision.js` |
| Outlines | Contour tracing, Douglas-Peucker, squaring up | `src/vision.js` |
| Walls in 3D | Three stacked slices (sill, door head, ceiling), so openings need no boolean cuts | `src/build3d.js` |
| Roof | Height = pitch x distance to the eave; Chebyshev distance gives the straight-skeleton hip roof for right-angled plans | `src/build3d.js` |
| Room types | Guessed from size and shape, picked from a list, or described in words (keyword matching) | `src/furniture.js` |
| Furniture | Every wall position and direction is tried; spots that overlap, block a door or lack room in front are rejected and the rest scored | `src/furniture.js` |
| Room outlines | Drawn corners become a mitred wall ring; rounded corners are arcs | `src/sketch.js`, `src/app.js` |
| 3D modeller | Polygon mesh editing (extrude, inset, loop cut, bevel, bridge, mirror, Catmull-Clark smoothing), BSP-tree booleans, outlines given depth, spun or swept | `src/mesh.js`, `src/studio.js` |
| Custom rooms | Arrange, model from shapes, import GLB, glTF, OBJ or STL, save as a preset that refits to other rooms | `src/studio.js` |

## Limits

- Scale is estimated from door widths (within 7% on the samples). Set the building width for a true scale.
- Doors and windows are found in horizontal and vertical walls only. Angled walls are built, but without openings.
- Room names are guessed from size and shape; the lettering on the plan is not read.
- Imported models must be uncompressed (no Draco, Meshopt or KTX2), with textures inside the file, and under 400,000 triangles.
- Straighten rotated scans first. PDFs need converting to an image.

## Build and test

    node build.js
    node test/mesh.js
    PW=/path/to/playwright-core node test/browser.js [screenshot folder]

MIT. Includes three.js r147 (MIT, `vendor/three-LICENSE`).
