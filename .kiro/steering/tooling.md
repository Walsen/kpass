---
inclusion: always
---

# Tooling

- **Tool versions and tasks:** use [mise](https://mise.jdx.dev). `mise.toml` pins every tool (Node 22, uv, GitHub CLI) and defines the project tasks. Run tasks with `mise run <task>`. Add new tools to `mise.toml`, not as global installs.
- **Dev Container:** `.devcontainer/` builds an image with mise and runs `mise install`. Kiro IDE opens it with "Dev Containers: Reopen in Container". The container is optional for local work and is used in CI.
- **Python:** use [uv](https://docs.astral.sh/uv/). Standalone scripts declare their dependencies inline (PEP 723) and run with `uv run <script>`. Do not use `pip install` or bare virtualenvs.
- **Node.js:** npm workspaces, version from `mise.toml`.
- **CI:** builds the Dev Container with `devcontainers/ci` and runs the same `mise run` tasks used locally.
