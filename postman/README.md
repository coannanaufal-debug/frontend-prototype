# Jurnal Rak aggregation API — local contract artifacts

These files are local-only. The Postman CLI is signed out here, so nothing is
pushed to a workspace and no mock server is deployed.

## Files

| File | Purpose |
| --- | --- |
| `collection.yaml` | Postman v3 contract: requests, query/path params, afterResponse assertions, saved 200/404/502 examples, `baseUrl` variable. |
| `openapi.yaml` | OpenAPI 3.1 spec for the same four routes and their schemas. |
| `environments/local.yaml` | `baseUrl = http://localhost:3000` (point it at the mock port instead if running the mock). |
| `environments/local.environment.yaml` | Same values under the filename the CLI lints/loads (`.environment.yaml`). Keep both in sync. |
| `mocks/jurnal-rak/` | Local deterministic mock: `config.yaml` + `default.js`. |
| `../src/server/schemas/paper.ts` | Zod schemas and inferred types mirroring the OpenAPI schemas. |

## Run the mock locally

```bash
cd frontend-prototype
postman mock run ./postman/mocks/jurnal-rak --port 4500
```

The handler binds `process.env.PORT || 4500` and serves the same deterministic
twenty-four papers as `src/data/mockPapers.ts`. To use the saved collection requests
against it, select `environments/local.yaml` and set `baseUrl` to
`http://localhost:4500`, or run:

```bash
postman collection run ./postman/collection.yaml \
  --environment ./postman/environments/local.yaml \
  --env-var "baseUrl=http://localhost:4500"
```

Quick checks:

```bash
curl 'http://localhost:4500/api/papers?q=deep&page=1&limit=2'
curl 'http://localhost:4500/api/papers/p1'
curl 'http://localhost:4500/api/papers/does-not-exist'          # 404 {"error":"Paper not found"}
curl 'http://localhost:4500/api/sources'
curl 'http://localhost:4500/api/categories'
curl -H 'x-mock-scenario: upstream-down' 'http://localhost:4500/api/papers'
curl -H 'x-mock-scenario: all-down' 'http://localhost:4500/api/papers'  # 502
```

`config.yaml` sets `interceptRequests: true` so headers and query strings reach
the handler. Scenarios are selected with the `x-mock-scenario` request header;
an unknown name falls back to `default` locally.

## Contract guarantees

- `GET /api/papers` → `200 {data: Paper[], meta:{total,page,limit,sourceStatus,warnings}}`.
  `meta.total` is counted before pagination; `page` (default 1) and `limit`
  (default 20, max 100) are echoed back. All filters are optional and combinable.
- Partial upstream failure (`x-mock-scenario: upstream-down`) is still `200`:
  `meta.sourceStatus` marks Scopus and Google Scholar `down`, `meta.warnings`
  explains the omission, and only papers reachable through healthy sources are
  returned. Callers must treat `warnings` and `sourceStatus` as part of the data,
  not as errors.
- Total upstream failure (`x-mock-scenario: all-down`) is `502` with
  `{error: string}`. Unknown paper ids are `404` with `{error: string}`.
- `GET /api/papers/:id` → `200 {data: Paper}`; `GET /api/sources` →
  `200 {data: SourceMeta[]}`; `GET /api/categories` → `200 {data: CategoryMeta[]}`.
  Both metadata lists include the `all` aggregate with a count.
- `Paper`, `Source`, `Category`, `SourceMeta` and `CategoryMeta` shapes are taken
  from `src/types/index.ts`; the twenty-four paper values are copied from
  `src/data/mockPapers.ts`. The mock never imports TypeScript. Sources are
  `Scopus`, `Sinta`, `DOAJ`, `Google Scholar`, `Crossref`, `Europe PMC` and
  `arXiv`; the `upstream-down` scenario still fails only Scopus and Google
  Scholar, so all seven sources appear in `meta.sourceStatus`.

## Setup still required

`src/server/schemas/paper.ts` imports `zod`. `package.json` already declares
`zod@^4.6.7` and it is installed locally; this artifact set intentionally did
not edit dependency files. No import from `src/types` or `src/data` is needed —
the Zod types are standalone.
