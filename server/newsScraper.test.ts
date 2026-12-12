import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createDatabase } from './db.ts';
import {
  buildWebArticleReadAloudScript,
  clusterStoriesAcrossChannels,
  composeAndStoreMainNewsEdition,
  extractFeedItems,
  getLatestMainNewsEdition,
  scrapeMajorNewsChannels,
} from './newsScraper.ts';
import { runAutonomousPlatformAutopilot } from './aiAutopilot.ts';

describe('Zoin Main News Channel scraper & 15-minute hourly bulletin', () => {
  let dbPath = '';
  let db: ReturnType<typeof createDatabase>;

  before(() => {
    dbPath = path.join(os.tmpdir(), `zoin-main-news-test-${Date.now()}.db`);
    db = createDatabase(dbPath);
  });

  after(() => {
    try {
      db?.close();
    } catch {
      // ignore close errors in cleanup
    }
    for (const suffix of ['', '-wal', '-shm']) {
      try {
        fs.unlinkSync(`${dbPath}${suffix}`);
      } catch {
        // ignore missing temp files
      }
    }
  });

  it('seeds zoin-main-news as an active 15-minute channel on the dot', () => {
    const ch = db
      .prepare('SELECT id, slug, name, category, format, dual_host, is_active FROM radio_channels WHERE slug = ?')
      .get('zoin-main-news') as
      | { id: number; slug: string; name: string; category: string; format: string; dual_host: number; is_active: number }
      | undefined;

    assert.ok(ch, 'zoin-main-news should be seeded');
    assert.equal(ch.name, 'Zoin Main News Channel');
    assert.equal(ch.format, 'podcast_talk');
    assert.equal(ch.dual_host, 1);
    assert.equal(ch.is_active, 1);
  });

  it('extracts RSS/Atom/RDF feeds and clusters overlapping stories across multiple channels', () => {
    const lusakaRss = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0"><channel>
        <item>
          <title><![CDATA[Zambia Launches Solar Power Grid Expansion in Copperbelt]]></title>
          <link>https://www.lusakatimes.com/solar-grid-copperbelt</link>
          <description><![CDATA[New 150MW solar generation facilities connected to the national Copperbelt grid today.]]></description>
          <pubDate>Sat, 12 Dec 2026 10:00:00 +0200</pubDate>
        </item>
      </channel></rss>`;

    const diggersAtom = `<?xml version="1.0" encoding="UTF-8"?>
      <feed xmlns="http://www.w3.org/2005/Atom">
        <entry>
          <title>Copperbelt Solar Power Grid Expansion Launches With 150MW Boost</title>
          <link href="https://diggers.news/copperbelt-solar-150mw"/>
          <summary>Engineers commissioned 150MW solar units across Copperbelt towns to cut loadshedding.</summary>
        </entry>
      </feed>`;

    const items1 = extractFeedItems(lusakaRss, 'Lusaka Times', 'Zambia');
    const items2 = extractFeedItems(diggersAtom, 'News Diggers', 'Zambia');
    assert.equal(items1.length, 1);
    assert.equal(items2.length, 1);

    const clustered = clusterStoriesAcrossChannels([...items1, ...items2], 4);
    assert.equal(clustered.length, 1);
    assert.equal(clustered[0].primaryOutlet, 'Lusaka Times');
    assert.ok(clustered[0].corroboratingOutlets.includes('News Diggers'));
    assert.equal(clustered[0].sources.length, 2);
  });

  it('scrapes major Zambia, Africa, and World feeds and enriches article leads', async () => {
    const fakeFetch = (async (input: string | URL) => {
      const url = String(input);
      if (url.includes('lusakatimes.com/kwacha-copper-output')) {
        return new Response(
          `<html><head><meta property="og:description" content="Bank of Zambia analysts confirm export receipts boosted foreign reserves across the country." /></head>
           <body><p>Financial markets in Lusaka welcomed stronger quarterly copper shipments supporting stability.</p></body></html>`,
          { status: 200 }
        );
      }
      if (url.includes('lusakatimes.com/feed')) {
        return new Response(
          `<rss><channel><item>
            <title>Lusaka Kwacha Strengthens Amid Record Copper Output</title>
            <link>https://www.lusakatimes.com/kwacha-copper-output</link>
            <description>Treasury and Bank of Zambia data show strong copper export receipts.</description>
          </item></channel></rss>`,
          { status: 200 }
        );
      }
      if (url.includes('bbci.co.uk/news/world/africa')) {
        return new Response(
          `<rss><channel><item>
            <title>SADC Ministers Agree on Cross-Border Rail Digital Customs Corridor</title>
            <link>https://www.bbc.com/news/world-africa-customs</link>
            <description>Southern African trade ministers approved faster digital border clearance.</description>
          </item></channel></rss>`,
          { status: 200 }
        );
      }
      if (url.includes('aljazeera.com/xml')) {
        return new Response(
          `<rss><channel><item>
            <title>Global Clean Energy Investment Hits New Quarterly High Worldwide</title>
            <link>https://www.aljazeera.com/clean-energy-high</link>
            <description>Renewable storage and solar grid financing grew sharply across global markets.</description>
          </item></channel></rss>`,
          { status: 200 }
        );
      }
      return new Response('', { status: 404 });
    }) as typeof fetch;

    const result = await scrapeMajorNewsChannels({
      fetchImpl: fakeFetch,
      enrichArticleDetails: true,
    });

    assert.equal(result.zambia.length, 1);
    assert.equal(result.africa.length, 1);
    assert.equal(result.world.length, 1);
    assert.ok(result.scrapedOutlets.includes('Lusaka Times'));
    assert.ok(result.scrapedOutlets.includes('BBC Africa'));
    assert.ok(result.scrapedOutlets.includes('Al Jazeera English'));
    assert.ok(
      result.zambia[0].summary.includes('Bank of Zambia analysts'),
      'should enrich article summary from public HTML meta/lead paragraph'
    );
  });

  it('composes a strict 15-minute bulletin (Zambia -> Ad 1 -> Africa -> Ad 2 -> World) with audible picked-from outlet citations', async () => {
    db.prepare(
      `INSERT INTO radio_adverts (brand_name, title, body, image_url, claim_code, juzzup_reward, is_active, approval_status)
       VALUES
       ('Zambeef Fresh', 'Weekend Value Pack', 'Fresh cuts nationwide.', 'https://example.com/ad1.jpg', 'ZAM10', 10, 1, 'approved'),
       ('MTN MoMo', 'Instant Zero-Fee Pay', 'Pay utility bills instantly.', 'https://example.com/ad2.jpg', 'MOMO5', 5, 1, 'approved')`
    ).run();

    const edition = await composeAndStoreMainNewsEdition(db, null, {
      trigger: 'unit_test',
      scrapedOverride: {
        zambia: [
          {
            region: 'Zambia',
            headline: 'Lusaka Agro Corridor Cuts Maize Logistics Costs',
            summary: 'Rail upgrades between Kapiri Mposhi and Lusaka lowered grain freight turnaround times.',
            primaryOutlet: 'Lusaka Times',
            corroboratingOutlets: ['Lusaka Times', 'News Diggers'],
            sources: [{ title: 'Lusaka Times', uri: 'https://www.lusakatimes.com/agro-corridor' }],
          },
        ],
        africa: [
          {
            region: 'Africa',
            headline: 'African Continental Power Pool Expands Clean Grid Trading',
            summary: 'Regional utilities synchronized cross-border electricity trading platforms this week.',
            primaryOutlet: 'BBC Africa',
            corroboratingOutlets: ['BBC Africa', 'Africanews'],
            sources: [{ title: 'BBC Africa', uri: 'https://www.bbc.com/africa-power-pool' }],
          },
        ],
        world: [
          {
            region: 'World',
            headline: 'Global Copper & Tech Manufacturing Demand Climbs',
            summary: 'Industrial demand for copper cabling rose steadily across Asian and European hubs.',
            primaryOutlet: 'Al Jazeera English',
            corroboratingOutlets: ['Al Jazeera English'],
            sources: [{ title: 'Al Jazeera English', uri: 'https://www.aljazeera.com/copper-demand' }],
          },
        ],
        allSources: [
          { title: 'Lusaka Times', uri: 'https://www.lusakatimes.com/agro-corridor' },
          { title: 'BBC Africa', uri: 'https://www.bbc.com/africa-power-pool' },
          { title: 'Al Jazeera English', uri: 'https://www.aljazeera.com/copper-demand' },
        ],
        scrapedOutlets: ['Lusaka Times', 'News Diggers', 'BBC Africa', 'Africanews', 'Al Jazeera English'],
        rawArticleCount: 5,
      },
    });

    assert.equal(edition.durationMinutes, 15);
    assert.equal(edition.segments.length, 5);
    assert.ok(edition.segments[0].title.includes('Zambia'));
    assert.ok(edition.segments[1].title.includes('Advert Slot 1'));
    assert.ok(edition.segments[2].title.includes('Africa'));
    assert.ok(edition.segments[3].title.includes('Advert Slot 2'));
    assert.ok(edition.segments[4].title.includes('World'));

    assert.ok(edition.part1ZambiaScript.includes('picked from Lusaka Times'));
    assert.ok(edition.part1ZambiaScript.includes('News Diggers'));
    assert.ok(edition.part2AfricaScript.includes('picked from BBC Africa'));
    assert.ok(edition.part3WorldScript.includes('picked from Al Jazeera English'));

    assert.ok(edition.advert1.brandName.length > 0);
    assert.ok(edition.advert2.brandName.length > 0);

    const saved = getLatestMainNewsEdition(db);
    assert.ok(saved);
    assert.equal(saved.editionKey, edition.editionKey);

    const savedBulletins = db
      .prepare('SELECT region, headline FROM news_bulletins')
      .all() as Array<{ region: string; headline: string }>;
    assert.ok(savedBulletins.some((b) => b.region === 'Zambia'));
    assert.ok(savedBulletins.some((b) => b.region === 'Africa'));
    assert.ok(savedBulletins.some((b) => b.region === 'World'));

    const interactiveScript = buildWebArticleReadAloudScript({
      headline: 'Lusaka Agro Corridor Cuts Maize Logistics Costs',
      summary: 'Rail upgrades lowered grain freight turnaround times.',
      primaryOutlet: 'Lusaka Times',
      corroboratingOutlets: ['Lusaka Times', 'News Diggers'],
      region: 'Zambia',
      presenterName: 'Chipo Bwalya',
    });
    assert.ok(interactiveScript.includes('picked from Lusaka Times'));
    assert.ok(interactiveScript.includes('News Diggers'));
  });

  it('wires Zoin Main News Channel refresh into runAutonomousPlatformAutopilot', async () => {
    const adminRow = db.prepare('SELECT id FROM users ORDER BY id ASC LIMIT 1').get() as { id: number } | undefined;
    const res = await runAutonomousPlatformAutopilot(db, adminRow?.id || 1, {
      trigger: 'api',
      forceSchedule: true,
    });
    assert.equal(res.summary.mainNewsRefreshed, true);
    assert.ok(res.summary.mainNewsHourWindow && res.summary.mainNewsHourWindow.includes('CAT'));
  });
});
