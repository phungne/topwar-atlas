#!/usr/bin/env bash
set -euo pipefail

origin="${ATLAS_ORIGIN%/}"
if [[ ! "$origin" =~ ^https://[a-zA-Z0-9.-]+(:[0-9]+)?$ ]]; then
  echo "::error::ATLAS_PRODUCTION_URL must be an HTTPS origin" >&2
  exit 1
fi
if [[ -z "$ATLAS_CAPTURE_BASIC_TOKEN" ]]; then
  echo "::error::ATLAS_CAPTURE_BASIC_TOKEN secret is not set" >&2
  exit 1
fi

basic_token=$(printf 'capture:%s' "$ATLAS_CAPTURE_BASIC_TOKEN" | base64 | tr -d '\n')
echo "::add-mask::$ATLAS_CAPTURE_BASIC_TOKEN"
echo "::add-mask::$basic_token"
curl_args=(
  --fail-with-body --silent --show-error --max-time 70 --request POST
  --write-out '\nHTTP %{response_code} | DNS %{time_namelookup}s | TCP %{time_connect}s | TLS %{time_appconnect}s | First byte %{time_starttransfer}s | Total %{time_total}s | Vercel request ID: %header{x-vercel-id}\n'
  --header "Authorization: Basic $basic_token"
)

case "${ATLAS_CAPTURE_API_VERSION:-legacy}" in
  legacy)
    endpoint="/api/jobs/capture"
    ;;
  v2)
    endpoint="/api/v2/jobs/capture"
    curl_args+=(
      --header 'Content-Type: application/json'
      --data '{"data":{},"errorCode":null,"errorMessage":null,"error3rdParty":null,"error3rdMsg":null}'
    )
    ;;
  *)
    echo "::error::ATLAS_CAPTURE_API_VERSION must be legacy or v2" >&2
    exit 1
    ;;
esac

echo "POST $origin$endpoint"
TZ=Asia/Ho_Chi_Minh date '+Started at %Y-%m-%d %H:%M:%S %Z'
curl "${curl_args[@]}" "$origin$endpoint"
