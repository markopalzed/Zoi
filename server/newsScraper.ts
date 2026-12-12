import { GoogleGenAI, Type } from '@google/genai';
import { DatabaseSync } from 'node:sqlite';
import { checkpointDb } from './db.ts';
import { getSettingString, writeAuditLog } from './ledger.ts';
import { getCatClockSnapshot } from './clock.ts';
import { VERIFIED_DEC_2026_FACTS } from './broadcastSchedulePack.ts';
import type { TopicSegmentBlock, TrendSourceLink } from './advertsPool.ts';

export type NewsRegion = 'Zambia' | 'Africa' | 'World';

export interface NewsFeedSourceConfig {
  outletName: string;
  region: NewsRegion;
  feedUrl: string;
  homepageUrl: string;
}

export interface ScrapedNewsArticle {
  region: NewsRegion;
  outletName: string;
  title: string;
  snippet: string;
  articleDetail?: string;
  url: string;
  publishedAt?: string;
}

export interface ClusteredNewsStory {
  region: NewsRegion;
  headline: string;
  summary: string;
  primaryOutlet: string;
  corroboratingOutlets: string[];
  sources: TrendSourceLink[];
}

export interface NewsAdvertSlotRef {
  id: number | null;
  brandName: string;
  title: string;
  body: string;
  claimCode: string | null;
  script: string;
}

export interface MainNewsEditionPackage {
  channelId: number;
  channelSlug: 'zoin-main-news';
  hourIndex: number;
  hourWindow: string; // e.g. "14:00–14:15 CAT"
  editionKey: string; // e.g. "2026-12-12T14:00 CAT"
  durationMinutes: 15;
  generatedAt: string;
  title: string;
  summary: string;
  presenterOneName: string;
  presenterTwoName: string;
  part1ZambiaScript: string;
  commercial1Script: string;
  part2AfricaScript: string;
  commercial2Script: string;
  part3WorldScript: string;
  advert1: NewsAdvertSlotRef;
  advert2: NewsAdvertSlotRef;
  zambiaStories: ClusteredNewsStory[];
  africaStories: ClusteredNewsStory[];
  worldStories: ClusteredNewsStory[];
  sources: TrendSourceLink[];
  scrapedOutlets: string[];
  rawArticleCount: number;
  usedGeminiSynthesis: boolean;
  topicId: number;
  segments: TopicSegmentBlock[];
}

export const MAJOR_NEWS_FEEDS: NewsFeedSourceConfig[] = [
  // Zambia Desk
  {
    outletName: 'Lusaka Times',
    region: 'Zambia',
    feedUrl: 'https://www.lusakatimes.com/feed/',
    homepageUrl: 'https://www.lusakatimes.com/',
  },
  {
    outletName: 'News Diggers',
    region: 'Zambia',
    feedUrl: 'https://diggers.news/feed/',
    homepageUrl: 'https://diggers.news/',
  },
  {
    outletName: 'Mwebantu',
    region: 'Zambia',
    feedUrl: 'https://www.mwebantu.com/feed/',
    homepageUrl: 'https://www.mwebantu.com/',
  },
  {
    outletName: 'Zambia Major Channels (ZNBC / Daily Nation / Times of Zambia)',
    region: 'Zambia',
    feedUrl:
      'https://news.google.com/rss/search?q=Zambia+news+(ZNBC+OR+"Daily+Nation"+OR+"Times+of+Zambia"+OR+Lusaka+OR+Copperbelt)&hl=en-ZM&gl=ZM&ceid=ZM:en',
    homepageUrl: 'https://news.google.com/',
  },
  {
    outletName: 'Bing Zambia News',
    region: 'Zambia',
    feedUrl: 'https://www.bing.com/news/search?q=Zambia+breaking+news&format=rss&cc=ZM&setlang=en',
    homepageUrl: 'https://www.bing.com/news',
  },

  // Africa Desk
  {
    outletName: 'BBC Africa',
    region: 'Africa',
    feedUrl: 'https://feeds.bbci.co.uk/news/world/africa/rss.xml',
    homepageUrl: 'https://www.bbc.com/news/world/africa',
  },
  {
    outletName: 'Africanews',
    region: 'Africa',
    feedUrl: 'https://www.africanews.com/feed/',
    homepageUrl: 'https://www.africanews.com/',
  },
  {
    outletName: 'AllAfrica',
    region: 'Africa',
    feedUrl: 'https://allafrica.com/tools/headlines/rdf/latest/headlines.rdf',
    homepageUrl: 'https://allafrica.com/',
  },
  {
    outletName: 'SADC & Africa Channels (Al Jazeera / Reuters)',
    region: 'Africa',
    feedUrl:
      'https://news.google.com/rss/search?q=Africa+SADC+economy+energy+(site:aljazeera.com+OR+site:reuters.com+OR+site:bbc.com)&hl=en-ZA&gl=ZA&ceid=ZA:en',
    homepageUrl: 'https://news.google.com/',
  },

  // World Desk
  {
    outletName: 'BBC World News',
    region: 'World',
    feedUrl: 'https://feeds.bbci.co.uk/news/world/rss.xml',
    homepageUrl: 'https://www.bbc.com/news/world',
  },
  {
    outletName: 'Al Jazeera English',
    region: 'World',
    feedUrl: 'https://www.aljazeera.com/xml/rss/all.xml',
    homepageUrl: 'https://www.aljazeera.com/',
  },
  {
    outletName: 'NPR World News',
    region: 'World',
    feedUrl: 'https://feeds.npr.org/1004/rss.xml',
    homepageUrl: 'https://www.npr.org/sections/world/',
  },
  {
    outletName: 'Global Wire (AP / Reuters / World)',
    region: 'World',
    feedUrl: 'https://news.google.com/rss/headlines/section/TOPIC/WORLD?hl=en-US&gl=US&ceid=US:en',
    homepageUrl: 'https://news.google.com/',
  },
];

