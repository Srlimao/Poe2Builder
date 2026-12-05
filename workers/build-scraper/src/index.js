const BASE_URL = 'https://pobarchives.com';
const SCRAPE_PATH = '/builds/poe2';
// Cloudflare Workers Free Plan allows 50 subrequests per invocation.
// 2 listing pages + up to 14 new builds * 2 subrequests (build page + pobb.in/raw) = 30 subrequests max.
const MAX_PAGES = 2;
const MAX_NEW_BUILDS_PER_RUN = 14;

const UA = 'Poe2Builder Automated Scraper / 1.0 (+https://poe2builder.com)';

function decodeHtmlEntities(str) {
  if (!str) return '';
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTags(html) {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' '));
}

async function parsePobMetadata(base64Code) {
  const b64 = base64Code.trim().replace(/-/g, '+').replace(/_/g, '/');
  const binStr = atob(b64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  const xml = await new Response(stream).text();

  const className = xml.match(/<Build[^>]*className="([^"]*)"/)?.[1] || '';
  const ascendancyName = xml.match(/<Build[^>]*ascendClassName="([^"]*)"/)?.[1] || '';
  const firstSpecTitle = xml.match(/<Spec[^>]*title="([^"]*)"/)?.[1] || '';

  return {
    className: decodeHtmlEntities(className),
    ascendancyName: decodeHtmlEntities(ascendancyName),
    firstSpecTitle: decodeHtmlEntities(firstSpecTitle)
  };
}

function extractListingLinks(html) {
  const links = [];
  const regex = /href="(\/build\/[^"#?]+)"/g;
  for (const m of html.matchAll(regex)) {
    const href = m[1];
    if (href.length > 8 && !links.includes(href)) {
      links.push(href);
    }
  }
  return links;
}

function extractBuildMetadata(html) {
  const pobbMatch = html.match(/https:\/\/pobb\.in\/[a-zA-Z0-9_-]+/);
  const pobbUrl = pobbMatch ? pobbMatch[0] : null;

  const titleMatch = html.match(/class="[^"]*sp-lg-title[^"]*"[^>]*>([\s\S]*?)<\/[^>]+>/);
  const buildName = titleMatch ? stripTags(titleMatch[1]) : '';

  const authorBlock = html.match(/class="[^"]*list-meta2[^"]*"[\s\S]*?class="[^"]*for-what[^"]*"[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/);
  const author = authorBlock ? stripTags(authorBlock[1]) : '';

  let popularity = '';
  let ehp = '';
  let dps = '';
  const metaMatch = html.match(/class="[^"]*property-meta[^"]*"([\s\S]*?)<\/div>/);
  if (metaMatch) {
    const spans = metaMatch[1].matchAll(/<span[^>]*>([\s\S]*?)<\/span>/g);
    for (const s of spans) {
      const inner = s[1];
      const text = stripTags(inner);
      if (inner.includes('fa-heart')) popularity = text;
      else if (inner.includes('fa-hand-holding-medical')) ehp = text;
      else if (inner.includes('fa-bow-arrow')) dps = text;
    }
  }

  const tags = [];
  const tagMatches = html.matchAll(/class="[^"]*content-tag[^"]*"[^>]*>([\s\S]*?)<\/[^>]+>/g);
  for (const t of tagMatches) {
    const val = stripTags(t[1]);
    if (val) tags.push(val);
  }

  return { pobbUrl, buildName, author, popularity, ehp, dps, tags };
}

async function runSync(env) {
  const existingRes = await env.DB.prepare('SELECT source_id FROM poe2builder_public_builds').all();
  const existingIds = new Set((existingRes.results || []).map(r => r.source_id));

  let subrequests = 0;
  let inserted = 0;
  let skipped = 0;
  let errors = [];
  let blocked = false;

  for (let page = 1; page <= MAX_PAGES; page++) {
    if (inserted >= MAX_NEW_BUILDS_PER_RUN || subrequests >= 45) break;

    const listUrl = `${BASE_URL}${SCRAPE_PATH}?goldenPage=${page}`;
    subrequests++;
    const res = await fetch(listUrl, { headers: { 'User-Agent': UA } });
    if (res.status === 403 || res.status === 429) {
      blocked = true;
      errors.push(`Upstream returned HTTP ${res.status} (bot/rate gate) on page ${page}`);
      break;
    }
    if (!res.ok) {
      errors.push(`Page ${page} HTTP ${res.status}`);
      continue;
    }

    const html = await res.text();
    const links = extractListingLinks(html);

    for (const link of links) {
      if (inserted >= MAX_NEW_BUILDS_PER_RUN || subrequests >= 45) break;
      const sourceId = link.replace('/build/', '');
      if (existingIds.has(sourceId)) {
        skipped++;
        continue;
      }

      try {
        subrequests++;
        const buildRes = await fetch(`${BASE_URL}${link}`, { headers: { 'User-Agent': UA } });
        if (!buildRes.ok) {
          errors.push(`${sourceId}: build page HTTP ${buildRes.status}`);
          continue;
        }
        const buildHtml = await buildRes.text();
        const meta = extractBuildMetadata(buildHtml);
        if (!meta.pobbUrl) continue;

        subrequests++;
        const rawUrl = `${meta.pobbUrl.replace(/\/+$/, '')}/raw`;
        const pobRes = await fetch(rawUrl, { headers: { 'User-Agent': UA } });
        if (!pobRes.ok) {
          errors.push(`${sourceId}: pobb.in HTTP ${pobRes.status}`);
          continue;
        }
        const rawPob = await pobRes.text();
        const pobMeta = await parsePobMetadata(rawPob);

        const finalName = meta.buildName || pobMeta.firstSpecTitle || `Imported Build ${sourceId}`;
        await env.DB.prepare(
          `INSERT OR IGNORE INTO poe2builder_public_builds
           (source_id, pobb_url, build_name, author, class_name, ascendancy_name, popularity, ehp, dps, tags, source_url)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          sourceId,
          meta.pobbUrl,
          finalName,
          meta.author,
          pobMeta.className,
          pobMeta.ascendancyName,
          meta.popularity,
          meta.ehp,
          meta.dps,
          JSON.stringify(meta.tags),
          `${BASE_URL}${link}`
        ).run();

        existingIds.add(sourceId);
        inserted++;
      } catch (err) {
        errors.push(`${sourceId}: ${err.message}`);
      }
    }
  }

  return { ok: !blocked, blocked, inserted, skipped, subrequests, errors };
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
    return Response.json({ ok: true, service: 'poe2builder-cron', schedule: '0 6 * * *' });
  }
};
