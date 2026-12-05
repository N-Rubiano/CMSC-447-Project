"""
seed.py — Standalone idempotent database seeding for PunchList Pro.

Kept strictly separate from schema creation & SQL migrations (`database.py`).
Usage:
    cd backend
    python -m app.seed            # Seed admin (from SEED_ADMIN_* env vars) + baseline project
    python -m app.seed --demo     # Also insert optional demo workspace sample records
"""
import argparse
import os
import uuid
from datetime import datetime, timezone

from .config import settings
from .database import execute_one, execute_write, init_db


def seed_admin_account(
    email: str | None = None,
    password: str | None = None,
    name: str | None = None,
    company: str | None = None,
) -> bool:
    """
    Create or update the initial administrator account when credentials are provided
    via arguments or environment variables (`SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`).
    Returns True if an admin account was ensured, False if skipped due to missing env vars.
    """
    admin_email = (email or os.getenv("SEED_ADMIN_EMAIL") or "").strip().lower()
    admin_password = password or os.getenv("SEED_ADMIN_PASSWORD") or ""
    admin_name = (name or os.getenv("SEED_ADMIN_NAME") or "Facility Administrator").strip()
    admin_company = (company or os.getenv("SEED_ADMIN_COMPANY") or "UMBC Facility Operations").strip()

    if not admin_email or not admin_password:
        return False

    now_iso = datetime.now(timezone.utc).isoformat()
    is_pg = settings.use_postgres

    upsert_company = (
        "INSERT INTO companies (id,name,type,trade,created_at) VALUES (:id,:name,:type,:trade,:now) ON CONFLICT (id) DO NOTHING"
        if is_pg
        else "INSERT OR IGNORE INTO companies (id,name,type,trade,created_at) VALUES (:id,:name,:type,:trade,:now)"
    )
    execute_write(
        upsert_company,
        {
            "id": "cmp-gc-1",
            "name": admin_company,
            "type": "owner",
            "trade": "Facility Management",
            "now": now_iso,
        },
    )

    table_name = "public.users" if is_pg else "users"
    existing_admin = execute_one(
        f"SELECT id, email FROM {table_name} WHERE LOWER(email) = :email",
        {"email": admin_email},
    )

    import bcrypt as _bcrypt

    pw_hash = _bcrypt.hashpw(admin_password.encode("utf-8"), _bcrypt.gensalt(12)).decode("utf-8")
    if existing_admin:
        execute_write(
            f"UPDATE {table_name} SET role='admin', status='active', must_reset_password=FALSE, "
            "company=:comp, company_id='cmp-gc-1', updated_at=:now WHERE LOWER(email)=:email",
            {"comp": admin_company, "now": now_iso, "email": admin_email},
        )
    else:
        execute_write(
            f"INSERT INTO {table_name} (id,name,email,role,company,company_id,password_hash,status,must_reset_password,created_at,updated_at) "
            "VALUES (:id,:name,:email,'admin',:comp,'cmp-gc-1',:pw,'active',FALSE,:now,:now)",
            {
                "id": str(uuid.uuid4()),
                "name": admin_name,
                "email": admin_email,
                "comp": admin_company,
                "pw": pw_hash,
                "now": now_iso,
            },
        )
    return True


def seed_baseline_workspace() -> None:
    """Ensure baseline organization & canonical default project exist cleanly (no user deletion)."""
    now_iso = datetime.now(timezone.utc).isoformat()
    is_pg = settings.use_postgres

    upsert_company = (
        "INSERT INTO companies (id,name,type,trade,created_at) VALUES (:id,:name,:type,:trade,:now) ON CONFLICT (id) DO NOTHING"
        if is_pg
        else "INSERT OR IGNORE INTO companies (id,name,type,trade,created_at) VALUES (:id,:name,:type,:trade,:now)"
    )
    upsert_project = (
        "INSERT INTO projects (id,name,code,address,status,created_at) VALUES (:id,:name,:code,:address,:status,:now) ON CONFLICT (id) DO NOTHING"
        if is_pg
        else "INSERT OR IGNORE INTO projects (id,name,code,address,status,created_at) VALUES (:id,:name,:code,:address,:status,:now)"
    )

    execute_write(
        upsert_company,
        {
            "id": "cmp-gc-1",
            "name": "UMBC Facility Operations",
            "type": "owner",
            "trade": "Facility Management",
            "now": now_iso,
        },
    )
    execute_write(
        upsert_project,
        {
            "id": "proj-1",
            "name": "UMBC Campus & Harbor Point",
            "code": "UMBC-2026",
            "address": "1000 Hilltop Circle, Baltimore, MD 21250",
            "status": "active",
            "now": now_iso,
        },
    )


def seed_demo_data() -> None:
    """Insert optional sample partner companies and demo project if explicitly invoked."""
    seed_baseline_workspace()
    now_iso = datetime.now(timezone.utc).isoformat()
    is_pg = settings.use_postgres

    upsert_company = (
        "INSERT INTO companies (id,name,type,trade,created_at) VALUES (:id,:name,:type,:trade,:now) ON CONFLICT (id) DO NOTHING"
        if is_pg
        else "INSERT OR IGNORE INTO companies (id,name,type,trade,created_at) VALUES (:id,:name,:type,:trade,:now)"
    )
    for comp in [
        {"id": "cmp-sub-1", "name": "Metro Plumbing", "type": "subcontractor", "trade": "Plumbing", "now": now_iso},
        {"id": "cmp-sub-2", "name": "Apex Concrete", "type": "subcontractor", "trade": "Concrete", "now": now_iso},
        {"id": "cmp-sub-3", "name": "Summit Electric", "type": "subcontractor", "trade": "Electrical", "now": now_iso},
    ]:
        execute_write(upsert_company, comp)


def main() -> None:
    parser = argparse.ArgumentParser(description="PunchList Pro database seeder")
    parser.add_argument("--demo", action="store_true", help="Include sample subcontractor companies")
    args = parser.parse_args()

    init_db()
    seed_baseline_workspace()
    admin_seeded = seed_admin_account()
    if args.demo:
        seed_demo_data()

    print(
        f"Seeding complete (baseline workspace ensured; admin seeded={'yes' if admin_seeded else 'skipped — set SEED_ADMIN_EMAIL & SEED_ADMIN_PASSWORD'})."
    )


if __name__ == "__main__":
    main()
