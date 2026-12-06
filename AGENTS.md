<!-- bmad:context -->
<!-- Verified 2026-12-06 against 18d367f. Managed by bmad-project-context; edits inside this block are replaced on refresh. Keep anything you want preserved outside the markers. -->

## Game Topup

Game Topup tracks and compares top-up prices. The backend uses Node.js and libSQL, and the frontend uses React and TypeScript. Keep gate decisions and verification evidence in the index under `docs/features/<feature-id>/` in the Bean Group workspace.

## Policy

- Open Bean Group as the agent workspace. Run project commands from the Game Topup repository root. For application changes, follow the workspace [delivery policy](../../core/delivery.md) and [implementation knowledge gate](../../knowledge/implementation-knowledge-gate.md).
- In a standalone checkout, obtain the policy files from `ai-sdlc/core/` and `ai-sdlc/knowledge/` in the maintained Bean Group workspace. Obtain project guides and feature records from that workspace's `ai-sdlc/projects/game-topup/docs/`, which Git ignores in this repo. If a required file is unavailable, pause the affected edit and ask the maintainer for access.

## Where things are

- For backend pricing work, inspect `backend/domain/prices.mjs` for price rules, `backend/application/pricing.mjs` for orchestration, and `backend/adapters/` for HTTP and persistence.
- For frontend routing, gateway wiring, localization, or legacy Gold integration, read the [frontend integration guide](docs/knowledge/frontend-conventions/SKILL.md).
- For scheduled exchange-rate changes, check `.github/workflows/capture-prices.yml`, the Node timer in `backend/index.mjs`, and the capture window in `backend/application/pricing.mjs` against the Vietnam-time contract in the [daily FX feature record](docs/features/game-topup-daily-fx.md). For changes to how the workflow calls the capture endpoint, check `api/runtime.mjs` as well.

## Running and verifying

- Use Node.js 22.13 or later and pnpm 11.5.1 as declared in `package.json`. Select applicable verification scripts from the root and frontend manifests.
- For browser integration changes, build `frontend/dist` and follow the smoke-test invocation in `test/migration-browser.py`.

<!-- /bmad:context -->
