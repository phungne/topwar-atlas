import { createRemoteJWKSet, jwtVerify } from 'jose';
import { buildServer } from '../backend/index.mjs';
import { openTursoStore } from '../backend/adapters/turso.mjs';

let runtime;
const issuer = 'https://token.actions.githubusercontent.com';
const githubKeys = createRemoteJWKSet(new URL(issuer + '/.well-known/jwks'));
const productionOrigin = () => new URL(process.env.GAME_TOPUP_ORIGIN ??
  ('https://' + (process.env.VERCEL_PROJECT_PRODUCTION_URL || 'topwar-atlas.vercel.app')));

async function initialize() {
  const { TURSO_DATABASE_URL, TURSO_AUTH_TOKEN,
    GAME_TOPUP_ADMIN_USER, GAME_TOPUP_ADMIN_PASSWORD } = process.env;
  if (!TURSO_DATABASE_URL || !TURSO_AUTH_TOKEN) throw new Error('DATABASE_CONFIGURATION_REQUIRED');
  const origin = productionOrigin();
  if (origin.protocol !== 'https:') throw new Error('HTTPS_ORIGIN_REQUIRED');
  const storage = await openTursoStore({ url: TURSO_DATABASE_URL, authToken: TURSO_AUTH_TOKEN });
  return buildServer({
    storage, configuredOrigin: origin.origin, secureCookies: true, vercelProxy: process.env.VERCEL === '1',
    adminUser: GAME_TOPUP_ADMIN_USER, adminPassword: GAME_TOPUP_ADMIN_PASSWORD,
  });
}

function response(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function canCapture(req) {
  const token = /^Bearer (\S{1,8192})$/.exec(req.headers.authorization ?? '')?.[1];
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, githubKeys, {
      algorithms: ['RS256'], issuer, audience: productionOrigin().origin,
      requiredClaims: ['exp', 'iat'], maxTokenAge: '6m',
    });
    return payload.repository_id === '1484448892' &&
      payload.repository === 'phungne/topwar-atlas' &&
      payload.ref === 'refs/heads/main' &&
      payload.workflow_ref === 'phungne/topwar-atlas/.github/workflows/capture-prices.yml@refs/heads/main' &&
      ['schedule', 'workflow_dispatch', 'push'].includes(payload.event_name);
  } catch {
    return false;
  }
}

export default async function handler(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const routed = url.searchParams.get('__atlas_route');
  url.searchParams.delete('__atlas_route');
  if (url.pathname === '/api/runtime') {
    if (!routed || !/^\/(?:api\/[a-z0-9/-]+|gold(?:\.[a-z]+)?|gold-engine\.mjs|index\.html)?$/.test(routed)) {
      return response(res, 404, { error: { code: 'NOT_FOUND' } });
    }
    url.pathname = routed;
  }
  const capture = url.pathname === '/api/jobs/capture';
  if (capture && req.method !== 'POST') return response(res, 405, { error: { code: 'METHOD_NOT_ALLOWED' } });
  if (capture && !(await canCapture(req))) return response(res, 401, { error: { code: 'AUTH_REQUIRED' } });
  try {
    runtime ??= initialize().catch(error => { runtime = undefined; throw error; });
    const app = await runtime;
    if (capture) {
      const result = await app.capture();
      return response(res, result === 'upstream-unavailable' ? 503 : 200, { result });
    }
    req.url = url.pathname + url.search;
    return app.server.listeners('request')[0](req, res);
  } catch (error) {
    console.error('game_topup_runtime_failed', error?.code ?? error?.name ?? 'ERROR');
    return response(res, 503, { error: { code: 'RUNTIME_UNAVAILABLE' } });
  }
}
