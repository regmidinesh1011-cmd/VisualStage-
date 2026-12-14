import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth, type DecodedIdToken } from 'firebase-admin/auth';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

function getFirebaseProjectId(): string {
  try {
    const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: string };
      if (raw.projectId && raw.projectId !== 'remixed-project-id') {
        return raw.projectId;
      }
    }
  } catch {
    // ignore malformed config
  }
  return '';
}

const firebaseProjectId = getFirebaseProjectId();
const adminApp = firebaseProjectId
  ? getApps().length
    ? getApp()
    : initializeApp({ projectId: firebaseProjectId })
  : null;

interface AuthenticatedRequest extends Request {
  authUser?: DecodedIdToken;
}

async function requireVerifiedAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  if (!adminApp) {
    res.status(503).json({ error: 'Authentication service is not configured.' });
    return;
  }

  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim();

  if (!token) {
    res.status(401).json({ error: 'Sign in required before calling studio endpoints.' });
    return;
  }

  try {
    const decoded = await getAdminAuth(adminApp).verifyIdToken(token);
    if (!decoded.email_verified) {
      res.status(403).json({ error: 'Verified email required to access VisualStage APIs.' });
      return;
    }
    req.authUser = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired session token. Please sign in again.' });
  }
}

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

interface GroundedSource {
  title: string;
  url: string;
  domain: string;
}

interface InternetVideoClip {
  id: string;
  title: string;
  provider: 'Wikimedia Commons' | 'NASA Media' | 'Internet Archive';
  rawUrl: string;
  proxyUrl: string;
  thumbnailUrl: string;
  mimeType: string;
  attribution: string;
}

const ALLOWED_MEDIA_HOST_SUFFIXES = [
  'upload.wikimedia.org',
  'commons.wikimedia.org',
  'images-assets.nasa.gov',
  'archive.org',
];

function isAllowedMediaUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    if (parsed.username || parsed.password || parsed.port) {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_MEDIA_HOST_SUFFIXES.some(
      (suffix) => host === suffix || host.endsWith(`.${suffix}`)
    );
  } catch {
    return false;
  }
}

async function fetchWithSafeRedirects(
  initialUrl: string,
  headers: Record<string, string>,
  signal: AbortSignal,
  maxRedirects = 5
): Promise<globalThis.Response> {
  let currentUrl = initialUrl;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    if (!isAllowedMediaUrl(currentUrl)) {
      throw new Error('Redirect target host is not allowlisted.');
    }
    const resp = await fetch(currentUrl, {
      headers,
      redirect: 'manual',
      signal,
    });
    if (resp.status >= 300 && resp.status < 400) {
      const location = resp.headers.get('location');
      if (!location) {
        return resp;
      }
      await resp.body?.cancel().catch(() => {});
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }
    return resp;
  }
  throw new Error('Too many upstream media redirects.');
}

function inferVideoContentType(rawUrl: string): string {
  const lower = rawUrl.split('?')[0].toLowerCase();
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.ogv') || lower.endsWith('.ogg')) return 'video/ogg';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  return 'video/mp4';
}

const VALID_BUILT_IN_SKILL_IDS = new Set([
  'skill-sports-debate',
  'skill-tech-breakdown',
  'skill-visual-explainer',
  'skill-growth-radar',
  'skill-docu-essay',
]);

const VALID_SECTION_TYPES = new Set(['hook', 'update', 'analysis', 'evidence', 'outro']);
const VALID_CHARACTER_MOODS = new Set(['explain', 'excited', 'analytical', 'breaking']);
const VALID_LAYOUT_MODES = new Set(['split_screen', 'pip_host', 'broll_cutaway', 'stage_focus']);
const VALID_CAMERA_PRESETS = new Set(['medium', 'closeup', 'wide', 'over_shoulder']);
const VALID_MOTION_STYLES = new Set([
  'hold',
  'dolly_in',
  'dolly_out',
  'pan_left',
  'pan_right',
  'orbit_arc',
  'crane_up',
  'dramatic_push',
]);
const VALID_EASING_STYLES = new Set(['linear', 'ease_in_out', 'ease_out', 'cinematic']);

function normalizeEnum<T extends string>(val: unknown, allowed: Set<string>, fallback: T): T {
  const str = typeof val === 'string' ? val.trim().toLowerCase() : '';
  return (allowed.has(str) ? str : fallback) as T;
}

function makeProxyUrl(rawUrl: string): string {
  return `/api/media/proxy?url=${encodeURIComponent(rawUrl)}`;
}

function extractDomain(urlStr: string): string {
  try {
    return new URL(urlStr).hostname.replace(/^www\./, '');
  } catch {
    return 'web';
  }
}

function stripHtml(input: string): string {
  return input.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
}

