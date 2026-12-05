import { buildCookie, generatePKCE, generateRandomHex, getGggConfig } from '../../_lib/session.js';

export async function onRequestGet({ request, env }) {
  const cfg = getGggConfig(request, env);
  const { verifier, challenge } = await generatePKCE();
  const state = generateRandomHex(16);

  const authUrl =
    `https://www.pathofexile.com/oauth/authorize?` +
    `client_id=${encodeURIComponent(cfg.clientId)}` +
    `&response_type=code` +
    `&scope=${encodeURIComponent('account:profile')}` +
    `&state=${encodeURIComponent(state)}` +
    `&redirect_uri=${encodeURIComponent(cfg.redirectUri)}` +
    `&code_challenge=${encodeURIComponent(challenge)}` +
    `&code_challenge_method=S256`;

  const headers = new Headers({ Location: authUrl });
  headers.append('Set-Cookie', buildCookie('poe_verifier', verifier, { maxAge: 600, httpOnly: true, secure: cfg.isSecure, sameSite: 'Lax' }));
  headers.append('Set-Cookie', buildCookie('poe_state', state, { maxAge: 600, httpOnly: true, secure: cfg.isSecure, sameSite: 'Lax' }));

  return new Response(null, { status: 302, headers });
}
