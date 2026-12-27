# Marketplace and HACS release checklist

## Distribution choices

**Custom repository / link install.** After a public GitHub repository and a compatible release exist, HA Core 2026.11+ users can add `https://github.com/SLYtiger16/ha-todo-plus` in HACS as a custom integration repository, or under **Settings → Marketplace → Add from link**. This package does not need a ZIP release asset.

**Default catalog.** The public catalog is shared by Marketplace and HACS. For catalog submission:

1. Keep a public repository description, Issues enabled, and topics such as `home-assistant`, `hacs`, `home-assistant-integration`, and `task-manager`. Confirm the documentation and issue tracker URLs in `manifest.json` resolve.
2. Keep the HACS Action (`category: integration`, no `ignore` list) and hassfest passing. Proof of both checks is required.
3. Verify the exact release build on a disposable HA instance, including a fresh install, restart, multi-account task access, opt-in calendar behavior, and the auto-registered Lovelace card. Publish a **full** GitHub release whose tag matches `manifest.json` (`0.3.0` or `v0.3.0`). A draft, a prerelease, or a tag alone does not satisfy catalog submission.
4. From an eligible owner or major contributor's personal GitHub account, fork `hacs/default`, branch from its current `master`, and propose `SLYtiger16/ha-todo-plus` in the `integration` JSON list in alphabetical order. Complete the PR template with the stable release link and successful check-run links. Submitting is not approval, and review can take months.

Brand images ship in `custom_components/todo_plus/brand/`. Since Home Assistant 2026.3, custom integrations do not submit new icons to `home-assistant/brands`. HACS checks for `brand/icon.png` in this repository and only falls back to the brands CDN if that file is missing.

[Official HACS inclusion requirements](https://hacs.xyz/docs/publish/include/) · [HACS integration requirements](https://hacs.xyz/docs/publish/integration/) · [HACS Action](https://hacs.xyz/docs/publish/action/)

## Release note draft

To-do Plus 0.3.0 is an independent Home Assistant custom integration. It keeps tasks local, including My Day, nested list groups, steps, repeat rules, in-app reminders, same-instance sharing, a read-only calendar export that is off by default, a one-click import from existing `todo.*` lists, and a zero-config Lovelace dashboard card with a visual editor. Neither Microsoft sync nor background device notifications are included. Before using it for real tasks, try it with synthetic data on a disposable Core 2026.11+ installation.

## Publishing safety

- Only ship the audited code and synthetic tests; never include a live HA configuration, database, snapshot, credentials, task store, or screenshots containing real data.
- Back up the HA config before installing or updating. The integration's data lives outside the component files, so updates should not replace the task store.
- The native calendar has HA entity permissions, not the app's list membership permissions. Leave export off for private lists. Choose generic calendar entries rather than exposing task titles unless participants are aware.
- To-do Plus is published under the MIT License. The repository includes the license text and copyright notice.