async function searchWikimediaVideos(query: string, limit: number): Promise<InternetVideoClip[]> {
  try {
    const url =
      `https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search` +
      `&gsrnamespace=6&gsrsearch=${encodeURIComponent(`${query} filetype:video`)}` +
      `&gsrlimit=12&prop=imageinfo&iiprop=url|mime|size|thumburl|extmetadata&iiurlwidth=640`;

    const res = await fetch(url, {
      headers: {
        'User-Agent': 'VoxStageStudio/1.0 (https://aistudio.google.com)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(7500),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            pageid: number;
            title: string;
            imageinfo?: Array<{
              url?: string;
              mime?: string;
              size?: number;
              thumburl?: string;
              extmetadata?: {
                Artist?: { value?: string };
                LicenseShortName?: { value?: string };
              };
            }>;
          }
        >;
      };
    };

    const pages = Object.values(data.query?.pages ?? {});
    const clips: InternetVideoClip[] = [];

    for (const page of pages) {
      const info = page.imageinfo?.[0];
      if (!info?.url || !info.mime) continue;
      if (!info.mime.startsWith('video/')) continue;
      if (typeof info.size === 'number' && info.size > 65_000_000) continue;
      if (!isAllowedMediaUrl(info.url)) continue;

      const cleanTitle = page.title
        .replace(/^File:/, '')
        .replace(/\.(webm|mp4|ogv|mov)$/i, '')
        .replace(/[_-]+/g, ' ')
        .trim();

      const artist = stripHtml(info.extmetadata?.Artist?.value ?? 'Wikimedia Contributor');
      const license = stripHtml(info.extmetadata?.LicenseShortName?.value ?? 'CC / Public Domain');

      clips.push({
        id: `wm-${page.pageid}`,
        title: cleanTitle.slice(0, 72) || 'Wikimedia Video Clip',
        provider: 'Wikimedia Commons',
        rawUrl: info.url,
        proxyUrl: makeProxyUrl(info.url),
        thumbnailUrl: info.thumburl || '',
        mimeType: info.mime,
        attribution: `${artist.slice(0, 36)} · ${license}`,
      });
      if (clips.length >= limit) break;
    }

    return clips;
  } catch {
    return [];
  }
}

