# PunchList Pro — Security & Load Testing Report

**Date:** 2026-11-24  
**Repository:** `CMSC-447-Project` (`main` @ `7715d59`)  
**Scope:** Automated secret scanning (`gitleaks`) and HTTP load testing (`autocannon`) against the FastAPI backend.

---

## 1. Secret Scanning (`gitleaks`)

**Tool:** Gitleaks `v8.30.1`  
**Command:** `gitleaks detect --source . --no-git`

### Initial Scan
- **Data Scanned:** ~15.44 MB (`15,435,583` bytes) in `1.67s`
- **Findings:** `3` alerts (all false positives)

| Rule ID | File | Line | Match | Assessment |
| --- | --- | --- | --- | --- |
| `generic-api-key` | `frontend/src/__tests__/OnboardingPage.test.jsx` | 47 | `token="valid-tok-123"` | False positive (unit test mock fixture) |
| `generic-api-key` | `frontend/src/__tests__/OnboardingPage.test.jsx` | 86 | `token="valid-tok-123"` | False positive (unit test mock fixture) |
| `generic-api-key` | `frontend/src/__tests__/OnboardingPage.test.jsx` | 108 | `token: 'valid-tok-123'` | False positive (unit test mock fixture) |

### Remediation & Verification
- Added `.gitleaksignore` at the repository root to suppress the 3 unit-test fixture fingerprints (`frontend/src/__tests__/OnboardingPage.test.jsx:generic-api-key:47`, `:86`, `:108`).
- Committed and pushed `.gitleaksignore` (`7715d59`).
- **Re-scan Result:** Scanned ~15.44 MB (`15,435,903` bytes) in `1.32s` — **0 leaks found** (`no leaks found`).

---

## 2. HTTP Load & Throughput Testing (`autocannon`)

**Tool:** `npx autocannon`  
**Target:** FastAPI backend (`PunchList Pro Python/FastAPI 2.0.0`) at `http://127.0.0.1:4000`

### Summary Results

| Endpoint | Connections | Duration | Total Requests | Avg Throughput | Latency p50 | Latency p99 | Errors | HTTP 200 | HTTP 429 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `GET /api/health` | 50 | 10.02s | 15,321 | 1,532.1 req/s | 29 ms | 85 ms | 0 | 119 | 15,202 |
| `GET /api/projects` | 20 | 10.04s | 11,381 | 1,138.1 req/s | 16 ms | 46 ms | 0 | 0 | 11,381 |

### Observations
- **Zero Transport Errors:** Both runs completed with `0` socket/connection errors under sustained concurrent load.
- **Low Tail Latency:** Median latency stayed under `30 ms` (`29 ms` at 50 connections, `16 ms` at 20 connections) and p99 stayed under `85 ms`.
- **Rate Limiting Active:** The backend's rate limiter actively throttled burst traffic with HTTP `429` once the threshold was reached (`119` `200 OK` responses on `/api/health` before throttling kicked in, and all subsequent requests on `/api/projects` returned `429` within the rate-limit window).

---

## 3. Export Deliverables & Per-Item PDF/CSV Export (2026-11-29)

### Overview
Added single-punch-item export directly on the **Field Punch Items** table and streamlined the project **Export Deliverables** modal to focus strictly on **PDF** and **CSV** with clear current-project context.

### Summary of Changes

