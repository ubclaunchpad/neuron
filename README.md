<p align="center">
  <img src="./public/assets/logo.png" width="80" alt="Neuron logo" />
</p>

<h1 align="center">Neuron</h1>

<p align="center">Volunteer scheduling for the BC Brain Wellness Program.</p>

<p align="center">
  <a href="#run-it-locally"><strong>Run it locally</strong></a> ·
  <a href="./docs/README.md">Docs</a> ·
  <a href="https://github.com/ubclaunchpad/neuron/releases">Releases</a> ·
  <a href="https://github.com/ubclaunchpad/neuron/issues">Issues</a>
</p>

<p align="center">
  <img src="./.github/readme/hero.webp" width="100%" alt="Neuron's weekly class schedule, with a shift open to show its instructor, volunteers, and an open coverage request" />
</p>

Neuron keeps the program's classes, volunteers, and shifts in one place. Admins plan the term, volunteers see where they need to be, and when someone can't make a shift, another volunteer can pick it up.

## What you get

- **Terms and classes.** Set up a term, add weekly classes, and publish when the schedule is ready.
- **One schedule.** See shifts by day, week, or month, as a calendar or a list.
- **Shift coverage.** A volunteer who can't attend requests coverage, and another volunteer claims the shift.
- **Attendance.** Volunteers check in to their shifts, and admins see who is missing.
- **Notifications.** Reminders, cancellations, and coverage updates arrive in the app and by email.
- **The right view for each role.** Admins, instructors, and volunteers each see what they need. New volunteers need an admin's approval before they get in.

## Run it locally

You need [Node.js 26](https://nodejs.org/en/download), [pnpm 10](https://pnpm.io/installation), and [Docker](https://docs.docker.com/get-started/get-docker/), running.

```sh
pnpm install
cp .env.example .env
pnpm dev:up
pnpm db:seed
pnpm dev
```

Open <http://localhost:3000> and log in as `admin@neuron.local` with the password `password123`. There are [instructor and volunteer accounts](./docs/operations/development.md#development-data) too.

`pnpm dev:up` starts the local services, including an inbox at <http://localhost:8025> that catches every email the app sends. To preview email templates as you edit them, run `pnpm dev:email`.

## Documentation

- [Development runbook](./docs/operations/development.md)
- [Web UI](./docs/internals/03_web-ui.md)

[All docs](./docs/README.md) has the full list.

## Contributing

- Read [AGENTS.md](./AGENTS.md) for the code map, conventions, and required checks. It applies to people as well as coding agents.
- Report bugs in [Issues](https://github.com/ubclaunchpad/neuron/issues).
- Keep each pull request to one change, and follow the [template](./.github/pull_request_template.md).

## License

Neuron is built by UBC Launch Pad and licensed under the [MIT License](./LICENSE).
