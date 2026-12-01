from datetime import datetime, timezone
import uuid

from app.database import execute_write


def test_create_pin_requires_sheet_with_blueprint(client, admin_headers, admin_user):
    now = datetime.now(timezone.utc).isoformat()
    project_id = "proj-1"

    # 1. Missing sheet_id -> 400
    res_missing = client.post(
        "/api/pins",
        json={"project_id": project_id, "title": "Leak without sheet"},
        headers=admin_headers,
    )
    assert res_missing.status_code == 400

    # 2. Non-existent sheet_id -> 400
    res_unknown = client.post(
        "/api/pins",
        json={"project_id": project_id, "sheet_id": "sht-does-not-exist", "title": "Leak on missing sheet"},
        headers=admin_headers,
    )
    assert res_unknown.status_code == 400

    # 3. Sheet exists without file_path/image_url -> 400
    empty_sheet_id = f"sht-empty-{uuid.uuid4().hex[:6]}"
    execute_write(
        """INSERT INTO sheets (id, project_id, sheet_number, name, discipline, version, building_id, building_name, floor_level, created_at, updated_at)
           VALUES (:id, :pid, 'A-999', 'Empty Sheet', 'architectural', 'Rev 1', 'academic-iv', 'Academic IV', '2nd Floor', :now, :now)""",
        {"id": empty_sheet_id, "pid": project_id, "now": now},
    )
    res_empty = client.post(
        "/api/pins",
        json={"project_id": project_id, "sheet_id": empty_sheet_id, "title": "Leak on empty sheet"},
        headers=admin_headers,
    )
    assert res_empty.status_code == 400

    # 4. Sheet with uploaded blueprint file_path -> 201
    valid_sheet_id = f"sht-valid-{uuid.uuid4().hex[:6]}"
    execute_write(
        """INSERT INTO sheets (id, project_id, sheet_number, name, discipline, version, file_path, building_id, building_name, floor_level, created_at, updated_at)
           VALUES (:id, :pid, 'M-204', 'Academic IV 2nd Floor', 'mechanical', 'Rev 1', 'https://example.com/plan.pdf', 'academic-iv', 'Academic IV', '2nd Floor', :now, :now)""",
        {"id": valid_sheet_id, "pid": project_id, "now": now},
    )
    res_ok = client.post(
        "/api/pins",
        json={
            "project_id": project_id,
            "sheet_id": valid_sheet_id,
            "title": "Hot water supply leak",
            "priority": "Critical",
            "discipline": "mechanical",
            "room_location": "Room 204, Men's Restroom, Sink Station 2",
        },
        headers=admin_headers,
    )
    assert res_ok.status_code == 201
    assert res_ok.json()["sheet_id"] == valid_sheet_id
