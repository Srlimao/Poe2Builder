import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const args = process.argv.slice(2);
const useD1 = args.includes('--d1') || !args.includes('--local');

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

export function extractMaxrollBuilds(html) {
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
      popularity: '',
      ehp: '',
      dps: '',
      tagsStr: JSON.stringify(tags),
      sourceUrl: hit.permalink || '',
      gameVersion,
      source: 'maxroll'
    });
  }

  return rows;
}

function sqlEscape(v) {
  if (v === null || v === undefined) return 'NULL';
  return `'${String(v).replace(/'/g, "''")}'`;
}

async function syncMaxrollBuilds() {
  console.log(`Fetching Maxroll PoE2 build guides (${useD1 ? 'Cloudflare D1' : 'Local SQLite'})...`);
  const res = await fetch(MAXROLL_GUIDES_URL, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`Maxroll HTTP ${res.status}`);

  const html = await res.text();
  const rows = extractMaxrollBuilds(html);
  console.log(`Parsed ${rows.length} Maxroll PoE2 builds.`);

  if (rows.length === 0) {
    throw new Error('Zero builds parsed from Maxroll');
  }

  if (useD1) {
    const sqlStatements = rows.map(r =>
      `INSERT INTO poe2builder_public_builds (source_id, pobb_url, build_name, author, class_name, ascendancy_name, popularity, ehp, dps, tags, source_url, game_version, source) VALUES (${sqlEscape(r.sourceId)}, ${sqlEscape(r.pobbUrl)}, ${sqlEscape(r.buildName)}, ${sqlEscape(r.author)}, ${sqlEscape(r.className)}, ${sqlEscape(r.ascendancyName)}, ${sqlEscape(r.popularity)}, ${sqlEscape(r.ehp)}, ${sqlEscape(r.dps)}, ${sqlEscape(r.tagsStr)}, ${sqlEscape(r.sourceUrl)}, ${sqlEscape(r.gameVersion)}, ${sqlEscape(r.source)}) ON CONFLICT(source_id) DO UPDATE SET pobb_url=excluded.pobb_url, build_name=excluded.build_name, author=excluded.author, class_name=excluded.class_name, ascendancy_name=excluded.ascendancy_name, tags=excluded.tags, source_url=excluded.source_url, game_version=excluded.game_version, source=excluded.source, updated_at=CURRENT_TIMESTAMP;`
    );
    const tmpFile = path.join(os.tmpdir(), `poe2builder_maxroll_${Date.now()}.sql`);
    fs.writeFileSync(tmpFile, sqlStatements.join('\n'));
    try {
      execFileSync(
        process.platform === 'win32' ? 'npx.cmd' : 'npx',
        ['wrangler', 'd1', 'execute', 'general-db', '--remote', '--file', tmpFile],
        { cwd: path.resolve(__dirname, '..'), stdio: 'inherit', shell: process.platform === 'win32' }
      );
    } finally {
      fs.unlinkSync(tmpFile);
    }
  } else {
    const db = require('../server/db.js');
    for (const r of rows) {
      await new Promise((resolve) => {
        db.run(
          `INSERT INTO public_builds (source_id, pobb_url, build_name, author, class_name, ascendancy_name, popularity, ehp, dps, tags, source_url, game_version, source)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(source_id) DO UPDATE SET
             pobb_url=excluded.pobb_url,
             build_name=excluded.build_name,
             author=excluded.author,
             class_name=excluded.class_name,
             ascendancy_name=excluded.ascendancy_name,
             tags=excluded.tags,
             source_url=excluded.source_url,
             game_version=excluded.game_version,
             source=excluded.source,
             updated_at=CURRENT_TIMESTAMP`,
          [r.sourceId, r.pobbUrl, r.buildName, r.author, r.className, r.ascendancyName, r.popularity, r.ehp, r.dps, r.tagsStr, r.sourceUrl, r.gameVersion, r.source],
          (err) => {
            if (err) console.error(`SQLite error for ${r.sourceId}:`, err.message);
            resolve();
          }
        );
      });
    }
    db.close();
  }

  console.log(`Synced ${rows.length} Maxroll builds.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  syncMaxrollBuilds().catch(err => {
    console.error('Scraper failed:', err);
    process.exitCode = 1;
  });
}
