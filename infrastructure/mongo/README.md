# MongoDB (no Docker needed)

Pick ONE:

**A. MongoDB Atlas (recommended, free tier, 5 minutes)**
1. Create a free cluster at mongodb.com/atlas, add a database user, and allow your IP.
2. Copy the connection string into `backend/.env`:
   `MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>/axiom_healthai`
3. Set `ENABLE_TRANSACTIONS=true` (Atlas is always a replica set).

**B. MongoDB Community installed on your machine**
1. Install MongoDB Community Server and start it (default port 27017).
2. In `backend/.env` use `MONGODB_URI=mongodb://127.0.0.1:27017/axiom_healthai` and `ENABLE_TRANSACTIONS=false`
   (a plain local install is a single node, which does not support transactions; the app then runs those steps without one).

Indexes are created automatically in development. In production run `npm run db:indexes` (in `backend/`) on each deploy.
