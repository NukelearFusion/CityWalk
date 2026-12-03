# Places PostgreSQL CI

The `Places PostgreSQL integration` workflow adds a separate job for the isolated
Places prototype. Existing server and NestJS jobs remain unchanged.

Each runner starts `server/compose.places-ci.yaml`, applies the main schema and seeds
public demo content as a disposable source. It then runs the real migration verifier,
preview typecheck and all HTTP/PostgreSQL/provider-adapter tests. No ORS key, account
credentials or production secrets are required. Provider tests use injected responses.
This does not test the availability of the live routing provider.

The verifier proves source rows are unchanged, exact duplicates are merged, distinct
Places stay separate, all stops are linked, the new snapshot column starts empty,
repeat migration is a no-op, and a failed migration rolls back DDL and data. Its JSON
summary is retained as a CI artifact for seven days.

`COMPOSE_FILE=compose.places-ci.yaml` applies to every Docker Compose child process,
including the verifier. The CI stack has its own project identity and PostgreSQL tmpfs;
it never mounts the `maps_postgres-data` development volume. Cleanup affects only this
stack. PostgreSQL is exposed on loopback, and all test data disappears with the container.

Do not start this Compose file beside local development PostgreSQL: both need port5433.
For local verification with the existing seeded development stack, leave COMPOSE_FILE
unset and use:

```sh
cd server
npm run db:places:verify
npm run typecheck:places
npm run test:places:api
```

This branch is based on PR2 so that it can be reviewed and published separately after
PR2 is approved. No existing PR or main branch is updated automatically.

Validation on 2026-12-03: YAML parsed, Compose configuration validated without starting
the CI stack, migration verifier passed on a new local preview database (source unchanged),
preview typecheck passed and all64 preview tests passed. The new GitHub job itself
has not run yet because this separate branch has not been published. The complete CI
bootstrap with its disposable container still needs its first GitHub Actions run.