async function searchNasaVideos(query: string, limit: number): Promise<InternetVideoClip[]> {
  try {
    const url = `https://images-api.nasa.gov/search?q=${encodeURIComponent(query)}&media_type=video`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      collection?: {
        items?: Array<{
          href?: string;
          data?: Array<{ nasa_id?: string; title?: string }>;
          links?: Array<{ href?: string; rel?: string }>;
        }>;
      };
    };

    const items = (data.collection?.items ?? []).slice(0, limit + 2);
    const clips: InternetVideoClip[] = [];

    await Promise.all(
      items.map(async (item) => {
        if (!item.href) return;
        const manifestUrl = item.href.replace(/^http:\/\//, 'https://');
        if (!isAllowedMediaUrl(manifestUrl)) return;
        try {
          const manifestRes = await fetch(manifestUrl, { signal: AbortSignal.timeout(5000) });
          if (!manifestRes.ok) return;
          const files = (await manifestRes.json()) as string[];
          const mp4Url =
            files.find((f) => f.endsWith('~medium.mp4')) ||
            files.find((f) => f.endsWith('~small.mp4')) ||
            files.find((f) => f.endsWith('.mp4'));
          if (!mp4Url) return;
          const httpsUrl = mp4Url.replace(/^http:\/\//, 'https://');
          if (!isAllowedMediaUrl(httpsUrl)) return;

          const thumb =
            item.links?.find((l) => l.rel === 'preview')?.href?.replace(/^http:\/\//, 'https://') ||
            files.find((f) => f.endsWith('~thumb.jpg'))?.replace(/^http:\/\//, 'https://') ||
            '';

          const meta = item.data?.[0];
          clips.push({
            id: `nasa-${meta?.nasa_id ?? Math.random().toString(36).slice(2, 8)}`,
            title: (meta?.title || 'NASA Archival Video').slice(0, 72),
            provider: 'NASA Media',
            rawUrl: httpsUrl,
            proxyUrl: makeProxyUrl(httpsUrl),
            thumbnailUrl: thumb,
            mimeType: 'video/mp4',
            attribution: 'NASA Image & Video Library (Public Domain)',
          });
        } catch {
          // Ignore individual manifest failure
        }
      })
    );

    return clips.slice(0, limit);
  } catch {
    return [];
  }
}

async function searchInternetArchiveVideos(query: string, limit: number): Promise<InternetVideoClip[]> {
  try {
    const searchUrl =
      `https://archive.org/advancedsearch.php?q=${encodeURIComponent(
        `(${query}) AND mediatype:movies`
      )}&fl[]=identifier,title,downloads&sort[]=downloads+desc&rows=5&output=json`;

    const res = await fetch(searchUrl, {
      headers: {
        'User-Agent': 'VoxStageStudio/1.0 (https://aistudio.google.com)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      response?: {
        docs?: Array<{ identifier?: string; title?: string }>;
      };
    };

    const docs = (data.response?.docs ?? []).slice(0, 3);
    const clips: InternetVideoClip[] = [];

    await Promise.all(
      docs.map(async (doc) => {
        if (!doc.identifier) return;
        try {
          const filesRes = await fetch(`https://archive.org/metadata/${doc.identifier}/files`, {
            headers: { 'User-Agent': 'VoxStageStudio/1.0' },
            signal: AbortSignal.timeout(5000),
          });
          if (!filesRes.ok) return;
          const filesJson = (await filesRes.json()) as {
            result?: Array<{ name?: string; format?: string; size?: string }>;
          };
          const mp4File = (filesJson.result ?? []).find((f) => {
            if (!f.name || !f.name.toLowerCase().endsWith('.mp4')) return false;
            const sizeBytes = Number(f.size || 0);
            return sizeBytes > 50_000 && sizeBytes < 55_000_000;
          });
          if (!mp4File?.name) return;
          const rawUrl = `https://archive.org/download/${doc.identifier}/${encodeURIComponent(mp4File.name)}`;
          if (!isAllowedMediaUrl(rawUrl)) return;

          clips.push({
            id: `ia-${doc.identifier}`,
            title: (doc.title || doc.identifier).slice(0, 72),
            provider: 'Internet Archive',
            rawUrl,
            proxyUrl: makeProxyUrl(rawUrl),
            thumbnailUrl: `https://archive.org/services/img/${doc.identifier}`,
            mimeType: 'video/mp4',
            attribution: 'Internet Archive Moving Images',
          });
        } catch {
          // Ignore individual metadata failure
        }
      })
    );

    return clips.slice(0, limit);
  } catch {
    return [];
  }
}

async function searchInternetVideos(query: string, limit = 6): Promise<InternetVideoClip[]> {
  const cleanQuery = query.replace(/[^\w\s-]/g, ' ').replace(/\s+/g, ' ').trim() || 'technology earth';

  const [wikimedia, nasa, archive] = await Promise.all([
    searchWikimediaVideos(cleanQuery, Math.ceil(limit / 2) + 1),
    searchNasaVideos(cleanQuery, 2),
    searchInternetArchiveVideos(cleanQuery, 2),
  ]);

  let combined = [...wikimedia, ...nasa, ...archive];

  // If specialized query yielded too few clips, broaden using top keywords
  if (combined.length < 2) {
    const words = cleanQuery.split(' ').filter((w) => w.length >= 3);
    const broader = words.slice(0, 2).join(' ') || 'science technology';
    const extraWm = await searchWikimediaVideos(broader, limit);
    combined = [...combined, ...extraWm];
  }

  // Final safety fallback on general high-availability Wikimedia/NASA clips
  if (combined.length === 0) {
    const [fallbackWm, fallbackNasa] = await Promise.all([
      searchWikimediaVideos('earth city technology', 4),
      searchNasaVideos('earth orbit', 2),
    ]);
    combined = [...fallbackWm, ...fallbackNasa];
  }

  // Deduplicate by rawUrl
  const seen = new Set<string>();
  const unique: InternetVideoClip[] = [];
  for (const clip of combined) {
    if (!seen.has(clip.rawUrl)) {
      seen.add(clip.rawUrl);
      unique.push(clip);
    }
    if (unique.length >= limit) break;
  }

  return unique;
}

const analysisCache = new Map<string, { expiresAt: number; payload: unknown }>();
const ttsCache = new Map<string, string>();

interface LiveWebContext {
  sources: GroundedSource[];
  briefLines: string[];
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .trim();
}

async function fetchLiveWebUpdatesAndSources(topic: string): Promise<LiveWebContext> {
  const sources: GroundedSource[] = [];
  const briefLines: string[] = [];
  const seenUrls = new Set<string>();

  const newsPromise = (async () => {
    try {
      const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(
        topic
      )}&hl=en-US&gl=US&ceid=US:en`;
      const res = await fetch(rssUrl, {
        headers: { 'User-Agent': 'VoxStageStudio/1.0' },
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) return;
      const xml = await res.text();
      const itemRegex = /<item>([\s\S]*?)<\/item>/g;
      let match: RegExpExecArray | null;
      let count = 0;
      while ((match = itemRegex.exec(xml)) !== null && count < 6) {
        const block = match[1];
        const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/);
        const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/);
        const pubMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/);
        const srcMatch = block.match(/<source[^>]*url="([^"]+)"[^>]*>([\s\S]*?)<\/source>/);

        const title = decodeXmlEntities(titleMatch?.[1] ?? '');
        const link = decodeXmlEntities(linkMatch?.[1] ?? '');
        const pubDate = decodeXmlEntities(pubMatch?.[1] ?? '');
        const publisher = decodeXmlEntities(srcMatch?.[2] ?? '');
        const publisherDomain = srcMatch?.[1] ? extractDomain(srcMatch[1]) : 'news.google.com';

        if (title && link && !seenUrls.has(link)) {
          seenUrls.add(link);
          sources.push({
            title,
            url: link,
            domain: publisher ? `${publisher} (${publisherDomain})` : publisherDomain,
          });
          briefLines.push(`- [NEWS ${pubDate || 'Recent'}] ${title}${publisher ? ` (${publisher})` : ''}`);
          count++;
        }
      }
    } catch {
      // Ignore transient RSS fetch issue
    }
  })();

  const wikiPromise = (async () => {
    try {
      const wikiUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
        topic
      )}&srlimit=3&format=json`;
      const res = await fetch(wikiUrl, {
        headers: { 'User-Agent': 'VoxStageStudio/1.0 (https://aistudio.google.com)' },
        signal: AbortSignal.timeout(5500),
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        query?: {
          search?: Array<{ title?: string; snippet?: string; pageid?: number }>;
        };
      };
      for (const item of data.query?.search ?? []) {
        if (!item.title) continue;
        const pageUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(
          item.title.replace(/\s+/g, '_')
        )}`;
        if (!seenUrls.has(pageUrl)) {
          seenUrls.add(pageUrl);
          sources.push({
            title: `${item.title} — Wikipedia`,
            url: pageUrl,
            domain: 'en.wikipedia.org',
          });
          const snippet = stripHtml(item.snippet ?? '');
          briefLines.push(`- [REFERENCE] ${item.title}: ${snippet}`);
        }
      }
    } catch {
      // Ignore transient wiki fetch issue
    }
  })();

  await Promise.all([newsPromise, wikiPromise]);
  return { sources, briefLines };
}

function extractStatus(err: unknown): number {
  const s = (err as { status?: number })?.status;
  if (typeof s === 'number') return s;
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) return 429;
  if (msg.includes('403') || msg.includes('PERMISSION_DENIED')) return 403;
  if (msg.includes('400') || msg.includes('INVALID_ARGUMENT')) return 400;
  return 500;
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 503 || status === 502;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateWithRetryAndFallback(
  buildParams: (model: string) => Parameters<typeof ai.models.generateContent>[0],
  models: string[] = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite']
) {
  let lastErr: unknown;
  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await ai.models.generateContent(buildParams(model));
      } catch (err) {
        lastErr = err;
        const status = extractStatus(err);
        if (!isRetryableStatus(status)) {
          throw err;
        }
        await sleep(700 * (attempt + 1));
      }
    }
  }
  throw lastErr;
}

async function ttsWithRetry(
  buildParams: () => Parameters<typeof ttsAi.models.generateContent>[0]
) {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await ttsAi.models.generateContent(buildParams());
    } catch (err) {
      lastErr = err;
      const status = extractStatus(err);
      if (!isRetryableStatus(status) || attempt === 2) {
        throw err;
      }
      await sleep(1000 * (attempt + 1));
    }
  }
  throw lastErr;
}

function extractJsonObject<T>(rawText: string): T {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  const jsonSlice =
    firstBrace !== -1 && lastBrace > firstBrace
      ? candidate.slice(firstBrace, lastBrace + 1)
      : candidate;
  try {
    return JSON.parse(jsonSlice) as T;
  } catch {
    throw new Error('Model returned malformed JSON. Please retry the request.');
  }
}

function handleGeminiError(err: unknown, res: Response) {
  const rawMessage = err instanceof Error ? err.message : 'Unexpected server error';
  const status = extractStatus(err);
  console.error('[Gemini API Error]', status, rawMessage);

  let friendlyMessage = rawMessage;
  if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    friendlyMessage =
      'Gemini API rate limit or quota reached. Wait a few seconds and try again, or select a billing-enabled API key in Settings > Secrets.';
  } else if (status === 403 || rawMessage.includes('API_KEY_INVALID')) {
    friendlyMessage =
      'Gemini API key permission error. Please verify your API key in Settings > Secrets.';
  }

  res.status(status >= 400 && status < 600 ? status : 500).json({
    error: friendlyMessage,
  });
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'visualstage-studio' });
  });

  // 1. Analyze YouTube Channel & Fetch Live Sources + Updates
  app.post('/api/youtube/analyze', requireVerifiedAuth, async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const channelInput = typeof body.channelInput === 'string' ? body.channelInput.trim().slice(0, 160) : '';
      const topic = typeof body.topic === 'string' ? body.topic.trim().slice(0, 200) : '';
      const focusGoal = typeof body.focusGoal === 'string' ? body.focusGoal.trim().slice(0, 300) : '';

      if (!channelInput || !topic) {
        res.status(400).json({ error: 'Please provide both a YouTube channel name/URL and a video topic.' });
        return;
      }

      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({ error: 'GEMINI_API_KEY is not configured in server secrets.' });
        return;
      }

      const cacheKey = `${channelInput.toLowerCase()}::${topic.toLowerCase()}::${focusGoal.toLowerCase()}`;
      const cached = analysisCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        res.json(cached.payload);
        return;
      }
      if (cached) {
        analysisCache.delete(cacheKey);
      }

      // Fetch real-time web news & reference articles concurrently
      const webCtx = await fetchLiveWebUpdatesAndSources(topic.trim());

      let sources: GroundedSource[] = [...webCtx.sources];
      let parsed: Record<string, unknown> | null = null;

      // Try Gemini Google Search grounding first; if Search Grounding hits 429/transient/parse failure, seamlessly fall back to live RSS/Wiki + structured Gemini
      try {
        const searchResp = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Research the YouTube channel "${channelInput}" and search Google for the latest real-world updates on: "${topic}".
Creator goal: ${focusGoal || 'Maximize audience retention, authority with real sources, and visual storytelling'}.

Return ONLY valid JSON:
{
  "channelName": "string",
  "niche": "string",
  "audienceProfile": "string (2 sentences)",
  "contentStrengths": ["string", "string", "string"],
  "retentionOpportunities": ["string", "string", "string"],
  "contentGaps": ["string", "string", "string"],
  "suggestedTitles": [
    { "title": "string", "angle": "string" },
    { "title": "string", "angle": "string" },
    { "title": "string", "angle": "string" }
  ],
  "recommendedSkillId": "one of: skill-sports-debate, skill-tech-breakdown, skill-visual-explainer, skill-growth-radar, skill-docu-essay",
  "recommendationReason": "string (1-2 sentences)",
  "topicUpdates": [
    {
      "headline": "string",
      "summary": "string (1-2 factual sentences)",
      "recencyLabel": "string",
      "impactAngle": "string"
    }
  ]
}`,
          config: {
            tools: [{ googleSearch: {} }],
          },
        });

        const chunks = searchResp.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
        const groundedSources: GroundedSource[] = [];
        const seenUrls = new Set<string>();
        for (const chunk of chunks) {
          const uri = chunk.web?.uri;
          const title = chunk.web?.title;
          if (uri && (uri.startsWith('https://') || uri.startsWith('http://')) && !seenUrls.has(uri)) {
            seenUrls.add(uri);
            groundedSources.push({
              title: title || extractDomain(uri),
              url: uri,
              domain: extractDomain(uri),
            });
          }
        }
        if (groundedSources.length > 0) {
          sources = groundedSources;
        }
        parsed = extractJsonObject<Record<string, unknown>>(searchResp.text ?? '{}');
      } catch (searchErr) {
        const errStatus = extractStatus(searchErr);
        if (errStatus === 401 || errStatus === 403) {
          throw searchErr;
        }
        // Fallback: use live web context (Google News RSS + Wikipedia) with structured Gemini call
        const structuredResp = await generateWithRetryAndFallback((model) => ({
          model,
          contents: `Analyze this YouTube channel and synthesize live web updates into structured JSON for a 3D video production studio.
Channel: ${channelInput}
Topic: ${topic}
Creator Goal: ${focusGoal || 'Maximize audience retention, authority with real sources, and visual storytelling'}

Live Web Headlines & Reference Articles:
${webCtx.briefLines.join('\n') || `Topic focus: ${topic}`}

Available Production Skills (pick the best matching ID for recommendedSkillId):
- "skill-sports-debate": Sports Debate & Player Legacy Breakdown
- "skill-tech-breakdown": Investigative Tech & News Breakdown
- "skill-visual-explainer": Deep-Dive Visual Explainer
- "skill-growth-radar": Channel Growth & Trend Radar
- "skill-docu-essay": Documentary Story Essay`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                channelName: { type: Type.STRING },
                niche: { type: Type.STRING },
                audienceProfile: { type: Type.STRING },
                contentStrengths: { type: Type.ARRAY, items: { type: Type.STRING } },
                retentionOpportunities: { type: Type.ARRAY, items: { type: Type.STRING } },
                contentGaps: { type: Type.ARRAY, items: { type: Type.STRING } },
                suggestedTitles: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      angle: { type: Type.STRING },
                    },
                  },
                },
                recommendedSkillId: { type: Type.STRING },
                recommendationReason: { type: Type.STRING },
                topicUpdates: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      headline: { type: Type.STRING },
                      summary: { type: Type.STRING },
                      recencyLabel: { type: Type.STRING },
                      impactAngle: { type: Type.STRING },
                    },
                  },
                },
              },
            },
          },
        }));
        parsed = extractJsonObject<Record<string, unknown>>(structuredResp.text ?? '{}');
      }

      const rawSkillId = typeof parsed?.recommendedSkillId === 'string' ? parsed.recommendedSkillId.trim() : '';
      const payload = {
        channelName: String(parsed?.channelName || channelInput),
        niche: String(parsed?.niche || 'YouTube Creator Channel'),
        audienceProfile: String(parsed?.audienceProfile || ''),
        contentStrengths: Array.isArray(parsed?.contentStrengths) ? parsed.contentStrengths : [],
        retentionOpportunities: Array.isArray(parsed?.retentionOpportunities)
          ? parsed.retentionOpportunities
          : [],
        contentGaps: Array.isArray(parsed?.contentGaps) ? parsed.contentGaps : [],
        suggestedTitles: Array.isArray(parsed?.suggestedTitles) ? parsed.suggestedTitles : [],
        recommendedSkillId: VALID_BUILT_IN_SKILL_IDS.has(rawSkillId)
          ? rawSkillId
          : 'skill-tech-breakdown',
        recommendationReason: String(parsed?.recommendationReason || ''),
        topicUpdates: Array.isArray(parsed?.topicUpdates) ? parsed.topicUpdates : [],
        sources: sources.slice(0, 10),
        analyzedAt: new Date().toISOString(),
      };

      if (analysisCache.size >= 40) {
        const oldestKey = analysisCache.keys().next().value;
        if (oldestKey) analysisCache.delete(oldestKey);
      }
      analysisCache.set(cacheKey, {
        expiresAt: Date.now() + 15 * 60 * 1000,
        payload,
      });

      res.json(payload);
    } catch (err) {
      handleGeminiError(err, res);
    }
  });

  // 2. Search Internet Video Clips (Wikimedia Commons, NASA Video Library, Internet Archive)
  app.post('/api/media/search-videos', requireVerifiedAuth, async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const query = typeof body.query === 'string' ? body.query.trim().slice(0, 120) : '';
      const limit = typeof body.limit === 'number' && Number.isFinite(body.limit) ? body.limit : 6;
      if (!query) {
        res.status(400).json({ error: 'Search query is required.' });
        return;
      }
      const clips = await searchInternetVideos(query, Math.max(1, Math.min(Math.round(limit), 12)));
      res.json({ clips });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to search video clips';
      res.status(500).json({ error: message });
    }
  });

  // 3. CORS-Safe Video Stream Proxy (allows <video crossOrigin="anonymous"> + Canvas recording)
  app.get('/api/media/proxy', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    if (!rawUrl || !isAllowedMediaUrl(rawUrl)) {
      res.status(403).json({ error: 'Media URL not allowed.' });
      return;
    }

    const abortController = new AbortController();
    const timeoutId = setTimeout(() => abortController.abort(), 25000);
    const onClientClose = () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    };
    res.on('close', onClientClose);

    try {
      const headers: Record<string, string> = {
        'User-Agent': 'VoxStageStudio/1.0 (https://aistudio.google.com)',
      };
      if (typeof req.headers.range === 'string') {
        headers.Range = req.headers.range;
      }

      const upstream = await fetchWithSafeRedirects(
        rawUrl,
        headers,
        abortController.signal
      );

      if (!upstream.ok && upstream.status !== 206) {
        await upstream.body?.cancel().catch(() => {});
        if (!res.headersSent) {
          res.status(upstream.status).json({ error: `Upstream returned ${upstream.status}` });
        }
        return;
      }

      res.status(upstream.status);
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('Cache-Control', 'public, max-age=3600');

      const upstreamType = upstream.headers.get('content-type') || '';
      const resolvedContentType =
        !upstreamType || upstreamType.toLowerCase().startsWith('application/octet-stream')
          ? inferVideoContentType(rawUrl)
          : upstreamType;
      res.setHeader('Content-Type', resolvedContentType);

      const passthroughHeaders = [
        'content-length',
        'content-range',
        'accept-ranges',
      ];
      for (const h of passthroughHeaders) {
        const val = upstream.headers.get(h);
        if (val) res.setHeader(h, val);
      }

      if (!upstream.body) {
        clearTimeout(timeoutId);
        res.end();
        return;
      }

      const nodeStream = Readable.fromWeb(upstream.body as unknown as import('node:stream/web').ReadableStream);
      const cleanupStream = () => {
        clearTimeout(timeoutId);
        if (!res.writableEnded) {
          nodeStream.destroy();
        }
      };
      res.on('close', cleanupStream);
      res.on('finish', () => clearTimeout(timeoutId));
      nodeStream.on('error', () => {
        clearTimeout(timeoutId);
        if (!res.headersSent) res.status(502);
        res.end();
      });
      nodeStream.pipe(res);
    } catch (err) {
      clearTimeout(timeoutId);
      const msg = err instanceof Error ? err.message : 'Proxy stream error';
      if (!res.headersSent && !res.writableEnded) {
        res.status(502).json({ error: msg });
      }
    }
  });

  // 4. Generate Full Creative Storyboard + Auto-Fetch Internet Video Clips per Scene
  app.post('/api/studio/generate-storyboard', requireVerifiedAuth, async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const channelName = typeof body.channelName === 'string' ? body.channelName.trim().slice(0, 120) : '';
      const topic = typeof body.topic === 'string' ? body.topic.trim().slice(0, 200) : '';
      const skill = (body.skill && typeof body.skill === 'object' ? body.skill : null) as {
        id: string;
        name: string;
        description: string;
        hookFormula: string;
        pacing: string;
        citationDensity: string;
        defaultLayout: string;
        voiceStyle: string;
      } | null;
      const sources = Array.isArray(body.sources) ? (body.sources as GroundedSource[]).slice(0, 12) : undefined;
      const updates = Array.isArray(body.updates)
        ? (body.updates as Array<{ headline: string; summary: string; recencyLabel: string }>).slice(0, 10)
        : undefined;

      if (!topic || !skill || typeof skill.name !== 'string') {
        res.status(400).json({ error: 'Topic and production skill are required.' });
        return;
      }

      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({ error: 'GEMINI_API_KEY is not configured in server secrets.' });
        return;
      }

      let activeSources = sources ?? [];
      let activeUpdates = updates ?? [];
      let liveBriefLines: string[] = [];

      if (activeSources.length === 0 || activeUpdates.length === 0) {
        const webCtx = await fetchLiveWebUpdatesAndSources(topic.trim());
        if (activeSources.length === 0) activeSources = webCtx.sources;
        liveBriefLines = webCtx.briefLines;
      }

      const sourceListText = activeSources
        .map((s, idx) => `[${idx}] ${s.title} (${s.domain})`)
        .join('\n');
      const updatesText =
        activeUpdates.length > 0
          ? activeUpdates
              .map((u, idx) => `- Update ${idx + 1} (${u.recencyLabel}): ${u.headline} — ${u.summary}`)
              .join('\n')
          : liveBriefLines.join('\n');

      const storyboardResp = await generateWithRetryAndFallback((model) => ({
        model,
        contents: `You are an elite YouTube director and scriptwriter. Create a creative, engaging 5-scene YouTube video storyboard for an animated 3D presenter character with live internet video B-roll, grounded sources, and topic updates.

Channel: ${channelName || 'Creator Studio'}
Topic: ${topic.trim()}
Production Skill: ${skill.name}
Skill Description: ${skill.description}
Hook Formula: ${skill.hookFormula}
Pacing: ${skill.pacing}
Preferred Layout: ${skill.defaultLayout}
Voice Style: ${skill.voiceStyle}

Latest Topic Updates & Headlines:
${updatesText || `Cover the most recent developments on ${topic.trim()}.`}

Grounded Sources (reference by zero-based sourceIndex):
${sourceListText || '[0] Live Web Research'}

Rules:
0. "videoTitle": A crisp, compelling 6-10 word YouTube title with NO hashtags and NO emojis.
Rules for each scene:
1. "narration": Natural, vivid spoken script (2-3 punchy sentences, ~25-40 words per scene) ready for Text-to-Speech. Include concrete facts from the updates!
2. "videoSearchQuery": 2 to 3 simple, concrete visual English nouns for searching Wikimedia Commons & NASA real video archives (e.g. "rocket launch", "computer microchip", "wind turbine", "city skyline", "solar panel", "ocean waves", "robotic arm", "earth orbit"). Avoid abstract buzzwords!
3. "characterMood": One of "explain", "excited", "analytical", "breaking".
4. "layoutMode": One of "split_screen", "pip_host", "broll_cutaway", "stage_focus". Vary them across scenes for visual rhythm while honoring the skill's defaultLayout.
5. "cameraPreset": Starting camera framing — one of "medium", "closeup", "wide", "over_shoulder".
6. "endCameraPreset": Ending camera framing — one of "medium", "closeup", "wide", "over_shoulder". Vary start-to-end framing across scenes for cinematic movement!
7. "motionStyle": One of "hold", "dolly_in", "dolly_out", "pan_left", "pan_right", "orbit_arc", "crane_up", "dramatic_push".
8. "panAmount": Number between -0.8 and 0.8 (lateral camera pan/truck).
9. "tiltAmount": Number between -0.6 and 0.6 (vertical camera crane/tilt).
10. "zoomDelta": Number between -10 and 8 (FOV lens zoom delta in degrees; negative zooms in tighter, positive widens out).
11. "cameraEasing": One of "cinematic", "ease_in_out", "ease_out", "linear".
12. "lowerThirdHeadline": Crisp 4-6 word broadcast headline.
13. "updateTicker": Crisp 1-line live update fact shown in the video ticker.
14. "sourceIndex": Integer index into Grounded Sources (0 if none).`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              videoTitle: { type: Type.STRING },
              hookAngle: { type: Type.STRING },
              updates: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    headline: { type: Type.STRING },
                    summary: { type: Type.STRING },
                    recencyLabel: { type: Type.STRING },
                  },
                },
              },
              scenes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    sectionType: { type: Type.STRING },
                    narration: { type: Type.STRING },
                    characterMood: { type: Type.STRING },
                    layoutMode: { type: Type.STRING },
                    cameraPreset: { type: Type.STRING },
                    endCameraPreset: { type: Type.STRING },
                    motionStyle: { type: Type.STRING },
                    panAmount: { type: Type.NUMBER },
                    tiltAmount: { type: Type.NUMBER },
                    zoomDelta: { type: Type.NUMBER },
                    cameraEasing: { type: Type.STRING },
                    videoSearchQuery: { type: Type.STRING },
                    lowerThirdHeadline: { type: Type.STRING },
                    updateTicker: { type: Type.STRING },
                    sourceIndex: { type: Type.INTEGER },
                  },
                  required: ['title', 'narration', 'videoSearchQuery'],
                },
              },
            },
            required: ['videoTitle', 'scenes'],
          },
        },
      }));

      const parsed = extractJsonObject<{
        videoTitle?: string;
        hookAngle?: string;
        updates?: Array<{
          headline: string;
          summary: string;
          recencyLabel: string;
          impactAngle?: string;
        }>;
        scenes?: Array<{
          title: string;
          sectionType: 'hook' | 'update' | 'analysis' | 'evidence' | 'outro';
          narration: string;
          characterMood: 'explain' | 'excited' | 'analytical' | 'breaking';
          layoutMode: 'split_screen' | 'pip_host' | 'broll_cutaway' | 'stage_focus';
          cameraPreset: 'medium' | 'closeup' | 'wide' | 'over_shoulder';
          endCameraPreset?: 'medium' | 'closeup' | 'wide' | 'over_shoulder';
          motionStyle?:
            | 'hold'
            | 'dolly_in'
            | 'dolly_out'
            | 'pan_left'
            | 'pan_right'
            | 'orbit_arc'
            | 'crane_up'
            | 'dramatic_push';
          panAmount?: number;
          tiltAmount?: number;
          zoomDelta?: number;
          cameraEasing?: 'linear' | 'ease_in_out' | 'ease_out' | 'cinematic';
          videoSearchQuery: string;
          lowerThirdHeadline: string;
          updateTicker: string;
          sourceIndex: number;
        }>;
      }>(storyboardResp.text ?? '{}');

      if (activeUpdates.length === 0 && Array.isArray(parsed.updates)) {
        activeUpdates = parsed.updates;
      }

      const rawScenes = (parsed.scenes ?? []).filter((s) => s && (s.narration || s.title)).slice(0, 6);
      if (rawScenes.length === 0) {
        res.status(502).json({ error: 'Storyboard returned no scenes. Please try generating again.' });
        return;
      }

      // Automatically fetch real internet video clips for every scene in parallel
      const fallbackLayout = normalizeEnum(
        skill.defaultLayout,
        VALID_LAYOUT_MODES,
        'split_screen'
      );
      const clampNumeric = (val: unknown, min: number, max: number, fallback: number) =>
        typeof val === 'number' && Number.isFinite(val)
          ? Math.min(max, Math.max(min, val))
          : fallback;

      type CamPreset = 'medium' | 'closeup' | 'wide' | 'over_shoulder';
      type MotionStyle =
        | 'hold'
        | 'dolly_in'
        | 'dolly_out'
        | 'pan_left'
        | 'pan_right'
        | 'orbit_arc'
        | 'crane_up'
        | 'dramatic_push';
      type EasingStyle = 'linear' | 'ease_in_out' | 'ease_out' | 'cinematic';

      const enrichedScenes = await Promise.all(
        rawScenes.map(async (scene, idx) => {
          const clips = await searchInternetVideos(scene.videoSearchQuery, 4);
          const startCam = normalizeEnum<CamPreset>(
            scene.cameraPreset,
            VALID_CAMERA_PRESETS,
            'medium'
          );
          const defaultEndCam: CamPreset =
            idx === 0 ? 'closeup' : idx === rawScenes.length - 1 ? 'wide' : startCam;
          const endCam = normalizeEnum<CamPreset>(
            scene.endCameraPreset,
            VALID_CAMERA_PRESETS,
            defaultEndCam
          );
          const defaultMotionStyle: MotionStyle =
            idx === 0 ? 'dramatic_push' : idx % 2 === 1 ? 'pan_right' : 'dolly_in';
          const motionStyle = normalizeEnum<MotionStyle>(
            scene.motionStyle,
            VALID_MOTION_STYLES,
            defaultMotionStyle
          );
          const easing = normalizeEnum<EasingStyle>(
            scene.cameraEasing,
            VALID_EASING_STYLES,
            skill.pacing === 'fast' ? 'ease_out' : 'cinematic'
          );
          const panAmount = clampNumeric(
            scene.panAmount,
            -1,
            1,
            motionStyle === 'pan_left' ? -0.55 : motionStyle === 'pan_right' ? 0.55 : 0
          );
          const tiltAmount = clampNumeric(
            scene.tiltAmount,
            -1,
            1,
            motionStyle === 'crane_up' ? 0.6 : 0.08
          );
          const zoomDelta = clampNumeric(
            scene.zoomDelta,
            -12,
            12,
            motionStyle === 'dolly_out' ? 4 : motionStyle === 'dramatic_push' ? -6 : -3
          );

          return {
            id: `scene-${Date.now()}-${idx}`,
            title: scene.title || `Scene ${idx + 1}`,
            sectionType: normalizeEnum(scene.sectionType, VALID_SECTION_TYPES, 'analysis'),
            narration: scene.narration || '',
            characterMood: normalizeEnum(scene.characterMood, VALID_CHARACTER_MOODS, 'explain'),
            layoutMode: normalizeEnum(scene.layoutMode, VALID_LAYOUT_MODES, fallbackLayout),
            cameraPreset: startCam,
            cameraMotion: {
              startPreset: startCam,
              endPreset: endCam,
              motionStyle,
              panAmount,
              tiltAmount,
              zoomDelta,
              easing,
            },
            videoSearchQuery: scene.videoSearchQuery || topic.trim(),
            lowerThirdHeadline: scene.lowerThirdHeadline || scene.title,
            updateTicker: scene.updateTicker || '',
            sourceIndex:
              typeof scene.sourceIndex === 'number' && activeSources.length > 0
                ? Math.max(0, Math.min(scene.sourceIndex, activeSources.length - 1))
                : 0,
            clips,
            selectedClipId: clips[0]?.id ?? null,
          };
        })
      );

      const cleanTitle = (parsed.videoTitle || `${topic.trim()} — Visual Breakdown`)
        .replace(/#\S+/g, '')
        .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 96);

      res.json({
        videoTitle: cleanTitle || `${topic.trim()} — Visual Breakdown`,
        hookAngle: parsed.hookAngle || skill.hookFormula,
        sources: activeSources,
        updates: activeUpdates,
        scenes: enrichedScenes,
      });
    } catch (err) {
      handleGeminiError(err, res);
    }
  });

  // 5. Generate Real Voiceover Audio using Gemini 3.8 TTS (with Retry & Cache)
  app.post('/api/tts/speak', requireVerifiedAuth, async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const text = typeof body.text === 'string' ? body.text.trim().slice(0, 1200) : '';
      const voiceName = typeof body.voiceName === 'string' ? body.voiceName.trim() : '';
      const style = typeof body.style === 'string' ? body.style.trim().slice(0, 200) : '';

      if (!text) {
        res.status(400).json({ error: 'Text is required for voice generation.' });
        return;
      }

      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({ error: 'GEMINI_API_KEY is not configured in server secrets.' });
        return;
      }

      const validVoices = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'];
      const chosenVoice = validVoices.includes(voiceName) ? voiceName : 'Kore';
      const chosenStyle = style || 'Engaging, crisp YouTube creator narration';
      const ttsKey = `${chosenVoice}::${chosenStyle}::${text}`;

      const cachedAudio = ttsCache.get(ttsKey);
      if (cachedAudio) {
        res.json({
          audioBase64: cachedAudio,
          mimeType: 'audio/wav',
        });
        return;
      }

      const response = await ttsWithRetry(() => ({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text,
                speechMetadata: {
                  style: chosenStyle,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: chosenVoice },
            },
          },
        },
      }));

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({ error: 'TTS model returned empty audio payload.' });
        return;
      }

      if (ttsCache.size >= 80) {
        const oldestKey = ttsCache.keys().next().value;
        if (oldestKey) ttsCache.delete(oldestKey);
      }
      ttsCache.set(ttsKey, base64Audio);

      res.json({
        audioBase64: base64Audio,
        mimeType: 'audio/wav',
      });
    } catch (err) {
      handleGeminiError(err, res);
    }
  });

  // Unknown /api/* JSON 404 guard
  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Vite dev middleware vs production static assets
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VoxStage Studio listening on http://0.0.0.0:${PORT}`);
  });
}

createApp();
