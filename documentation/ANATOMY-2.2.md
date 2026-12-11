# AXIOM HealthAI 2.2 — reference anatomy

Based on 2.1 hotfix. This is a reference-mesh integration, not a completed photorealistic atlas. No binary medical assets were downloadable in the build environment; the application includes a one-time local installer and an explicitly labeled schematic fallback.

## Install on Windows (Node 22+)

1. Extract this ZIP. Copy your original backend `.env` and document storage from the previous project. Keep the same MongoDB and encryption key. Do not reseed an existing database.
2. At the root, run `npm install` and `npm run install:locked` as usual.
3. Run `npm run anatomy:setup` with Internet access. The official BodyParts3D PART-OF OBJ archive is about 62 MB; local converted data may be larger. Restart Vite after successful installation.
4. Run `npm run dev`. Visit `/patient/anatomy`, select Reference 3D. The dashboard uses a reference heart preview when a valid heart manifest is installed. If not available, the dashboard uses an explicitly labeled schematic preview.

If the archive server fails, manually download `partof_BP3D_4.0_obj_99.zip` and `partof_element_parts.txt` from https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html and run:

```powershell
npm run anatomy:setup -- "C:\Downloads\partof_BP3D_4.0_obj_99.zip" "C:\Downloads\partof_element_parts.txt"
```

Generated files are in `frontend/public/anatomy/`. Preserve that folder when moving your project or rerun the setup. Deploy the generated files with the frontend build. The installer reports missing groups and refuses to install a manifest if heart or skeleton mapping is missing. The viewer reports unavailable groups and does not label schematic geometry as reference geometry. Source hashes are recorded for provenance, not compared to a trusted known checksum.

## Viewer

Select an organ to isolate it or turn isolation off for major organs in their shared source coordinate system. Choose the other body system buttons. Optional skin layer and opacity, drag orbit, pinch zoom, button controls, reset and expanded view. Heart/lung motion is approximate scaling, not a physiological simulation. Motion honors reduced-motion preference and pauses off-screen. The renderer uses WebGL without new npm dependencies; it uses reduced-polygon anatomical geometry and illustrative lighting/colors rather than photorealistic textures. The muscular view selects major named muscles only; other groups depend on archive coverage. No female atlas, validated muscle motion, vessel flow simulation or nerve signal animation is supplied in reference mode. The previous schematic mode is retained separately. No patient information is used to obtain models. All clinical features/backend remain unchanged.

## Attribution

BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International.
- https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html (current licence, 2025-02-27)
- https://creativecommons.org/licenses/by/4.0/
- https://dbarchive.biosciencedbc.jp/en/bodyparts3d/data-8.html
- Adaptations: concept-based grouping, merging, axes changed to Y-up, normals recalculated, binary conversion, illustrative display color and motion. Historical archive comments may carry an earlier licence notice; official current licence is linked above.
- Reference anatomy is adult male, reduced geometry, educational only, not a scan or diagnosis, and has not been clinically reviewed for this application.

## Verification limitations

Installer and geometry logic tested using synthetic fixtures only. Official model binary download and actual medical-mesh rendering were not verified in this environment. Full npm install, authenticated browser routes, real-device performance and production build not verified. Dependency vulnerability remediation is not part of this upgrade.
