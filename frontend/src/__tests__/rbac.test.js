import { describe, it, expect, beforeEach } from 'vitest';
import {
  hasCapability,
  saveRolePermissions,
  hydrateRolePermissions,
  resetRolePermissionsLocal,
  ROLE_PERMISSIONS,
  CAPABILITY_KEYS,
} from '../data/rbac';

describe('RBAC Capability Enforcement — All 6 Roles & 14 Capabilities', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('defines 14 capabilities across all 6 canonical roles', () => {
    expect(CAPABILITY_KEYS.length).toBe(14);
    expect(ROLE_PERMISSIONS.length).toBe(6);
    for (const row of ROLE_PERMISSIONS) {
      for (const cap of CAPABILITY_KEYS) {
        expect(typeof row[cap]).toBe('boolean');
      }
    }
  });

  it('enforces granular least-privilege defaults across all 6 roles', () => {
    // Subcontractor
    expect(hasCapability('sub_contractor', 'viewBlueprints')).toBe(true);
    expect(hasCapability('sub_contractor', 'uploadPhotos')).toBe(true);
    expect(hasCapability('sub_contractor', 'updateWorkStatus')).toBe(true);
    expect(hasCapability('sub_contractor', 'postComments')).toBe(true);
    expect(hasCapability('sub_contractor', 'dropPins')).toBe(false);
    expect(hasCapability('sub_contractor', 'manageMarkups')).toBe(false);
    expect(hasCapability('sub_contractor', 'assignPunches')).toBe(false);
    expect(hasCapability('sub_contractor', 'approvePunches')).toBe(false);
    expect(hasCapability('sub_contractor', 'closeAndDeletePins')).toBe(false);
    expect(hasCapability('sub_contractor', 'editDocs')).toBe(false);
    expect(hasCapability('sub_contractor', 'manageBlueprints')).toBe(false);
    expect(hasCapability('sub_contractor', 'exportReports')).toBe(false);
    expect(hasCapability('sub_contractor', 'manageTeam')).toBe(false);
    expect(hasCapability('sub_contractor', 'adminSettings')).toBe(false);

    // Owner Representative
    expect(hasCapability('owner', 'viewBlueprints')).toBe(true);
    expect(hasCapability('owner', 'postComments')).toBe(true);
    expect(hasCapability('owner', 'exportReports')).toBe(true);
    expect(hasCapability('owner', 'uploadPhotos')).toBe(false);
    expect(hasCapability('owner', 'dropPins')).toBe(false);
    expect(hasCapability('owner', 'editDocs')).toBe(false);
    expect(hasCapability('owner', 'approvePunches')).toBe(false);
    expect(hasCapability('owner', 'adminSettings')).toBe(false);

    // Architect & Inspector
    expect(hasCapability('architect', 'dropPins')).toBe(true);
    expect(hasCapability('architect', 'manageMarkups')).toBe(true);
    expect(hasCapability('architect', 'editDocs')).toBe(true);
    expect(hasCapability('architect', 'manageBlueprints')).toBe(false);
    expect(hasCapability('field_inspector', 'dropPins')).toBe(true);
    expect(hasCapability('field_inspector', 'manageMarkups')).toBe(true);
    expect(hasCapability('field_inspector', 'editDocs')).toBe(false);
  });

  it('persists overrides, protects locked admin safeguards, and resets cleanly', () => {
    const updated = ROLE_PERMISSIONS.map((r) => {
      if (r.role === 'field_inspector') return { ...r, dropPins: false, exportReports: true };
      if (r.role === 'admin') return { ...r, adminSettings: false };
      return { ...r };
    });
    saveRolePermissions(updated);

    expect(hasCapability('field_inspector', 'dropPins')).toBe(false);
    expect(hasCapability('field_inspector', 'exportReports')).toBe(true);
    // Facility Admin self-lock safeguard cannot strip adminSettings
    expect(hasCapability('admin', 'adminSettings')).toBe(true);

    resetRolePermissionsLocal();
    expect(hasCapability('field_inspector', 'dropPins')).toBe(true);
    expect(hasCapability('field_inspector', 'exportReports')).toBe(false);

    hydrateRolePermissions([{ role: 'sub_contractor', exportReports: true }]);
    expect(hasCapability('sub_contractor', 'exportReports')).toBe(true);
  });
});
