# PunchList Pro — Stakeholder Handoff & Operations Guide

PunchList Pro uses a decoupled architecture so stakeholders can swap databases, switch object storage between Supabase, Cloudflare R2, or AWS S3, and tune upload limits strictly through environment variables—with **zero application code changes**.

---

## 1. Media & Photo Architecture Overview

* **Two-Tier Field Photo Optimization**
  * **Client-side ([`frontend/src/utils/imageCompressor.js`](frontend/src/utils/imageCompressor.js)):** Raster photos (`JPEG`, `PNG`, `WebP`) are EXIF-oriented and compressed on-device into:
    1. **Inspection Full (`url`):** Longest edge capped at `1920px` (or `1280px` under *Field Cellular* preset in **Settings -> Field Defaults**), WebP `0.82` with JPEG fallback (~250–350 KB).
    2. **Grid Thumbnail (`thumbnail_url`):** Longest edge capped at `320px`, WebP `0.75` (~25–40 KB), loaded in tablet/photo grids while lightboxes load `url`.
  * **Server-side Safety Net ([`backend/app/services/image_processor.py`](backend/app/services/image_processor.py)):** Any direct API/curl upload or un-compressed camera photo is normalized on the backend with Pillow (`ImageOps.exif_transpose`) and paired with a `320px` thumbnail automatically.
  * **Blueprint PDF Bypass:** Architectural PDFs bypass image compression completely on both client and server so PDF.js preserves full vector clarity.
* **Metadata-Only Database Rows:** The `pin_photos` table stores `url`, nullable `thumbnail_url`, attribution, and timestamps—never binary BLOBs. Failed DB inserts roll back uploaded objects automatically from bucket storage, and deleting a pin removes its stored photos.

---

## 2. Database Setup, Migrations & Seeding (Separated)

Schema DDL/migrations (`backend/app/database.py` & `backend/migrations/`) are strictly separated from demo/admin seeding (`backend/app/seed.py`).

### Run Schema Migrations
```bash
cd backend
python -m migrations.runner
```

### Seed Initial Administrator & Baseline Workspace
Set credentials via environment variables (never commit real secrets):
```bash
export SEED_ADMIN_EMAIL="admin@yourcompany.com"
export SEED_ADMIN_PASSWORD="ChangeThisStrongPassword!"
export SEED_ADMIN_NAME="Operations Lead"
export SEED_ADMIN_COMPANY="Your Construction Group"

cd backend
python -m app.seed
```
Pass `--demo` (`python -m app.seed --demo`) only when populating sample subcontractor companies for staging/demos. To seed automatically on API startup in ephemeral environments, set `RUN_STARTUP_SEED=true` alongside `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`.

---

## 3. Switching Object Storage Providers (Zero Code Changes)

All uploads (`pin-photos`, `documents`, `blueprints`, `avatars`) route through [`backend/app/services/storage.py`](backend/app/services/storage.py), controlled by `STORAGE_PROVIDER`.

### Option A: Supabase Storage (Default Hosted Setup)
```env
STORAGE_PROVIDER=supabase
SUPABASE_URL=https://<your-project>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<your-service-role-key>
```
Ensure public buckets `pin-photos`, `blueprints`, `documents`, and `avatars` exist (the backend auto-creates missing buckets on first upload if permissions allow).

### Option B: Cloudflare R2 (Zero Egress Cost Scaling)
1. Create an R2 bucket (e.g., `punchlist-media`) and enable Public Access (`https://pub-xxxx.r2.dev` or custom domain).
2. Create an R2 API Token with Object Read & Write permissions.
3. Set `.env` / Vercel Environment Variables:
```env
STORAGE_PROVIDER=s3
S3_ENDPOINT_URL=https://<cloudflare-account-id>.r2.cloudflarestorage.com
S3_REGION=auto
S3_BUCKET_NAME=punchlist-media
S3_ACCESS_KEY=<r2-access-key-id>
S3_SECRET_KEY=<r2-secret-access-key>
S3_PUBLIC_BASE_URL=https://media.your-domain.com
S3_FORCE_PATH_STYLE=true
```
Media is organized cleanly under logical prefixes inside the single bucket (`pin-photos/`, `pin-photos/thumbs/`, `blueprints/`, `documents/`, `avatars/`).

### Option C: AWS S3
1. Create an S3 bucket with public read policy on media prefixes (or CloudFront distribution URL in `S3_PUBLIC_BASE_URL`).
2. Attach an IAM policy allowing `s3:PutObject` and `s3:DeleteObject` on `arn:aws:s3:::<bucket-name>/*`.
3. Set `.env` / Vercel Environment Variables:
```env
STORAGE_PROVIDER=s3
S3_ENDPOINT_URL=https://s3.us-east-1.amazonaws.com
S3_REGION=us-east-1
S3_BUCKET_NAME=punchlist-media
S3_ACCESS_KEY=<aws-access-key-id>
S3_SECRET_KEY=<aws-secret-access-key>
S3_PUBLIC_BASE_URL=https://d123456.cloudfront.net
S3_FORCE_PATH_STYLE=false
```

### Option D: Local Disk (Air-Gapped / Dev)
```env
STORAGE_PROVIDER=local
UPLOAD_DIR=./uploads
```

---

## 4. Environment & Scaling Checklist

1. **Frontend (`frontend/.env`):** Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (if using Supabase Auth), and `VITE_API_URL` (leave empty when hosted on the same Vercel domain).
2. **Backend Limits:** Adjust `MAX_FILE_SIZE_MB` in `.env` for large PDF drawing sets without editing code. *(Note: On Vercel Serverless Functions, individual HTTP request bodies remain subject to platform payload limits; two-tier compression keeps field photos under ~350 KB).*
3. **CORS:** Update `CORS_ORIGIN` (comma-separated origins) whenever attaching a custom domain.
4. **Serverless Bundle Budget:** S3/R2 signing uses Python's standard library (`hmac`/`hashlib`/`urllib`)—do not add heavy SDKs like `boto3` to `requirements.txt` if deploying on Vercel's serverless Python runtime.
