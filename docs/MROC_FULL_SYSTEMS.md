# MR0C Full Systems

## Scope

This release adds the missing full-system surfaces while preserving the existing License, GetKey, SSH, Auth, Owner/Modder permissions and internal chat. The AI Assistant is intentionally deferred to a separate branch.

## New modules

### Multi-Workspace
- Server Owner can create, switch, rename and archive workspaces.
- Existing Workspace records are preserved in the default workspace (slug = default).
- Kanban boards/cards, announcements, checklist lists/items/templates and asset metadata are scoped to a workspace.
- Archived workspaces are hidden but their data is retained.
- Workspace APIs use the existing Server Owner gate; no new Owner/Modder permissions are granted.

### Plugin Marketplace
- Catalog contains verified, built-in MR0C feature packs.
- Install state is stored per Server Owner in manager_plugin_installations.
- Plugins only open existing, first-party MR0C modules. No arbitrary remote JavaScript, dynamic package loading or untrusted plugin execution is supported.

### Database Explorer
- Read-only metadata and row-count view for an explicit allowlist of tables.
- mroc_database_overview() returns table names, column names/types/nullability and counts only.
- The RPC is SECURITY DEFINER, has a fixed table allowlist, takes no user SQL, and is executable only by service_role.
- The UI never returns License Key values, tokens, secrets or arbitrary row data.

### System Health Score
- Aggregates active product health checks, failed webhook deliveries in the last 24 hours, failed active automation tasks, backup freshness and maintenance state.
- The score is diagnostic and does not execute remediation or change service state.
- Maintenance mode is shown as operational status, not scored as an outage.

## API

- GET /api/workspace?resource=workspaces
- GET /api/workspace?resource=boards|announcements|checklists|templates|assets&workspace_id=...
- POST /api/workspace actions: create-workspace, create-board, create-card, create-announcement, create-checklist, create-checklist-item, save-template
- PATCH /api/workspace actions: rename-workspace, archive-workspace, move-card, toggle-item, update-announcement, update-asset
- DELETE /api/workspace uses resource=workspace|board|card|announcement|checklist|item|template
- POST /api/workspace/assets requires workspace_id in multipart form data.
- GET /api/plugins, POST /api/plugins install/uninstall a catalog entry.
- GET /api/database-explorer returns read-only database overview.
- GET /api/system-health returns health score and checks.
- Public announcement feed defaults to workspace=default; optional workspace slug can be supplied with ?workspace=<slug>.

## Database

Migration 030_full_systems_workspace_plugins_db_explorer is additive:
- Creates manager_workspaces and manager_plugin_installations.
- Adds workspace_id to existing Workspace parent tables.
- Moves all existing Workspace rows into the default workspace without deleting content.
- Creates the read-only database overview RPC.
- RLS is enabled and direct anon/authenticated table access is revoked; application server uses the service role behind requireAdmin.

## Build and release

- GitHub Actions runs npm run build on the full-build branch and pull requests into the existing systems branch.
- Vercel Preview is the deployment target for verification.
- Production must not be promoted until Preview build, role checks, workspace isolation, plugin install/uninstall, database explorer and health endpoint checks pass.
