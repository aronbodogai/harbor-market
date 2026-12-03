import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { Env } from './env';

export async function mcpActor(request: Request, env: Env): Promise<string | null> {
  const assertion = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!env.MCP_ACCESS_ISSUER || !env.MCP_ACCESS_AUDIENCE || !assertion) return null;
  try {
    const issuer = new URL(env.MCP_ACCESS_ISSUER);
    if (issuer.protocol !== 'https:' || !issuer.hostname.endsWith('.cloudflareaccess.com')) return null;
    const keys = createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer));
    const { payload } = await jwtVerify(assertion, keys, {
      issuer: issuer.origin, audience: env.MCP_ACCESS_AUDIENCE, algorithms: ['RS256'],
      requiredClaims: ['iss', 'aud', 'sub', 'exp'],
    });
    return payload.sub ? 'access:' + payload.sub : null;
  } catch {
    return null;
  }
}
