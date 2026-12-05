const ALLOWED_ORIGINS = new Set([
  'https://poe2builder.com',
  'https://www.poe2builder.com',
  'https://poe2builder.pages.dev',
  'https://poe2builder-ds5.pages.dev'
]);

export function isAllowedOrigin(origin) {
  if (!origin) return false;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;
  return false;
}

export function corsHeaders(request) {
  const origin = request.headers.get('Origin');
  if (!origin || !isAllowedOrigin(origin)) {
    return {};
  }
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Vary': 'Origin'
  };
}

export function jsonResponse(data, status = 200, extraHeaders = {}, request = null) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    ...(request ? corsHeaders(request) : {}),
    ...extraHeaders
  });
  return new Response(JSON.stringify(data), { status, headers });
}

export function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(val);
      } catch {
        cookies[key] = val;
      }
    }
  }
  return cookies;
}

export function buildCookie(name, value, { maxAge, httpOnly = true, secure = true, sameSite = 'Lax', path = '/' } = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${path}`, `SameSite=${sameSite}`];
  if (httpOnly) parts.push('HttpOnly');
  if (secure) parts.push('Secure');
  if (typeof maxAge === 'number') parts.push(`Max-Age=${maxAge}`);
  return parts.join('; ');
}

export function clearCookieHeader(name, secure = true) {
  return buildCookie(name, '', { maxAge: 0, httpOnly: true, secure, sameSite: 'Lax', path: '/' });
}

export function base64UrlEncode(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = '';
  for (let i = 0; i < arr.length; i++) {
    binary += String.fromCharCode(arr[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlDecode(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

async function getAesGcmKey(secret) {
  if (!secret) {
    throw new Error('SESSION_SECRET is not configured');
  }
  const raw = new TextEncoder().encode(secret);
  const digest = await crypto.subtle.digest('SHA-256', raw);
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function encryptSession(obj, secret) {
  const key = await getAesGcmKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(obj));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
  return `${base64UrlEncode(iv)}.${base64UrlEncode(ciphertext)}`;
}

export async function decryptSession(token, secret) {
  if (!token || !secret) return null;
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const iv = base64UrlDecode(parts[0]);
    const ciphertext = base64UrlDecode(parts[1]);
    const key = await getAesGcmKey(secret);
    const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
    return JSON.parse(new TextDecoder().decode(plaintext));
  } catch {
    return null;
  }
}

export async function generatePKCE() {
  const verifierBytes = crypto.getRandomValues(new Uint8Array(32));
  const verifier = base64UrlEncode(verifierBytes);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const challenge = base64UrlEncode(digest);
  return { verifier, challenge };
}

export function generateRandomHex(byteLength = 16) {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

export function getGggConfig(request, env) {
  const url = new URL(request.url);
  const clientId = env.POE_CLIENT_ID || 'Poe2BuildPlannerEditor';
  const clientSecret = env.POE_CLIENT_SECRET || '';
  const contactEmail = env.POE_CONTACT_EMAIL || 'admin@poe2builder.dev';
  const redirectUri = env.POE_REDIRECT_URI || `${url.origin}/api/auth/callback`;
  const frontendUrl = env.FRONTEND_URL || `${url.origin}/`;
  const isSecure = url.protocol === 'https:';
  return {
    clientId,
    clientSecret,
    contactEmail,
    redirectUri,
    frontendUrl,
    isSecure,
    gggHeaders: {
      'User-Agent': `OAuth ${clientId}/1.0.0 (contact: ${contactEmail})`
    }
  };
}

export async function safeParseJson(response) {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    return { error: `Upstream HTTP ${response.status}: ${text.slice(0, 200)}` };
  }
}

async function performTokenRefresh(refreshToken, cfg) {
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    grant_type: 'refresh_token',
    refresh_token: refreshToken
  });
  if (cfg.clientSecret) {
    params.append('client_secret', cfg.clientSecret);
  }

  const response = await fetch('https://www.pathofexile.com/oauth/token', {
    method: 'POST',
    headers: {
      ...cfg.gggHeaders,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: params.toString()
  });

  const data = await safeParseJson(response);
  if (!response.ok) {
    throw new Error(data.error_description || data.error || 'Token refresh failed');
  }
  return data;
}

export async function getOrRefreshSession(request, env) {
  if (!env.SESSION_SECRET) return { session: null, setCookie: null };
  const cookies = parseCookies(request.headers.get('Cookie'));
  const sessionCookie = cookies.poe_session;
  if (!sessionCookie) return { session: null, setCookie: null };

  const session = await decryptSession(sessionCookie, env.SESSION_SECRET);
  if (!session) return { session: null, setCookie: null };

  const cfg = getGggConfig(request, env);
  const now = Date.now();
  if (session.expires_at - now < 5 * 60 * 1000) {
    if (!session.refresh_token) {
      return { session: null, setCookie: clearCookieHeader('poe_session', cfg.isSecure) };
    }
    try {
      const tokenData = await performTokenRefresh(session.refresh_token, cfg);
      const updated = {
        ...session,
        access_token: tokenData.access_token,
        refresh_token: tokenData.refresh_token || session.refresh_token,
        expires_at: Date.now() + ((tokenData.expires_in || 3600) * 1000)
      };
      const encrypted = await encryptSession(updated, env.SESSION_SECRET);
      const setCookie = buildCookie('poe_session', encrypted, {
        maxAge: 90 * 24 * 60 * 60,
        httpOnly: true,
        secure: cfg.isSecure,
        sameSite: 'Lax'
      });
      return { session: updated, setCookie };
    } catch {
      return { session: null, setCookie: clearCookieHeader('poe_session', cfg.isSecure) };
    }
  }

  return { session, setCookie: null };
}
