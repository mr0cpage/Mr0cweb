# MR0C License Manager

Dark admin dashboard for creating and managing License Keys. Built with Next.js + Supabase, deployable to Vercel.

## Features
- Admin email/password login via Supabase Auth
- Server-side admin role verification (`app_metadata.role === "admin"`)
- Generate keys for both Website + Firefox Extension, or either product
- Configurable expiry (1/7/30/90/365 days or forever)
- Per-key device limit (1–100)
- Revoke/reactivate, renew, change device limit, delete
- Responsive dark dashboard

## 1. Create Supabase project
1. Create a project at https://supabase.com.
2. Open **SQL Editor** and run `supabase/schema.sql`.
3. In **Authentication → Users**, create the admin user with an email and password.
4. Open that user and set **app_metadata** to:
   ```json
   {"role":"admin"}
   ```
   Do not put the role in `user_metadata`; users can edit that themselves.

## 2. Configure environment
Copy `.env.example` to `.env.local` and fill in:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`

Find these under Supabase **Project Settings → API**. Keep the service-role key secret. Never put it in a `NEXT_PUBLIC_` variable or browser code.

## 3. Run locally
```bash
npm install
npm run dev
```
Open http://localhost:3000.

## 4. Deploy to Vercel
1. Push this project to a private GitHub repository.
2. Import the repository in Vercel.
3. Add the same three environment variables in Vercel → Project Settings → Environment Variables.
4. Deploy.

## Important integration note
This project provides the **admin dashboard and key database management**. A separate license-validation endpoint and client integration are still required before a website or Firefox extension can securely activate keys. Device limits also require a device-registration table and server-side activation flow; this dashboard stores the configured limit but does not yet count devices. Do not treat a client-side-only check as secure.

## Security notes
- Only Supabase users whose `app_metadata.role` equals `admin` can use the admin API.
- License table has RLS enabled and no direct browser permissions.
- The service-role key is used only in server API routes.
- Use a strong, unique admin password and enable MFA in Supabase if available.
