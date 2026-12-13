const MAXROLL_GUIDES_URL = 'https://maxroll.gg/poe2/build-guides';
const UA = 'Poe2Builder Automated Scraper / 2.2 (+https://poe2builder.com)';

function normalizeAscendancyName(name) {
  if (!name) return 'None';
  return name.replace(/\bAt\b/g, 'at');
}

function extractVersion(hit) {
  const candidates = [
    hit?.game_versions?.[0]?.name,
    hit?.tags?.[0]?.name,
    hit?.taxonomies?.post_tag?.[0]?.replace(/-/g, '.')
  ];
  for (const cand of candidates) {
    if (!cand) continue;
    const match = String(cand).match(/(\d+\.\d+(?:\.\d+)?)/);
    if (match) return match[1];
  }
  return '';
}

function resolveClassAndAscendancy(hit, classTerms) {
  const slugs = Array.isArray(hit?.taxonomies?.classes) ? hit.taxonomies.classes : [];
  let className = '';
  const matchedAscs = [];

  for (const clsTerm of classTerms || []) {
    if (slugs.includes(clsTerm.slug)) {
      className = clsTerm.name;
    }
    for (const child of clsTerm.childTerms || []) {
      if (slugs.includes(child.slug)) {
        if (!className) className = clsTerm.name;
        matchedAscs.push(normalizeAscendancyName(child.name));
      }
    }
  }

  let ascendancyName = 'None';
  if (matchedAscs.length === 1) {
    ascendancyName = matchedAscs[0];
  } else if (matchedAscs.length > 1) {
    const titleLower = (hit?.post_title || '').toLowerCase();
    const titleMatches = matchedAscs.filter(a => titleLower.includes(a.toLowerCase()));
    if (titleMatches.length === 1) {
      ascendancyName = titleMatches[0];
    }
  }

  return { className, ascendancyName };
}

function extractMaxrollBuilds(html) {
  const match = html.match(/window\.__remixContext\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
  if (!match) {
    throw new Error('Could not locate __remixContext in Maxroll build guides page');
  }

  const ctx = JSON.parse(match[1]);
  const searchData = ctx?.state?.loaderData?.['-build-guides-poe2']?.searchData;
  const hits = searchData?.initialSearchResponse?.hits || [];
  const classTerms = searchData?.terms?.classes || [];
  const metaTerms = searchData?.terms?.metas || [];
  const metaNameBySlug = new Map(metaTerms.map(t => [t.slug, t.name]));

  const rows = [];
  for (const hit of hits) {
    const plannerId = hit?.plannerId || hit?.skills?.embed_id;
    if (!plannerId || !hit?.id || !hit?.post_title) continue;

    const { className, ascendancyName } = resolveClassAndAscendancy(hit, classTerms);
    const gameVersion = extractVersion(hit);
    const metaSlugs = Array.isArray(hit?.taxonomies?.metas) ? hit.taxonomies.metas : [];
    const tags = metaSlugs.map(slug => metaNameBySlug.get(slug) || slug);

    rows.push({
      sourceId: `maxroll-${hit.id}`,
      pobbUrl: `https://planners.maxroll.gg/profiles/load/poe2/${plannerId}`,
      buildName: hit.post_title,
      author: hit.post_author?.display_name || 'Maxroll',
      className,
      ascendancyName,
      tagsStr: JSON.stringify(tags),
      sourceUrl: hit.permalink || '',
      gameVersion,
      source: 'maxroll'
    });
  }

  return rows;
}

async function runSync(env) {
  const res = await fetch(MAXROLL_GUIDES_URL, { headers: { 'User-Agent': UA } });
  if (res.status === 403 || res.status === 429) {
    return { ok: false, blocked: true, synced: 0, subrequests: 1, errors: [`HTTP ${res.status}`] };
  }
  if (!res.ok) {
    return { ok: false, blocked: false, synced: 0, subrequests: 1, errors: [`HTTP ${res.status}`] };
  }

  const html = await res.text();
  const rows = extractMaxrollBuilds(html);
  const stmt = env.DB.prepare(
    `INSERT INTO poe2builder_public_builds
     (source_id, pobb_url, build_name, author, class_name, ascendancy_name, popularity, ehp, dps, tags, source_url, game_version, source)
     VALUES (?, ?, ?, ?, ?, ?, '', '', '', ?, ?, ?, ?)
     ON CONFLICT(source_id) DO UPDATE SET
       pobb_url = excluded.pobb_url,
       build_name = excluded.build_name,
       author = excluded.author,
       class_name = excluded.class_name,
       ascendancy_name = excluded.ascendancy_name,
       tags = excluded.tags,
       source_url = excluded.source_url,
       game_version = excluded.game_version,
       source = excluded.source,
       updated_at = CURRENT_TIMESTAMP`
  );

  const batches = [];
  for (let i = 0; i < rows.length; i += 25) {
    const chunk = rows.slice(i, i + 25).map(r =>
      stmt.bind(
        r.sourceId,
        r.pobbUrl,
        r.buildName,
        r.author,
        r.className,
        r.ascendancyName,
        r.tagsStr,
        r.sourceUrl,
        r.gameVersion,
        r.source
      )
    );
    batches.push(env.DB.batch(chunk));
  }
  await Promise.all(batches);

  return { ok: true, blocked: false, synced: rows.length, subrequests: 1, errors: [] };
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runSync(env));
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/health') {
      return Response.json({ ok: true, worker: 'poe2builder-cron' });
    }
    if (request.method === 'POST' && url.pathname === '/run') {
      const auth = request.headers.get('Authorization') || '';
      if (!env.CRON_SECRET || auth !== `Bearer ${env.CRON_SECRET}`) {
        return Response.json({ error: 'Unauthorized' }, { status: 401 });
      }
      const report = await runSync(env);
      return Response.json(report);
    }
    return Response.json({ ok: true, service: 'poe2builder-cron', schedule: '0 6 * * 1' });
  }
};
