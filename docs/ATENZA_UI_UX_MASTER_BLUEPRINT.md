# Atenza UI/UX Redesign Master Blueprint

**Decision record:** Q1–Q107 accepted. **Next deliverable:** interactive prototype with synthetic data, followed by visual review before integration. This document describes the target experience. Route references identify existing integration points, not proof of feature completion.

**Design test:** Can a student find their ID in one tap, can an officer identify their next task, and can either return to where they left off? Put common actions first. Reveal the rest in context. Use familiar social navigation, academic information hierarchy, wallet-style identification, bank-style payment review and practical administration tables. Keep Atenza the platform and DIGITS the active organization. (Q10, Q23, Q96–Q102, Q107)

## 1. One account, five destinations (Q1–Q22)

| Destination | Primary job | Contextual tools |
|---|---|---|
| Home | Read the most important update and act on it | Personal shortcuts, feed filters, saved items; right rail for upcoming events, private reminders and organization |
| Events | Find today’s activity or check attendance | Today when applicable, otherwise Upcoming; Past, My Attendance, management tools. Selected event details on wide screens. |
| QR | Present My ID or start an authorized scan | Students go straight to ID. Officers choose My ID, Scan Attendance, payment identification or clearance verification according to grants. |
| Finance | Understand what is owed and what to do next | My Finances, Collections, Clearance, Management. Students see personal records and eligibility. Management expands into obligations, requests and accounting. |
| Menu | Find occasional tasks and management tools | Profile, role-specific shortcut grid, Management Center, Administration, settings, help, logout |

**Desktop:** left-aligned Atenza mark and search, five centered tabs, then permitted Create actions, notification bell and profile. Provide tooltips, visible focus and a persistent active marker. The left rail follows the active destination. Group Personal and Management separately. The right rail carries relevant deadlines, previews and pending work. Give tables and analytics the full available width. In focused scanning, replace general navigation with controls and recent scans.

**Mobile:** compact top bar with brand, search, notifications and profile. Fixed bottom tabs with text labels; slightly larger filled maroon QR control integrated into the bar. Put local tabs above content. Use a two-column shortcut grid and expandable sections in Menu. Account switching, privacy, appearance, help and logout belong in the profile menu. Reuse destinations behind shortcuts; do not create alternate workflows.

**Everywhere:** signed-in users land on Home without a dashboard choice. The same officer can view personal payments and manage collections without changing identity. Label whose record is open. Show counts for actionable queues and dots for updates, never balances in global navigation. Search only permitted events, announcements, tools, personal transactions and authorized member, attendance and reference records. Notifications open the relevant record. Recheck access when opening any link.

### Responsive layout contract (Q18–Q19, Q30, Q59, Q80, Q99)

| CSS width | Layout |
|---|---|
| 1440+ | Full header, contextual left rail, 640–720px feed, right rail |
| 1200–1439 | Compact three columns; drop optional rail before content becomes cramped |
| 1024–1199 | Header, left rail and content |
| 768–1023 | Compact navigation and expandable panels |
| 480–767 | Mobile header, bottom bar, single column |
| 320–479 | Compact mobile; wrap actions, retain labels and full record access |

Use 64px desktop header, 56px mobile header, 64px mobile navigation plus safe-area inset. Left rail 260–300px, right 280–320px. Use the space available to the component, including at 200% zoom. Reserve room for fixed controls and the keyboard. Convert ordinary rows to labeled cards on mobile. For dense comparisons use a keyboard-accessible scroll region with the existing `tableWrap` preset.

## 2. Visual system (Q23–Q34, Q90, Q95, Q100, Q103)

Replace decorative backgrounds with neutral surfaces, thin boundaries, restrained shadows and clear hierarchy. Use `frontend/public/atenza.svg` for the platform and `frontend/public/img/digits-nav-logo.svg` or `digits_logo.png` for DIGITS. Support per-organization name, cover, logo, accent and publishing identity. Use supplied institutional artwork only. Keep core navigation and semantic colors consistent across organizations.

