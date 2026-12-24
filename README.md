# Neuron

A volunteer management system for BC Brain Wellness Program.

## Getting started

With [Node.js 26](https://nodejs.org/en/download),
[pnpm 10](https://pnpm.io/installation), and
[Docker](https://docs.docker.com/desktop/) running:

```sh
pnpm install
cp .env.example .env
pnpm dev:up # Postgres, Redis, MinIO, Mailpit, and Bugsink
pnpm dev    # http://localhost:3000
```

Then [create the first admin](docs/operations/development.md#create-the-first-admin).

## Documentation

- [Development runbook](docs/operations/development.md): services, migrations,
  tests, and worktrees
- [AGENTS.md](AGENTS.md): code map, conventions, and required checks
- [All docs](docs/README.md)
