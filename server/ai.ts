import { GoogleGenAI, Type, FunctionDeclaration } from '@google/genai';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import dns from 'node:dns/promises';
import net from 'node:net';
import {
  approveCampaign,
  awardJuzzup,
  closeMarketplaceRound,
  getBackedLiabilitySummary,
  getSettingNumber,
  processCashoutAdmin,
  settleCampaign,
  writeAuditLog,
} from './ledger.ts';
import { checkpointDb, get24HourScheduleRows, getEffectiveCatHourOverride } from './db.ts';
import {
  buildRadioEcosystemSnapshot,
  getLusakaCatDateYmd,
  insert30MinChannelTopic,
  listAdvertImagePool,
  listTwoDayProgramSchedule,
  markAdvertPoolItemUsed,
  upsertTwoDayProgramSlot,
  type AdvertImagePoolItem,
  type HydratedTwoDaySlot,
  type TopicSegmentBlock,
  type TrendSourceLink,
} from './advertsPool.ts';
import {
  apply24hBroadcastPackImport,
  getDynamicBroadcastTokens,
  invalidateHourAudioCache,
  setDynamicBroadcastTokens,
  upsertBroadcastPackAdverts,
  upsertHourScheduleRow,
  upsertVerifiedNewsBulletin,
} from './broadcastPackTools.ts';
import {
  BROADCAST_PACK_DATE_DEFAULT,
  DEFAULT_24H_BROADCAST_PACK,
  STANDARD_60MIN_CLOCK_DEFAULT,
  VERIFIED_DEC_2026_FACTS,
  getLusakaCatParts,
  type HourlyBroadcastScriptBlock,
  type SixtyMinClockSegment,
} from './broadcastSchedulePack.ts';
import { ZAMBIAN_LANGUAGES, ZAMBIAN_PHONETIC_DICTIONARY } from './clock.ts';
import { mixVoiceWithMusicBedWav } from './audio.ts';
import { CANONICAL_MUSIC_GENRES, normalizeCanonicalGenre } from '../shared/musicGenres.ts';

function getAiClient(): GoogleGenAI {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets');
  }
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

let cachedLiveAi: GoogleGenAI | null = null;

export function getLiveAiClient(): GoogleGenAI {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets');
  }
  if (!cachedLiveAi) {
    cachedLiveAi = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
  }
  return cachedLiveAi;
}

function getTtsClient(): GoogleGenAI {
  return getLiveAiClient();
}

export interface ParsedReceiptResult {
  merchantName: string | null;
  receiptDate: string | null;
  receiptTime: string | null;
  cashierName: string | null;
  receiptNumber: string | null;
  totalKwacha: number | null;
  isClear: boolean;
  unclearReason: string | null;
  isTornOrDamaged: boolean;
  isReceiptNumberIncomplete: boolean;
  tamperWarnings: string[];
  lineItems: Array<{
    rawText: string;
    quantity: number;
    unitPriceKwacha: number;
    matchedProductName: string | null;
    matchedCampaignId: number | null;
  }>;
}

export async function parseReceiptWithGemini(
  base64Image: string,
  mimeType: string,
  trackedProducts: Array<{ campaignId: number; campaignTitle: string; productName: string; aliases: string[] }>
): Promise<ParsedReceiptResult> {
  const ai = getAiClient();
  const productCatalogPrompt = trackedProducts
    .map(
      (p) =>
        `- Campaign #${p.campaignId} ("${p.campaignTitle}"): Product "${p.productName}" (aliases: ${p.aliases.join(', ') || 'none'})`
    )
    .join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: mimeType || 'image/jpeg',
            data: base64Image,
          },
        },
        {
          text: `You are verifying a retail shopping receipt from Zambia (currency ZMW / K / Kwacha) and inspecting it carefully for fraud, physical tearing, or tampering.
Extract:
- merchantName: issuer / supermarket / store name printed on the receipt
- receiptDate: printed date (YYYY-MM-DD)
- receiptTime: printed checkout time in 24-hour format (HH:MM or HH:MM:SS), or null if absent
- cashierName: cashier / operator / server / till clerk name or ID printed on the slip (strip labels like "Cashier:"), or null if absent
- receiptNumber: receipt / invoice / till / transaction number. Preserve visible characters and use "?" for any unreadable, torn, or missing characters (do NOT invent or guess missing digits).
- totalKwacha: grand total in Kwacha
- lineItems: every purchased line item (rawText, quantity, unitPriceKwacha)

Fraud & Damage Inspection (STRICT):
- Set isTornOrDamaged=true if the paper appears torn, ripped, cut off across text or numbers, folded over key fields, smudged, erased, scribbled over, or digitally altered/masked.
- Set isReceiptNumberIncomplete=true if the receipt/invoice/transaction number has missing digits, is cut off by a tear/crop edge, contains obscured/masked characters (? * X), looks unusually truncated/short, or is missing on a receipt that has items.
- Populate tamperWarnings with short, specific reasons describing any tear, cut edge, obscured digits, erasure, or digital edit signs.
- Set isClear=false and explain in unclearReason if blurry, cut off, torn, damaged, illegible, or not a retail receipt.

Match each line item against these active participating campaign products (including aliases and abbreviations commonly printed on Zambian till slips):
${productCatalogPrompt}
If a line matches a participating product, set matchedProductName and matchedCampaignId; otherwise set them null.`,
        },
      ],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          merchantName: { type: Type.STRING, nullable: true },
          receiptDate: { type: Type.STRING, nullable: true },
          receiptTime: { type: Type.STRING, nullable: true },
          cashierName: { type: Type.STRING, nullable: true },
          receiptNumber: { type: Type.STRING, nullable: true },
          totalKwacha: { type: Type.NUMBER, nullable: true },
          isClear: { type: Type.BOOLEAN },
          unclearReason: { type: Type.STRING, nullable: true },
          isTornOrDamaged: { type: Type.BOOLEAN },
          isReceiptNumberIncomplete: { type: Type.BOOLEAN },
          tamperWarnings: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          lineItems: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                rawText: { type: Type.STRING },
                quantity: { type: Type.INTEGER },
                unitPriceKwacha: { type: Type.NUMBER },
                matchedProductName: { type: Type.STRING, nullable: true },
                matchedCampaignId: { type: Type.INTEGER, nullable: true },
              },
              required: ['rawText', 'quantity', 'unitPriceKwacha'],
            },
          },
        },
        required: ['isClear', 'isTornOrDamaged', 'isReceiptNumberIncomplete', 'tamperWarnings', 'lineItems'],
      },
    },
  });

  const rawText = (response.text || '{}').trim();
  const parsed = JSON.parse(rawText) as ParsedReceiptResult;
  return {
    merchantName: parsed.merchantName || null,
    receiptDate: parsed.receiptDate || null,
    receiptTime: parsed.receiptTime || null,
    cashierName: parsed.cashierName || null,
    receiptNumber: parsed.receiptNumber || null,
    totalKwacha: typeof parsed.totalKwacha === 'number' ? parsed.totalKwacha : null,
    isClear: Boolean(parsed.isClear),
    unclearReason: parsed.unclearReason || null,
    isTornOrDamaged: Boolean(parsed.isTornOrDamaged),
    isReceiptNumberIncomplete: Boolean(parsed.isReceiptNumberIncomplete),
    tamperWarnings: Array.isArray(parsed.tamperWarnings)
      ? parsed.tamperWarnings.map((w) => String(w || '').trim()).filter(Boolean)
      : [],
    lineItems: Array.isArray(parsed.lineItems) ? parsed.lineItems : [],
  };
}

export interface PresenterPersona {
  name: string;
  voice: 'Puck' | 'Kore' | 'Charon' | 'Zephyr' | 'Fenrir';
  style: string;
  tagline: string;
}

export const RADIO_PRESENTERS: PresenterPersona[] = [
  {
    name: 'DJ Mwape',
    voice: 'Puck',
    style: 'Warm, charismatic male Zambian FM radio presenter with relaxed Copperbelt charm, natural conversational rhythm, soft breaths, and an authentic smile',
    tagline: 'Lusaka Drive Host',
  },
  {
    name: 'Chipo Bwalya',
    voice: 'Kore',
    style: 'Velvety, uplifting female Zambian radio host speaking effortlessly over music with warm empathy, organic pauses, and storyteller cadence',
    tagline: 'Evening Soul & Afro-Pop',
  },
  {
    name: 'Bungu Mutale',
    voice: 'Charon',
    style: 'Deep, calm, resonant nocturnal radio voice speaking gently over low-volume beats with smooth unhurried pacing',
    tagline: 'Late-Night Kalindula & Chill',
  },
  {
    name: 'Tasha Phiri',
    voice: 'Zephyr',
    style: 'Bright, witty, friendly daytime radio personality celebrating rising local artists with lively natural inflection',
    tagline: 'Copperbelt Fresh Selector',
  },
  {
    name: 'Musonda Tembo',
    voice: 'Fenrir',
    style: 'Seasoned, grounded Zambian FM broadcaster sharing captivating music trivia and news effortlessly like an old friend',
    tagline: 'Classic Gold & Culture',
  },
];

export function pickPresenterPersona(preferredVoice?: string | null, seedStr?: string): PresenterPersona {
  if (preferredVoice) {
    const found = RADIO_PRESENTERS.find(
      (p) => p.voice.toLowerCase() === preferredVoice.toLowerCase() || p.name.toLowerCase() === preferredVoice.toLowerCase()
    );
    if (found) return found;
  }
  const source = seedStr || new Date().toISOString().slice(0, 13);
  let hash = 0;
  for (let i = 0; i < source.length; i += 1) {
    hash = (hash * 31 + source.charCodeAt(i)) >>> 0;
  }
  return RADIO_PRESENTERS[hash % RADIO_PRESENTERS.length];
}

export async function synthesizeNaturalPresenterVoice(
  scriptText: string,
  options?: {
    dualHost?: boolean;
    mood?: string;
    voiceName?: string;
    hostOneName?: string;
    hostOneVoice?: string;
    hostTwoName?: string;
    hostTwoVoice?: string;
  }
): Promise<string | null> {
  const ttsAi = getTtsClient();

  if (options?.dualHost) {
    const p1 = pickPresenterPersona(options.hostOneVoice || options.hostOneName || 'Puck');
    const p2 = pickPresenterPersona(
      options.hostTwoVoice || options.hostTwoName || 'Kore',
      'cohost'
    );
    const getSpeakerTag = (rawName: string, fallbackTag: string) => {
      const tokens = rawName
        .replace(/\(Voice-Track\)/gi, '')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      const picked =
        tokens.length >= 2 && /^(dj|dr\.?)$/i.test(tokens[0]) ? tokens[1] : tokens[0];
      return (picked || fallbackTag).replace(/[^a-zA-Z0-9_-]/g, '') || fallbackTag;
    };

    const speakerOne = getSpeakerTag(options.hostOneName || p1.name, 'Host1');
    const rawSpeakerTwo = getSpeakerTag(options.hostTwoName || p2.name, 'Host2');
    const speakerTwo = rawSpeakerTwo.toLowerCase() === speakerOne.toLowerCase() ? `${rawSpeakerTwo}2` : rawSpeakerTwo;

    const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const buildAliases = (fullName: string | undefined, tag: string, otherTag: string, defaultTokens: string[]) => {
      const parts = new Set<string>([tag]);
      if (fullName?.trim()) {
        const cleanFull = fullName.replace(/\(Voice-Track\)/gi, '').trim();
        parts.add(cleanFull);
        for (const t of cleanFull.split(/\s+/)) {
          if (t.length >= 2 && t.toLowerCase() !== otherTag.toLowerCase()) parts.add(t);
        }
      }
      for (const dt of defaultTokens) {
        if (dt.toLowerCase() !== otherTag.toLowerCase()) parts.add(dt);
      }
      return Array.from(parts).map(escapeRegex).join('|');
    };

    const reOne = new RegExp(
      `^(?:${buildAliases(options.hostOneName, speakerOne, speakerTwo, ['host\\s*1'])})\\s*:\\s*`,
      'i'
    );
    const reTwo = new RegExp(
      `^(?:${buildAliases(options.hostTwoName, speakerTwo, speakerOne, ['host\\s*2'])})\\s*:\\s*`,
      'i'
    );

    const lines = scriptText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const parts: Array<{ text: string; speechMetadata: { speaker: string; style: string } }> = [];
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      let isTwo = false;
      let cleanLine = line;
      if (reTwo.test(line)) {
        isTwo = true;
        cleanLine = line.replace(reTwo, '').trim();
      } else if (reOne.test(line)) {
        isTwo = false;
        cleanLine = line.replace(reOne, '').trim();
      } else {
        isTwo = i % 2 === 1;
      }
      if (!cleanLine) continue;
      const speaker = isTwo ? speakerTwo : speakerOne;
      const style = isTwo ? p2.style : p1.style;
      parts.push({
        text: `${speaker}: ${cleanLine}`,
        speechMetadata: {
          speaker,
          style: `${style} (${options.mood || 'podcast conversation'})`,
        },
      });
    }

    if (parts.length < 2) {
      const mid = Math.max(1, Math.ceil(scriptText.length / 2));
      const firstHalf = scriptText.slice(0, mid).trim() || 'Welcome to Zoin Radio.';
      const secondHalf = scriptText.slice(mid).trim() || 'Glad to be here with all of Zambia!';
      parts.length = 0;
      parts.push(
        {
          text: `${speakerOne}: ${firstHalf}`,
          speechMetadata: { speaker: speakerOne, style: p1.style },
        },
        {
          text: `${speakerTwo}: ${secondHalf}`,
          speechMetadata: { speaker: speakerTwo, style: p2.style },
        }
      );
    }

    const ttsResp = await ttsAi.models.generateContent({
      model: 'gemini-3.8-flash-tts',
      contents: [
        {
          role: 'user',
          parts,
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          multiSpeakerVoiceConfig: {
            speakerVoiceConfigs: [
              { speaker: speakerOne, voiceConfig: { prebuiltVoiceConfig: { voiceName: p1.voice } } },
              { speaker: speakerTwo, voiceConfig: { prebuiltVoiceConfig: { voiceName: p2.voice } } },
            ],
          },
        },
      },
    });
    return ttsResp.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data || null;
  }

  const persona = pickPresenterPersona(options?.voiceName);

  const ttsResp = await ttsAi.models.generateContent({
    model: 'gemini-3.8-flash-tts',
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: scriptText,
            speechMetadata: {
              style: `${persona.style} (${options?.mood || 'live mix'}) — never robotic`,
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: persona.voice },
        },
      },
    },
  });
  return ttsResp.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data || null;
}

export async function generateRadioShowWithGemini(params: {
  hourSlot: string;
  mood: string;
  showTitle?: string | null;
  sponsorName?: string | null;
  sponsorCopies: Array<{ brandName: string; copy: string }>;
  newsBulletins: Array<{ headline: string; body: string }>;
  shoutouts: string[];
  featuredTracks?: Array<{ title: string; artist: string }>;
  includeAudio: boolean;
  dualHost?: boolean;
  preferredVoice?: string;
  hostOneName?: string | null;
  hostTwoName?: string | null;
  hostTwoVoice?: string | null;
  verbatimScriptText?: string | null;
}): Promise<{
  title: string;
  scriptText: string;
  newsSummary: string;
  presenterName: string;
  presenterVoice: string;
  audioBase64: string | null;
}> {
  const persona = pickPresenterPersona(params.preferredVoice || params.hostOneName, `${params.hourSlot}:${Date.now()}`);
  const coHost = params.dualHost
    ? pickPresenterPersona(params.hostTwoVoice || params.hostTwoName || 'Kore', 'cohost')
    : null;
  const hostOneLabel = params.hostOneName?.trim() || persona.name;
  const hostTwoLabel = coHost ? params.hostTwoName?.trim() || coHost.name : null;
  const presenterDisplay = params.dualHost && hostTwoLabel
    ? `${hostOneLabel} & ${hostTwoLabel}`
    : `${hostOneLabel} (AI)`;

  if (params.verbatimScriptText?.trim()) {
    const cleanScript = params.verbatimScriptText.trim();
    const audioBase64 = params.includeAudio
      ? await synthesizeNaturalPresenterVoice(cleanScript, {
          dualHost: Boolean(params.dualHost && hostTwoLabel),
          mood: params.mood,
          voiceName: persona.voice,
          hostOneName: hostOneLabel,
          hostOneVoice: persona.voice,
          hostTwoName: hostTwoLabel || undefined,
          hostTwoVoice: coHost?.voice,
        })
      : null;

    return {
      title: params.showTitle?.trim() || params.mood,
      scriptText: cleanScript,
      newsSummary:
        params.newsBulletins.map((n) => `${n.headline}: ${n.body}`).join(' · ') ||
        'Live verified Zoin Radio broadcast across Zambia.',
      presenterName: presenterDisplay,
      presenterVoice: persona.voice,
      audioBase64,
    };
  }

  const ai = getAiClient();
  const hostDirection = params.dualHost
    ? `Write a natural, lively 2-host dialogue between "Mwape:" and "Chipo:" (alternating 2-3 short natural turns each, including natural spoken cues like <breath> or |yeah|).`
    : `Write a warm, natural spoken broadcast script for solo host "${persona.name}" (${persona.tagline}). Include natural <breath> pauses and talk as if smoothly easing out of music on low volume in the background, sharing a quick vibe before handing right back to the music.`;

  const trackMentions = (params.featuredTracks || [])
    .slice(0, 3)
    .map((t) => `"${t.title}" by ${t.artist}`)
    .join(', ');

  const sponsorDirective = params.sponsorName
    ? `Official Show Sponsor: ${params.sponsorName} — open and close with a warm Zambian FM sponsor credit ("${params.showTitle || params.mood}, proudly powered by ${params.sponsorName}").`
    : '';

  const prompt = `${hostDirection}
Hour slot: ${params.hourSlot}
${params.showTitle ? `Show title: ${params.showTitle}\n` : ''}Show mood/theme: ${params.mood}
${sponsorDirective}
Keep it around 120 words, sounding like professional, captivating Zambian FM radio — warm, engaging, and never rushed. 
Style guidelines:
- Act like a pro DJ smoothly lowering the music background volume (ducking) to talk.
- Share captivating, interesting facts about the upcoming or currently playing tracks (${trackMentions || 'Zed hits'}).
- Announce smooth song transitions, fading out the previous track and introducing the next rhythm.
- Greet listeners with "Muli shani Zambia!" and weave in:
Sponsor mentions:
${params.sponsorCopies.map((s) => `- ${s.brandName}: ${s.copy}`).join('\n') || '- Zoin Verified Rewards'}
Listener shout-outs:
${params.shoutouts.map((s) => `- "${s}"`).join('\n') || '- Big ups to all Lusaka & Copperbelt listeners!'}
News & community wrap:
${params.newsBulletins.map((n) => `- ${n.headline}: ${n.body}`).join('\n')}
Return JSON with: title (catchy show title), scriptText (the spoken script), newsSummary (1-2 concise sentences).`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          scriptText: { type: Type.STRING },
          newsSummary: { type: Type.STRING },
        },
        required: ['title', 'scriptText', 'newsSummary'],
      },
    },
  });

  const parsed = JSON.parse((response.text || '{}').trim()) as {
    title: string;
    scriptText: string;
    newsSummary: string;
  };

  let audioBase64: string | null = null;
  if (params.includeAudio && parsed.scriptText) {
    audioBase64 = await synthesizeNaturalPresenterVoice(parsed.scriptText, {
      dualHost: params.dualHost,
      mood: params.mood,
      voiceName: persona.voice,
      hostOneName: hostOneLabel,
      hostOneVoice: persona.voice,
      hostTwoName: hostTwoLabel || undefined,
      hostTwoVoice: coHost?.voice,
    });
  }

  return {
    title: params.showTitle?.trim() || parsed.title || params.mood,
    scriptText: parsed.scriptText,
    newsSummary: parsed.newsSummary,
    presenterName: presenterDisplay,
    presenterVoice: persona.voice,
    audioBase64,
  };
}

export async function generateChannelPodcastEpisodeWithGemini(params: {
  channelName: string;
  channelCategory: string;
  languageFocus?: string;
  topicTitle?: string;
  topicPrompt: string;
  scriptGuidance?: string | null;
  verbatimPackage?: {
    title: string;
    summary: string;
    part1Script: string;
    commercialScript: string;
    part2Script: string;
  } | null;
  interactionMode?: 'ai_dual' | 'ai_live_interview';
  dualHost: boolean;
  hostOneName: string;
  hostOneVoice: string;
  hostTwoName?: string | null;
  hostTwoVoice?: string | null;
  newsBulletins: Array<{ headline: string; body: string; region: string }>;
  commercialAdvert?: {
    id: number;
    brandName: string;
    title: string;
    body: string;
    claimCode: string | null;
  } | null;
}): Promise<{
  title: string;
  summary: string;
  scriptText: string;
  part2ScriptText: string;
  commercialScriptText: string;
  audioBase64: string;
  part2AudioBase64: string | null;
  commercialAudioBase64: string | null;
  durationSec: number;
  sources: Array<{ title: string; uri: string }>;
}> {
  if (params.verbatimPackage && params.verbatimPackage.part1Script.trim()) {
    const p1Persona = pickPresenterPersona(params.hostOneName || params.hostOneVoice);
    const p2Persona = params.hostTwoName
      ? pickPresenterPersona(params.hostTwoName || params.hostTwoVoice, 'cohost')
      : null;
    const useDual = Boolean(params.dualHost && params.hostTwoName);
    const ttsOpts = {
      dualHost: useDual,
      mood: `${params.channelName} verbatim broadcast (${params.languageFocus || 'English'})`,
      voiceName: p1Persona.voice,
      hostOneName: params.hostOneName,
      hostOneVoice: p1Persona.voice,
      hostTwoName: params.hostTwoName || undefined,
      hostTwoVoice: p2Persona?.voice || params.hostTwoVoice || undefined,
    };

    const part1Script = params.verbatimPackage.part1Script.trim();
    const commercialScript = params.verbatimPackage.commercialScript.trim();
    const part2Script = params.verbatimPackage.part2Script.trim();

    const [audioBase64, commercialAudioBase64, part2AudioBase64] = await Promise.all([
      synthesizeNaturalPresenterVoice(part1Script, ttsOpts),
      synthesizeNaturalPresenterVoice(commercialScript, {
        dualHost: false,
        mood: 'crisp upbeat commercial radio spot',
        voiceName: p1Persona.voice,
      }).catch(() => null),
      synthesizeNaturalPresenterVoice(part2Script, ttsOpts).catch(() => null),
    ]);

    if (!audioBase64) {
      throw new Error(`Failed to synthesize verbatim podcast audio for ${params.channelName}`);
    }

    const totalWords =
      part1Script.split(/\s+/).filter(Boolean).length +
      part2Script.split(/\s+/).filter(Boolean).length +
      commercialScript.split(/\s+/).filter(Boolean).length;

    return {
      title: params.verbatimPackage.title.trim(),
      summary: params.verbatimPackage.summary.trim(),
      scriptText: part1Script,
      part2ScriptText: part2Script,
      commercialScriptText: commercialScript,
      audioBase64,
      part2AudioBase64,
      commercialAudioBase64,
      durationSec: Math.max(90, Math.round((totalWords / 145) * 60)),
      sources: [],
    };
  }

  const ai = getAiClient();
  const h1Short = params.hostOneName.split(/\s+/)[0] || 'Host1';
  const rawH2Short = (params.hostTwoName || 'Chipo').split(/\s+/)[0] || 'Host2';
  const h2Short = rawH2Short.toLowerCase() === h1Short.toLowerCase() ? `${rawH2Short}2` : rawH2Short;
  const isLiveInterviewMode = params.interactionMode === 'ai_live_interview';

  // Step 1: Pull fresh real-world context via Google Search grounding tailored to the hourly topic
  const focusTopic = params.topicTitle ? `${params.topicTitle} — ${params.topicPrompt}` : params.topicPrompt;
  const searchQuery = `Latest developments, practical insights, and current trends in Zambia and globally regarding ${params.channelName} (${params.channelCategory}): ${focusTopic}. Focus on constructive economic, community, and practical takeaways.`;
  let groundedFacts = '';
  const sources: Array<{ title: string; uri: string }> = [];
  const seen = new Set<string>();

  try {
    const researchResp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: searchQuery,
      config: { tools: [{ googleSearch: {} }] },
    });
    groundedFacts = (researchResp.text || '').trim();
    const chunks = researchResp.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    for (const c of chunks) {
      const uri = (c as { web?: { uri?: string; title?: string } })?.web?.uri;
      const title = (c as { web?: { uri?: string; title?: string } })?.web?.title;
      if (uri && !seen.has(uri)) {
        seen.add(uri);
        sources.push({ title: title || uri, uri });
      }
    }
  } catch {
    groundedFacts = focusTopic;
  }

  const bulletinCtx = params.newsBulletins
    .slice(0, 4)
    .map((b) => `- [${b.region}] ${b.headline}: ${b.body}`)
    .join('\n');

  const adCtx = params.commercialAdvert
    ? `Sponsor Commercial Slot: ${params.commercialAdvert.brandName} — "${params.commercialAdvert.title}": ${params.commercialAdvert.body}${
        params.commercialAdvert.claimCode ? ` (Promo code: ${params.commercialAdvert.claimCode} on Zoin)` : ''
      }`
    : `Sponsor Commercial Slot: Zoin Verified Rewards — Scan everyday retail till slips across Lusaka and Copperbelt to unlock Juzzup and GBuzz rewards.`;

  const langCtx = `Broadcast Language Focus: ${params.languageFocus || 'English'}. Supported network languages: ${ZAMBIAN_LANGUAGES.join(', ')}. Include warm natural greetings ("Muli shani" / "Muli bwanji") and accurate Zambian pronunciation cadence (${ZAMBIAN_PHONETIC_DICTIONARY.slice(0, 8)
    .map((d) => `${d.term}`)
    .join(', ')}).`;

  const adminScriptCtx = params.scriptGuidance?.trim()
    ? `\nADMIN EDITORIAL SCRIPT (FOLLOW EVERY BEAT, FACT & SEQUENCE CLOSELY):\n${params.scriptGuidance.trim()}\n`
    : '';

  const podcastPrompt = isLiveInterviewMode
    ? `You are writing a podcast-only radio broadcast package for "${params.channelName}" (Category: ${params.channelCategory}) hosted by AI Presenter ${params.hostOneName}.
Interaction Mode: AI Interviewing a Live Tuned-In Guest Presenter (the AI Presenter leads all questions and studio framing; do NOT insert full music songs).
${langCtx}
Hourly Scheduled Topic: ${focusTopic}${adminScriptCtx}
Live grounded research:
${groundedFacts.slice(0, 850)}
Headlines:
${bulletinCtx}
${adCtx}

Produce JSON with:
- title: sharp episode title matching the hourly topic
- summary: 1-2 clean listener-facing sentences summarizing today's interview focus
- part1Script: ~170 word spoken broadcast opening by ${params.hostOneName} introducing the hour's topic, sharing key context from Zambia, inviting our tuned-in guest presenter to join live on the mic to weigh in with their perspective, and then smoothly cueing a short commercial break ("We'll step aside for a brief commercial spot right now, and come straight back for Part Two!").
- commercialScript: 35-45 word natural commercial spot read clearly for the sponsor slot above (mention claim code clearly if provided).
- part2Script: ~170 word spoken Part Two continuation ("Welcome back from that brief commercial spot...") where ${params.hostOneName} unpacks follow-up audience takeaways & sharper interview prompts on the same hourly topic, closing cleanly with a brief transition note for next hour's topic.`
    : params.dualHost
    ? `You are writing a podcast-only TWO-HOST broadcast package for Zoin Radio's "${params.channelName}" (Category: ${params.channelCategory}).
NO full music songs play inside the conversation—only podcast talk with a short commercial break interval in the middle and brief station transition at the end.
${langCtx}
Host 1: ${params.hostOneName} (prefix lines strictly with "${h1Short}:")
Host 2: ${params.hostTwoName || 'Chipo Bwalya'} (prefix lines strictly with "${h2Short}:")

Hourly Scheduled Topic: ${focusTopic}${adminScriptCtx}
Live grounded research:
${groundedFacts.slice(0, 850)}
Headlines:
${bulletinCtx}
${adCtx}

Produce JSON with:
- title: punchy episode title matching the hourly topic
- summary: 1-2 clean sentences summarizing the discussion
- part1Script: 200-230 word TWO-HOST dialogue (6-8 alternating lines starting with "${h1Short}:" or "${h2Short}:") using natural cues like "|yeah|", "|mhm|", "<breath>". Dive deep into Part 1 of this hour's topic, ending naturally by throwing to a short commercial interval ("Let's pause for a quick commercial spot, then we are right back into Part Two!").
- commercialScript: 35-45 word crisp solo commercial spot read warmly for the sponsor above (include claim code if given).
- part2Script: 190-220 word TWO-HOST continuation dialogue ("${h1Short}:" / "${h2Short}:") picking right back up ("Welcome back to ${params.channelName} after that quick commercial...") with actionable advice for Zambian listeners, wrapping up smoothly with a brief end-of-hour transition before the next topic.`
    : `Write a podcast-only solo broadcast package for "${params.channelName}" hosted by ${params.hostOneName}.
Hourly Topic: ${focusTopic}${adminScriptCtx}
Research: ${groundedFacts.slice(0, 800)}
${adCtx}
Return JSON { title, summary, part1Script, commercialScript, part2Script }.`;

  const structuredResp = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: podcastPrompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          summary: { type: Type.STRING },
          part1Script: { type: Type.STRING },
          commercialScript: { type: Type.STRING },
          part2Script: { type: Type.STRING },
        },
        required: ['title', 'summary', 'part1Script', 'commercialScript', 'part2Script'],
      },
    },
  });

  const parsed = JSON.parse((structuredResp.text || '{}').trim()) as {
    title?: string;
    summary?: string;
    part1Script?: string;
    commercialScript?: string;
    part2Script?: string;
  };

  const useDual = !isLiveInterviewMode && params.dualHost;

  const part1Script =
    parsed.part1Script?.trim() ||
    (useDual
      ? `${h1Short}: Muli shani Zambia! Welcome to ${params.channelName}. Today's hour focuses on ${focusTopic}.\n${h2Short}: |yeah| Stay tuned through a short commercial break as we unpack practical insights for every listener.`
      : `Muli shani Zambia! I am ${params.hostOneName} on ${params.channelName}, unpacking ${focusTopic}. If you are tuned in live, tap Join Interview anytime — first, a quick commercial spot.`);

  const commercialScript =
    parsed.commercialScript?.trim() ||
    (params.commercialAdvert
      ? `Quick word from ${params.commercialAdvert.brandName}: ${params.commercialAdvert.title}. ${params.commercialAdvert.body}${
          params.commercialAdvert.claimCode ? ` Tap Claim Code ${params.commercialAdvert.claimCode} right on your player screen to earn Juzzup!` : ''
        }`
      : `Zoin Verified Rewards brings real value back to Zambian shoppers. Scan your retail till slips and claim bonus promo codes right on your radio player.`);

  const part2Script =
    parsed.part2Script?.trim() ||
    (useDual
      ? `${h1Short}: Welcome back from our short commercial break on ${params.channelName}. Let's jump straight into key takeaways on ${focusTopic}.\n${h2Short}: |mhm| That wraps up this hour's deep dive cleanly — up next, stay tuned for our next scheduled topic.`
      : `Welcome back to ${params.channelName} with ${params.hostOneName}. Let's push deeper into ${focusTopic} with practical steps you can apply right away before our next hourly topic begins.`);

  const ttsOpts = {
    dualHost: useDual,
    mood: `${params.channelName} podcast`,
    voiceName: params.hostOneVoice,
    hostOneName: params.hostOneName,
    hostOneVoice: params.hostOneVoice,
    hostTwoName: params.hostTwoName || undefined,
    hostTwoVoice: params.hostTwoVoice || undefined,
  };

  const [audioBase64, commercialAudioBase64, part2AudioBase64] = await Promise.all([
    synthesizeNaturalPresenterVoice(part1Script, ttsOpts),
    synthesizeNaturalPresenterVoice(commercialScript, {
      dualHost: false,
      mood: 'crisp upbeat commercial radio spot',
      voiceName: params.hostOneVoice,
    }).catch(() => null),
    synthesizeNaturalPresenterVoice(part2Script, ttsOpts).catch(() => null),
  ]);

  if (!audioBase64) {
    throw new Error(`Failed to synthesize podcast audio for ${params.channelName}`);
  }

  const totalWords =
    part1Script.split(/\s+/).filter(Boolean).length +
    part2Script.split(/\s+/).filter(Boolean).length +
    commercialScript.split(/\s+/).filter(Boolean).length;
  const estDurationSec = Math.max(60, Math.round((totalWords / 145) * 60));

  return {
    title: (parsed.title || params.topicTitle || `${params.channelName} Hour`).trim(),
    summary: (parsed.summary || focusTopic).trim(),
    scriptText: part1Script,
    part2ScriptText: part2Script,
    commercialScriptText: commercialScript,
    audioBase64,
    part2AudioBase64,
    commercialAudioBase64,
    durationSec: estDurationSec,
    sources: sources.slice(0, 4),
  };
}

