import type {
  AiCacheEntry,
  CategoryDefinition,
  ChromeGroupColor,
  DomainCategoryRule,
  TabSignals,
} from './types';
import { parseTabUrl } from './url';

export const BUILTIN_CATEGORIES: CategoryDefinition[] = [
  { id: 'productivity', builtIn: true, color: 'blue' },
  { id: 'development', builtIn: true, color: 'purple' },
  { id: 'social-media', builtIn: true, color: 'pink' },
  { id: 'news', builtIn: true, color: 'red' },
  { id: 'entertainment', builtIn: true, color: 'orange' },
  { id: 'shopping', builtIn: true, color: 'yellow' },
  { id: 'finance', builtIn: true, color: 'green' },
  { id: 'education', builtIn: true, color: 'cyan' },
  { id: 'communication', builtIn: true, color: 'blue' },
  { id: 'travel', builtIn: true, color: 'green' },
  { id: 'reference', builtIn: true, color: 'grey' },
  { id: 'ai-tools', builtIn: true, color: 'purple' },
];

export const BUILTIN_CATEGORY_LABELS: Record<string, string> = {
  productivity: 'Productivity',
  development: 'Development',
  'social-media': 'Social Media',
  news: 'News',
  entertainment: 'Entertainment',
  shopping: 'Shopping',
  finance: 'Finance',
  education: 'Education',
  communication: 'Communication',
  travel: 'Travel',
  reference: 'Reference',
  'ai-tools': 'AI & Tools',
};

export function getDefaultCategoryLabel(categoryId: string): string {
  return BUILTIN_CATEGORY_LABELS[categoryId] ?? categoryId;
}

export function getCategoryLabel(category: CategoryDefinition): string {
  const customLabel = category.customLabel?.trim();
  if (customLabel) return customLabel;
  return category.builtIn ? getDefaultCategoryLabel(category.id) : category.id;
}

export function slugifyCategoryLabel(label: string): string {
  const slug = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug.length > 0 ? slug : 'category';
}

export function createCustomCategoryId(label: string, existingIds: Iterable<string> = []): string {
  const base = `custom-${slugifyCategoryLabel(label)}`;
  const taken = new Set(existingIds);
  if (!taken.has(base)) return base;
  let suffix = 2;
  while (taken.has(`${base}-${suffix}`)) suffix += 1;
  return `${base}-${suffix}`;
}

export function createCustomCategory(
  label: string,
  existingCategories: CategoryDefinition[],
  color?: ChromeGroupColor,
): CategoryDefinition {
  const trimmed = label.trim();
  return {
    id: createCustomCategoryId(
      trimmed,
      existingCategories.map((category) => category.id),
    ),
    builtIn: false,
    customLabel: trimmed,
    ...(color ? { color } : {}),
  };
}

export interface CascadeDeleteResult {
  categories: CategoryDefinition[];
  domainRules: DomainCategoryRule[];
  aiCache?: Record<string, AiCacheEntry>;
}

export function deleteCustomCategory(
  categories: CategoryDefinition[],
  domainRules: DomainCategoryRule[],
  categoryId: string,
  aiCache?: Record<string, AiCacheEntry>,
): CascadeDeleteResult | null {
  const target = categories.find((category) => category.id === categoryId);
  if (!target || target.builtIn) return null;

  const nextCategories = categories.filter((category) => category.id !== categoryId);
  const nextDomainRules = domainRules.filter((rule) => rule.categoryId !== categoryId);
  if (!aiCache) {
    return { categories: nextCategories, domainRules: nextDomainRules };
  }

  const nextAiCache: Record<string, AiCacheEntry> = {};
  for (const [domain, entry] of Object.entries(aiCache)) {
    nextAiCache[domain] =
      entry.categoryId === categoryId ? { ...entry, categoryId: null } : { ...entry };
  }
  return { categories: nextCategories, domainRules: nextDomainRules, aiCache: nextAiCache };
}

function decodePathSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function extractPathTokens(pathname: string): string[] {
  return pathname
    .split('/')
    .filter((segment) => segment.length > 0)
    .map((segment) => decodePathSegment(segment).toLowerCase());
}

export function sanitizeTabTitle(title: string | undefined | null): string {
  if (typeof title !== 'string') return '';
  let cleaned = '';
  for (const character of title) {
    const code = character.charCodeAt(0);
    cleaned += code < 32 || code === 127 ? ' ' : character;
  }
  return cleaned.replace(/\s+/g, ' ').trim();
}

