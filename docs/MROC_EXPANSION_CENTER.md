# MR0C 21 — Expansion Center

## New Owner-only modules

- **Customer Directory**: basic customer records with display name, optional email, external reference, tags, status and internal notes.
- **Billing Ledger**: internal invoice/payment status records. This is bookkeeping only; it does not charge cards, connect to a payment gateway, or claim a payment was received.
- **Incident Register & Timeline**: incident title, description, severity, affected product IDs, lifecycle state and a chronological event history.
- **Pricing Plans**: product-linked price plans with one-time, monthly or yearly intervals; records only, not payment collection.
- **Product Dependency Map**: required/optional dependencies between existing products.
- **Customer Segmentation**: customer tags, contact preferences and a basic linked billing history.
- **Experiment Registry**: A/B experiment records with a draft/running/paused/completed lifecycle. It does not allocate production traffic or calculate experiment results.
- **Content Page Drafts**: create, publish or archive internal page records. Publishing here changes the record status only; it does not automatically publish a public website page.
- **API Playground**: read-only GET probes for a fixed allowlist of internal endpoints. No arbitrary URLs, write requests or secrets.
- **Data Quality Review**: advisory checks over loaded records. It never edits or deletes records automatically.

## Existing capabilities intentionally reused

- Feature flag management already exists in Admin Center (product_feature_flags), so Expansion Center does not create a second flag system.
- Product releases, API key management, webhooks, scheduled tasks, support tickets, device history, approvals, activity logs, notifications, backup/restore, analytics, Workspace and Database Explorer remain in their existing modules.

## Additional Platform Studio

- API Schema Registry stores versioned JSON schemas and OpenAPI-compatible documents.
- Integration Directory stores provider metadata and requested scopes only; it does not store credentials or create OAuth sessions.
- FAQ Builder stores draft/published help entries.\n- Media Library stores HTTPS asset metadata and accessibility alt text; files remain hosted at the configured storage provider.
- Export Profiles store safe table/format presets and can export up to 5,000 rows from a fixed, non-secret column allowlist.
- API Consumers tracks applications and their associated products without storing API secrets.
- Media Library stores HTTPS asset metadata and accessibility alt text; it does not upload files itself.\n- Migration 032 creates six additive tables and extends the fixed Database Explorer metadata allowlist.

## API

- GET /api/expansion: load customer, billing, incident, experiment and content-page records.
- POST /api/expansion: create one of those records.
- PATCH /api/expansion: update record status or customer metadata.
- DELETE /api/expansion?resource=...&id=...: delete an explicitly selected record.

All routes require a Server Owner session. The UI and API do not grant permissions to Owner subaccounts or Modders.

## Database

Migration 031_manager_expansion_center creates five additive tables:
- manager_customers
- manager_billing_records
- manager_incidents
- manager_experiments
- manager_content_pages
- manager_pricing_plans
- manager_product_dependencies
- manager_incident_events

RLS is enabled. Direct anon and authenticated access is revoked; the server-side service role accesses these tables only after the Owner session gate. Billing records reference customers with ON DELETE SET NULL. Pricing plans and dependency links reference the existing products catalog; incident timeline events cascade with their incident.

The fixed, read-only mroc_database_overview() allowlist is extended for these tables. Backup and restore include the new records, with customer rows restored before billing records.

## Deployment and migration status

The migration is committed to the MR0C 21 branch but has not been applied to the connected Supabase database. Do not use the new Expansion Center UI until the migration has been reviewed and applied to the intended environment. No Production deployment or PR merge is performed by this change.