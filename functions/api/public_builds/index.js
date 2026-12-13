import { corsHeaders, jsonResponse } from '../../_lib/session.js';

export async function onRequestOptions({ request }) {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}

export async function onRequestGet({ request, env }) {
  try {
    const { results } = await env.DB.prepare(
      `SELECT id, source_id, pobb_url, build_name, author, class_name, ascendancy_name, popularity, ehp, dps, tags, source_url, game_version, source, created_at
       FROM poe2builder_public_builds
       ORDER BY id DESC
       LIMIT 200`
    ).all();
    return jsonResponse(results || [], 200, {}, request);
  } catch (err) {
    return jsonResponse({ error: err.message }, 500, {}, request);
  }
}
