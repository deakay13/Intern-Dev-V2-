# Intern-Dev Agent Operating Contract

This repo is a Node.js ESM scraper/import pipeline for public procurement data.
Agents working here must optimize for correctness, repeatable operations, and
small reviewable changes.

## Inputs Behind These Rules

- Level 1 - Clean Code: naming, small functions, single responsibility, guard
  clauses, clear errors, low nesting, useful comments only.
- Level 2 - SOLID principles: single responsibility, extension-friendly module
  boundaries, substitutable injected dependencies, focused interfaces, and
  dependency inversion for testable orchestration.
- Level 3 - Design Patterns: layered architecture, data mapper, gateway/client,
  service layer, pipeline orchestration, concurrency and integration patterns.
- Level 4 - Software Architecture: bounded contexts, clean/hexagonal
  boundaries, raw-vs-clean data models, idempotent data workflows,
  observability, and lightweight architecture governance.
- oh-my-codex workflow ideas: clarify before broad work, plan before risky
  execution, keep durable task evidence, verify before claiming completion.

Do not install or depend on oh-my-codex for this app. Only use the workflow
ideas that fit this repository.

## Project Boundaries

- `src/server.js` owns HTTP route wiring only. Keep business logic out of routes.
- `src/scan/harvester.js` owns browser capture of real endpoint, headers,
  cookies, and payload.
- `src/scan/scanner.js` is the canonical full scan path with concurrency,
  snapshot writing, and last-run summary.
- `src/scan/fetcher.js` may expose fetch-focused behavior, but it must not drift
  from scanner behavior. Shared auth, payload, and page-fetch logic belongs in a
  shared scan client module.
- `src/db/importer.js` owns raw-record to SQL-row mapping, schema creation,
  dedupe, and bulk insert.
- `src/db/detailImporter.js` owns raw detail-record to `dbo.ThongTinThauDetail`
  mapping, schema creation, dedupe, and upsert.
- `src/pipeline/runPipeline.js` owns cron pipeline sequencing only.
- `src/logging/*` owns file and DB logging.
- `src/runtime/shutdown.js` owns process cleanup only.
- Scan and detail extraction modules own source-system interaction only. Do not
  put SQL mapping, table schema, or DB persistence inside scan/detail modules.
- `src/data/**`, `.env`, raw JSON, cookies, and logs are runtime artifacts. Never
  commit secrets or source-system session material.

## Operating Rules

1. Prefer the existing module boundaries before creating new abstractions.
2. Remove duplication before adding a parallel implementation. In particular,
   scan payload construction and search API fetching must have one source of
   truth.
3. Keep functions short enough to explain in one sentence. Split when a function
   combines orchestration, parsing, persistence, and formatting.
4. Use guard clauses for invalid input, missing auth fields, unexpected API
   shape, DB failures, and unsupported payload structures.
5. Make side effects explicit. Routes that harvest, scan, write files, or import
   DB rows should be treated as commands, not read-only queries.
6. Keep configuration in `src/config/appConfig.js`; do not read `process.env`
   ad hoc in feature modules.
7. Keep raw external data as raw data until the mapper layer. Do not mix SQL row
   concerns into scan modules.
8. Do not add dependencies unless an existing dependency or native API cannot
   solve the problem clearly.
9. Validate external inputs, including HTTP query params, auth file shape, API
   response shape, and env-derived numeric limits.
10. Verify every behavior change with targeted tests first, then broader tests.
11. For schema, pipeline, route contract, or raw/clean data-boundary changes,
    record the architecture decision in the task report with the selected
    option, reason, trade-off, and remaining risk.

## Workflow

Use the lightest workflow that preserves quality:

1. Direct fix: one file or one small behavior, clear acceptance criteria.
2. Plan first: multi-file refactor, route contract change, DB/logging changes,
   concurrency changes, or pipeline behavior changes.
3. Review first: security-sensitive changes, cookie/header handling, SQL query
   changes, or raw data retention changes.

For planned work, create a task folder under `agents/tasks/NNN--slug/`
and copy the templates from `agents/templates/`.

After any agent task, including small direct fixes, write a Vietnamese UTF-8
Markdown report under `agents/tasks/`. The report must use Vietnamese with
proper accents and must describe what changed, which files changed, what was
verified, and any remaining risk. For small tasks, a single report file is
enough. For larger tasks, keep it inside the task folder.

## Verification Contract

Before claiming completion, collect fresh evidence:

- Run `npm test` for code behavior changes.
- Add or update tests for new route behavior, mapper behavior, scan behavior,
  logging behavior, and pipeline summaries.
- For refactors, prove output shape is unchanged with regression tests.
- For DB changes, test mapping and query-generation logic without requiring a
  live SQL Server where possible.
- For scraper changes, avoid live website dependency in unit tests; mock
  `global.fetch` or dependency-injected functions.

If a verification step cannot run, state the exact blocker and the next-best
check that was performed.

## Definition Of Done

- Behavior is implemented or the blocker is explicit.
- Tests relevant to the changed behavior pass.
- A Vietnamese UTF-8 Markdown task report exists under `agents/tasks/`.
- No duplicate scan/fetch logic was introduced.
- No secrets, cookies, raw runtime data, or generated logs were committed.
- README or agent docs are updated when commands, route semantics, env vars, or
  workflow expectations change.
