import { clearCookieHeader, corsHeaders, getGggConfig, jsonResponse } from '../../_lib/session.js';

export async function onRequestOptions({ request }) {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}

export async function onRequestPost({ request, env }) {
  const cfg = getGggConfig(request, env);
  return jsonResponse(
    { success: true },
    200,
    { 'Set-Cookie': clearCookieHeader('poe_session', cfg.isSecure) },
    request
  );
}
