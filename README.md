# MR0C License Manager v2

Multi-product License Key management dashboard.

Built with **Next.js 15 + TypeScript + Supabase (PostgreSQL)**. Deployable to Vercel.

## Features

- Dynamic product catalog (not hardcoded Website/Extension)
- One key can entitle many products
- Duration input: days / hours / minutes / seconds or permanent
- License clock starts only on **first successful activation**
- Server-side device limit with race-safe registration
- Admin: create / lock / unlock / delete / renew / change device limit
- Product CRUD with delete protection when licenses exist
- Downloadable AI Integration Guide
- Dark modern SaaS dashboard, responsive

## Environment variables (unchanged)

```
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
```

## Setup

### 1. Database migration

In Supabase **SQL Editor**, run:

```
supabase/migrations/001_multi_product_license.sql
```

This migration is additive:

- Does not drop existing `license_keys` rows
- Adds `products`, `license_key_products`, `license_devices`
- Adds duration / activation columns
- Migrates old `product` values (`both` / `website` / `extension`) into the new relation
- Creates / replaces `validate_license_device` RPC

### 2. Admin user

Authentication → Users → create user → set **app_metadata**:

```json
{"role":"admin"}
```

### 3. Local

```bash
cp .env.example .env.local
# fill the three variables
npm install
npm run dev
```

### 4. Vercel

Push to GitHub, import project, set the same three env vars, deploy.

## Validate API

```
POST /api/license/validate
```

```json
{
  "key": "MR0C-...",
  "product_id": "mr0c-extension",
  "device_id": "stable-device-id",
  "device_name": "My Device"
}
```

See `public/AI_LICENSE_INTEGRATION.txt` for full integration docs.

## Deploy notes after upgrade

1. Backup current source and (optional) export license table.
2. Overlay this project on your repo.
3. Run the migration SQL once on Supabase.
4. `npm install` if needed.
5. `npm run build` locally to verify.
6. Deploy to Vercel (env vars already configured).

Admin login mechanism is unchanged (`app_metadata.role === "admin"`).

## Shortlink Manager (inventory / duplicate prevention)

Apply `supabase/migrations/003_license_shortlinks.sql` in the Supabase SQL Editor before deploying this version. The migration adds one shortlink record per License Key and preserves all existing License data.

The Admin sidebar now includes **Shortlink Manager**. It lists every License Key as linked or unlinked and lets an Admin import URLs that have already been shortened. Import format is one row per line:

`LICENSE_KEY | https://your-existing-short-url.example/abc`

Existing records are skipped and never overwritten. The database unique constraint on `license_id` prevents duplicate records even if two imports happen at nearly the same time. This module is an inventory/record-keeping tool only; it does not call Link4M or any other shortlink provider and does not generate URLs.
