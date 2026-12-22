# Comprehensive Production Protocol

These rules govern all work in this repository. Adapt them to Next.js + Supabase while preserving the security intent: browser code must never perform table reads/writes or possess elevated keys, and all authorization decisions must be enforced server-side.

## 1. Strict architecture: backend-only data access

- Golden rule: `Frontend -> Backend / Edge -> Database`. Never allow `Frontend -> Database`.
- No vibe coding: this project enforces a strict backend-first security model.
- Frontend isolation:
  - Never write business logic in Client Components.
  - Never use client-side SDK table methods (`.select`, `.insert`, `.update`, `.delete`) directly in the frontend.
  - Always use Next.js API routes, Server Actions, route handlers, or Edge Functions for all data reads and writes.
- Supabase Auth browser calls (`signUp`, `signOut`, OAuth/session handling) are auth operations, not table access, but data access must remain backend-only.

## 2. Database security and access

- Enable RLS on every table immediately.
- Target posture is deny-by-default: client/anon keys should have zero direct table access.
- All privileged data interaction must occur via `service_role` inside server-side code only.
- Treat the service-role key as root access. Never expose it to the client, logs, commits, screenshots, or browser bundles.
- Only the backend is authorized to perform write operations.
- Authentication:
  - Extract `userId` strictly from the authorization token/session.
  - If the token is invalid or missing, reject immediately.
  - After authentication, explicitly authorize access and return only data the caller is allowed to see.
- RPC lockdown for every new Postgres function:
  - `REVOKE EXECUTE ON FUNCTION function_name(...) FROM public;`
  - `REVOKE EXECUTE ON FUNCTION function_name(...) FROM anon;`
  - Grant execute only to `service_role`, unless a narrower authenticated role is explicitly required and reviewed.
- Existing repository state may still contain transitional user-scoped Supabase queries/RLS policies. Do not expand that pattern. New backend data access should use the service-role server client with explicit authorization. Structural migration to zero-policy RLS is security-sensitive and requires user confirmation first.

## 3. Application security protocols

### Storage

- No public buckets. Never set `public: true`.
- Rename uploaded files to `crypto.randomUUID()` before upload.
- Use signed URLs for retrieval. Never expose direct object paths.

### Payments and webhooks

- Never trust `req.body` directly.
- Always verify provider signatures through the provider SDK.
- If verification fails, return `400` immediately.

### Input validation and rate limiting

- Never trust user input.
- Validate every API input field with Zod or the project's existing strict validators.
- If validation fails, return `400` immediately and do not reach DB logic.
- Add rate limiting to mutation endpoints, especially auth, payment, API-key, and integration endpoints.

### Environment variables

- Never hardcode secrets.
- Use `process.env.*` and keep secrets in `.env.local`/deployment secret stores only.
- Validate required environment variables at startup/build time where practical.

## 4. Error handling and logging

- Never return raw error messages or stack traces to clients in production.
- Wrap API routes in the project's `api()` helper or equivalent try/catch boundary.
- Return generic client-facing errors; log only operational details internally.
- Never log entire user/request/response objects. Log only specific IDs and status messages. Strip PII, secrets, tokens, cookies, IPs, emails, and phone numbers before logging.

## 5. Change management and automation

- Before any change, analyze downstream effects on:
  - data relationships
  - auth flows
  - authorization rules
  - user permissions
  - cross-feature interactions
- Verify with the user before structural changes, large-scale refactors, or security-sensitive modifications.
- Prefer CLI execution for Git, Supabase, and deployment operations.
- Destructive operations are absolute no-go without explicit user confirmation:
  - deleting databases
  - dropping production tables
  - resetting data with active users
  - force-pushing or rewriting git history

## 6. Testing and quality assurance

- A feature is not done until it works locally, the happy path is verified, and existing checks still pass.
- Bug fixes must include a reproduction step.
- Payment, auth, authorization, and deletion changes require extra caution and explicit verification.
- Before every commit:
  - run TypeScript checking (`npx tsc --noEmit`)
  - run lint if configured
  - verify the production build compiles (`npm run build`)
- Treat type errors as runtime errors. Never push code that fails strict checks.

## 7. Compliance/security checklist

Before generating or editing code, verify:

- [ ] Architecture: is frontend code talking to the database? If yes, reject/rework.
- [ ] Auth/Authz: are authentication and least-privilege authorization checks present?
- [ ] Data protection: is sensitive data protected; are input validation and output encoding present; are SQL injection risks controlled?
- [ ] Config: are there hardcoded credentials, tokens, cookies, or secrets?
- [ ] Resilience: are error handling, timeouts, and failure states present?

## Project-specific implementation notes

- Local dev server: `npm run dev` on port `4100`.
- Production check: `npm run build`.
- Typecheck: `npx tsc --noEmit`.
- Supabase migrations live in `supabase/migrations/` and must be applied in order.
- `.env.local` is gitignored and must never be committed.
- eGP scraping requires `NODE_OPTIONS=--use-system-ca`.
- Landing hero banner ratio (approved 2026-12-22): main slider : side promo
  cards = `65fr : 35fr` on `lg+` (`lg:grid-cols-[65fr_35fr]` in
  `components/landing.tsx`). Side cards sit side-by-side below `lg`
  (`grid-cols-2`). Reuse these proportions for any future hero/banner layouts —
  do not rebalance unless the user asks.
