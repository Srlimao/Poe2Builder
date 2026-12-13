import { corsHeaders, jsonResponse } from '../../_lib/session.js';

const ALLOWED_POB_HOSTS = new Set([
  'pobb.in',
  'www.pobb.in',
  'pastebin.com',
  'poe.ninja',
  'poe2db.tw',
  'planners.maxroll.gg',
  'maxroll.gg'
]);

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

export async function onRequestOptions({ request }) {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}

export async function onRequestGet({ request }) {
  const reqUrl = new URL(request.url);
  const targetUrl = reqUrl.searchParams.get('url');
  if (!targetUrl) {
    return jsonResponse({ error: 'Missing target URL parameter' }, 400, {}, request);
  }

  let parsed;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return jsonResponse({ error: 'Invalid target URL' }, 400, {}, request);
  }

  if (parsed.protocol !== 'https:') {
    return jsonResponse({ error: 'Only HTTPS URLs are permitted' }, 403, {}, request);
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_POB_HOSTS.has(host)) {
    return jsonResponse({ error: `Host "${host}" is not in the permitted PoB2 source allowlist` }, 403, {}, request);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);

  try {
    const response = await fetch(parsed.toString(), {
      headers: {
        'User-Agent': 'Poe2Builder-Proxy/1.0 (+https://poe2builder.com)'
      },
      redirect: 'follow',
      signal: controller.signal
    });

    const finalHost = new URL(response.url).hostname.toLowerCase();
    if (!ALLOWED_POB_HOSTS.has(finalHost)) {
      return jsonResponse({ error: 'Redirect to non-allowlisted host blocked' }, 403, {}, request);
    }

    if (!response.ok) {
      return jsonResponse({ error: `Upstream target returned HTTP ${response.status}` }, 502, {}, request);
    }

    const contentLength = Number(response.headers.get('content-length') || 0);
    if (contentLength > MAX_BYTES) {
      return jsonResponse({ error: 'Upstream response exceeds 5 MB limit' }, 413, {}, request);
    }

    const buf = await response.arrayBuffer();
    if (buf.byteLength > MAX_BYTES) {
      return jsonResponse({ error: 'Upstream response exceeds 5 MB limit' }, 413, {}, request);
    }

    const text = new TextDecoder().decode(buf);
    const headers = new Headers({
      'Content-Type': 'text/plain; charset=utf-8',
      ...corsHeaders(request)
    });
    return new Response(text, { status: 200, headers });
  } catch (err) {
    return jsonResponse({ error: `Failed to fetch target URL: ${err.message}` }, 502, {}, request);
  } finally {
    clearTimeout(timer);
  }
}