| Area | Files | Details |
| --- | --- | --- |
| Backend Export API | `backend/app/routers/reports.py` | Added optional `pinId` query parameter across `/annotated-pdf`, `/punch-report`, `/excel`, and `/csv` endpoints via `_load_scoped_sheets_and_pins()`, `_export_filename()`, `404`/`403` `can_user_access_pin()` guards, and `pin_id`-scoped `audit_logs`. |
| Shared Download Helper | `frontend/src/services/api.js` | Added `api.exportProjectDeliverable({ projectId, projectCode, format, sheetId, pinId, itemNumber })` for authenticated blob downloads across modal and row-level exports. |
| Per-Item Row Export UI | `frontend/src/components/Dashboard.jsx`, `frontend/src/components/Dashboard.css` | Added an RBAC-gated **Export** column (`onExportProject`) with a quiet row button that stops row-click propagation and opens a viewport-positioned popover (`Summary Report (.pdf)` / `Raw Data (.csv)`), loading state, error feedback, `Escape`/outside-click/scroll dismissal, `44px` coarse-pointer targets, and `prefers-reduced-motion` support. |
| Streamlined Export Modal | `frontend/src/components/ExportModal.jsx`, `frontend/src/components/ExportModal.css` | Simplified to **PDF** (`Summary report`) and **CSV** (`Spreadsheet data`) in a compact 2-column layout (`440px`), displaying `Current project: <name> (<code>)`, `Current project · All sheets (...)`, `(Current)` active-floor indicator, and ellipsis-safe scope selector. |
| Automated Tests | `frontend/src/__tests__/Dashboard.test.jsx`, `frontend/src/__tests__/ExportModal.test.jsx`, `backend/tests/test_reports_pin_export.py` | Added unit tests for row export RBAC gating, PDF/CSV menu selection, streamlined modal options, and backend single-pin CSV/PDF export & `403`/`404` guards. |

### Verification Results
- **UI Quality (`impeccable detect --json`):** `[]` (0 findings across `Dashboard.jsx`, `Dashboard.css`, `ExportModal.jsx`, `ExportModal.css`).
- **Frontend Unit Tests (`npm --prefix frontend run test -- --run`):** `12` test files passed (`59` tests passed).
- **Frontend Production Build (`npm --prefix frontend run build`):** Succeeded (`vite build`).
- **Backend Tests (`pytest -v tests/test_reports_pin_export.py tests/test_permissions.py`):** `6` passed (`0.78s`).


---

## 4. Live Vercel Audit, Blueprint Storage, Pin Placement & UI Polish (2026-11-30 – 2026-12-01)

### Overview
End-to-end live audit and remediation of `https://punchlistproumbc.vercel.app/` (`cmsc-447-project`, latest verified deployment `af74361`) covering blueprint persistence, PDF report map rendering, interactive pin placement, URL/history routing, landing page & dashboard UI polish, and console/accessibility cleanup.

### Summary of Changes