export async function synthesizeMainNewsBulletinAudioWithGemini(params: {
  hourWindow: string;
  hostOneName: string;
  hostOneVoice: string;
  hostTwoName?: string | null;
  hostTwoVoice?: string | null;
  part1ZambiaScript: string;
  commercial1Script: string;
  part2AfricaScript: string;
  commercial2Script: string;
  part3WorldScript: string;
}): Promise<{
  audioBase64: string;
  commercialAudioBase64: string | null;
  part2AudioBase64: string | null;
  commercial2AudioBase64: string | null;
  part3AudioBase64: string | null;
  durationSec: number;
}> {
  const p1 = pickPresenterPersona(params.hostOneName || params.hostOneVoice);
  const p2 = params.hostTwoName
    ? pickPresenterPersona(params.hostTwoName || params.hostTwoVoice, 'cohost')
    : null;
  const dualOpts = {
    dualHost: Boolean(params.hostTwoName),
    mood: `authoritative crisp broadcast news anchor (${params.hourWindow})`,
    voiceName: p1.voice,
    hostOneName: params.hostOneName,
    hostOneVoice: p1.voice,
    hostTwoName: params.hostTwoName || undefined,
    hostTwoVoice: p2?.voice || params.hostTwoVoice || undefined,
  };

  const [audioBase64, commercialAudioBase64, part2AudioBase64, commercial2AudioBase64, part3AudioBase64] =
    await Promise.all([
      synthesizeNaturalPresenterVoice(params.part1ZambiaScript, dualOpts),
      synthesizeNaturalPresenterVoice(params.commercial1Script, {
        dualHost: false,
        mood: 'crisp upbeat commercial radio spot',
        voiceName: p1.voice,
      }).catch(() => null),
      synthesizeNaturalPresenterVoice(params.part2AfricaScript, dualOpts).catch(() => null),
      synthesizeNaturalPresenterVoice(params.commercial2Script, {
        dualHost: false,
        mood: 'crisp upbeat commercial radio spot',
        voiceName: p2?.voice || p1.voice,
      }).catch(() => null),
      synthesizeNaturalPresenterVoice(params.part3WorldScript, dualOpts).catch(() => null),
    ]);

  if (!audioBase64) {
    throw new Error('Failed to synthesize Zoin Main News Channel broadcast audio');
  }

  return {
    audioBase64,
    commercialAudioBase64,
    part2AudioBase64,
    commercial2AudioBase64,
    part3AudioBase64,
    durationSec: 900,
  };
}

export async function synthesizeMainNewsSingleStoryAudioWithGemini(params: {
  scriptText: string;
  presenterName?: string;
  presenterVoice?: string;
}): Promise<string> {
  const persona = pickPresenterPersona(params.presenterName || params.presenterVoice || 'Chipo Bwalya');
  const audioBase64 = await synthesizeNaturalPresenterVoice(params.scriptText, {
    dualHost: false,
    mood: 'clear authoritative audible web news reader',
    voiceName: persona.voice,
    hostOneName: params.presenterName || persona.name,
    hostOneVoice: persona.voice,
  });
  if (!audioBase64) {
    throw new Error('Failed to synthesize audible web news reading');
  }
  return audioBase64;
}

export async function generateChannelThemeCoverWithGemini(params: {
  channelName: string;
  category: string;
  description: string;
  topicTitle?: string;
}): Promise<string> {
  const ai = getAiClient();
  const artDirResp = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Create a vivid vertical 3:4 podcast station cover art prompt themed specifically around "${params.channelName}" (Category: ${params.category}).
Context: ${params.description}${params.topicTitle ? `. Featured topic: ${params.topicTitle}` : ''}.
Visual must unmistakably depict the channel domain (e.g. modern agriculture/crops for Agri-Business, sleek glowing tech circuits/studio for Technology, financial skyline/gold lighting for Finance, solar/clean wind energy for Green Economy). Rich dark charcoal shadows with warm amber/emerald highlights. ZERO text, zero words, zero letters, zero logos.`,
  });

  const prompt = (
    artDirResp.text ||
    `Editorial 3:4 podcast cover art representing ${params.category} (${params.channelName}) in Zambia, dark charcoal mood with amber and emerald highlights, zero text`
  ).trim();

  const imgResp = await ai.models.generateContent({
    model: 'gemini-3.1-flash-lite-image',
    contents: { parts: [{ text: prompt }] },
    config: { imageConfig: { aspectRatio: '3:4' } },
  });

  for (const part of imgResp.candidates?.[0]?.content?.parts || []) {
    if (part.inlineData?.data) {
      const mime = part.inlineData.mimeType || 'image/png';
      const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : 'png';
      const dir = path.resolve(process.cwd(), 'public', 'uploads', 'covers');
      fs.mkdirSync(dir, { recursive: true });
      const filename = `ch_theme_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
      fs.writeFileSync(path.join(dir, filename), Buffer.from(part.inlineData.data, 'base64'));
      return `/uploads/covers/${filename}`;
    }
  }

  throw new Error('Gemini image model did not return themed channel cover artwork');
}

export async function generateLiveInterviewTurnWithGemini(params: {
  channelName: string;
  channelCategory: string;
  topicTitle: string;
  topicBrief: string;
  presenterName: string;
  presenterVoice: string;
  guestName: string;
  guestMessage?: string;
  catTimeStr?: string | null;
  catDaypart?: string | null;
  history?: Array<{ speaker: 'ai' | 'guest'; text: string }>;
}): Promise<{ presenterReply: string; audioBase64: string }> {
  const ai = getAiClient();
  const convo = (params.history || [])
    .slice(-6)
    .map((h) => `${h.speaker === 'ai' ? params.presenterName : params.guestName}: ${h.text}`)
    .join('\n');

  const catTimeNote = params.catTimeStr
    ? `Synchronized Lusaka CAT Time (UTC+2): ${params.catTimeStr}${params.catDaypart ? ` (${params.catDaypart})` : ''}.`
    : '';

  const prompt = `You are ${params.presenterName}, the charismatic Zambian AI podcast presenter interviewing your tuned-in live guest "${params.guestName}" on "${params.channelName}" (${params.channelCategory}).
${catTimeNote}
Current Hour's Topic: ${params.topicTitle} — ${params.topicBrief}
Recent exchange:
${convo || '(Interview starting now)'}
${params.guestMessage ? `Latest remark from tuned-in guest ${params.guestName}: "${params.guestMessage}"` : `Kick off the live on-air interview by welcoming ${params.guestName} warmly and asking the first sharp, conversational interview question on "${params.topicTitle}".`}

Speak naturally in 50-75 words (1 crisp acknowledgement + 1 engaging follow-up interview question). Include a natural <breath> pause. Do NOT simulate the guest's answer—you are strictly the interviewer.`;

  const resp = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
  });

  const presenterReply =
    (resp.text || '').trim() ||
    `Great having you on air, ${params.guestName}! <breath> Speaking about ${params.topicTitle}, what is the biggest real-world shift you are seeing right now in your community?`;

  const audioBase64 = await synthesizeNaturalPresenterVoice(presenterReply, {
    dualHost: false,
    voiceName: params.presenterVoice,
    mood: `${params.channelName} live interview`,
  });

  if (!audioBase64) {
    throw new Error('Could not synthesize presenter interview response');
  }

  return { presenterReply, audioBase64 };
}

export async function fetchSafeUrlBriefText(rawUrl: string): Promise<{ sourceUrl: string; extractedTitle: string; extractedText: string }> {
  const safeUrl = await isSafePublicHttpsUrl(rawUrl);
  if (!safeUrl) {
    throw new Error('Please provide a valid public HTTPS URL (localhost and private IPs are blocked).');
  }
  const res = await fetch(safeUrl.toString(), {
    method: 'GET',
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; ZoiBroadcastBot/1.0)',
      Accept: 'text/html,text/plain,application/xhtml+xml;q=0.9',
    },
    signal: AbortSignal.timeout(7000),
    redirect: 'follow',
  });
  if (!res.ok) {
    throw new Error(`Could not fetch source URL (HTTP ${res.status})`);
  }
  const finalSafe = await isSafePublicHttpsUrl(res.url || safeUrl.toString());
  if (!finalSafe) {
    throw new Error('Redirect target blocked by public URL safety checks.');
  }
  const rawBody = (await res.text()).slice(0, 120_000);
  const titleMatch = /<title[^>]*>([^<]+)<\/title>/i.exec(rawBody);
  const extractedTitle = (titleMatch?.[1] || finalSafe.hostname).replace(/\s+/g, ' ').trim();
  const stripped = rawBody
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 4500);

  return {
    sourceUrl: finalSafe.toString(),
    extractedTitle,
    extractedText: stripped,
  };
}

export async function resynthesizeScriptSegmentWithGemini(params: {
  scriptText: string;
  dualHost?: boolean;
  hostOneName: string;
  hostOneVoice: string;
  hostTwoName?: string | null;
  hostTwoVoice?: string | null;
  toneMood?: string;
  applyPhoneticDictionary?: boolean;
}): Promise<{ audioBase64: string; cleanScript: string }> {
  let spoken = params.scriptText.trim();
  if (!spoken) throw new Error('Script text cannot be empty');

  if (params.applyPhoneticDictionary) {
    for (const entry of ZAMBIAN_PHONETIC_DICTIONARY) {
      // Only add gentle pronunciation guidance if tagged explicitly with [[term]]
      spoken = spoken.replace(new RegExp(`\\[\\[${entry.term}\\]\\]`, 'gi'), entry.phonetic);
    }
  }

  const audioBase64 = await synthesizeNaturalPresenterVoice(spoken, {
    dualHost: Boolean(params.dualHost),
    mood: params.toneMood || 'natural Zambian studio broadcast',
    voiceName: params.hostOneVoice,
    hostOneName: params.hostOneName,
    hostOneVoice: params.hostOneVoice,
    hostTwoName: params.hostTwoName || undefined,
    hostTwoVoice: params.hostTwoVoice || undefined,
  });

  if (!audioBase64) {
    throw new Error('TTS voice regeneration did not return audio');
  }

  return { audioBase64, cleanScript: spoken };
}

export async function generateAiAdSpotWithGemini(params: {
  brandName: string;
  title: string;
  scriptPrompt?: string;
  durationSec: 15 | 30 | 60;
  voiceStyle: 'energetic' | 'corporate' | 'conversational';
  voiceName?: string;
  bedPreset: 'none' | 'afropop' | 'corporate' | 'acoustic';
  autoDuck?: boolean;
  addSweeper?: boolean;
  claimCode?: string | null;
  ctaText?: string | null;
}): Promise<{
  adScript: string;
  audioUrl: string;
  durationSec: number;
}> {
  const ai = getAiClient();
  const targetWords = params.durationSec <= 15 ? 35 : params.durationSec <= 30 ? 70 : 140;

  let adScript = (params.scriptPrompt || '').trim();
  if (!adScript || adScript.length < 25) {
    const prompt = `Write a crisp ${params.durationSec}-second (${targetWords} words) Zambian radio commercial voiceover script for brand "${params.brandName}" (${params.title}).
Style: ${params.voiceStyle}. Notes: ${adScript || params.title}.
${params.claimCode ? `Include claim code "${params.claimCode}" clearly.` : ''}
${params.ctaText ? `Include CTA: ${params.ctaText}.` : ''}
Use natural Zambian broadcast tone with light phonetic accuracy for cities like Lusaka or Ndola. Return ONLY the voiceover words to be spoken (no stage directions).`;
    const resp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
    });
    adScript = (resp.text || '').trim();
  }

  if (!adScript) {
    adScript = `Muli shani Zambia! This is a quick message from ${params.brandName}: ${params.title}.${
      params.claimCode ? ` Enter code ${params.claimCode} on Zoin right now!` : ''
    }`;
  }

  const styleMood =
    params.voiceStyle === 'corporate'
      ? 'trustworthy, warm corporate Zambian announcer'
      : params.voiceStyle === 'conversational'
      ? 'friendly, relatable everyday Zambian voice'
      : 'upbeat, energetic FM radio commercial voice';

  const voiceWav = await synthesizeNaturalPresenterVoice(adScript, {
    dualHost: false,
    voiceName: params.voiceName || (params.voiceStyle === 'corporate' ? 'Fenrir' : 'Zephyr'),
    mood: styleMood,
  });

  if (!voiceWav) {
    throw new Error('Could not synthesize commercial voiceover audio');
  }

  const mixed = mixVoiceWithMusicBedWav(voiceWav, {
    bedPreset: params.bedPreset,
    bedLevel: 0.16,
    autoDuck: params.autoDuck !== false,
    addSweeper: Boolean(params.addSweeper),
  });

  const dir = path.resolve(process.cwd(), 'public', 'uploads', 'adverts');
  fs.mkdirSync(dir, { recursive: true });
  const filename = `adspot_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.wav`;
  fs.writeFileSync(path.join(dir, filename), Buffer.from(mixed.audioBase64, 'base64'));

  return {
    adScript,
    audioUrl: `/uploads/adverts/${filename}`,
    durationSec: mixed.durationSec,
  };
}

export async function generateLivePresenterBreakWithGemini(params: {
  trackTitle: string;
  artistName: string;
  artistCity: string;
  genre?: string | null;
  presenterVoice?: string | null;
  presenterName?: string | null;
  segmentType: 'song_intro_fact' | 'news_bridge' | 'shoutout_interaction';
  newsBulletins: Array<{ headline: string; body: string; region: string }>;
  shoutouts?: Array<{ displayName: string; message: string }>;
  comments?: Array<{ displayName: string; body: string }>;
  channelName?: string | null;
  channelTopic?: string | null;
  sponsorName?: string | null;
  showTitle?: string | null;
  dualHost?: boolean;
  hostTwoName?: string | null;
  hostTwoVoice?: string | null;
  catTimeStr?: string | null;
  catDaypart?: string | null;
  catWindowLabel?: string | null;
  correlatedAdvert?: {
    brandName: string;
    title: string;
    body: string;
    claimCode?: string | null;
    musicCorrelationNote?: string | null;
  } | null;
}): Promise<{
  spokenText: string;
  funFact: string;
  newsHeadline: string | null;
  presenterName: string;
  presenterVoice: string;
  audioBase64: string;
  sources: Array<{ title: string; uri: string }>;
}> {
  const ai = getAiClient();
  const persona = pickPresenterPersona(params.presenterVoice || params.presenterName);
  const coHost = params.dualHost ? pickPresenterPersona(params.hostTwoVoice || params.hostTwoName || 'Kore', 'cohost') : null;

  // Pull real facts / fresh news online quietly via Google Search grounding
  const researchQuery =
    params.segmentType === 'news_bridge'
      ? `Latest positive Zambian and international headlines today (ZNBC, Lusaka Times, BBC Africa, Reuters) related to ${params.channelTopic || 'retail, technology, finance, green energy, and culture in Zambia'}.`
      : params.segmentType === 'shoutout_interaction'
      ? `Fun Zambian weekend radio vibes, Lusaka and Copperbelt cultural shout-out greetings, or upbeat music trivia for "${params.trackTitle}" by ${params.artistName}.`
      : `Interesting music fun facts, cultural trivia, or genre context related to "${params.trackTitle}" by ${params.artistName} (${
          params.genre || 'Zambian music'
        }, ${params.artistCity}) and ${params.channelName || 'modern African pop/Kalindula vibes'}.`;

  const researchResp = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: researchQuery,
    config: { tools: [{ googleSearch: {} }] },
  });

  const onlineFacts = (researchResp.text || '').trim();
  const chunks = researchResp.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const sources: Array<{ title: string; uri: string }> = [];
  const seen = new Set<string>();
  for (const c of chunks) {
    const uri = (c as { web?: { uri?: string; title?: string } })?.web?.uri;
    const title = (c as { web?: { uri?: string; title?: string } })?.web?.title;
    if (uri && !seen.has(uri)) {
      seen.add(uri);
      sources.push({ title: title || uri, uri });
    }
  }

  const bulletinCtx = params.newsBulletins.map((b) => `[${b.region}] ${b.headline}: ${b.body}`).join('\n');
  const shoutoutCtx = (params.shoutouts || [])
    .slice(0, 4)
    .map((s) => `- ${s.displayName}: "${s.message}"`)
    .join('\n');
  const commentCtx = (params.comments || [])
    .slice(0, 3)
    .map((c) => `- ${c.displayName} commented: "${c.body}"`)
    .join('\n');

  const h1Short = (params.presenterName || persona.name).split(/\s+/)[0];
  const h2Short = coHost ? (params.hostTwoName || coHost.name).split(/\s+/)[0] : '';

  const dualDirection = params.dualHost && coHost
    ? `Format as a crisp 4-line natural two-host exchange between "${h1Short}:" and "${h2Short}:" on ${params.channelName || 'Zoin Radio'}, including "|yeah|" or "<breath>".`
    : `Write as charismatic solo Zambian FM DJ ${persona.name}, including one natural <breath>.`;

  const showBanner = params.showTitle
    ? `${params.showTitle}${params.sponsorName ? ` powered by ${params.sponsorName}` : ''}`
    : params.sponsorName
    ? `${params.channelName || 'Zoin Radio'} sponsored by ${params.sponsorName}`
    : params.channelName || 'Zoin Radio';

  const sponsorMention = params.sponsorName
    ? `Naturally credit our show sponsor "${params.sponsorName}"${params.showTitle ? ` on "${params.showTitle}"` : ''} in a warm FM radio style!`
    : '';

  const listenerContextBlock = shoutoutCtx || commentCtx
    ? `LIVE LISTENER MESSAGES TO SHOUT OUT ON AIR:\n${shoutoutCtx}${shoutoutCtx && commentCtx ? '\n' : ''}${commentCtx}`
    : 'NO QUEUED SHOUT-OUTS RIGHT NOW — warmly greet listeners tuning in across Lusaka, Ndola, Kitwe, and Livingstone and invite them to drop a live shout-out in the pop-up box!';

  const catTimeLine = params.catTimeStr
    ? `SYNCHRONIZED LUSAKA TIME (CAT UTC+2): ${params.catTimeStr}${params.catDaypart ? ` · ${params.catDaypart}` : ''}${params.catWindowLabel ? ` · Slot ${params.catWindowLabel}` : ''}. Include an exact live time check ("${params.catTimeStr} Central African Time") or accurate greeting matching ${params.catTimeStr}—NEVER state a different hour or time of day!`
    : '';

  const brandTieInLine = params.correlatedAdvert
    ? `CORRELATED BRAND FEATURE WHILE THIS TRACK PLAYS: Brand "${params.correlatedAdvert.brandName}" ("${params.correlatedAdvert.title}" — ${params.correlatedAdvert.body}${
        params.correlatedAdvert.musicCorrelationNote ? ` | Vibe link: ${params.correlatedAdvert.musicCorrelationNote}` : ''
      }${params.correlatedAdvert.claimCode ? ` | Promo code on player: ${params.correlatedAdvert.claimCode}` : ''}). Naturally weave a short, authentic 1-sentence shout-out connecting the energy of "${params.trackTitle}" (${params.genre || 'Zed Beats'}) to ${params.correlatedAdvert.brandName}!`
    : '';

  const scriptPrompt =
    params.segmentType === 'news_bridge'
      ? `You are live on ${showBanner} while "${params.trackTitle}" by ${params.artistName} is fading gently down into low background music.
${catTimeLine}
${dualDirection} ${sponsorMention}
${brandTieInLine}
Write a super natural, smooth 65-90 word talk-over segment:
1. Smoothly ease over the low background beat without sounding abrupt ("Keeping this groove nice and low right behind us...") and mention the exact live CAT time (${params.catTimeStr || 'CAT'}).
2. Share 2 crisp, engaging headlines pulled from these Zambian & international bulletins:
${bulletinCtx}
Online info: ${onlineFacts.slice(0, 450)}
3. Acknowledge one listener if present (${shoutoutCtx ? shoutoutCtx.split('\n')[0] : 'shout out our Copperbelt and Lusaka family'}) and close smoothly saying we are bringing "${params.trackTitle}" right back up!
Return JSON { spokenText, funFact, newsHeadline }.`
      : params.segmentType === 'shoutout_interaction'
      ? `You are an energetic, warm, interactive live radio DJ on ${showBanner} while "${params.trackTitle}" by ${params.artistName} (${params.artistCity}) is ducked softly right underneath your voice.
${catTimeLine}
${dualDirection} ${sponsorMention}
${brandTieInLine}
Write a lively 65-90 word interactive DJ voiceover, time shout & listener shout-out break:
1. Open with a crisp live CAT time shout matching ${params.catTimeStr || 'current CAT'} ("${params.catTimeStr || 'Live CAT'} right here on ${showBanner}!").
2. Actively read and react to these live listener messages/shout-outs by name (or give warm shout-outs across Zambian towns and invite listeners to send their shout-out in the player):
${listenerContextBlock}
3. Ask the listeners a fun quick vibe check question, give a quick nod to the correlated brand if provided, and hype bringing "${params.trackTitle}" back up to full volume ("Let's turn this beat back up — keep those shout-outs coming!").
Return JSON { spokenText, funFact, newsHeadline }.`
      : `You are live on ${showBanner} while "${params.trackTitle}" by ${params.artistName} (from ${params.artistCity}, genre: ${
          params.genre || 'Zed Afro-Pop'
        }) is playing softly on low volume in the background.
${catTimeLine}
${dualDirection} ${sponsorMention}
${brandTieInLine}
Write a warm, charismatic 65-90 word interactive DJ talk-over:
1. Smoothly talk right over the low beat — give a brief ${params.catTimeStr || 'CAT'} time shout and introduce "${params.trackTitle}" by ${params.artistName} like a real Zambian FM presenter.
2. Share one genuinely cool music insight connecting this track or theme (${params.channelTopic || 'Zambian culture'}) from this online research:
${onlineFacts.slice(0, 450)}
3. Give a quick live listener shout-out or brand correlation mention (${listenerContextBlock}) and hand seamlessly back into the music ("Turning the groove right back up — keep vibing on ${showBanner}!").
Return JSON { spokenText, funFact, newsHeadline }.`;

  const structuredResp = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: scriptPrompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          spokenText: { type: Type.STRING },
          funFact: { type: Type.STRING },
          newsHeadline: { type: Type.STRING, nullable: true },
        },
        required: ['spokenText', 'funFact'],
      },
    },
  });

  const parsed = JSON.parse((structuredResp.text || '{}').trim()) as {
    spokenText?: string;
    funFact?: string;
    newsHeadline?: string | null;
  };

  const spokenText =
    parsed.spokenText ||
    `Big love to everyone tuned in across Zambia! Keeping the groove low behind us — you are vibing to "${params.trackTitle}" by ${params.artistName} out of ${params.artistCity}. Drop a shout-out anytime — let's turn the music right back up!`;

  const audioBase64 = await synthesizeNaturalPresenterVoice(spokenText, {
    dualHost: Boolean(params.dualHost && coHost),
    voiceName: persona.voice,
    mood: params.channelName || persona.tagline,
    hostOneName: params.presenterName || persona.name,
    hostOneVoice: persona.voice,
    hostTwoName: params.hostTwoName || coHost?.name,
    hostTwoVoice: params.hostTwoVoice || coHost?.voice,
  });

  if (!audioBase64) {
    throw new Error('Failed to synthesize presenter break audio');
  }

  const displayHosts = params.dualHost && coHost
    ? `${params.presenterName || persona.name} & ${params.hostTwoName || coHost.name}`
    : `${params.presenterName || persona.name} (AI)`;

  return {
    spokenText,
    funFact: parsed.funFact || spokenText,
    newsHeadline: parsed.newsHeadline || null,
    presenterName: displayHosts,
    presenterVoice: persona.voice,
    audioBase64,
    sources: sources.slice(0, 3),
  };
}

export type ListenerInteractionIntent = 'chat' | 'shoutout' | 'song_request' | 'question' | 'vibe_check';

export async function generateInteractivePresenterReplyWithGemini(params: {
  channelName: string;
  channelCategory: string;
  channelFormat: 'music_mix' | 'podcast_talk';
  presenterName?: string | null;
  presenterVoice?: string | null;
  dualHost?: boolean;
  hostTwoName?: string | null;
  hostTwoVoice?: string | null;
  sponsorName?: string | null;
  trackTitle?: string | null;
  artistName?: string | null;
  artistCity?: string | null;
  genre?: string | null;
  availableTracks?: Array<{ id: number; title: string; artistName: string; genre?: string | null }>;
  topicTitle?: string | null;
  topicBrief?: string | null;
  listenerName: string;
  listenerCity?: string | null;
  listenerMessage: string;
  intent: ListenerInteractionIntent;
  catTimeStr?: string | null;
  catDaypart?: string | null;
  catWindowLabel?: string | null;
  history?: Array<{ speaker: 'listener' | 'presenter'; text: string }>;
}): Promise<{
  spokenText: string;
  actionNote: string | null;
  suggestedTrackId: number | null;
  presenterName: string;
  presenterVoice: string;
  audioBase64: string;
}> {
  const ai = getAiClient();
  const persona = pickPresenterPersona(params.presenterVoice || params.presenterName);
  const coHost = params.dualHost ? pickPresenterPersona(params.hostTwoVoice || params.hostTwoName || 'Kore', 'cohost') : null;
  const hostOneLabel = params.presenterName?.trim() || persona.name;
  const hostTwoLabel = coHost ? params.hostTwoName?.trim() || coHost.name : null;

  const h1Short = hostOneLabel.split(/\s+/)[0] || 'Host1';
  const rawH2Short = (hostTwoLabel || 'Chipo').split(/\s+/)[0] || 'Host2';
  const h2Short = rawH2Short.toLowerCase() === h1Short.toLowerCase() ? `${rawH2Short}2` : rawH2Short;

  const recentHistory = (params.history || [])
    .slice(-6)
    .map((h) => `${h.speaker === 'listener' ? params.listenerName : hostOneLabel}: ${h.text}`)
    .join('\n');

  const catalogLines =
    params.channelFormat === 'music_mix' && (params.availableTracks || []).length > 0
      ? (params.availableTracks || [])
          .slice(0, 20)
          .map((t) => `- ID ${t.id}: "${t.title}" by ${t.artistName}${t.genre ? ` (${t.genre})` : ''}`)
          .join('\n')
      : '';

  const showContext =
    params.channelFormat === 'podcast_talk'
      ? `Show Mode: Podcast Talk on "${params.channelName}" (${params.channelCategory})
Current Topic: "${params.topicTitle || params.channelName}"
Topic Brief: ${params.topicBrief || 'Live Zambian listener discussion'}`
      : `Show Mode: Live Music Mix on "${params.channelName}"
Currently Playing: "${params.trackTitle || 'Zed Sunset Groove'}" by ${params.artistName || 'Zambian Collective'} (${params.artistCity || 'Lusaka'}, ${params.genre || 'Zed Afro-Pop'})
Available Approved Tracks for Listener Requests:
${catalogLines || '(No additional tracks listed)'}`;

  const speakerDirective =
    params.dualHost && coHost
      ? `Write a lively, warm 2-to-4-line natural two-host exchange between "${h1Short}:" and "${h2Short}:" reacting directly to listener ${params.listenerName}${
          params.listenerCity ? ` in ${params.listenerCity}` : ''
        }. Use natural spoken cues like "|yeah|" or "<breath>".`
      : `Speak directly on air as ${hostOneLabel} (${persona.tagline}), including one natural <breath> pause.`;

  const intentDirective =
    params.intent === 'shoutout'
      ? `The listener sent a live ON-AIR SHOUT-OUT. Read their message with warmth and big Zambian FM radio energy, hype ${params.listenerName} by name, and celebrate their dedication.`
      : params.intent === 'song_request'
      ? `The listener is asking for a song, genre, or vibe change. If any track in Available Approved Tracks fits their request, set suggestedTrackId to that exact numeric ID and announce you are queuing it next! If none matches, acknowledge warmly and set suggestedTrackId to null.`
      : params.intent === 'question'
      ? `The listener asked a direct question about the show, song, artist, or topic. Answer them clearly, warmly, and insightfully on air, inviting them to keep chatting.`
      : params.intent === 'vibe_check'
      ? `Respond to the listener's vibe check energetically and ask them a quick fun follow-up back!`
      : `Reply conversationally and warmly to the listener right on air, addressing ${params.listenerName} by name and keeping the studio dialogue alive.`;

  const catTimeDirective = params.catTimeStr
    ? `Synchronized Lusaka CAT Time (UTC+2): ${params.catTimeStr}${params.catDaypart ? ` (${params.catDaypart})` : ''}${params.catWindowLabel ? ` · Channel Slot ${params.catWindowLabel}` : ''}. Match ${params.catTimeStr} accurately in any greeting or time shout!`
    : '';

  const prompt = `You are live on Zoin Radio${params.sponsorName ? ` (powered by ${params.sponsorName})` : ''}.
${catTimeDirective}
${showContext}
${speakerDirective}
${intentDirective}

Recent Listener Interaction:
${recentHistory || '(First live message from this listener)'}

New Live Message from ${params.listenerName}${params.listenerCity ? ` (${params.listenerCity})` : ''}:
"${params.listenerMessage}"

Guidelines:
- Keep spokenText concise and punchy (45-85 words) so it feels immediate and conversational on live radio.
- Always address "${params.listenerName}" naturally by name${params.catTimeStr ? ` and honor the live CAT time (${params.catTimeStr})` : ''}.
- Never invent fake facts about unrelated topics; stay grounded in the current track/topic or general Zambian music & community warmth.
- Only set suggestedTrackId to a numeric ID from Available Approved Tracks if on Music Mix and a track genuinely fits a request; otherwise set null.
Return JSON with: spokenText, actionNote (short 2-5 word studio note), suggestedTrackId (integer or null).`;

  const resp = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          spokenText: { type: Type.STRING },
          actionNote: { type: Type.STRING, nullable: true },
          suggestedTrackId: { type: Type.INTEGER, nullable: true },
        },
        required: ['spokenText'],
      },
    },
  });

  const parsed = JSON.parse((resp.text || '{}').trim()) as {
    spokenText?: string;
    actionNote?: string | null;
    suggestedTrackId?: number | null;
  };

  const spokenText = (parsed.spokenText || '').trim();
  if (!spokenText) {
    throw new Error('Live AI presenter did not return a spoken response.');
  }

  const validTrackIds = new Set((params.availableTracks || []).map((t) => t.id));
  const suggestedTrackId =
    typeof parsed.suggestedTrackId === 'number' && validTrackIds.has(parsed.suggestedTrackId)
      ? parsed.suggestedTrackId
      : null;

  const audioBase64 = await synthesizeNaturalPresenterVoice(spokenText, {
    dualHost: Boolean(params.dualHost && coHost),
    voiceName: persona.voice,
    mood: `${params.channelName} live listener interaction`,
    hostOneName: hostOneLabel,
    hostOneVoice: persona.voice,
    hostTwoName: hostTwoLabel || undefined,
    hostTwoVoice: coHost?.voice,
  });

  if (!audioBase64) {
    throw new Error('Failed to synthesize live AI presenter voice response.');
  }

  const displayHosts =
    params.dualHost && coHost
      ? `${hostOneLabel} & ${hostTwoLabel || coHost.name}`
      : `${hostOneLabel} (AI)`;

  return {
    spokenText,
    actionNote: parsed.actionNote?.trim() || null,
    suggestedTrackId,
    presenterName: displayHosts,
    presenterVoice: persona.voice,
    audioBase64,
  };
}

function isPrivateOrBlockedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    return lower === '::1' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80');
  }
  return true;
}

async function isSafePublicHttpsUrl(rawUrl: string): Promise<URL | null> {
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'https:') return null;
    const host = u.hostname.toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return null;
    if (net.isIP(host)) {
      return isPrivateOrBlockedIp(host) ? null : u;
    }
    const resolved = await dns.lookup(host, { all: true }).catch(() => []);
    if (!resolved.length || resolved.some((r) => isPrivateOrBlockedIp(r.address))) {
      return null;
    }
    return u;
  } catch {
    return null;
  }
}

export async function verifyReachableImageUrl(candidateUrl: string): Promise<string | null> {
  const safeUrl = await isSafePublicHttpsUrl(candidateUrl);
  if (!safeUrl) return null;
  try {
    const res = await fetch(safeUrl.toString(), {
      method: 'GET',
      headers: {
        Range: 'bytes=0-2048',
        'User-Agent': 'Mozilla/5.0 (compatible; ZoinCoverBot/1.0)',
        Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8',
      },
      signal: AbortSignal.timeout(5000),
      redirect: 'follow',
    });
    if (!res.ok) return null;
    const finalSafe = await isSafePublicHttpsUrl(res.url || safeUrl.toString());
    if (!finalSafe) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase().split(';')[0].trim();
    if (!ct.startsWith('image/') || ct === 'image/svg+xml') return null;
    return finalSafe.toString();
  } catch {
    return null;
  }
}

