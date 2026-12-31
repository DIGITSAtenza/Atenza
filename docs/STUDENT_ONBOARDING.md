# Student onboarding

Apply migration 047 after 046, update the verified release registry and deploy the matching frontend in the same maintenance window. The previous three public registration and linking functions and their private implementation no longer accept browser calls. Existing sessions, profiles, memberships and roles are preserved.

After 052, apply [053](../frontend/supabase/migrations/053_onboarding_email_conflicts.sql) and refresh the [release registry](RELEASE_READINESS.md). If another profile already has the confirmed email, entering an unused ID and submitting details now returns the generic registration failure. Students can retry with the correct ID. The migration leaves existing duplicates for administrator review.

## Verify on staging

- Create an email account, confirm the link, sign in and enter a new seven-digit ID. Check for one active regular membership in DIGITS. Verify that refreshing or submitting twice leaves one profile.
- Sign in with Google using a confirmed address assigned to a regular imported student in another active organization. Enter the matching ID. Verify the existing profile and organization load without requesting new personal details.
- Try a different mailbox on the same domain, a missing email, an inactive organization and an officer profile. Verify no profile is linked and no private information is displayed. Check that administrator accounts cannot be claimed even when the administrator membership is in another organization.
- Interrupt the connection during submission. Reconnect and retry the same ID. The dashboard should open only after profile and role hydration succeeds.
- For an imported student, submit an unused ID with valid details first. Confirm that no second profile exists, then retry with the assigned ID and confirm the original organization loads.

## Account lifecycle verification · 2026-12-31

| Priority | Local finding | Regression check |
| --- | --- | --- |
| High | An unused ID could create a second profile for an imported student's email and prevent linking the intended profile. | Replay the onboarding scenarios with migration 053. Verify the same profile survives repeat submission and a provider change on the same Auth identity. |
| Medium | The reset event could arrive before React mounted, or be lost on reload. | Restore the same recovery session and confirm a new login for the same user does not enter recovery. |
| Medium | A signed-in administrator could open a staff route during recovery or a failed post-reset sign-out. | Visit the admin route in both states. Only the password reset screen should render. This is a client navigation safeguard. Database permissions still apply independently. |

On staging, one temporary student completed password sign-in, a generated recovery link and sign-in with the new password under the same Auth ID. The organization feed returned 403 before linking, 200 after linking, 403 after deactivation, 200 after reactivation and 403 after membership removal, all using the same post-reset session. The test created the profile directly so it could remove the profile, membership and Auth identity afterward. Onboarding writes ran in a disposable database.

The staging Google authorization redirect used the staging Supabase callback. Before rollout, use an approved test account to complete Google consent, sign in by both methods and check for a single Auth identity and student profile. Check actual reset email delivery separately. Deploy the fixes to staging and repeat recovery and onboarding there before promoting them.

## Recovery

The account screen can restart email registration for a corrected address. It does not change an existing Auth identity. Check the inbox and spam folder before resending. The browser waits 60 seconds between resend requests. Supabase may enforce additional limits.

Only the waiting step, resend deadline and account-scoped year and section selections are retained in session storage by onboarding. Re-enter the ID and personal details after a refresh. The database uses the authenticated account's confirmed email. An ID without an eligible exact match gets the same details prompt whether it is new or protected. Students expecting an existing record should ask their organization administrator to verify the assigned address and active membership before proceeding.

After ten unsuccessful or unresolved checks in ten minutes, the account must wait for earlier attempts to expire. The private attempts table records the Auth identifier, time and outcome only. Successful creation and linking also produce organization audit entries. No automatic account reassignment or privilege changes are performed. Resolve assisted cases through the institution's identity verification process.
