# AXIOM HealthAI 2.3 — Anatomy Atlas

Base: AXIOM HealthAI 2.2 Reference Anatomy. No backend, dependency or database migration changes.

## Start with your existing assets

Extract the project in a new directory. Copy the original private `backend/.env` and any medical document storage from your working project, preserving the existing database and encryption configuration. Install dependencies (`npm install`, `npm run install:locked`).

If you have installed 2.2 anatomy assets, copy the `*.bin` files and `manifest.json` from the old `frontend/public/anatomy/` into the new project's directory of the same name. Old assets remain supported without modification. The viewer shows group-level selection until the part index is generated.

For individual mesh selection, use the two original BodyParts3D source files you already downloaded. Copy them into the new project root (or supply their absolute paths), then run:

```powershell
npm run anatomy:setup -- "./partof_BP3D_4.0_obj_99.zip" "./partof_element_parts.txt"
```

The installer uses local files; it does not download them again. It regenerates compatible `.bin` files and writes optional per-mesh ranges, bounds and conservative labels into the manifest. It assigns a source ID label when a unique label cannot be determined; do not interpret every mesh as a separate clinically named organ. Stop Vite before rebuilding assets. Run `npm run dev` and open `/patient/anatomy` > Reference 3D. Select a body system and tap/click a structure or use **Explore structures** to search, select and isolate it. Click **Clear selection** to return to the group view. Camera presets reset orientation; rendering quality and surface style are independent controls.

## Changes

- Revised smooth material shading, key/fill/rim lighting and illustrative anatomy palette; optional neutral atlas style. No photographic textures or clinical accuracy claims.
- Shape deformation for heart and lungs, reduced-motion preference respected; not a physiological simulation.
- Searchable structure index (with upgraded metadata), selection highlighting and isolated bounding-box framing. GPU color picking uses a single-sample offscreen framebuffer on click/tap. The skin is excluded from selection, so structures beneath it can be selected. Legacy manifests remain usable at group level.
- Streaming model load progress, preallocated buffers, 48 MiB LRU CPU mesh cache, abortable loads and capped device pixel ratios (Eco 1, Balanced 1.5, Detail 2). Animation redraw is throttled to about 20/30 fps for Eco/other modes and pauses when hidden. The 112 MiB selected-view budget remains; actual peak browser memory also includes GPU buffers and active model allocations.
- Download progress in the installer; local source archives avoid download failures.

## Verification and limits

26 focused anatomy tests passed (including 9 new tests). 118 frontend JS/JSX files parsed and relative imports checked with TypeScript's parser. Headless Chromium WebGL could not initialize in the build environment, so shader/runtime rendering, touch interaction, live asset loading, production build and authenticated browser workflows remain unverified. Actual BodyParts3D meshes are not bundled. Existing assets are still expanded float binaries, not GLB/Draco compressed. Female anatomy, photographic textures, complete muscle coverage and physiological simulation are not included. No performance benchmark is claimed.

Source: BodyParts3D, © The Database Center for Life Science, CC Attribution 4.0 International (see frontend/public/anatomy/README.txt). Original geometry is processed for rendering; new colours and movements are illustrative. Educational use only, not a patient scan or diagnosis tool.