| Surface | Light | Dark |
|---|---|---|
| Canvas | `#F2F4F7` | `#18191A` |
| Header and content | `#FFFFFF` | `#242526` |
| Text | `#1C1E21` | `#E4E6EB` |
| Secondary text | `#606770` | `#B0B3B8` |
| Dividers | `#E4E6EB` | `#3E4042` |

Default to system appearance and remember overrides. Brand fill `#800020`, pressed/hover `#650019`, accent `#F2C14E`. Semantic starting colors: green `#16803C`, amber `#B45309`, red `#DC2626`, blue `#2563EB`. Derive contrast-tested foregrounds, focus rings and control borders for each surface; pair every status with an icon and text. Gold is an accent. Keep brand fill and link tokens separate.

- Plus Jakarta Sans: titles 24–28px bold, section headings 18–20px semibold, card titles 16–18px semibold, body 15–16px regular, supporting text 13–14px. Financial totals 24–32px bold, tabular figures. Use scalable units.
- Content cards: 12–16px radius, 16–24px padding, 16px gaps. Use a card for an independent item. Group related fields and table rows without nested card stacks. Primary controls 44–48px high. Lucide icons, consistent weight and optional photo avatars with initials fallback.
- Shared components: navigation shell, search, filters, buttons, fields, cards, avatars, badges, tables, approval rows, scanner outcomes, amount summaries, dialogs, sheets, notifications, skeletons, empty and recovery states. Extend the React/Tailwind presets in `frontend/src/lib/ui.ts` and shared theme tokens. Use one permission-aware destination registry for desktop, mobile, search and shortcuts.
- Motion: press 80–120ms, hover 120–150ms, dropdown 150–180ms, dialog and toast 180–220ms, sidebar 180–220ms, mobile sheet 220–280ms. Prefer interruptible transitions. Respect reduced motion; never delay repeated tasks. The attendance cooldown is a timed operational state, independent of animation.
- Canonical labels: Home, My ID, Scan Attendance, Management Center, Administration, Finance, Sync & Reviews. Use concise English with localization-ready strings and Philippine time.

## 3. Screen inventory and migration map (Q6–Q9, Q21, Q32, Q51–Q64, Q97–Q98)

Current paths are from `frontend/src/App.tsx`. Preserve bookmarks and Android deep links when moving content. Redirect retired entry points to their new owner after session and organization checks.

| Current entry points | Target and regression requirement |
|---|---|
| `/`, `/dashboard-picker` | Personalized Home; redirect the picker to Home. Keep timely reminders and the next event action. |
| `/login`, `/signin`, `/reset-password`, `/register-email`, `/register`, `/link-profile` | Desktop identity panel and sign-in form; mobile single column. Preserve Google sign-in, verified email, password reset, registration and supervised imported-profile linking. |
| `/events`, `/events/:eventId`, `/archive` | Discovery, event workspace and history. Preserve event status, targeting and session schedules. |
| `/my-qr`, `/generate-qr`, `/scan`, `/offline` | My ID, Scan Attendance, Sync & Reviews; keep old QR compatibility, recovery and replay. |
| `/finance`, `/finance/desk`, `/sanctions` | Personal breakdown and one operational Finance workspace. Preserve distinction between assessed, held, settled and remaining amounts. |
| `/finance/test` | Retain isolated finance rehearsal; role selection is synthetic only. |
| `/announcements`, `/notifications` | Feed, publishing and notification history. Preserve links to specific records. |
| `/officer`, `/analytics` | Management Center, approval inbox and Reports Center. Keep representative access scoped. |
| `/admin`, `/admin/officers`, `/bulk-import` | Administration, member directory, role assignments, semesters, enrollment, import preview and audit. |
| `/settings` | Profile, organization switching, privacy, appearance, accessibility, data usage, help and onboarding replay. |
| `/super-admin`, `/super-admin/org/:orgId` | Dedicated platform console; maintain the platform-level guard. |

