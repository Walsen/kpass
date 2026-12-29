---
inclusion: always
---

# Tooling

- **Environment:** use [devbox](https://www.jetify.com/devbox) for every tool the project needs. Add packages to `devbox.json` and run commands with `devbox run <script>` or inside `devbox shell`. Do not ask contributors to install tools globally.
- **Python:** use [uv](https://docs.astral.sh/uv/). Standalone scripts declare their dependencies inline (PEP 723) and run with `uv run <script>`. Do not use `pip install` or bare virtualenvs.
- **Node.js:** version comes from `devbox.json` (Node 22). Use npm workspaces.
- **CI:** install the environment with `jetify-com/devbox-install-action` and run the same `devbox run` scripts used locally.
