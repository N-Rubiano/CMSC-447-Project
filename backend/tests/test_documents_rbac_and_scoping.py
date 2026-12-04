import inspect
import io
import uuid
from datetime import datetime, timezone
from pathlib import Path

import pytest
from fastapi import HTTPException, UploadFile
from starlette.datastructures import Headers

from app.database import execute_one, execute_write
from app.routers.documents import (
    MAX_DOCUMENT_BYTES,
    delete_document,
    download_document,
    list_documents,
    upload_document,
)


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


def test_documents_rbac_scoping_validation_and_storage(admin_user, sub_user, monkeypatch):
    monkeypatch.setattr("app.routers.documents.sio.emit", _noop_emit)

    now_iso = datetime.now(timezone.utc).isoformat()
    proj_a = f"proj-doc-a-{uuid.uuid4().hex[:8]}"
    proj_b = f"proj-doc-b-{uuid.uuid4().hex[:8]}"
    owner_user = {
        "id": "usr-doc-owner-9999",
        "email": "owner-doc@ci.test",
        "role": "owner",
        "name": "Owner Rep",
        "company": "UMBC",
    }
    created_doc_ids = []

    try:
        execute_write(
            "INSERT INTO projects (id, name, code, status, created_at) VALUES (:id, :name, :code, 'active', :now)",
            {"id": proj_a, "name": "Doc Project A", "code": "DPA", "now": now_iso},
        )
        execute_write(
            "INSERT INTO projects (id, name, code, status, created_at) VALUES (:id, :name, :code, 'active', :now)",
            {"id": proj_b, "name": "Doc Project B", "code": "DPB", "now": now_iso},
        )

        # 1. Subcontractor and Owner cannot upload documents
        for unauthorized in (sub_user, owner_user):
            with pytest.raises(HTTPException) as exc_up:
                _run_sync(
                    upload_document(
                        file=_make_upload("rfi.pdf", b"%PDF-1.4 rfi"),
                        name="RFI 01",
                        category="RFIs",
                        project_id=proj_a,
                        current_user=unauthorized,
                    )
                )
            assert exc_up.value.status_code == 403

        # 2. Upload requires project_id
        with pytest.raises(HTTPException) as exc_no_pid:
            _run_sync(
                upload_document(
                    file=_make_upload("spec.pdf", b"%PDF-1.4 spec"),
                    name="Spec",
                    category="Specifications",
                    project_id=None,
                    current_user=admin_user,
                )
            )
        assert exc_no_pid.value.status_code == 400

        # 3. Reject disallowed dangerous file extensions (.html, .svg, .exe) & oversized payloads
        with pytest.raises(HTTPException) as exc_ext:
            _run_sync(
                upload_document(
                    file=_make_upload("xss.html", b"<script>alert(1)</script>", "text/html"),
                    name="Bad HTML",
                    category="General",
                    project_id=proj_a,
                    current_user=admin_user,
                )
            )
        assert exc_ext.value.status_code == 415

        with pytest.raises(HTTPException) as exc_big:
            _run_sync(
                upload_document(
                    file=_make_upload("huge.pdf", b"x" * (MAX_DOCUMENT_BYTES + 1)),
                    name="Too Huge",
                    category="Specifications",
                    project_id=proj_a,
                    current_user=admin_user,
                )
            )
        assert exc_big.value.status_code == 413

        # 4. Authorized Admin uploads valid PDF with mocked Supabase Storage URL
        stored_urls = []

        def _fake_supa_upload(content, filename, content_type, bucket="documents", label="document"):
            url = f"https://example.supabase.co/storage/v1/object/public/{bucket}/{filename}"
            stored_urls.append(url)
            return url

        deleted_urls = []

        def _fake_supa_delete(public_url, default_bucket="documents"):
            deleted_urls.append(public_url)

        monkeypatch.setattr("app.routers.documents.upload_to_supabase_storage", _fake_supa_upload)
        monkeypatch.setattr("app.routers.documents.delete_from_supabase_storage", _fake_supa_delete)

        doc_a = _run_sync(
            upload_document(
                file=_make_upload("valve_submittal.pdf", b"%PDF-1.4 valve submittal"),
                name="Chilled Water Valve Submittal",
                category="Submittals",
                project_id=proj_a,
                current_user=admin_user,
            )
        )
        created_doc_ids.append(doc_a["id"])
        assert doc_a["project_id"] == proj_a
        assert doc_a["url"] == f"/api/documents/{doc_a['id']}/file"
        assert doc_a["storage_url"].startswith("https://example.supabase.co/storage/v1/object/public/documents/")
        assert Path(doc_a["file_path"]).exists()

        # 5. Project isolation: proj_b does not see proj_a docs; unassigned sub_user gets 403 on proj_a
        docs_a = list_documents(project_id=proj_a, category=None, current_user=admin_user)
        assert any(d["id"] == doc_a["id"] for d in docs_a)

        docs_b = list_documents(project_id=proj_b, category=None, current_user=admin_user)
        assert all(d["id"] != doc_a["id"] for d in docs_b)

        with pytest.raises(HTTPException) as exc_sub_list:
            list_documents(project_id=proj_a, category=None, current_user=sub_user)
        assert exc_sub_list.value.status_code == 403

        with pytest.raises(HTTPException) as exc_sub_dl:
            download_document(doc_id=doc_a["id"], download=1, current_user=sub_user)
        assert exc_sub_dl.value.status_code == 403

        # 6. Authorized file download serves local file cleanly
        resp = download_document(doc_id=doc_a["id"], download=1, current_user=admin_user)
        assert Path(resp.path) == Path(doc_a["file_path"])

        # 7. Subcontractor / Owner cannot delete document
        for unauthorized in (sub_user, owner_user):
            with pytest.raises(HTTPException) as exc_del:
                _run_sync(delete_document(doc_id=doc_a["id"], current_user=unauthorized))
            assert exc_del.value.status_code == 403

        # 8. Authorized delete removes DB record, disk file, and remote Supabase object
        del_res = _run_sync(delete_document(doc_id=doc_a["id"], current_user=admin_user))
        assert del_res["id"] == doc_a["id"]
        assert not Path(doc_a["file_path"]).exists()
        assert deleted_urls == [doc_a["storage_url"]]
        assert execute_one("SELECT id FROM documents WHERE id=:id", {"id": doc_a["id"]}) is None
    finally:
        for did in created_doc_ids:
            row = execute_one("SELECT file_path FROM documents WHERE id=:id", {"id": did})
            if row and row.get("file_path") and Path(row["file_path"]).exists():
                Path(row["file_path"]).unlink(missing_ok=True)
            execute_write("DELETE FROM documents WHERE id=:id", {"id": did})
        execute_write("DELETE FROM audit_logs WHERE project_id IN (:pa, :pb)", {"pa": proj_a, "pb": proj_b})
        execute_write("DELETE FROM projects WHERE id IN (:pa, :pb)", {"pa": proj_a, "pb": proj_b})
