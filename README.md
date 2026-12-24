# Aurora Survey Service

Multi-tenant survey service for Aurora, built with NestJS, TypeORM and PostgreSQL. Admins build surveys (sections and fields), publish them to roles, geographies and academic years, and users fill them in, optionally against a learner, centre or teacher, with image and video uploads.

- **Surveys:** create, update, publish, close, duplicate, delete; import from an Excel template.
- **Responses:** start (or resume) a response, save progress, submit with required-field validation; single-entry or multi-entry surveys; statistics per survey or per cohort.
- **Files:** image and video uploads to S3, MinIO or local disk.
- **Events:** optional Kafka events for surveys, responses and files (see `KAFKA_EVENTS.md`).
- **Survey Builder:** a simple web page at `/survey-builder` for building surveys by hand.

## Data model

| Table | Holds |
|---|---|
| `SurveyMaster` | One row per survey: title, status (`draft`, `published`, `closed`, `archived`), entry type (`single`/`multi` in `surveyType`), target roles, target geography, academic years, rollout dates, context type |
| `SurveySections` | Sections of a survey, in display order |
| `SurveyFields` | Questions of a section: type, validations, options (`dataSource`), conditional logic |
| `SurveyResponses` | One row per response: respondent, context (`contextType` + `contextId`), answers, metadata (`responseMetadata.cohortId` for batch views), status |
| `SurveyFileUploads` | Uploaded files linked to a survey, field and (optionally) response |

## API overview

All routes are under the prefix `API_PREFIX` (default `api/v1`). Swagger UI: `http://localhost:3000/swagger-docs`.

Every route needs:
- `Authorization: Bearer <Keycloak access token>`, verified with `KEYCLOAK_REALM_RSA_PUBLIC_KEY` (RS256). The token's `sub` is the user ID.
- `tenantid: <tenant UUID>`. Data is always scoped to this tenant.

| Area | Routes |
|---|---|
| Surveys | `POST /surveys/create`, `POST /surveys/list`, `GET /surveys/read/:surveyId`, `PUT /surveys/update/:surveyId`, `POST /surveys/:surveyId/publish`, `POST /surveys/:surveyId/close`, `POST /surveys/:surveyId/duplicate`, `DELETE /surveys/delete/:surveyId`, `POST /surveys/import/excel` |
| Responses | `POST /responses/create/:surveyId`, `POST /responses/list/:surveyId`, `GET /responses/read/:responseId`, `PUT /responses/update/:responseId`, `POST /responses/submit/:responseId`, `GET /responses/stats/:surveyId[?cohortId=]`, `GET /responses/list-by-cohort/:surveyId?cohortId=` |
| Files | `POST /files/upload/:surveyId` (multipart: `file`, `fieldId`, optional `responseId`), `GET /files/read/:surveyId/:fileId`, `GET /files/url/:surveyId/:fileId`, `DELETE /files/delete/:surveyId/:fileId` |

`POST /surveys/list` accepts `page`, `limit`, `sortBy` (`createdAt`, `updatedAt`, `surveyTitle`, `status`, `publishedAt`, `startDate`, `endDate`), `sortOrder` and `filters` (`status`, `contextType`, `academicYear`, `targetRoles`, `targetGeo.stateId/districtId/blockId/villageId`).

A Postman collection is in `postman/survey.postman_collection.json`. `SURVEY_FLOW.md` walks through the full flow.

### Excel import
`POST /surveys/import/excel` takes an `.xlsx` with a `SurveyInfo` sheet and a `Survey Questions` sheet and creates a **published** survey. The sheet's `Tenant name` row is required and must match the tenant in the `tenantid` header, so a sheet cannot be imported into the wrong programme. Known tenants: Pratham (parent tenant) and Second Chance Program (SCP sub-tenant; "Second Chance" is also accepted). Set `TENANT_MAP` to add or replace tenants.

## Setup

### Prerequisites
- **Node.js** 22 (the version the Dockerfile uses) and npm
- **PostgreSQL** 13 or higher, with these **manual prerequisites** (a DBA or developer does them; `db:setup` never creates databases or users):
  - an **existing, empty database** for this service;
  - a PostgreSQL user that can connect to it and create tables, extensions and indexes in it (the schema uses the `pgcrypto` and `uuid-ossp` extensions).
- **PostgreSQL client tools** (`pg_restore`) on your `PATH`, used only by `npm run db:setup`. Use the **same major version as your PostgreSQL server**, 15 or newer. A newer `pg_restore` can fail against an older server, for example `pg_restore` 17 against PostgreSQL 16 fails with `unrecognized configuration parameter "transaction_timeout"`. Install with `sudo apt install postgresql-client-<version>` (Debian/Ubuntu), `brew install libpq` (macOS) or the PostgreSQL installer (Windows).
- The Keycloak realm public key (`KEYCLOAK_REALM_RSA_PUBLIC_KEY`).
- Optional: Kafka (events), S3 or MinIO (file storage; local disk is the default).

### First-time setup
```bash
# Clone your fork of tekdi/aurora-survey
git clone https://github.com/<your-account>/aurora-survey.git
cd aurora-survey

# Install dependencies
npm install

# Create your environment file, then set the POSTGRES_* values and KEYCLOAK_REALM_RSA_PUBLIC_KEY
cp .env.example .env

# Initialize the database (one time only)
npm run db:setup

# Start the service (port 3000)
npm run start:dev
```

When the service is up, the log shows `Application running on port 3000`.

### Subsequent starts
```bash
npm run start:dev
```

You do **not** need to run `npm run db:setup` again. Running it again is safe: it detects the existing tables and makes no changes.

### Docker
```bash
docker build -t aurora-survey .
docker run --env-file .env -p 3000:3000 aurora-survey
```

