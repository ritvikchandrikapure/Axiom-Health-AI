# Browser end-to-end test (optional)

`consultation-browser.e2e.mjs` drives the real UI with a patient and a doctor in two isolated browser sessions:
login, booking a video consultation, fee shown before payment, declined then successful demo payment, doctor accepts,
a REAL WebRTC call (fake camera/microphone, checks that video frames are arriving on both sides), mute indicator,
chat both ways, report sharing, page reload, ending the consultation and the history pages (30 checks, including the unpaid-room lock, editing an appointment's type and collecting an offline payment).

It is not part of `npm test` because it needs a browser and a MongoDB replica set.

```bash
# 1. a MongoDB replica set (single node is fine):  mongod --replSet rs0 ...  then rs.initiate()
# 2. build the frontend:                           cd frontend && npm run build
# 3. a Chromium binary and puppeteer-core:
cd tests/e2e && npm init -y && npm i puppeteer-core
CHROMIUM_PATH=/usr/bin/chromium node consultation-browser.e2e.mjs   # E2E_MONGODB_URI overrides the database
```
Phase 10: the script accepts only a local MongoDB URI with `axiom_e2e` as its database name, then creates a unique temporary database and storage directory for each run. Cleanup drops only that generated database on normal completion. Use a dedicated test replica set; if initialization aborts, remove only the generated test artifacts. The browser suite also checks patient/doctor dashboard overflow at 320, 375, 768, 1280 and 1920px. Never point tests at real patient data.
Screenshots are written to `tests/e2e/shots/`.
