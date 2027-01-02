# PTForge

Client, program and progress management for personal trainers and strength coaches,
with a phone app (PWA) for their athletes. Multi-tenant: every coaching business gets
its own private space at `ptforge.app/<business>`.

**Status: phase 1 in progress.** Done: phase 0 foundation, step 1 (emails), step 2 (team and
invitations), Jacob's Next Level theme, and step 3 (forgot/reset password, two-step login,
7-day coach sessions).

Full plan: the "PTForge — Implementation Plan" doc in the Claude project.

---

## 1. One-time setup (Windows)

Install these first:

| Tool           | Get it                                                                          |
| -------------- | ------------------------------------------------------------------------------- |
| Node.js 24 LTS | https://nodejs.org                                                              |
| Git            | https://git-scm.com                                                             |
| Docker Desktop | https://www.docker.com/products/docker-desktop                                  |
| VS Code        | https://code.visualstudio.com (accept the recommended extensions when prompted) |

Then, in PowerShell:

```powershell
cd C:\devsites\ptforge

# pnpm (package manager). If corepack fails, use: npm install -g pnpm
corepack enable

pnpm install

# Your local settings file (never committed)
Copy-Item .env.example .env.local
pnpm dlx auth@latest secret        # copy the value into BETTER_AUTH_SECRET in .env.local

# Start Postgres (Docker Desktop must be running), build the tables, load demo data
pnpm db:up
pnpm db:migrate
pnpm db:seed

pnpm dev
```

Open http://localhost:3000 and sign in with a demo account. Every email the app sends
locally (confirmations, password resets, invitations) appears in Mailpit at
http://localhost:8025 instead of going out. Every demo password is
`forge-ahead-demo-2026`.

| Email             | Business       | Roles             | Sees                 |
| ----------------- | -------------- | ----------------- | -------------------- |
| jacob@example.com | Jacob Strength | admin + trainer   | all 3 athletes       |
| maya@example.com  | Jacob Strength | manager + trainer | all 3 athletes       |
| sam@example.com   | Jacob Strength | trainer           | Alex only (assigned) |
| alex@example.com  | Jacob Strength | athlete           | own profile          |
| riley@example.com | Riverside PT   | admin             | Taylor only          |

Try signing in as Sam and then as Jacob: same page, different athletes. That's
Row-Level Security at work. Riley visiting `/jacob-strength` gets a 404.

## 2. Put it on GitHub

```powershell
git init -b main
git add .
git commit -m "Phase 0: foundation"
# Create an empty private repo named ptforge on github.com, then:
git remote add origin https://github.com/<your-account>/ptforge.git
git push -u origin main
```

Then on GitHub: **Settings → Branches → Add rule** for `main`: require a pull request
and require the **CI / check** status to pass. From now on, work on a branch
(`git switch -c feat/client-profiles`), push it, and open a pull request.

## 3. Everyday commands

| Command                  | What it does                                                                         |
| ------------------------ | ------------------------------------------------------------------------------------ |
| `pnpm dev`               | Run the app at http://localhost:3000                                                 |
| `pnpm test`              | Unit tests + tenant isolation tests (needs the database running)                     |
| `pnpm lint`              | ESLint                                                                               |
| `pnpm typecheck`         | TypeScript                                                                           |
| `pnpm format`            | Prettier (VS Code also formats on save)                                              |
| `pnpm db:up` / `db:down` | Start / stop local Postgres and Mailpit                                              |
| `pnpm db:generate`       | Create a migration after changing `src/server/db/schema/*`                           |
| `pnpm db:migrate`        | Apply migrations                                                                     |
| `pnpm db:seed`           | Load demo data (safe to repeat)                                                      |
| `pnpm db:reset`          | Wipe the LOCAL database and rebuild it                                               |
| `pnpm db:studio`         | Browse the database in your browser                                                  |
| `pnpm email:preview`     | Preview the email templates at http://localhost:3001                                 |
| `pnpm auth:generate`     | Regenerate auth tables after changing `src/server/auth/index.ts`, then `pnpm format` |

**Never run `drizzle-kit push`.** It doesn't know about the security policies.
Always `db:generate` then `db:migrate`.

## 4. How it's organized

