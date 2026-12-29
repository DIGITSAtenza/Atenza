# Student onboarding

Apply migration 047 after 046, update the verified release registry and deploy the matching frontend in the same maintenance window. The previous three public registration and linking functions and their private implementation no longer accept browser calls. Existing sessions, profiles, memberships and roles are preserved.

## Verify on staging

- Create an email account, confirm the link, sign in and enter a new seven-digit ID. Check for one active regular membership in DIGITS. Verify that refreshing or submitting twice leaves one profile.
- Sign in with Google using a confirmed address assigned to a regular imported student in another active organization. Enter the matching ID. Verify the existing profile and organization load without requesting new personal details.
- Try a different mailbox on the same domain, a missing email, an inactive organization and an officer profile. Verify no profile is linked and no private information is displayed. Check that administrator accounts cannot be claimed even when the administrator membership is in another organization.
- Interrupt the connection during submission. Reconnect and retry the same ID. The dashboard should open only after profile and role hydration succeeds.

## Recovery

The account screen can restart email registration for a corrected address. It does not change an existing Auth identity. Check the inbox and spam folder before resending. The browser waits 60 seconds between resend requests. Supabase may enforce additional limits.

Only the waiting step, resend deadline and account-scoped year and section selections are retained in session storage by onboarding. Re-enter the ID and personal details after a refresh. The database uses the authenticated account's confirmed email. An ID without an eligible exact match gets the same details prompt whether it is new or protected. Students expecting an existing record should ask their organization administrator to verify the assigned address and active membership before proceeding.

After ten unsuccessful or unresolved checks in ten minutes, the account must wait for earlier attempts to expire. The private attempts table records the Auth identifier, time and outcome only. Successful creation and linking also produce organization audit entries. No automatic account reassignment or privilege changes are performed. Resolve assisted cases through the institution's identity verification process.
