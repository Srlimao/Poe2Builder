import { corsHeaders, getOrRefreshSession, jsonResponse } from '../../_lib/session.js';

export async function onRequestOptions({ request }) {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}

export async function onRequestGet({ request, env }) {
  const { session, setCookie } = await getOrRefreshSession(request, env);
  const extraHeaders = setCookie ? { 'Set-Cookie': setCookie } : {};
  if (!session) {
    return jsonResponse({ loggedIn: false }, 200, extraHeaders, request);
  }
  return jsonResponse({ loggedIn: true, name: session.username }, 200, extraHeaders, request);
}