```
src/
  app/
    (auth)/sign-in, sign-up     public pages
    [tenant]/                   everything inside one business (ptforge.app/<slug>)
    api/auth/[...all]/          Better Auth endpoints
  proxy.ts                      redirects signed-out visitors to /sign-in
  server/
    auth/index.ts               Better Auth config (passwords, sessions, plugins)
    auth/permissions.ts         the five roles and can()
    auth/session.ts             getSession(), requireUser(), requireTenant()
    db/schema/auth.ts           auth tables (generated)
    db/schema/app.ts            PTForge tables
    db/tenant.ts                withTenant(): all tenant data goes through this
  lib/                          shared helpers (auth client, slugs)
drizzle/                        migrations, incl. 0001_row_level_security.sql
scripts/                        seed and reset
tests/                          Vitest tests
```

### Themes

All colours and fonts come from theme variables in `src/app/globals.css`
(`[data-theme="next-level"]` is Jacob's brand: near-black, red `#E8171A`, teal `#14B8A6`,
Bebas Neue, Barlow Condensed and Barlow). Components use theme names such as `bg-surface`,
`text-muted` and `bg-primary`, never raw colours like `slate-500`. To add a theme, copy a
`[data-theme]` block and register it in `src/lib/themes.ts` (its `background` colour is
also used behind the phone app icons). Each business picks its theme in Settings.

### Branding and the phone app

