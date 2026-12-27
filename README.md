<p align="center">
  <img src="custom_components/todo_plus/brand/logo.png" alt="To-do Plus logo" width="420">
</p>

<h1 align="center">To-do Plus</h1>

<p align="center">
  <strong>A local Home Assistant task manager with My Day, smart lists, and calendar due dates.</strong>
</p>

<p align="center">
  <a href="https://github.com/hacs/integration"><img src="https://img.shields.io/badge/HACS-Custom-41BDF5.svg" alt="HACS Custom"></a>
  <a href="https://github.com/SLYtiger16/ha-todo-plus/releases"><img src="https://img.shields.io/github/v/release/SLYtiger16/ha-todo-plus?display_name=tag" alt="GitHub Release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/SLYtiger16/ha-todo-plus" alt="MIT License"></a>
  <a href="https://www.home-assistant.io/"><img src="https://img.shields.io/badge/Home%20Assistant-2026.11%2B-41BDF5.svg" alt="Home Assistant 2026.11+"></a>
</p>

<p align="center">
  <a href="https://my.home-assistant.io/redirect/hacs_repository/?owner=SLYtiger16&repository=ha-todo-plus&category=integration"><img src="https://my.home-assistant.io/badges/hacs_repository.svg" alt="Open your Home Assistant instance and add this repository to HACS."></a>
</p>

<p align="center">
  <img src="docs/media/demo.gif" alt="To-do Plus demo: My Day, smart lists, task steps, and Import from HA" width="960">
</p>

<p align="center">
  <img src="docs/media/my-day.png" alt="My Day workspace with fictional household tasks" width="420">
  <img src="docs/media/task-details.png" alt="Task details with checklist, notes, and due date" width="420">
  <img src="docs/media/import-from-ha.png" alt="Import from HA dialog listing todo entities" width="420">
  <img src="docs/media/dashboard-card.png" alt="To-do Plus dashboard card with My Day tasks" width="420">
</p>

To-do Plus lives in your Home Assistant sidebar. Tasks stay on your instance. There is no Microsoft account, cloud task store, or external asset host.

This project is independent of Microsoft To Do. The smart-list layout will feel familiar if you have used that app, but this is not a Microsoft product and it does not sync with Microsoft.

## Features

- **My Day** is a focus view of tasks you pick from existing lists. It stores references, not copies. At local midnight, yesterday’s selection drops out of the view. Source tasks are not reset, completed, deleted, or moved.
- **Smart lists** collect work without moving it: **Important**, **Planned**, **Assigned to me**, **All tasks**, and **Completed**.
- **Custom lists and groups** organize household or project work. Groups can nest.
- **Checklists** add checkable steps to a task. Completing a step does not complete the parent task.
- **Task details** include notes, tags, due dates, reminders, repeats, and assignees. Search covers titles, notes, tags, and steps.
- **Due dates on the calendar** appear as all-day events on the read-only entity `calendar.to_do_plus_due_dates` (friendly name **To Do Plus due dates**). Each list starts with calendar export **off**. The list owner must opt in.
- **Native sidebar panel** registers **To-do Plus** in Home Assistant. A Lovelace dashboard card is registered automatically and appears in **Add Card**.
- **100% local storage** uses Home Assistant sign-in and a private HA store. No cloud account is required.
- **Same-instance sharing** lets a list owner share with other Home Assistant users on this installation.
- **Import from HA** copies existing `todo.*` lists into To-do Plus in one step. Original Home Assistant lists stay unchanged.
- **Completion sound** plays on the current device after a confirmed completion. Mute it from the panel. Some browsers need a user interaction before audio can play.

## Requirements

- Home Assistant Core **2026.11.0** or newer
- HACS, or a manual copy of `custom_components/todo_plus/`

## Installation

### Open in HACS

Use the **Open in HACS** badge at the top of this README, or this link:

