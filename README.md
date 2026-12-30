# KPass

KPass is a goal-driven, gate-verified development process, and (later) a Kiro IDE extension that supports it.

A final goal is decomposed into a DAG of intermediate goals. Each goal carries its own verification gates (smoke, contract, integration, data, infrastructure and so on). A human approves the design, goals with no open dependencies run in parallel, and CI assembles, tests and deploys the result.

## Status

Early stage. Only the process documentation is being written. No software exists yet.

## Documentation

- [docs/process.md](docs/process.md): lifecycle, human gates, change control, Kiro mapping.
- [docs/goal-spec.md](docs/goal-spec.md): the goal format and validation rules.
- [docs/example-ingestion.md](docs/example-ingestion.md): a worked example.
- [docs/backlog.md](docs/backlog.md): proposed work and its status.
- [CONTRIBUTING.md](CONTRIBUTING.md): how to propose changes.

## Roadmap (not started)

1. Core library in TypeScript: goal schema, DAG validation, next-runnable-goals resolver, gate runner.
2. CLI and GitHub Action built on the core library.
3. Kiro IDE extension (VS Code-compatible) showing the goal DAG and gate status, published to [Open VSX](https://open-vsx.org), the registry Kiro installs extensions from. Each release also attaches a `.vsix` file.

Detailed items and their status are in the [backlog](docs/backlog.md).

## License

Apache-2.0. See [LICENSE](LICENSE).