**New surfaces:** saved items, organization pages, member profiles, global search, publisher drafts, moderation, approval inbox, station mode and the redesign preview need explicit navigation and data integration. Existing routes do not imply that these capabilities already exist.

## 4. Home, posts and profiles (Q35–Q50)

1. Order emergency advisories, up to three active expiring pins, personal time-sensitive reminders, then recent eligible posts chronologically. Filters: All, Announcements, Events, Saved. Private reminders never appear as organization posts.
2. Support announcements, events, reminders, financial notices, emergency advisories, polls, albums and achievements. A post shows organization identity, time, type, content, optional media or files and relevant actions. Save announcements, events, documents and reminders. Allow captions, image optimization, storage limits, registration links and permitted downloads.
3. Draft → preview audience → publish now or schedule in Philippine time → optional expiration. Event creation can publish and notify; subsequent edits update the linked post. Target everyone, years, sections, participants, officers or selected students. Verify audience on retrieval and delivery.
4. Allow Like, Love, Celebrate and Support. Track views and explicit acknowledgment independently, with audience totals and targeted reminders. Comments default off. Publishers can enable, close and moderate discussions; include reporting. Personal posts, friends, stories and reels are outside scope; defer private messaging.
5. Organization pages: cover, identity, Posts, About, Events and Officers, plus mission, contacts, academic year and history. Personal profile: optional photo and cover, Overview, Attendance and Finance. Public-facing fields are limited to permitted basic details. Private tabs require ownership or a specific operational grant.

## 5. Roles and management (Q4, Q17, Q36, Q51–Q64, Q101)

| Role or grant | Primary tools | Boundaries |
|---|---|---|
| Student | Feed, My ID, events, own attendance, payments, receipts, requests and clearance | Own sensitive records only |
| Class / Year Representative | Authorized scans, assigned campaign collections and remittances, post submission | Section/year scope. No payment confirmation, sanctions collection or consolidated clearance collection. |
| Secretary / Deputy Secretary | Official posts and authorized officer tools | Clearance access requires separate assignment. |
| President, VP, PIO, Deputy PIO | Official publishing and permitted event management | Admin-tier page access does not confer unrestricted financial authority. |
| Treasurer, Deputy Treasurer, Auditor, Deputy Auditor | Collections, verification, financial notices, reconciliation and authorized reports | No self-processing. Enforce distinct approvers for exceptions. |
| Designated clearance officer | Live eligibility and paper release | No balances or payment history without additional authority. |
| Organization administrator | Member management, enrollment, assignments, settings and publishing | Admin status alone cannot confirm payments. |
| Super administrator | Platform and organization provisioning | Remains a separate console. No automatic right to handle money. |

Use the current membership, role, organization and explicit grants for each operation. Enforce at the server as well as the interface. Reconcile current announcement permission differences with the approved publication matrix before enabling publishing. Switching organizations clears the previous context, search results and private details. The detailed financial rules in [Finance and Clearance](FINANCE_AND_CLEARANCE.md) govern all finance entry points.

- **Management Center:** Overview, Members, Events & Attendance, Finance & Clearance, Posts & Announcements, Reports & Analytics, Organization Settings. Surface today's operations and unresolved queues before statistics. The approval inbox filters registration, transfers, remittances, contributions, exceptions and submitted posts. Open the original workflow to decide.
- **Members:** All, Officers, Pending, Archived. Search by name or ID; filter by period, year, section, role, verification, enrollment and account state. Desktop side panel or mobile detail screen retains the previous list position. Authorized tabs include attendance, finances, enrollment, appointments and history. Show the role matrix before assignment. Preview bulk enrollment, section moves, verification, announcements, exports, assessments and archiving; show affected count, failures and audit reference.
- **Event workspace:** Overview, Attendance, Finance, Announcements, Reports, Settings. Link directly to the same scanner, collection and reporting tools. Create menu on desktop or contextual plus on mobile: post, event, poll, campaign, collection or semester, permission permitting.
- **Finance:** Personal summary first, breakdown and receipts on demand. Collections groups cash, GCash and remittances. Clearance groups desk, masterlist and release history. Management groups membership, campaigns, sanctions, case review, transactions, reconciliation, turnover and reports.
- **Reports:** Attendance by event, person, section, absence and lateness; financial collections, outstanding balances, sanctions, remittances and clearance; organization membership, enrollment, officers and audit. Share semester, year, section and event filters with preview, PDF, Excel and print where appropriate. Audit history filters actor, action, date and affected record.
- **Administration:** General, People & Access, Operations, Data Management and Advanced. Separate daily actions from ownership and restricted controls. Keep verification distinct from suspension and preserve financial history when archiving.

