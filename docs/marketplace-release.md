# Marketplace release checklist

## Distribution choices

**Preview by link.** After maintainers publish the dedicated public GitHub repository and a compatible prerelease, HA Core 2026.11+ users can add its repository link under **Settings → Marketplace → Add from link**, choose **Integration**, and opt in to prereleases. Marketplace uses GitHub device authorization for custom repositories and cannot install from a private repository. Use the clone/source-tree layout; this package does not need a ZIP release asset.

**Default catalog.** The public catalog is shared by Marketplace and HACS. For catalog submission:

1. Configure a public repository description, Issues, and relevant topics such as `home-assistant`, `hacs`, `todo`, and `calendar`. Verify the documentation and issue tracker URLs in the integration manifest resolve, and that the listed account is the maintainer.
2. Run the HACS Action and hassfest successfully. Proof of both checks is required; do not skip checks to obtain a pass.
3. Verify the exact release build on a disposable HA instance, including the fresh install, restart, multi-account task access and opt-in calendar behavior. Publish a **full** GitHub release when ready; a prerelease or a tag alone does not satisfy the catalog submission checklist.
4. From an eligible owner or major contributor's personal GitHub account, fork `hacs/default`, branch from its current `master`, and propose the repository in the `integration` JSON list in alphabetical order. Complete the PR template with the stable release link and successful check-run links. Submitting is not approval, and review can take months. Link installs do not have to wait for catalog review.

[Official repository requirements](https://contributors.home-assistant.io/marketplace/reference/repository-structure/) · [Validation checks](https://contributors.home-assistant.io/marketplace/reference/validation/) · [Release guidance](https://contributors.home-assistant.io/marketplace/guides/releases/) · [Catalog submission](https://contributors.home-assistant.io/marketplace/guides/catalog/)

## Preview release note draft

To-do Plus 0.1.1 is an independent Home Assistant add-on experience packaged as a custom integration, not an HA OS app. It keeps tasks local, including My Day, nested list groups, steps, repeat rules, in-app reminders, same-instance sharing, and a read-only calendar export that is off by default. Neither Microsoft sync nor background device notifications are included. Before using it for real tasks, try it with synthetic data on a disposable Core 2026.11+ installation.

## Publishing safety

- Only ship the audited code and synthetic tests; never include a live HA configuration, database, snapshot, credentials, task store, or screenshots containing real data.
- Back up the HA config before installing/updating. The integration's data lives outside the component files, so updates should not replace the task store.
- The native calendar has HA entity permissions, not the app's list membership permissions. Leave export off for private lists. Choose generic calendar entries rather than exposing task titles unless participants are aware.
- To-do Plus is published under the MIT License. The repository includes the license text and copyright notice.
