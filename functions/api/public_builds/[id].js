import { corsHeaders, jsonResponse } from '../../_lib/session.js';

export async function onRequestOptions({ request }) {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}

export async function onRequestGet({ request, env, params }) {
  try {
    const row = await env.DB.prepare(
      `SELECT * FROM poe2builder_public_builds WHERE id = ?`
    ).bind(params.id).first();

    if (!row) {
      return jsonResponse({ error: 'Build not found' }, 404, {}, request);
    }
    return jsonResponse(row, 200, {}, request);
  } catch (err) {
    return jsonResponse({ error: err.message }, 500, {}, request);
  }
}
