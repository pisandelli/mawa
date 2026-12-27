# MAWA

**MAWA Advances Work Accountably.**

MAWA is an auditable CLI for guiding AI-assisted software delivery through explicit
human gates. It keeps human-readable project documentation in `docs/mawa/` and
operational state, evidence, decisions, and snapshots in `.mawa/`.

This repository contains the v2 engine. It is deliberately independent of earlier
MAWA implementations.

## Current scope

The current beta supports:

- guided project initialization and Raw Briefing capture;
- Raw Briefing validation and approval;
- a critical-interview ledger and Project Brief templates;
- auditable Git decisions and evidence hashes;
- agent handoffs with an optional local Codex CLI launch;
- Nuxt + DareDash setup planning, execution, validation and human approval;
- a recoverable abort before the first workflow approval.

Discovery, layout and application implementation are not implemented yet. Setup route
ownership verification currently requires Linux.

## Use it locally

```bash
pnpm install
pnpm run mawa -- init .
```

Run the command from the target project's Git repository. The interactive flow asks
how to provide the Raw Briefing, validates it before approval, and records each
approved decision in Git.

Useful commands:

```bash
mawa status
mawa next
mawa briefing
mawa handoff
mawa approve
mawa doctor
mawa setup
mawa setup patch
mawa setup apply
mawa audit
```

## Repository layout

```text
bin/                CLI entry point
lib/                state machine, audit, stack inspection
schemas/            validated data contracts
templates/core/     generated project documentation contracts
templates/stacks/   certified, versioned stack contracts
profiles/           corporate command and runtime policies
test/               executable behavior specification
```

## Development

```bash
npm test
```

The test suite creates temporary Git repositories to verify approvals, evidence,
rollback behavior, and stack planning.

For the Nuxt + DareDash stack, `templates/stacks/nuxt-daredash/dependencies.json`
is the source of package versions, Git commits, and the scaffold tool version.
Recipes reference catalog entries; the setup plan and executor resolve those same
entries. When updating the catalog, review compatibility, bump the stack template
version, and rerun both the unit suite and the real setup test. Existing projects
continue using their approved snapshots; updates are not applied automatically.
The scaffold template itself comes from an external source and is not locked by the
catalog. Its transitive dependencies are fixed by each project's generated lockfile.

To exercise setup without conducting an interview, run `npm run test:setup:fixture`.
It creates a fresh temporary Git repository with fictional briefing documents and
simulated approvals, then prints the directory and the command for starting setup.
This helper is for development tests only and is not included in the CLI package.

For an end-to-end setup test with real package downloads, run
`npm run test:setup:real`. It creates a disposable project, simulates approvals,
executes the setup, checks the root route and audit, and prints the project path.
The route ownership check currently requires Linux.

## Distribution status

MAWA is not published yet. The package remains private while the CLI contract and
the remaining workflow stages are built and tested.
