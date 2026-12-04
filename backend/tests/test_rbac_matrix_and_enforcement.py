import inspect
import io
import uuid
from datetime import datetime, timezone

import pytest
from fastapi import HTTPException, UploadFile
from starlette.datastructures import Headers

from app.database import execute_one, execute_write
from app.permissions import (
    DEFAULT_CAPABILITY_MATRIX,
    has_permission,
    reset_role_permissions_matrix,
)
from app.routers.documents import delete_document, upload_document
from app.routers.markups import create_markup, delete_markup, get_markups
from app.routers.rbac import get_rbac_permissions, reset_rbac_permissions, update_rbac_permissions, RbacMatrixPayload
from app.routers.sheets import upload_pdf_sheets


def _run_sync(result):
    if inspect.iscoroutine(result):
        try:
            result.send(None)
        except StopIteration as exc:
            return exc.value
        raise RuntimeError("Coroutine suspended unexpectedly")
    return result


async def _noop_emit(*args, **kwargs):
    return None


class _SyncUploadFile(UploadFile):
    async def read(self, size: int = -1) -> bytes:
        return self.file.read(size)


def _make_upload(filename: str, content: bytes, content_type: str = "application/pdf") -> UploadFile:
    return _SyncUploadFile(
        filename=filename,
        file=io.BytesIO(content),
        headers=Headers({"content-type": content_type}),
    )


def test_rbac_matrix_persistence_lock_and_reset(admin_user, sub_user, monkeypatch):
    from app.routers import rbac as rbac_router

    monkeypatch.setattr(rbac_router.sio, "emit", _noop_emit)
    reset_role_permissions_matrix()

    try:
        # Authenticated read returns all 6 roles × 14 capabilities
        data = get_rbac_permissions(current_user=sub_user)
        assert len(data["permissions"]) == 6
        assert len(data["groups"]) == 4

        # Non-admin cannot modify or reset RBAC matrix
        with pytest.raises(HTTPException) as exc:
            _run_sync(
                update_rbac_permissions(
                    RbacMatrixPayload(permissions=DEFAULT_CAPABILITY_MATRIX),
                    current_user=sub_user,
                )
            )
        assert exc.value.status_code == 403

        with pytest.raises(HTTPException) as exc_reset:
            _run_sync(reset_rbac_permissions(current_user=sub_user))
        assert exc_reset.value.status_code == 403

        # Admin toggles field_inspector exportReports -> True and tries stripping admin.adminSettings -> False (must stay locked True)
        modified = []
        for row in DEFAULT_CAPABILITY_MATRIX:
            copy_row = dict(row)
            if copy_row["role"] == "field_inspector":
                copy_row["exportReports"] = True
            if copy_row["role"] == "admin":
                copy_row["adminSettings"] = False
            modified.append(copy_row)

        saved = _run_sync(
            update_rbac_permissions(RbacMatrixPayload(permissions=modified), current_user=admin_user)
        )
        admin_row = next(r for r in saved["permissions"] if r["role"] == "admin")
        inspector_row = next(r for r in saved["permissions"] if r["role"] == "field_inspector")
        assert admin_row["adminSettings"] is True
        assert inspector_row["exportReports"] is True
        assert has_permission({"role": "field_inspector"}, "report.export") is True

        # Reset restores canonical defaults
        restored = _run_sync(reset_rbac_permissions(current_user=admin_user))
        restored_insp = next(r for r in restored["permissions"] if r["role"] == "field_inspector")
        assert restored_insp["exportReports"] is False
        assert has_permission({"role": "field_inspector"}, "report.export") is False
    finally:
        reset_role_permissions_matrix()


