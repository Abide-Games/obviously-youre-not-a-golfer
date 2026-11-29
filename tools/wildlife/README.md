# Wildlife build

Packs the animals for `js/animals.js` (the deer, stag, fox and the wolf that plays the coyote).

- Source: Quaternius "Ultimate Animated Animals" (CC0 1.0), the glTF files `Deer.gltf`, `Stag.gltf`, `Fox.gltf`, `Wolf.gltf`.
- Run: `node build.mjs <folder with the four .gltf files> ../../js/animals.js`. No packages needed.
- What it keeps: the mesh (vertices welded, colours as a small palette), the bones that move vertices, the bind matrices, and three clips each, resampled: Idle, Eating and Gallop. The stag's antlers are a separate rigid mesh in the source; they are joined to the head bone.
- The birds are not models: `js/wildlife.js` builds them from simple shapes.
