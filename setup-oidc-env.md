# Setting Up OIDC Environment Variables on Vercel Production

The GitHub Actions workflow needs OIDC configuration to authenticate with your production API endpoint. Follow these steps:

## Option 1: Via Vercel Dashboard

1. Go to https://vercel.com/dashboard
2. Select the **game-topup** project
3. Go to **Settings** → **Environment Variables**
4. Click **Add New** and add each of these (set to **Production** only):

```
GAME_TOPUP_OIDC_ISSUER=https://token.actions.githubusercontent.com
GAME_TOPUP_OIDC_REPOSITORY=phungne/topwar-atlas
GAME_TOPUP_OIDC_REPOSITORY_ID=787491825
GAME_TOPUP_OIDC_REF=refs/heads/main
GAME_TOPUP_OIDC_WORKFLOW_REF=phungne/topwar-atlas/.github/workflows/capture-prices.yml@refs/heads/main
GAME_TOPUP_OIDC_EVENT=schedule,workflow_dispatch
```

5. Click **Save**
6. Redeploy your production branch to apply the changes

## Option 2: Via Vercel CLI

```bash
# Install Vercel CLI if not already installed
npm i -g vercel

# Login to Vercel
vercel login

# Navigate to project
cd ai-sdlc/projects/game-topup

# Add environment variables
vercel env add GAME_TOPUP_OIDC_ISSUER production
vercel env add GAME_TOPUP_OIDC_REPOSITORY production
# ... repeat for each variable

# Redeploy production
vercel --prod
```

## Verification

After setting these variables, run the workflow again:
- The OIDC token request should succeed
- The API endpoint should accept the authenticated request
- The price capture should complete successfully

## Why This Is Needed

The `/api/jobs/capture` endpoint uses GitHub OIDC to verify that requests come from your GitHub Actions workflow. The environment variables tell the endpoint:
- Who is allowed to call it (GitHub Actions)
- Which repository can call it
- Which workflow events are allowed (schedule and workflow_dispatch)

Without these variables configured on production, the JWT verification fails with 401 Unauthorized.
