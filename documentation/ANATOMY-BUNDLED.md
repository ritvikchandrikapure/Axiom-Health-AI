# BodyParts3D bundled edition — AXIOM HealthAI 2.4

## Included files

- `partof_BP3D_4.0_obj_99.zip` — original supplied source archive, 1,258 OBJ files.
- `partof_element_parts.txt` — original supplied concept-to-mesh mapping.
- `frontend/public/anatomy/manifest.json`, 13 `.bin` files and 13 `.bin.gz` files — generated from the supplied sources.

The original files were copied byte-for-byte, with upload suffixes removed from their names. The installer now looks for these local files before attempting a download. The installer and viewer index also accept FJ IDs with the M suffix, which the previous regex omitted. No backend, database schema, dependency or lockfile changes were made. The existing gitignore intentionally continues to exclude large generated and source assets from Git; they are included in this distribution ZIP.

## Windows / PowerShell startup

Extract the project. If migrating, copy your existing private `backend/.env` and configured document storage from your previous installation; keep the existing database and encryption key. If this is a fresh installation, copy `backend/.env.example` to `backend/.env` and configure the database and secrets as described in `SETUP.md`. Start MongoDB or configure Atlas. Use Node 22.9+.

```powershell
cd axiom-healthai
npm ci
npm run install:locked
npm run dev
```

If opening a terminal inside the extracted `axiom-healthai` directory, skip the `cd` line. Open http://localhost:5173, sign in as a patient and navigate to `/patient/anatomy`. Select Reference 3D. No separate anatomy download or setup is required. Dependency installation may require internet access. For optional fresh demo seed only, configure the seed settings and run `npm run seed` before starting; do not reset an existing database.

## Optional offline regeneration

Stop Vite, then run from the project root:

```powershell
npm run anatomy:setup
npm run anatomy:optimize
```

Both source files are included; no anatomy dataset download is needed. Explicit source paths are still supported.

## Validation of the supplied assets

- All 13 configured groups generated successfully. There are 1,035 distinct source meshes used across these groups (1,488 group entries, with overlaps). The original archive retains all 1,258 OBJ files; not every file is surfaced by the existing viewer groups.
- Manifest validation, every structure index, raw byte lengths, gzip byte lengths, byte-for-byte decompression and source SHA-256 hashes passed.
- Raw group data: 231,734,016 bytes. Gzip group data: 61,233,241 bytes (73.6% smaller transfer payload, not a measured speed improvement).
- 40 focused Node tests passed, including new M-suffix regression tests.
- Full dependency installation, production build, authenticated browser rendering and live database tests were not performed in this packaging task. Existing release blockers remain.

BodyParts3D, © The Database Center for Life Science. Attribution and source licensing information: `frontend/public/anatomy/README.txt`. Reference adult male anatomy, educational only, not a clinical or diagnostic model. No female model or complete muscle atlas was added.
