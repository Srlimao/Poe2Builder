import { corsHeaders, getOrRefreshSession, jsonResponse } from '../../_lib/session.js';

export async function onRequestOptions({ request }) {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}

export async function onRequestPost({ request, env }) {
  const { session, setCookie } = await getOrRefreshSession(request, env);
  const extraHeaders = setCookie ? { 'Set-Cookie': setCookie } : {};

  if (!session) {
    return jsonResponse({ error: 'Unauthorized: PoE account not linked' }, 401, extraHeaders, request);
  }

  let buildData;
  try {
    buildData = await request.json();
  } catch {
    return jsonResponse({ error: 'Bad Request: Invalid JSON body' }, 400, extraHeaders, request);
  }

  if (!buildData || typeof buildData !== 'object' || !buildData.name) {
    return jsonResponse({ error: 'Bad Request: Invalid build JSON (missing name)' }, 400, extraHeaders, request);
  }

  const serialized = JSON.stringify(buildData);
  if (serialized.length > 1024 * 1024) {
    return jsonResponse({ error: 'Payload too large' }, 413, extraHeaders, request);
  }

  const existing = await env.DB.prepare(
    `SELECT id FROM poe2builder_user_builds WHERE account_name = ? AND build_name = ? LIMIT 1`
  ).bind(session.username, buildData.name).first();

  let buildId;
  if (existing) {
    await env.DB.prepare(
      `UPDATE poe2builder_user_builds SET build_data = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`
    ).bind(serialized, existing.id).run();
    buildId = existing.id;
  } else {
    const res = await env.DB.prepare(
      `INSERT INTO poe2builder_user_builds (account_name, build_name, build_data) VALUES (?, ?, ?)`
    ).bind(session.username, buildData.name, serialized).run();
    buildId = res.meta?.last_row_id ?? null;
  }

  return jsonResponse({
    success: true,
    message: 'Build uploaded successfully!',
    account: session.username,
    id: buildId,
    timestamp: new Date().toISOString()
  }, 200, extraHeaders, request);
}
