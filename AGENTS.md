# Repository instructions for coding agents

## Project context

This repository is a 24-hour, two-person software prototype for smart drainage monitoring. Read `drain.md` for the plain-language goal and the relevant parts of `implementation.md` for the architecture, API contract, detection rules, and definition of done. Hardware and ESP32 integration are later work; keep the current implementation runnable with simulated readings.

## Ownership and coordination

- Person 1 owns `web/**` (dashboard). Person 2 owns `api/**` (API, rules, storage, demo scenarios). Work only in the assigned area unless the user explicitly changes the assignment or both people agree to a shared edit.
- Treat the API shapes in `implementation.md` as the integration contract. If a change is necessary, record the decision in `progress.md` and update the API examples before the other side depends on it.
- Use separate branches and worktrees or clones for concurrent work. Follow the Git workflow in `implementation.md`; do not use the same working tree for two active branches.
- Edit only your assigned Person 1 or Person 2 section in `progress.md` for routine updates. Preserve the other section. Coordinate edits to its shared table and other root-level files one person at a time.

## Handoffs and verification

- At meaningful milestones and before stopping, update your `progress.md` section with the latest commit, changed files, completed work, checks run and results, blockers, and the next concrete step. Keep it usable when another agent takes over with no chat history.
- Run the checks relevant to the files changed. Use documented commands in `web/README.md` or `api/README.md` once those files exist. For integrated changes, exercise the normal, rain, blockage, critical, invalid-input, and stale-data cases described in `implementation.md`.
- Report failing checks and incomplete work honestly in `progress.md`; do not mark a scenario verified without running it.

## Commits

- Keep commits small and focused on project changes. Commit subjects and bodies must **not mention agent names, handles, or agent identifiers**.
- Do not commit local databases, environments, secrets, build output, or reference presentations. Keep `.gitignore` aligned with generated files.
