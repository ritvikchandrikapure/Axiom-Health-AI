# Setup (no Docker)

## Prerequisites
- **Node.js 22.9 or newer** and npm
- **MongoDB**: a free MongoDB Atlas cluster (easiest) or MongoDB Community Server installed locally. See `infrastructure/mongo/README.md`.

## 1. Install
```bash
npm run install:all
```

## 2. Configure the API
```bash
cp backend/.env.example backend/.env
```
Edit `backend/.env`:

| Variable | What to put |
|---|---|
| `MONGODB_URI` / `ENABLE_TRANSACTIONS` | local: `mongodb://127.0.0.1:27017/axiom_healthai` + `false`; Atlas: your `mongodb+srv://...` string + `true` |
| `JWT_ACCESS_SECRET` | `node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"` |
| `FIELD_ENCRYPTION_KEY` | `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `SUPER_ADMIN_PASSWORD`, `SEED_DEMO_PASSWORD` | any password with 12+ characters, upper, lower and a digit |
| `AI_PROVIDER` | `gemini` for real Gemini API responses, `anthropic` for Anthropic, `mock` for labelled demo responses, or `disabled` |
| `GEMINI_API_KEY` | Create a key in [Google AI Studio](https://aistudio.google.com/apikey); required when `AI_PROVIDER=gemini`. Put it only in `backend/.env`, never in the frontend or chat |
| `GEMINI_MODEL` | Defaults to `gemini-3.5-flash-lite`, which Google lists with free-tier input/output pricing; quotas and model access can change |
| `ANTHROPIC_API_KEY` | Required only when `AI_PROVIDER=anthropic`; keep this value in `backend/.env`, never in the frontend |

**Important for Gemini:** Google's [Gemini API terms](https://ai.google.dev/gemini-api/docs/terms) prohibit clinical-practice or medical-advice use. Google also says unpaid-tier content may be reviewed by people and used to improve its products; do not submit personal, confidential, sensitive or real patient information. This prototype therefore blocks sending chart records and reports to Gemini. Use synthetic demo questions only—do not rely on responses for care decisions. A free-tier key is not suitable for deploying this health assistant to patients or clinicians.

The frontend needs no configuration for development (Vite proxies `/api` to the API, which keeps the sign-in cookie same-origin). Optional: `frontend/.env.example`.

## 3. Seed and run
```bash
npm run seed       # Super Admin; optional Riverside demo clinic only
npm run dev        # API :5000 and web http://localhost:5173 together
```
If `SEED_DEMO=true` in a synthetic development database, the clinic accounts below use `SEED_DEMO_PASSWORD`; Super Admin uses `SUPER_ADMIN_PASSWORD`:

| Portal | Email |
|---|---|
| Super Admin | `SUPER_ADMIN_EMAIL` (default `superadmin@axiom.local`) |
| Clinic admin | `admin@beta.demo.local` |
| Doctor | `doctor@beta.demo.local` |
| Reception | `reception@beta.demo.local` |
| Nurse | `nurse@beta.demo.local` |
| Patient | `patient@beta.demo.local` |

The old Axiom Demo Hospital seed has been retired. Create a separate synthetic organization to test tenant isolation.
Emails (verification, invites, resets) are printed in the API terminal while `MAIL_TRANSPORT=console`.

With `AI_PROVIDER=mock`, newly-created demo organizations have AI enabled for demonstration. Sign in as the demo admin and open **AI settings** to enable or disable assistant access. Do not treat mock output as medical guidance. Gemini is for synthetic demo questions only; never enter real patient details or make care decisions from responses. Existing organizations keep their current AI setting when the seed is rerun.

### Recover the Super Admin login

An existing MongoDB account keeps its saved password when you edit `SUPER_ADMIN_PASSWORD` or rerun `npm run seed`. To create the initial Super Admin or explicitly replace the password for an active Super Admin:

1. Keep your existing `backend/.env` and MongoDB connection. Set `SUPER_ADMIN_EMAIL` to the intended platform admin's email and set `SUPER_ADMIN_PASSWORD` to a fresh password that satisfies the policy above.
2. From the project root, run `npm --prefix backend run admin:recover`.
3. Open `http://localhost:5173/login` and sign in with that email and the new password. A configured authenticator remains required.
4. Remove the temporary plaintext `SUPER_ADMIN_PASSWORD` entry after recovery. Supply a password again if you later need to run the seed or recovery command.

Recovery revokes existing sessions for that account, clears failed sign-in attempts, and preserves clinic and patient records. If MongoDB is a standalone local instance, keep its existing `ENABLE_TRANSACTIONS=false` setting from step 2.

