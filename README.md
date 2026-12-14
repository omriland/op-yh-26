# יחפ״צ — מערכת מתנדבים ואירועים

Hebrew-only RTL web app for Yahpaz volunteer / event management.

## Stack

- Vite + React + TypeScript
- Supabase (Auth + Postgres + RLS)
- Netlify (static hosting)
- Resend (email — after custom domain)

## Local setup

```bash
npm install
cp .env.example .env.local
# fill VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_GOOGLE_MAPS_API_KEY
npm run dev
```

Local Vite prefers **http://localhost:5175** (5173/5174 are often other apps). The Google Maps key must allow `http://localhost:5175/*` and `http://127.0.0.1:5175/*` in Cloud Console (plus existing 5173 / yahpz.com), or the map and Places autocomplete fail locally while production still works.

## Storybook

A local-only component browser (Hebrew, right-to-left, Field / Command theme switch in the toolbar). Nothing is published.

```bash
npm run storybook        # http://localhost:6006
npm run build-storybook  # static build into storybook-static/ (git-ignored)
```

Inside Storybook, `src/lib/supabase` is replaced by an offline mock (`.storybook/mocks/supabase.ts`): reads return empty data, writes return an error, and no request reaches Supabase. To show a component as a signed-in user, set the story parameter `auth: { role: 'shift_lead' }` (roles: `responder`, `shift_lead`, `admin`, `super_admin`).

## Hosting

- Netlify site: https://yahpaz-2026.netlify.app
- Custom domain (configured on Netlify): **yahpz.com** (+ `www.yahpz.com`)
- Supabase project: `yahpaz-2026` (`rtvizpsfvtjowbimugns`, `eu-central-1`)

### Cloudflare DNS for `yahpz.com`

Keep nameservers on Cloudflare. In the zone DNS, add:

| Type | Name | Content | Proxy |
|---|---|---|---|
| A | `@` | `75.2.60.1` | DNS only (grey cloud) until SSL issues |
| CNAME | `www` | `yahpaz-2026.netlify.app` | DNS only |

After records propagate, Netlify provisions TLS for `https://yahpz.com`.

### Email (Resend)

Invite emails send from verified domain **`send.yahpz.com`**
(`אבן דרך - יחפ״צ <noreply@send.yahpz.com>`). DNS: DKIM + SPF/MX on Cloudflare (zone `yahpz.com`).

**How invites send:** Edge Function `admin-users` uses Auth `generateLink({ type: 'invite' })`
then Resend’s HTTP API (secret `RESEND_API_KEY` on the Supabase project). This bypasses
Supabase’s built-in mailer rate limit. Invite links create a session immediately — the SPA
captures `type=invite` / `?set_password=1` and forces **בחירת סיסמה** before the app shell.
Password-reset uses the same set-password gate (`PASSWORD_RECOVERY` / `set_password`).

Optional Auth SMTP (Dashboard → Authentication → SMTP) for reset/confirm templates:

| Setting | Value |
|---|---|
| Host | `smtp.resend.com` |
| Port | `587` |
| User | `resend` |
| Pass | Resend API key scoped to `send.yahpz.com` |
| Sender email | `noreply@send.yahpz.com` |
| Sender name | `אבן דרך - יחפ״צ` |

Auth URL config:

| Setting | Value |
|---|---|
| Site URL | `https://yahpz.com` |
| Redirect URLs | `https://yahpz.com/**`, `https://yahpaz-2026.netlify.app/**`, `http://localhost:5173/**` |

Edge secrets: `RESEND_API_KEY`, `INVITE_REDIRECT_TO=https://yahpz.com/`

Privileged invite/deactivate: Supabase Edge Function `admin-users` (service role stays
server-side). Admin UI covers `משתמשים` + `הגדרות` (districts / event types / roads /
vehicle kinds) via RLS.

## Design system — "רשומה"

`design-system-design-instructions/` is the binding source of truth for everything visual. Read `00-how-to-use.md` before writing UI code.

Implementation lives in three layers:

| File | Contains |
|---|---|
| `src/styles/tokens.css` | Raw palette + the semantic layer for both theme contexts (`data-theme="field"` / `"command"`), spacing, radii, motion |
| `src/styles/base.css` | Reset, document defaults, type-scale utilities, accessibility primitives, reduced motion |
| `src/styles/components.css` | Buttons, fields, stamps, ledger rows, cards, table, shell, states |

Rules that must hold: components consume **semantic tokens only** (never raw palette), CSS **logical properties only** (no `left`/`right`), every UI string in Hebrew, stamps for statuses only.

Three traps worth knowing before touching the visual layer:

- **A themed subtree must own its text color.** The Field token set is declared on `:root` and `[data-theme]` sets `color: var(--text-primary)`. Without both, any element that does not set `color` explicitly inherits it from `<body>` — which sits outside every theme, so the variable is undefined and the text falls back to pure black. That failure is invisible on paper and unreadable on navy.
- **IBM Plex Mono carries no Hebrew glyphs.** Registry values that can contain Hebrew (callsigns, patrol numbers, `142 ק״מ`) must not be set in it or they fall back mid-string. `monoClass()` in `src/lib/format.ts` decides this per value; `LedgerRow` applies it automatically.
- **Colors are machine-verified.** `npm run contrast` checks every pairing declared in `02-color.md`, plus four known traps that must keep failing (amber ink on white, Command tints above 8%, Field `--stroke-strong` below ~0.5). Run it after any color change and update `scripts/contrast-check.mjs` in the same change.

## Docs

- Spec: `docs/superpowers/specs/2026-08-09-yahpaz-volunteers-events-design.md`
- Infra plan: `docs/superpowers/plans/2026-08-09-yahpaz-infra-bootstrap.md`
