# Atenza · Campus workspace

The signed-in task screens share `frontend/src/styles/campus-tasks.css`. My ID uses the real event QR, with tap-to-enlarge and a private offline download. Scan attendance, Sync & reviews, Finance, Settings, Management center and Administration use the campus navigation. Wider data views reclaim the right rail. See [workspace staging and verification](docs/CAMPUS_WORKSPACES.md) for prerequisites and the delivery boundary.

Events opens on Today (Philippine time) when a matching activity exists, otherwise Upcoming. Past and All include historical records. The status filter works within the selected date range. Open an event for check-in and check-out times, or choose My ID for its QR code. My attendance shows personal totals and recent scans. Authorized officers can export summaries. Event managers can create events and change status from Manage event.

Signed-in Home (`/`) uses the preview’s three columns, real organization updates, upcoming dates and personal reminders. Urgent announcements come first, then the nearest current or upcoming event with a generated poster. Search matches event and announcement titles. Likes and bookmarks are device-local per account and organization; only currently visible records appear in Saved. No demo role switcher, sample names or invented counts are shown. Use My attendance for totals and recent scans.

Authenticated navigation: students open their ID directly from QR. Scanners choose My ID or Scan attendance. Menu opens the shortcuts drawer at every width. Authorized event creators can open the event form there. When Finance is off, the fourth tab is labeled Sanctions. When Finance is on, Sanctions stays separate in Menu. Search is deferred until it can return real results.

Use the [master blueprint](docs/ATENZA_UI_UX_MASTER_BLUEPRINT.md) as the design contract. The preview is an operational surface. Lead with the organization’s timely post and next action, not a welcome banner. Use a quiet neutral canvas, white or charcoal surfaces, thin dividers, Plus Jakarta Sans, Lucide, maroon actions and gold highlights. Place expressive artwork inside posts, not behind controls.

Use five stable destinations. Center them on desktop, anchor them to the bottom on phones. Contextual rails collapse before the main task becomes cramped. The preview frame is a container: choosing tablet or phone changes the actual layout, not a scaled image. Use native dialogs and keyboard-operable controls. Reserve movement for short, interruptible feedback. Respect reduced motion and maintain the full operational scan cooldown.

Prototype review: Home → event → ID; representative → Treasurer → Secretary; officer → offline scan → review; representative → post approval; administrator → filtered member list. Inspect 320px through desktop, light and dark, keyboard, text spacing, and synthetic-only boundaries before integration.
