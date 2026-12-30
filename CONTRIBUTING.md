# Contributing

KPass follows its own process. See [docs/process.md](docs/process.md).

## Development environment

Choose one:

- **Dev Container (recommended in Kiro IDE).** Start a container engine (Docker Desktop, OrbStack or Podman), open the repository and run "Dev Containers: Reopen in Container".
- **On the host.** Install [mise](https://mise.jdx.dev), add `eval "$(mise activate zsh)"` (or `bash`) to your shell profile, then run `mise trust && mise install` in the repository. If tools are not found, run `mise doctor`.

Both give Node 22 and uv. Run project tasks with `mise run <task>`, for example `mise run check-goals`.

## Rules

- **Process changes need review under the tiered approval rule.** A change to `docs/process.md` or `docs/goal-spec.md` that changes the process (not just wording) needs two approvers, or one named domain owner. Wording and typo fixes need one approver.
- **Change specs separately from implementations.** A pull request that amends a goal, interface or gate contains only that amendment.
- **Documentation checks must pass.** The `docs` workflow runs Markdown lint and a link check. To run lint locally: `mise run lint-docs`.
- **Mermaid diagrams are not validated by CI yet.** Preview them on GitHub before requesting review.
