import {
  buildCookie,
  clearCookieHeader,
  encryptSession,
  getGggConfig,
  parseCookies,
  safeParseJson
} from '../../_lib/session.js';

export async function onRequestGet({ request, env }) {
  if (!env.SESSION_SECRET) {
    return new Response('Server misconfiguration: SESSION_SECRET not set', { status: 500 });
  }

  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const error = url.searchParams.get('error');

  if (error) {
    return new Response(`OAuth Error: ${error}`, { status: 400 });
  }

  const cookies = parseCookies(request.headers.get('Cookie'));
  const savedState = cookies.poe_state;
  if (!state || state !== savedState) {
    return new Response('CSRF verification failed: state mismatch', { status: 400 });
  }

  const verifier = cookies.poe_verifier;
  if (!verifier || !code) {
    return new Response('OAuth session expired: verifier or code not found', { status: 400 });
  }

  const cfg = getGggConfig(request, env);
  const tokenParams = new URLSearchParams({
    client_id: cfg.clientId,
    grant_type: 'authorization_code',
    code,
    redirect_uri: cfg.redirectUri,
    code_verifier: verifier
  });
  if (cfg.clientSecret) {
    tokenParams.append('client_secret', cfg.clientSecret);
  }

  try {
    const tokenResponse = await fetch('https://www.pathofexile.com/oauth/token', {
      method: 'POST',
      headers: {
        ...cfg.gggHeaders,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: tokenParams.toString()
    });

    const tokenData = await safeParseJson(tokenResponse);
    if (!tokenResponse.ok) {
      throw new Error(tokenData.error_description || tokenData.error || 'Token exchange failed');
    }

    const profileResponse = await fetch('https://api.pathofexile.com/profile', {
      headers: {
        ...cfg.gggHeaders,
        'Authorization': `Bearer ${tokenData.access_token}`
      }
    });

    const profileData = await safeParseJson(profileResponse);
    if (!profileResponse.ok) {
      throw new Error(profileData.error?.message || profileData.error || 'Failed to fetch user profile');
    }

    const session = {
      username: profileData.name,
      access_token: tokenData.access_token,
      refresh_token: tokenData.refresh_token || null,
      expires_at: Date.now() + ((tokenData.expires_in || 3600) * 1000)
    };

    const encryptedSession = await encryptSession(session, env.SESSION_SECRET);

    const headers = new Headers({ Location: cfg.frontendUrl });
    headers.append('Set-Cookie', clearCookieHeader('poe_verifier', cfg.isSecure));
    headers.append('Set-Cookie', clearCookieHeader('poe_state', cfg.isSecure));
    headers.append('Set-Cookie', buildCookie('poe_session', encryptedSession, {
      maxAge: 90 * 24 * 60 * 60,
      httpOnly: true,
      secure: cfg.isSecure,
      sameSite: 'Lax'
    }));

    return new Response(null, { status: 302, headers });
  } catch (err) {
    return new Response(`Authentication Failed: ${err.message}`, { status: 500 });
  }
}