### Try the new features
1. Sign in as **doctor@alpha**: *My schedule* shows seeded hours; *Appointments* shows tomorrow's two bookings.
2. Sign in as **patient@alpha** in a private window: *Appointments → Book appointment*, pick the doctor, a date and a slot.
3. Back as the doctor: open the appointment's chart → *New visit note* → add vitals/diagnosis → **Sign**. Then *Amend record*.
4. *Allergies → Add* "Penicillin", then *New prescription* with "Penicillin V": issuing shows the allergy warning.
5. As the patient: *Medical records* shows the signed visit and issued prescription (print it).
6. Try **Health assistant** as a linked patient, **AI assistant** as a doctor, and **AI settings** as an organization admin. Reports on the patient chart support ordinary upload and download only; AI extraction and review have been removed.

## Tests
```bash
npm run test:unit          # no database
npm run test:integration   # in-memory MongoDB; first run downloads a binary
```

## Production build (no Docker)
```bash
npm run build                       # frontend/dist
NODE_ENV=production npm --prefix backend start
```
Serve `frontend/dist` and proxy `/api` to the API **on the same domain** (any web server). Production requires HTTPS, `COOKIE_SECURE=true`, `REQUIRE_EMAIL_VERIFICATION=true`, SMTP mail and real secrets; the API refuses to start otherwise.

## Troubleshooting
| Symptom | Likely cause |
|---|---|
| API exits with "Invalid environment configuration" | A required setting is missing/invalid. The message lists each field; with Gemini, check `GEMINI_API_KEY` in `backend/.env`. |
| Gemini reports unauthorized/invalid key | Create/rotate a key in Google AI Studio, confirm the Gemini API is enabled for its project, and check model access/quota. Never paste the key into chat or frontend code. |
| `Transaction numbers are only allowed on a replica set member` | Local single-node MongoDB with `ENABLE_TRANSACTIONS=true`. Set it to `false` or use Atlas. |
| Signed in but refresh fails after reload | The browser is reaching the API on a different origin. Use `http://localhost:5173` (proxy) instead of calling `:5000` directly. |
| Registered but cannot sign in | `REQUIRE_EMAIL_VERIFICATION=true`: open the link printed in the API terminal. |
| No doctors in the booking list | A doctor needs working hours: *Hospital > Doctors > Edit schedule* or the doctor's *My schedule*. |
| 429 on sign-in | Auth rate limit; wait or raise `RATE_LIMIT_AUTH_MAX` for development. |


## Online consultations: configuration and testing

Variables (all optional, see `backend/.env.example`):

| Variable | Default | Meaning |
| --- | --- | --- |
| `DEMO_PAYMENTS_ENABLED` | on in dev/test, **off in production** | The demo gateway moves no money. In production, online booking of paid consultations is refused unless you set this to `true` explicitly. |
| `PAYMENT_WINDOW_MINUTES` | 15 | Unpaid online bookings release the slot after this long (0 = never). |
| `CONSULT_ENFORCE_JOIN_WINDOW` | true | Room opens `CONSULT_JOIN_EARLY_MINUTES` (10) before the start and closes `CONSULT_JOIN_GRACE_MINUTES` (30) after the end. Set `false` only for local demos (it must be true in production, startup refuses otherwise). Your local `backend/.env` has it set to `false` so you can test right after booking. |
| `WEBRTC_STUN_URLS` | Google public STUN | Comma separated. |
| `WEBRTC_TURN_URLS`, `_USERNAME`, `_CREDENTIAL` | empty | Add a TURN server for strict firewalls/NATs. Without TURN, roughly one in ten to one in five real-world calls may fail to connect. |

**Try it (two browsers or one normal + one private window):** run backend and frontend (`npm run dev`), seed (`SEED_DEMO=true`),
sign in as the demo doctor in one window and as a patient in the other. A doctor must have a **consultation fee above ₹0** to offer chat/video (online consultations are always paid online first). In-person appointments let the patient pick *Pay online now* or *Pay at the clinic*; reception/doctor then use **Collect** on the Appointments page to record the money and issue a receipt. Set the fee under My schedule.
Patient: Appointments → Book → choose the doctor → *Video consultation* → pick a slot → the fee is shown → pay (demo) →
Doctor: Consultation requests → Accept → both click **Join** in Consultations.
Camera/microphone need `http://localhost` or HTTPS. Testing from another device on your network requires HTTPS.

Operational notes: Socket.IO uses in-process memory, so run **one backend instance**, or add the Socket.IO Redis adapter before scaling out
(same limitation as the in-memory rate limiter). Chat transcripts, payments and shared files follow the same retention as the
appointments and records they belong to (they are kept when an account is deleted, like encounters). Reverse proxies must pass WebSocket upgrades on `/socket.io`.