## 6. ID, scanning and high-volume stations (Q13–Q14, Q22, Q65–Q79)

**Identity.** My ID shows photo or initials, name, student ID, section, verified status and expandable high-contrast QR. No financial data. Target a revocable opaque personal token; support older event QR codes during transition. Require server resolution and revocation handling before cutover. Cache the authenticated student's own ID for offline presentation; remove on logout. Provide brightness and wake-lock options when supported. Officers verify identity before acting.

**Attendance.** Suggest the current Philippine-local event and session. Confirm AM/PM In/Out before opening the camera. Keep purpose, session and connectivity visible. Provide camera selection, flash, manual ID, image upload and external keyboard scanner support. Use the existing attendance write and replay paths. The server determines eligibility, session, duplicates and cutoff. Show recorded, late, duplicate, saved offline, invalid, ineligible and outside-window results with text and icons. Use optional independent tone and vibration settings. After each scan show **Ready in 3 seconds → 2 → 1**, with progress and input lock. Reset only after the full cooldown. Show recent activity, uploaded/queued counts and a link to review. Avoid mixing officers' pending records.

**Payments.** Identification only selects a student. Review selected items, partial allocation, cash tendered and change. A second step shows identity, method, breakdown and amount. Require explicit confirmation and server success. Representative cash produces pending proof. Only verified payments produce an acknowledgment. Offer view, print and next student. Desktop GCash review pairs evidence and payment details; mobile stacks them. Include copy reference, duplicate detection, receiving-account verification and rejection reason. Restrict evidence visibility and record access.

**Clearance.** Show Cleared, Pending verification, Not cleared and Already released using symbols, text and green/amber/red/blue. Show prior release independently when a reversal reopens a balance. Recheck online before release. Route unresolved accounts to Finance. No screenshot-based clearance or repeat release. Clear prior student details before the next lookup.

**Station Mode.** Attendance, cash, GCash review, clearance lookup, paper release and assistance stations have a visible task title, connectivity, lock and authorized exit. Prevent station selection from expanding permissions. Auto-reset completed transactions after inactivity; warn before losing drafts. Keep sensitive details out of cached navigation state.

## 7. Mobile, accessibility and resilience (Q80–Q95, Q104–Q105)

| Situation | Expected behavior |
|---|---|
| Moving between tabs | Preserve filters, search, scroll and appropriate drafts within the session. Double-tap active Home to return to top. Android Back closes the top layer first. |
| Quick actions / filters | Desktop dropdowns and popovers; mobile bottom sheets with visible close, optional swipe, focus containment and return. Complex tasks open a page. |
| Keyboard and gestures | Ctrl+K searches; `/` focuses search outside text entry. Escape dismisses. Arrows and Enter navigate selections. Keep visible alternatives to swipe and long press. Never bind Enter alone to consequential confirmation. |
| Refresh | Pull or explicit refresh on feed, events, notifications, history and balances. Protect scanning, payments and unsaved work. |
| Loading and failures | Shape-matched skeletons for content, inline indicators for actions. Field errors near inputs, brief success toasts, persistent offline banner, payment receipt and recoverable error page. No blank startup screen. |
| Offline and updates | Show last sync time and distinguish cached data. Permit prior ID, approved cached posts/events and authorized attendance queue/replay. Require online financial actions, clearance and account changes. Offer Update now/Later; preserve the scan queue and defer interruption during active work. |
| Notifications | Desktop bell panel, mobile screen, All/Unread, deep links. Ask before push. Prioritize advisories, events, payments, clearance, announcements and permitted approvals. Preferences for categories, quiet hours, vibration and sound. Hide sensitive lock-screen details. Keep notices available in-app. |
| Media and data saver | Full-screen viewer, zoom, swiping, captions, index and permitted download. Private evidence has a restricted viewer. Data Saver compresses media, defers attachments and reduces nonessential motion and background requests. |
| Forms and first use | Step through registration, complex events, imports, publishing, semester setup and bulk enrollment with validation and final review. Keep short actions simple. Optional replayable tour: updates → ID → attendance/payments → clearance; short officer extension. |

