# Training Room Allocation System — Vercel + Supabase

Static front-end deployed on **Vercel**, data persisted in **Supabase** (Postgres).
No build step, no server code — the browser talks to Supabase directly via the
official JS SDK, and Row Level Security policies gate access.

## Files

| File | Purpose |
|---|---|
| `index.html` | The full app (your original UI, unchanged behaviour). |
| `supabase-config.js` | Your project URL + anon key. **Edit before deploying.** |
| `supabase-integration.js` | Loads data on startup, syncs add/edit/delete to Supabase. |
| `supabase-schema.sql` | Run once in Supabase SQL editor to create the `rooms` table. |
| `vercel.json` | Static-site config for Vercel. |

## 1. Create the Supabase project

1. Go to https://supabase.com → **New project**. Pick a region close to your users, set a strong DB password.
2. Once the project is ready, open **SQL Editor → New query**, paste the contents of `supabase-schema.sql`, and click **Run**. This creates the `rooms` table, the `updated_at` trigger, indexes, and the RLS policies.
3. Open **Project Settings → API** and copy:
   - **Project URL** (e.g. `https://abcd1234.supabase.co`)
   - **anon / public** key (the long JWT — *not* the `service_role` key)

## 2. Wire up the front-end

Open `supabase-config.js` and replace the two placeholders:

```js
window.SUPABASE_URL      = "https://abcd1234.supabase.co";
window.SUPABASE_ANON_KEY = "eyJhbGciOi...your-anon-key...";
window.SUPABASE_SEED_ON_EMPTY = true;   // first run only — seeds RAW into Supabase
```

Leave `SUPABASE_SEED_ON_EMPTY = true` for the first deploy. On the first page
load, if the `rooms` table is empty, the bundled `RAW` array (~500 rows) is
pushed into Supabase automatically. After that, the flag is a no-op (it only
seeds when the table is empty), so it's fine to leave it on.

## 3. Test locally

Open `index.html` directly from the file system **does not work** because
browsers block `file://` from calling external scripts in some setups. Use any
static server, for example:

```bash
# from inside training-room-app/
npx serve .
# or
python -m http.server 5173
```

Then open http://localhost:5173 and check the browser console — you should see
`[Supabase] Loaded N rooms from Supabase` (or `Seeded N rooms…` on the first
run). Add/edit/delete a row, refresh, and verify the change persists.

## 4. Deploy to Vercel

### Option A — CLI (fastest)

```bash
npm i -g vercel
cd training-room-app
vercel               # answer the prompts; pick "no" to overriding settings
vercel --prod        # promote to production
```

### Option B — Git + Vercel dashboard

1. `git init && git add . && git commit -m "init"` and push to a GitHub repo.
2. In Vercel → **Add New… → Project** → import the repo.
3. Framework preset: **Other**. Build command: *empty*. Output directory: `./`.
4. Click **Deploy**.

That's it — Vercel will serve `index.html` as a static site and the browser
will talk to Supabase directly.

## How the integration works

The original app keeps everything in an in-memory array called `allData`
(seeded from `RAW`). `supabase-integration.js` hooks in at three points:

1. **On `window.load`** — fetches every row from `rooms`, replaces `allData`,
   and re-renders whichever tab is active. If the table is empty it seeds
   from `RAW` first.
2. **`saveEntry()` wrapper** — after the original runs, it calls
   `upsert` on the new/edited row so Supabase stays in sync.
3. **`deleteSelected()` wrapper** — runs the original delete logic, then
   calls `delete().in('id', [...])` on the matching Supabase rows.

A `Map` (`__dbIdByUi`) keeps the UI's sequential integer ids (0, 1, 2, …) in
sync with Postgres's bigint primary keys, so the existing UI code never had
to change.

## Security notes

- The anon key is **public** by design — RLS is what protects the data.
- The current policies in `supabase-schema.sql` allow **anyone with the URL**
  to read AND write. That's fine for an internal tool behind a Vercel password
  or VPN. If you expose this on the open web, replace the `using (true)` /
  `with check (true)` policies with auth-gated ones and add Supabase Auth
  (e.g. magic link or Google SSO) on top of the front-end.
- Never put the `service_role` key in the browser.

## Common issues

| Symptom | Fix |
|---|---|
| `⚠️ Could not reach Supabase — using local data` toast | Wrong URL/key in `supabase-config.js`, or schema not applied. |
| Rows load but saves don't stick | RLS policies missing — re-run `supabase-schema.sql`. |
| Duplicate seed data | The seed only runs when the table is empty. If you see duplicates, `truncate public.rooms;` in the SQL editor and reload. |
| CORS error | Supabase allows all origins by default; if you locked it down, add your Vercel domain in **Project Settings → API → CORS**. |
