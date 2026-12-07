# CFO Desk · Vercel companion

This static site is the hosted finance view for the existing `workspaces/cfo/` role. It keeps the local Coach-runtime console intact and provides a separate, browser-based ledger that works without the laptop API.

## Deploy

- Vercel project: `vos-cfo`
- Git repository: `Vital-OS/coach-dev`
- Root directory: `workspaces/cfo/site`
- The repository's shared Vercel configuration runs `npm run build:workspace:cloud` and serves `dist-workspace-cloud/`.
- The site folder provides that script locally; it copies only the three static site assets into Vercel's output directory.
- Access: Vercel team SSO protection; Supabase login and `profiles.role = 'coach'` are required for data access.

The Supabase URL and publishable key are public client settings. Row-level security protects the ledger. No service-role key or Stripe/PayPal secret is shipped to the browser.

## Data

`cfo_entries` stores manually recorded income, expenses and open items. Stripe and PayPal values can be attributed to an entry, but are not automatically imported. The UI does not send reminders, initiate payments or provide tax advice.

Schema source: `supabase/migrations/20261202140122_cfo_entries.sql`.
