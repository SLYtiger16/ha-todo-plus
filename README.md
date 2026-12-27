# To-do Plus for Home Assistant

![To-do Plus icon](custom_components/todo_plus/brand/icon.png)

A local Home Assistant task manager with My Day, nested lists, checkable steps, and an opt-in due-date calendar. Tasks stay on your Home Assistant instance. There is no Microsoft account, cloud task store, or external asset host.

This project is independent of Microsoft To Do. It is not a claim of full Microsoft feature parity.

## Features

- **My Day** selects existing tasks without copying them. At local midnight, yesterday’s selection drops out of the view. Source tasks are not reset, completed, deleted, or moved.
- **Groups and lists** organize work. Open a task to edit notes, tags, due dates, reminders, repeats, assignees, and checkable steps.
- **Important** stars a task without moving it out of its list.
- **Sharing** stays inside the same Home Assistant installation and uses existing HA users.
- **Due-date calendar** publishes outstanding dated tasks as all-day events. Each list is off by default; the list owner must opt in.
- **Completion sound** plays on the current device after a confirmed completion. Use the volume control to mute it. Some browsers require a user interaction before audio can play.
- **Local storage** uses Home Assistant sign-in and a private HA store. Removing the integration does not delete tasks; keep that store in HA backups.

## Requirements

- Home Assistant Core **2026.11.0** or newer
- HACS, or a manual copy of `custom_components/todo_plus/`

## Installation

### HACS

Once this repository is in the default catalog, search for **To-do Plus** in HACS and install it.

Until then, add it as a custom repository:

1. Open HACS.
2. Open the overflow menu and choose **Custom repositories**.
3. Add `https://github.com/SLYtiger16/ha-todo-plus` with category **Integration**.
4. Install **To-do Plus**.
5. Restart Home Assistant.
6. Go to **Settings → Devices & services → Add integration**, search for **To-do Plus**, and add it.

[![Open your Home Assistant instance and add this repository to HACS.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=SLYtiger16&repository=ha-todo-plus&category=integration)

On Home Assistant 2026.11 and newer, the same repository can also be added from **Settings → Marketplace → Add from link**. Choose **Integration**. Catalog listing and link installs are separate: a public GitHub release is required for default-catalog submission.

### Manual install

1. Copy this repository’s `custom_components/todo_plus/` folder to `/config/custom_components/todo_plus/`, including `brand/`, `frontend/`, and `translations/`.
2. Restart Home Assistant.
3. In **Settings → Devices & services → Add integration**, search for **To-do Plus** and add it. Open the new sidebar panel.
4. Optional dashboard card: add a **JavaScript module** Lovelace resource at `/todo_plus_static/todo-plus-card.js`, then add a manual card of type `custom:todo-plus-card`.

Try the integration with synthetic tasks and two HA accounts before storing real household obligations. Existing HA to-do and shopping lists are left unchanged.

## Configuration and usage

To-do Plus has a UI config flow and no YAML options. After setup:

1. Open **To-do Plus → My Day**.
2. Use **Build your day** to choose tasks from existing lists.
3. Use **New group** and **New list** to organize lists.
4. Open a task to edit metadata or add steps.
5. Star a task to show it in **Important**.

The app uses HA sign-in. List access is enforced by its WebSocket service. A shared kiosk should use a dedicated non-admin HA account. Any administrator with filesystem access to HA can read the local store.

### Due dates beside regular calendars

The integration adds a read-only calendar named **To Do Plus due dates**. In HA’s Calendar or a calendar dashboard card, add that entity beside existing calendars. Marking a task done removes it from the due-date feed. This does not read or write Google, Outlook, or other external calendars.

Each list starts with calendar export **off**. The list owner can publish anonymous **Task due** entries or opt in to task titles. HA calendar permissions may show those entries beyond To-do Plus list members. Notes, steps, and assignees are not exported. Calendar event attributes are excluded from standard HA Recorder history, but automations or other clients may retain events they already received.

## Current limitations

The reminder field and in-app reminder prompts do not yet deliver background phone notifications when the panel is closed. Binary attachments, rich-text editing, deleted-item recovery, native phone widgets, Microsoft account sync, flagged mail, and automatic migration of existing HA tasks are not included. Sharing is within the same Home Assistant installation, not by public invitation links. See the [roadmap](docs/roadmap.md) for the longer-term target.

## Verification

From the repository root:

```bash
python -m unittest discover -s tests -v
node --test tests/*.test.mjs tests/*.test.cjs
```

The optional browser smoke test, `node tests/frontend-smoke.cjs`, requires Playwright and Chromium. Development tests do not replace installing and testing on a separate HA instance.

Not a Microsoft product. No Microsoft branding, account integration, or audio assets.

## License

[MIT](LICENSE)
