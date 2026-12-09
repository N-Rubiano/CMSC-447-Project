import inspect
import uuid
from datetime import datetime, timezone

from app.database import execute_one, execute_write
from app.routers.pins import (
    assign_pin,
    create_pin,
    get_pin,
    get_pins_by_project,
    get_pins_by_sheet,
    update_pin,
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


def test_pin_assignee_persists_and_enriches_everywhere(admin_user, monkeypatch):
    monkeypatch.setattr("app.routers.pins.sio.emit", _noop_emit)
    now_iso = datetime.now(timezone.utc).isoformat()
    project = execute_one("SELECT id FROM projects LIMIT 1")
    assert project is not None
    project_id = project["id"]

    sheet_id = f"sheet-assign-{uuid.uuid4().hex[:8]}"
    con_id = f"cmp-con-{uuid.uuid4().hex[:8]}"
    sub1_id = f"cmp-sub1-{uuid.uuid4().hex[:8]}"
    sub2_id = f"cmp-sub2-{uuid.uuid4().hex[:8]}"
    usr1_id = f"usr-assign1-{uuid.uuid4().hex[:8]}"
    usr2_id = f"usr-assign2-{uuid.uuid4().hex[:8]}"
    created_pin_ids = []

    try:
        execute_write(
            "INSERT INTO companies (id, name, type, created_at) VALUES (:id, :name, :t, :now)",
            {"id": con_id, "name": "Summit GC", "t": "contractor", "now": now_iso},
        )
        execute_write(
            "INSERT INTO companies (id, name, type, parent_contractor_id, created_at) VALUES (:id, :name, :t, :pcid, :now)",
            {"id": sub1_id, "name": "Metro Plumbing", "t": "subcontractor", "pcid": con_id, "now": now_iso},
        )
        execute_write(
            "INSERT INTO companies (id, name, type, parent_contractor_id, created_at) VALUES (:id, :name, :t, :pcid, :now)",
            {"id": sub2_id, "name": "Mechanical Partners Inc (HVAC & Plumbing)", "t": "subcontractor", "pcid": con_id, "now": now_iso},
        )
        execute_write(
            "INSERT INTO users (id, name, email, role, company, company_id, status, created_at) "
            "VALUES (:id, :name, :email, 'sub_contractor', :comp, :cid, 'active', :now)",
            {
                "id": usr1_id,
                "name": "Marcus Vance",
                "email": f"{usr1_id}@test.local",
                "comp": "Metro Plumbing",
                "cid": sub1_id,
                "now": now_iso,
            },
        )
        execute_write(
            "INSERT INTO users (id, name, email, role, company, company_id, status, created_at) "
            "VALUES (:id, :name, :email, 'sub_contractor', :comp, :cid, 'active', :now)",
            {
                "id": usr2_id,
                "name": "Elena Rostova",
                "email": f"{usr2_id}@test.local",
                "comp": "Mechanical Partners Inc (HVAC & Plumbing)",
                "cid": sub2_id,
                "now": now_iso,
            },
        )
        execute_write(
            "INSERT INTO sheets (id, project_id, sheet_number, name, file_path, created_at, updated_at) "
            "VALUES (:id, :pid, :num, :name, :fp, :now, :now)",
            {
                "id": sheet_id,
                "pid": project_id,
                "num": "E-101",
                "name": "Electrical Sheet",
                "fp": "/uploads/test-plan.pdf",
                "now": now_iso,
            },
        )

        # 1. Create pin assigned to user + subcontractor + contractor
        created = _run_sync(
            create_pin(
                {
                    "project_id": project_id,
                    "sheet_id": sheet_id,
                    "title": "Panel L1 breaker label missing",
                    "discipline": "electrical",
                    "priority": "high",
                    "room_location": "Rom 202",
                    "x_pct": 51.5,
                    "y_pct": 51.4,
                    "assigned_to_user_id": usr1_id,
                    "assigned_contractor_id": con_id,
                    "assigned_subcontractor_id": sub1_id,
                },
                current_user=admin_user,
            )
        )
        pin1_id = created["id"]
        created_pin_ids.append(pin1_id)

        assert created["assigned_to_user_id"] == usr1_id
        assert created["assigned_to_name"] == "Marcus Vance"
        assert created["assigned_subcontractor_name"] == "Metro Plumbing"
        assert created["assigned_contractor_name"] == "Summit GC"
        assert created["assigned_to_company"] == "Metro Plumbing"

        # 2. Insert legacy pin row missing assigned_to_name / assigned_subcontractor_name (simulating earlier DB records)
        legacy_pin_id = f"pin-legacy-{uuid.uuid4().hex[:8]}"
        created_pin_ids.append(legacy_pin_id)
        execute_write(
            "INSERT INTO pins (id, project_id, sheet_id, item_number, title, status, priority, "
            "assigned_to_user_id, assigned_to_name, assigned_to_company, assigned_contractor_id, assigned_subcontractor_id, "
            "x_pct, y_pct, created_at, updated_at) "
            "VALUES (:id, :pid, :sid, 999, 'Legacy Pin', 'open', 'high', :uid, NULL, 'Metro Plumbing', :cid, :scid, 20.0, 30.0, :now, :now)",
            {
                "id": legacy_pin_id,
                "pid": project_id,
                "sid": sheet_id,
                "uid": usr1_id,
                "cid": con_id,
                "scid": sub1_id,
                "now": now_iso,
            },
        )

        proj_pins = get_pins_by_project(
            project_id=project_id,
            status=None,
            discipline=None,
            priority=None,
            search="Marcus",
            current_user=admin_user,
        )
        proj_ids = {p["id"]: p for p in proj_pins}
        assert pin1_id in proj_ids
        assert legacy_pin_id in proj_ids
        assert proj_ids[legacy_pin_id]["assigned_to_name"] == "Marcus Vance"
        assert proj_ids[legacy_pin_id]["assigned_subcontractor_name"] == "Metro Plumbing"
        assert proj_ids[legacy_pin_id]["assigned_contractor_name"] == "Summit GC"

        sheet_pins = get_pins_by_sheet(sheet_id=sheet_id, current_user=admin_user)
        sheet_map = {p["id"]: p for p in sheet_pins}
        assert sheet_map[pin1_id]["assigned_to_name"] == "Marcus Vance"

        single = get_pin(pin_id=pin1_id, current_user=admin_user)
        assert single["assigned_to_name"] == "Marcus Vance"

        # 3. Reassign via POST /api/pins/{id}/assign to new subcontractor company without user_id (clears stale user name)
        reassigned_comp = _run_sync(
            assign_pin(
                pin_id=pin1_id,
                body={"subcontractor_company_id": sub2_id},
                current_user=admin_user,
            )
        )
        assert reassigned_comp["assigned_subcontractor_id"] == sub2_id
        assert reassigned_comp["assigned_subcontractor_name"] == "Mechanical Partners Inc (HVAC & Plumbing)"
        assert reassigned_comp["assigned_to_company"] == "Mechanical Partners Inc (HVAC & Plumbing)"
        assert reassigned_comp["assigned_to_user_id"] is None
        assert reassigned_comp["assigned_to_name"] is None
        assert reassigned_comp["assigned_contractor_id"] == con_id
        assert reassigned_comp["assigned_contractor_name"] == "Summit GC"

        # 4. Update pin via PUT /api/pins/{id} attaching Elena Rostova updates stored assigned_to_name
        updated = _run_sync(
            update_pin(
                pin_id=pin1_id,
                body={"assigned_to_user_id": usr2_id},
                current_user=admin_user,
            )
        )
        assert updated["assigned_to_user_id"] == usr2_id
        assert updated["assigned_to_name"] == "Elena Rostova"
        assert updated["assigned_subcontractor_name"] == "Mechanical Partners Inc (HVAC & Plumbing)"
    finally:
        for pid in created_pin_ids:
            execute_write("DELETE FROM pins WHERE id=:id", {"id": pid})
        execute_write("DELETE FROM sheets WHERE id=:id", {"id": sheet_id})
        execute_write("DELETE FROM users WHERE id IN (:u1, :u2)", {"u1": usr1_id, "u2": usr2_id})
        execute_write("DELETE FROM companies WHERE id IN (:c1, :c2, :c3)", {"c1": sub1_id, "c2": sub2_id, "c3": con_id})