async function extractOgImageFromPageUrl(pageUrl: string): Promise<string | null> {
  const safeUrl = await isSafePublicHttpsUrl(pageUrl);
  if (!safeUrl) return null;
  try {
    const res = await fetch(safeUrl.toString(), {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; ZoinCoverBot/1.0)',
        Accept: 'text/html,application/xhtml+xml;q=0.9,image/*;q=0.8',
      },
      signal: AbortSignal.timeout(4500),
      redirect: 'follow',
    });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct.startsWith('image/') && !ct.includes('svg')) {
      return (await isSafePublicHttpsUrl(res.url || safeUrl.toString()))?.toString() || null;
    }
    if (!ct.includes('html')) return null;
    const html = (await res.text()).slice(0, 65536);
    const metaMatch =
      /<meta[^>]+(?:property|name)=["'](?:og:image|og:image:secure_url|twitter:image)["'][^>]+content=["']([^"']+)["']/i.exec(
        html
      ) ||
      /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|og:image:secure_url|twitter:image)["']/i.exec(
        html
      );
    if (!metaMatch?.[1]) return null;
    const resolvedImg = new URL(metaMatch[1].replace(/&amp;/g, '&'), res.url || safeUrl.toString()).toString();
    return await verifyReachableImageUrl(resolvedImg);
  } catch {
    return null;
  }
}

function tokenOverlapCount(a: string, b: string): number {
  const tokensA = new Set(
    a
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3)
  );
  const tokensB = b
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3);
  let hits = 0;
  for (const t of tokensB) {
    if (tokensA.has(t)) hits += 1;
  }
  return hits;
}

async function searchMusicCatalogArtworkUrl(params: {
  trackTitle: string;
  artistName: string;
  genre?: string | null;
  customQuery?: string | null;
}): Promise<{ url: string; sourceTitle: string; sourceUri: string } | null> {
  const queries = [
    params.customQuery?.trim(),
    `${params.artistName} ${params.trackTitle}`.trim(),
    params.artistName.trim(),
    `${params.trackTitle} ${params.genre || ''}`.trim(),
  ].filter((q): q is string => Boolean(q && q.length >= 2));

  // 1. iTunes Search API (official high-res 600x600 artwork CDN)
  for (const q of queries.slice(0, 3)) {
    try {
      const apiUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&limit=6`;
      const res = await fetch(apiUrl, { signal: AbortSignal.timeout(4500) });
      if (res.ok) {
        const json = (await res.json()) as {
          results?: Array<{ artistName?: string; trackName?: string; artworkUrl100?: string; trackViewUrl?: string }>;
        };
        for (const item of json.results || []) {
          if (!item.artworkUrl100) continue;
          const itemArtist = (item.artistName || '').trim().toLowerCase();
          const targetArtist = params.artistName.trim().toLowerCase();
          const exactArtist = Boolean(targetArtist) && itemArtist === targetArtist;
          const matchesArtist = tokenOverlapCount(item.artistName || '', params.artistName) > 0;
          const matchesTitle = tokenOverlapCount(item.trackName || '', params.trackTitle) > 0;
          const matchesCustom = params.customQuery
            ? tokenOverlapCount(`${item.artistName || ''} ${item.trackName || ''}`, params.customQuery) >= 2
            : false;
          if (!(matchesArtist && matchesTitle) && !exactArtist && !matchesCustom) continue;
          const hiRes = item.artworkUrl100.replace('100x100bb', '600x600bb');
          const verified = await verifyReachableImageUrl(hiRes);
          if (verified) {
            return {
              url: verified,
              sourceTitle: `${item.trackName || params.trackTitle} — ${item.artistName || params.artistName} (Apple Music)`,
              sourceUri: item.trackViewUrl || verified,
            };
          }
        }
      }
    } catch {
      // try next source
    }
  }

  // 2. Deezer Public Search API (cover_xl / cover_big CDN)
  for (const q of queries.slice(0, 2)) {
    try {
      const apiUrl = `https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=6`;
      const res = await fetch(apiUrl, { signal: AbortSignal.timeout(4500) });
      if (res.ok) {
        const json = (await res.json()) as {
          data?: Array<{
            title?: string;
            link?: string;
            artist?: { name?: string; picture_xl?: string };
            album?: { cover_xl?: string; cover_big?: string };
          }>;
        };
        for (const item of json.data || []) {
          const itemArtist = (item.artist?.name || '').trim().toLowerCase();
          const targetArtist = params.artistName.trim().toLowerCase();
          const exactArtist = Boolean(targetArtist) && itemArtist === targetArtist;
          const matchesArtist = tokenOverlapCount(item.artist?.name || '', params.artistName) > 0;
          const matchesTitle = tokenOverlapCount(item.title || '', params.trackTitle) > 0;
          if (!(matchesArtist && matchesTitle) && !exactArtist) continue;
          const cand = item.album?.cover_xl || item.album?.cover_big || item.artist?.picture_xl;
          if (!cand) continue;
          const verified = await verifyReachableImageUrl(cand);
          if (verified) {
            return {
              url: verified,
              sourceTitle: `${item.title || params.trackTitle} — ${item.artist?.name || params.artistName} (Deezer)`,
              sourceUri: item.link || verified,
            };
          }
        }
      }
    } catch {
      // try next source
    }
  }

  return null;
}

async function searchWikimediaImageUrl(query: string): Promise<{ url: string; sourceTitle: string; sourceUri: string } | null> {
  try {
    const apiUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
      query
    )}&gsrlimit=6&prop=imageinfo&iiprop=url|mime&iiurlwidth=800&format=json`;
    const res = await fetch(apiUrl, {
      headers: { 'User-Agent': 'ZoinCoverBot/1.0 (https://zoin.app)' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            imageinfo?: Array<{ url?: string; thumburl?: string; mime?: string; descriptionurl?: string }>;
          }
        >;
      };
    };
    const pages = Object.values(json.query?.pages || {});
    for (const page of pages) {
      const info = page.imageinfo?.[0];
      if (!info) continue;
      if (info.mime && !['image/jpeg', 'image/png', 'image/webp'].includes(info.mime.toLowerCase())) continue;
      const cand = info.thumburl || info.url;
      if (!cand) continue;
      const verified = await verifyReachableImageUrl(cand);
      if (verified) {
        return {
          url: verified,
          sourceTitle: (page.title || query).replace(/^File:/i, ''),
          sourceUri: info.descriptionurl || verified,
        };
      }
    }
  } catch {
    // ignore
  }
  return null;
}

async function searchOpenverseImageUrl(query: string): Promise<{ url: string; sourceTitle: string; sourceUri: string } | null> {
  try {
    const apiUrl = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&page_size=6`;
    const res = await fetch(apiUrl, {
      headers: { 'User-Agent': 'ZoinCoverBot/1.0 (https://zoin.app)' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      results?: Array<{ url?: string; thumbnail?: string; title?: string; foreign_landing_url?: string }>;
    };
    for (const item of json.results || []) {
      const cand = item.thumbnail || item.url;
      if (!cand) continue;
      const verified = await verifyReachableImageUrl(cand);
      if (verified) {
        return {
          url: verified,
          sourceTitle: item.title || query,
          sourceUri: item.foreign_landing_url || verified,
        };
      }
    }
  } catch {
    // ignore
  }
  return null;
}

function buildVisualSearchQueries(params: {
  trackTitle: string;
  artistName: string;
  genre?: string | null;
  city?: string | null;
  searchQuery?: string | null;
}): string[] {
  const titleWords = params.trackTitle
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  const twoWordPhrase = titleWords.slice(0, 2).join(' ');
  const raw = [
    params.searchQuery?.trim(),
    `${params.trackTitle} ${params.artistName}`.trim(),
    `${params.trackTitle} ${params.city || ''}`.trim(),
    twoWordPhrase && params.city ? `${twoWordPhrase} ${params.city}`.trim() : undefined,
    params.trackTitle.trim(),
    twoWordPhrase || undefined,
    `${params.city || 'Lusaka'} ${params.genre || 'music'}`.trim(),
    `${params.city || 'Zambia'} sunset`.trim(),
  ].filter((q): q is string => Boolean(q && q.trim().length >= 3));
  return Array.from(new Set(raw));
}

export async function findOrGenerateAlbumCoverWithGemini(params: {
  trackTitle: string;
  artistName: string;
  genre?: string | null;
  city?: string | null;
  searchQuery?: string | null;
  forceGenerate?: boolean;
}): Promise<{
  coverUrl: string;
  sourceType: 'web_url' | 'ai_generated';
  researchNote: string;
  sources: Array<{ title: string; uri: string }>;
}> {
  const ai = getAiClient();
  const sources: Array<{ title: string; uri: string }> = [];
  const seenSourceUris = new Set<string>();
  const addSource = (title: string, uri: string) => {
    if (uri && !seenSourceUris.has(uri)) {
      seenSourceUris.add(uri);
      sources.push({ title: title || uri, uri });
    }
  };

  let researchNote = `${params.trackTitle} by ${params.artistName}`;

  if (!params.forceGenerate) {
    // PRIORITY 1A: Search official music artwork APIs (iTunes / Deezer) for exact song/artist cover URLs
    const catalogMatch = await searchMusicCatalogArtworkUrl({
      trackTitle: params.trackTitle,
      artistName: params.artistName,
      genre: params.genre,
      customQuery: params.searchQuery,
    });
    if (catalogMatch) {
      addSource(catalogMatch.sourceTitle, catalogMatch.sourceUri);
      return {
        coverUrl: catalogMatch.url,
        sourceType: 'web_url',
        researchNote: `Matched related online cover artwork from ${catalogMatch.sourceTitle}`,
        sources: sources.slice(0, 4),
      };
    }

    // PRIORITY 1B: Search the web with Gemini Google Search grounding to find direct HTTPS image URLs or pages with og:image
    try {
      const searchPrompt = params.searchQuery
        ? `Search the web for direct public HTTPS image URLs (ending in .jpg, .jpeg, .png, .webp or from Wikimedia/Unsplash/Pexels/Spotify/YouTube/music pages) closely related to: "${params.searchQuery}" (for track "${params.trackTitle}" by ${params.artistName}). List up to 5 candidate image URLs and summarize the visual subject concisely.`
        : `Search online for album artwork, artist photography, or related editorial photography URLs for the song "${params.trackTitle}" by "${params.artistName}" (genre: ${
            params.genre || 'African contemporary music'
          }, city: ${params.city || 'Lusaka, Zambia'}). Return any real HTTPS image URLs found online alongside a short visual description.`;

      const researchResp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: searchPrompt,
        config: { tools: [{ googleSearch: {} }] },
      });

      researchNote = (researchResp.text || researchNote).trim();
      const chunks = researchResp.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const candidateWebPages: string[] = [];
      for (const c of chunks) {
        const uri = (c as { web?: { uri?: string; title?: string } })?.web?.uri;
        const title = (c as { web?: { uri?: string; title?: string } })?.web?.title;
        if (uri) {
          addSource(title || uri, uri);
          candidateWebPages.push(uri);
        }
      }

      // Extract any direct HTTPS URLs mentioned in grounded search response text
      const textUrls = Array.from(new Set(researchNote.match(/https:\/\/[^\s)"'<>]+/g) || []));
      for (const candidateUrl of textUrls.slice(0, 8)) {
        const cleaned = candidateUrl.replace(/[.,;:!?]+$/, '');
        const verified = await verifyReachableImageUrl(cleaned);
        if (verified) {
          addSource('Web Image Search Match', verified);
          return {
            coverUrl: verified,
            sourceType: 'web_url',
            researchNote: `Found verified online image URL for "${params.trackTitle}"`,
            sources: sources.slice(0, 4),
          };
        }
      }

      // Inspect og:image / cover image on top grounded web pages returned by Google Search
      for (const pageUrl of candidateWebPages.slice(0, 4)) {
        const ogImg = await extractOgImageFromPageUrl(pageUrl);
        if (ogImg) {
          addSource('Web Page Cover Match', pageUrl);
          return {
            coverUrl: ogImg,
            sourceType: 'web_url',
            researchNote: `Extracted verified cover image URL from online search result`,
            sources: sources.slice(0, 4),
          };
        }
      }
    } catch {
      // Fall through cleanly to Wikimedia Commons & Openverse online image search
    }

    // PRIORITY 1C: Search Wikimedia Commons & Openverse for verified HTTPS photography/artwork URLs
    const visualQueries = buildVisualSearchQueries(params);
    for (const q of visualQueries) {
      const wikiMatch = await searchWikimediaImageUrl(q);
      if (wikiMatch) {
        addSource(wikiMatch.sourceTitle, wikiMatch.sourceUri);
        return {
          coverUrl: wikiMatch.url,
          sourceType: 'web_url',
          researchNote: `Matched verified online image from Wikimedia Commons (${wikiMatch.sourceTitle})`,
          sources: sources.slice(0, 4),
        };
      }
    }

    for (const q of visualQueries.slice(0, 4)) {
      const ovMatch = await searchOpenverseImageUrl(q);
      if (ovMatch) {
        addSource(ovMatch.sourceTitle, ovMatch.sourceUri);
        return {
          coverUrl: ovMatch.url,
          sourceType: 'web_url',
          researchNote: `Matched verified online image from Openverse (${ovMatch.sourceTitle})`,
          sources: sources.slice(0, 4),
        };
      }
    }
  }

  // PRIORITY 2 (Fallback only if no verified online image URL was found): Generate album cover via Gemini Image model
  const promptResp = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Convert this music cover research into a rich 3:4 vertical album cover art generation prompt for "${params.trackTitle}" by ${params.artistName}:
${researchNote}
Use moody deep charcoal/purple with warm amber/emerald highlights matching a music player dark theme. STRICTLY NO text, letters, logos, or watermarks inside the artwork.`,
  });

  const artPrompt = (
    promptResp.text ||
    `Editorial album cover art inspired by ${params.trackTitle} by ${params.artistName}, warm sunset amber and deep indigo studio atmosphere, no text`
  ).trim();

  const imgResp = await ai.models.generateContent({
    model: 'gemini-3.1-flash-lite-image',
    contents: { parts: [{ text: artPrompt }] },
    config: { imageConfig: { aspectRatio: '3:4' } },
  });

  let savedCoverUrl: string | null = null;
  for (const part of imgResp.candidates?.[0]?.content?.parts || []) {
    if (part.inlineData?.data) {
      const mime = part.inlineData.mimeType || 'image/png';
      const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : 'png';
      const dir = path.resolve(process.cwd(), 'public', 'uploads', 'covers');
      fs.mkdirSync(dir, { recursive: true });
      const filename = `cover_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
      fs.writeFileSync(path.join(dir, filename), Buffer.from(part.inlineData.data, 'base64'));
      savedCoverUrl = `/uploads/covers/${filename}`;
      break;
    }
  }

  if (!savedCoverUrl) {
    throw new Error('Gemini image model did not return album cover artwork');
  }

  return {
    coverUrl: savedCoverUrl,
    sourceType: 'ai_generated',
    researchNote: researchNote.slice(0, 200),
    sources: sources.slice(0, 4),
  };
}

export interface GeneratedAdvertDraft {
  brandName: string;
  title: string;
  body: string;
  suggestedCode: string;
  imageUrl: string;
  galleryImageUrls: string[];
  matchedGenres: string[];
  musicCorrelationNote: string;
  voiceoverScript?: string;
  imageFitSummary?: string;
  imagePrompt: string;
  sourceUrls: Array<{ title: string; uri: string }>;
}

async function loadImageAsInlineDataPart(
  rawUrl: string
): Promise<{ inlineData: { mimeType: string; data: string } } | null> {
  const clean = (rawUrl || '').trim();
  if (!clean) return null;

  if (clean.startsWith('data:image/')) {
    const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/s.exec(clean);
    if (!match) return null;
    const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
    return { inlineData: { mimeType, data: match[2] } };
  }

  const inferMime = (filePath: string) => {
    const ext = path.extname(filePath).toLowerCase();
    if (ext === '.png') return 'image/png';
    if (ext === '.webp') return 'image/webp';
    return 'image/jpeg';
  };

  if (clean.startsWith('/uploads/')) {
    const uploadsRoot = path.resolve(process.env.ZOIN_UPLOADS_DIR?.trim() || path.join(process.cwd(), 'public', 'uploads'));
    const rel = clean.slice('/uploads/'.length).replace(/^\/+/, '');
    const resolved = path.resolve(uploadsRoot, rel);
    const relative = path.relative(uploadsRoot, resolved);
    if (relative.startsWith('..') || path.isAbsolute(relative)) return null;
    if (!fs.existsSync(resolved)) return null;
    const stat = fs.statSync(resolved);
    if (!stat.isFile() || stat.size > 6 * 1024 * 1024) return null;
    return {
      inlineData: {
        mimeType: inferMime(resolved),
        data: fs.readFileSync(resolved).toString('base64'),
      },
    };
  }

  if (clean.startsWith('/src/assets/') || clean.startsWith('/assets/')) {
    const roots = [path.resolve(process.cwd(), 'src', 'assets'), path.resolve(process.cwd(), 'public', 'assets')];
    const rel = clean.startsWith('/src/assets/') ? clean.slice('/src/assets/'.length) : clean.slice('/assets/'.length);
    for (const root of roots) {
      const resolved = path.resolve(root, rel.replace(/^\/+/, ''));
      const relative = path.relative(root, resolved);
      if (!relative.startsWith('..') && !path.isAbsolute(relative) && fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        return {
          inlineData: {
            mimeType: inferMime(resolved),
            data: fs.readFileSync(resolved).toString('base64'),
          },
        };
      }
    }
    return null;
  }

  if (clean.startsWith('https://')) {
    try {
      const safe = await isSafePublicHttpsUrl(clean);
      if (!safe) return null;
      const res = await fetch(safe.toString(), { signal: AbortSignal.timeout(5000), redirect: 'follow' });
      if (!res.ok) return null;
      const ctype = (res.headers.get('content-type') || 'image/jpeg').split(';')[0].trim().toLowerCase();
      if (!ctype.startsWith('image/')) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      if (!buf.length || buf.length > 6 * 1024 * 1024) return null;
      return {
        inlineData: {
          mimeType: ctype === 'image/jpg' ? 'image/jpeg' : ctype,
          data: buf.toString('base64'),
        },
      };
    } catch {
      return null;
    }
  }

  return null;
}

const modelCooldownUntil = new Map<string, number>();
let googleSearchCooldownUntil = 0;

function isTransientGeminiError(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  const msg = err instanceof Error ? err.message : String(err || '');
  return (
    status === 429 ||
    status === 503 ||
    status === 500 ||
    status === 404 ||
    status === 408 ||
    /429|503|504|RESOURCE_EXHAUSTED|UNAVAILABLE|high demand|NOT_FOUND|timed out|AbortError/i.test(msg)
  );
}

async function runWithTimeout<T>(fn: (signal: AbortSignal) => Promise<T>, timeoutMs: number, label: string): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      fn(controller.signal),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error(`${label} timed out after ${timeoutMs}ms`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function generateContentWithModelFallback(
  ai: GoogleGenAI,
  buildParams: (model: string) => Parameters<typeof ai.models.generateContent>[0],
  models: string[] = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
  options?: { timeoutMs?: number; cooldownMs?: number; retryTransientPasses?: number }
) {
  const timeoutMs = options?.timeoutMs ?? 8_000;
  const cooldownMs = options?.cooldownMs ?? 3 * 60_000;
  const maxPasses = Math.max(1, (options?.retryTransientPasses ?? 1) + 1);
  const now = Date.now();
  const orderedCandidates = [
    ...models.filter((m) => (modelCooldownUntil.get(m) || 0) <= now),
    ...models.filter((m) => (modelCooldownUntil.get(m) || 0) > now),
  ];

  let lastErr: unknown;
  for (let pass = 0; pass < maxPasses; pass += 1) {
    if (pass > 0) {
      await new Promise((r) => setTimeout(r, 1200));
    }
    for (let i = 0; i < orderedCandidates.length; i += 1) {
      const model = orderedCandidates[i];
      try {
        return await runWithTimeout(
          (signal) => {
            const base = buildParams(model);
            return ai.models.generateContent({
              ...base,
              config: {
                ...(base.config || {}),
                abortSignal: signal,
              },
            });
          },
          timeoutMs,
          `Gemini(${model})`
        );
      } catch (err) {
        lastErr = err;
        const transient = isTransientGeminiError(err);
        if (transient && cooldownMs > 0) {
          modelCooldownUntil.set(model, Date.now() + cooldownMs);
        }
        const hasNextInPass = i < orderedCandidates.length - 1;
        const hasNextPass = pass < maxPasses - 1;
        if (transient && (hasNextInPass || hasNextPass)) {
          continue;
        }
        throw err;
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Gemini request failed');
}

function cleanAdvertSearchQuery(rawQuery: string, fallback = 'Zambian retail brand product'): string {
  const cleaned = rawQuery
    .replace(/\b(unbranded|generic|unknown|no brand|untitled|placeholder|n\/a)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const base = cleaned || fallback;
  return base.toLowerCase().includes('zambia') ? base : `${base} Zambia`;
}

function decodeHtmlXmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractXmlItems(xml: string, limit = 6): Array<{ title: string; uri: string; snippet: string }> {
  const out: Array<{ title: string; uri: string; snippet: string }> = [];
  const itemMatches = xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi);
  for (const m of itemMatches) {
    const block = m[1];
    const titleRaw = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(block)?.[1] || '';
    const linkRaw = /<link\b[^>]*>([\s\S]*?)<\/link>/i.exec(block)?.[1] || '';
    const descRaw = /<description\b[^>]*>([\s\S]*?)<\/description>/i.exec(block)?.[1] || '';
    const title = decodeHtmlXmlEntities(titleRaw);
    const uri = decodeHtmlXmlEntities(linkRaw);
    const snippet = decodeHtmlXmlEntities(descRaw);
    if (title && /^https?:\/\//i.test(uri)) {
      out.push({ title, uri, snippet });
      if (out.length >= limit) break;
    }
  }
  return out;
}

async function searchLiveWebSources(
  queries: string[]
): Promise<{ factsText: string; sources: Array<{ title: string; uri: string }> }> {
  const cleanQueries = Array.from(new Set(queries.map((q) => q.trim()).filter(Boolean))).slice(0, 2);
  if (cleanQueries.length === 0) return { factsText: '', sources: [] };

  const collected: Array<{ title: string; uri: string; snippet: string }> = [];
  const seenUris = new Set<string>();
  const pushResult = (title: string, uri: string, snippet: string) => {
    const cleanUri = (uri || '').trim();
    const cleanTitle = (title || '').trim();
    if (!cleanUri || !cleanTitle || seenUris.has(cleanUri)) return;
    seenUris.add(cleanUri);
    collected.push({ title: cleanTitle, uri: cleanUri, snippet: snippet.trim() });
  };

  await Promise.all(
    cleanQueries.flatMap((q) => [
      // Bing web search RSS
      (async () => {
        try {
          const url = `https://www.bing.com/search?q=${encodeURIComponent(q)}&format=rss&cc=ZM&setlang=en`;
          const res = await fetch(url, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (compatible; ZoinRadioResearch/1.0)',
              'Accept-Language': 'en-ZM,en;q=0.9',
            },
            signal: AbortSignal.timeout(6000),
          });
          if (!res.ok) return;
          const xml = await res.text();
          for (const item of extractXmlItems(xml, 5)) {
            pushResult(item.title, item.uri, item.snippet);
          }
        } catch {
          // ignore network timeout on secondary source
        }
      })(),
      // Google News Zambia RSS
      (async () => {
        try {
          const url = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-ZM&gl=ZM&ceid=ZM:en`;
          const res = await fetch(url, {
            headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ZoinRadioResearch/1.0)' },
            signal: AbortSignal.timeout(6000),
          });
          if (!res.ok) return;
          const xml = await res.text();
          for (const item of extractXmlItems(xml, 4)) {
            pushResult(item.title, item.uri, item.snippet);
          }
        } catch {
          // ignore
        }
      })(),
      // Wikipedia API summary matches
      (async () => {
        try {
          const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
            q
          )}&srlimit=3&format=json`;
          const res = await fetch(url, {
            headers: { 'User-Agent': 'ZoinRadioResearch/1.0 (https://zoin.zm)' },
            signal: AbortSignal.timeout(5000),
          });
          if (!res.ok) return;
          const data = (await res.json()) as {
            query?: { search?: Array<{ title: string; snippet: string }> };
          };
          for (const hit of data.query?.search || []) {
            const wikiUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(hit.title.replace(/\s+/g, '_'))}`;
            pushResult(hit.title, wikiUrl, decodeHtmlXmlEntities(hit.snippet || ''));
          }
        } catch {
          // ignore
        }
      })(),
    ])
  );

  const factsText = collected
    .slice(0, 8)
    .map((c, idx) => `[${idx + 1}] ${c.title}: ${c.snippet || c.uri} (${c.uri})`)
    .join('\n');

  return {
    factsText,
    sources: collected.slice(0, 6).map((c) => ({ title: c.title, uri: c.uri })),
  };
}

export async function generateRadioAdvertWithGemini(params: {
  topic?: string;
  brandName?: string;
  claimCode?: string;
  imageUrls?: string[];
  targetGenres?: string[];
}): Promise<GeneratedAdvertDraft> {
  const ai = getAiClient();

  const uploadedUrls = Array.from(
    new Set((params.imageUrls || []).map((u) => (u || '').trim()).filter(Boolean))
  ).slice(0, 8);
  const loadedParts = await Promise.all(uploadedUrls.slice(0, 6).map((u) => loadImageAsInlineDataPart(u)));
  const imageParts = loadedParts.filter((p): p is { inlineData: { mimeType: string; data: string } } => Boolean(p));

  const genreHint =
    params.targetGenres && params.targetGenres.length > 0
      ? `Target listener music genres preferred by admin: ${params.targetGenres.join(', ')}.`
      : '';

  // Step 1: Visually inspect uploaded brand images to detect exact brand, product, packaging, and web search queries
  let detectedBrand = (params.brandName || '').trim();
  let detectedProduct = (params.topic || '').trim();
  let visualSummary = '';
  let extractedQueries: string[] = [];

  if (imageParts.length > 0) {
    const visionResp = await generateContentWithModelFallback(
      ai,
      (model) => ({
        model,
        contents: {
          parts: [
            ...imageParts,
            {
              text: `You are analyzing ${imageParts.length} brand/product photo(s) uploaded by a Zoin Radio admin in Zambia.
${params.brandName ? `Brand hint from admin: "${params.brandName}".` : ''}
${params.topic ? `Campaign note from admin: "${params.topic}".` : ''}
${genreHint}

Inspect every visible logo, text label, packaging, item, color scheme, setting, and lifestyle audience in the image(s). Return strict JSON with:
- detectedBrand: best brand or company name seen (or inferred cleanly if unbranded product)
- detectedProduct: specific product/service/offer visible in the photos
- visualSummary: 2 crisp sentences describing what is literally shown in the images and its target lifestyle vibe
- searchQueries: 2 targeted Google/Bing web search queries (include "Zambia" when relevant) to look up verified product specs, brand benefits, pricing/offers, or campaign hooks matching these photos
- suggestedGenres: 1 to 3 matching music genres chosen ONLY from [${CANONICAL_MUSIC_GENRES.join(', ')}]`,
            },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detectedBrand: { type: Type.STRING },
              detectedProduct: { type: Type.STRING },
              visualSummary: { type: Type.STRING },
              searchQueries: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              suggestedGenres: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['detectedBrand', 'detectedProduct', 'visualSummary', 'searchQueries', 'suggestedGenres'],
          },
        },
      }),
      ['gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-4-neon'],
      { timeoutMs: 30_000, cooldownMs: 60_000 }
    );

    try {
      const visionJson = JSON.parse((visionResp.text || '{}').trim()) as {
        detectedBrand?: string;
        detectedProduct?: string;
        visualSummary?: string;
        searchQueries?: string[];
      };
      if (!detectedBrand && visionJson.detectedBrand?.trim()) detectedBrand = visionJson.detectedBrand.trim();
      if (!detectedProduct && visionJson.detectedProduct?.trim()) detectedProduct = visionJson.detectedProduct.trim();
      if (visionJson.visualSummary?.trim()) visualSummary = visionJson.visualSummary.trim();
      if (Array.isArray(visionJson.searchQueries)) {
        extractedQueries = visionJson.searchQueries.map((q) => q.trim()).filter(Boolean).slice(0, 3);
      }
    } catch {
      visualSummary = (visionResp.text || '').trim().slice(0, 400);
    }
  }

  const primarySearchQuery = cleanAdvertSearchQuery(
    [detectedBrand, detectedProduct].filter(Boolean).join(' ').trim() ||
      params.topic?.trim() ||
      params.brandName?.trim() ||
      'Zambian retail brand promotion'
  );
  const allSearchQueries = Array.from(
    new Set([
      ...extractedQueries.map((q) => cleanAdvertSearchQuery(q, primarySearchQuery)),
      primarySearchQuery,
    ])
  ).slice(0, 3);

  // Step 2: Search online — run Gemini Google Search grounding AND live HTTP web search (Bing/Google News/Wikipedia)
  const sourceUrls: Array<{ title: string; uri: string }> = [];
  const seenUris = new Set<string>();
  const addSource = (title: string, uri: string) => {
    const clean = (uri || '').trim();
    if (!clean || seenUris.has(clean)) return;
    seenUris.add(clean);
    sourceUrls.push({ title: (title || clean).trim(), uri: clean });
  };

  let geminiGroundedFacts = '';
  const searchPrompt =
    imageParts.length > 0
      ? `Research online via Google Search about "${allSearchQueries[0]}" matching these brand visuals: ${visualSummary || primarySearchQuery}. Summarize real product benefits, brand positioning, pricing/value highlights in Zambia, and campaign slogans that suit the visual vibe.`
      : `Research online via Google Search current products, promotions, retail highlights, and brand positioning in Zambia for: "${primarySearchQuery}". Summarize key verifiable selling points and consumer appeal.`;

  const runGeminiGrounding =
    googleSearchCooldownUntil <= Date.now()
      ? generateContentWithModelFallback(
          ai,
          (model) => ({
            model,
            contents: imageParts.length > 0 ? { parts: [...imageParts.slice(0, 3), { text: searchPrompt }] } : searchPrompt,
            config: {
              tools: [{ googleSearch: {} }],
            },
          }),
          ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
          { timeoutMs: 5000, cooldownMs: 0, retryTransientPasses: 0 }
        ).catch(() => {
          googleSearchCooldownUntil = Date.now() + 3 * 60_000;
          return null;
        })
      : Promise.resolve(null);

  const [geminiSearchOutcome, liveWebOutcome] = await Promise.all([
    runGeminiGrounding,
    searchLiveWebSources(allSearchQueries),
  ]);

  if (geminiSearchOutcome) {
    geminiGroundedFacts = (geminiSearchOutcome.text || '').trim();
    const chunks = geminiSearchOutcome.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    for (const c of chunks) {
      const uri = (c as { web?: { uri?: string; title?: string } })?.web?.uri;
      const title = (c as { web?: { uri?: string; title?: string } })?.web?.title;
      if (uri) addSource(title || uri, uri);
    }
  }

  for (const s of liveWebOutcome.sources) {
    addSource(s.title, s.uri);
  }

  const combinedResearchParts = [
    visualSummary ? `Visual Image Analysis:\n${visualSummary}` : '',
    geminiGroundedFacts ? `Online Search Grounding Summary:\n${geminiGroundedFacts}` : '',
    liveWebOutcome.factsText ? `Live Web Search Results:\n${liveWebOutcome.factsText}` : '',
  ].filter(Boolean);

  const researchSummary =
    combinedResearchParts.join('\n\n') || `Brand promotion for ${primarySearchQuery} in Zambia.`;

  // Step 3: Structure crisp advert copy, brand image fit, and music-correlation metadata
  const structuredPrompt = `Based on the uploaded brand images and live online research below for Zoin Radio in Zambia:
${researchSummary}

${params.topic ? `Requested topic/brief: ${params.topic}` : ''}
${params.brandName ? `Brand override: ${params.brandName}` : detectedBrand ? `Detected brand: ${detectedBrand}` : ''}
${params.claimCode ? `Promo code override: ${params.claimCode}` : ''}
${genreHint}
Allowed Zoin Radio Music Genres: ${CANONICAL_MUSIC_GENRES.join(', ')}

Produce JSON for an interactive radio player brand advert that correlates naturally with playing music:
- brandName: clean brand name
- title: punchy 3-7 word advert headline tailored directly to the uploaded brand images and online content
- body: concise 1-2 sentence promo copy mentioning real benefits found online and matching what is shown in the images
- suggestedCode: crisp uppercase promo code 6-10 alphanumeric characters (use override if given)
- matchedGenres: array of 1 to 3 genres chosen ONLY from [${CANONICAL_MUSIC_GENRES.join(', ')}] that best match the energy and audience of this brand when music plays
- musicCorrelationNote: 1 crisp sentence explaining how this advert correlates with the selected music genres while playing on air
- voiceoverScript: crisp 20-35 word Zambian radio host commercial read linking the brand visuals with the music vibe
- imageFitSummary: 1 short sentence describing how the advert copy & online facts suit the uploaded brand images
- imagePrompt: rich visual commercial photography/poster prompt in warm dark-obsidian & amber-emerald lighting, NO text or words rendered inside the image`;

  const copyResp = await generateContentWithModelFallback(
    ai,
    (model) => ({
      model,
      contents: structuredPrompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            brandName: { type: Type.STRING },
            title: { type: Type.STRING },
            body: { type: Type.STRING },
            suggestedCode: { type: Type.STRING },
            matchedGenres: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            musicCorrelationNote: { type: Type.STRING },
            voiceoverScript: { type: Type.STRING },
            imageFitSummary: { type: Type.STRING },
            imagePrompt: { type: Type.STRING },
          },
          required: ['brandName', 'title', 'body', 'suggestedCode', 'matchedGenres', 'musicCorrelationNote', 'imagePrompt'],
        },
      },
    }),
    ['gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-4-neon'],
    { timeoutMs: 25_000, cooldownMs: 60_000 }
  );

  const structured = JSON.parse((copyResp.text || '{}').trim()) as {
    brandName?: string;
    title?: string;
    body?: string;
    suggestedCode?: string;
    matchedGenres?: string[];
    musicCorrelationNote?: string;
    voiceoverScript?: string;
    imageFitSummary?: string;
    imagePrompt?: string;
  };

  const normalizedGenres = Array.from(
    new Set(
      (structured.matchedGenres && structured.matchedGenres.length > 0
        ? structured.matchedGenres
        : params.targetGenres && params.targetGenres.length > 0
        ? params.targetGenres
        : ['Zed Afro-Pop', 'Zed Beats']
      ).map((g) => normalizeCanonicalGenre(g))
    )
  ).slice(0, 4);

  const imagePrompt = `${
    structured.imagePrompt || `Commercial advertising product poster for ${params.topic || detectedBrand || 'Zambian brand'}`
  }. Vertical portrait composition, moody luxury studio lighting with warm amber and emerald rim accents, ultra-clean commercial photography aesthetic, zero embedded text.`;

  // Step 4: Preserve admin's uploaded brand images if provided; generate AI poster only when none were uploaded
  let primaryImageUrl = uploadedUrls[0] || '';
  let galleryImageUrls = [...uploadedUrls];

  if (!primaryImageUrl) {
    const imgResp = await ai.models.generateContent({
      model: 'gemini-3.1-flash-lite-image',
      contents: {
        parts: [{ text: imagePrompt }],
      },
      config: {
        imageConfig: {
          aspectRatio: '3:4',
        },
      },
    });

    let savedImageUrl: string | null = null;
    for (const part of imgResp.candidates?.[0]?.content?.parts || []) {
      if (part.inlineData?.data) {
        const mime = part.inlineData.mimeType || 'image/png';
        const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : 'png';
        const dir = path.resolve(process.env.ZOIN_UPLOADS_DIR?.trim() || path.join(process.cwd(), 'public', 'uploads'), 'adverts');
        fs.mkdirSync(dir, { recursive: true });
        const filename = `advert_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
        fs.writeFileSync(path.join(dir, filename), Buffer.from(part.inlineData.data, 'base64'));
        savedImageUrl = `/uploads/adverts/${filename}`;
        break;
      }
    }

    if (!savedImageUrl) {
      throw new Error('Gemini image model did not return an advert image');
    }
    primaryImageUrl = savedImageUrl;
    galleryImageUrls = [savedImageUrl];
  }

  const finalBrand = (params.brandName || structured.brandName || detectedBrand || 'Zoin Partner').trim();
  return {
    brandName: finalBrand,
    title: (structured.title || params.topic || `${finalBrand} Radio Feature`).trim(),
    body: (structured.body || visualSummary || researchSummary.slice(0, 160)).trim(),
    suggestedCode: (params.claimCode || structured.suggestedCode || 'ZOINAD26').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 12),
    imageUrl: primaryImageUrl,
    galleryImageUrls,
    matchedGenres: normalizedGenres,
    musicCorrelationNote:
      (structured.musicCorrelationNote || `Correlates with ${normalizedGenres.join(' & ')} sessions live on Zoin Radio.`).trim(),
    voiceoverScript: structured.voiceoverScript?.trim(),
    imageFitSummary: structured.imageFitSummary?.trim() || visualSummary || undefined,
    imagePrompt,
    sourceUrls: sourceUrls.slice(0, 6),
  };
}

