# Setting Up the Capture Basic Token

The GitHub Actions workflow authenticates only `POST /api/jobs/capture`. Configure a
single shared secret on both Vercel and GitHub.

## Vercel Production

Add this environment variable to the production deployment:

```text
GAME_TOPUP_CAPTURE_BASIC_TOKEN=<a-long-random-secret>
```

Generate a secret locally, then add it with the Vercel CLI:

```bash
cd ai-sdlc/projects/game-topup
vercel env add GAME_TOPUP_CAPTURE_BASIC_TOKEN production
vercel --prod
```

## GitHub Actions

In the repository settings, add Actions secret:

```text
ATLAS_CAPTURE_BASIC_TOKEN=<the-same-secret>
```

The workflow sends `ATLAS_CAPTURE_BASIC_TOKEN` using HTTP Basic authorization.
It does not request a short-lived identity token and does not call `/api/session`.

## Verification

Run the **Capture prices** workflow manually. A valid secret should return 200 for a
captured or already-captured snapshot. Missing or invalid incoming credentials return
401 when the server secret is configured; missing or blank server configuration returns
500 `CAPTURE_BASIC_TOKEN_CONFIGURATION_REQUIRED`.
