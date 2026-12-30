# Hostinger Deployment Guide (Node.js + MySQL)

This project is configured so that:

- **Local development** keeps using SQLite at `data/tgex.sqlite` (the default when neither `DB_CLIENT` nor `DATABASE_URL` is set).
- **Hostinger production** uses MySQL/MariaDB. The server automatically uses MySQL when Hostinger's `DATABASE_URL` variable is present; it also supports explicit `DB_CLIENT=mysql` + `DB_*` variables.
- Uploaded Education files are stored on disk under `uploads/education/{video,pdf,image}/`; their paths and metadata are saved in MySQL table `education_content`. Uploaded files are not stored in the database.

## 1. Create the Hostinger database and connect it to the app

1. Log in to **Hostinger hPanel**.
2. Open **Websites → Manage → Databases → Add database → Create a new database**.
3. Enter:
   - **Database name:** `tgex_app`
   - **Username:** `tgex_app` (or your preferred username)
   - **Password:** click **Generate password** and save it somewhere safe.
4. Click **Create**. Hostinger adds your account prefix `uXXXXXXXXX_` to both names. If you entered `tgex_app` for both, the full values are:

   - **Database:** `uXXXXXXXXX_tgex_app`
   - **Username:** `uXXXXXXXXX_tgex_app`

   Open the database's page and check **Connection details**. Copy the exact values from there if your username differs:
   - **Host:** `127.0.0.1` for Node.js apps (`localhost` is for PHP apps on Hostinger; use the exact value shown if different)
   - **Port:** `3306`
   - **Database:** the full `uXXXXXXXXX_...` name
   - **Username:** the full `uXXXXXXXXX_...` username

5. On the database page click **Add to app** and choose your Node.js app. Hostinger sets `DATABASE_URL` in the app's environment variables (format `mysql://FULL_USER:PASSWORD@127.0.0.1:3306/FULL_DATABASE`) and offers to redeploy. Keep this Hostinger-managed `DATABASE_URL`; the app reads it automatically. You do **not** need to create a `db.js` file or duplicate the password in other variables.

If you ever change the database password in hPanel, tick **Update DATABASE_URL in your app and redeploy** so the app keeps working.

## 2. Import schema and (optionally) existing local data

The server automatically applies `schema.mysql.sql` on startup. You can also import it manually in phpMyAdmin.

- **Fresh production database (no local data to copy):** just start/redeploy the app; tables and seed data are created automatically. Alternatively, in hPanel open **phpMyAdmin** for the database → **Import** → choose `server/db/schema.mysql.sql` → **Go**.
- **Copy existing local SQLite data (`data/tgex.sqlite`) to Hostinger:** run locally from the project folder:

```bash
npm run db:migrate:mysql
```

This opens `data/tgex.sqlite` **read-only** and writes `deploy/tgex-sqlite-data.mysql.sql` (schema + all existing rows: users, credentials, education items, documents, tickets, settings, commissions, etc.). Then in Hostinger **phpMyAdmin**:

1. Select the Hostinger database (`uXXXXXXXXX_tgex_app`).
2. Open **Import** → choose `deploy/tgex-sqlite-data.mysql.sql`.
3. Character set: `utf8mb4` → click **Go**.

The SQL file contains `CREATE TABLE IF NOT EXISTS` and `REPLACE INTO` statements. It contains your real local data; do not commit it or upload it anywhere public. If phpMyAdmin rejects it because of an upload-size limit, import it through Hostinger's SSH terminal with the `mysql` client or split the file.

Direct migration from your computer (`--apply`) only works if Hostinger allows external MySQL connections for your IP:

```bash
DATABASE_URL="mysql://<external-user>:<password>@<external-host>:3306/<database>" npm run db:migrate:mysql -- --apply
```

Use the **external** host shown under Hostinger's database **External connections** settings, not `127.0.0.1`. Otherwise use the phpMyAdmin import above.

## 3. Deploy the application

### Option A — GitHub auto-deploy (recommended)

Hostinger can build and redeploy your Node.js app whenever you push to GitHub.