export function buildTabSignals(
  url: string | undefined | null,
  title: string | undefined | null,
): TabSignals | null {
  const parsed = parseTabUrl(url);
  if (!parsed) return null;
  return {
    normalizedUrl: parsed.normalizedUrl,
    hostname: parsed.hostname,
    registrableDomain: parsed.registrableDomain,
    domainWithoutSuffix: parsed.domainWithoutSuffix,
    publicSuffix: parsed.publicSuffix,
    subdomain: parsed.subdomain,
    pathTokens: extractPathTokens(parsed.pathname),
    title: sanitizeTabTitle(title),
  };
}

interface CategoryHeuristics {
  domains: readonly string[];
  keywords: readonly string[];
}

const CATEGORY_HEURISTICS: Record<string, CategoryHeuristics> = {
  productivity: {
    domains: [
      'notion.so',
      'notion.site',
      'trello.com',
      'asana.com',
      'monday.com',
      'clickup.com',
      'basecamp.com',
      'todoist.com',
      'evernote.com',
      'dropbox.com',
      'airtable.com',
      'miro.com',
      'figma.com',
      'docs.google.com',
      'drive.google.com',
      'calendar.google.com',
      'keep.google.com',
    ],
    keywords: [
      'productivity',
      'project',
      'projects',
      'task',
      'tasks',
      'todo',
      'todos',
      'kanban',
      'workspace',
      'notes',
      'note',
      'docs',
      'document',
      'documents',
      'calendar',
      'schedule',
      'planner',
      'planning',
      'workflow',
      'board',
      'boards',
      'roadmap',
      'template',
      'templates',
    ],
  },
  development: {
    domains: [
      'github.com',
      'gitlab.com',
      'bitbucket.org',
      'stackoverflow.com',
      'stackexchange.com',
      'npmjs.com',
      'pypi.org',
      'crates.io',
      'docker.com',
      'vercel.com',
      'netlify.com',
      'dev.to',
      'hashnode.dev',
      'codepen.io',
      'jsfiddle.net',
      'replit.com',
      'codesandbox.io',
      'developer.mozilla.org',
      'docs.python.org',
      'nodejs.org',
      'react.dev',
      'typescriptlang.org',
      'kubernetes.io',
      'cloudflare.com',
    ],
    keywords: [
      'github',
      'gitlab',
      'repository',
      'repositories',
      'repo',
      'code',
      'coding',
      'developer',
      'developers',
      'development',
      'dev',
      'programming',
      'software',
      'api',
      'sdk',
      'npm',
      'package',
      'packages',
      'build',
      'compile',
      'debug',
      'deploy',
      'devops',
      'stackoverflow',
      'javascript',
      'typescript',
      'python',
      'rust',
      'docker',
      'kubernetes',
      'commit',
      'commits',
      'merge',
      'request',
      'branch',
    ],
  },
  'social-media': {
    domains: [
      'facebook.com',
      'instagram.com',
      'twitter.com',
      'x.com',
      'tiktok.com',
      'linkedin.com',
      'reddit.com',
      'snapchat.com',
      'pinterest.com',
      'tumblr.com',
      'threads.net',
      'mastodon.social',
      'bsky.app',
    ],
    keywords: [
      'social',
      'media',
      'tweet',
      'tweets',
      'tweeted',
      'followers',
      'friends',
      'feed',
      'meme',
      'memes',
      'viral',
      'instagram',
      'facebook',
      'twitter',
      'reddit',
      'linkedin',
      'tiktok',
      'pinterest',
      'post',
      'posts',
      'profile',
    ],
  },
  news: {
    domains: [
      'cnn.com',
      'bbc.com',
      'bbc.co.uk',
      'nytimes.com',
      'theguardian.com',
      'reuters.com',
      'apnews.com',
      'washingtonpost.com',
      'wsj.com',
      'news.ycombinator.com',
      'techcrunch.com',
      'theverge.com',
      'arstechnica.com',
      'axios.com',
      'aljazeera.com',
      'npr.org',
      'foxnews.com',
      'dw.com',
      'lemonde.fr',
      'spiegel.de',
      'hurriyet.com.tr',
    ],
    keywords: [
      'news',
      'headline',
      'headlines',
      'breaking',
      'article',
      'articles',
      'journal',
      'journalism',
      'press',
      'politics',
      'world',
      'business',
      'weather',
      'reporter',
      'latest',
      'editorial',
    ],
  },
  entertainment: {
    domains: [
      'youtube.com',
      'youtu.be',
      'netflix.com',
      'spotify.com',
      'twitch.tv',
      'hulu.com',
      'disneyplus.com',
      'primevideo.com',
      'hbomax.com',
      'imdb.com',
      'rottentomatoes.com',
      'soundcloud.com',
      'pandora.com',
      'vimeo.com',
      'crunchyroll.com',
    ],
    keywords: [
      'movie',
      'movies',
      'film',
      'films',
      'tv',
      'show',
      'shows',
      'series',
      'episode',
      'episodes',
      'music',
      'song',
      'songs',
      'album',
      'playlist',
      'podcast',
      'podcasts',
      'gaming',
      'game',
      'games',
      'stream',
      'streaming',
      'streams',
      'video',
      'videos',
      'trailer',
      'trailers',
      'lyrics',
      'watch',
    ],
  },
  shopping: {
    domains: [
      'amazon.com',
      'amazon.de',
      'amazon.co.uk',
      'amazon.com.tr',
      'amazon.fr',
      'amazon.it',
      'amazon.es',
      'ebay.com',
      'etsy.com',
      'walmart.com',
      'target.com',
      'aliexpress.com',
      'alibaba.com',
      'shopify.com',
      'zalando.com',
      'idealo.de',
      'hepsiburada.com',
      'trendyol.com',
      'nike.com',
      'adidas.com',
      'bestbuy.com',
    ],
    keywords: [
      'shop',
      'shopping',
      'store',
      'buy',
      'cart',
      'checkout',
      'deal',
      'deals',
      'discount',
      'discounts',
      'sale',
      'sales',
      'price',
      'prices',
      'coupon',
      'coupons',
      'order',
      'orders',
      'product',
      'products',
      'wishlist',
      'retail',
      'marketplace',
    ],
  },
  finance: {
    domains: [
      'chase.com',
      'bankofamerica.com',
      'wellsfargo.com',
      'paypal.com',
      'stripe.com',
      'wise.com',
      'revolut.com',
      'coinbase.com',
      'binance.com',
      'robinhood.com',
      'fidelity.com',
      'schwab.com',
      'vanguard.com',
      'mint.com',
      'investing.com',
      'tradingview.com',
      'finance.yahoo.com',
    ],
    keywords: [
      'finance',
      'financial',
      'bank',
      'banking',
      'stock',
      'stocks',
      'invest',
      'investing',
      'investment',
      'investments',
      'portfolio',
      'trading',
      'trade',
      'crypto',
      'bitcoin',
      'ethereum',
      'tax',
      'taxes',
      'budget',
      'loan',
      'loans',
      'mortgage',
      'credit',
      'debit',
      'payment',
      'payments',
      'invoice',
      'invoices',
      'accounting',
    ],
  },
  education: {
    domains: [
      'coursera.org',
      'udemy.com',
      'edx.org',
      'khanacademy.org',
      'duolingo.com',
      'udacity.com',
      'codecademy.com',
      'freecodecamp.org',
      'w3schools.com',
      'scholar.google.com',
      'arxiv.org',
      'canvas.instructure.com',
      'blackboard.com',
      'moodle.org',
      'quizlet.com',
      'chegg.com',
    ],
    keywords: [
      'course',
      'courses',
      'learn',
      'learning',
      'education',
      'educational',
      'school',
      'university',
      'college',
      'student',
      'students',
      'teacher',
      'teachers',
      'lesson',
      'lessons',
      'tutorial',
      'tutorials',
      'lecture',
      'lectures',
      'homework',
      'exam',
      'exams',
      'study',
      'academy',
      'class',
      'classes',
      'training',
    ],
  },
  communication: {
    domains: [
      'mail.google.com',
      'gmail.com',
      'outlook.com',
      'outlook.live.com',
      'slack.com',
      'discord.com',
      'zoom.us',
      'teams.microsoft.com',
      'web.whatsapp.com',
      'whatsapp.com',
      'telegram.org',
      'web.telegram.org',
      'signal.org',
      'messenger.com',
      'skype.com',
      'proton.me',
      'mail.yahoo.com',
      'fastmail.com',
    ],
    keywords: [
      'mail',
      'email',
      'emails',
      'inbox',
      'message',
      'messages',
      'chat',
      'chats',
      'messaging',
      'meeting',
      'meetings',
      'call',
      'calls',
      'zoom',
      'slack',
      'discord',
      'whatsapp',
      'telegram',
      'contact',
      'contacts',
      'compose',
      'reply',
      'thread',
    ],
  },
  travel: {
    domains: [
      'booking.com',
      'airbnb.com',
      'expedia.com',
      'hotels.com',
      'kayak.com',
      'skyscanner.com',
      'tripadvisor.com',
      'maps.google.com',
      'uber.com',
      'lyft.com',
      'trivago.com',
      'agoda.com',
      'amtrak.com',
      'lufthansa.com',
      'turkishairlines.com',
      'delta.com',
      'united.com',
    ],
    keywords: [
      'travel',
      'flight',
      'flights',
      'hotel',
      'hotels',
      'booking',
      'book',
      'rooms',
      'trip',
      'trips',
      'vacation',
      'holiday',
      'holidays',
      'airline',
      'airlines',
      'airport',
      'tour',
      'tours',
      'destination',
      'destinations',
      'map',
      'maps',
      'directions',
      'itinerary',
      'checkin',
      'checkout',
      'reservation',
      'reservations',
      'rental',
      'car',
    ],
  },
  reference: {
    domains: [
      'wikipedia.org',
      'britannica.com',
      'dictionary.com',
      'merriam-webster.com',
      'thesaurus.com',
      'wiktionary.org',
      'wikihow.com',
      'quora.com',
      'translate.google.com',
    ],
    keywords: [
      'wiki',
      'wikipedia',
      'dictionary',
      'thesaurus',
      'encyclopedia',
      'definition',
      'definitions',
      'meaning',
      'meanings',
      'synonym',
      'synonyms',
      'reference',
      'documentation',
      'manual',
      'manuals',
      'guide',
      'guides',
      'howto',
      'translate',
      'translation',
      'glossary',
      'faq',
    ],
  },
  'ai-tools': {
    domains: [
      'chat.openai.com',
      'chatgpt.com',
      'openai.com',
      'anthropic.com',
      'claude.ai',
      'gemini.google.com',
      'perplexity.ai',
      'huggingface.co',
      'hf.co',
      'midjourney.com',
      'stability.ai',
      'runwayml.com',
      'replicate.com',
      'cursor.com',
      'copilot.microsoft.com',
      'poe.com',
      'character.ai',
      'suno.com',
      'elevenlabs.io',
      'deepseek.com',
      'mistral.ai',
      'groq.com',
      'ollama.com',
    ],
    keywords: [
      'ai',
      'artificial',
      'intelligence',
      'artificial intelligence',
      'machine learning',
      'llm',
      'llms',
      'gpt',
      'chatgpt',
      'openai',
      'anthropic',
      'claude',
      'gemini',
      'copilot',
      'neural',
      'prompt',
      'prompts',
      'prompting',
      'chatbot',
      'generative',
      'machine',
      'model',
      'models',
      'inference',
    ],
  },
};

