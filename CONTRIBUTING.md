# Contributing

KPass follows its own process. See [docs/process.md](docs/process.md).

## Development environment

Install [devbox](https://www.jetify.com/devbox), then run `devbox shell` in the repository. It provides Node 22 and uv. Python scripts run with `uv run`.

## Rules

- **Process changes need review under the tiered approval rule.** A change to `docs/process.md` or `docs/goal-spec.md` that changes the process (not just wording) needs two approvers, or one named domain owner. Wording and typo fixes need one approver.
- **Change specs separately from implementations.** A pull request that amends a goal, interface or gate contains only that amendment.
- **Documentation checks must pass.** The `docs` workflow runs Markdown lint and a link check. To run lint locally: `devbox run lint-docs`.
- **Mermaid diagrams are not validated by CI yet.** Preview them on GitHub before requesting review.
