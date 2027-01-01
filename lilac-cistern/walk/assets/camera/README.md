# Digital Camera — CC0 asset

- **Source:** [tevy.dev · Digital Camera](https://tevy.dev/models/digital-camera)
- **Author / rights holder:** tevy.dev (`https://tevy.dev`)
- **License:** [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/) — public domain dedication, no attribution required. Credit is kept here voluntarily.
- **Version:** v1 (2026-11-07)
- **Downloaded LOD:** LOD0 — `https://tevy.dev/models/digital-camera/v1/lod0.glb` — 2026-12-31
- **Description on the source page:** interchangeable-lens digital camera with standard zoom lens and a blank rear display; dark-grey body, pebbled grip.

## Files

| File | Purpose | Notes |
|---|---|---|
| [`digital_camera_opt.glb`](digital_camera_opt.glb) | Runtime viewmodel asset | 692,876 B; 10,274 tris; 3 meshes; 3 × 1024² PNG maps; no meshopt/KTX2 extensions |
| [`source/tevy_digital_camera_v1_lod0.glb`](source/tevy_digital_camera_v1_lod0.glb) | Unmodified source LOD0 | 924,952 B; 12,290 tris; meshopt + KTX2/Basis + quantization extensions; 3 LODs on the source site (12,290 / 8,046 / 1,734 tris) |
| [`source/tevy_digital_camera_v1_preview.webp`](source/tevy_digital_camera_v1_preview.webp) | Source preview thumbnail | 1024², download from the source page |

SHA-256 of the source LOD0: `B9E12A974EC92EC443F7CB42F1C6AE35ABC3F593755B94E7D765631B08CCC9C5`
SHA-256 of the optimized GLB: `5A2E3CA35CBE182D275BECF811D42DA0821066176DE26ACCD0F1F6C2CF068441`

## Optimizations made for LILAC CISTERN M2

1. **Meshopt / KTX2 decoded offline** with `gltf-transform copy` (geometry) and Three.js `KTX2Loader` in headless Edge (textures → PNG), so the game does not ship Basis/meshopt decoders.
2. **Textures downscaled 2048 → 1024 × 1024** with Pillow (RGB PNG for color, normal, and ORM). These are embedded in the optimized GLB.
3. **Loose strap removed:** the `strap` mesh was 2,016 tris (1,030 vertices) and wraps behind the neck/hand area; it sits out of the raised-camera view and introduces a large loop behind the body. Removed in Blender 5.3.1.
   - `GEO_Cam_Body` (formerly `Mesh_3`): 8,016 tris
   - `GEO_Cam_Lens` (formerly `lens_barrel`): 2,248 tris
   - `GEO_Cam_Screen` (formerly `camera_screen`): 10 tris
   - **Total: 10,274 tris / 3 meshes** (source 12,290 → −2,016)
4. **Hierarchy names clarified** to `GEO_Cam_Body`, `GEO_Cam_Lens`, `GEO_Cam_Screen`; the lens group is retained.
5. **No fake brand:** this is a generic camera; no real manufacturer logo or text is present. No inpainting was required.
6. The screen primitive had no UV coordinates. The game adds a 0..1 UV from the screen's local bounds at load time; the optimized geometry file itself is left unchanged.

The source's normal map is still connected (`normalTexture` → image 0 → texture 0) in the optimized GLB.

Result: **10,274 tris and 3 × 1024² maps**, **692,876 B** versus the source LOD0's **12,290 tris / 3 × 2048 KTX2**, **924,952 B** (about 75.0% of source size). No hands or other custom geometry were added.
