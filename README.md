# Spurs Accounts backend

The API listens on `PORT` (default `3000`) and binds to `0.0.0.0`, as required by Render. Local development uses `npm run dev`; production builds with `npm ci && npm run build` and starts with `node dist/server.js`.

## Render deployment

Deploy using [`render.yaml`](./render.yaml). For the `node-accounts-backend.onrender.com` deployment, `APP_URL` and `OIDC_ISSUER` are set to that public origin and its `/api/oidc` issuer. If the public API hostname changes, update both values to match. For the recommended Vercel same-origin setup, use the browser-facing Vercel (or custom-domain) origin for both values; Vercel rewrites `/api/*` to this Render service. See the [OIDC deployment guide](../sdk/js/oidc.md#13-deploying-on-render--vercel) for issuer and cookie configuration.

Render's filesystem is ephemeral, so use an external MySQL or PostgreSQL database for persistent storage; SQLite is intended for local use. Set `DB_CONNECTION` to `mysql`, `pgsql`, or `sqlite`. MySQL and PostgreSQL use `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USERNAME`, and `DB_PASSWORD`; enable `DB_SSL` for providers that require TLS and set `DB_SSL_CA` when a CA certificate is needed. SQLite uses `DB_SQLITE_PATH`.

The Spur VTU mobile OIDC client is provisioned or updated by a database migration as a public PKCE client with the `vtuapp://redirect` URI. Apply it to the production database with `npm run artisan -- migrate`; it has no client secret and must remain public.

Production also requires `APP_KEY` or `JWT_SECRET`, `OIDC_PRIVATE_KEY`, `FRONTEND_URL`, and a non-empty `CORS_ORIGINS` list without `*`. BVN data encryption specifically requires a stable `APP_KEY`; set one even when `JWT_SECRET` is configured, and keep it unchanged after users submit BVNs. Avatar images and KYC documents use the Laravel-style `Storage` facade and the same default disk, selected with `FILESYSTEM_DISK=s3`. They are kept under separate `avatars/` and `kyc/` paths; avatars are served through the API and KYC files remain private. For Backblaze B2, set `AWS_ENDPOINT` to `https://s3.<region>.backblazeb2.com` and `AWS_DEFAULT_REGION` to that same bucket region, plus `AWS_BUCKET` and the bucket-scoped `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`. Local storage can be explicitly enabled in production with `FILESYSTEM_DISK=local` and `FILESYSTEM_ALLOW_LOCAL_IN_PROD=true`, but uploaded files are lost on redeploy or restart. Set `REDIS_URL` to enable durable mail jobs and shared rate-limit storage.

Email delivery uses Resend's HTTPS API in the Render blueprint. Configure `RESEND_API_KEY` and set `MAIL_FROM_ADDRESS` to an address on a domain verified with Resend. `MAIL_FROM_NAME` controls the display name. Run `npm run artisan -- mail:verify` to check that the API key is configured and `npm run artisan -- mail:test --mailer=resend recipient@example.com` to send a delivery test. SMTP remains available by setting `MAIL_MAILER=smtp`.

Admin-site routes under `/api/internal/admin/*` and `/api/internal/stats/*` require the `x-internal-secret` header; they do not use a user session or service token. Call them only from the admin site's server over HTTPS, and never expose the shared key to a browser. Configure a long, random `INTERNAL_SHARED_SECRET` and restrict access at the proxy or network boundary as well. The separate `/api/internal/users/{id}` endpoint continues to use the internal-network and `users:read` service-token checks.

The private `/api/internal/users/{id}/bvn` endpoint returns identity details only after an administrator approves a user's BVN. Spurs Pay should call it server-to-server using the same `INTERNAL_SHARED_SECRET`; never send this credential to the browser.

The admin settings page reads and updates the whitelisted settings through
`/api/internal/admin/settings`. Apply the pending backend migration before using it:

```sh
npm run artisan -- migrate
```

Disabling `registration_enabled` rejects new registrations. `maintenance_mode` is stored
as an operational flag and does not by itself block requests. The Admin-2 Accounts settings
page controls `email_verification_required`; it defaults to false and applies to new
registrations only. When disabled, new accounts are marked verified without sending a code;
existing account verification states are unchanged.

## Checks

```sh
npm ci
npx tsc --noEmit
npm run lint
npm test
npm run build
node dist/lib/core/artisan.js list
```