An administrator's **Settings** page sets the business name, theme, default weight unit for
new clients, and logo. One logo upload (PNG, JPG, WebP or SVG, up to 4 MB) is turned into
the header logo plus every phone icon size, stored in the `business_assets` table, and served
publicly from `/brand/<business>/…` along with a `manifest.webmanifest`. That lets clients
"Add to Home Screen" and get the business's own name and icon. SVGs are converted to PNG and
never served as SVG. Changing theme rebuilds the icons on the new background colour. A white
logo (like Jacob's) suits the dark Next Level theme and disappears on PTForge Light.

### Weights

Loads are always stored in kg. Each person has two switches in the header, saved to their
account: **SBD** for squat, bench and deadlift (and their 1RMs) and **Other** for everything
else, including body weight. `src/lib/units.ts` converts; `<Weight kg={…} sbd />` shows a load
in the viewer's unit. Height is stored in cm and shown in feet and inches to people whose
Other unit is lb.

### Roles

A person can hold several roles in a business (stored as `"manager,trainer"`).

| Role           | Can                                                                     |
| -------------- | ----------------------------------------------------------------------- |
| admin          | everything: settings, billing, add/remove managers, remove trainers     |
| manager        | all athletes, assign athletes to trainers, invite trainers and athletes |
| trainer        | assigned athletes only; invite athletes                                 |
| athlete        | their own data                                                          |
| platform_owner | (you, on `user.role`) support tools across all businesses               |

### Tenant security, in three layers

1. Every tenant table has `tenant_id`.
2. Pages call `requireTenant(slug)` (signed in + member of that business) and do all
   tenant queries inside `withTenant(ctx, tx => ...)`. Actions check `can(roles, ...)`.
3. Postgres Row-Level Security (`drizzle/0001_row_level_security.sql`) filters every
   query made inside `withTenant`, by tenant and by role. If code forgets a check, the
   database still refuses. `tests/tenant-isolation.test.ts` proves it on every pull request.

**Adding a new tenant table:** add it to `schema/app.ts` with `tenantId()`, run
`pnpm db:generate`, then `pnpm drizzle-kit generate --custom --name <table>_rls` and in
that file: `ENABLE ROW LEVEL SECURITY`, add policies, `GRANT ... TO ptforge_app`. Add a
test to `tenant-isolation.test.ts`.

## 5. Deploying (Vercel + Neon)

Neon holds the live database; Vercel runs the live app. Your computer keeps using the
Docker database for development, so demo data and tests never touch real data.

### Neon (live database)

Your Neon project is already created (org `org-morning-lab-69146917`, project
`sparkling-river-24910784`, branch `production`). In PowerShell, in the project folder:

```powershell
npm i -g neon@latest        # the Neon command-line tool

neon login                  # opens your browser; finish signing in there

# Link this folder to the project. --no-env-pull stops Neon from writing the live
# connection string into .env.local (which would point your local app at production).
neon link --org-id org-morning-lab-69146917 --project-id sparkling-river-24910784 --branch production --no-env-pull

# Save the live connection strings to their own file (git-ignored)
pnpm neon:env               # = neon env pull --file .env.neon

pnpm neon:migrate           # create the tables and security policies on Neon
pnpm neon:check             # prove it: connections, tables, and tenant isolation
```

`pnpm neon:check` should end with `All Neon checks passed.` It creates a few throwaway
rows inside a transaction and rolls them back, so it leaves nothing behind. Never run
`pnpm db:seed` or `pnpm db:reset` against Neon (`db:reset` refuses anyway).

Whenever a future pull request adds a migration, run `pnpm neon:migrate` after merging it.

Optional: `neon init` and `neon deploy` aren't needed. PTForge only uses Neon's
Postgres (sign-in is Better Auth in our own database), and the default `neon init -y`
also installs a Neon access key into your coding tools' settings.

### Vercel (live app)

1. https://vercel.com → **Add New → Project** → import the `ptforge` GitHub repo.
2. **Environment Variables** (Production; see step 4 for Preview):
   - `DATABASE_URL`: the `DATABASE_URL` value from `.env.neon` (the pooled one, its host
     contains `-pooler`)
   - `BETTER_AUTH_SECRET`: a new one from `pnpm dlx auth@latest secret` (not your local one)
   - `BETTER_AUTH_URL`: `https://ptforge.app`
   - `RESEND_API_KEY` and `EMAIL_FROM`: see section 6
   - `TRUSTED_ORIGINS`: any other address people open the app at, comma separated. Once
     ptforge.app is connected, add `https://ptforge.vercel.app` here so the project's
     Vercel address keeps working. Each deployment's unique and branch preview addresses
     are trusted automatically.
   - Leave `DISABLE_PWNED_CHECK` and `SMTP_URL` unset.
3. Deploy. Then **Settings → Domains**: add `ptforge.app` (primary), then `ptforge.fit`
   and `ptforge.ca` as redirects to it, and follow the DNS instructions Vercel shows for
   your registrar.
4. Every pull request gets its own preview deployment. Give the **Preview** environment
   its own settings so previews never touch real data:
   - Create a Neon branch for previews (a copy of the database you can throw away):
     `neon branches create --name preview --parent production`, then
     `neon env pull --branch preview --file .env.neon-preview`, and run migrations on it
     with `pnpm neon:migrate --env-file .env.neon-preview` and check it with
     `pnpm neon:check --env-file .env.neon-preview`.
   - In Vercel, set for **Preview** only: `DATABASE_URL` (from `.env.neon-preview`), a
     separate `BETTER_AUTH_SECRET`, and `DISABLE_PWNED_CHECK` unset. Leave
     `BETTER_AUTH_URL` unset for Preview: each preview uses its own address.
   - Without Preview settings, previews still build but show an error when opened.

## 6. Email (Resend)

How email is sent depends on the environment (see `src/server/email/send.ts`):

| Where             | Setting                    | Emails go to                        |
| ----------------- | -------------------------- | ----------------------------------- |
| Your computer     | `SMTP_URL` in `.env.local` | Mailpit, http://localhost:8025      |
| Tests and CI      | nothing set                | printed in the terminal             |
| Vercel production | `RESEND_API_KEY`           | real inboxes, from mail.ptforge.app |

Production refuses to send without `RESEND_API_KEY`, so no email is ever silently lost.

**One-time Resend setup.** Do this before deploying, because new accounts must confirm
their email before they can sign in.

1. Sign up at https://resend.com and go to **Domains → Add domain**. Enter
   `mail.ptforge.app` and pick the region closest to you (for example North Virginia).
2. Resend shows a few DNS records (MX and TXT records for SPF, and a TXT record for
   DKIM). Add each one exactly as shown, at the registrar where you bought ptforge.app
   or in Vercel → Domains if Vercel manages its DNS.
3. Add a DMARC record too: type `TXT`, name `_dmarc` (on ptforge.app), value
   `v=DMARC1; p=none; rua=mailto:you@your-email`. `p=none` only reports; tighten it to
   `p=quarantine` after a few weeks of clean reports.
4. Click **Verify** in Resend. DNS can take a few minutes up to a few hours.
5. Resend → **API Keys → Create**: permission "Sending access", domain
   `mail.ptforge.app`. Copy the key (it's shown once).
6. Vercel → Project → Settings → Environment Variables: add `RESEND_API_KEY`
   (Production) and `EMAIL_FROM` = `PTForge <no-reply@mail.ptforge.app>`. Redeploy.
7. Test: sign up on ptforge.app with a real address and check the confirmation arrives
   and isn't in spam.

Preview deployments without the key print emails to the Vercel function logs.

## 7. Sign-in rules

- Passwords: at least 16 characters, checked against known data breaches.
- New accounts confirm their email; invited people are confirmed by the invitation itself.
- Two-step login (authenticator app) is optional but every coach sees a reminder until they
  turn it on at **Account** (`/account`). Backup codes are shown once at setup.
- Sessions: athletes stay signed in for 90 days, renewed whenever they use the app. Anyone with
  a staff role signs in again 7 days after their last sign-in
  (`src/server/auth/session-policy.ts`).
- Resetting a password signs that person out on every other device.

## 8. Clients and the website Apply form

Signing up follows Jacob's prototype:

1. **Apply (Step 1).** A person fills in the public form at `ptforge.app/<business>/join` (or
   the copy embedded in the coach's website) and appears in **Clients** as a **lead**.
   Administrators, managers and the coach they asked for get an email.
2. **Onboarding call.** A coach gets in touch, assigns a trainer, and fills in the **Detailed
   intake (Step 2)** on the client's profile.
3. **Invite to app** sends the client an invitation; when they accept, their login is linked to
   the profile and they become **active**.

Coaches can also add clients by hand (**Add client**; only the name is required). A trainer who
adds a client becomes their trainer automatically. Clients can read their own answers but
only coaches edit them.

**Settings → Website Apply form** turns the form on or off, edits the introduction and the list
of services, chooses which optional questions to ask, and gives you the link and the embed code
(an `<iframe>` that resizes itself). Only `/embed/…` pages may be shown inside other websites.

**Spam protection:** a hidden honeypot field, a minimum time to fill in the form, at most 5
applications per hour from one address and 30 per hour per business, and Cloudflare Turnstile
when it's configured. To turn Turnstile on (recommended before sharing the form widely):

1. In Cloudflare, go to **Turnstile → Add widget**, add the hostnames `ptforge.app` and
   `ptforge.vercel.app`, and choose **Managed**.
2. In Vercel (Production), add `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (the site key) and
   `TURNSTILE_SECRET_KEY` (the secret key), then redeploy.

Without those two variables the form still works, just without the "I'm human" check.

## 9. Exercise library and demo videos

**Exercises** lists the business's own exercises plus PTForge's 57 starter exercises (added by
migration 0007), with the fields from Jacob's prototype: muscle group, lift family, equipment,
movement type, tags and coaching cues. Search covers all of them; click a tag to search for it.
The `sbd` tag (or the "Competition lift" box) marks squat, bench and deadlift, whose loads follow
the SBD unit setting.

- Starter exercises are shared by every business, so they can't be edited directly: **Copy to
  customise** makes the business's own copy, which then replaces the original in its library.
  Administrators can hide all starter exercises with the checkbox above the list.
- Exercises are archived, never deleted, so programs that use them keep working.
- Coaches (administrators, managers, trainers) manage the library; athletes don't see this page.

**Demo videos** can be a link or an upload:

- **Links:** YouTube, Vimeo and Google Drive links play on the exercise page; other links open in
  a new tab. Google Drive videos must be shared as "Anyone with the link" to play.
- **Uploads** go straight from the coach's browser to Cloudflare Stream (up to 200 MB and 10
  minutes each) and play once Cloudflare has processed them. To turn uploads on:
  1. In Cloudflare, open **Stream** and subscribe (about US$5/month per 1,000 minutes stored, plus
     $1 per 1,000 minutes watched).
  2. Create an API token (**My Profile → API Tokens → Create token**) with the permission
     **Account → Stream → Edit**.
  3. In Vercel (Production), add `CLOUDFLARE_ACCOUNT_ID` (shown on the Cloudflare account home
     page) and `CLOUDFLARE_STREAM_API_TOKEN`. Optionally add `CLOUDFLARE_STREAM_CUSTOMER_CODE`, the
     `customer-…` part of a Stream video's embed link. Redeploy.

  Until then the upload option explains that it isn't set up, and links work as usual.

## 10. Programs (training blocks)

Built like Jacob's Builder tab. A **block** (for example "Y1M2") has a number of weeks (1 to 12,
usually 4) and a list of **days**. Each day has **warm-up** items (exercise and dose, such as
"10e") and **exercises** picked from the library, so their videos come with them. Each exercise
has **sets**: reps plus an **RPE target for every week**, or a **backdown** set that is a
percentage lighter than the set before.

- **Build a block for a client:** client profile → **Program** tab → **New block**. Start blank,
  from a template, or from a copy of one of their earlier blocks.
- **Assign it:** **Save & assign to client** in the builder makes it their **current** block; their
  previous current block is marked finished. Drafts are only visible to coaches.
- **Templates:** **Programs** in the top menu. Build one there, or use **Save as template** on any
  client's block. Starting a client's block from a template copies it, so later changes to the
  template don't change blocks already assigned.
- **Athletes** see their current block on their dashboard (phone-friendly): pick a day and a week,
  and they see the warm-up, each exercise's sets, reps and RPE target, and a ▶ Video button.
  **Preview** in the builder shows coaches the same view.
- Blocks are stored as one JSON document per block (`programs.content`, described in
  `src/lib/programs.ts`). Every day, exercise and set has a stable id that workout logs will use.
- Coming next: sending form-check videos for a set, messages with the coach, and progress charts.

### Logging (Jacob's Program tab)

- **Athletes** pick a day and week on their dashboard. For each set they see the reps and RPE
  target, enter the **weight they chose** and their **actual RPE**, and tap **Save**.
  - **Backdown sets** fill in from the set before (e.g. 8% lighter, to the nearest 0.5 kg); the
    athlete can change the number.
  - Weights use the athlete's units: the **SBD** switch for competition lifts, **Other** for the rest.
  - If the coach ticked **Show estimated load**, the athlete sees an estimated range for that lift,
    never the E1RM behind it.
  - **Rate your externals** (sleep, nutrition, stress, energy, 1 to 5) once a week.
  - **No signal at the gym?** Sets saved offline stay on the phone and are sent automatically
    when it reconnects.
  - Athletes can only log on their **current** block.
- **Coaches** open a client's block from **Client → Program → Training log**: the same screen
  with each logged set's **E1RM**, and they can log on the client's behalf. The side panel has
  the client's **current E1RMs** (best of the last two weeks of logged competition lifts, else
  their intake maxes), a **prescribed load calculator** (load = E1RM × chart %), and Jacob's
  **RPE % chart**. All of that is coach-only.
- The chart maths lives in `src/lib/rpe.ts`, copied from Jacob's prototype (interpolation between
  half RPEs, extrapolation past 9 reps and below RPE 4, rounding to 0.5 kg).

## 11. Tablets and phones (Jacob's iPad)

The app is laid out for Jacob's 10.2-inch iPad (8th generation), in both directions, as well as
phones and computers:

- **Portrait (810 px wide):** the menu sits on a second row under the header, so every page is
  one tap away. **Landscape (1080 px):** the full desktop layout. **Phones:** the Menu button.
- **Touch:** buttons, tabs and fields are at least 44 px tall on touch screens, and fields use a
  16 px font so Safari doesn't zoom in when you tap one. Whole client rows are tappable.
- **Wi-Fi only:** the program builder keeps unsaved changes on the device. If the iPad drops off
  Wi-Fi, Save says so; after a reload the builder offers to restore them. Logged sets saved
  offline are sent automatically when the connection comes back.
- **Add to Home Screen:** in Safari, Share → **Add to Home Screen** gives an app icon that opens
  the business full screen, using the logo from Settings.
- Needs **iPadOS 16.4 or later** (Safari's support for the styling the app uses). The 8th
  generation iPad can run iPadOS 18: Settings → General → Software Update.

## 12. Left for phase 1

- Importing Jacob's clients, exercises and 320 videos.