function decodeXmlEntities(raw: string): string {
  return (raw || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => {
      const code = Number(n);
      return Number.isFinite(code) ? String.fromCharCode(code) : '';
    })
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isSafePublicHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const h = parsed.hostname.toLowerCase();
    if (
      h === 'localhost' ||
      h === '127.0.0.1' ||
      h === '::1' ||
      h === '0.0.0.0' ||
      h.endsWith('.local') ||
      h.startsWith('10.') ||
      h.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
      h.startsWith('169.254.')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function extractFeedItems(
  xmlText: string,
  outletName: string,
  region: NewsRegion,
  limit = 6
): ScrapedNewsArticle[] {
  const out: ScrapedNewsArticle[] = [];
  if (!xmlText || typeof xmlText !== 'string') return out;

  // Matches RSS <item>, RDF <item ...>, and Atom <entry>
  const blockRegex = /<(?:item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/(?:item|entry)>/gi;
  let match: RegExpExecArray | null;
  while ((match = blockRegex.exec(xmlText)) !== null) {
    const block = match[1];
    const titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const linkMatch =
      block.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>/i) ||
      block.match(/<link[^>]*>([\s\S]*?)<\/link>/i);
    const descMatch =
      block.match(/<description[^>]*>([\s\S]*?)<\/description>/i) ||
      block.match(/<summary[^>]*>([\s\S]*?)<\/summary>/i) ||
      block.match(/<content(?::encoded)?[^>]*>([\s\S]*?)<\/content(?::encoded)?>/i);
    const pubMatch =
      block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i) ||
      block.match(/<dc:date[^>]*>([\s\S]*?)<\/dc:date>/i) ||
      block.match(/<updated[^>]*>([\s\S]*?)<\/updated>/i);

    const title = decodeXmlEntities(titleMatch?.[1] || '').slice(0, 220);
    const url = decodeXmlEntities(linkMatch?.[1] || '').split(/\s+/)[0] || '';
    const snippet = decodeXmlEntities(descMatch?.[1] || '').slice(0, 420);
    const publishedAt = decodeXmlEntities(pubMatch?.[1] || '').slice(0, 80) || undefined;

    if (title.length >= 12 && /^https?:\/\//i.test(url)) {
      out.push({
        region,
        outletName,
        title,
        snippet: snippet || title,
        url,
        publishedAt,
      });
      if (out.length >= limit) break;
    }
  }
  return out;
}

export async function fetchArticleLeadData(
  articleUrl: string,
  fetchImpl: typeof fetch = globalThis.fetch
): Promise<string> {
  if (!isSafePublicHttpUrl(articleUrl)) return '';
  // Skip redirect-heavy Google/Bing wrapper links for direct HTML body scrape
  if (/news\.google\.com\/rss|bing\.com\/news/i.test(articleUrl)) return '';
  try {
    const res = await fetchImpl(articleUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; ZoinNewsDesk/1.0)',
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return '';
    const html = (await res.text()).slice(0, 120_000);
    const ogDesc =
      html.match(/<meta[^>]+(?:property=["']og:description["']|name=["']description["'])[^>]+content=["']([^"']{25,500})["']/i)?.[1] ||
      '';
    const paragraphs: string[] = [];
    const pRegex = /<p[^>]*>([\s\S]{40,550}?)<\/p>/gi;
    let pMatch: RegExpExecArray | null;
    while ((pMatch = pRegex.exec(html)) !== null && paragraphs.length < 2) {
      const cleaned = decodeXmlEntities(pMatch[1]);
      if (cleaned.length >= 45 && !/cookie|subscribe|sign up|privacy policy|javascript/i.test(cleaned)) {
        paragraphs.push(cleaned);
      }
    }
    return [decodeXmlEntities(ogDesc), ...paragraphs].filter(Boolean).join(' ').slice(0, 520);
  } catch {
    return '';
  }
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'over', 'after', 'amid',
  'says', 'said', 'news', 'latest', 'update', 'report', 'reports', 'zambia', 'africa', 'world',
  '2025', '2026', 'new', 'more', 'have', 'will', 'been', 'are', 'was', 'were',
]);

function extractTopicTokens(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOP_WORDS.has(w));
  return new Set(words);
}

export function clusterStoriesAcrossChannels(
  articles: ScrapedNewsArticle[],
  maxPerRegion = 4
): ClusteredNewsStory[] {
  const clusters: Array<{
    region: NewsRegion;
    headline: string;
    primaryOutlet: string;
    outlets: Set<string>;
    snippets: string[];
    sources: TrendSourceLink[];
    tokens: Set<string>;
  }> = [];

  for (const art of articles) {
    const tokens = extractTopicTokens(`${art.title} ${art.snippet}`);
    let matchedCluster: (typeof clusters)[number] | null = null;

    for (const c of clusters) {
      if (c.region !== art.region) continue;
      let overlap = 0;
      for (const t of tokens) {
        if (c.tokens.has(t)) overlap += 1;
      }
      if (overlap >= 3) {
        matchedCluster = c;
        break;
      }
    }

    const detail = art.articleDetail && art.articleDetail.length > art.snippet.length ? art.articleDetail : art.snippet;

    if (matchedCluster) {
      matchedCluster.outlets.add(art.outletName);
      if (detail && !matchedCluster.snippets.includes(detail)) {
        matchedCluster.snippets.push(detail);
      }
      if (!matchedCluster.sources.some((s) => s.uri === art.url)) {
        matchedCluster.sources.push({ title: `${art.outletName}: ${art.title}`, uri: art.url });
      }
      for (const t of tokens) matchedCluster.tokens.add(t);
    } else {
      clusters.push({
        region: art.region,
        headline: art.title,
        primaryOutlet: art.outletName,
        outlets: new Set([art.outletName]),
        snippets: detail ? [detail] : [],
        sources: [{ title: `${art.outletName}: ${art.title}`, uri: art.url }],
        tokens,
      });
    }
  }

  return clusters
    .sort((a, b) => b.outlets.size - a.outlets.size)
    .slice(0, maxPerRegion)
    .map((c) => {
      const outletList = Array.from(c.outlets);
      const summaryText = c.snippets.slice(0, 2).join(' ').slice(0, 460) || c.headline;
      return {
        region: c.region,
        headline: c.headline,
        summary: summaryText,
        primaryOutlet: c.primaryOutlet,
        corroboratingOutlets: outletList,
        sources: c.sources.slice(0, 4),
      };
    });
}

export async function scrapeMajorNewsChannels(options?: {
  fetchImpl?: typeof fetch;
  feeds?: NewsFeedSourceConfig[];
  enrichArticleDetails?: boolean;
}): Promise<{
  zambia: ClusteredNewsStory[];
  africa: ClusteredNewsStory[];
  world: ClusteredNewsStory[];
  allSources: TrendSourceLink[];
  scrapedOutlets: string[];
  rawArticleCount: number;
}> {
  const fetchImpl = options?.fetchImpl || globalThis.fetch;
  const feeds = options?.feeds || MAJOR_NEWS_FEEDS;
  const enrichDetails = options?.enrichArticleDetails !== false;

  const rawArticles: ScrapedNewsArticle[] = [];
  const outletSet = new Set<string>();

  await Promise.all(
    feeds.map(async (feed) => {
      try {
        const res = await fetchImpl(feed.feedUrl, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; ZoinMainNewsScraper/1.0)',
            Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml',
          },
          signal: AbortSignal.timeout(5500),
        });
        if (!res.ok) return;
        const xml = await res.text();
        const items = extractFeedItems(xml, feed.outletName, feed.region, 5);
        if (items.length > 0) {
          outletSet.add(feed.outletName);
          rawArticles.push(...items);
        }
      } catch {
        // Non-fatal if a specific external news feed times out
      }
    })
  );

  // Enrich top 2 articles per region by reading public article page descriptions/lead paragraphs
  if (enrichDetails && rawArticles.length > 0) {
    const toEnrich: ScrapedNewsArticle[] = [];
    for (const region of ['Zambia', 'Africa', 'World'] as NewsRegion[]) {
      const regItems = rawArticles.filter((a) => a.region === region && !/news\.google|bing\.com/i.test(a.url));
      toEnrich.push(...regItems.slice(0, 2));
    }
    await Promise.all(
      toEnrich.map(async (art) => {
        const extra = await fetchArticleLeadData(art.url, fetchImpl);
        if (extra) art.articleDetail = extra;
      })
    );
  }

  const zambia = clusterStoriesAcrossChannels(
    rawArticles.filter((a) => a.region === 'Zambia'),
    4
  );
  const africa = clusterStoriesAcrossChannels(
    rawArticles.filter((a) => a.region === 'Africa'),
    4
  );
  const world = clusterStoriesAcrossChannels(
    rawArticles.filter((a) => a.region === 'World'),
    4
  );

  const seenUrls = new Set<string>();
  const allSources: TrendSourceLink[] = [];
  for (const story of [...zambia, ...africa, ...world]) {
    for (const src of story.sources) {
      if (!seenUrls.has(src.uri)) {
        seenUrls.add(src.uri);
        allSources.push(src);
      }
    }
  }

  return {
    zambia,
    africa,
    world,
    allSources: allSources.slice(0, 14),
    scrapedOutlets: Array.from(outletSet),
    rawArticleCount: rawArticles.length,
  };
}