`docker-compose.yml` starts PostgreSQL, Redis, MinIO and the service for local development; its PostgreSQL container runs the SQL files in `src/database/migrations` on first start.

## Database setup (`npm run db:setup`)

`db:setup` initializes an **empty** PostgreSQL database from the database dump in `database/init/`. It is meant for **first-time initialization only**. The application never creates or changes tables on startup (`DB_SYNCHRONIZE` stays `false`).

> **Safety rule:** `db:setup` may create state in an empty database, but it never modifies or destroys existing state. If the database contains even one application table, it stops and changes nothing.

It uses the same connection settings as the service (`POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_DATABASE`, `POSTGRES_USERNAME`, `POSTGRES_PASSWORD`).

### What it does
1. Validates the `POSTGRES_*` environment variables. `POSTGRES_PORT` defaults to `5432`.
2. Connects to the database.
3. Looks for existing application tables. **If any exist, it stops here and changes nothing.**
4. Validates the dump and checks that `pg_restore` (or `psql` for a plain SQL dump) is installed.
5. Takes a PostgreSQL advisory lock so that only one `db:setup` runs at a time against the database, then checks again for existing tables.
6. Restores the dump in a **single transaction**: either everything is imported or nothing is.
7. Verifies that the tables were created.

### Database dump
The dump is `database/init/init-db.dump` (custom format, schema only, produced with `pg_dump` 15, so it restores with `pg_restore` 15 or newer). It contains the five survey tables, their indexes and foreign keys, and the `pgcrypto` and `uuid-ossp` extensions. It has no data.

It is built by running the SQL files in `src/database/migrations` (001 to 004) in order on a new empty database:

```bash
for f in src/database/migrations/*.sql; do psql -v ON_ERROR_STOP=1 -d <empty_db> -f "$f"; done
pg_dump --format=custom --schema-only --no-owner --no-privileges -d <empty_db> -f database/init/init-db.dump
```

Keep exactly one `init-db.*` in `database/init/`. Optional overrides (in `.env`): `DB_SETUP_DUMP_PATH`, `DB_SETUP_DUMP_FORMAT` (`plain`, `custom`, `tar`, `directory`) and `DB_SETUP_LOCK_TIMEOUT_SECONDS` (default `300`).

### Existing databases (upgrades)
`db:setup` never upgrades an existing database. Apply the SQL migrations in `src/database/migrations` by hand with `psql`, after a backup:

| File | Change | Notes |
|---|---|---|
| `001_initial_schema.sql` | Creates the five tables | Already applied on existing databases |
| `002_response_cohort_index.sql` | Index on `responseMetadata->>'cohortId'` | Safe to run any time |
| `003_survey_entry_type_constraint.sql` | `surveyType` must be `single`, `multi` or empty | Fails if existing rows have other values; set them to `single`, `multi` or NULL first |
| `004_add_missing_columns.sql` | Adds `SurveyMaster.targetGeo/startDate/endDate/academicYear` and `SurveyFileUploads.updatedBy` | Uses `IF NOT EXISTS`, safe to re-run. File delete needs `updatedBy`. |

### Exit codes
| Code | Meaning |
|---|---|
| 0 | Initialized, or skipped because tables already exist |
| 2 | Invalid configuration (missing or invalid environment variables) |
| 3 | Cannot connect to PostgreSQL |
| 4 | Dump missing or invalid |
| 5 | `psql` / `pg_restore` not installed |
| 6 | Timed out waiting for another `db:setup` run |
| 7 | Restore failed (rolled back) |
| 8 | Restore reported success but created no tables |
| 1 | Unexpected error |

### Troubleshooting
| Symptom | Cause / fix |
|---|---|
| `POSTGRES_… is not set` | Create `.env` from `.env.example` and fill in the `POSTGRES_*` values. |
| `ECONNREFUSED` / `timeout` | PostgreSQL is not running, or the host or port is wrong. |
| `database "…" does not exist` | Create it first (e.g. `createdb survey`). `db:setup` does not create databases. |
| `permission to create extension` | The user cannot create `pgcrypto` / `uuid-ossp`. Create them as a superuser first, or grant the rights. |
| `"pg_restore" was not found` | Install the PostgreSQL client tools (see Prerequisites). |
| `unrecognized configuration parameter "transaction_timeout"` | Your `pg_restore` is newer than the server. Use the server's major version. |
| `Existing application tables detected` | `POSTGRES_DATABASE` is not empty. Use a new empty database. |
| `column "…" does not exist` at runtime | An existing database is missing a migration. Run `004_add_missing_columns.sql`. |
| `401 Unauthorized` on every call | `KEYCLOAK_REALM_RSA_PUBLIC_KEY` is missing or does not match the realm that issued the token. |

### Running the db:setup tests
```bash
npm run test:db-setup          # unit tests (no database needed)

# Optional integration tests against a THROWAWAY PostgreSQL. Never point them at a shared server.
docker run --rm -d --name db-setup-it -e POSTGRES_PASSWORD=it -p 127.0.0.1:55432:5432 postgres:16-alpine
DB_SETUP_IT_ADMIN_URL=postgres://postgres:it@127.0.0.1:55432/postgres npm run test:db-setup
```

The integration tests create databases named `db_setup_it_<hex>` and never delete them; they print `DROP DATABASE` statements at the end. Removing the throwaway container (`docker rm -f db-setup-it`) discards them.

## Environment variables

See `.env.example` for every variable with an explanation. The required ones are `POSTGRES_HOST`, `POSTGRES_DATABASE`, `POSTGRES_USERNAME`, `POSTGRES_PASSWORD` and `KEYCLOAK_REALM_RSA_PUBLIC_KEY`.

## Tests
```bash
npm test          # all unit tests
npm run build     # compile to dist/
```
