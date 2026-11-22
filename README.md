# To-do Plus for Home Assistant

A local, independent Home Assistant task manager inspired by Microsoft To Do. No Microsoft account, tokens, external assets, or cloud task storage. This is a development preview, not a claim of full Microsoft feature parity or a HACS release.

## The daily workflow

Open **To-do Plus → My Day**. Use **Build your day** and choose tasks from existing lists. This adds references to the original tasks, not copies. At midnight in the configured timezone, yesterday’s selection drops out of the view. No source task is reset, completed, deleted, or moved by rollover. Unfinished selections can be picked again from suggestions. Checking a task off from My Day updates the source task.

Use **New group** and **New list** for list organization. Open a task to edit metadata or add checkable steps. Star a task to put it in **Important** without moving it. The completion sound belongs to the device and user; use the volume button to mute it. Some browsers require a user interaction before playing audio.

## Installation

Start with a disposable Home Assistant Core 2026.11 or newer and synthetic tasks. A release repository must be publicly available before it can be added from a link. Once available, use **Settings → Marketplace → Add from link**, select **Integration**, install the preview, then add **To-do Plus** under **Settings → Devices & services**. The link route is distinct from being listed in the default catalog. See the [Marketplace release checklist](docs/marketplace-release.md).

### Manual preview install

1. Back up the test HA config. Copy the repository's `custom_components/todo_plus/` to `/config/custom_components/todo_plus/` on that instance, preserving files and the subfolders. Restart Home Assistant.
2. In **Settings → Devices & services → Add integration**, search for **To-do Plus** and add it. Open the new sidebar panel.
3. For an optional dashboard card, add a **JavaScript module** Lovelace resource at `/todo_plus_static/todo-plus-card.js` and add a manual card of type `custom:todo-plus-card`. Use the same bundle URL as the panel if your browser reports a duplicate registration.
4. Try it with synthetic tasks and two HA accounts before storing real household obligations. Existing HA and shopping lists are separate and are not migrated, rewritten, or deleted.

The app uses HA sign-in and its own local store. Its list access controls are enforced by its WebSocket service; a shared kiosk should use a dedicated non-admin HA account. Any administrator with filesystem access to HA can access that store. Removing the integration does not delete its tasks; keep the local store in HA backups.

## Put due dates beside regular calendars

The integration adds a read-only calendar named **To Do Plus due dates**. In HA’s Calendar or calendar dashboard card, add its actual entity ID alongside existing calendars. It publishes outstanding, dated tasks as all-day events. Marking a task done removes it from the due-date feed. This does not read or write Google, Outlook, or other external calendars.

Each list is **off** by default. The list owner must opt in to anonymous **Task due** entries or explicitly opt in to publishing task titles. HA's calendar permissions may make these entries visible beyond the To-do Plus list members. Only enable the feed for lists you intend to show at that level. No notes, task steps, or assignees are exported. Calendar event attributes are excluded from the standard HA Recorder state history, but automations or other clients may retain events they have already received; turning visibility off is not a recall.

## What is not in this preview

The reminder field and in-app reminder prompts do not yet deliver background phone notifications when the panel is closed. Binary attachments, rich-text editing, deleted-item recovery, native phone widgets, Microsoft account sync and flagged mail, and automatic migration of existing HA tasks are not included. Sharing is within the same Home Assistant installation, not by public invitation links. See the roadmap for the full target.

## Verification

Run `python -m unittest discover -s tests -v` and `node --test tests/*.test.mjs tests/*.test.cjs` from the repository root. The optional browser smoke test, `node tests/frontend-smoke.cjs`, requires Playwright and Chromium. Development tests do not substitute for installing and testing on a separate HA instance. See the [feature roadmap and acceptance criteria](docs/roadmap.md).

Not a Microsoft product. No Microsoft branding, account integration, or audio assets.

## License

[MIT](LICENSE)
