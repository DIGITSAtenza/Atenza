import { readFileSync } from 'node:fs'

/** @param {string} path */
export const read = path => readFileSync(new URL(path, import.meta.url), 'utf8').replaceAll('\r\n', '\n')
export const files = [
  '001_rls_and_functions.sql', '002_admin_and_bulk.sql', '003_allow_null_password_hash.sql',
  '004_announcements.sql', '005_analytics.sql', '006_google_link.sql', '007_role_access.sql',
  '008_one_active_role_per_user.sql', '009_attendance_scan_unique.sql', '009_scan_local_timezone.sql',
  '010_offline_sync_and_reviews.sql', '011_scan_owner_required.sql', '012_admin_bulk_delete.sql',
  '013_delete_event.sql', '014_organizations_foundation.sql', '015_memberships.sql',
  '016_org_scoped_rls.sql', '016b_org_scope_rpcs.sql', '017_provisioning.sql',
  '018_event_gate_admin_tier.sql', '019_sanctions.sql', '021_scan_reconciliation.sql',
  '022_officer_role_self_read.sql', '023_read_indexes.sql', 'permissions.sql',
  '024_profile_registration.sql', '025_scan_codes.sql', '026_finance_foundations.sql',
  '027_finance_assessments.sql', '028_finance_ledger.sql', '029_station_verification.sql',
  '030_attendance_cases.sql', '031_review_clearance.sql', '032_attendance_stations.sql',
  '033_attendance_release_guards.sql', '034_non_digits_clearance.sql', '035_event_creation.sql', '036_event_lifecycle.sql',
  '037_p0_access_hardening.sql', '038_p1_integrity_fixes.sql', '039_attendance_reporting.sql', '040_attendance_reviews.sql', '041_sanctions.sql', '042_attendance_stations.sql', '043_organization_administration.sql', '044_student_import.sql', '045_release_readiness.sql', '046_admin_provisioning_metadata.sql', '047_student_onboarding.sql', '048_release_safeguards.sql', '049_profile_email_permissions.sql', '050_organization_workspace.sql', '051_announcements_permissions.sql', '052_analytics_isolation_and_permissions.sql',
  '053_onboarding_email_conflicts.sql',
  '054_security_access_hardening.sql',
  '055_finance_eligible_active_guard.sql',
]
/** @param {string} name */
export const migration = name => {
  const body = read(name === 'permissions.sql' ? name : '../migrations/' + name).replaceAll(/^(BEGIN|COMMIT);\s*$/gim, '')
  return `-- ${name}\n${body}`
}