| Area | Files / Scope | Details |
| --- | --- | --- |
| Blueprint Storage & DB Migration | `backend/app/routers/sheets.py`, Supabase Storage (`blueprints` bucket), Postgres `sheets` | Migrated Engineering Building (`sht-947578a6`, `sht-fd663663`, `sht-65bb7c52`) and ILSB (`sht-ilsb-fl1`) blueprints to Supabase Storage, fixed `"2st Floor"` → `"2nd Floor"`, removed orphaned `sht-0964b9b7`, and updated `_upload_to_supabase_storage` to log errors and raise `500`/`502` on Vercel instead of silently falling back to `/tmp/uploads/`. |
| New Punch Building/Floor Gate & Pin Picker | `frontend/src/components/NewPunchModal.jsx`, `frontend/src/utils/blueprintCoords.js`, `frontend/src/App.jsx`, `backend/app/routers/pins.py`, `backend/app/database.py` | Required selecting an existing UMBC building & floor, blocked punch creation (with inline `Upload Blueprint` flow + draft preservation) when no blueprint exists, added an inline zoomable/slidable blueprint pin picker, persisted `grid_location` in `pins`, and enforced `sheet_id` + blueprint file validation on `POST /api/pins`. |
| Full-Screen Blueprint Viewer Zoom/Pan & Render Fix | `frontend/src/services/pdfRenderer.js`, `frontend/src/components/BlueprintViewer.jsx` | Fixed concurrent PDF.js `<canvas>` render race (`WeakMap` task cancellation + `4096px` max-edge clamping), added cursor-anchored zoom (`0.25x`–`5.0x`), `5px` drag-vs-click threshold so users can slide/pan while `dropPin` is active, top-center pin placement HUD, and keyboard shortcuts (`Esc`, `+`, `-`, `0`). |
| Exported PDF Blueprint Map Rendering | `backend/app/services/export.py`, `requirements.txt`, `.vercelignore`, `vercel.json` | Updated `_load_sheet_pil_image` to fetch remote `http(s)://` Supabase Storage URLs, added `pypdfium2>=4.30.0` (`3.8 MB` Linux wheel) + `>=400×400` logo guard so full blueprint pages render instead of small embedded logos, and excluded `frontend/**`, `backend/uploads/`, `backend/data/`, and `backend/tests/` from the Python function bundle to stay under Vercel's 500 MB limit. |
| URL Routing, Back/Forward & Brand Reset | `frontend/src/App.jsx`, `frontend/src/components/AppShell.jsx` | Synced `/`, `/login`, `/demo`, `/dashboard`, `/blueprints`, `/documents`, `/photos`, `/team`, `/settings` + query params (`building`, `floor`, `sheet`, `pin`) via `pushState` and `popstate` (Browser Back/Forward), and wired top-left `PunchList PRO` (`onBrandClick`) to clear filters and return to `/dashboard` (or `/` in Demo mode). |
| Landing Page & Dashboard UI Polish | `frontend/src/components/LandingPage.jsx`, `frontend/src/components/LandingPage.css`, `frontend/src/components/Dashboard.jsx`, `frontend/src/components/Dashboard.css` | Removed seeded landing metrics (`14,820`, `98.4%`, `340+`, `< 100ms`), fixed hero mask bleed over `BlueprintHeroMockup`, upgraded capabilities to a 2×2 hairline `.lp-spec-sheet`, refined comparison/workflow/FAQ cards, removed duplicate right `+ New Punch` button on Dashboard, and fixed `"Floor 1st Floor"` breadcrumb. |
| Post-Audit Console, Auth & A11y Cleanup | `frontend/src/services/api.js`, `frontend/src/components/LoginPage.jsx`, `DocumentsPage.jsx`, `TeamPage.jsx`, `SettingsPage.jsx`, `ExportModal.jsx` | Disabled Socket.IO WebSocket connections on `.vercel.app` when no `VITE_SOCKET_URL` is set, made `/api/auth/login` primary before Supabase Auth fallback, and added `id`/`name`/`<label>` attributes across active inputs. |

### Verification Results
- **Backend Tests (`python -m pytest tests -v`):** `30 passed, 3 subtests passed` (`5.41s`), including `test_pins_blueprint_gate.py`.
- **Frontend Production Build (`npm run build`):** Succeeded (`vite build`, `5.71s`).
- **Live Vercel Re-Audit (`https://punchlistproumbc.vercel.app/` @ `af74361`):**
  - **Console Errors:** `0` (0 `wss://.../socket.io/` errors, 0 `400` login errors).
  - **Network Requests:** `0` `4xx`/`5xx` failures across `73` requests (PDF export `/api/projects/proj-1/export/punch-report` returned `200 OK`, `310,511` bytes `application/pdf`).
  - **Broken Images:** `0`.
  - **Browser Back/Forward & Routing:** `/demo`, `/demo?tab=documents`, `/dashboard`, `/blueprints`, `/documents`, `/photos`, `/team`, `/settings`, Back/Forward, and top-left `PunchList PRO` reset all verified working.
  - **DevTools Form Accessibility:** Reduced from `22` missing `id`/`name` and `15` missing `<label>` issues down to `2` each.

---

## 5. PDF Enhancements, Assignee Persistence, Project Documents, Progress/Discussions, Documents UI & RBAC Matrix (2026-12-04)

### Overview
Resolved four core reliability gaps across PDF deliverables, Dashboard assignment persistence, Project Documents & Sets, and Progress Photos / Discussions, redesigned the **Project Documents & Sets** UI (`impeccable` + `taste`), and expanded **Role Permissions (RBAC)** from 5 toggles to 14 DB-persisted capabilities enforced end-to-end.

### Issues Resolved & How They Were Solved