def test_markups_and_docs_vs_blueprints_rbac(admin_user, monkeypatch):
    from app.routers import documents as doc_router
    from app.routers import markups as markup_router
    from app.routers import sheets as sheet_router

    monkeypatch.setattr(doc_router.sio, "emit", _noop_emit)
    monkeypatch.setattr(markup_router.sio, "emit", _noop_emit)
    monkeypatch.setattr(sheet_router.sio, "emit", _noop_emit)
    monkeypatch.setattr(doc_router, "upload_to_supabase_storage", lambda *a, **kw: None)
    monkeypatch.setattr(doc_router, "delete_from_supabase_storage", lambda *a, **kw: None)
    monkeypatch.setattr(sheet_router, "_upload_to_supabase_storage", lambda *a, **kw: None)

    reset_role_permissions_matrix()

    pid = f"proj-rbac-{uuid.uuid4().hex[:6]}"
    sheet_id = f"sht-rbac-{uuid.uuid4().hex[:6]}"
    arch_id = f"usr-arch-{uuid.uuid4().hex[:6]}"
    owner_id = f"usr-owner-{uuid.uuid4().hex[:6]}"
    outsider_id = f"usr-out-{uuid.uuid4().hex[:6]}"
    now = datetime.now(timezone.utc).isoformat()

    arch_user = {"id": arch_id, "name": "Architect Lead", "role": "architect", "company": "AIA Partners"}
    owner_user = {"id": owner_id, "name": "Owner Rep", "role": "owner", "company": "UMBC"}
    outsider_user = {"id": outsider_id, "name": "Outside Inspector", "role": "field_inspector", "company": "QA Co"}

    execute_write(
        "INSERT INTO users (id, name, email, role, company, status, created_at, updated_at) VALUES (:id, :name, :email, 'architect', 'AIA Partners', 'active', :now, :now)",
        {"id": arch_id, "name": "Architect Lead", "email": f"{arch_id}@test.local", "now": now},
    )
    execute_write(
        "INSERT INTO projects (id, name, code, status, created_at) VALUES (:id, 'RBAC Project', 'RBAC-1', 'active', :now)",
        {"id": pid, "now": now},
    )
    execute_write(
        "INSERT INTO sheets (id, project_id, sheet_number, name, created_at, updated_at) VALUES (:id, :pid, 'A-101', 'Plan', :now, :now)",
        {"id": sheet_id, "pid": pid, "now": now},
    )
    execute_write(
        "INSERT INTO project_members (id, project_id, user_id, role, created_at) VALUES (:id, :pid, :uid, 'architect', :now)",
        {"id": f"pm-{uuid.uuid4().hex[:6]}", "pid": pid, "uid": arch_id, "now": now},
    )

    created_doc_id = None
    try:
        # 1. Owner cannot create/delete markups (403)
        with pytest.raises(HTTPException) as exc_mk:
            _run_sync(create_markup(sheet_id, {"type": "cloud", "data": {}}, current_user=owner_user))
        assert exc_mk.value.status_code == 403

        # 2. Non-project-member field inspector cannot read markups on an unassigned project (403)
        with pytest.raises(HTTPException) as exc_out:
            get_markups(sheet_id, current_user=outsider_user)
        assert exc_out.value.status_code == 403

        # 3. Architect project member can create, view, and delete markups cleanly
        mk = _run_sync(create_markup(sheet_id, {"type": "cloud", "data": {"r": 10}}, current_user=arch_user))
        assert mk["type"] == "cloud"
        listed = get_markups(sheet_id, current_user=arch_user)
        assert any(m["id"] == mk["id"] for m in listed)
        _run_sync(delete_markup(mk["id"], current_user=arch_user))

        # 4. Documents vs Blueprints split: Architect can upload/delete Project Docs (document.manage)
        #    while blocked from Blueprint Drawing Set upload (sheet.manage = False by default)
        uploaded = _run_sync(
            upload_document(
                file=_make_upload("rfi-spec.pdf", b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF"),
                name="RFI-099 Door Hardware",
                category="RFIs",
                project_id=pid,
                current_user=arch_user,
            )
        )
        created_doc_id = uploaded["id"]
        assert execute_one("SELECT id FROM documents WHERE id=:id", {"id": created_doc_id}) is not None

        with pytest.raises(HTTPException) as exc_sheet:
            _run_sync(
                upload_pdf_sheets(
                    project_id=pid,
                    file=_make_upload("drawing.pdf", b"%PDF-1.4\n%%EOF"),
                    current_user=arch_user,
                )
            )
        assert exc_sheet.value.status_code == 403

        _run_sync(delete_document(created_doc_id, current_user=arch_user))
        created_doc_id = None
    finally:
        reset_role_permissions_matrix()
        if created_doc_id:
            execute_write("DELETE FROM documents WHERE id=:id", {"id": created_doc_id})
        execute_write("DELETE FROM markups WHERE sheet_id=:sid", {"sid": sheet_id})
        execute_write("DELETE FROM sheets WHERE id=:sid", {"sid": sheet_id})
        execute_write("DELETE FROM project_members WHERE project_id=:pid", {"pid": pid})
        execute_write("DELETE FROM projects WHERE id=:pid", {"pid": pid})
        execute_write("DELETE FROM users WHERE id=:uid", {"uid": arch_id})
