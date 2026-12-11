# AXIOM HealthAI 2.4 — Anatomy interaction and performance

Based on the 2.3 anatomy atlas archive. Backend and database schemas are unchanged. No dependency or lockfile changes. This is a development upgrade, not a production security or clinical certification.

## Bundled edition note

This archive includes the original sources and pre-generated raw/gzip assets. Skip asset copying and optimization in migration steps 3 and 5 unless rebuilding. See [ANATOMY-BUNDLED.md](ANATOMY-BUNDLED.md) for verification results with the actual supplied dataset. The original release validation below is historical.

## Migrate from 2.3

1. Stop both servers and keep your previous project folder as a backup.
2. Extract this ZIP into a new directory. Copy your private `backend/.env` and existing configured document storage from the previous installation. Never overwrite your encryption key or reset the MongoDB database.
3. Copy the contents of the old `frontend/public/anatomy/` (manifest.json and all .bin files) into the new project's corresponding folder. These assets are not in the ZIP. The 2.3 part index works unchanged. If you only have the original downloaded ZIP/TXT instead, copy those to the new root and run `npm run anatomy:setup -- "./partof_BP3D_4.0_obj_99.zip" "./partof_element_parts.txt"`.
4. From the new root, `npm install` then `npm run install:locked`.
5. Run `npm run anatomy:optimize` once, while the dev server is stopped. It writes optional smaller `.bin.gz` assets and updates the manifest. Raw files remain for backward compatibility; disk storage increases. No network download required. If compression is not desired, skip this step; the original assets still load.
6. Run `npm run dev`. Open `/patient/anatomy`, select Reference 3D. In the viewer, choose Cutaway and an axis, then adjust visible extent. Reset cutaway to restore full geometry. Pause animation and hover over a structure using a mouse to see its label. Click/tap or use the searchable structure index for selection; labels depend on the source index. Cutaway and structure panels are mutually exclusive.

## Changes

- Desktop dwell hover labels use the existing GPU ID picking mechanism; deliberately disabled during animation or drag. Keyboard/touch use existing searchable index.
- Three model-space clipping planes: sagittal, axial and coronal. Clipping affects both drawing and picking. Surfaces are open at the plane; no tissue reconstruction or CT/MRI representation.
- Source-name-based illustrative vessel and digestive colours; ambiguous or unidentified parts retain group colour. Adjacent equal material runs are batched and cached by selection and finish. Not photorealistic/PBR textures or true blood oxygen colouring.
- Lossless gzip transfer for locally generated meshes, optional and validated against declared raw size. Browser streams decompression with fixed raw byte budget; a failed compressed load falls back to the original binary unless aborted. Gzip does not reduce decoded GPU memory or disk usage. Existing 2.2/2.3 assets remain compatible.
- Selected API reads (AI status, appointments, self-patient, journey, doctors, booking directory, notifications) share concurrent identical in-flight work in one tab. Key includes session revision, mutation epoch and query parameters. No persistent cache, no retained settled response, no write request coalescing. Existing role authorization and session guard are unchanged. Not a universal request cache; it will not remove all polling or refresh calls. Verify in devtools.

## Validation and remaining work

- 38 focused Node tests passed (9 new tests plus anatomy, reference installer, atlas and session regression tests).
- Static syntax/local import check covered 140 JavaScript/JSX/MJS files across frontend/src, scripts and frontend unit tests.
- Original backend unchanged; no live MongoDB mutation.
- npm registry DNS failed during audit, so dependency vulnerabilities are not verified or fixed. Do not use `npm audit fix --force` blindly. Run `npm audit --prefix backend`, `npm audit --prefix frontend`, `npm audit --prefix tests` in your environment and review package-specific updates. Production build and authenticated browser tests still required.
- Actual anatomical assets, visual shader rendering, hover selection, frame rate, live API request reductions and compression savings have not been verified here. Test locally with installed assets. Compression tests use synthetic data.
- Female models, full muscular model, real texture assets, GLB/Draco conversion, clinical animations and remaining individual-page redesign are not included. Anatomy is adult male reference education only.
- BodyParts3D attribution remains in `frontend/public/anatomy/README.txt` and the viewer. Follow source licence. No patient data is involved in the model setup or optimization.