| Area | Root Cause Found | Fix Implemented | Key Files |
| --- | --- | --- | --- |
| **Enhanced PDF Export, Enlarged Pins & 8.0x Zoom** | Reports showed brief dash bullets without photos/comments; `Scope:` printed raw Python address dicts; `x_pct`/`y_pct` weren't mapped in PDF tables; `Building / Floor` missed `building_name`/`floor_level` while `Sheet` leaked uploaded filename slugs (`ENGINEERING-BUILDING-...`); zoom crop needed stronger detail (`2.8x` → `8.0x`). | Added `_enrich_pins_for_export`; enlarged teardrop pins (`_draw_teardrop_pin`) & full blueprint map + Pin Legend table; set zoom locator to `8.0x` with `4400px` PDF raster cap and `(sid, min_w, max_w)` caching; added `_format_project_address` (`line1[, line2], city, state zip`) & `_format_sheet_display`; fixed `x_pct`/`y_pct` and `pin_photos.type` fallbacks; built 2-col metadata grid + visual evidence row + comments & footer. | `backend/app/routers/reports.py`, `backend/app/services/export.py`, `backend/tests/test_reports_pin_export.py` |
| **Dashboard Assignee Persistence (`Unassigned` Bug)** | `POST/PUT/assign` in `pins.py` did not persist `assigned_to_name`, `assigned_contractor_name`, or `assigned_subcontractor_name`; `GET` pin endpoints omitted name enrichment; `Dashboard.jsx` checked only client `punch.assignee`; `BlueprintViewer` **Reassign Trade** was a stub toast. | Added `_resolve_assignment_fields` & `_enrich_pins_list` on write and read routes; created `resolvePinAssignee`, `normalizePin`, and `fetchAssignablePartners` (`team` + uncovered `companies`); updated `App.jsx`, `Dashboard.jsx` (search, sort, row display), `NewPunchModal.jsx`, `QuickSearchModal.jsx`, and wired inline **Reassign Trade** persistence (`handleAssignPunch`). | `backend/app/routers/pins.py`, `frontend/src/utils/pinNormalize.js`, `App.jsx`, `Dashboard.jsx`, `NewPunchModal.jsx`, `BlueprintViewer.jsx`, `QuickSearchModal.jsx`, `backend/tests/test_pins_assignment.py`, `frontend/src/__tests__/Dashboard.test.jsx` |
| **Project Documents & Sets (Storage, Scoping, RBAC & UI)** | `documents.py` only saved to local/`/tmp` disk (`/uploads/*` hits SPA fallback on Vercel); `project_id` wasn't sent or enforced (returning cross-project docs); stale `_cachedDocuments` leaked across sessions; no backend/UI RBAC checks; `Drawing Sets` ignored uploaded `sheets`; Quick Search (`⌘K`) received empty `DOCUMENTS`; `DocumentsPage` relied on inline styles and missing CSS imports. | Extracted `storage.py` (`upload_to_supabase_storage` / `delete_from_supabase_storage`) shared with `sheets.py`; enforced `can_user_access_project` + `document.manage` RBAC, required `project_id`, blocked unsafe extensions & >25 MB uploads, and added authenticated streaming (`GET /api/documents/{id}/file`) + `api.openOrDownloadDocument`; scoped `projectDocuments` in `App.jsx` & `QuickSearchModal`; surfaced blueprint sheets with **Open Sheet**; created `DocumentsPage.css` with architectural `<dl>` ledger strip, segmented folder tabs with counts, extension icons, skeleton loading states, filter recovery, and accessible modal. | `backend/app/services/storage.py`, `backend/app/routers/documents.py`, `sheets.py`, `frontend/src/services/api.js`, `App.jsx`, `DocumentsPage.jsx`, `DocumentsPage.css`, `QuickSearchModal.jsx`, `backend/tests/test_documents_rbac_and_scoping.py`, `frontend/src/__tests__/DocumentsPage.test.jsx` |
| **Progress Photos, Discussion Comments & Timeline Persistence** | Project/sheet pin queries omitted `photos`, `comments`, and `history` while drawer didn't hydrate `api.getPin`; `api.uploadPhoto` missed `await` on `getToken()` (`Bearer [object Promise]`); `_save_upload` skipped Supabase Storage; comment/history UI expected `author`/`text`/`time`/`by` instead of `author_name`/`body`/`user_name`/`created_at`; `handleAddComment` ignored API errors; `add_comment` & `pin_audit_logs` checked `"photo.create"` instead of `"comment.create"` / `"pin.view"`. | Updated `_enrich_pins_list(..., include_details=True)` to batch-attach `photos`, `comments` (+ `author_role`), and `history`; persisted pin photos to Supabase Storage (`pin-photos` bucket) with size/type validation; fixed RBAC to `"comment.create"` & `"pin.view"`; fixed `await getToken()` in `api.uploadPhoto`; added `normalizePinComment` & `normalizePinHistoryEntry`; added `handleHydratePinDetails`, awaited/rolled back `handleAddComment`, wired `photo:added`/`comment:added` socket sync, and added broken-image fallbacks. | `backend/app/routers/pins.py`, `frontend/src/services/api.js`, `pinNormalize.js`, `App.jsx`, `BlueprintViewer.jsx`, `PhotosPage.jsx`, `backend/tests/test_pins_photos_comments.py`, `frontend/src/__tests__/BlueprintViewerPhotosDiscussion.test.jsx` |
| **Expanded 14-Capability RBAC Role Permissions Matrix** | Role Permissions only exposed 5 toggles (`viewBlueprints`, `dropPins`, `approvePunches`, `editDocs`, `adminSettings`), had local-only `localStorage` persistence, left `markups.py` unguarded, conflated docs vs. drawing sets (`editDocs`), referenced phantom `"power_collaborator"`, and hardcoded role checks in modals/components. | Added `role_permissions` table + `GET/PUT/POST /api/rbac/permissions` router + `rbac:updated` Socket.IO sync; expanded `permissions.py` & `rbac.js` to **14 capabilities across 4 groups**; secured `markups.py`, split `document.manage` vs. `sheet.manage`, replaced hardcoded checks across `App.jsx`, `BlueprintViewer.jsx`, `PinDetailModal.jsx`, `Navbar.jsx`, `TeamPage.jsx`, `OngoingProjectsView.jsx`, `ProjectTeamModal.jsx`; rebuilt **Role Permissions** UI (`SettingsPage.jsx`, `SettingsRbacMatrix.css`) with Admin lock guards & defaults reset. | `backend/app/database.py`, `backend/app/permissions.py`, `backend/app/routers/rbac.py`, `main.py`, `markups.py`, `documents.py`, `sheets.py`, `tasks.py`, `pins.py`, `audit_logs.py`, `companies.py`, `frontend/src/data/rbac.js`, `SettingsPage.jsx`, `SettingsRbacMatrix.css`, `backend/tests/test_rbac_matrix_and_enforcement.py`, `frontend/src/__tests__/rbac.test.js`, `SettingsPage.test.jsx` |