Aim for WCAG 2.2 AA: semantic landmarks, labeled controls, logical keyboard order, visible focus, screen-reader announcements for outcomes, text scaling, contrast, high-contrast preference, reduced motion and sufficiently large touch targets. Provide alternatives to camera-only and gesture-only actions.

## 8. Prototype and implementation plan (Q96–Q107)

**First review build:** isolated interactive preview with seeded fictional records, explicit preview banner, reset, theme and viewport controls. Switch among Student, Class Representative, Year Representative, Secretary, Treasurer, Auditor, President, Administrator and Super Administrator. Include deputy and clearance permission variations in tests. No role selector in authenticated operational screens. Changes persist across simulated roles within the exercise only.

### Prototype review script

| Journey | Pass condition |
|---|---|
| Student opens Home → event → My ID → Back | One tap from primary QR to ID, correct event and preserved feed position. No management controls. |
| Officer selects scanning, loses signal, scans twice, reconnects | Visible three-second cooldown, distinct queue and duplicate states, review path and a single accepted record. |
| Representative records ₱50 on a ₱200 required balance | Student sees ₱200 outstanding, ₱50 pending, ₱150 available to pay. No repeat collection of the reserved ₱50. |
| Treasurer confirms ₱150 cash and verifies the ₱50 remittance | Balance moves to ₱50 pending, then zero. Student sees receipts and eligibility. Changing actor never confirms a transaction. |
| Clearance officer verifies and releases | Only eligibility and release status appear. A second release is blocked. An approved reversal preserves the release record. |
| Organizer publishes a targeted event; representative submits a post | Only eligible viewers see it. The proposal reaches the correct inbox. Viewing differs from acknowledgment. |
| Administrator filters members and previews a bulk action | Scope and affected count are clear. Closing the profile restores filters and scroll. Super-admin entry remains restricted. |

### Build order

1. Design tokens, typography, themes and component states.
2. Responsive shell and role-aware destination registry.
3. Interactive synthetic prototype covering all five destinations, profiles, notifications and management. Review desktop and mobile together before integrating.
4. Home feed, posts and organization profiles.
5. Events, attendance history and event management.
6. My ID, scanner, Sync & Reviews and stations.
7. Personal finance, collection, case handling and clearance.
8. Management Center, member directory, reports and administration.
9. Notifications, permission-filtered search, settings and help.
10. Authentication, profile linking and onboarding.
11. Integrate and verify new services: publishing and moderation, media, push, token resolution, live approval queues, audit and organization policies. Confirm migration `028` and the signed-in financial flow independently of sample results.
12. Complete regression testing, performance checks, staging deployment and coordinated review.

**Release checks:** Impeccable → Better Interface → Review Animations → responsive and accessibility verification. Check light/dark, narrow and wide breakpoints, 200% zoom, long names, large lists, empty/loading/offline/error states and role changes. Exercise real Android Back, safe areas, camera, reconnect and PWA updates. Verify route guards, tenant switching, account-scoped offline replay, exports, duplicate prevention and payment permissions. Use synthetic data in isolated staging. Present the integrated redesign as one coherent release; promote the identical tested build only after production approval.
