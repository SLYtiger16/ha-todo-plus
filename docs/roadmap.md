# Home Assistant To Do Plus: parity roadmap

The objective is the Microsoft To Do experience inside Home Assistant, not a connection to Microsoft. Use original branding and sound, and preserve existing Home Assistant lists unless someone specifically chooses to import one.

## Why an extension first?

Home Assistant's [to-do integration](https://www.home-assistant.io/integrations/todo/) offers interoperable list entities and actions. The [developer entity contract](https://developers.home-assistant.io/docs/core/entity/todo/) defines task UID, summary, status, due date or time, and description. It does not model per-user daily selections, steps, importance, categories, reminders, file attachments, or sharing membership. A card alone would have to keep these separately; browser-only storage would also fail to sync a phone and the wall tablet.

A local custom integration owns richer data, using the signed-in HA user on each request, and a Lovelace card provides the interface. Keep existing Lists and Shopping List entities intact; import explicitly, preview before writing, deduplicate against source IDs, and do not silently convert or dual-write. A future upstream proposal should start with feedback on one broadly useful capability, such as optional task steps and an explicit provider capability flag, not bundle an entire competing task manager. Per-user My Day, attachments, and permissions should remain separate proposals.

## Scope and acceptance

| Area | Behavior to verify before calling this equivalent |
| --- | --- |
| List groups and subtasks | Manage groups and the lists inside them; support grouping without deleting lists when ungrouped. Add, reorder, rename, and independently complete checklist steps. Track progress without implicitly finishing the parent. |
| My Day | Select tasks from any visible list without copying them. Create directly in My Day into an Inbox/default list. Rollover follows the configured local calendar day including DST and devices left open. Yesterday's incomplete selections remain in their source list and are offered as suggestions, not inserted into today's selection. Same user syncs between phone and tablet; different users see their own selections. |
| Completion ding | Use an original, short sound with a mute toggle. Play once only after confirmed completion; never on undo, failed save, refresh, another user's change, or a pending retry. Browser autoplay settings may require one deliberate interaction. Always show a non-audio completion cue. |
| Task details | Steps, star/importance, rich notes (sanitize, no active HTML), tags/categories, due date, reminder time, recurrence, assignee, attachments, records of creation and completion. Date-only due dates do not drift by timezone. |
| Reminders and repeats | Local scheduled reminders, chosen HA Companion App notification targets, deduplication across restart, retry policy, and no cross-user leaks. Daily, weekdays, weekly, monthly, yearly and custom controls; completing one occurrence produces at most one successor. Tests cover late completion, Jan 31 and leap days, DST, double submission, and undo. |
| Smart views and organization | Inbox, My Day, Important, Planned/Due Today, All, Completed, Assigned to Me, and optional source-linked inbox. Search title, steps, notes and tags; sort by date, importance, title, created and manual order. List move/duplicate, delete/restore, hide completed, and print. |
| Collaboration | Owner-controlled sharing with existing HA users, tasks assigned only to members, revocation takes effect immediately, no data returned to unauthorized users even by known ID. A shared wall tablet should use a dedicated HA user and intentionally shared lists. Never share password/credentials to enable this. |
| Attachments | Set size/storage limits, authenticate upload and download against current list membership, avoid public /local paths, and test revocation and deletion. Link attachments may be an intermediate feature, not full binary parity. |
| Quick capture and accessibility | Task entry with reviewed natural-language dates, responsive layouts, keyboard navigation, clear focus behavior, screen-reader labels, undo and touch feedback. |
| Other Microsoft clients | The HA equivalents are Companion App and dashboard access, HA notifications and optional Assist. Microsoft-specific Flagged Email, Outlook and Planner sync, OS widgets, Siri or Apple Watch are separate integrations, not implemented by a dashboard or enabled by default. Never connect a work tenant implicitly. |

## Release gates

1. Run domain tests with fake users and dates, including cross-user access denial, local midnight rollover and task creation/edit/completion.
2. Exercise the card on desktop and narrow layouts in a mock or dev HA instance. Verify the sound triggers on success, that keyboard focus works, and that interaction state survives repaints.
3. Test persistence and API behavior on a disposable or test HA installation; never test mutations on existing household lists. Verify cold restart, permissions, updates and rollback before asking about production installation.
4. Keep the source in a dedicated repository. Do not commit real tasks, HA credentials, system backups, personal URLs or user IDs. No external account connection or public publishing by default.

## References

- [Microsoft To Do: managing tasks](https://support.microsoft.com/en-us/todo/managing-tasks-in-microsoft-to-do)
- [Microsoft To Do: My Day and suggestions](https://support.microsoft.com/en-us/todo/my-day-and-suggestions)
- [Microsoft To Do: list groups](https://support.microsoft.com/en-us/todo/organize-your-lists)
- [Microsoft To Do: search and sort](https://support.microsoft.com/en-us/todo/sort-and-search-in-lists)
- [Microsoft To Do: due dates, reminders and repeats](https://support.microsoft.com/en-us/todo/add-due-dates-and-reminders-in-microsoft-to-do)