[Open To-do Plus in HACS](https://my.home-assistant.io/redirect/hacs_repository/?owner=SLYtiger16&repository=ha-todo-plus&category=integration)

### HACS default store

Once this repository is listed in the default catalog:

1. Open **HACS**.
2. Search for **To-do Plus**.
3. Install it and restart Home Assistant.
4. Continue with [Setup](#setup).

### HACS custom repository

Until the default listing is available:

1. Open **HACS**.
2. Open the overflow menu and choose **Custom repositories**.
3. Add `https://github.com/SLYtiger16/ha-todo-plus` with category **Integration**.
4. Install **To-do Plus**.
5. Restart Home Assistant.
6. Continue with [Setup](#setup).

On Home Assistant 2026.11 and newer, the same repository can also be added from **Settings → Marketplace → Add from link**. Choose **Integration**.

### Manual install

1. Copy this repository’s `custom_components/todo_plus/` folder to `/config/custom_components/todo_plus/`, including `brand/`, `frontend/`, and `translations/`.
2. Restart Home Assistant.
3. Continue with [Setup](#setup).

Existing HA to-do and shopping lists are left unchanged. Try To-do Plus with synthetic tasks before storing real household obligations.

## Setup

1. Go to **Settings → Devices & services → Add integration**.
2. Search for **To-do Plus** and add it.
3. Open **To-do Plus** from the Home Assistant sidebar.

To-do Plus has a UI config flow and no YAML options.

### Sidebar panel

The panel is the main workspace:

1. Open **My Day** and use **Build your day** to choose tasks from existing lists.
2. Use **New group** and **New list** to organize lists.
3. Open a task to edit details or add steps.
4. Star a task to show it in **Important**.
5. Use **Import from HA** in the sidebar or **Task preferences** to copy existing Home Assistant `todo.*` lists.

The app uses HA sign-in. List access is enforced by its WebSocket service. A shared kiosk should use a dedicated non-admin HA account.

### Import from Home Assistant lists

**Import from HA** discovers every `todo.*` entity on this Home Assistant instance, including shopping lists and other to-do providers. The dialog shows each list’s friendly name plus open and completed item counts.

1. Open **To-do Plus**.
2. Choose **Import from HA**.
3. Leave the lists you want selected. Turn on **Include completed items** if those should come across too.
4. Choose **Import**.

The importer copies each item’s title, description into notes, due date, and completed status. Re-running the same import reuses the To-do Plus list created for that `todo.*` entity and skips items that were already copied. The original Home Assistant lists are read with `todo.get_items` only. They are never updated or deleted.

### Calendar due dates

Add `calendar.to_do_plus_due_dates` to Home Assistant’s Calendar view or a calendar dashboard card. If Home Assistant assigned a different entity ID on your instance, pick **To Do Plus due dates** from the entity list.

Marking a task done removes it from the due-date feed. This calendar does not read or write Google, Outlook, or other external calendars.

Each list starts with calendar export **off**. The list owner can publish anonymous **Task due** entries or opt in to task titles. HA calendar permissions may show those entries beyond To-do Plus list members. Notes, steps, and assignees are not exported.

### Dashboard card

After To-do Plus is set up, the dashboard card is available with no extra resource or YAML step.

1. Open a dashboard and choose **Add Card**.
2. Search for **To-do Plus**. The picker shows a live preview.
3. Add the card, then use the visual editor to choose a smart view or custom list, an optional header title, and display options.

The card includes a quick-add bar (including suggestions such as `due tomorrow` or `due next Friday`), one-tap complete and star, due-date and checklist badges, and a button that opens the full `/todo-plus` panel. Existing `custom:todo-plus-card` YAML continues to work. YAML-mode dashboards load the same module automatically.

<p align="center">
  <img src="docs/media/dashboard-card.png" alt="To-do Plus Lovelace card showing My Day with fictional household tasks" width="420">
  <img src="docs/media/card-editor.png" alt="Visual editor for the To-do Plus dashboard card" width="420">
</p>

### Backup and storage

Tasks live in Home Assistant’s private local store, not in the integration folder. Removing To-do Plus does not delete tasks. Keep that store in HA backups. Any administrator with filesystem access to HA can read the store.

## Current limitations

The reminder field and in-app reminder prompts do not yet deliver background phone notifications when the panel is closed. Binary attachments, rich-text editing, deleted-item recovery, native phone widgets, Microsoft account sync, and flagged mail are not included. Import from HA is a one-way copy; it does not keep the original `todo.*` lists in sync afterward. Sharing stays inside the same Home Assistant installation. See the [roadmap](docs/roadmap.md) for the longer-term target.

## Development

From the repository root:

```bash
python -m unittest discover -s tests -v
node --test tests/*.test.mjs tests/*.test.cjs
```

The optional browser smoke test, `node tests/frontend-smoke.cjs`, requires Playwright and Chromium. Development tests do not replace installing and testing on a separate HA instance.

## About / Credits

**Built and maintained by [KM Code & Design](https://kmcodedesign.com/).**

To-do Plus is a local Home Assistant integration for people who want My Day, lists, and due dates without sending tasks to a cloud account. Issues and feature requests belong on the [GitHub issue tracker](https://github.com/SLYtiger16/ha-todo-plus/issues).

Not a Microsoft product. No Microsoft branding, account integration, or audio assets.

## License

[MIT](LICENSE)