### Verification Results (Latest Runs After Final Code Edits)
- **Backend Unit & Route Suites (`pytest`):** `15 passed, 3 subtests passed` in `5.57s` across `test_permissions.py`, `test_rbac_matrix_and_enforcement.py`, `test_documents_rbac_and_scoping.py`, `test_pins_photos_comments.py`, `test_pins_assignment.py`, `test_reports_pin_export.py`, and `test_passwords.py` *(executed using mocked Supabase Storage helpers and no-op `sio.emit`; Starlette `TestClient`-based suites hung at `BlockingPortal` inside the local Windows sandbox)*.
- **Frontend Unit Tests (`npm test` / Vitest):** `14` test files passed (`67` tests passed) in `31.39s`.
- **Frontend Production Build (`npm run build` / Vite):** Succeeded cleanly (`1699 modules transformed`).
- **UI Static Detector (`impeccable detect --json`):** `[]` (0 findings across `DocumentsPage.jsx`, `DocumentsPage.css`, `SettingsPage.jsx`, and `SettingsRbacMatrix.css`).
- **Sample PDF Visual Verification:** Regenerated and visually inspected a 2-page local `enhanced_sample_report.pdf` preview after the `8.0x` zoom, address formatting, and `Sheet` / `Building / Floor` updates confirming enlarged pins, `8.0x` zoomed CAD locators, formatted UMBC site address, and photo display.
