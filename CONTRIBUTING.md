# Contributing

KPass follows its own process. See [docs/process.md](docs/process.md).

## Development environment

Choose one:

- **Dev Container (recommended in Kiro IDE).** Start a container engine (Docker Desktop, OrbStack or Podman), open the repository and run "Dev Containers: Reopen in Container".
- **On the host.** Install [mise](https://mise.jdx.dev), add `eval "$(mise activate zsh)"` (or `bash`) to your shell profile, then run `mise trust && mise install` in the repository. If tools are not found, run `mise doctor`.

Both give Node 22, uv and the GitHub CLI (`gh`). Run project tasks with `mise run <task>`, for example `mise run check-goals`.

To use `gh`, authenticate once inside the environment with `gh auth login`, or export a token as `GH_TOKEN` (or `GITHUB_TOKEN`) in your shell.

In the Dev Container, the simplest option is to pass a token from the host. `.devcontainer/devcontainer.json` copies the host's `GH_TOKEN` into the container, so export it in the host shell before you open the container, for example `export GH_TOKEN=$(gh auth token)`. A fine-grained token limited to this repository is safer than your full `gh` login token. If `GH_TOKEN` is not set on the host, the container gets an empty `GH_TOKEN` and `gh` uses the credentials from `gh auth login` instead. `gh auth login` inside the container stores the token in the container's home directory, so you repeat it after the container is rebuilt.

Never commit tokens or put them in `.devcontainer/` or `mise.toml`.

## Rules

- **Process changes need review under the tiered approval rule.** A change to `docs/process.md` or `docs/goal-spec.md` that changes the process (not just wording) needs two approvers, or one named domain owner. Wording and typo fixes need one approver.
- **Change specs separately from implementations.** A pull request that amends a goal, interface or gate contains only that amendment.
- **Documentation checks must pass.** The `docs` workflow runs Markdown lint and a link check. To run lint locally: `mise run lint-docs`.
- **Mermaid diagrams are not validated by CI yet.** Preview them on GitHub before requesting review.