export async function generateRadioAdvertsForImagesWithGemini(params: {
  topic?: string;
  brandName?: string;
  claimCode?: string;
  imageUrls?: string[];
  targetGenres?: string[];
}): Promise<GeneratedAdvertDraft[]> {
  const uploadedUrls = Array.from(
    new Set((params.imageUrls || []).map((u) => (u || '').trim()).filter(Boolean))
  ).slice(0, 8);

  if (uploadedUrls.length <= 1) {
    const single = await generateRadioAdvertWithGemini({
      ...params,
      imageUrls: uploadedUrls,
    });
    return [single];
  }

  const ai = getAiClient();
  const loadedPairs = await Promise.all(
    uploadedUrls.map(async (url, idx) => ({
      imageNumber: idx + 1,
      url,
      part: await loadImageAsInlineDataPart(url),
    }))
  );
  const validPairs = loadedPairs.filter(
    (entry): entry is { imageNumber: number; url: string; part: { inlineData: { mimeType: string; data: string } } } =>
      Boolean(entry.part)
  );

  if (validPairs.length === 0) {
    throw new Error('Could not read uploaded image files for AI analysis');
  }

  const genreHint =
    params.targetGenres && params.targetGenres.length > 0
      ? `Preferred listener genres: ${params.targetGenres.join(', ')}.`
      : '';

  // Step 1: Analyze EVERY uploaded image individually in one multimodal call
  const visionParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
  for (const entry of validPairs) {
    visionParts.push({ text: `Image #${entry.imageNumber}:` });
    visionParts.push(entry.part);
  }
  visionParts.push({
    text: `You are inspecting ${validPairs.length} separate uploaded brand/product images (numbered 1 to ${validPairs.length}) for Zoin Radio in Zambia.
${params.brandName ? `Brand hint: "${params.brandName}".` : ''}
${params.topic ? `Campaign context: "${params.topic}".` : ''}
${genreHint}

You MUST return one item in "items" for EVERY image numbered 1 through ${validPairs.length} (exact count = ${validPairs.length}). Do NOT merge multiple images into one entry.
For each imageNumber:
- detectedBrand: brand or company name visible/associated with that specific image
- detectedProduct: specific item, flavor, offer, or lifestyle scene shown in that specific image
- visualSummary: 1-2 crisp sentences describing that specific image
- searchQuery: 1 targeted web search query (include "Zambia" when relevant) to research real product benefits/pricing/details matching THAT image
- suggestedGenres: 1 to 3 matching music genres chosen ONLY from [${CANONICAL_MUSIC_GENRES.join(', ')}]`,
  });

  const batchVisionResp = await generateContentWithModelFallback(
    ai,
    (model) => ({
      model,
      contents: { parts: visionParts },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            items: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  imageNumber: { type: Type.INTEGER },
                  detectedBrand: { type: Type.STRING },
                  detectedProduct: { type: Type.STRING },
                  visualSummary: { type: Type.STRING },
                  searchQuery: { type: Type.STRING },
                  suggestedGenres: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ['imageNumber', 'detectedBrand', 'detectedProduct', 'visualSummary', 'searchQuery'],
              },
            },
          },
          required: ['items'],
        },
      },
    }),
    ['gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-4-neon'],
    { timeoutMs: 30_000, cooldownMs: 60_000 }
  );

  type VisionItem = {
    imageNumber: number;
    detectedBrand: string;
    detectedProduct: string;
    visualSummary: string;
    searchQuery: string;
    suggestedGenres?: string[];
  };
  let visionItems: VisionItem[] = [];
  try {
    const parsed = JSON.parse((batchVisionResp.text || '{}').trim()) as { items?: VisionItem[] };
    if (Array.isArray(parsed.items)) visionItems = parsed.items;
  } catch {
    visionItems = [];
  }

  const visionByNum = new Map<number, VisionItem>();
  visionItems.forEach((it, idx) => {
    const num = Number(it.imageNumber || idx + 1);
    if (!visionByNum.has(num)) visionByNum.set(num, it);
  });

  // Step 2: Run live web search in parallel for every distinct image query
  const perImageQueryMap = new Map<number, string>();
  for (const entry of validPairs) {
    const vi = visionByNum.get(entry.imageNumber);
    const raw = (vi?.searchQuery || `${vi?.detectedBrand || params.brandName || ''} ${vi?.detectedProduct || params.topic || ''}`).trim();
    perImageQueryMap.set(entry.imageNumber, cleanAdvertSearchQuery(raw, params.topic || params.brandName || 'Zambian retail brand promotion'));
  }

  const uniqueQueries = Array.from(new Set(perImageQueryMap.values())).slice(0, 8);

  const webCache = new Map<string, { factsText: string; sources: Array<{ title: string; uri: string }> }>();
  const runBatchGrounding =
    googleSearchCooldownUntil <= Date.now()
      ? generateContentWithModelFallback(
          ai,
          (model) => ({
            model,
            contents: `Search online via Google Search for current Zambian product details, benefits, and promotional angles for: ${uniqueQueries.join(' | ')}`,
            config: { tools: [{ googleSearch: {} }] },
          }),
          ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
          { timeoutMs: 5000, cooldownMs: 0, retryTransientPasses: 0 }
        )
          .then((resp) => {
            const chunks = resp.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
            const gSources: Array<{ title: string; uri: string }> = [];
            for (const c of chunks) {
              const uri = (c as { web?: { uri?: string; title?: string } })?.web?.uri;
              const title = (c as { web?: { uri?: string; title?: string } })?.web?.title;
              if (uri) gSources.push({ title: title || uri, uri });
            }
            if (resp.text || gSources.length > 0) {
              webCache.set('__gemini_grounding__', {
                factsText: (resp.text || '').trim().slice(0, 900),
                sources: gSources,
              });
            }
          })
          .catch(() => {
            googleSearchCooldownUntil = Date.now() + 3 * 60_000;
            return null;
          })
      : Promise.resolve(null);

  const queryFallbackMap = new Map<string, string>();
  for (const entry of validPairs) {
    const vi = visionByNum.get(entry.imageNumber);
    const qNorm = perImageQueryMap.get(entry.imageNumber);
    const productFallback = (vi?.detectedProduct || params.topic || '').trim();
    if (qNorm && productFallback && !queryFallbackMap.has(qNorm)) {
      queryFallbackMap.set(qNorm, cleanAdvertSearchQuery(productFallback, 'Zambian retail brand'));
    }
  }

  await Promise.all([
    ...uniqueQueries.map(async (q) => {
      let res = await searchLiveWebSources([q]);
      if (res.sources.length === 0) {
        const productQ = queryFallbackMap.get(q);
        const simplified = q
          .split(/\s+/)
          .filter((w) => w.length > 2)
          .slice(-3)
          .join(' ');
        const altQueries = [productQ, simplified ? cleanAdvertSearchQuery(simplified) : ''].filter(
          (x): x is string => Boolean(x && x !== q)
        );
        if (altQueries.length > 0) {
          res = await searchLiveWebSources(altQueries);
        }
      }
      webCache.set(q, res);
    }),
    runBatchGrounding,
  ]);

  // Step 3: Craft ONE distinct advert post + caption for EVERY uploaded image
  const groundingExtra = webCache.get('__gemini_grounding__');
  const perImageBriefs = validPairs
    .map((entry) => {
      const vi = visionByNum.get(entry.imageNumber);
      const qNorm = perImageQueryMap.get(entry.imageNumber) || 'Zambian retail brand product Zambia';
      const webRes = webCache.get(qNorm);
      return `=== Image #${entry.imageNumber} ===
Detected Brand: ${vi?.detectedBrand || params.brandName || 'Zoin Partner'}
Detected Product: ${vi?.detectedProduct || params.topic || 'Featured Item'}
Visual Notes: ${vi?.visualSummary || 'Brand product shot'}
Online Research: ${webRes?.factsText || groundingExtra?.factsText || qNorm}`;
    })
    .join('\n\n');

  const batchCopyPrompt = `Create ${validPairs.length} SEPARATE, tailored Zoin Radio advert posts — strictly ONE advert object per uploaded image (imageNumber 1 through ${validPairs.length}) so every single image gets its own unique headline, caption, claim code, and music genre match.

${params.brandName ? `Brand override: ${params.brandName}` : ''}
${params.topic ? `Campaign note: ${params.topic}` : ''}
${params.claimCode ? `Base claim code override (make unique per image like CODE1, CODE2): ${params.claimCode}` : ''}
${genreHint}
Allowed Zoin Radio Music Genres: ${CANONICAL_MUSIC_GENRES.join(', ')}

Per-image visual & online research briefs:
${perImageBriefs}

Return strict JSON { adverts: [...] } with EXACTLY ${validPairs.length} items (imageNumber 1..${validPairs.length}). Each item must have:
- imageNumber: matching 1..${validPairs.length}
- brandName: brand name for that image (never use "Zoin Radio" unless a Zoin logo is actually pictured; use visible brand or clean descriptive product brand)
- title: unique punchy 3-7 word headline specifically for that image
- body: unique 1-2 sentence promo caption specifically describing that image & its online selling points
- suggestedCode: unique uppercase promo code 6-10 alphanumeric chars for that post
- matchedGenres: 1 to 3 genres chosen ONLY from [${CANONICAL_MUSIC_GENRES.join(', ')}] matching that image's energy
- musicCorrelationNote: 1 crisp sentence explaining why this advert pairs with those genres when music plays
- voiceoverScript: crisp 20-35 word Zambian radio host read tailored to this specific image
- imageFitSummary: 1 short sentence linking this caption to what is pictured in Image #imageNumber
- imagePrompt: concise commercial aesthetic description`;

  const batchCopyResp = await generateContentWithModelFallback(
    ai,
    (model) => ({
      model,
      contents: batchCopyPrompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            adverts: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  imageNumber: { type: Type.INTEGER },
                  brandName: { type: Type.STRING },
                  title: { type: Type.STRING },
                  body: { type: Type.STRING },
                  suggestedCode: { type: Type.STRING },
                  matchedGenres: { type: Type.ARRAY, items: { type: Type.STRING } },
                  musicCorrelationNote: { type: Type.STRING },
                  voiceoverScript: { type: Type.STRING },
                  imageFitSummary: { type: Type.STRING },
                  imagePrompt: { type: Type.STRING },
                },
                required: ['imageNumber', 'brandName', 'title', 'body', 'suggestedCode', 'matchedGenres', 'musicCorrelationNote'],
              },
            },
          },
          required: ['adverts'],
        },
      },
    }),
    ['gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-4-neon'],
    { timeoutMs: 25_000, cooldownMs: 60_000 }
  );

  type BatchAdvertOut = {
    imageNumber?: number;
    brandName?: string;
    title?: string;
    body?: string;
    suggestedCode?: string;
    matchedGenres?: string[];
    musicCorrelationNote?: string;
    voiceoverScript?: string;
    imageFitSummary?: string;
    imagePrompt?: string;
  };
  let parsedAdverts: BatchAdvertOut[] = [];
  try {
    const parsed = JSON.parse((batchCopyResp.text || '{}').trim()) as { adverts?: BatchAdvertOut[] };
    if (Array.isArray(parsed.adverts)) parsedAdverts = parsed.adverts;
  } catch {
    parsedAdverts = [];
  }

  const advertByNum = new Map<number, BatchAdvertOut>();
  parsedAdverts.forEach((ad, idx) => {
    const num = Number(ad.imageNumber || idx + 1);
    if (!advertByNum.has(num)) advertByNum.set(num, ad);
  });

  const drafts: GeneratedAdvertDraft[] = [];
  const usedCodes = new Set<string>();

  for (let i = 0; i < validPairs.length; i += 1) {
    const entry = validPairs[i];
    const vi = visionByNum.get(entry.imageNumber);
    const ad = advertByNum.get(entry.imageNumber);

    if (!ad || !ad.title?.trim() || !ad.body?.trim()) {
      // Targeted individual fill if the model omitted any imageNumber in batch output
      const singleFill = await generateRadioAdvertWithGemini({
        topic: vi?.detectedProduct || params.topic,
        brandName: vi?.detectedBrand || params.brandName,
        claimCode: params.claimCode ? `${params.claimCode}${entry.imageNumber}` : undefined,
        imageUrls: [entry.url],
        targetGenres: params.targetGenres,
      });
      drafts.push(singleFill);
      if (singleFill.suggestedCode) usedCodes.add(singleFill.suggestedCode);
      continue;
    }

    const qNorm = perImageQueryMap.get(entry.imageNumber) || 'Zambian retail brand product Zambia';
    const webRes = webCache.get(qNorm);
    const mergedSources: Array<{ title: string; uri: string }> = [];
    const seenUri = new Set<string>();
    for (const s of [...(webRes?.sources || []), ...(groundingExtra?.sources || [])]) {
      if (s.uri && !seenUri.has(s.uri)) {
        seenUri.add(s.uri);
        mergedSources.push(s);
      }
    }

    const normalizedGenres = Array.from(
      new Set(
        (ad.matchedGenres && ad.matchedGenres.length > 0
          ? ad.matchedGenres
          : vi?.suggestedGenres && vi.suggestedGenres.length > 0
          ? vi.suggestedGenres
          : params.targetGenres && params.targetGenres.length > 0
          ? params.targetGenres
          : ['Zed Afro-Pop', 'Zed Beats']
        ).map((g) => normalizeCanonicalGenre(g))
      )
    ).slice(0, 4);

    const finalBrand = (params.brandName || ad.brandName || vi?.detectedBrand || 'Zoin Partner').trim();
    let code = (
      params.claimCode
        ? `${params.claimCode}${entry.imageNumber}`
        : ad.suggestedCode || `ZOIN${entry.imageNumber}AD`
    )
      .replace(/[^a-zA-Z0-9]/g, '')
      .toUpperCase()
      .slice(0, 12);
    if (usedCodes.has(code)) {
      code = `${code.slice(0, 9)}${entry.imageNumber}`;
    }
    usedCodes.add(code);

    drafts.push({
      brandName: finalBrand,
      title: ad.title.trim(),
      body: ad.body.trim(),
      suggestedCode: code,
      imageUrl: entry.url,
      galleryImageUrls: [entry.url],
      matchedGenres: normalizedGenres,
      musicCorrelationNote: (
        ad.musicCorrelationNote || `Correlates with ${normalizedGenres.join(' & ')} sessions live on Zoin Radio.`
      ).trim(),
      voiceoverScript: ad.voiceoverScript?.trim(),
      imageFitSummary: ad.imageFitSummary?.trim() || vi?.visualSummary || undefined,
      imagePrompt:
        ad.imagePrompt?.trim() ||
        `Commercial feature for ${finalBrand} — ${vi?.detectedProduct || ad.title}`,
      sourceUrls: mergedSources.slice(0, 6),
    });
  }

  return drafts;
}

export async function generate24HourBroadcastPackWithGemini(
  db: DatabaseSync,
  params: {
    broadcastDate?: string;
    themeOrFocus?: string;
    researchTopics?: string[];
    hourIndices?: number[];
    includeLiveWebResearch?: boolean;
    sponsorBrands?: string[];
    saveToDb?: boolean;
    adminId?: number | null;
  }
): Promise<{
  packDate: string;
  researchedSummary: string;
  bulletinsPublished: Array<{ id: number; headline: string; created: boolean }>;
  tokensUpdated: Record<string, string>;
  hoursGenerated: HourlyBroadcastScriptBlock[];
  savedToDb: boolean;
}> {
  const ai = getAiClient();
  const targetIndices = Array.from(
    new Set(
      (params.hourIndices && params.hourIndices.length > 0
        ? params.hourIndices
        : Array.from({ length: 24 }, (_, i) => i)
      )
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n) && n >= 0 && n <= 23)
    )
  ).sort((a, b) => a - b);

  const channels = db
    .prepare(`SELECT id, slug, name, category, format, host_one_name, host_two_name, language_focus, sponsor_name FROM radio_channels ORDER BY sort_order ASC, id ASC`)
    .all() as Array<{
    id: number;
    slug: string;
    name: string;
    category: string;
    format: string;
    host_one_name: string;
    host_two_name: string | null;
    language_focus: string | null;
    sponsor_name: string | null;
  }>;
  const existingHours = get24HourScheduleRows(db);
  const existingByHour = new Map(existingHours.map((h) => [h.hourIndex, h]));
  const currentTokens = getDynamicBroadcastTokens(db);
  const activeAdverts = db
    .prepare(`SELECT brand_name, title, claim_code, duration_sec FROM radio_adverts WHERE is_active = 1 ORDER BY id ASC LIMIT 8`)
    .all() as Array<{ brand_name: string; title: string; claim_code: string | null; duration_sec: number }>;

  let researchedSummary = VERIFIED_DEC_2026_FACTS.map((f) => `${f.category}: ${f.body}`).join('\n');
  const bulletinsPublished: Array<{ id: number; headline: string; created: boolean }> = [];
  let latestTokens = { ...currentTokens };

  if (params.includeLiveWebResearch !== false) {
    const queries =
      params.researchTopics && params.researchTopics.length > 0
        ? params.researchTopics.slice(0, 2)
        : [
            `Zambia Bank of Zambia USD ZMW exchange rate inflation copper energy news ${params.broadcastDate || 'December 2026'}`,
            'Zambia MTN Super League football standings tech connectivity news',
          ];
    const [webRes, geminiSearchResp] = await Promise.all([
      searchLiveWebSources(queries).catch(() => ({ factsText: '', sources: [] })),
      generateContentWithModelFallback(
        ai,
        (model) => ({
          model,
          contents: `Research & summarize verified current Zambian indicators and top news stories for Zoin Radio Broadcast Date: "${params.broadcastDate || BROADCAST_PACK_DATE_DEFAULT}". Focus areas: ${params.themeOrFocus || 'Macroeconomics (BoZ FX, inflation, MPR), Tech & Connectivity, Energy & Copperbelt Power, Agriculture, Sports (MTN Super League), Community Civic Life'}. Existing baseline facts:\n${researchedSummary}`,
          config: { tools: [{ googleSearch: {} }] },
        }),
        undefined,
        { timeoutMs: 8000 }
      ).catch(() => null),
    ]);
    const combinedWeb = [webRes.factsText, geminiSearchResp?.text || ''].filter(Boolean).join('\n').trim();
    if (combinedWeb) {
      researchedSummary = `${researchedSummary}\n\nLIVE WEB GROUNDING:\n${combinedWeb.slice(0, 2500)}`;
    }
  }

  const channelGuide = channels
    .map((c) => `- slug="${c.slug}" (id=${c.id}, name="${c.name}", hosts="${c.host_one_name}${c.host_two_name ? ` & ${c.host_two_name}` : ''}", langs="${c.language_focus || 'English'}")`)
    .join('\n');
  const advertGuide =
    activeAdverts.length > 0
      ? activeAdverts.map((a) => `${a.brand_name} (${a.claim_code || 'SPOT'}, ${a.duration_sec}s)`).join(' · ')
      : 'MTN Zambia (YELLO48) · Trade Kings Boom (BOOM48)';

  const packDate = params.broadcastDate?.trim() || BROADCAST_PACK_DATE_DEFAULT;
  const generatedHours: HourlyBroadcastScriptBlock[] = [];

  // Process in chunks of 6 hours for crisp, reliable JSON generation across all 24 hours
  for (let i = 0; i < targetIndices.length; i += 6) {
    const batch = targetIndices.slice(i, i + 6);
    const slotBlueprints = batch
      .map((idx) => {
        const cur = existingByHour.get(idx) || DEFAULT_24H_BROADCAST_PACK[idx];
        return `Hour ${idx} (${String(idx).padStart(2, '0')}:00–${String(idx + 1).padStart(2, '0')}:00 CAT): current channelSlug="${cur?.channelSlug}", current show="${cur?.showTitle}", hosts="${cur?.hostsLabel}"`;
      })
      .join('\n');

    const prompt = `You are the Chief Broadcast Script Director for Zoin Radio (Zambia, Central African Time UTC+2).
Generate complete, natural, word-for-word multi-speaker TTS broadcast scripts for the following ${batch.length} CAT hour slots for ${packDate}.

Theme / Directive: ${params.themeOrFocus || 'Full-day authentic Zambian broadcast covering all 10 official channels with zero dead air, verified macro/tech/energy/sports facts, local idioms, and commercial ad pod rotation.'}
Sponsors & Ad Spots available: ${params.sponsorBrands?.join(', ') || advertGuide}

Standard 60-Minute TTS Clock (follow per hour):
- Segment 1 (:00–:14): Cold Open & Verified Factual Feature (must state exact CAT hour in words, e.g., "Nine hours Central African Time")
- Ad Pod A (:14–:15, 60s): 30s Primary Spot + 15s Secondary Spot + 15s Zoin Radio ID
- Segment 2 (:15–:29): Deep-Dive Dialogue / Local Analysis
- Ad Pod B (:29–:30, 60s): 45s Mid-Hour Spot + 15s Half-Hour Stinger
- Segment 3 (:30–:44): Interactive Listener Segment / Trivia / Voice Notes
- Ad Pod C (:44–:45, 60s): 30s Secondary Spot + 15s Primary Spot + 15s Zoin Radio ID
- Segment 4 (:45–:59): Wrap-Up, Actionable Takeaway & Next-Hour Handover

Verified Facts & Grounding Context (do NOT invent fake statistics; cite verified facts naturally):
${researchedSummary}

Dynamic Tokens you can include if natural (they interpolate live): ${Object.entries(latestTokens).map(([k, v]) => `{{${k}}}="${v}"`).join(', ')}

Official Zoin Channels (use ONLY valid channelSlug values from this list):
${channelGuide}

Hours to generate right now:
${slotBlueprints}

Formatting rules for every speaker script (segment1Script..segment4Script):
- Prefix every spoken turn with speaker first name + colon (e.g., "Musonda: ...\nChipo: ...").
- Keep natural pauses / backchannels sparingly where expressive (e.g. |mhm| or |yeah|).
- Return strict JSON { hours: [...], newBulletins?: [...] } matching exact hourIndex values [${batch.join(', ')}].`;

    const resp = await generateContentWithModelFallback(ai, (model) => ({
      model,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            hours: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  hourIndex: { type: Type.INTEGER },
                  channelSlug: { type: Type.STRING },
                  showTitle: { type: Type.STRING },
                  hostOneName: { type: Type.STRING },
                  hostTwoName: { type: Type.STRING, nullable: true },
                  isVoiceTrack: { type: Type.BOOLEAN },
                  interactionMode: { type: Type.STRING },
                  languageFocus: { type: Type.STRING },
                  segment1Script: { type: Type.STRING },
                  segment2Script: { type: Type.STRING },
                  segment3Script: { type: Type.STRING },
                  segment4Script: { type: Type.STRING },
                  podA: { type: Type.STRING },
                  podB: { type: Type.STRING },
                  podC: { type: Type.STRING },
                },
                required: [
                  'hourIndex',
                  'channelSlug',
                  'showTitle',
                  'hostOneName',
                  'languageFocus',
                  'segment1Script',
                  'segment2Script',
                  'segment3Script',
                  'segment4Script',
                  'podA',
                  'podB',
                  'podC',
                ],
              },
            },
            newBulletins: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  headline: { type: Type.STRING },
                  body: { type: Type.STRING },
                  region: { type: Type.STRING },
                },
                required: ['headline', 'body'],
              },
            },
          },
          required: ['hours'],
        },
      },
    }));

    type GeneratedHourRaw = {
      hourIndex: number;
      channelSlug: string;
      showTitle: string;
      hostOneName: string;
      hostTwoName?: string | null;
      isVoiceTrack?: boolean;
      interactionMode?: string;
      languageFocus: string;
      segment1Script: string;
      segment2Script: string;
      segment3Script: string;
      segment4Script: string;
      podA: string;
      podB: string;
      podC: string;
    };

    const parsed = JSON.parse((resp.text || '{}').trim()) as {
      hours?: GeneratedHourRaw[];
      newBulletins?: Array<{ headline: string; body: string; region?: string }>;
    };

    const validSlugSet = new Set(channels.map((c) => c.slug));
    for (const gh of parsed.hours || []) {
      const idx = Number(gh.hourIndex);
      if (!batch.includes(idx)) continue;
      const cur = existingByHour.get(idx) || DEFAULT_24H_BROADCAST_PACK[idx];
      const slug = validSlugSet.has(gh.channelSlug) ? gh.channelSlug : cur?.channelSlug || 'zoin-music';
      const chMatch = channels.find((c) => c.slug === slug);
      const h1 = (gh.hostOneName || chMatch?.host_one_name || 'DJ Mwape').trim();
      const h2 = gh.hostTwoName === null ? null : (gh.hostTwoName || chMatch?.host_two_name || null)?.trim() || null;
      const vt = Boolean(gh.isVoiceTrack);
      const hostsLabel =
        vt && h2
          ? `${h1} (Voice-Track) & ${h2} (Voice-Track)`
          : vt
          ? `${h1} (Voice-Track)`
          : h2
          ? `${h1} & ${h2}`
          : h1;

      const block: HourlyBroadcastScriptBlock = {
        hourIndex: idx,
        timeWindowLabel: `${String(idx).padStart(2, '0')}:00 – ${String(idx + 1).padStart(2, '0')}:00 CAT`,
        channelSlug: slug,
        fallbackChannelName: chMatch?.name || slug,
        showTitle: (gh.showTitle || cur?.showTitle || 'Zoin Radio Live').trim(),
        hostsLabel,
        hostOneName: h1,
        hostTwoName: h2,
        isVoiceTrack: vt,
        interactionMode: gh.interactionMode === 'ai_live_interview' ? 'ai_live_interview' : 'ai_dual',
        languageFocus: (gh.languageFocus || 'English').trim(),
        segment1Script: gh.segment1Script.trim(),
        segment2Script: gh.segment2Script.trim(),
        segment3Script: gh.segment3Script.trim(),
        segment4Script: gh.segment4Script.trim(),
        podA: gh.podA.trim(),
        podB: gh.podB.trim(),
        podC: gh.podC.trim(),
        verifiedFactRefs: cur?.verifiedFactRefs || [],
        useVerbatim: true,
        isActive: true,
      };
      generatedHours.push(block);
    }

    if (params.saveToDb !== false && Array.isArray(parsed.newBulletins)) {
      for (const b of parsed.newBulletins.slice(0, 2)) {
        if (b.headline && b.body) {
          bulletinsPublished.push(upsertVerifiedNewsBulletin(db, b));
        }
      }
    }
  }

  const shouldSave = params.saveToDb !== false;
  if (shouldSave && generatedHours.length > 0) {
    apply24hBroadcastPackImport(db, {
      hours: generatedHours,
      packDate,
      verbatimMode: true,
      adminId: params.adminId ?? null,
    });
  }

  return {
    packDate,
    researchedSummary: researchedSummary.slice(0, 1200),
    bulletinsPublished,
    tokensUpdated: latestTokens,
    hoursGenerated: generatedHours.sort((a, b) => a.hourIndex - b.hourIndex),
    savedToDb: shouldSave,
  };
}

export interface DiscoveredZambiaTrend {
  topicTitle: string;
  platformOrSource: string;
  whyTrending: string;
  recommendedChannelSlug: string;
  suggestedNewChannelName: string | null;
  suggested30MinAngle: string;
  keywords: string[];
}

export async function searchZambiaSocialTrendsWithGemini(params: {
  focusArea?: string;
  channelsContext?: string;
}): Promise<{
  summary: string;
  trends: DiscoveredZambiaTrend[];
  sources: TrendSourceLink[];
}> {
  const ai = getAiClient();
  const focus = (params.focusArea || 'all').trim();
  const queries =
    focus && focus.toLowerCase() !== 'all'
      ? [
          `${focus} trending Zambia social media TikTok Facebook X 2026`,
          `Zambia latest viral news Lusaka Copperbelt ${focus}`,
        ]
      : [
          'What is trending in Zambia social media Facebook TikTok X today',
          'Zambia viral conversations Lusaka Copperbelt economy music sports youth',
        ];

  const groundedPromise =
    googleSearchCooldownUntil <= Date.now()
      ? generateContentWithModelFallback(
          ai,
          (model) => ({
            model,
            contents: `Search online via Google Search for what is actively trending right now on Zambian social media (Facebook Zambia, TikTok Zambia, X/Twitter Zambia, Lusaka Times, Zambian Watchdog / Mwebantu / Diamond TV / ZNBC conversations) and public web search.
Focus area: "${focus}".
${params.channelsContext ? `Existing Zoin Radio Channels:\n${params.channelsContext}` : ''}

List concrete, verifiable trending discussions, viral cultural moments, consumer pain points, music/entertainment waves, sports fixtures, fintech/Kwacha/energy talks, and agribusiness updates happening in Zambia right now.`,
            config: { tools: [{ googleSearch: {} }] },
          }),
          ['gemini-4-hydrogen', 'gemini-4-neon'],
          { timeoutMs: 12_000, cooldownMs: 0, retryTransientPasses: 0 }
        ).catch(() => {
          googleSearchCooldownUntil = Date.now() + 2 * 60_000;
          return null;
        })
      : Promise.resolve(null);

  const [groundedResp, liveWeb] = await Promise.all([
    groundedPromise,
    searchLiveWebSources(queries).catch(() => ({ factsText: '', sources: [] as TrendSourceLink[] })),
  ]);

  const sources: TrendSourceLink[] = [];
  const seenUri = new Set<string>();
  const addSrc = (title: string, uri: string) => {
    const clean = (uri || '').trim();
    if (!clean || seenUri.has(clean)) return;
    seenUri.add(clean);
    sources.push({ title: (title || clean).trim(), uri: clean });
  };

  const chunks = groundedResp?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  for (const c of chunks) {
    const web = (c as { web?: { uri?: string; title?: string } })?.web;
    if (web?.uri) addSrc(web.title || web.uri, web.uri);
  }
  for (const s of liveWeb.sources) addSrc(s.title, s.uri);

  const rawFacts = [groundedResp?.text || '', liveWeb.factsText || ''].filter(Boolean).join('\n\n').trim();

  const structureResp = await generateContentWithModelFallback(
    ai,
    (model) => ({
      model,
      contents: `Turn the live Zambian social media & web research below into 4–6 actionable radio programming trends for Zoin Radio (Zambia).
${params.channelsContext ? `Existing Radio Channels (prefer matching slug unless a brand-new trending niche clearly deserves its own channel):\n${params.channelsContext}` : ''}

Live Research Data:
${rawFacts || `Focus area: ${focus} in Zambia`}

Return strict JSON { summary, trends } where each item in trends has:
- topicTitle: crisp radio-ready topic title
- platformOrSource: e.g. "TikTok & Facebook Zambia", "X Zambia", "Lusaka News & Web Search"
- whyTrending: 1-2 sentences explaining what Zambians are talking about and why it matters
- recommendedChannelSlug: best matching existing channel slug (or new slug like "zed-entertainment" if a new channel is recommended)
- suggestedNewChannelName: null if an existing channel fits, OR a clean new radio channel name if there is a clear gap
- suggested30MinAngle: specific 30-minute show discussion hook for hosts & listeners
- keywords: 3-5 keywords`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            trends: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  topicTitle: { type: Type.STRING },
                  platformOrSource: { type: Type.STRING },
                  whyTrending: { type: Type.STRING },
                  recommendedChannelSlug: { type: Type.STRING },
                  suggestedNewChannelName: { type: Type.STRING },
                  suggested30MinAngle: { type: Type.STRING },
                  keywords: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: [
                  'topicTitle',
                  'platformOrSource',
                  'whyTrending',
                  'recommendedChannelSlug',
                  'suggested30MinAngle',
                ],
              },
            },
          },
          required: ['summary', 'trends'],
        },
      },
    }),
    ['gemini-4-hydrogen', 'gemini-4-neon'],
    { timeoutMs: 25_000, cooldownMs: 60_000 }
  );

  let parsed = { summary: rawFacts.slice(0, 400), trends: [] as DiscoveredZambiaTrend[] };
  try {
    const obj = JSON.parse((structureResp.text || '{}').trim()) as {
      summary?: string;
      trends?: DiscoveredZambiaTrend[];
    };
    parsed = {
      summary: (obj.summary || rawFacts.slice(0, 400) || 'Zambia social trend scan complete.').trim(),
      trends: Array.isArray(obj.trends) ? obj.trends.slice(0, 6) : [],
    };
  } catch {
    // Keep safe fallback
  }

  return {
    summary: parsed.summary,
    trends: parsed.trends,
    sources: sources.slice(0, 8),
  };
}

