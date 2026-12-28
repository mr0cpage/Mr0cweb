# MR0C Production Source Protection

## Enabled in this branch
- Next.js production browser bundles remain minified by the production compiler.
- Browser source maps are disabled (`productionBrowserSourceMaps: false`).
- `X-Powered-By` is disabled.
- Baseline response headers: HSTS, MIME sniffing protection, clickjacking protection, strict referrer policy, and restricted browser permissions.
- `npm run security:scan` checks deployable browser assets for source maps and common private credential patterns.

## Security boundaries
- HTML, CSS, and browser JavaScript are always inspectable. Minification is not encryption and obfuscation cannot make client code secret.
- Keep service-role keys, AI provider keys, SMTP credentials, signing secrets, and privileged database operations on the server only. Never prefix private variables with `NEXT_PUBLIC_`.
- Treat Supabase anon/publishable keys as public identifiers; protect data with RLS and server-side authorization.
- Every API route must authenticate the user and authorize the requested action on the server. Hiding a UI control is not authorization.
- Rotate credentials that were ever committed to Git or shipped in a browser bundle.
- The scanner is heuristic and may need extension as the application adds providers or secrets.

## Deployment verification
Run `npm run build` then `npm run security:scan`. Inspect generated `.next/static` and production response headers after deployment. This change does not alter Supabase policies or rotate existing credentials.