const CATEGORY_ORDER = BUILTIN_CATEGORIES.map((category) => category.id);

const DOMAIN_SCORE = 10;
const HOST_TOKEN_SCORE = 6;
const PATH_TOKEN_SCORE = 3;
const TITLE_TOKEN_SCORE = 2;

function tokenizeText(value: string): string[] {
  return value
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 0);
}

function containsKeyword(haystack: string[], keyword: string): boolean {
  const parts = tokenizeText(keyword);
  if (parts.length === 0) return false;
  if (parts.length === 1) return haystack.includes(parts[0]!);
  for (let index = 0; index <= haystack.length - parts.length; index += 1) {
    let matched = true;
    for (let partIndex = 0; partIndex < parts.length; partIndex += 1) {
      if (haystack[index + partIndex] !== parts[partIndex]) {
        matched = false;
        break;
      }
    }
    if (matched) return true;
  }
  return false;
}

function hostMatchesDomain(hostname: string, domain: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  const target = domain.toLowerCase();
  return host === target || host.endsWith(`.${target}`);
}

export function classifyTabCategory(signals: TabSignals): string | null {
  const hostWords = tokenizeText(signals.hostname);
  const pathWords = signals.pathTokens.flatMap(tokenizeText);
  const titleWords = tokenizeText(signals.title);
  let bestCategory: string | null = null;
  let bestScore = 0;

  for (const categoryId of CATEGORY_ORDER) {
    const heuristics = CATEGORY_HEURISTICS[categoryId];
    if (!heuristics) continue;
    let score = 0;
    if (heuristics.domains.some((domain) => hostMatchesDomain(signals.hostname, domain))) {
      score += DOMAIN_SCORE;
    }
    for (const keyword of heuristics.keywords) {
      if (containsKeyword(hostWords, keyword)) score += HOST_TOKEN_SCORE;
      if (containsKeyword(pathWords, keyword)) score += PATH_TOKEN_SCORE;
      if (containsKeyword(titleWords, keyword)) score += TITLE_TOKEN_SCORE;
    }
    if (score > bestScore) {
      bestScore = score;
      bestCategory = categoryId;
    }
  }

  return bestCategory;
}