function getAiClientOrNull(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || process.env.API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function pickTwoNewsAdverts(db: DatabaseSync): {
  advert1: NewsAdvertSlotRef;
  advert2: NewsAdvertSlotRef;
} {
  const rows = db
    .prepare(
      `SELECT id, brand_name, title, body, claim_code
       FROM radio_adverts
       WHERE is_active = 1
       ORDER BY RANDOM()
       LIMIT 2`
    )
    .all() as Array<{
    id: number;
    brand_name: string;
    title: string;
    body: string;
    claim_code: string | null;
  }>;

  const toSlot = (
    row: { id: number; brand_name: string; title: string; body: string; claim_code: string | null } | undefined,
    fallbackSlotNum: 1 | 2
  ): NewsAdvertSlotRef => {
    if (!row) {
      return fallbackSlotNum === 1
        ? {
            id: null,
            brandName: 'Zoin Verified Rewards',
            title: 'Turn Everyday Till Slips into GBuzz',
            body: 'Scan your participating grocery or pharmacy receipt inside Zoin to earn Juzzup and live radio GBuzz rewards.',
            claimCode: 'ZOINNEWS1',
            script:
              'This news update is supported by Zoin Verified Rewards. Keep your participating store receipts and scan them in the Zoin app to unlock Juzzup and real rewards. Back to the desk in seconds!',
          }
        : {
            id: null,
            brandName: 'Zoin Marketplace',
            title: 'Bid & Redeem Daily Essentials',
            body: 'Use your earned GBuzz on Zoin Marketplace for powerbanks, groceries, and mobile money payouts.',
            claimCode: 'ZOINNEWS2',
            script:
              'Earn GBuzz every minute while staying informed on Zoin Main News. Open the Zoin Marketplace anytime to bid on solar gadgets, groceries, or cash out to mobile money.',
          };
    }
    const codePart = row.claim_code ? ` Claim bonus code ${row.claim_code} inside the Zoin Radio player.` : '';
    return {
      id: row.id,
      brandName: row.brand_name,
      title: row.title,
      body: row.body,
      claimCode: row.claim_code,
      script: `${row.brand_name} brings you ${row.title}. ${row.body}${codePart}`,
    };
  };

  const first = toSlot(rows[0], 1);
  const second = toSlot(rows[1] || rows[0], 2);
  return { advert1: first, advert2: second };
}

function buildFallbackRegionalStories(db: DatabaseSync): {
  zambia: ClusteredNewsStory[];
  africa: ClusteredNewsStory[];
  world: ClusteredNewsStory[];
} {
  const rows = db
    .prepare('SELECT headline, body, region FROM news_bulletins ORDER BY id DESC LIMIT 18')
    .all() as Array<{ headline: string; body: string; region: string }>;

  const zambia: ClusteredNewsStory[] = [];
  const africa: ClusteredNewsStory[] = [];
  const world: ClusteredNewsStory[] = [];

  for (const r of rows) {
    const regLower = (r.region || '').toLowerCase();
    const story: ClusteredNewsStory = {
      region: regLower.includes('world') || regLower.includes('global')
        ? 'World'
        : regLower.includes('africa') || regLower.includes('sadc')
        ? 'Africa'
        : 'Zambia',
      headline: r.headline,
      summary: r.body,
      primaryOutlet: 'Zoin News Desk',
      corroboratingOutlets: ['Zoin News Desk'],
      sources: [],
    };
    if (story.region === 'Africa' && africa.length < 3) africa.push(story);
    else if (story.region === 'World' && world.length < 3) world.push(story);
    else if (story.region === 'Zambia' && zambia.length < 4) zambia.push(story);
  }

  for (const f of VERIFIED_DEC_2026_FACTS) {
    if (zambia.length >= 3) break;
    if (!zambia.some((z) => z.headline === f.headline)) {
      zambia.push({
        region: 'Zambia',
        headline: f.headline,
        summary: f.body,
        primaryOutlet: f.category,
        corroboratingOutlets: [f.category],
        sources: [],
      });
    }
  }

  if (africa.length === 0) {
    africa.push({
      region: 'Africa',
      headline: 'SADC Cross-Border Power, Trade & Copper Corridor Integration',
      summary:
        'Regional grid interconnectors and SADC trade corridors continue expanding reliable clean power and commercial transport links between Zambia, DRC, Tanzania, and Southern Africa.',
      primaryOutlet: 'Zoin Africa Desk',
      corroboratingOutlets: ['Zoin Africa Desk'],
      sources: [],
    });
  }

  if (world.length === 0) {
    world.push({
      region: 'World',
      headline: 'Global Commodity Markets, AI Infrastructure & Clean Energy Investment',
      summary:
        'International copper demand, green grid investments, and mobile fintech innovations remain central drivers across global markets heading into the new year.',
      primaryOutlet: 'Zoin World Desk',
      corroboratingOutlets: ['Zoin World Desk'],
      sources: [],
    });
  }

  return { zambia, africa, world };
}

export async function composeAndStoreMainNewsEdition(
  db: DatabaseSync,
  adminId: number | null = null,
  options?: {
    trigger?: string;
    skipExternalScrape?: boolean;
    scrapedOverride?: {
      zambia: ClusteredNewsStory[];
      africa: ClusteredNewsStory[];
      world: ClusteredNewsStory[];
      allSources: TrendSourceLink[];
      scrapedOutlets: string[];
      rawArticleCount: number;
    };
  }
): Promise<MainNewsEditionPackage> {
  const channelRow = db
    .prepare(
      `SELECT id, slug, name, host_one_name, host_two_name, cover_image_url
       FROM radio_channels
       WHERE slug = 'zoin-main-news'
       LIMIT 1`
    )
    .get() as
    | {
        id: number;
        slug: string;
        name: string;
        host_one_name: string;
        host_two_name: string | null;
        cover_image_url: string | null;
      }
    | undefined;

  if (!channelRow) {
    throw new Error('Zoin Main News Channel (zoin-main-news) is not initialized in radio_channels');
  }

  const rawHourOverride = getSettingString(db, 'broadcast_cat_hour_override', '').trim();
  const parsedHour = Number(rawHourOverride);
  const catHourOverride =
    rawHourOverride !== '' && Number.isInteger(parsedHour) && parsedHour >= 0 && parsedHour <= 23
      ? parsedHour
      : null;
  const cat = getCatClockSnapshot(new Date(), catHourOverride);
  const hh = String(cat.catHour).padStart(2, '0');
  const hourWindow = `${hh}:00–${hh}:15 CAT`;
  const catDateYmd = new Date(Date.now() + 2 * 3600_000).toISOString().slice(0, 10);
  const editionKey = `${catDateYmd} ${hh}:00 CAT`;

  const scraped = options?.scrapedOverride
    ? options.scrapedOverride
    : options?.skipExternalScrape
    ? {
        zambia: [] as ClusteredNewsStory[],
        africa: [] as ClusteredNewsStory[],
        world: [] as ClusteredNewsStory[],
        allSources: [] as TrendSourceLink[],
        scrapedOutlets: [] as string[],
        rawArticleCount: 0,
      }
    : await scrapeMajorNewsChannels();

  const dbFallback = buildFallbackRegionalStories(db);
  let zambiaStories = scraped.zambia.length > 0 ? scraped.zambia : dbFallback.zambia;
  let africaStories = scraped.africa.length > 0 ? scraped.africa : dbFallback.africa;
  let worldStories = scraped.world.length > 0 ? scraped.world : dbFallback.world;
  const sources = [...scraped.allSources];

  const { advert1, advert2 } = pickTwoNewsAdverts(db);

  const host1 = (channelRow.host_one_name || 'Chipo Bwalya').trim();
  const host2 = (channelRow.host_two_name || 'Musonda Tembo').trim();
  const h1Short = host1.split(/\s+/)[0] || 'Chipo';
  const h2Short = host2.split(/\s+/)[0] || 'Musonda';

  let usedGeminiSynthesis = false;
  let title = `${hh}:00 CAT Top-of-Hour Bulletin: Zambia, Africa & World`;
  let summary = `15-minute hourly bulletin (${hourWindow}) starting with Zambia, moving to Africa, and closing with World headlines across ${Math.max(1, scraped.scrapedOutlets.length)} major news sources.`;
  let part1ZambiaScript = '';
  let commercial1Script = advert1.script;
  let part2AfricaScript = '';
  let commercial2Script = advert2.script;
  let part3WorldScript = '';

  const ai = process.env.NODE_ENV === 'test' ? null : getAiClientOrNull();
  if (ai) {
    try {
      // Optional quick Search Grounding enrichment to piece together breaking data across outlets
      let groundedNotes = '';
      try {
        const searchResp = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Gather concise verified headline highlights right now for three news desks:
1) ZAMBIA (Lusaka Times, ZNBC, News Diggers, Bank of Zambia / Copperbelt / national news)
2) AFRICA (BBC Africa, Africanews, Al Jazeera Africa, SADC & AU headlines)
3) WORLD (BBC World, Reuters, AP, Al Jazeera major global headlines & markets).
Keep it factual, crisp, and date-accurate.`,
          config: { tools: [{ googleSearch: {} }] },
        });
        groundedNotes = (searchResp.text || '').trim().slice(0, 1400);
        const chunks = searchResp.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
        for (const c of chunks) {
          const web = (c as { web?: { uri?: string; title?: string } })?.web;
          if (web?.uri && !sources.some((s) => s.uri === web.uri)) {
            sources.push({ title: web.title || web.uri, uri: web.uri });
          }
        }
      } catch {
        groundedNotes = '';
      }

      const storyBrief = [
        `ZAMBIA STORIES:\n${zambiaStories.map((s) => `- [${s.corroboratingOutlets.join(' + ')}] ${s.headline}: ${s.summary}`).join('\n')}`,
        `AFRICA STORIES:\n${africaStories.map((s) => `- [${s.corroboratingOutlets.join(' + ')}] ${s.headline}: ${s.summary}`).join('\n')}`,
        `WORLD STORIES:\n${worldStories.map((s) => `- [${s.corroboratingOutlets.join(' + ')}] ${s.headline}: ${s.summary}`).join('\n')}`,
        groundedNotes ? `CROSS-CHANNEL GROUNDED DATA:\n${groundedNotes}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      const prompt = `You are the Executive News Producer for "Zoin Main News Channel" broadcasting strictly for 15 minutes every hour on the dot (${hourWindow}).
IMPORTANT EDITORIAL & LEGAL RULE:
Zoin Main News Channel is an AUDIBLE WEB NEWS READER service reading aloud published articles from major news channels across the web. We do NOT invent news; we read published reporting aloud and ALWAYS tell listeners where each article was picked.
For EVERY SINGLE news story you include across Zambia, Africa, and World sections:
- First read/deliver the factual headline and key published details clearly.
- Immediately AFTER reading each article, the presenter MUST state aloud where that article was picked from (for example: "That report was picked from Lusaka Times, and also carried by News Diggers." or "Picked from BBC Africa." or "Picked from Al Jazeera English and BBC World News.").

Piece together the multi-channel news data below into a crisp 15-minute hourly web-news-reader script anchored by ${host1} ("${h1Short}:") and ${host2} ("${h2Short}:").

STRICT ORDER & TIMING (TOTAL = 15 MINUTES):
1. part1ZambiaScript (00:00–05:00 · 5m): Open ON THE DOT at ${hh}:00 CAT ("This is Zoin Main News, your audible reader of published web news across major channels."). Read ZAMBIA articles first—stating after EACH article where it was picked from—then cue Advert Break 1 ("We pause briefly for an important message before our Africa desk.").
2. commercial1Script (05:00–06:00 · 1m): Natural commercial read for ${advert1.brandName} — "${advert1.title}": ${advert1.body}${advert1.claimCode ? ` (Promo code: ${advert1.claimCode})` : ''}.
3. part2AfricaScript (06:00–10:00 · 4m): "Back on Zoin Main News, reading top published reports from across Africa..." Read AFRICA & SADC articles—stating after EACH article which channel it was picked from—then cue Advert Break 2 ("Coming up right after this short commercial break, major World headlines.").
4. commercial2Script (10:00–11:00 · 1m): Natural commercial read for ${advert2.brandName} — "${advert2.title}": ${advert2.body}${advert2.claimCode ? ` (Promo code: ${advert2.claimCode})` : ''}.
5. part3WorldScript (11:00–15:00 · 4m): "Now to the World Desk..." Read top WORLD articles—stating after EACH article where it was picked from—closing cleanly right at ${hh}:15 CAT ("That wraps our 15-minute audible reading of major web news sources at ${hh}:15 CAT. Tap any story on screen to listen interactively, and join us again on the dot next hour.").

Scraped Multi-Channel Data:
${storyBrief}

Return strict JSON matching the schema.`;

      const resp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              summary: { type: Type.STRING },
              part1ZambiaScript: { type: Type.STRING },
              commercial1Script: { type: Type.STRING },
              part2AfricaScript: { type: Type.STRING },
              commercial2Script: { type: Type.STRING },
              part3WorldScript: { type: Type.STRING },
            },
            required: [
              'title',
              'summary',
              'part1ZambiaScript',
              'commercial1Script',
              'part2AfricaScript',
              'commercial2Script',
              'part3WorldScript',
            ],
          },
        },
      });

      const parsed = JSON.parse((resp.text || '{}').trim()) as Partial<{
        title: string;
        summary: string;
        part1ZambiaScript: string;
        commercial1Script: string;
        part2AfricaScript: string;
        commercial2Script: string;
        part3WorldScript: string;
      }>;

      if (parsed.part1ZambiaScript && parsed.part2AfricaScript && parsed.part3WorldScript) {
        usedGeminiSynthesis = true;
        if (parsed.title?.trim()) title = parsed.title.trim().slice(0, 175);
        if (parsed.summary?.trim()) summary = parsed.summary.trim();
        part1ZambiaScript = parsed.part1ZambiaScript.trim();
        commercial1Script = (parsed.commercial1Script || advert1.script).trim();
        part2AfricaScript = parsed.part2AfricaScript.trim();
        commercial2Script = (parsed.commercial2Script || advert2.script).trim();
        part3WorldScript = parsed.part3WorldScript.trim();
      }
    } catch {
      usedGeminiSynthesis = false;
    }
  }

  const formatSourceAttribution = (st: ClusteredNewsStory): string => {
    const others = st.corroboratingOutlets.filter((o) => o && o !== st.primaryOutlet);
    if (others.length > 0) {
      return `That report was picked from ${st.primaryOutlet}, and also published by ${others.join(' and ')}.`;
    }
    return `That article was picked from ${st.primaryOutlet}.`;
  };

  if (!usedGeminiSynthesis) {
    part1ZambiaScript = [
      `${h1Short}: It is ${hh} hours Central African Time on the dot, and this is the 15-minute Zoin Main News Channel, your audible reader of published web news across major outlets.`,
      `${h2Short}: Welcome across all ten provinces. We begin right here at home in Zambia.`,
      ...zambiaStories.slice(0, 3).map((st, idx) =>
        `${idx % 2 === 0 ? h1Short : h2Short}: ${st.headline}. ${st.summary} ${formatSourceAttribution(st)}`
      ),
      `${h1Short}: We step aside for our first commercial break right now, then we head straight to our Africa Desk.`,
    ].join('\n');

    part2AfricaScript = [
      `${h2Short}: Welcome back to Zoin Main News. Turning now to published stories shaping the African continent.`,
      ...africaStories.slice(0, 3).map((st, idx) =>
        `${idx % 2 === 0 ? h2Short : h1Short}: ${st.headline}. ${st.summary} ${formatSourceAttribution(st)}`
      ),
      `${h2Short}: Up next after our second commercial break, we bring you major World headlines from global news channels.`,
    ].join('\n');

    part3WorldScript = [
      `${h1Short}: Now to the World Desk for global developments and international markets.`,
      ...worldStories.slice(0, 3).map((st, idx) =>
        `${idx % 2 === 0 ? h1Short : h2Short}: ${st.headline}. ${st.summary} ${formatSourceAttribution(st)}`
      ),
      `${h2Short}: That completes our 15-minute audible reading of today's web news sources at ${hh}:15 CAT. Tap any article on screen to read or hear it anytime, and join us again on the dot next hour!`,
    ].join('\n');
  }

  // Persist fresh headlines into news_bulletins cleanly
  const checkHeadlineStmt = db.prepare('SELECT id FROM news_bulletins WHERE headline = ? LIMIT 1');
  const insertBulletinStmt = db.prepare('INSERT INTO news_bulletins (headline, body, region) VALUES (?, ?, ?)');
  const toSave = [...zambiaStories.slice(0, 2), ...africaStories.slice(0, 2), ...worldStories.slice(0, 2)];
  for (const st of toSave) {
    const cleanHead = st.headline.trim().slice(0, 180);
    if (!cleanHead) continue;
    if (!checkHeadlineStmt.get(cleanHead)) {
      const sourceNote = st.corroboratingOutlets.length > 0 ? ` [Sources: ${st.corroboratingOutlets.join(', ')}]` : '';
      insertBulletinStmt.run(cleanHead, `${st.summary.slice(0, 420)}${sourceNote}`, st.region);
    }
  }

  const segments: TopicSegmentBlock[] = [
    {
      window: '00:00–05:00',
      title: 'Zambia Desk (National, Economy & Provinces)',
      durationMinutes: 5,
      talkingPoints: zambiaStories.map((s) => `${s.headline} (${s.primaryOutlet})`),
      presenterCue: `${host1} & ${host2} open on the dot at ${hh}:00 CAT with top Zambian headlines, then cue Advert Slot 1.`,
    },
    {
      window: '05:00–06:00',
      title: `Advert Slot 1: ${advert1.brandName}`,
      durationMinutes: 1,
      talkingPoints: [advert1.title, advert1.claimCode ? `Promo code: ${advert1.claimCode}` : advert1.body],
      presenterCue: commercial1Script,
    },
    {
      window: '06:00–10:00',
      title: 'Africa & SADC Desk',
      durationMinutes: 4,
      talkingPoints: africaStories.map((s) => `${s.headline} (${s.primaryOutlet})`),
      presenterCue: `${host2} anchors regional SADC & continental stories, then cues Advert Slot 2.`,
    },
    {
      window: '10:00–11:00',
      title: `Advert Slot 2: ${advert2.brandName}`,
      durationMinutes: 1,
      talkingPoints: [advert2.title, advert2.claimCode ? `Promo code: ${advert2.claimCode}` : advert2.body],
      presenterCue: commercial2Script,
    },
    {
      window: '11:00–15:00',
      title: 'World Desk & Top-of-Hour Sign-off',
      durationMinutes: 4,
      talkingPoints: worldStories.map((s) => `${s.headline} (${s.primaryOutlet})`),
      presenterCue: `${host1} & ${host2} deliver global developments and sign off cleanly at ${hh}:15 CAT.`,
    },
  ];

  const scriptGuidance = segments
    .map(
      (sg) =>
        `[${sg.window} · ${sg.durationMinutes}m] ${sg.title}\n${sg.talkingPoints.map((p) => `• ${p}`).join('\n')}\nCue: ${sg.presenterCue}`
    )
    .join('\n\n');

  const insTopic = db
    .prepare(
      `INSERT INTO radio_channel_topics (
         channel_id, title, topic_brief, script_guidance, duration_minutes,
         segments_json, trend_sources_json, hour_slot, interaction_mode,
         cover_image_url, sort_order, is_active, created_by,
         presenter_name, presenter_voice, cohost_name, cohost_voice,
         scheduled_date, scheduled_day_index, music_track_ids_json
       ) VALUES (?, ?, ?, ?, 15, ?, ?, ?, 'ai_dual', ?, ?, 1, ?, ?, 'Kore', ?, 'Fenrir', ?, 1, '[]')`
    )
    .run(
      channelRow.id,
      title,
      summary,
      scriptGuidance,
      JSON.stringify(segments),
      JSON.stringify(sources.slice(0, 14)),
      hourWindow,
      channelRow.cover_image_url,
      -Math.max(1, cat.catHour + 1),
      adminId,
      host1,
      host2,
      catDateYmd
    );

  const topicId = Number(insTopic.lastInsertRowid);

  // Clear stale cached episode for this hour so listeners get the newly scraped edition
  db.prepare('DELETE FROM radio_channel_episodes WHERE channel_id = ?').run(channelRow.id);

  const pkg: MainNewsEditionPackage = {
    channelId: channelRow.id,
    channelSlug: 'zoin-main-news',
    hourIndex: cat.catHour,
    hourWindow,
    editionKey,
    durationMinutes: 15,
    generatedAt: new Date().toISOString(),
    title,
    summary,
    presenterOneName: host1,
    presenterTwoName: host2,
    part1ZambiaScript,
    commercial1Script,
    part2AfricaScript,
    commercial2Script,
    part3WorldScript,
    advert1,
    advert2,
    zambiaStories,
    africaStories,
    worldStories,
    sources: sources.slice(0, 14),
    scrapedOutlets: scraped.scrapedOutlets,
    rawArticleCount: scraped.rawArticleCount,
    usedGeminiSynthesis,
    topicId,
    segments,
  };

  db.prepare(
    `INSERT INTO settings (key, value, description, updated_at)
     VALUES ('zoin_main_news_latest_edition_json', ?, 'Latest autonomous multi-channel scraped 15-minute Zoin Main News edition', datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  ).run(JSON.stringify(pkg));

  if (adminId) {
    writeAuditLog(db, adminId, 'admin_ai', 'REFRESH_ZOIN_MAIN_NEWS', 'radio_channel', channelRow.id, {
      hourWindow,
      scrapedOutlets: scraped.scrapedOutlets.length,
      rawArticleCount: scraped.rawArticleCount,
      advert1: advert1.brandName,
      advert2: advert2.brandName,
    });
  }

  checkpointDb(db);
  return pkg;
}

export function buildWebArticleReadAloudScript(params: {
  headline: string;
  summary: string;
  primaryOutlet: string;
  corroboratingOutlets?: string[];
  region?: NewsRegion | string;
  presenterName?: string;
}): string {
  const outlet = (params.primaryOutlet || 'Web News Source').trim();
  const others = (params.corroboratingOutlets || []).filter((o) => o && o !== outlet);
  const deskLabel = params.region ? `${params.region} Desk` : 'Zoin Main News';
  const host = (params.presenterName || 'Chipo Bwalya').trim();
  const lead = (params.summary || params.headline || '').trim();
  const citation =
    others.length > 0
      ? `This news article was picked from ${outlet}, with related reporting published by ${others.join(' and ')}.`
      : `This news article was picked directly from ${outlet}.`;

  return `Here on ${deskLabel} with ${host}, reading a trending web report: ${params.headline}. ${lead} ${citation}`;
}

export function getLatestMainNewsEdition(db: DatabaseSync): MainNewsEditionPackage | null {
  try {
    const raw = getSettingString(db, 'zoin_main_news_latest_edition_json', '').trim();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as MainNewsEditionPackage;
    if (!parsed || typeof parsed !== 'object' || parsed.channelSlug !== 'zoin-main-news') return null;
    return parsed;
  } catch {
    return null;
  }
}