export async function generate30MinRadioTopicPackageWithGemini(params: {
  channelName: string;
  channelSlug: string;
  channelCategory: string;
  languageFocus?: string;
  topicTitle: string;
  trendContext: string;
  interactionMode?: 'ai_dual' | 'ai_live_interview';
  hostOneName?: string;
  hostTwoName?: string | null;
  sponsorName?: string | null;
}): Promise<{
  title: string;
  topicBrief: string;
  segments: TopicSegmentBlock[];
  scriptGuidance: string;
  durationMinutes: number;
}> {
  const ai = getAiClient();
  const h1 = params.hostOneName || 'Musonda Tembo';
  const h2 = params.hostTwoName || 'Chipo Bwalya';

  const prompt = `You are the Senior Executive Radio Producer for "${params.channelName}" (${params.channelCategory}) on Zoin Radio in Zambia.
Design a complete **30-MINUTE LIVE RADIO TOPIC PACKAGE** (exact broadcast length: 30 minutes) grounded in the Zambian social/search trend below:

Topic Title Seed: ${params.topicTitle}
Trend & Research Context: ${params.trendContext}
Channel Hosts: ${params.interactionMode === 'ai_live_interview' ? `${h1} (AI Interviewer + Live Guest Call-In)` : `${h1} & ${h2} (Dual-Host Debate)`}
Language Focus: ${params.languageFocus || 'English with natural Bemba/Nyanja greetings'}
Sponsor Context: ${params.sponsorName || 'Zoin Verified Rewards'}

Build a structured 30-minute rundown across 4 timed blocks totaling 30 minutes:
1. "00:00–06:00" (6 mins): Cold Open, Viral Hook & Why Zambia Is Talking About This Today
2. "06:00–16:00" (10 mins): Deep-Dive Analysis, Real Numbers & Provincial Context (Lusaka, Copperbelt, Rural Zambia)
3. "16:00–24:00" (8 mins): Listener Debate, Social Media Comments & Live Guest / Caller Questions
4. "24:00–30:00" (6 mins): Actionable Takeaways, Community Tips, Sponsor Tie-In & Next-Show Handover

Return strict JSON with:
- title: compelling 30-minute show topic title
- topicBrief: rich 2-3 sentence summary of what the 30-minute show covers for listeners & program guide
- segments: array of EXACTLY 4 objects [{ window, title, durationMinutes, talkingPoints (array of 3-5 concrete bullet points), presenterCue }] where durationMinutes sums to 30 (6, 10, 8, 6)
- presenterDialogueScript: detailed presenter cue sheet & opening/segment dialogue guide (~450-650 words across all 4 segments with host lines, exact Zambian examples, listener questions, and transitions) so the 30-minute broadcast stays tightly paced and authentic.`;

  const resp = await generateContentWithModelFallback(
    ai,
    (model) => ({
      model,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            topicBrief: { type: Type.STRING },
            segments: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  window: { type: Type.STRING },
                  title: { type: Type.STRING },
                  durationMinutes: { type: Type.INTEGER },
                  talkingPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
                  presenterCue: { type: Type.STRING },
                },
                required: ['window', 'title', 'durationMinutes', 'talkingPoints', 'presenterCue'],
              },
            },
            presenterDialogueScript: { type: Type.STRING },
          },
          required: ['title', 'topicBrief', 'segments', 'presenterDialogueScript'],
        },
      },
    }),
    ['gemini-4-hydrogen', 'gemini-4-neon'],
    { timeoutMs: 28_000, cooldownMs: 60_000 }
  );

  const parsed = JSON.parse((resp.text || '{}').trim()) as {
    title?: string;
    topicBrief?: string;
    segments?: TopicSegmentBlock[];
    presenterDialogueScript?: string;
  };

  const segments: TopicSegmentBlock[] =
    Array.isArray(parsed.segments) && parsed.segments.length > 0
      ? parsed.segments.slice(0, 6).map((s, idx) => ({
          window: String(s.window || `Segment ${idx + 1}`),
          title: String(s.title || `Part ${idx + 1}`),
          durationMinutes: Math.max(3, Math.min(15, Number(s.durationMinutes || 7))),
          talkingPoints: Array.isArray(s.talkingPoints) ? s.talkingPoints.map(String).filter(Boolean) : [],
          presenterCue: String(s.presenterCue || ''),
        }))
      : [
          {
            window: '00:00–06:00',
            title: 'Viral Open & Local Hook',
            durationMinutes: 6,
            talkingPoints: [params.trendContext.slice(0, 180)],
            presenterCue: `${h1} opens with today's trending conversation across Zambia.`,
          },
          {
            window: '06:00–16:00',
            title: 'Deep-Dive Context & Analysis',
            durationMinutes: 10,
            talkingPoints: ['Breakdown of consumer & community impact across Lusaka & Copperbelt'],
            presenterCue: 'Explore practical facts and local perspectives.',
          },
          {
            window: '16:00–24:00',
            title: 'Listener Voices & Social Reactions',
            durationMinutes: 8,
            talkingPoints: ['Live call-in prompt & WhatsApp/Zoin shoutout reactions'],
            presenterCue: 'Invite listeners to share lived experiences.',
          },
          {
            window: '24:00–30:00',
            title: 'Practical Takeaways & Wrap-Up',
            durationMinutes: 6,
            talkingPoints: ['Clear action steps for this week'],
            presenterCue: 'Summarize top takeaways and tease next hour.',
          },
        ];

  const segmentTotal = segments.reduce((sum, s) => sum + Number(s.durationMinutes || 0), 0);
  if (segmentTotal < 30 && segments.length > 0) {
    segments[segments.length - 1].durationMinutes += 30 - segmentTotal;
  }
  const totalDurationMinutes = Math.max(
    30,
    segments.reduce((sum, s) => sum + Number(s.durationMinutes || 0), 0)
  );

  const segmentSummaryText = segments
    .map(
      (s) =>
        `[${s.window} · ${s.durationMinutes}m] ${s.title}\n${s.talkingPoints
          .map((tp) => `• ${tp}`)
          .join('\n')}\nCue: ${s.presenterCue}`
    )
    .join('\n\n');

  const scriptGuidance = [
    `=== ${totalDurationMinutes}-MINUTE SHOW RUNDOWN (${params.channelName}) ===`,
    `Includes sponsored advert spot (${params.sponsorName || 'Zoin Verified Rewards'}) & Music Pool cues.`,
    segmentSummaryText,
    parsed.presenterDialogueScript ? `=== PRESENTER DIALOGUE & SCRIPT GUIDE ===\n${parsed.presenterDialogueScript.trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  return {
    title: (parsed.title || params.topicTitle).trim(),
    topicBrief: (parsed.topicBrief || params.trendContext).trim(),
    segments,
    scriptGuidance,
    durationMinutes: totalDurationMinutes,
  };
}

export async function analyzeAndPlacePoolAdvertWithGemini(params: {
  db: DatabaseSync;
  adminId: number;
  poolItem: AdvertImagePoolItem;
  ecosystem: ReturnType<typeof buildRadioEcosystemSnapshot>;
  synthesizeAudio?: boolean;
}): Promise<{
  poolId: number;
  advertId: number;
  brandName: string;
  title: string;
  body: string;
  claimCode: string;
  juzzupReward: number;
  imageUrl: string;
  audioUrl: string | null;
  targetChannelSlugs: string[];
  matchedGenres: string[];
  placementRationale: string;
  musicCorrelationNote: string;
  campaignId: number | null;
  sources: TrendSourceLink[];
}> {
  const ai = getAiClient();
  const { poolItem, ecosystem } = params;
  const imagePart = await loadImageAsInlineDataPart(poolItem.imageUrl);

  const channelsMenu = ecosystem.channels
    .filter((c) => Number(c.is_active) === 1)
    .map(
      (c) =>
        `- slug="${String(c.slug)}" | name="${String(c.name)}" | category="${String(c.category)}" | listeners=${Number(
          c.active_listeners || 0
        )} | description="${String(c.description || '').slice(0, 120)}"`
    )
    .join('\n');

  const campaignsMenu = ecosystem.activeCampaigns
    .map((c) => `- id=${Number(c.id)} | brand="${String(c.brand_name)}" | title="${String(c.title)}"`)
    .join('\n');

  const decisionParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
  if (imagePart) decisionParts.push(imagePart);
  decisionParts.push({
    text: `You are the AI Adverts & Placement Director for Zoin Radio in Zambia.
An admin uploaded this image into the Adverts Image Pool:
- Pool Asset ID: #${poolItem.id}
- Admin Label: "${poolItem.label || 'Pool Upload'}"
${poolItem.brandHint ? `- Brand Hint: "${poolItem.brandHint}"` : ''}
${poolItem.notes ? `- Admin Notes: "${poolItem.notes}"` : ''}

Inspect the visual content of the image carefully (product, brand/logo, lifestyle mood, demographics, price/value vibe, colors, Zambian consumer fit).
Decide WHERE on Zoin Radio this advert will perform BEST and craft the complete live radio advert.

Active Radio Channels on Zoin:
${channelsMenu || '- slug="zoin-music" | name="Zoin Live Music Mix"'}

Allowed Zoin Radio Music Genres:
${CANONICAL_MUSIC_GENRES.join(', ')}

Active Reward Campaigns (optional match):
${campaignsMenu || '(none active)'}

Return strict JSON with:
- detectedBrand: exact brand/company name (from image or hint, or clean Zambian product brand)
- title: punchy 3-7 word advert headline tailored to the image
- body: concise 1-2 sentence promo copy tuned for Zambian shoppers & listeners
- suggestedCode: crisp uppercase 6-10 alphanumeric promo claim code
- juzzupReward: integer 1..5 appropriate for this offer
- targetChannelSlugs: array of 1 to 3 channel slugs from the Active Radio Channels list where this advert will achieve the highest listener engagement & conversion
- matchedGenres: array of 1 to 3 canonical music genres chosen ONLY from [${CANONICAL_MUSIC_GENRES.join(', ')}]
- matchedCampaignId: matching active campaign ID integer from the list above, or null if standalone
- placementRationale: 2 clear sentences explaining to the admin WHY you chose those specific radio channels & music genres for this image (audience fit, listening mindset, mood)
- musicCorrelationNote: 1 crisp sentence explaining how the advert flows with those music genres
- voiceoverScript: natural 25-35 word Zambian radio commercial script ready for broadcast
- searchQuery: 1 short web search query (including "Zambia") to enrich/verify real product info if applicable`,
  });

  const decisionResp = await generateContentWithModelFallback(
    ai,
    (model) => ({
      model,
      contents: { parts: decisionParts },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            detectedBrand: { type: Type.STRING },
            title: { type: Type.STRING },
            body: { type: Type.STRING },
            suggestedCode: { type: Type.STRING },
            juzzupReward: { type: Type.INTEGER },
            targetChannelSlugs: { type: Type.ARRAY, items: { type: Type.STRING } },
            matchedGenres: { type: Type.ARRAY, items: { type: Type.STRING } },
            matchedCampaignId: { type: Type.INTEGER, nullable: true },
            placementRationale: { type: Type.STRING },
            musicCorrelationNote: { type: Type.STRING },
            voiceoverScript: { type: Type.STRING },
            searchQuery: { type: Type.STRING },
          },
          required: [
            'detectedBrand',
            'title',
            'body',
            'suggestedCode',
            'targetChannelSlugs',
            'matchedGenres',
            'placementRationale',
            'musicCorrelationNote',
          ],
        },
      },
    }),
    ['gemini-4-hydrogen', 'gemini-4-neon'],
    { timeoutMs: 30_000, cooldownMs: 60_000 }
  );

  const parsed = JSON.parse((decisionResp.text || '{}').trim()) as {
    detectedBrand?: string;
    title?: string;
    body?: string;
    suggestedCode?: string;
    juzzupReward?: number;
    targetChannelSlugs?: string[];
    matchedGenres?: string[];
    matchedCampaignId?: number | null;
    placementRationale?: string;
    musicCorrelationNote?: string;
    voiceoverScript?: string;
    searchQuery?: string;
  };

  const validChannelSlugs = new Set(ecosystem.channels.map((c) => String(c.slug)));
  const chosenChannels = Array.from(
    new Set((parsed.targetChannelSlugs || []).map((s) => String(s || '').trim()).filter((s) => validChannelSlugs.has(s)))
  ).slice(0, 3);
  if (chosenChannels.length === 0) {
    chosenChannels.push(validChannelSlugs.has('zoin-music') ? 'zoin-music' : String(ecosystem.channels[0]?.slug || 'zoin-music'));
  }

  const normalizedGenres = Array.from(
    new Set(
      (parsed.matchedGenres && parsed.matchedGenres.length > 0 ? parsed.matchedGenres : ['Zed Afro-Pop', 'Zed Beats']).map(
        (g) => normalizeCanonicalGenre(g)
      )
    )
  ).slice(0, 3);

  let sources: TrendSourceLink[] = [];
  if (parsed.searchQuery?.trim()) {
    const web = await searchLiveWebSources([cleanAdvertSearchQuery(parsed.searchQuery)]).catch(() => ({
      factsText: '',
      sources: [] as TrendSourceLink[],
    }));
    sources = web.sources.slice(0, 4);
  }

  const brandName = (poolItem.brandHint || parsed.detectedBrand || poolItem.label || 'Zoin Partner').trim();
  const title = (parsed.title || `${brandName} Spotlight`).trim();
  const body = (parsed.body || poolItem.notes || `Discover ${brandName} live on Zoin Radio.`).trim();
  const claimCode = (parsed.suggestedCode || `ZOIN${poolItem.id}AD`)
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 12);
  const juzzupReward = Math.max(1, Math.min(10, Number(parsed.juzzupReward || 2)));
  const placementRationale = (
    parsed.placementRationale ||
    `Matched visually to ${chosenChannels.join(', ')} and ${normalizedGenres.join(' / ')} listeners for highest conversion.`
  ).trim();
  const musicCorrelationNote = (
    parsed.musicCorrelationNote || `Pairs naturally during ${normalizedGenres.join(' & ')} sessions.`
  ).trim();

  const validCampIds = new Set(ecosystem.activeCampaigns.map((c) => Number(c.id)));
  const campaignId =
    parsed.matchedCampaignId && validCampIds.has(Number(parsed.matchedCampaignId))
      ? Number(parsed.matchedCampaignId)
      : (ecosystem.activeCampaigns[0] ? Number(ecosystem.activeCampaigns[0].id) : null);

  let audioUrl: string | null = null;
  let durationSec = 30;
  if (params.synthesizeAudio) {
    try {
      const spot = await generateAiAdSpotWithGemini({
        brandName,
        title,
        scriptPrompt: parsed.voiceoverScript?.trim() || `${body} ${musicCorrelationNote}`,
        durationSec: 30,
        voiceStyle: 'energetic',
        bedPreset: 'afropop',
        autoDuck: true,
        addSweeper: true,
        claimCode,
      });
      audioUrl = spot.audioUrl;
      durationSec = spot.durationSec;
    } catch {
      audioUrl = null;
    }
  }

  const ins = params.db
    .prepare(
      `INSERT INTO radio_adverts (
         campaign_id, brand_name, title, body, image_url, audio_url, duration_sec,
         claim_code, juzzup_reward, source_urls_json, gallery_images_json,
         matched_genres_json, music_correlation_note, target_channel_slugs_json,
         placement_rationale, ai_prompt, is_active, approval_status, created_by
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'pending_review', ?)`
    )
    .run(
      campaignId,
      brandName,
      title,
      body,
      poolItem.imageUrl,
      audioUrl,
      durationSec,
      claimCode,
      juzzupReward,
      JSON.stringify(sources),
      JSON.stringify([poolItem.imageUrl]),
      JSON.stringify(normalizedGenres),
      musicCorrelationNote,
      JSON.stringify(chosenChannels),
      placementRationale,
      `pool:#${poolItem.id}`,
      params.adminId
    );

  const advertId = Number(ins.lastInsertRowid);
  params.db
    .prepare(
      `INSERT INTO settings (key, value, description)
       VALUES ('default_radio_adverts_seeded', '1', 'Marks initial starter radio adverts as already provisioned'),
              ('default_mtn_advert_seeded', '1', 'Marks initial starter MTN advert as already provisioned')
       ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
    )
    .run();

  markAdvertPoolItemUsed(params.db, poolItem.id, {
    advertId,
    placementChannelSlugs: chosenChannels,
    placementRationale,
    aiAnalysis: {
      detectedBrand: brandName,
      matchedGenres: normalizedGenres,
      targetChannelSlugs: chosenChannels,
      campaignId,
    },
  });

  writeAuditLog(params.db, params.adminId, 'admin_ai', 'AI_POOL_CREATE_ADVERT', 'radio_advert', advertId, {
    poolId: poolItem.id,
    brandName,
    title,
    targetChannelSlugs: chosenChannels,
    matchedGenres: normalizedGenres,
    placementRationale,
  });

  return {
    poolId: poolItem.id,
    advertId,
    brandName,
    title,
    body,
    claimCode,
    juzzupReward,
    imageUrl: poolItem.imageUrl,
    audioUrl,
    targetChannelSlugs: chosenChannels,
    matchedGenres: normalizedGenres,
    placementRationale,
    musicCorrelationNote,
    campaignId,
    sources,
  };
}

function resolvePresenterPersonaByName(nameOrVoice?: string | null, fallbackIndex = 0): PresenterPersona {
  if (nameOrVoice) {
    const q = String(nameOrVoice).trim().toLowerCase();
    const match = RADIO_PRESENTERS.find(
      (p) => p.name.toLowerCase() === q || p.voice.toLowerCase() === q || p.name.toLowerCase().includes(q)
    );
    if (match) return match;
  }
  return RADIO_PRESENTERS[Math.abs(fallbackIndex) % RADIO_PRESENTERS.length];
}

function selectMusicTracksFromPool(
  musicPoolTracks: Array<Record<string, unknown>>,
  requestedIds: unknown[],
  genreFocus?: string | null,
  offsetSeed = 0,
  targetCount = 4
): number[] {
  const validPool = musicPoolTracks
    .map((t) => ({
      id: Number(t.id),
      genre: String(t.genre || ''),
      plays: Number(t.plays_count || 0),
    }))
    .filter((t) => Number.isInteger(t.id) && t.id > 0);
  if (validPool.length === 0) return [];

  const validIdSet = new Set(validPool.map((t) => t.id));
  const picked: number[] = [];
  for (const raw of requestedIds || []) {
    const id = Number(raw);
    if (Number.isInteger(id) && validIdSet.has(id) && !picked.includes(id)) {
      picked.push(id);
    }
  }

  if (picked.length < targetCount) {
    const needle = String(genreFocus || '').toLowerCase();
    const genreMatches = needle
      ? validPool.filter((t) => t.genre.toLowerCase().includes(needle) || needle.includes(t.genre.toLowerCase()))
      : [];
    const rotatedGenre = genreMatches.length
      ? genreMatches.map((_, idx) => genreMatches[(idx + offsetSeed) % genreMatches.length])
      : [];
    const rotatedPool = validPool.map((_, idx) => validPool[(idx + offsetSeed) % validPool.length]);

    for (const cand of [...rotatedGenre, ...rotatedPool]) {
      if (picked.length >= targetCount) break;
      if (!picked.includes(cand.id)) picked.push(cand.id);
    }
  }

  return picked.slice(0, targetCount);
}

export async function generateTwoDayProgramPlanWithGemini(
  db: DatabaseSync,
  adminId: number,
  options?: {
    focusArea?: string;
    slotsPerDay?: number;
    dayNumber?: 1 | 2;
    adminFeedback?: string;
    trendContextSummary?: string;
    sources?: TrendSourceLink[];
  }
): Promise<{
  day1Date: string;
  day2Date: string;
  createdSlots: HydratedTwoDaySlot[];
  summary: ReturnType<typeof listTwoDayProgramSchedule>['summary'];
  sources: TrendSourceLink[];
}> {
  const ai = getAiClient();
  const ecosystem = buildRadioEcosystemSnapshot(db);
  const day1Date = getLusakaCatDateYmd(0);
  const day2Date = getLusakaCatDateYmd(1);
  const targetDay = options?.dayNumber === 1 || options?.dayNumber === 2 ? options.dayNumber : null;
  const slotsPerDay = Math.max(3, Math.min(6, Number(options?.slotsPerDay || 5)));

  let trendText = (options?.trendContextSummary || '').trim();
  const sources: TrendSourceLink[] = [...(options?.sources || [])];

  if (!trendText) {
    try {
      const channelsCtx = ecosystem.channels
        .map((c) => `${String(c.slug)} (${String(c.name)} — ${String(c.category)})`)
        .join('\n');
      const trendQueryFocus = options?.adminFeedback
        ? `${options?.focusArea || 'Zambia'} — ${options.adminFeedback}`
        : options?.focusArea || 'all';
      const trendOut = await searchZambiaSocialTrendsWithGemini({
        focusArea: trendQueryFocus,
        channelsContext: channelsCtx,
      });
      trendText =
        `${trendOut.summary}\n` +
        trendOut.trends
          .map(
            (t) =>
              `- [${t.platformOrSource}] ${t.topicTitle} -> recommended channel: ${t.recommendedChannelSlug}: ${t.suggested30MinAngle}`
          )
          .join('\n');
      for (const s of trendOut.sources) {
        if (!sources.some((x) => x.uri === s.uri)) sources.push(s);
      }
    } catch {
      trendText = 'Fresh Zambian daily conversations: mobile payments, Copperbelt youth music, agribusiness tips, and FAZ football.';
    }
  }

  const activeChannels = ecosystem.channels.filter(
    (c) => Number(c.is_active) === 1 && String(c.slug) !== 'zoin-main-news'
  );
  const channelMenu = activeChannels
    .map(
      (c) =>
        `- slug="${String(c.slug)}" | name="${String(c.name)}" | category="${String(c.category)}" | format="${String(
          c.format
        )}" | mode="${String(c.interaction_mode || 'ai_dual')}" | language="${String(c.language_focus || 'English')}"`
    )
    .join('\n');

  const presenterMenu = RADIO_PRESENTERS.map(
    (p) => `- name="${p.name}" | voice="${p.voice}" | role="${p.tagline}" | style="${p.style}"`
  ).join('\n');

  const musicMenu = ecosystem.musicPoolTracks
    .slice(0, 60)
    .map(
      (t) =>
        `- trackId=${Number(t.id)} | title="${String(t.title)}" | artist="${String(
          t.artist_name
        )}" | genre="${String(t.genre)}" | bpm=${Number(t.bpm || 108)}`
    )
    .join('\n');

  const advertsMenu = ecosystem.activeAdverts
    .filter((a) => Number(a.is_active) === 1)
    .map(
      (a) =>
        `- advertId=${Number(a.id)} | brand="${String(a.brand_name)}" | title="${String(
          a.title
        )}" | targets=${String(a.target_channel_slugs_json || '[]')}`
    )
    .join('\n');

  const daysInstruction =
    targetDay === 1
      ? `Schedule EXACTLY ${slotsPerDay} flagship shows ONLY for Day 1 (${day1Date}, Today CAT) with dayNumber=1.`
      : targetDay === 2
      ? `Schedule EXACTLY ${slotsPerDay} flagship shows ONLY for Day 2 (${day2Date}, Tomorrow CAT) with dayNumber=2.`
      : `Schedule EXACTLY ${slotsPerDay} flagship shows for Day 1 (${day1Date}) AND ${slotsPerDay} distinct follow-up shows for Day 2 (${day2Date}) (${
          slotsPerDay * 2
        } total shows).`;

  const prompt = `You are the Autonomous Chief Broadcast Program Director for Zoin Radio Zambia.
Build a complete advance broadcast schedule from online Zambian trends and the admin's uploaded Music Pool so the admin only needs to visually review and approve each show (or tell you to redo it).

${daysInstruction}
Use prime Zambian CAT windows (07:00–07:30 CAT, 10:00–10:30 CAT, 13:00–13:30 CAT, 17:00–17:30 CAT, 20:00–20:30 CAT).
${options?.adminFeedback ? `\nIMPORTANT ADMIN REDO FEEDBACK TO FOLLOW:\n"${options.adminFeedback}"\n` : ''}

Live Online Zambian Trend Research:
${trendText}

Active Radio Channels (pick channelSlug strictly from here):
${channelMenu || '- slug="zoin-music" | name="Zoin Live Music Mix"'}

Official Presenter Roster (assign presenterName strictly from these names; cohostName optional):
${presenterMenu}

Admin-Uploaded Music Pool Catalog (CRITICAL: pick 4 to 5 trackIds STRICTLY from this list for Music Shows and 3 to 4 matching tracks for talk shows):
${musicMenu || '(empty catalog — return [])'}

Active Adverts Inventory (pick 1-2 matching advertIds where appropriate):
${advertsMenu || '(none active)'}

Rules:
- Each day MUST include dedicated **Music Show(s)** on \`zoin-music\` or any other \`music_mix\` channel pulling top tracks directly from the Music Pool, AND **>= 30-minute discussion shows** (30 to 45 minutes — NEVER less than 30 minutes) across \`podcast_talk\` channels grounded in the online research above.
- Mix live **Adverts** from Active Adverts Inventory directly into talk & music shows (assign 1-2 matching \`advertIds\` per show and include an explicit mid-show Advert Spot break cue inside the timed segments).
- Rotate channels, presenters, and music tracks thoughtfully across Day 1 and Day 2 so no two consecutive shows sound identical.
- Include 4 timed segments totaling AT LEAST 30 minutes per show (minimum 30m) so every talk/music show runs as a complete broadcast.
- Explain clearly in musicRationale why the selected musicPool trackIds fit the show.

Return strict JSON: { shows: [...] }.`;

  const resp = await generateContentWithModelFallback(
    ai,
    (model) => ({
      model,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            shows: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  dayNumber: { type: Type.INTEGER },
                  slotIndex: { type: Type.INTEGER },
                  timeWindow: { type: Type.STRING },
                  channelSlug: { type: Type.STRING },
                  showTitle: { type: Type.STRING },
                  topicSummary: { type: Type.STRING },
                  presenterName: { type: Type.STRING },
                  cohostName: { type: Type.STRING, nullable: true },
                  interactionMode: { type: Type.STRING },
                  musicTrackIds: { type: Type.ARRAY, items: { type: Type.INTEGER } },
                  musicGenreFocus: { type: Type.STRING },
                  musicRationale: { type: Type.STRING },
                  advertIds: { type: Type.ARRAY, items: { type: Type.INTEGER } },
                  trendSourceNote: { type: Type.STRING },
                  segments: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        window: { type: Type.STRING },
                        title: { type: Type.STRING },
                        durationMinutes: { type: Type.INTEGER },
                        talkingPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
                        presenterCue: { type: Type.STRING },
                      },
                      required: ['window', 'title', 'durationMinutes', 'talkingPoints', 'presenterCue'],
                    },
                  },
                },
                required: [
                  'dayNumber',
                  'slotIndex',
                  'timeWindow',
                  'channelSlug',
                  'showTitle',
                  'topicSummary',
                  'presenterName',
                  'musicTrackIds',
                  'musicGenreFocus',
                  'musicRationale',
                ],
              },
            },
          },
          required: ['shows'],
        },
      },
    }),
    ['gemini-4-hydrogen', 'gemini-4-neon'],
    { timeoutMs: 42_000, cooldownMs: 60_000 }
  );

  const parsed = JSON.parse((resp.text || '{}').trim()) as {
    shows?: Array<Record<string, unknown>>;
  };

  const validAdvertIdSet = new Set(ecosystem.activeAdverts.map((a) => Number(a.id)));
  const rawShows = Array.isArray(parsed.shows) ? parsed.shows : [];
  const defaultWindows = ['07:00–07:30 CAT', '10:00–10:30 CAT', '13:00–13:30 CAT', '17:00–17:30 CAT', '20:00–20:30 CAT', '22:00–22:30 CAT'];

  const touchedSlotIds: number[] = [];

  for (let i = 0; i < rawShows.length; i += 1) {
    const s = rawShows[i];
    const dayNumber: 1 | 2 = Number(s.dayNumber) === 2 ? 2 : 1;
    const scheduleDate = dayNumber === 2 ? day2Date : day1Date;
    const slotIndex = Math.max(1, Math.min(8, Number(s.slotIndex || (i % slotsPerDay) + 1)));
    const timeWindow = String(s.timeWindow || defaultWindows[(slotIndex - 1) % defaultWindows.length]).trim();

    const chSlug = String(s.channelSlug || '').trim().toLowerCase();
    const channelRow =
      activeChannels.find((c) => String(c.slug).toLowerCase() === chSlug) ||
      activeChannels[i % Math.max(1, activeChannels.length)];
    if (!channelRow) continue;

    const channelId = Number(channelRow.id);
    const presenter = resolvePresenterPersonaByName(s.presenterName ? String(s.presenterName) : null, i);
    const mode: 'ai_dual' | 'ai_live_interview' =
      s.interactionMode === 'ai_live_interview' || String(channelRow.interaction_mode) === 'ai_live_interview'
        ? 'ai_live_interview'
        : 'ai_dual';

    let cohost: PresenterPersona | null = null;
    if (mode === 'ai_dual') {
      const requestedCohost = s.cohostName ? String(s.cohostName).trim() : '';
      const cand = resolvePresenterPersonaByName(requestedCohost || null, i + 1);
      cohost = cand.name === presenter.name ? RADIO_PRESENTERS[(RADIO_PRESENTERS.indexOf(presenter) + 1) % RADIO_PRESENTERS.length] : cand;
    }

    const genreFocus = String(s.musicGenreFocus || 'Zed Afro-Pop').trim();
    const trackIds = selectMusicTracksFromPool(
      ecosystem.musicPoolTracks,
      Array.isArray(s.musicTrackIds) ? s.musicTrackIds : [],
      genreFocus,
      i * 3,
      4
    );

    const advertIds = (Array.isArray(s.advertIds) ? s.advertIds : [])
      .map(Number)
      .filter((id) => validAdvertIdSet.has(id))
      .slice(0, 3);
    if (advertIds.length === 0 && ecosystem.activeAdverts.length > 0) {
      advertIds.push(Number(ecosystem.activeAdverts[i % ecosystem.activeAdverts.length].id));
    }

    const showTitle = String(s.showTitle || `${String(channelRow.name)} Trending 30m`).trim();
    const topicSummary = String(s.topicSummary || showTitle).trim();

    const rawSegs = Array.isArray(s.segments) ? (s.segments as Array<Record<string, unknown>>) : [];
    const segments: TopicSegmentBlock[] =
      rawSegs.length > 0
        ? rawSegs.slice(0, 4).map((seg, idx) => ({
            window: String(seg.window || ['00:00–06:00', '06:00–16:00', '16:00–24:00', '24:00–30:00'][idx % 4]),
            title: String(seg.title || `Segment ${idx + 1}`),
            durationMinutes: Math.max(5, Math.min(18, Number(seg.durationMinutes || [6, 10, 8, 6][idx % 4]))),
            talkingPoints: Array.isArray(seg.talkingPoints)
              ? seg.talkingPoints.map(String).filter(Boolean)
              : [topicSummary.slice(0, 140)],
            presenterCue: String(seg.presenterCue || `${presenter.name} drives conversation naturally.`),
          }))
        : [
            {
              window: '00:00–06:00',
              title: 'Viral Open & Song Intro',
              durationMinutes: 6,
              talkingPoints: [topicSummary],
              presenterCue: `${presenter.name} welcomes listeners on Day ${dayNumber}.`,
            },
            {
              window: '06:00–16:00',
              title: 'Main Trend Breakdown',
              durationMinutes: 10,
              talkingPoints: [String(s.trendSourceNote || 'Local Zambian perspectives')],
              presenterCue: `${presenter.name}${cohost ? ` & ${cohost.name}` : ''} unpack local angles.`,
            },
            {
              window: '16:00–24:00',
              title: 'Listener Voices, Music & Advert Spot',
              durationMinutes: 8,
              talkingPoints: ['Live shoutouts, social replies & mid-show sponsor advert break'],
              presenterCue: `Cue ${genreFocus} rotation and play scheduled sponsor advert break cleanly.`,
            },
            {
              window: '24:00–30:00',
              title: 'Takeaways & Closing Spot',
              durationMinutes: 6,
              talkingPoints: ['Actionable wrap-up, promo code reminder & next show teaser'],
              presenterCue: 'Deliver advert tie-in and sign off cleanly.',
            },
          ];

    const segSum = segments.reduce((sum, seg) => sum + Number(seg.durationMinutes || 0), 0);
    if (segSum < 30 && segments.length > 0) {
      segments[segments.length - 1].durationMinutes += 30 - segSum;
    }
    const showDurationMinutes = Math.max(
      30,
      segments.reduce((sum, seg) => sum + Number(seg.durationMinutes || 0), 0)
    );

    const scriptGuidance = [
      `=== ${showDurationMinutes}-MINUTE SHOW (${scheduleDate} · ${timeWindow}) ===`,
      `Host: ${presenter.name} (${presenter.voice})${cohost ? ` & ${cohost.name} (${cohost.voice})` : ''}`,
      `Music Mix (${genreFocus}): Track IDs [${trackIds.join(', ')}] — ${String(s.musicRationale || '')}`,
      advertIds.length > 0 ? `Embedded Advert IDs: [${advertIds.join(', ')}]` : '',
      ...segments.map(
        (seg) => `[${seg.window} · ${seg.durationMinutes}m] ${seg.title}: ${seg.talkingPoints.join(' | ')} (Cue: ${seg.presenterCue})`
      ),
    ]
      .filter(Boolean)
      .join('\n');

    const topicId = insert30MinChannelTopic(db, {
      channelId,
      title: showTitle,
      topicBrief: topicSummary,
      scriptGuidance,
      segments,
      trendSources: sources.slice(0, 4),
      hourSlot: `Day ${dayNumber} · ${timeWindow}`,
      interactionMode: mode,
      coverImageUrl: channelRow.cover_image_url ? String(channelRow.cover_image_url) : null,
      createdBy: adminId,
      durationMinutes: showDurationMinutes,
      presenterName: presenter.name,
      presenterVoice: presenter.voice,
      cohostName: cohost?.name || null,
      cohostVoice: cohost?.voice || null,
      scheduledDate: scheduleDate,
      scheduledDayIndex: dayNumber,
      musicTrackIds: trackIds,
    });

    const slotId = upsertTwoDayProgramSlot(db, {
      dayNumber,
      scheduleDate,
      slotIndex,
      timeWindow,
      channelId,
      topicId,
      showTitle,
      topicSummary,
      durationMinutes: showDurationMinutes,
      presenterName: presenter.name,
      presenterVoice: presenter.voice,
      cohostName: cohost?.name || null,
      cohostVoice: cohost?.voice || null,
      interactionMode: mode,
      musicTrackIds: trackIds,
      musicGenreFocus: genreFocus,
      musicRationale: String(s.musicRationale || `${genreFocus} cuts chosen to energize ${timeWindow}`),
      advertIds,
      trendSourceNote: s.trendSourceNote ? String(s.trendSourceNote) : null,
      adminStatus: 'pending_review',
      createdBy: adminId,
    });

    if (slotId > 0) touchedSlotIds.push(slotId);
  }

  writeAuditLog(db, adminId, 'admin_ai', 'AI_GENERATE_2DAY_SCHEDULE', 'ai_2day_program_schedule', `${day1Date}_${day2Date}`, {
    slotsCreated: touchedSlotIds.length,
    day1Date,
    day2Date,
  });

  const fullSchedule = listTwoDayProgramSchedule(db);
  const createdSlots = fullSchedule.slots.filter((sl) => touchedSlotIds.includes(sl.id));

  return {
    day1Date: fullSchedule.day1Date,
    day2Date: fullSchedule.day2Date,
    createdSlots: createdSlots.length > 0 ? createdSlots : fullSchedule.slots,
    summary: fullSchedule.summary,
    sources: sources.slice(0, 8),
  };
}

