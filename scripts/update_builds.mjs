import * as cheerio from 'cheerio';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { parsePob2 } from '../src/renderer/src/utils/pob2Parser.js';

const require = createRequire(import.meta.url);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const args = process.argv.slice(2);
const useD1 = args.includes('--d1') || !args.includes('--local');
const numericArg = args.find(a => /^\d+$/.test(a));
const parsedPages = numericArg ? parseInt(numericArg, 10) : NaN;
const MAX_PAGES = !isNaN(parsedPages) && parsedPages > 0 ? parsedPages : 5;

const BASE_URL = 'https://pobarchives.com';
const SCRAPE_PATH = '/builds/poe2';
const SCRAPE_PARAMS = '';

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function fetchHtml(url) {
  console.log(`Fetching ${url}...`);
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Poe2Builder Automated Scraper / 1.0 (contact: admin@poe2builder.dev)'
    }
  });
  if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
  return await res.text();
}

function sqlEscape(v) {
  if (v === null || v === undefined) return 'NULL';
  return `'${String(v).replace(/'/g, "''")}'`;
}

async function scrapeBuilds() {
  console.log(`Starting automated build scrape (${useD1 ? 'Cloudflare D1' : 'Local SQLite'})...`);

  const db = useD1 ? null : require('../server/db.js');
  const existingIds = new Set();

  if (useD1) {
    try {
      const out = execFileSync(
        process.platform === 'win32' ? 'npx.cmd' : 'npx',
        ['wrangler', 'd1', 'execute', 'general-db', '--remote', '--json', '--command', 'SELECT source_id FROM poe2builder_public_builds'],
        { cwd: path.resolve(__dirname, '..'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' }
      );
      const parsed = JSON.parse(out);
      const rows = parsed?.[0]?.results || [];
      for (const r of rows) {
        if (r.source_id) existingIds.add(r.source_id);
      }
      console.log(`Loaded ${existingIds.size} existing builds from D1 general-db.`);
    } catch (e) {
      console.warn('Could not preload existing D1 IDs, continuing with INSERT OR IGNORE:', e.message);
    }
  }

  let totalScraped = 0;
  const newRows = [];

  for (let page = 1; page <= MAX_PAGES; page++) {
    console.log(`\n--- Scraping Page ${page} ---`);
    let html;
    try {
      const url = SCRAPE_PARAMS
        ? `${BASE_URL}${SCRAPE_PATH}?${SCRAPE_PARAMS}&goldenPage=${page}`
        : `${BASE_URL}${SCRAPE_PATH}?goldenPage=${page}`;
      html = await fetchHtml(url);
    } catch (e) {
      console.error(`Failed to fetch page ${page}:`, e.message);
      continue;
    }

    const $ = cheerio.load(html);
    const buildLinks = [];
    $('a').each((i, el) => {
      const href = $(el).attr('href');
      if (href && href.startsWith('/build/') && href.length > 8 && !buildLinks.includes(href)) {
        buildLinks.push(href);
      }
    });

    console.log(`Found ${buildLinks.length} build links on page ${page}.`);

    for (const link of buildLinks) {
      const sourceId = link.replace('/build/', '');

      if (useD1) {
        if (existingIds.has(sourceId)) {
          console.log(`Build ${sourceId} already exists in D1. Skipping.`);
          continue;
        }
      } else {
        const existing = await new Promise((resolve) => {
          db.get(`SELECT id FROM public_builds WHERE source_id = ?`, [sourceId], (err, row) => resolve(row));
        });
        if (existing) {
          console.log(`Build ${sourceId} already exists in DB. Skipping.`);
          continue;
        }
      }

      await delay(1000);

      let buildHtml;
      try {
        buildHtml = await fetchHtml(`${BASE_URL}${link}`);
      } catch (e) {
        console.error(`Failed to fetch build page ${link}:`, e.message);
        continue;
      }

      const $build = cheerio.load(buildHtml);
      let pobbUrl = null;
      $build('a').each((i, el) => {
        const href = $build(el).attr('href');
        if (href && href.includes('pobb.in/')) {
          pobbUrl = href;
        }
      });
      if (!pobbUrl) {
        const match = buildHtml.match(/https:\/\/pobb\.in\/[a-zA-Z0-9]+/);
        if (match) pobbUrl = match[0];
      }
      if (!pobbUrl) {
        console.log(`Could not find pobb.in URL for build ${sourceId}. Skipping.`);
        continue;
      }

      let buildName = $build('.sp-lg-title').text().trim();
      const author = $build('.list-meta2 .for-what a').first().text().trim();

      let popularity = '';
      let ehp = '';
      let dps = '';
      $build('.property-meta span').each((i, el) => {
        const text = $build(el).text().trim();
        if ($build(el).find('.fa-heart').length > 0) popularity = text;
        else if ($build(el).find('.fa-hand-holding-medical').length > 0) ehp = text;
        else if ($build(el).find('.fa-bow-arrow').length > 0) dps = text;
      });

      const tagsArray = [];
      $build('.magic-tag .content-tag').each((i, el) => {
        tagsArray.push($build(el).text().trim());
      });
      const tagsStr = JSON.stringify(tagsArray);

      console.log(`Found pobb.in URL: ${pobbUrl} | Author: ${author}`);
      await delay(1000);

      let rawPob;
      try {
        rawPob = await fetchHtml(`${pobbUrl.replace(/\/+$/, '')}/raw`);
      } catch (e) {
        console.error(`Failed to fetch raw PoB from ${pobbUrl}:`, e.message);
        continue;
      }

      let parsedBuild;
      try {
        parsedBuild = await parsePob2(rawPob, null, { skipPassives: true });
      } catch (e) {
        console.error(`Failed to parse PoB for ${sourceId}:`, e.message);
        continue;
      }

      if (!buildName) {
        buildName = parsedBuild.trees?.[0]?.title || `Imported Build ${sourceId}`;
      }
      const className = parsedBuild.className || '';
      const ascendancyName = parsedBuild.ascendancyName || '';
      const sourceUrl = `${BASE_URL}${link}`;

      if (useD1) {
        newRows.push({
          sourceId,
          pobbUrl,
          buildName,
          author,
          className,
          ascendancyName,
          popularity,
          ehp,
          dps,
          tagsStr,
          sourceUrl
        });
        existingIds.add(sourceId);
        totalScraped++;
      } else {
        await new Promise((resolve) => {
          db.run(
            `INSERT INTO public_builds (source_id, pobb_url, build_name, author, class_name, ascendancy_name, popularity, ehp, dps, tags, source_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [sourceId, pobbUrl, buildName, author, className, ascendancyName, popularity, ehp, dps, tagsStr, sourceUrl],
            function (err) {
              if (err) {
                console.error(`DB Error inserting build ${sourceId}:`, err.message);
              } else {
                console.log(`Saved build: ${buildName} (${ascendancyName || className})`);
                totalScraped++;
              }
              resolve();
            }
          );
        });
      }
    }
  }

  if (useD1 && newRows.length > 0) {
    const sqlStatements = newRows.map(r =>
      `INSERT OR IGNORE INTO poe2builder_public_builds (source_id, pobb_url, build_name, author, class_name, ascendancy_name, popularity, ehp, dps, tags, source_url) VALUES (${sqlEscape(r.sourceId)}, ${sqlEscape(r.pobbUrl)}, ${sqlEscape(r.buildName)}, ${sqlEscape(r.author)}, ${sqlEscape(r.className)}, ${sqlEscape(r.ascendancyName)}, ${sqlEscape(r.popularity)}, ${sqlEscape(r.ehp)}, ${sqlEscape(r.dps)}, ${sqlEscape(r.tagsStr)}, ${sqlEscape(r.sourceUrl)});`
    );
    const tmpFile = path.join(os.tmpdir(), `poe2builder_sync_${Date.now()}.sql`);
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
  }

  if (db) db.close();
  console.log(`\nAutomated scraping complete. Inserted ${totalScraped} new builds.`);
}

scrapeBuilds().catch(err => {
  console.error("Scraper failed:", err);
  process.exitCode = 1;
});
