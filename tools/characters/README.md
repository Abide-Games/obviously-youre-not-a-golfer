# Character build

Builds `js/models.js`: the golfers' and spectators' models and the swing and putt clips. Not needed to play or to edit the game; only to rebuild the models.

## Sources (not in this repository)

- **Quaternius Universal Base Characters, Standard** (CC0 1.0), from https://quaternius.com/packs/universalbasecharacters.html: the two `Superhero_*_FullBody` glTF files with their `.bin` files, the hair styles rigged to the head bone (glTF), and the two Light skin textures (`T_Superhero_Male_Ligh.png`, `T_Superhero_Female_Light_BaseColor.png`).
- **CMU Graphics Lab Motion Capture Database**, subject 64 (golf), as BVH with a T-pose first frame (the cgspeed "Motionbuilder-friendly" conversion, for example from https://github.com/una-dinosauria/cmu-mocap, folder `data/064`). `64_01` is the swing used, `64_11` the putt.

## Run

Node 20 or later, in this folder:

```
npm install sharp meshoptimizer
node build.mjs <base characters folder> <rigged hair folder> ../../js/models.js <folder with 64_01.bvh and 64_11.bvh> <textures folder>
```

## What it does

- `build.mjs`: dresses the bare base bodies. Shirt, trousers or shorts, socks, glove and cap are shells grown from the body's own surface (smoothed, pushed outwards, with clean edges and a collar); shoes and the cap's peak are modelled in code; the body under the clothes is removed. It also makes the low-detail copies used for spectators and packs everything (int16 positions, int8 normals, uint8 skin weights) into `models.js`.
- `retarget.mjs`: retargets the capture to the Quaternius skeleton. The body follows the capture; legs and arms are re-solved so the feet stay planted and the wrists keep their place; the club (not in the capture) is kept on the swing plane with a wrist hinge, and both hands are placed on its grip.
- `gltf.mjs`, `bvh.mjs`: small readers for the two file formats.

The levers are the `CFG` table at the bottom of `build.mjs` (sleeve length, collar line, trouser shape, cap line, hair styles, which capture files) and the hinge figures passed to `retarget()`.
