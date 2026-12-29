# KPass

KPass is a goal-driven, gate-verified development process, and (later) a Kiro IDE extension that supports it.

A final goal is decomposed into a DAG of intermediate goals. Each goal carries its own verification gates (smoke, contract, integration, data, infrastructure and so on). A human approves the design, goals with no open dependencies run in parallel, and CI assembles, tests and deploys the result.

## Status

Early stage. Only the process documentation is being written. No software exists yet.

## Documentation

See [docs/README.md](docs/README.md) for the index.

## License

Apache-2.0. See [LICENSE](LICENSE).
