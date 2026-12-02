import inspect
import uuid
from datetime import datetime, timezone

import pytest
from fastapi import HTTPException

from app.database import execute_one, execute_write
from app.routers.reports import export_csv, export_punch_report


def _run_sync(result):
    if inspect.iscoroutine(result):
        try:
            result.send(None)
        except StopIteration as exc:
            return exc.value
        raise RuntimeError("Coroutine suspended unexpectedly")
    return result


def test_single_pin_export_csv_pdf_and_rbac(admin_user, sub_user):
    now_iso = datetime.now(timezone.utc).isoformat()
    project = execute_one("SELECT id FROM projects LIMIT 1")
    assert project is not None
    project_id = project["id"]

    sheet = execute_one("SELECT id FROM sheets WHERE project_id=:pid LIMIT 1", {"pid": project_id})
    created_sheet = False
    if sheet is None:
        sheet_id = f"sheet-test-{uuid.uuid4().hex[:8]}"
        execute_write(
            "INSERT INTO sheets (id, project_id, sheet_number, name, created_at, updated_at) "
            "VALUES (:id, :pid, :num, :name, :now, :now)",
            {"id": sheet_id, "pid": project_id, "num": "T-101", "name": "Test Sheet", "now": now_iso},
        )
        created_sheet = True
    else:
        sheet_id = sheet["id"]

    pin1_id = f"pin-exp-{uuid.uuid4().hex[:8]}"
    pin2_id = f"pin-exp-{uuid.uuid4().hex[:8]}"

    try:
        execute_write(
            "INSERT INTO pins (id, project_id, sheet_id, item_number, title, discipline, room_location, description, priority, status, x_pct, y_pct, created_at, updated_at) "
            "VALUES (:id, :pid, :sid, :num, :title, :discipline, :loc, :desc, :prio, :status, :x, :y, :now, :now)",
            {
                "id": pin1_id,
                "pid": project_id,
                "sid": sheet_id,
                "num": 9901,
                "title": "Single Export Target Pin",
                "discipline": "Mechanical / plumbing & Fire Protection",
                "loc": "Gate 1 — North Mechanical Corridor",
                "desc": "Verify damper clearance and duct sealing.",
                "prio": "High",
                "status": "open",
                "x": 25.0,
                "y": 35.0,
                "now": now_iso,
            },
        )
        execute_write(
            "INSERT INTO pins (id, project_id, sheet_id, item_number, title, discipline, priority, status, x_pct, y_pct, created_at, updated_at) "
            "VALUES (:id, :pid, :sid, :num, :title, :discipline, :prio, :status, :x, :y, :now, :now)",
            {
                "id": pin2_id,
                "pid": project_id,
                "sid": sheet_id,
                "num": 9902,
                "title": "Unrelated Second Pin",
                "discipline": "Plumbing",
                "prio": "Low",
                "status": "open",
                "x": 55.0,
                "y": 65.0,
                "now": now_iso,
            },
        )

        # CSV single-pin export
        csv_res = _run_sync(
            export_csv(
                project_id=project_id,
                sheetId=None,
                buildingId=None,
                floorLevel=None,
                pinId=pin1_id,
                current_user=admin_user,
            )
        )
        assert csv_res.status_code == 200
        assert "Pin_9901_" in csv_res.headers.get("Content-Disposition", "")
        csv_body = csv_res.body.decode("utf-8")
        assert "Single Export Target Pin" in csv_body
        assert "Unrelated Second Pin" not in csv_body

        # PDF single-pin export
        pdf_res = _run_sync(
            export_punch_report(
                project_id=project_id,
                sheetId=None,
                buildingId=None,
                floorLevel=None,
                pinId=pin1_id,
                current_user=admin_user,
            )
        )
        assert pdf_res.status_code == 200
        assert pdf_res.media_type == "application/pdf"
        assert "Pin_9901_" in pdf_res.headers.get("Content-Disposition", "")
        assert pdf_res.body.startswith(b"%PDF")

        # RBAC: sub_contractor cannot export
        with pytest.raises(HTTPException) as exc_sub:
            _run_sync(
                export_csv(
                    project_id=project_id,
                    sheetId=None,
                    buildingId=None,
                    floorLevel=None,
                    pinId=pin1_id,
                    current_user=sub_user,
                )
            )
        assert exc_sub.value.status_code == 403

        # Missing pinId returns 404
        with pytest.raises(HTTPException) as exc_missing:
            _run_sync(
                export_csv(
                    project_id=project_id,
                    sheetId=None,
                    buildingId=None,
                    floorLevel=None,
                    pinId="pin-does-not-exist",
                    current_user=admin_user,
                )
            )
        assert exc_missing.value.status_code == 404
    finally:
        execute_write("DELETE FROM pins WHERE id IN (:p1, :p2)", {"p1": pin1_id, "p2": pin2_id})
        if created_sheet:
            execute_write("DELETE FROM sheets WHERE id=:sid", {"sid": sheet_id})