1. Make sure all project changes are committed and pushed to the GitHub branch connected to Hostinger. This includes the new/updated MySQL files:
   - `server/db/mysqlDriver.ts`
   - `server/db/database.ts`
   - `server/db/router.ts`
   - `server/db/repository.ts`
   - `server/db/schema.mysql.sql`
   - `server.ts`
   - `scripts/copy-db-schemas.mjs`
   - `scripts/migrate-sqlite-to-mysql.ts`
   - `package.json` / `package-lock.json`
   - `deploy/` documentation files
2. In Hostinger **Advanced → Node.js** (or the Git deployment settings), verify:
   - **Node.js version:** 22 (recommended)
   - **Build command:** `npm run build`
   - **Startup / entry file:** `dist/server.cjs`
   - **Application root:** the folder connected to the repository / app
3. `mysql2` is already a dependency in `package.json` (`"mysql2": "^3.26.1"`). Do not add a second `mysql2` entry and do not create `db.js`; the app has its own MySQL adapter in `server/db/mysqlDriver.ts`. (`db.js` using `require` would also fail because this project uses ESM.)
4. In **Environment variables**, keep the Hostinger-provided `DATABASE_URL` and add the required app variables from `deploy/hostinger.env.example` (`APP_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET`, exchange/SMTP settings). Setting `DB_CLIENT=mysql` explicitly is harmless but not required when `DATABASE_URL` exists.
5. Trigger the deploy/push and wait for the build to finish. `npm run build` creates `dist/server.cjs` and copies both schemas to `dist/db/` (`schema.mysql.sql` and `schema.sqlite.sql`).

### Option B — Manual bundle upload

Run locally:

```bash
npm run build
npm run deploy:bundle
```

This creates `website.zip` containing `dist/` (including `dist/db/schema.mysql.sql`), `package.json`, `package-lock.json`, `Passengerfile.json`, and `.htaccess`. It does not include `.env`, `data/`, `uploads/`, or `node_modules/`.

Upload `website.zip` in **hPanel → File Manager** to the Node.js app root, extract it, and run `npm install --omit=dev` (or use Hostinger's install action). Set startup file `dist/server.cjs` and add the environment variables as above.

### Writable uploads

Create/ensure these folders exist and are writable by the Node app user:

```text
uploads/education/video/
uploads/education/pdf/
uploads/education/image/
```

The app creates them on demand when permissions allow; if uploads fail with a permission error, create them in File Manager and set permissions (for example `chmod -R 775 uploads` via SSH).

## 4. Environment variables

Minimum production values (see `deploy/hostinger.env.example`):

```env
NODE_ENV=production
APP_URL=https://tgex.online
ADMIN_EMAIL=admin@tgex.online
ADMIN_PASSWORD=<strong-unique-admin-password>
ADMIN_SESSION_SECRET=<long-random-session-secret>
```

Database: use Hostinger's `DATABASE_URL` (Option A). If you prefer explicit variables instead, set:

```env
DB_CLIENT=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=uXXXXXXXXX_tgex_app
DB_USER=uXXXXXXXXX_tgex_app
DB_PASSWORD=<your-real-password>
```

Do not upload `.env` to Hostinger; use the panel environment variables.

## 5. Verify the deployment

- `https://tgex.online/api/ready` — ready status.
- `https://tgex.online/api/db/health` — should return `"engine":"mysql"`. If it says `"sqlite"`, `DATABASE_URL` is missing in the app or the app was not redeployed after this update.
- `https://tgex.online/` and `https://tgex.online/education?lang=en` — public pages load.
- Log in to the admin panel, open **Education**, upload an image/PDF/video and save; verify the file exists under `uploads/education/<kind>/` and the row is in Hostinger MySQL `education_content`.
- Log in as a normal user and check the Education tab, support tickets, and dashboard.

If `/api/ready` fails with a database error, check the Hostinger deployment logs for the MySQL error and confirm `DATABASE_URL` (or the `DB_*` values) in the Node.js app environment.

## 6. Local development after this setup

Local `.env` can stay on SQLite (no `DB_CLIENT` or `DATABASE_URL` needed):

```env
DB_FILE=./data/tgex.sqlite
```

To test MySQL locally, either set `DATABASE_URL` or set `DB_CLIENT=mysql` plus `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` in `.env`. Remove both to switch back to local SQLite.