export async function regenerateSingleTwoDaySlotWithGemini(
  db: DatabaseSync,
  adminId: number,
  slotId: number,
  adminFeedback?: string
): Promise<{
  slot: HydratedTwoDaySlot;
  schedule: ReturnType<typeof listTwoDayProgramSchedule>;
  sources: TrendSourceLink[];
}> {
  const ai = getAiClient();
  const existingRow = db
    .prepare(
      `SELECT s.*, c.slug AS channel_slug, c.name AS channel_name, c.category AS channel_category,
              c.format AS channel_format, c.interaction_mode AS channel_mode,
              c.language_focus AS channel_language, c.cover_image_url AS channel_cover_url,
              c.sponsor_name AS channel_sponsor_name
       FROM ai_2day_program_schedule s
       JOIN radio_channels c ON c.id = s.channel_id
       WHERE s.id = ?`
    )
    .get(slotId) as Record<string, unknown> | undefined;

  if (!existingRow) {
    throw new Error(`Scheduled show slot #${slotId} not found`);
  }

  const ecosystem = buildRadioEcosystemSnapshot(db);
  const channelSlug = String(existingRow.channel_slug);
  const channelName = String(existingRow.channel_name);
  const channelCategory = String(existingRow.channel_category);
  const isMusicChannel = String(existingRow.channel_format) === 'music_mix' || channelSlug === 'zoin-music';
  const dayNumber: 1 | 2 = Number(existingRow.day_number) === 2 ? 2 : 1;
  const scheduleDate = String(existingRow.schedule_date || getLusakaCatDateYmd(dayNumber - 1));
  const timeWindow = String(existingRow.time_window || '10:00–10:30 CAT');

  const feedbackText = (adminFeedback || '').trim();
  const sources: TrendSourceLink[] = [];
  let trendResearchSummary = '';

  try {
    const focus = feedbackText
      ? `${channelCategory} ${feedbackText}`
      : isMusicChannel
      ? 'Zambian music, Copperbelt Lusaka artists, viral TikTok Zambia songs'
      : `${channelCategory} Zambia news & social media trends`;
    const trendOut = await searchZambiaSocialTrendsWithGemini({
      focusArea: focus,
      channelsContext: `${channelSlug} (${channelName} — ${channelCategory})`,
    });
    trendResearchSummary =
      `${trendOut.summary}\n` +
      trendOut.trends.map((t) => `- [${t.platformOrSource}] ${t.topicTitle}: ${t.suggested30MinAngle}`).join('\n');
    sources.push(...trendOut.sources);
  } catch {
    trendResearchSummary = feedbackText || `Fresh Zambian ${channelCategory} angle for ${channelName}.`;
  }

  let previousTrackIds: number[] = [];
  try {
    previousTrackIds = JSON.parse(String(existingRow.music_track_ids_json || '[]')) as number[];
  } catch {}

  const musicMenu = ecosystem.musicPoolTracks
    .slice(0, 60)
    .map(
      (t) =>
        `- trackId=${Number(t.id)} | title="${String(t.title)}" | artist="${String(
          t.artist_name
        )}" | genre="${String(t.genre)}" | bpm=${Number(t.bpm || 108)}`
    )
    .join('\n');

  const presenterMenu = RADIO_PRESENTERS.map(
    (p) => `- name="${p.name}" | voice="${p.voice}" | role="${p.tagline}"`
  ).join('\n');

  const prompt = `You are regenerating ONE scheduled 30-minute radio show for Zoin Radio Zambia because the admin requested a redo.

Previous Show (DO NOT simply repeat it — replace it with a genuinely fresh show):
- Channel: ${channelName} (@${channelSlug} · ${isMusicChannel ? 'MUSIC MIX SHOW' : '30-MIN TALK & DISCUSSION SHOW'})
- Date & Window: Day ${dayNumber} (${scheduleDate}) · ${timeWindow}
- Previous Title: "${String(existingRow.show_title)}"
- Previous Presenter: ${String(existingRow.presenter_name)}
- Previous Track IDs: [${previousTrackIds.join(', ')}]

Admin Redo Instruction:
"${feedbackText || 'Create a completely fresh, more engaging show angle from current online Zambian data and pick a fresh track rotation from the Music Pool.'}"

Live Online Zambian Research:
${trendResearchSummary}

Presenter Roster (pick strictly from here):
${presenterMenu}

Admin-Uploaded Music Pool Catalog (pick ${isMusicChannel ? '4 to 6' : '3 to 4'} trackIds strictly from here):
${musicMenu || '(empty catalog — return [])'}

Return strict JSON for this single refreshed 30-minute show: { showTitle, topicSummary, presenterName, cohostName, musicTrackIds, musicGenreFocus, musicRationale, trendSourceNote, segments (4 blocks totaling 30 mins) }.`;

  const resp = await generateContentWithModelFallback(
    ai,
    (model) => ({
      model,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            showTitle: { type: Type.STRING },
            topicSummary: { type: Type.STRING },
            presenterName: { type: Type.STRING },
            cohostName: { type: Type.STRING, nullable: true },
            musicTrackIds: { type: Type.ARRAY, items: { type: Type.INTEGER } },
            musicGenreFocus: { type: Type.STRING },
            musicRationale: { type: Type.STRING },
            trendSourceNote: { type: Type.STRING },
            segments: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  window: { type: Type.STRING },
                  title: { type: Type.STRING },
                  durationMinutes: { type: Type.INTEGER },
                  talkingPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
                  presenterCue: { type: Type.STRING },
                },
                required: ['window', 'title', 'durationMinutes', 'talkingPoints', 'presenterCue'],
              },
            },
          },
          required: [
            'showTitle',
            'topicSummary',
            'presenterName',
            'musicTrackIds',
            'musicGenreFocus',
            'musicRationale',
            'segments',
          ],
        },
      },
    }),
    ['gemini-4-hydrogen', 'gemini-4-neon'],
    { timeoutMs: 28_000, cooldownMs: 60_000 }
  );

  const parsed = JSON.parse((resp.text || '{}').trim()) as Record<string, unknown>;
  const presenter = resolvePresenterPersonaByName(
    parsed.presenterName ? String(parsed.presenterName) : null,
    slotId + 1
  );
  const mode: 'ai_dual' | 'ai_live_interview' =
    String(existingRow.channel_mode || existingRow.interaction_mode) === 'ai_live_interview'
      ? 'ai_live_interview'
      : 'ai_dual';

  let cohost: PresenterPersona | null = null;
  if (mode === 'ai_dual') {
    const requestedCohost = parsed.cohostName ? String(parsed.cohostName).trim() : '';
    const cand = resolvePresenterPersonaByName(requestedCohost || null, slotId + 2);
    cohost =
      cand.name === presenter.name
        ? RADIO_PRESENTERS[(RADIO_PRESENTERS.indexOf(presenter) + 1) % RADIO_PRESENTERS.length]
        : cand;
  }

  const genreFocus = String(parsed.musicGenreFocus || existingRow.music_genre_focus || 'Zed Afro-Pop').trim();
  const trackIds = selectMusicTracksFromPool(
    ecosystem.musicPoolTracks,
    Array.isArray(parsed.musicTrackIds) ? parsed.musicTrackIds : [],
    genreFocus,
    slotId + 3,
    isMusicChannel ? 5 : 4
  );

  const showTitle = String(parsed.showTitle || `${channelName} Refreshed 30m`).trim();
  const topicSummary = String(parsed.topicSummary || showTitle).trim();
  const rawSegs = Array.isArray(parsed.segments) ? (parsed.segments as Array<Record<string, unknown>>) : [];
  const segments: TopicSegmentBlock[] =
    rawSegs.length > 0
      ? rawSegs.slice(0, 4).map((seg, idx) => ({
          window: String(seg.window || ['00:00–06:00', '06:00–16:00', '16:00–24:00', '24:00–30:00'][idx % 4]),
          title: String(seg.title || `Segment ${idx + 1}`),
          durationMinutes: Math.max(4, Math.min(14, Number(seg.durationMinutes || [6, 10, 8, 6][idx % 4]))),
          talkingPoints: Array.isArray(seg.talkingPoints)
            ? seg.talkingPoints.map(String).filter(Boolean)
            : [topicSummary.slice(0, 140)],
          presenterCue: String(seg.presenterCue || `${presenter.name} leads with energy.`),
        }))
      : [
          { window: '00:00–06:00', title: 'Fresh Opening & Hook', durationMinutes: 6, talkingPoints: [topicSummary], presenterCue: `${presenter.name} opens cleanly.` },
          { window: '06:00–16:00', title: 'Core Discussion', durationMinutes: 10, talkingPoints: [feedbackText || 'Live Zambian context'], presenterCue: 'Share local examples.' },
          { window: '16:00–24:00', title: 'Music & Listeners', durationMinutes: 8, talkingPoints: ['Track spin & shoutouts'], presenterCue: 'Cue Music Pool track.' },
          { window: '24:00–30:00', title: 'Wrap & Takeaways', durationMinutes: 6, talkingPoints: ['Key recap'], presenterCue: 'Close cleanly.' },
        ];

  const segSum = segments.reduce((sum, seg) => sum + Number(seg.durationMinutes || 0), 0);
  if (segSum < 30 && segments.length > 0) {
    segments[segments.length - 1].durationMinutes += 30 - segSum;
  }
  const slotDurationMinutes = Math.max(
    30,
    segments.reduce((sum, seg) => sum + Number(seg.durationMinutes || 0), 0)
  );

  const scriptGuidance = [
    `=== REFRESHED ${slotDurationMinutes}-MINUTE SHOW (${scheduleDate} · ${timeWindow}) ===`,
    feedbackText ? `Admin Redo Guidance: ${feedbackText}` : '',
    `Host: ${presenter.name} (${presenter.voice})${cohost ? ` & ${cohost.name} (${cohost.voice})` : ''}`,
    `Music Pool [${trackIds.join(', ')}] (${genreFocus})`,
    ...segments.map((seg) => `[${seg.window} · ${seg.durationMinutes}m] ${seg.title}: ${seg.talkingPoints.join(' | ')}`),
  ]
    .filter(Boolean)
    .join('\n');

  const newTopicId = insert30MinChannelTopic(db, {
    channelId: Number(existingRow.channel_id),
    title: showTitle,
    topicBrief: topicSummary,
    scriptGuidance,
    segments,
    trendSources: sources.slice(0, 4),
    hourSlot: `Day ${dayNumber} · ${timeWindow}`,
    interactionMode: mode,
    coverImageUrl: existingRow.channel_cover_url ? String(existingRow.channel_cover_url) : null,
    createdBy: adminId,
    durationMinutes: slotDurationMinutes,
    presenterName: presenter.name,
    presenterVoice: presenter.voice,
    cohostName: cohost?.name || null,
    cohostVoice: cohost?.voice || null,
    scheduledDate: scheduleDate,
    scheduledDayIndex: dayNumber,
    musicTrackIds: trackIds,
  });

  let existingAdvertIds: number[] = [];
  try {
    existingAdvertIds = JSON.parse(String(existingRow.advert_ids_json || '[]')) as number[];
  } catch {}
  if (existingAdvertIds.length === 0 && ecosystem.activeAdverts.length > 0) {
    existingAdvertIds = [Number(ecosystem.activeAdverts[slotId % ecosystem.activeAdverts.length].id)];
  }

  db.prepare(
    `UPDATE ai_2day_program_schedule
     SET topic_id = ?, show_title = ?, topic_summary = ?, duration_minutes = ?, presenter_name = ?, presenter_voice = ?,
         cohost_name = ?, cohost_voice = ?, music_track_ids_json = ?, music_genre_focus = ?,
         music_rationale = ?, advert_ids_json = ?, trend_source_note = ?,
         admin_status = 'pending_review', admin_note = NULL, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    newTopicId,
    showTitle,
    topicSummary,
    slotDurationMinutes,
    presenter.name,
    presenter.voice,
    cohost?.name || null,
    cohost?.voice || null,
    JSON.stringify(trackIds),
    genreFocus,
    String(parsed.musicRationale || `Refreshed ${genreFocus} rotation from Music Pool.`),
    JSON.stringify(existingAdvertIds),
    parsed.trendSourceNote ? String(parsed.trendSourceNote) : feedbackText || null,
    slotId
  );

  writeAuditLog(db, adminId, 'admin_ai', 'AI_REDO_2DAY_SLOT', 'ai_2day_program_schedule', slotId, {
    showTitle,
    presenterName: presenter.name,
    trackIds,
    adminFeedback: feedbackText || null,
  });
  checkpointDb(db);

  const schedule = listTwoDayProgramSchedule(db);
  const slot = schedule.slots.find((sl) => sl.id === slotId) || schedule.slots[0];
  return {
    slot,
    schedule,
    sources: sources.slice(0, 6),
  };
}

const adminTools: FunctionDeclaration[] = [
  {
    name: 'get_platform_summary',
    description:
      'Get live platform summary: active campaigns, pending approvals, pending cash-outs, backed liability, and under-review receipts.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'approve_campaign',
    description: 'Approve a paid campaign so it goes live for shoppers.',
    parameters: {
      type: Type.OBJECT,
      properties: { campaignId: { type: Type.INTEGER, description: 'ID of the paid campaign to approve' } },
      required: ['campaignId'],
    },
  },
  {
    name: 'settle_marketplace_round',
    description: 'Settle and close an open marketplace item bidding round, awarding winners and refunding losers.',
    parameters: {
      type: Type.OBJECT,
      properties: { itemId: { type: Type.INTEGER, description: 'ID of the marketplace item' } },
      required: ['itemId'],
    },
  },
  {
    name: 'settle_campaign',
    description: 'Settle a campaign and move remaining campaign GBuzz balances into shopper Main wallets.',
    parameters: {
      type: Type.OBJECT,
      properties: { campaignId: { type: Type.INTEGER, description: 'ID of the campaign to settle' } },
      required: ['campaignId'],
    },
  },
  {
    name: 'update_setting',
    description: 'Update an admin-configurable platform rate, cap, or fee in the settings table.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        key: { type: Type.STRING, description: 'Settings key (e.g. management_fee_pct, daily_scan_cap, radio_gbuzz_per_min)' },
        value: { type: Type.STRING, description: 'New string/numeric value' },
      },
      required: ['key', 'value'],
    },
  },
  {
    name: 'create_radio_advert_from_web',
    description:
      'Research a brand/product on the internet using live web search, generate a radio advert image and copy with AI, and post it live onto Zoin Radio with an optional claimable Juzzup promo code.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        topic: { type: Type.STRING, description: 'Product, brand, or campaign topic to look up on the internet (e.g. "Trade Kings Boom Detergent Zambia")' },
        brandName: { type: Type.STRING, description: 'Optional brand display name' },
        campaignId: { type: Type.INTEGER, description: 'Optional active campaign ID to fund Juzzup rewards when users claim the advert code' },
        claimCode: { type: Type.STRING, description: 'Optional claimable promo code shown inside the radio advert' },
        juzzupReward: { type: Type.INTEGER, description: 'Juzzup granted when a listener claims the code (default 1)' },
      },
      required: ['topic'],
    },
  },
  {
    name: 'list_tracks_and_covers',
    description:
      'List tracks and playlists in the music catalog with their IDs, titles, artists, genres, and current cover_image_url so you can see which album covers are missing or need online image URLs.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'find_and_set_album_cover',
    description:
      'Find a related image URL online FIRST and paste that HTTPS URL onto a track or playlist album cover. Only generates an AI cover as fallback if no verified online image URL is found (unless forceGenerate is true).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        trackId: { type: Type.INTEGER, description: 'ID of the track to update (preferred if updating a song cover)' },
        playlistId: { type: Type.INTEGER, description: 'ID of the playlist to update (if updating a playlist cover)' },
        trackTitle: { type: Type.STRING, description: 'Song title to match by name if trackId is not known' },
        searchQuery: { type: Type.STRING, description: 'Optional search query to find related online images' },
        directImageUrl: { type: Type.STRING, description: 'Optional verified https:// image URL to paste directly onto the album cover' },
        forceGenerate: { type: Type.BOOLEAN, description: 'Default false. Keep false so online image search runs FIRST.' },
      },
    },
  },
  {
    name: 'fill_missing_album_covers',
    description:
      'Check all tracks missing album covers, search online FIRST for related image URLs and paste them onto cover_image_url, and fall back to AI generation only when no verified online URL is found.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        includeExisting: { type: Type.BOOLEAN, description: 'If true, refreshes covers even on tracks that already have covers; default false.' },
      },
    },
  },
  // ==================== BROADCAST DIRECTOR & STUDIO SUITE TOOLS ====================
  {
    name: 'get_24h_broadcast_overview',
    description:
      'Inspect the full 24-hour Word-for-Word TTS Broadcast Script Pack state: packDate, current CAT hour, verbatimMode, 60-min clock, dynamic tokens ({{usd_zmw_rate}}, etc.), channels, news bulletins, active radio adverts, and compact summary of all 24 hours (0..23).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        channelSlug: { type: Type.STRING, description: 'Optional filter by channel slug (e.g. finance, sports-arena, town-hall)' },
      },
    },
  },
  {
    name: 'get_broadcast_hour_script',
    description: 'Read the complete word-for-word script (segments 1–4 + Ad Pods A/B/C) for a specific CAT hour (0..23).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        hourIndex: { type: Type.INTEGER, description: 'CAT hour index 0..23 (0 = 00:00–01:00 CAT, 23 = 23:00–24:00 CAT)' },
      },
      required: ['hourIndex'],
    },
  },
  {
    name: 'update_24h_broadcast_hour',
    description:
      'Update any CAT hour (0..23) in the 24-Hour Word-for-Word Broadcast Script Pack (channelSlug, showTitle, host names, languageFocus, interactionMode, segment1Script..segment4Script, podA..podC, useVerbatim, isActive) and clear stale audio cache for immediate playback.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        hourIndex: { type: Type.INTEGER, description: 'CAT hour index 0..23' },
        channelSlug: { type: Type.STRING, description: 'Channel slug (zoin-music, finance, agribusiness, tech-startups, campus-youth, copper-energy, sports-arena, gospel-inspiration, wellness-hustle, town-hall)' },
        showTitle: { type: Type.STRING },
        hostOneName: { type: Type.STRING },
        hostTwoName: { type: Type.STRING },
        isVoiceTrack: { type: Type.BOOLEAN },
        interactionMode: { type: Type.STRING, description: 'ai_dual or ai_live_interview' },
        languageFocus: { type: Type.STRING },
        segment1Script: { type: Type.STRING, description: ':00–:14 Cold Open & Verified Factual Feature (speaker: line format)' },
        segment2Script: { type: Type.STRING, description: ':15–:29 Deep-Dive Dialogue / Local Analysis' },
        segment3Script: { type: Type.STRING, description: ':30–:44 Interactive Listener Segment / Trivia / Voice Notes' },
        segment4Script: { type: Type.STRING, description: ':45–:59 Wrap-Up, Actionable Takeaway & Next-Hour Handover' },
        podA: { type: Type.STRING, description: ':14–:15 Ad Pod A cue' },
        podB: { type: Type.STRING, description: ':29–:30 Ad Pod B cue' },
        podC: { type: Type.STRING, description: ':44–:45 Ad Pod C cue' },
        useVerbatim: { type: Type.BOOLEAN },
        isActive: { type: Type.BOOLEAN },
      },
      required: ['hourIndex'],
    },
  },
  {
    name: 'generate_24h_broadcast_pack',
    description:
      'Generate a complete, verified 24-Hour (or selected hours) Word-for-Word TTS Broadcast Script Pack covering all 10 official Zoin Radio channels with optional live web research, following the Standard 60-Minute Clock & Ad Pods A/B/C, and save it directly to the live schedule.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        broadcastDate: { type: Type.STRING, description: 'Display broadcast date e.g. "Friday, December 11, 2026"' },
        themeOrFocus: { type: Type.STRING, description: 'Editorial theme, verified facts, or programming directive for the pack' },
        researchTopics: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'Optional live web search queries for factual grounding' },
        hourIndices: { type: Type.ARRAY, items: { type: Type.INTEGER }, description: 'Optional subset of CAT hours 0..23; omit to generate all 24 hours (0..23)' },
        includeLiveWebResearch: { type: Type.BOOLEAN, description: 'Default true. Searches live Zambian news & metrics before scripting.' },
        sponsorBrands: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'Sponsor brands to weave into Ad Pods A/B/C' },
      },
    },
  },
  {
    name: 'import_24h_broadcast_pack',
    description:
      'Import & activate a complete schema_version 2.1.0 24-Hour Broadcast Pack JSON (with 24 hourly blocks, adverts 15s/30s/45s spots, and Ad Pods) OR switch between the built-in presets ("dec_2026_v21" verified Dec 10 v2.1.0 pack, or "default" baseline pack).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        preset: { type: Type.STRING, description: 'Either "dec_2026_v21" (Dec 10 v2.1.0 revised pack + YELLO48/BOOM48) or "default"' },
        rawPackJson: { type: Type.STRING, description: 'Full JSON string conforming to schema_version 2.1.0 broadcast pack if provided by the admin' },
        packDate: { type: Type.STRING, description: 'Optional broadcast date label override' },
        verbatimMode: { type: Type.BOOLEAN, description: 'Set global verbatim TTS mode (default true)' },
      },
    },
  },
  {
    name: 'update_broadcast_clock_and_tokens',
    description:
      'Update broadcast clock settings (packDate, verbatimMode, catHourOverride 0..23 or blank for auto CAT, sixtyMinClock segment list) and/or live dynamic script tokens (e.g. usd_zmw_rate, inflation_rate, food_inflation_rate, non_food_inflation_rate, mpr_rate, mtn_ussd_code, super_league_top_standings, upcoming_super_league_fixtures, lusaka_traffic_status).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        packDate: { type: Type.STRING },
        verbatimMode: { type: Type.BOOLEAN },
        catHourOverride: { type: Type.INTEGER, description: '0..23 to lock CAT studio hour, or -1 to return to live automatic Lusaka CAT clock' },
        tokensJson: { type: Type.STRING, description: 'JSON object string of dynamic token key-value pairs, e.g. {"usd_zmw_rate":"K21.1420","mtn_ussd_code":"*117#"}' },
        sixtyMinClockJson: { type: Type.STRING, description: 'Optional JSON array string of 60-minute clock segments [{id,window,label,kind,durationSec,notes}]' },
      },
    },
  },
  {
    name: 'research_and_publish_news',
    description:
      'Research live verified facts via web search OR publish verified Zambian news bulletins (macro, tech, energy, sports, agriculture) into news_bulletins and optionally refresh dynamic broadcast tokens.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Topic to research on the internet (if headline/body are not provided verbatim)' },
        headline: { type: Type.STRING, description: 'Optional explicit headline to publish directly' },
        body: { type: Type.STRING, description: 'Optional explicit factual bulletin body' },
        region: { type: Type.STRING, description: 'Bulletin region tag (e.g. Zambia Macro, Copperbelt Energy, Tech & Social, Zambian Sports)' },
        tokensJson: { type: Type.STRING, description: 'Optional JSON object of dynamic tokens to update alongside bulletin' },
      },
    },
  },
  {
    name: 'create_or_update_ad_spot',
    description:
      'Create or update commercial radio advert spots (15s, 15s_soft, 30s, 45s) with claim code (e.g. YELLO48, BOOM48) and music genre correlation, and optionally assign them into podA/podB/podC across target CAT hours.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        campaignCode: { type: Type.STRING, description: 'Short uppercase code e.g. YELLO48, BOOM48' },
        advertiser: { type: Type.STRING, description: 'Brand name e.g. MTN Zambia, Trade Kings Boom' },
        spot15s: { type: Type.STRING },
        spot15sSoft: { type: Type.STRING },
        spot30s: { type: Type.STRING },
        spot45s: { type: Type.STRING },
        assignToHourIndices: { type: Type.ARRAY, items: { type: Type.INTEGER }, description: 'Optional CAT hours (0..23) where this spot rotates' },
      },
      required: ['campaignCode', 'advertiser'],
    },
  },
  {
    name: 'synthesize_broadcast_hour_tts',
    description:
      'Trigger immediate server-side Gemini multi-speaker WAV TTS synthesis for up to 3 CAT hours (0..23) so the audio plays instantaneously on air.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        hourIndices: {
          type: Type.ARRAY,
          items: { type: Type.INTEGER },
          description: 'Up to 3 CAT hour indices (0..23) to synthesize into multi-speaker WAV audio right now',
        },
      },
      required: ['hourIndices'],
    },
  },
  {
    name: 'manage_channel_or_topic',
    description:
      'Update an official Zoin Radio channel (sponsorName, hostOneName, hostTwoName, languageFocus, interactionMode) OR inject a custom scheduled topic/script into a channel.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        channelSlug: { type: Type.STRING, description: 'Channel slug (e.g. finance, sports-arena, zoin-music)' },
        sponsorName: { type: Type.STRING },
        languageFocus: { type: Type.STRING },
        hostOneName: { type: Type.STRING },
        hostTwoName: { type: Type.STRING },
        injectTopicTitle: { type: Type.STRING, description: 'If set, adds a new scheduled topic to this channel' },
        injectTopicBrief: { type: Type.STRING },
        injectScriptGuidance: { type: Type.STRING },
        injectHourSlot: { type: Type.STRING, description: 'Optional hour slot like "13:00–14:00 CAT"' },
      },
      required: ['channelSlug'],
    },
  },
  {
    name: 'book_live_studio_guest',
    description: 'Book an upcoming live studio interview guest with a unique call-in invite code.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        channelSlug: { type: Type.STRING, description: 'Channel slug e.g. tech-startups, town-hall, sports-arena' },
        guestName: { type: Type.STRING },
        guestRole: { type: Type.STRING },
        topicTitle: { type: Type.STRING },
        scheduledWindow: { type: Type.STRING, description: 'e.g. "13:00–14:00 CAT"' },
      },
      required: ['channelSlug', 'guestName', 'topicTitle', 'scheduledWindow'],
    },
  },
  {
    name: 'list_and_process_queues',
    description:
      'Inspect pending receipts, cashout requests, radio shout-outs, and fraud flags, OR approve/reject a specific receipt, cashout, or shoutout safely using ledger rules.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description: '"list" | "approve_receipt" | "reject_receipt" | "mark_cashout_paid" | "reject_cashout" | "approve_shoutout" | "reject_shoutout"',
        },
        targetId: { type: Type.INTEGER, description: 'Receipt ID, Cashout ID, or Shoutout ID when action !== "list"' },
        reasonOrNote: { type: Type.STRING, description: 'Review note or payout reference' },
      },
      required: ['action'],
    },
  },
  // ==================== FULL AUTONOMOUS RADIO & ADVERTS MANAGER TOOLS ====================
  {
    name: 'list_radio_ecosystem',
    description:
      'Inspect the complete Zoin Radio ecosystem: all radio channels, active topics (including 30-min topic counts), episode counts, top music genres in catalog, active campaigns, published radio adverts, and how many images are available in the Adverts Image Pool.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'search_zambia_social_trends',
    description:
      'Search online via Google Search & live Zambian news/web feeds for what is actively trending right now across Zambia social media (TikTok, Facebook, X) and search, returning structured trends mapped to existing or suggested new radio channels plus source URLs.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        focusArea: {
          type: Type.STRING,
          description: 'Optional focus area e.g. "all", "TikTok & Facebook Zambia", "Lusaka youth & music", "Agribusiness & Kwacha", "Sports & FAZ Super League"',
        },
      },
    },
  },
  {
    name: 'auto_manage_channel',
    description:
      'Autonomously create a new radio channel (either a curated "music_mix" channel built around genres/tracks in the Music Pool OR a "podcast_talk" channel for a major trending Zambian topic gap) OR update/activate/deactivate/refresh an existing channel (description, format, hosts, languageFocus, sponsorName, topicPrompt, interactionMode).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: { type: Type.STRING, description: '"create" or "update"' },
        channelSlug: { type: Type.STRING, description: 'Existing or desired URL slug (e.g. zed-afropop-mix, finance, sports-arena)' },
        name: { type: Type.STRING, description: 'Channel display name (required on create)' },
        category: { type: Type.STRING, description: 'Category label (required on create)' },
        format: { type: Type.STRING, description: '"music_mix" (music rotation channel) or "podcast_talk" (30+ min discussion channel)' },
        description: { type: Type.STRING },
        topicPrompt: { type: Type.STRING },
        hostOneName: { type: Type.STRING },
        hostTwoName: { type: Type.STRING },
        interactionMode: { type: Type.STRING, description: '"ai_dual" or "ai_live_interview"' },
        languageFocus: { type: Type.STRING },
        sponsorName: { type: Type.STRING },
        accentColor: { type: Type.STRING },
        isActive: { type: Type.BOOLEAN },
      },
      required: ['action'],
    },
  },
  {
    name: 'create_30min_channel_topic',
    description:
      'Create and schedule a rich, full 30-minute radio broadcast topic package (4 timed blocks totaling 30m + script guidance) on a radio channel with an assigned presenter from the roster and scheduled music tracks drawn from the music pool.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        channelSlug: { type: Type.STRING, description: 'Target radio channel slug' },
        topicTitle: { type: Type.STRING, description: 'Topic title (e.g. from trending Zambia social media)' },
        trendContext: { type: Type.STRING, description: 'Background context, viral hooks, and key Zambian facts to build the 30-minute show around' },
        hourSlot: { type: Type.STRING, description: 'Optional CAT schedule label e.g. "18:00–18:30 CAT"' },
        dayNumber: { type: Type.INTEGER, description: 'Optional 1 (Today CAT) or 2 (Tomorrow CAT), default 1' },
        presenterName: { type: Type.STRING, description: 'Presenter name from roster (DJ Mwape, Chipo Bwalya, Bungu Mutale, Tasha Phiri, Musonda Tembo)' },
        cohostName: { type: Type.STRING, description: 'Optional co-host name from presenter roster' },
        musicTrackIds: {
          type: Type.ARRAY,
          items: { type: Type.INTEGER },
          description: 'Approved music track IDs from musicPoolTracks to spin around this show',
        },
        musicGenreFocus: { type: Type.STRING, description: 'Preferred Zambian music genre vibe for this show' },
        interactionMode: { type: Type.STRING, description: '"ai_dual" or "ai_live_interview"' },
        sourceUrls: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Verified web source URLs backing this trending topic',
        },
      },
      required: ['channelSlug', 'topicTitle', 'trendContext'],
    },
  },
  {
    name: 'schedule_2day_shows_with_music_and_presenters',
    description:
      'Generate and publish a full 2-DAY advance broadcast schedule (Day 1 Today CAT + Day 2 Tomorrow CAT, or a specific dayNumber=1|2) including Music Shows on zoin-music pulling from the uploaded Music Pool and 30-min discussion shows on other channels grounded in online data — staged for Admin visual review and approval.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        focusArea: {
          type: Type.STRING,
          description: 'Optional Zambian trend focus e.g. "all", "TikTok & Facebook Zambia Viral", "Zed Music & Campus"',
        },
        slotsPerDay: {
          type: Type.INTEGER,
          description: 'Number of flagship 30-min shows per day (3..6, default 5)',
        },
        dayNumber: {
          type: Type.INTEGER,
          description: 'Optional 1 (Today only) or 2 (Tomorrow only); omit to generate both days',
        },
        adminFeedback: {
          type: Type.STRING,
          description: 'Optional admin instruction for redoing/adjusting the schedule',
        },
        trendContextSummary: {
          type: Type.STRING,
          description: 'Optional summary of Zambia social/search trends discovered earlier in this turn',
        },
      },
    },
  },
  {
    name: 'redo_2day_show_slot',
    description:
      'Regenerate one specific scheduled 2-day show slot by searching fresh online Zambian data and picking a fresh track rotation from the Music Pool based on admin redo instructions.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        slotId: { type: Type.INTEGER, description: 'ID of the 2-day schedule slot to redo' },
        adminFeedback: { type: Type.STRING, description: 'What the admin wants changed or redone on this show' },
      },
      required: ['slotId'],
    },
  },
  {
    name: 'list_advert_image_pool',
    description:
      'List all images uploaded by the admin into the Adverts Image Pool (status available, used, or all) so you can inspect them and pull available images to auto-create targeted radio adverts.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        status: { type: Type.STRING, description: '"available" (default) | "used" | "all"' },
      },
    },
  },
  {
    name: 'auto_create_adverts_from_pool',
    description:
      'Pull uploaded image(s) from the admin Adverts Image Pool, visually analyze each image with Gemini Vision, decide which radio channels and music genres it will perform BEST on, automatically publish the live radio advert(s), mark pool items as used, and return full placement rationale.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        poolIds: {
          type: Type.ARRAY,
          items: { type: Type.INTEGER },
          description: 'Optional specific pool image IDs to process; omit to automatically pull available images from the pool',
        },
        maxCount: {
          type: Type.INTEGER,
          description: 'Maximum number of available pool images to process in this run (1..5, default 3)',
        },
        synthesizeAudio: {
          type: Type.BOOLEAN,
          description: 'Set true to also generate a 30s spoken commercial spot audio for each advert',
        },
      },
    },
  },
  {
    name: 'audit_radio_channels_health',
    description:
      'Run an automated channel health & coverage audit across all radio stations, 30-min topics, adverts pool backlog, 2-day schedule readiness, and active adverts to return concrete management findings & gaps to fix.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
];

export interface AdminAssistantHistoryTurn {
  role: 'admin' | 'ai';
  text: string;
}

export interface AdminFeedbackSummary {
  trendsDiscovered: Array<{ topicTitle: string; platformOrSource: string; recommendedChannelSlug?: string }>;
  channelsManaged: Array<{ slug: string; name: string; action: string; summary: string }>;
  topicsCreated: Array<{ topicId: number; channelSlug: string; title: string; durationMinutes: number }>;
  twoDaySchedule: Array<{
    slotId: number;
    dayNumber: 1 | 2;
    scheduleDate: string;
    timeWindow: string;
    channelSlug: string;
    showTitle: string;
    presenterName: string;
    cohostName?: string | null;
    trackCount: number;
    musicGenreFocus?: string | null;
  }>;
  advertsCreated: Array<{
    advertId: number;
    poolId?: number;
    brandName: string;
    title: string;
    targetChannelSlugs: string[];
    matchedGenres: string[];
    placementRationale: string;
    imageUrl: string;
  }>;
  healthFindings: string[];
}

export async function runAdminAssistant(
  db: DatabaseSync,
  adminId: number,
  message: string,
  options?: {
    history?: AdminAssistantHistoryTurn[];
    synthesizeHour?: (hourIndex: number) => Promise<Record<string, unknown>>;
  }
): Promise<{
  reply: string;
  actionsExecuted: Array<{ name: string; args: Record<string, unknown>; result: unknown }>;
  sources: TrendSourceLink[];
  feedbackSummary: AdminFeedbackSummary;
}> {
  const ai = getAiClient();
  const actionsExecuted: Array<{ name: string; args: Record<string, unknown>; result: unknown }> = [];
  const collectedSources: TrendSourceLink[] = [];
  const seenSourceUris = new Set<string>();
  const addFeedbackSource = (title: string, uri: string) => {
    const clean = (uri || '').trim();
    if (!clean || seenSourceUris.has(clean)) return;
    seenSourceUris.add(clean);
    collectedSources.push({ title: (title || clean).trim(), uri: clean });
  };

  const systemInstruction = `You are the **Zoin Full Autonomous AI Radio & Adverts Manager**. You autonomously manage radio programming, trending Zambian content creation, Adverts Image Pool placement, channel lifecycle, 24h broadcast scripts, and platform operations — always reporting clear, structured Admin Feedback.

Core Autonomous Manager Responsibilities:
1. **Zambian Social Media & Online Trend Discovery -> Radio Channel Programming**:
   - Use \`search_zambia_social_trends\` (plus live Google Search grounding) to discover what is actively trending in Zambia across Facebook, TikTok, X, and Zambian news/search.
   - Inspect current station coverage & music catalog with \`list_radio_ecosystem\` or \`audit_radio_channels_health\`.
   - Use \`auto_manage_channel\` to create new \`music_mix\` channels (to showcase genres/tracks uploaded to the Music Pool) OR new \`podcast_talk\` channels when a major Zambian trend lacks a home, OR update/refresh existing channels.
   - Use \`create_30min_channel_topic\` to build complete **>= 30-minute radio show topics** (4 timed segments totaling at least 30 minutes + host script guidance + sponsor advert cue) with an assigned Presenter & Music Pool tracks.

2. **2-Day Advance Show, Music Pool & Presenter Roster Scheduling**:
   - Use \`schedule_2day_shows_with_music_and_presenters\` to plan a complete **2-DAY advance schedule** (Day 1 = Today CAT, Day 2 = Tomorrow CAT) so the admin has full visibility and review time.
   - Assign concrete **Music Pool tracks** from approved \`tracks\` (\`musicPoolTracks\`) and **Presenters** from \`RADIO_PRESENTERS\` (DJ Mwape, Chipo Bwalya, Bungu Mutale, Tasha Phiri, Musonda Tembo) to every show.

3. **Adverts Image Pool -> Smart Placement Decision -> Auto-Published Radio Adverts**:
   - Check images uploaded by admin via \`list_advert_image_pool\`.
   - Use \`auto_create_adverts_from_pool\` to inspect the visual content of available pool images, evaluate all active radio channels and music genres, **decide where each advert will perform best**, automatically publish live radio adverts with claim codes and placement rationale, and mark pool assets as used.

4. **24-Hour Broadcast Director, Album Covers & Platform Ops**:
   - Manage the 24-hour script pack (\`get_24h_broadcast_overview\`, \`generate_24h_broadcast_pack\`, \`import_24h_broadcast_pack\`, \`update_24h_broadcast_hour\`, \`update_broadcast_clock_and_tokens\`, \`synthesize_broadcast_hour_tts\`, \`research_and_publish_news\`, \`create_or_update_ad_spot\`, \`book_live_studio_guest\`).
   - Find online album covers FIRST via \`find_and_set_album_cover\` / \`fill_missing_album_covers\`, and run campaigns/queues (\`approve_campaign\`, \`settle_campaign\`, \`settle_marketplace_round\`, \`update_setting\`, \`list_and_process_queues\`).

5. **Executive Admin Feedback**:
   - Execute actions proactively with your tools, then give the admin crisp, factual, structured feedback covering:
     - **Trends Found**: what is trending in Zambia & sources
     - **2-Day Schedule (Presenters & Music Pool)**: which shows are scheduled across Day 1 & Day 2, which presenters host them, and which songs from the music pool will play
     - **Adverts Pool Placement Decisions**: which pool images were used, which channels/genres you chose, and WHY they will perform well there
     - **Next Recommendations**: clear next steps for admin review & approval.`;

  const priorTurns: Array<Record<string, unknown>> = (options?.history || [])
    .slice(-8)
    .filter((h) => h && typeof h.text === 'string' && h.text.trim())
    .map((h) => ({
      role: h.role === 'ai' ? 'model' : 'user',
      parts: [{ text: h.text.trim().slice(0, 4000) }],
    }));

  const contents: Array<Record<string, unknown>> = [...priorTurns, { role: 'user', parts: [{ text: message }] }];
  let finalReply = 'Completed requested action.';
  let allowHybridSearchTool = true;

  for (let turn = 0; turn < 10; turn += 1) {
    let resp;
    try {
      resp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: contents as never,
        config: allowHybridSearchTool
          ? {
              systemInstruction,
              tools: [{ googleSearch: {} }, { functionDeclarations: adminTools }],
              toolConfig: { includeServerSideToolInvocations: true },
            }
          : {
              systemInstruction,
              tools: [{ functionDeclarations: adminTools }],
            },
      });
    } catch (err) {
      if (allowHybridSearchTool) {
        allowHybridSearchTool = false;
        resp = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: contents as never,
          config: {
            systemInstruction,
            tools: [{ functionDeclarations: adminTools }],
          },
        });
      } else {
        throw err;
      }
    }

    const groundingChunks = resp.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    for (const chunk of groundingChunks) {
      const web = (chunk as { web?: { uri?: string; title?: string } })?.web;
      if (web?.uri) addFeedbackSource(web.title || web.uri, web.uri);
    }

    const functionCalls = resp.functionCalls;
    if (!functionCalls || functionCalls.length === 0) {
      finalReply = resp.text || (actionsExecuted.length ? 'Completed requested action.' : 'How can I help manage zoin today?');
      break;
    }

    const prevContent = resp.candidates?.[0]?.content;
    if (prevContent) {
      contents.push(prevContent as unknown as Record<string, unknown>);
    }

    const functionResponses: Array<Record<string, unknown>> = [];

    for (const fc of functionCalls) {
      const args = (fc.args || {}) as Record<string, unknown>;
      let toolResult: unknown;
      try {
        if (fc.name === 'get_platform_summary') {
          const liability = getBackedLiabilitySummary(db);
          const pendingCampaigns = db.prepare(`SELECT id, title, brand_name, budget_kwacha FROM campaigns WHERE status = 'paid_pending_approval'`).all();
          const pendingReceipts = (db.prepare(`SELECT COUNT(*) as c FROM receipts WHERE status = 'under_review'`).get() as { c: number }).c;
          const pendingCashouts = (db.prepare(`SELECT COUNT(*) as c FROM cashout_requests WHERE status = 'pending'`).get() as { c: number }).c;
          const openItems = db.prepare(`SELECT id, title, quantity, round_number FROM marketplace_items WHERE status = 'open'`).all();
          toolResult = { liability, pendingCampaigns, pendingReceipts, pendingCashouts, openItems };
        } else if (fc.name === 'approve_campaign') {
          approveCampaign(db, adminId, Number(args.campaignId));
          toolResult = { ok: true, campaignId: Number(args.campaignId) };
        } else if (fc.name === 'settle_marketplace_round') {
          toolResult = closeMarketplaceRound(db, { itemId: Number(args.itemId), actorUserId: adminId, actorRole: 'admin_ai' });
        } else if (fc.name === 'settle_campaign') {
          toolResult = settleCampaign(db, Number(args.campaignId), adminId);
        } else if (fc.name === 'update_setting') {
          const key = String(args.key);
          const value = String(args.value);
          const exists = db.prepare('SELECT key FROM settings WHERE key = ?').get(key);
          if (!exists) throw new Error(`Unknown setting key: ${key}`);
          db.prepare(`UPDATE settings SET value = ?, updated_at = datetime('now') WHERE key = ?`).run(value, key);
          toolResult = { ok: true, key, value };
        } else if (fc.name === 'create_radio_advert_from_web') {
          const topic = String(args.topic || '');
          const draft = await generateRadioAdvertWithGemini({
            topic,
            brandName: args.brandName ? String(args.brandName) : undefined,
            claimCode: args.claimCode ? String(args.claimCode) : undefined,
          });
          const targetCampaignId = args.campaignId
            ? Number(args.campaignId)
            : ((db.prepare(`SELECT id FROM campaigns WHERE status = 'active' ORDER BY id ASC LIMIT 1`).get() as { id: number } | undefined)?.id ?? null);
          const rewardAmt = Math.max(1, Number(args.juzzupReward || 1));
          const ins = db.prepare(`
            INSERT INTO radio_adverts (
              campaign_id, brand_name, title, body, image_url, claim_code, juzzup_reward,
              source_urls_json, gallery_images_json, matched_genres_json, music_correlation_note,
              ai_prompt, is_active, created_by
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
          `).run(
            targetCampaignId,
            draft.brandName,
            draft.title,
            draft.body,
            draft.imageUrl,
            draft.suggestedCode,
            rewardAmt,
            JSON.stringify(draft.sourceUrls),
            JSON.stringify(draft.galleryImageUrls || [draft.imageUrl]),
            JSON.stringify(draft.matchedGenres || []),
            draft.musicCorrelationNote || null,
            draft.imagePrompt,
            adminId
          );
          const advertId = Number(ins.lastInsertRowid);
          db.prepare(
            `INSERT INTO settings (key, value, description)
             VALUES ('default_radio_adverts_seeded', '1', 'Marks initial starter radio adverts as already provisioned'),
                    ('default_mtn_advert_seeded', '1', 'Marks initial starter MTN advert as already provisioned')
             ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')`
          ).run();
          checkpointDb(db);
          writeAuditLog(db, adminId, 'admin_ai', 'CREATE_RADIO_ADVERT', 'radio_advert', advertId, {
            brandName: draft.brandName,
            title: draft.title,
            claimCode: draft.suggestedCode,
          });
          toolResult = {
            ok: true,
            advertId,
            brandName: draft.brandName,
            title: draft.title,
            claimCode: draft.suggestedCode,
            imageUrl: draft.imageUrl,
            matchedGenres: draft.matchedGenres,
            sources: draft.sourceUrls,
          };
        } else if (fc.name === 'list_tracks_and_covers') {
          const tracks = db
            .prepare(
              `SELECT t.id, t.title, t.genre, t.cover_image_url, a.name as artist_name, a.city as artist_city
               FROM tracks t JOIN artists a ON a.id = t.artist_id ORDER BY t.id DESC LIMIT 30`
            )
            .all();
          const playlists = db
            .prepare(
              `SELECT p.id, p.title, p.cover_image_url, u.display_name as curator_name
               FROM playlists p JOIN users u ON u.id = p.user_id ORDER BY p.id DESC LIMIT 20`
            )
            .all();
          toolResult = { tracks, playlists };
        } else if (fc.name === 'find_and_set_album_cover') {
          const playlistId = args.playlistId ? Number(args.playlistId) : null;
          const directImageUrl = args.directImageUrl ? String(args.directImageUrl).trim() : null;
          const searchQuery = args.searchQuery ? String(args.searchQuery).trim() : null;
          const forceGenerate = Boolean(args.forceGenerate);

          if (playlistId) {
            const pl = db
              .prepare(`SELECT id, title, description FROM playlists WHERE id = ?`)
              .get(playlistId) as { id: number; title: string; description: string | null } | undefined;
            if (!pl) throw new Error(`Playlist #${playlistId} not found`);

            let finalUrl: string;
            let sourceType: 'web_url' | 'ai_generated' = 'web_url';
            let sources: Array<{ title: string; uri: string }> = [];
            if (directImageUrl) {
              const verified = await verifyReachableImageUrl(directImageUrl);
              if (!verified) throw new Error('Provided directImageUrl could not be verified as a reachable HTTPS image');
              finalUrl = verified;
            } else {
              const found = await findOrGenerateAlbumCoverWithGemini({
                trackTitle: pl.title,
                artistName: 'Zambia Playlist',
                genre: 'Afro-Pop Playlist',
                city: 'Lusaka',
                searchQuery: searchQuery || pl.title,
                forceGenerate,
              });
              finalUrl = found.coverUrl;
              sourceType = found.sourceType;
              sources = found.sources;
            }
            db.prepare('UPDATE playlists SET cover_image_url = ? WHERE id = ?').run(finalUrl, pl.id);
            toolResult = { ok: true, targetType: 'playlist', id: pl.id, title: pl.title, coverUrl: finalUrl, sourceType, sources };
          } else {
            let tr = args.trackId
              ? (db
                  .prepare(
                    `SELECT t.id, t.title, t.genre, a.name as artist_name, a.city as artist_city
                     FROM tracks t JOIN artists a ON a.id = t.artist_id WHERE t.id = ?`
                  )
                  .get(Number(args.trackId)) as
                  | { id: number; title: string; genre: string | null; artist_name: string; artist_city: string }
                  | undefined)
              : undefined;
            if (!tr && args.trackTitle) {
              const needle = `%${String(args.trackTitle).trim()}%`;
              tr = db
                .prepare(
                  `SELECT t.id, t.title, t.genre, a.name as artist_name, a.city as artist_city
                   FROM tracks t JOIN artists a ON a.id = t.artist_id WHERE lower(t.title) LIKE lower(?) LIMIT 1`
                )
                .get(needle) as
                | { id: number; title: string; genre: string | null; artist_name: string; artist_city: string }
                | undefined;
            }
            if (!tr) throw new Error('Track not found. Call list_tracks_and_covers first to pick a valid trackId.');

            let finalUrl: string;
            let sourceType: 'web_url' | 'ai_generated' = 'web_url';
            let sources: Array<{ title: string; uri: string }> = [];
            if (directImageUrl) {
              const verified = await verifyReachableImageUrl(directImageUrl);
              if (!verified) throw new Error('Provided directImageUrl could not be verified as a reachable HTTPS image');
              finalUrl = verified;
            } else {
              const found = await findOrGenerateAlbumCoverWithGemini({
                trackTitle: tr.title,
                artistName: tr.artist_name,
                genre: tr.genre,
                city: tr.artist_city,
                searchQuery,
                forceGenerate,
              });
              finalUrl = found.coverUrl;
              sourceType = found.sourceType;
              sources = found.sources;
            }
            db.prepare('UPDATE tracks SET cover_image_url = ? WHERE id = ?').run(finalUrl, tr.id);
            toolResult = {
              ok: true,
              targetType: 'track',
              id: tr.id,
              title: tr.title,
              artistName: tr.artist_name,
              coverUrl: finalUrl,
              sourceType,
              sources,
            };
          }
        } else if (fc.name === 'fill_missing_album_covers') {
          const includeExisting = Boolean(args.includeExisting);
          const candidates = db
            .prepare(
              `SELECT t.id, t.title, t.genre, a.name as artist_name, a.city as artist_city
               FROM tracks t JOIN artists a ON a.id = t.artist_id
               ${includeExisting ? '' : "WHERE t.cover_image_url IS NULL OR trim(t.cover_image_url) = ''"}
               ORDER BY t.id ASC LIMIT 10`
            )
            .all() as Array<{ id: number; title: string; genre: string | null; artist_name: string; artist_city: string }>;

          const updated: Array<{
            trackId: number;
            title: string;
            artistName: string;
            coverUrl: string;
            sourceType: 'web_url' | 'ai_generated';
          }> = [];
          let webUrlCount = 0;
          let aiGeneratedCount = 0;

          for (const tr of candidates) {
            const found = await findOrGenerateAlbumCoverWithGemini({
              trackTitle: tr.title,
              artistName: tr.artist_name,
              genre: tr.genre,
              city: tr.artist_city,
            });
            db.prepare('UPDATE tracks SET cover_image_url = ? WHERE id = ?').run(found.coverUrl, tr.id);
            if (found.sourceType === 'web_url') webUrlCount += 1;
            else aiGeneratedCount += 1;
            updated.push({
              trackId: tr.id,
              title: tr.title,
              artistName: tr.artist_name,
              coverUrl: found.coverUrl,
              sourceType: found.sourceType,
            });
          }

          toolResult = {
            ok: true,
            updatedCount: updated.length,
            webUrlCount,
            aiGeneratedCount,
            updated,
          };
        } else if (fc.name === 'get_24h_broadcast_overview') {
          const catHourOverride = getEffectiveCatHourOverride(db);
          const catParts = getLusakaCatParts(new Date(), catHourOverride);
          const packDateRow = db.prepare(`SELECT value FROM settings WHERE key = 'broadcast_pack_date'`).get() as
            | { value: string }
            | undefined;
          const verbRow = db.prepare(`SELECT value FROM settings WHERE key = 'broadcast_verbatim_mode'`).get() as
            | { value: string }
            | undefined;
          const channelFilter = args.channelSlug ? String(args.channelSlug).trim() : null;
          const allHours = get24HourScheduleRows(db);
          const filteredHours = channelFilter ? allHours.filter((h) => h.channelSlug === channelFilter) : allHours;
          const channels = db
            .prepare(`SELECT id, slug, name, sponsor_name, host_one_name, host_two_name, language_focus, interaction_mode FROM radio_channels ORDER BY sort_order ASC`)
            .all();
          const bulletins = db
            .prepare(`SELECT id, headline, region, published_at FROM news_bulletins ORDER BY id DESC LIMIT 10`)
            .all();
          const adverts = db
            .prepare(`SELECT id, brand_name, title, claim_code, duration_sec, is_active FROM radio_adverts ORDER BY id DESC LIMIT 12`)
            .all();
          toolResult = {
            packDate: packDateRow?.value || BROADCAST_PACK_DATE_DEFAULT,
            currentCatHour: catParts.catHour,
            catHourOverride,
            verbatimMode: verbRow?.value !== '0',
            dynamicTokens: getDynamicBroadcastTokens(db),
            verifiedFacts: VERIFIED_DEC_2026_FACTS,
            channels,
            bulletins,
            adverts,
            hours: filteredHours.map((h) => ({
              hourIndex: h.hourIndex,
              timeWindowLabel: h.timeWindowLabel,
              channelSlug: h.channelSlug,
              showTitle: h.showTitle,
              hostsLabel: h.hostsLabel,
              languageFocus: h.languageFocus,
              interactionMode: h.interactionMode,
              podA: h.podA,
              podB: h.podB,
              podC: h.podC,
              useVerbatim: h.useVerbatim,
              isActive: h.isActive,
            })),
          };
        } else if (fc.name === 'get_broadcast_hour_script') {
          const hourIndex = Number(args.hourIndex);
          if (!Number.isInteger(hourIndex) || hourIndex < 0 || hourIndex > 23) {
            throw new Error('hourIndex must be an integer between 0 and 23');
          }
          const row = get24HourScheduleRows(db).find((h) => h.hourIndex === hourIndex);
          if (!row) throw new Error(`Hour ${hourIndex} not found`);
          toolResult = { hour: row, dynamicTokens: getDynamicBroadcastTokens(db) };
        } else if (fc.name === 'update_24h_broadcast_hour') {
          const hourIndex = Number(args.hourIndex);
          if (!Number.isInteger(hourIndex) || hourIndex < 0 || hourIndex > 23) {
            throw new Error('hourIndex must be an integer between 0 and 23');
          }
          const cur = get24HourScheduleRows(db).find((h) => h.hourIndex === hourIndex);
          if (!cur) throw new Error(`Hour ${hourIndex} not found`);
          const host1 = args.hostOneName ? String(args.hostOneName).trim() : cur.hostOneName;
          const host2 =
            args.hostTwoName !== undefined
              ? args.hostTwoName
                ? String(args.hostTwoName).trim()
                : null
              : cur.hostTwoName;
          const isVT = args.isVoiceTrack !== undefined ? Boolean(args.isVoiceTrack) : cur.isVoiceTrack;
          const hostsLabel =
            isVT && host2
              ? `${host1} (Voice-Track) & ${host2} (Voice-Track)`
              : isVT
              ? `${host1} (Voice-Track)`
              : host2
              ? `${host1} & ${host2}`
              : host1;
          const updatedBlock: HourlyBroadcastScriptBlock = {
            ...cur,
            channelSlug: args.channelSlug ? String(args.channelSlug).trim() : cur.channelSlug,
            showTitle: args.showTitle ? String(args.showTitle).trim() : cur.showTitle,
            hostOneName: host1,
            hostTwoName: host2,
            isVoiceTrack: isVT,
            hostsLabel,
            interactionMode:
              args.interactionMode === 'ai_live_interview' || args.interactionMode === 'ai_dual'
                ? args.interactionMode
                : cur.interactionMode,
            languageFocus: args.languageFocus ? String(args.languageFocus).trim() : cur.languageFocus,
            segment1Script: args.segment1Script ? String(args.segment1Script).trim() : cur.segment1Script,
            segment2Script: args.segment2Script ? String(args.segment2Script).trim() : cur.segment2Script,
            segment3Script: args.segment3Script ? String(args.segment3Script).trim() : cur.segment3Script,
            segment4Script: args.segment4Script ? String(args.segment4Script).trim() : cur.segment4Script,
            podA: args.podA ? String(args.podA).trim() : cur.podA,
            podB: args.podB ? String(args.podB).trim() : cur.podB,
            podC: args.podC ? String(args.podC).trim() : cur.podC,
            useVerbatim: args.useVerbatim !== undefined ? Boolean(args.useVerbatim) : cur.useVerbatim,
            isActive: args.isActive !== undefined ? Boolean(args.isActive) : cur.isActive,
          };
          upsertHourScheduleRow(db, updatedBlock);
          toolResult = {
            ok: true,
            hourIndex,
            timeWindowLabel: updatedBlock.timeWindowLabel,
            channelSlug: updatedBlock.channelSlug,
            showTitle: updatedBlock.showTitle,
            hostsLabel: updatedBlock.hostsLabel,
          };
        } else if (fc.name === 'generate_24h_broadcast_pack') {
          const gen = await generate24HourBroadcastPackWithGemini(db, {
            broadcastDate: args.broadcastDate ? String(args.broadcastDate) : undefined,
            themeOrFocus: args.themeOrFocus ? String(args.themeOrFocus) : undefined,
            researchTopics: Array.isArray(args.researchTopics)
              ? args.researchTopics.map((x) => String(x))
              : undefined,
            hourIndices: Array.isArray(args.hourIndices)
              ? args.hourIndices.map((x) => Number(x))
              : undefined,
            includeLiveWebResearch:
              args.includeLiveWebResearch !== undefined ? Boolean(args.includeLiveWebResearch) : true,
            sponsorBrands: Array.isArray(args.sponsorBrands)
              ? args.sponsorBrands.map((x) => String(x))
              : undefined,
            saveToDb: true,
            adminId,
          });
          toolResult = {
            ok: true,
            packDate: gen.packDate,
            hoursUpdated: gen.hoursGenerated.length,
            bulletinsPublished: gen.bulletinsPublished,
            shows: gen.hoursGenerated.map((h) => ({
              hourIndex: h.hourIndex,
              window: h.timeWindowLabel,
              channelSlug: h.channelSlug,
              showTitle: h.showTitle,
            })),
          };
        } else if (fc.name === 'import_24h_broadcast_pack') {
          const rawStr = args.rawPackJson ? String(args.rawPackJson).trim() : undefined;
          const preset =
            args.preset === 'default' || args.preset === 'dec_2026_v21'
              ? args.preset
              : !rawStr
              ? 'dec_2026_v21'
              : undefined;
          const res = apply24hBroadcastPackImport(db, {
            preset,
            rawPackJson: rawStr,
            packDate: args.packDate ? String(args.packDate) : undefined,
            verbatimMode: args.verbatimMode !== undefined ? Boolean(args.verbatimMode) : true,
            adminId,
          });
          toolResult = { ok: true, ...res };
        } else if (fc.name === 'update_broadcast_clock_and_tokens') {
          if (args.packDate) {
            db.prepare(`
              INSERT INTO settings (key, value, description, updated_at)
              VALUES ('broadcast_pack_date', ?, 'Display broadcast date label', datetime('now'))
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
            `).run(String(args.packDate).trim().slice(0, 90));
          }
          if (args.verbatimMode !== undefined) {
            db.prepare(`
              INSERT INTO settings (key, value, description, updated_at)
              VALUES ('broadcast_verbatim_mode', ?, 'Verbatim TTS toggle', datetime('now'))
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
            `).run(Boolean(args.verbatimMode) ? '1' : '0');
          }
          if (args.catHourOverride !== undefined) {
            const n = Number(args.catHourOverride);
            const val = Number.isInteger(n) && n >= 0 && n <= 23 ? String(n) : '';
            db.prepare(`
              INSERT INTO settings (key, value, description, updated_at)
              VALUES ('broadcast_cat_hour_override', ?, 'Optional CAT hour (0-23) override', datetime('now'))
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
            `).run(val);
          }
          let tokens = getDynamicBroadcastTokens(db);
          if (args.tokensJson) {
            const parsedTokens = JSON.parse(String(args.tokensJson)) as Record<string, string>;
            tokens = setDynamicBroadcastTokens(db, parsedTokens);
          }
          let sixtyMinClock: SixtyMinClockSegment[] | undefined;
          if (args.sixtyMinClockJson) {
            const parsedClock = JSON.parse(String(args.sixtyMinClockJson)) as SixtyMinClockSegment[];
            if (Array.isArray(parsedClock) && parsedClock.length > 0) {
              sixtyMinClock = parsedClock.slice(0, 12).map((s, idx) => ({
                id: String(s.id || `seg_${idx}`).slice(0, 32),
                window: String(s.window || ':00–:15').slice(0, 24),
                label: String(s.label || 'Segment').slice(0, 120),
                kind: s.kind === 'ad_pod' ? 'ad_pod' : 'editorial',
                durationSec: Math.max(10, Math.min(3600, Number(s.durationSec || 60))),
                notes: String(s.notes || '').slice(0, 280),
              }));
              db.prepare(`
                INSERT INTO settings (key, value, description, updated_at)
                VALUES ('broadcast_clock_json', ?, '60-minute hourly broadcast clock', datetime('now'))
                ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
              `).run(JSON.stringify(sixtyMinClock));
            }
          }
          toolResult = { ok: true, tokens, sixtyMinClockUpdated: Boolean(sixtyMinClock) };
        } else if (fc.name === 'research_and_publish_news') {
          let tokens = getDynamicBroadcastTokens(db);
          if (args.tokensJson) {
            tokens = setDynamicBroadcastTokens(db, JSON.parse(String(args.tokensJson)) as Record<string, string>);
          }
          if (args.headline && args.body) {
            const saved = upsertVerifiedNewsBulletin(db, {
              headline: String(args.headline),
              body: String(args.body),
              region: args.region ? String(args.region) : 'Zambia National',
            });
            toolResult = { ok: true, bulletin: saved, tokens };
          } else {
            const q = String(args.query || 'Latest Zambia Bank of Zambia exchange rate inflation energy tech Super League news');
            const [web, grounded] = await Promise.all([
              searchLiveWebSources([q]).catch(() => ({ factsText: '', sources: [] })),
              generateContentWithModelFallback(ai, (model) => ({
                model,
                contents: `Summarize the most verified, concrete factual update for this query in 1 crisp newsroom bulletin (headline + 2-sentence factual body + region) suitable for Zoin Radio broadcast:\nQuery: ${q}`,
                config: {
                  tools: [{ googleSearch: {} }],
                },
              })),
            ]);
            const synthResp = await generateContentWithModelFallback(ai, (model) => ({
              model,
              contents: `Turn these grounded facts into 1 clean news bulletin JSON object { headline, body, region }:\n${grounded.text || ''}\n${web.factsText || ''}`,
              config: {
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    headline: { type: Type.STRING },
                    body: { type: Type.STRING },
                    region: { type: Type.STRING },
                  },
                  required: ['headline', 'body', 'region'],
                },
              },
            }));
            const b = JSON.parse((synthResp.text || '{}').trim()) as {
              headline: string;
              body: string;
              region: string;
            };
            const saved = upsertVerifiedNewsBulletin(db, b);
            toolResult = { ok: true, bulletin: saved, sources: web.sources.slice(0, 4), tokens };
          }
        } else if (fc.name === 'create_or_update_ad_spot') {
          const code = String(args.campaignCode || '').trim().toUpperCase();
          const advertiser = String(args.advertiser || 'Zoin Partner').trim();
          const spots: Record<string, string> = {};
          if (args.spot15s) spots['15s'] = String(args.spot15s);
          if (args.spot15sSoft) spots['15s_soft'] = String(args.spot15sSoft);
          if (args.spot30s) spots['30s'] = String(args.spot30s);
          if (args.spot45s) spots['45s'] = String(args.spot45s);
          if (Object.keys(spots).length === 0) {
            spots['30s'] = `${advertiser} — official campaign spot on Zoin Radio. Claim code ${code}.`;
          }
          const savedAdverts = upsertBroadcastPackAdverts(db, [{ campaign_code: code, advertiser, spots }], adminId);
          const hourTargets = Array.isArray(args.assignToHourIndices)
            ? args.assignToHourIndices.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n >= 0 && n <= 23)
            : [];
          if (hourTargets.length > 0) {
            const label = `${advertiser.split(/\s+/)[0]} (${code})`;
            for (const hIdx of hourTargets) {
              db.prepare(`UPDATE radio_24h_schedule SET pod_a = ?, updated_at = datetime('now') WHERE hour_index = ?`).run(
                `${label} 30s + Partner 15s + Zoin Radio ID`,
                hIdx
              );
              invalidateHourAudioCache(db, hIdx);
            }
          }
          toolResult = { ok: true, savedAdverts, updatedHourPods: hourTargets };
        } else if (fc.name === 'synthesize_broadcast_hour_tts') {
          if (!options?.synthesizeHour) {
            throw new Error('TTS hour synthesis handler is unavailable in this context');
          }
          const requested = Array.isArray(args.hourIndices)
            ? args.hourIndices.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n >= 0 && n <= 23).slice(0, 3)
            : [];
          if (requested.length === 0) throw new Error('Provide 1 to 3 hourIndices (0..23)');
          const synthesized: Array<Record<string, unknown>> = [];
          for (const hIdx of requested) {
            const out = await options.synthesizeHour(hIdx);
            synthesized.push({ hourIndex: hIdx, ...out });
          }
          toolResult = { ok: true, synthesized };
        } else if (fc.name === 'manage_channel_or_topic') {
          const slug = String(args.channelSlug || '').trim();
          const ch = db.prepare(`SELECT * FROM radio_channels WHERE slug = ?`).get(slug) as
            | { id: number; name: string; sponsor_name: string | null; language_focus: string | null }
            | undefined;
          if (!ch) throw new Error(`Radio channel "${slug}" not found`);

          const updates: string[] = [];
          const vals: Array<string | number> = [];
          if (args.sponsorName !== undefined) {
            updates.push('sponsor_name = ?');
            vals.push(String(args.sponsorName).trim());
          }
          if (args.languageFocus) {
            updates.push('language_focus = ?');
            vals.push(String(args.languageFocus).trim());
          }
          if (args.hostOneName) {
            updates.push('host_one_name = ?');
            vals.push(String(args.hostOneName).trim());
          }
          if (args.hostTwoName !== undefined) {
            updates.push('host_two_name = ?');
            vals.push(String(args.hostTwoName).trim());
          }
          if (updates.length > 0) {
            db.prepare(`UPDATE radio_channels SET ${updates.join(', ')} WHERE id = ?`).run(...vals, ch.id);
          }

          let injectedTopicId: number | null = null;
          if (args.injectTopicTitle) {
            const ins = db.prepare(`
              INSERT INTO radio_channel_topics (channel_id, title, topic_brief, script_guidance, hour_slot, sort_order, is_active)
              VALUES (?, ?, ?, ?, ?, 0, 1)
            `).run(
              ch.id,
              String(args.injectTopicTitle).trim(),
              String(args.injectTopicBrief || args.injectTopicTitle).trim(),
              args.injectScriptGuidance ? String(args.injectScriptGuidance).trim() : null,
              args.injectHourSlot ? String(args.injectHourSlot).trim() : null
            );
            injectedTopicId = Number(ins.lastInsertRowid);
            db.prepare(`DELETE FROM radio_channel_episodes WHERE channel_id = ?`).run(ch.id);
          }
          toolResult = { ok: true, channelId: ch.id, channelSlug: slug, injectedTopicId };
        } else if (fc.name === 'book_live_studio_guest') {
          const slug = String(args.channelSlug || '').trim();
          const ch = db.prepare(`SELECT id, name FROM radio_channels WHERE slug = ?`).get(slug) as
            | { id: number; name: string }
            | undefined;
          if (!ch) throw new Error(`Channel "${slug}" not found`);
          const inviteCode = `ZOIN-GST-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
          const ins = db.prepare(`
            INSERT INTO live_guest_bookings (channel_id, guest_name, guest_role, topic_title, scheduled_window, invite_code, status)
            VALUES (?, ?, ?, ?, ?, ?, 'scheduled')
          `).run(
            ch.id,
            String(args.guestName).trim(),
            args.guestRole ? String(args.guestRole).trim() : 'Featured Guest',
            String(args.topicTitle).trim(),
            String(args.scheduledWindow).trim(),
            inviteCode
          );
          toolResult = { ok: true, bookingId: Number(ins.lastInsertRowid), channelName: ch.name, inviteCode };
        } else if (fc.name === 'list_and_process_queues') {
          const action = String(args.action || 'list');
          const targetId = Number(args.targetId);
          const note = args.reasonOrNote ? String(args.reasonOrNote).trim() : undefined;
          if (action === 'list') {
            const receipts = db
              .prepare(`SELECT id, user_id, merchant_name, receipt_number, total_kwacha, matched_campaign_id, matched_units, is_receipt_number_incomplete, security_flag_reason FROM receipts WHERE status = 'under_review' ORDER BY id DESC LIMIT 20`)
              .all();
            const cashouts = db
              .prepare(`SELECT c.id, u.display_name, c.provider, c.phone, c.gbuzz_amount, c.kwacha_amount, c.status FROM cashout_requests c JOIN users u ON u.id = c.user_id WHERE c.status = 'pending' ORDER BY c.id DESC LIMIT 20`)
              .all();
            const shoutouts = db
              .prepare(`SELECT rs.id, u.display_name, rs.message, rs.status FROM radio_shoutouts rs JOIN users u ON u.id = rs.user_id WHERE rs.status = 'pending' ORDER BY rs.id DESC LIMIT 20`)
              .all();
            const flags = db
              .prepare(`SELECT f.id, u.display_name, f.reason, f.severity FROM fraud_flags f JOIN users u ON u.id = f.user_id ORDER BY f.id DESC LIMIT 15`)
              .all();
            toolResult = { receipts, cashouts, shoutouts, flags };
          } else if (action === 'approve_receipt' || action === 'reject_receipt') {
            const rec = db.prepare('SELECT * FROM receipts WHERE id = ?').get(targetId) as
              | {
                  id: number;
                  user_id: number;
                  matched_campaign_id: number | null;
                  matched_units: number;
                  is_receipt_number_incomplete: number;
                  matched_similar_receipt_id: number | null;
                  security_flag_reason: string | null;
                }
              | undefined;
            if (!rec) throw new Error(`Receipt #${targetId} not found`);
            if (action === 'approve_receipt') {
              if (rec.matched_similar_receipt_id !== null || rec.is_receipt_number_incomplete === 1) {
                throw new Error(rec.security_flag_reason || 'Security block: incomplete or duplicate receipt cannot be approved');
              }
              const juzzupPerUnit = getSettingNumber(db, 'juzzup_per_unit', 1);
              const unitCount = Number(rec.matched_units || 1);
              const juzzupAwarded = unitCount * juzzupPerUnit;
              awardJuzzup(db, {
                userId: rec.user_id,
                campaignId: Number(rec.matched_campaign_id),
                juzzupAmount: juzzupAwarded,
                entryType: 'RECEIPT_ADMIN_APPROVED',
                refType: 'receipt',
                refId: String(targetId),
                note: note || `Admin AI verified receipt #${targetId}`,
              });
              db.prepare(`UPDATE receipts SET status = 'approved', juzzup_awarded = ?, review_reason = ?, reviewed_by = ?, reviewed_at = datetime('now') WHERE id = ?`).run(
                juzzupAwarded,
                note || 'Approved via Admin AI',
                adminId,
                targetId
              );
              toolResult = { ok: true, receiptId: targetId, status: 'approved', juzzupAwarded };
            } else {
              db.prepare(`UPDATE receipts SET status = 'rejected', review_reason = ?, reviewed_by = ?, reviewed_at = datetime('now') WHERE id = ?`).run(
                note || 'Rejected via Admin AI',
                adminId,
                targetId
              );
              toolResult = { ok: true, receiptId: targetId, status: 'rejected' };
            }
          } else if (action === 'mark_cashout_paid' || action === 'reject_cashout') {
            processCashoutAdmin(db, {
              cashoutId: targetId,
              adminId,
              action: action === 'mark_cashout_paid' ? 'mark_paid' : 'reject',
              note: note || 'Processed via Admin AI',
              payoutRef: note,
            });
            toolResult = { ok: true, cashoutId: targetId, action };
          } else if (action === 'approve_shoutout' || action === 'reject_shoutout') {
            const status = action === 'approve_shoutout' ? 'approved' : 'rejected';
            db.prepare(`UPDATE radio_shoutouts SET status = ? WHERE id = ?`).run(status, targetId);
            toolResult = { ok: true, shoutoutId: targetId, status };
          } else {
            throw new Error(`Unsupported queue action: ${action}`);
          }
        } else if (fc.name === 'list_radio_ecosystem') {
          toolResult = buildRadioEcosystemSnapshot(db);
        } else if (fc.name === 'search_zambia_social_trends') {
          const ecosystem = buildRadioEcosystemSnapshot(db);
          const channelsContext = ecosystem.channels
            .map((c) => `${String(c.slug)} (${String(c.name)} — ${String(c.category)})`)
            .join('\n');
          const trendOut = await searchZambiaSocialTrendsWithGemini({
            focusArea: args.focusArea ? String(args.focusArea) : undefined,
            channelsContext,
          });
          for (const s of trendOut.sources) addFeedbackSource(s.title, s.uri);
          toolResult = trendOut;
        } else if (fc.name === 'auto_manage_channel') {
          const action = String(args.action || 'update').toLowerCase();
          if (action === 'create') {
            const rawName = String(args.name || '').trim();
            const rawCat = String(args.category || 'Zambian Talk & Trends').trim();
            if (!rawName) throw new Error('Channel name is required when creating a radio channel');
            const baseSlug = (args.channelSlug ? String(args.channelSlug) : rawName)
              .trim()
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/^-+|-+$/g, '');
            const cleanSlug = baseSlug || `channel-${Date.now().toString(36)}`;
            const existing = db.prepare('SELECT id, slug, name FROM radio_channels WHERE slug = ?').get(cleanSlug) as
              | { id: number; slug: string; name: string }
              | undefined;
            if (existing) {
              throw new Error(`Channel slug "${cleanSlug}" already exists as "${existing.name}". Use action="update" instead.`);
            }
            const fmt =
              cleanSlug === 'zoin-music' || String(args.format || '') === 'music_mix'
                ? 'music_mix'
                : 'podcast_talk';
            const mode = args.interactionMode === 'ai_live_interview' ? 'ai_live_interview' : 'ai_dual';
            const desc = String(args.description || `${rawName} — live Zambian radio discussions & insights.`).trim();
            const topicPrompt = String(args.topicPrompt || desc).trim();
            const maxOrder = (db.prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM radio_channels').get() as { m: number }).m;
            let coverUrl: string | null = '/src/assets/images/channel_grow_zambia_1796551099717.jpg';
            try {
              coverUrl = await generateChannelThemeCoverWithGemini({
                channelName: rawName,
                category: rawCat,
                description: desc,
                topicTitle: topicPrompt,
              });
            } catch {
              // fallback cover already set
            }
            const ins = db
              .prepare(
                `INSERT INTO radio_channels (
                  slug, name, category, description, format, interaction_mode, dual_host,
                  host_one_name, host_one_voice, host_two_name, host_two_voice,
                  topic_prompt, accent_color, cover_image_url, sponsor_name, language_focus,
                  active_listeners, music_interval_sec, is_active, approval_status, sort_order
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Fenrir', ?, 'Kore', ?, ?, ?, ?, ?, 28, 210, 1, 'pending_review', ?)`
              )
              .run(
                cleanSlug,
                rawName,
                rawCat,
                desc,
                fmt,
                mode,
                mode === 'ai_live_interview' ? 0 : 1,
                args.hostOneName ? String(args.hostOneName).trim() : 'DJ Mwape',
                mode === 'ai_live_interview' ? null : args.hostTwoName ? String(args.hostTwoName).trim() : 'Chipo Bwalya',
                topicPrompt,
                args.accentColor ? String(args.accentColor).trim() : '#FB923C',
                coverUrl,
                args.sponsorName ? String(args.sponsorName).trim() : null,
                args.languageFocus ? String(args.languageFocus).trim() : 'English with Bemba/Nyanja warmth',
                maxOrder + 1
              );
            const channelId = Number(ins.lastInsertRowid);
            checkpointDb(db);
            toolResult = {
              ok: true,
              action: 'created',
              channelId,
              slug: cleanSlug,
              name: rawName,
              category: rawCat,
              format: fmt,
              approvalStatus: 'pending_review',
              coverImageUrl: coverUrl,
            };
          } else {
            const slug = String(args.channelSlug || '').trim();
            if (!slug) throw new Error('channelSlug is required to update a channel');
            const ch = db.prepare('SELECT * FROM radio_channels WHERE slug = ?').get(slug) as
              | Record<string, unknown>
              | undefined;
            if (!ch) throw new Error(`Radio channel "${slug}" not found`);
            const nextName = args.name ? String(args.name).trim() : String(ch.name);
            const nextCat = args.category ? String(args.category).trim() : String(ch.category);
            const nextDesc = args.description ? String(args.description).trim() : String(ch.description);
            const nextPrompt = args.topicPrompt ? String(args.topicPrompt).trim() : String(ch.topic_prompt);
            const nextMode =
              args.interactionMode === 'ai_live_interview' || args.interactionMode === 'ai_dual'
                ? String(args.interactionMode)
                : String(ch.interaction_mode || 'ai_dual');
            const nextDual = nextMode === 'ai_live_interview' ? 0 : 1;
            const nextActive = args.isActive !== undefined ? (Boolean(args.isActive) ? 1 : 0) : Number(ch.is_active);
            db.prepare(
              `UPDATE radio_channels
               SET name = ?, category = ?, description = ?, topic_prompt = ?,
                   interaction_mode = ?, dual_host = ?, host_one_name = ?, host_two_name = ?,
                   language_focus = ?, sponsor_name = ?, is_active = ?
               WHERE id = ?`
            ).run(
              nextName,
              nextCat,
              nextDesc,
              nextPrompt,
              nextMode,
              nextDual,
              args.hostOneName ? String(args.hostOneName).trim() : String(ch.host_one_name),
              nextDual === 0
                ? null
                : args.hostTwoName !== undefined
                ? args.hostTwoName
                  ? String(args.hostTwoName).trim()
                  : null
                : (ch.host_two_name as string | null),
              args.languageFocus ? String(args.languageFocus).trim() : String(ch.language_focus || 'English'),
              args.sponsorName !== undefined
                ? args.sponsorName
                  ? String(args.sponsorName).trim()
                  : null
                : (ch.sponsor_name as string | null),
              nextActive,
              Number(ch.id)
            );
            db.prepare('DELETE FROM radio_channel_episodes WHERE channel_id = ?').run(Number(ch.id));
            checkpointDb(db);
            toolResult = {
              ok: true,
              action: 'updated',
              channelId: Number(ch.id),
              slug,
              name: nextName,
              isActive: nextActive === 1,
            };
          }
        } else if (fc.name === 'create_30min_channel_topic') {
          const slug = String(args.channelSlug || '').trim();
          const ch = db.prepare('SELECT * FROM radio_channels WHERE slug = ?').get(slug) as
            | Record<string, unknown>
            | undefined;
          if (!ch) throw new Error(`Radio channel "${slug}" not found`);
          const topicTitleSeed = String(args.topicTitle || '').trim();
          const trendContext = String(args.trendContext || '').trim();
          if (!topicTitleSeed || !trendContext) {
            throw new Error('topicTitle and trendContext are required for create_30min_channel_topic');
          }
          const mode: 'ai_dual' | 'ai_live_interview' =
            args.interactionMode === 'ai_live_interview' || args.interactionMode === 'ai_dual'
              ? args.interactionMode
              : String(ch.interaction_mode) === 'ai_live_interview'
              ? 'ai_live_interview'
              : 'ai_dual';

          const presenter = resolvePresenterPersonaByName(
            args.presenterName ? String(args.presenterName) : String(ch.host_one_name || ''),
            Number(ch.id)
          );
          const cohost =
            mode === 'ai_dual'
              ? resolvePresenterPersonaByName(
                  args.cohostName ? String(args.cohostName) : ch.host_two_name ? String(ch.host_two_name) : null,
                  Number(ch.id) + 1
                )
              : null;

          const eco = buildRadioEcosystemSnapshot(db);
          const chosenGenre = args.musicGenreFocus ? String(args.musicGenreFocus).trim() : 'Zed Afro-Pop';
          const musicTrackIds = selectMusicTracksFromPool(
            eco.musicPoolTracks,
            Array.isArray(args.musicTrackIds) ? args.musicTrackIds : [],
            chosenGenre,
            Number(ch.id),
            4
          );
          const dayNum: 1 | 2 = Number(args.dayNumber) === 2 ? 2 : 1;
          const scheduledDate = getLusakaCatDateYmd(dayNum - 1);
          const timeWindow = args.hourSlot ? String(args.hourSlot).trim() : '18:00–18:30 CAT';

          const pkg = await generate30MinRadioTopicPackageWithGemini({
            channelName: String(ch.name),
            channelSlug: slug,
            channelCategory: String(ch.category),
            languageFocus: ch.language_focus ? String(ch.language_focus) : 'English',
            topicTitle: topicTitleSeed,
            trendContext,
            interactionMode: mode,
            hostOneName: presenter.name,
            hostTwoName: cohost?.name || null,
            sponsorName: ch.sponsor_name ? String(ch.sponsor_name) : null,
          });

          const rawSourceUrls: TrendSourceLink[] = Array.isArray(args.sourceUrls)
            ? args.sourceUrls
                .map((u) => String(u || '').trim())
                .filter((u) => /^https?:\/\//i.test(u))
                .map((uri) => ({ title: uri, uri }))
            : [];
          for (const s of rawSourceUrls) addFeedbackSource(s.title, s.uri);

          const topicId = insert30MinChannelTopic(db, {
            channelId: Number(ch.id),
            title: pkg.title,
            topicBrief: pkg.topicBrief,
            scriptGuidance: pkg.scriptGuidance,
            segments: pkg.segments,
            trendSources: rawSourceUrls.length > 0 ? rawSourceUrls : collectedSources.slice(0, 4),
            hourSlot: timeWindow,
            interactionMode: mode,
            coverImageUrl: ch.cover_image_url ? String(ch.cover_image_url) : null,
            createdBy: adminId,
            durationMinutes: 30,
            presenterName: presenter.name,
            presenterVoice: presenter.voice,
            cohostName: cohost && cohost.name !== presenter.name ? cohost.name : null,
            cohostVoice: cohost && cohost.name !== presenter.name ? cohost.voice : null,
            scheduledDate,
            scheduledDayIndex: dayNum,
            musicTrackIds,
          });

          const nextSlotIndex =
            ((db
              .prepare('SELECT COUNT(*) as c FROM ai_2day_program_schedule WHERE day_number = ?')
              .get(dayNum) as { c: number })?.c || 0) + 1;

          const slotId = upsertTwoDayProgramSlot(db, {
            dayNumber: dayNum,
            scheduleDate: scheduledDate,
            slotIndex: nextSlotIndex,
            timeWindow,
            channelId: Number(ch.id),
            topicId,
            showTitle: pkg.title,
            topicSummary: pkg.topicBrief,
            durationMinutes: 30,
            presenterName: presenter.name,
            presenterVoice: presenter.voice,
            cohostName: cohost && cohost.name !== presenter.name ? cohost.name : null,
            cohostVoice: cohost && cohost.name !== presenter.name ? cohost.voice : null,
            interactionMode: mode,
            musicTrackIds,
            musicGenreFocus: chosenGenre,
            musicRationale: `Selected ${musicTrackIds.length} ${chosenGenre} tracks from the Music Pool to complement ${pkg.title}.`,
            advertIds: eco.activeAdverts.slice(0, 1).map((a) => Number(a.id)),
            trendSourceNote: trendContext.slice(0, 180),
            adminStatus: 'pending_review',
            createdBy: adminId,
          });

          toolResult = {
            ok: true,
            topicId,
            slotId,
            dayNumber: dayNum,
            scheduleDate: scheduledDate,
            timeWindow,
            channelId: Number(ch.id),
            channelSlug: slug,
            channelName: String(ch.name),
            title: pkg.title,
            presenterName: presenter.name,
            cohostName: cohost && cohost.name !== presenter.name ? cohost.name : null,
            musicTrackIds,
            durationMinutes: 30,
            segmentsCount: pkg.segments.length,
            segments: pkg.segments,
          };
        } else if (fc.name === 'schedule_2day_shows_with_music_and_presenters') {
          const plan = await generateTwoDayProgramPlanWithGemini(db, adminId, {
            focusArea: args.focusArea ? String(args.focusArea) : undefined,
            slotsPerDay: args.slotsPerDay ? Number(args.slotsPerDay) : 5,
            dayNumber: Number(args.dayNumber) === 1 ? 1 : Number(args.dayNumber) === 2 ? 2 : undefined,
            adminFeedback: args.adminFeedback ? String(args.adminFeedback) : undefined,
            trendContextSummary: args.trendContextSummary ? String(args.trendContextSummary) : undefined,
            sources: collectedSources,
          });
          for (const s of plan.sources) addFeedbackSource(s.title, s.uri);
          toolResult = {
            ok: true,
            day1Date: plan.day1Date,
            day2Date: plan.day2Date,
            summary: plan.summary,
            createdCount: plan.createdSlots.length,
            slots: plan.createdSlots.map((sl) => ({
              slotId: sl.id,
              dayNumber: sl.dayNumber,
              scheduleDate: sl.scheduleDate,
              timeWindow: sl.timeWindow,
              channelSlug: sl.channelSlug,
              showTitle: sl.showTitle,
              presenterName: sl.presenterName,
              cohostName: sl.cohostName,
              trackCount: sl.musicTracks.length,
              musicGenreFocus: sl.musicGenreFocus,
            })),
          };
        } else if (fc.name === 'redo_2day_show_slot') {
          const slotId = Number(args.slotId);
          if (!Number.isInteger(slotId) || slotId <= 0) {
            throw new Error('Valid slotId is required for redo_2day_show_slot');
          }
          const redone = await regenerateSingleTwoDaySlotWithGemini(
            db,
            adminId,
            slotId,
            args.adminFeedback ? String(args.adminFeedback) : undefined
          );
          for (const s of redone.sources) addFeedbackSource(s.title, s.uri);
          toolResult = {
            ok: true,
            slotId: redone.slot.id,
            dayNumber: redone.slot.dayNumber,
            scheduleDate: redone.slot.scheduleDate,
            timeWindow: redone.slot.timeWindow,
            channelSlug: redone.slot.channelSlug,
            showTitle: redone.slot.showTitle,
            presenterName: redone.slot.presenterName,
            cohostName: redone.slot.cohostName,
            trackCount: redone.slot.musicTracks.length,
            musicGenreFocus: redone.slot.musicGenreFocus,
          };
        } else if (fc.name === 'list_advert_image_pool') {
          const st = String(args.status || 'available');
          const statusFilter = st === 'used' || st === 'all' || st === 'archived' ? st : 'available';
          const items = listAdvertImagePool(db, { status: statusFilter, limit: 50 });
          toolResult = { ok: true, count: items.length, statusFilter, items };
        } else if (fc.name === 'auto_create_adverts_from_pool') {
          const allAvailable = listAdvertImagePool(db, { status: 'available', limit: 30 });
          const requestedIds = Array.isArray(args.poolIds)
            ? args.poolIds.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0)
            : [];
          const maxCount = Math.max(1, Math.min(5, Number(args.maxCount || 3)));
          const targets =
            requestedIds.length > 0
              ? allAvailable.filter((p) => requestedIds.includes(p.id)).slice(0, maxCount)
              : allAvailable.slice(0, maxCount);

          if (targets.length === 0) {
            toolResult = {
              ok: true,
              createdCount: 0,
              message: 'No available images found in the Adverts Image Pool. Ask admin to upload images into the Adverts Pool first.',
              createdAdverts: [],
            };
          } else {
            const ecosystem = buildRadioEcosystemSnapshot(db);
            const createdAdverts = [];
            for (const poolItem of targets) {
              const placed = await analyzeAndPlacePoolAdvertWithGemini({
                db,
                adminId,
                poolItem,
                ecosystem,
                synthesizeAudio: Boolean(args.synthesizeAudio),
              });
              for (const s of placed.sources) addFeedbackSource(s.title, s.uri);
              createdAdverts.push(placed);
            }
            toolResult = {
              ok: true,
              createdCount: createdAdverts.length,
              createdAdverts,
            };
          }
        } else if (fc.name === 'audit_radio_channels_health') {
          const ecosystem = buildRadioEcosystemSnapshot(db);
          const findings: string[] = [];
          const channelsNeedingTopics: string[] = [];
          for (const ch of ecosystem.channels) {
            const slug = String(ch.slug);
            const format = String(ch.format);
            const activeTopics = Number(ch.active_topics_count || 0);
            if (format === 'podcast_talk' && activeTopics === 0) {
              channelsNeedingTopics.push(slug);
              findings.push(`Channel "${String(ch.name)}" (${slug}) has 0 active scheduled topics.`);
            } else if (format === 'podcast_talk' && activeTopics < 2) {
              findings.push(`Channel "${String(ch.name)}" (${slug}) has only ${activeTopics} topic — recommend adding fresh 30-min trending topics.`);
            }
          }
          if (ecosystem.advertPoolCounts.available > 0) {
            findings.push(
              `${ecosystem.advertPoolCounts.available} image(s) waiting in Adverts Image Pool ready for autonomous advert creation & placement.`
            );
          } else {
            findings.push('Adverts Image Pool currently has 0 available images.');
          }
          if (ecosystem.activeAdverts.length === 0) {
            findings.push('Zero active radio adverts live right now — upload pool images or research a brand.');
          }
          toolResult = {
            ok: true,
            totalChannels: ecosystem.channels.length,
            activeChannels: ecosystem.channels.filter((c) => Number(c.is_active) === 1).length,
            channelsNeedingTopics,
            advertPoolCounts: ecosystem.advertPoolCounts,
            activeAdvertsCount: ecosystem.activeAdverts.length,
            findings,
          };
        } else {
          throw new Error(`Action ${fc.name} is not whitelisted`);
        }

        writeAuditLog(
          db,
          adminId,
          'admin_ai',
          `AI_${fc.name.toUpperCase()}`,
          'ai_assistant',
          String(
            args.campaignId ||
              args.itemId ||
              args.trackId ||
              args.playlistId ||
              args.hourIndex ||
              args.targetId ||
              args.channelSlug ||
              args.campaignCode ||
              args.key ||
              'ops'
          ),
          { args: { ...args, rawPackJson: args.rawPackJson ? '[JSON_PACK]' : undefined }, result: toolResult }
        );
      } catch (err) {
        toolResult = { error: err instanceof Error ? err.message : 'Execution failed' };
      }

      actionsExecuted.push({ name: fc.name || 'unknown', args, result: toolResult });
      functionResponses.push({
        functionResponse: {
          id: fc.id,
          name: fc.name,
          response: { result: toolResult },
        },
      });
    }

    contents.push({ role: 'user', parts: functionResponses });
  }

  const feedbackSummary: AdminFeedbackSummary = {
    trendsDiscovered: [],
    channelsManaged: [],
    topicsCreated: [],
    twoDaySchedule: [],
    advertsCreated: [],
    healthFindings: [],
  };

  for (const act of actionsExecuted) {
    const res = (act.result || {}) as Record<string, unknown>;
    if (act.name === 'search_zambia_social_trends' && Array.isArray(res.trends)) {
      for (const t of res.trends as Array<Record<string, unknown>>) {
        feedbackSummary.trendsDiscovered.push({
          topicTitle: String(t.topicTitle || ''),
          platformOrSource: String(t.platformOrSource || 'Zambia Social'),
          recommendedChannelSlug: t.recommendedChannelSlug ? String(t.recommendedChannelSlug) : undefined,
        });
      }
    } else if (act.name === 'auto_manage_channel' && res.ok) {
      feedbackSummary.channelsManaged.push({
        slug: String(res.slug || ''),
        name: String(res.name || ''),
        action: String(res.action || 'updated'),
        summary: `${String(res.action || 'updated')} radio channel (${String(res.slug || '')})`,
      });
    } else if (act.name === 'create_30min_channel_topic' && res.ok) {
      feedbackSummary.topicsCreated.push({
        topicId: Number(res.topicId || 0),
        channelSlug: String(res.channelSlug || ''),
        title: String(res.title || ''),
        durationMinutes: Number(res.durationMinutes || 30),
      });
      if (res.slotId) {
        feedbackSummary.twoDaySchedule.push({
          slotId: Number(res.slotId),
          dayNumber: Number(res.dayNumber) === 2 ? 2 : 1,
          scheduleDate: String(res.scheduleDate || getLusakaCatDateYmd(0)),
          timeWindow: String(res.timeWindow || '18:00–18:30 CAT'),
          channelSlug: String(res.channelSlug || ''),
          showTitle: String(res.title || ''),
          presenterName: String(res.presenterName || 'DJ Mwape'),
          cohostName: res.cohostName ? String(res.cohostName) : null,
          trackCount: Array.isArray(res.musicTrackIds) ? res.musicTrackIds.length : 0,
        });
      }
    } else if (act.name === 'schedule_2day_shows_with_music_and_presenters' && Array.isArray(res.slots)) {
      for (const sl of res.slots as Array<Record<string, unknown>>) {
        feedbackSummary.twoDaySchedule.push({
          slotId: Number(sl.slotId || 0),
          dayNumber: Number(sl.dayNumber) === 2 ? 2 : 1,
          scheduleDate: String(sl.scheduleDate || ''),
          timeWindow: String(sl.timeWindow || ''),
          channelSlug: String(sl.channelSlug || ''),
          showTitle: String(sl.showTitle || ''),
          presenterName: String(sl.presenterName || ''),
          cohostName: sl.cohostName ? String(sl.cohostName) : null,
          trackCount: Number(sl.trackCount || 0),
          musicGenreFocus: sl.musicGenreFocus ? String(sl.musicGenreFocus) : null,
        });
      }
    } else if (act.name === 'auto_create_adverts_from_pool' && Array.isArray(res.createdAdverts)) {
      for (const ad of res.createdAdverts as Array<Record<string, unknown>>) {
        feedbackSummary.advertsCreated.push({
          advertId: Number(ad.advertId || 0),
          poolId: ad.poolId ? Number(ad.poolId) : undefined,
          brandName: String(ad.brandName || ''),
          title: String(ad.title || ''),
          targetChannelSlugs: Array.isArray(ad.targetChannelSlugs) ? ad.targetChannelSlugs.map(String) : [],
          matchedGenres: Array.isArray(ad.matchedGenres) ? ad.matchedGenres.map(String) : [],
          placementRationale: String(ad.placementRationale || ''),
          imageUrl: String(ad.imageUrl || ''),
        });
      }
    } else if (act.name === 'audit_radio_channels_health' && Array.isArray(res.findings)) {
      feedbackSummary.healthFindings.push(...(res.findings as string[]).map(String));
    }
  }

  return {
    reply: finalReply,
    actionsExecuted,
    sources: collectedSources.slice(0, 10),
    feedbackSummary,
  };
}


