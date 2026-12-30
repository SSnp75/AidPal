# AidPal — Community Good, Organized

A social networking app for civic and community good. Create groups, share photos, comment, and connect.

This is the **first thin-slice build**: email+password auth, profiles, public/private groups, photo uploads, comments, and likes.

---

## Prerequisites

- **Node.js LTS 20+** with npm  
  Download from <https://nodejs.org> and install. Then reopen your terminal and verify:
  ```powershell
  node --version; npm --version
  ```

## Setup

1. **Install dependencies**

   ```powershell
   cd c:\Projects\AidPal; npm install
   ```

2. **Create a free Supabase project**

   Go to <https://supabase.com> and create a new project (free tier). Copy:
   - **Project URL** (e.g. `https://abcdef.supabase.co`)
   - **anon / public** API key

3. **Configure Supabase Auth**

   In the Supabase dashboard, go to **Authentication → URL Configuration**:
   - **Site URL:** `http://localhost:3000`
   - **Redirect URLs:** add `http://localhost:3000/**`

   Then go to **Authentication → Email Templates → Confirm signup** and set the confirmation link to:
   ```
   {{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email
   ```
   The default `?code=` link will **not** work with this app (it does not use the PKCE flow).

4. **Run the database schema**

   Open the **Supabase SQL Editor** (runs as `postgres`) and paste the entire contents of `supabase/schema.sql`. Click **Run**. The file is idempotent — safe to re-run.

5. **Set environment variables**

   ```powershell
   Copy-Item .env.example .env.local
   ```
   Edit `.env.local` and replace the placeholder values with your real Supabase URL and anon key.

6. **Run the dev server** (do this yourself)

   ```powershell
   npm run dev
   ```
   Open <http://localhost:3000> in your browser.

7. **Optional: run unit tests**

   ```powershell
   npm test
   ```

## Rate limits

The database limits how fast each signed-in user can create content. The limits apply to direct database inserts too, and they are enforced in `supabase/schema.sql` (`rate_limit_check`).

- Posts and comments share one limit: 20 per rolling hour.
- Group invites: 30 per rolling day.
- Reports: 10 per rolling hour.

When a limit is reached, the app shows "You are doing that too quickly. Try again later." Usage is kept in the `rate_limit_events` table. Old rows are not deleted yet.

## Notifications and reminders

Every notification is written to the `notification_queue` table, even when email is off. The queue holds three kinds: group invites, replies to your post, and event reminders for events you marked interested in or volunteered for that start within 24 hours. Rows contain ids and addresses only, never message text.

Email is off until both `RESEND_API_KEY` and `EMAIL_FROM` are set. With email off, nothing is sent and the rows stay queued.

Web Push is off until both `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` are set. Generate the pair once with `npx web-push generate-vapid-keys`, then set both on the app host. Also set `VAPID_SUBJECT` to a `mailto:` or `https:` address. The service worker and push work only on the production build, not with `npm run dev`. Each user turns push on under Settings. Push rows are sent by the same dispatch route.

Reminders are queued and sent by `POST /api/notifications/dispatch`. The scheduled workflow `.github/workflows/event-reminders.yml` calls it hourly. The route needs the `CRON_SECRET` bearer token. Set up the secret in three places:

1. **App host:** set `CRON_SECRET` to a long random string in the host's environment variables. Also set `NEXT_PUBLIC_SITE_URL` to the public site URL, which the email links use.
2. **GitHub:** add the same value as the repository secret `CRON_SECRET`. Add `NEXT_PUBLIC_SITE_URL` as a repository variable.
3. **Database:** the database stores only a SHA-256 hash of the secret. In the Supabase SQL Editor, run this statement, replacing `<CRON_SECRET>` with the same value:

   ```sql
   insert into public.notification_dispatch_config (id, cron_secret_hash)
   values (1, encode(sha256(convert_to('<CRON_SECRET>', 'UTF8')), 'hex'))
   on conflict (id) do update set cron_secret_hash = excluded.cron_secret_hash;
   ```

To test the route, call it with curl. With email off, the response is `emailEnabled: false` and the queued rows stay in `notification_queue`:

```powershell
curl -X POST "https://your-site.example/api/notifications/dispatch" -H "Authorization: Bearer <CRON_SECRET>"
```

## Backups
The workflow `.github/workflows/nightly-backup.yml` dumps the database every night at 03:30 UTC with `pg_dump` (the `public` and `auth` schemas), encrypts the dump with `openssl`, and uploads only the encrypted file as the workflow artifact `nightly-db-dump`.
- Encryption: the dump is encrypted with AES-256-CBC, key derived with PBKDF2 (200,000 iterations). The plain dump is deleted before upload, so only `aidpal-<timestamp>.dump.enc` is stored.
- The workflow needs the repository secret `BACKUP_PASSPHRASE`. Add it in GitHub under **Settings**, **Secrets and variables**, **Actions**. If the secret is empty, the run stops before the dump and uploads nothing.
- Store the passphrase somewhere safe, outside GitHub, such as a password manager. A lost passphrase means the backup cannot be opened.
- To decrypt a downloaded artifact:
  ```sh
  openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in aidpal-<timestamp>.dump.enc -out aidpal-<timestamp>.dump
  ```
  Enter the passphrase when prompted, or pass it with `-pass env:BACKUP_PASSPHRASE`. The decrypted file is a `pg_dump` custom-format archive, so restore it with `pg_restore`, not `psql`.
- The artifact is private to people with repository access. It is not published.
- Retention is 7 days. Older dumps expire automatically.
- The dump contains personal data: profiles, messages, and auth data including email addresses and password hashes.
- Storage bucket files (photos, videos) are not in the dump. Back them up separately.
- To download a run's dump, open the **Actions** tab, select **Nightly database backup**, open a run, and download the `nightly-db-dump` artifact under **Artifacts**. You can also start a run with **Run workflow**.
- The workflow also needs the repository secret `SUPABASE_DB_URL` (the Session pooler URI with the database password). The connection string is never printed to the logs.

## Deploying

Deploy to Vercel or Cloudflare Pages. Set the two environment variables (`NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`) in the host dashboard.

## Tech Stack

- **Next.js 16** (App Router, TypeScript, React 19)
- **Tailwind CSS v4**
- **Supabase** (Postgres + Auth + Storage)
- **Vitest** (unit tests)
