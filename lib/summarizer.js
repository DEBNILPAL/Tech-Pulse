/**
 * Rich, easy-to-read article summarizer for Tech Pulse (Created by Debnil Pal).
 * Uses Google Gemini API (`@google/genai`) when GEMINI_API_KEY is configured,
 * returning clear paragraphs + structured bullet points, with a clean fallback otherwise.
 */

let GoogleGenAI = null;
try {
  ({ GoogleGenAI } = require('@google/genai'));
} catch {
  // Optional if not yet installed
}

function getClient() {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || !GoogleGenAI) return null;
  return new GoogleGenAI({ apiKey });
}

function isGeminiConfigured() {
  return Boolean((process.env.GEMINI_API_KEY || '').trim() && GoogleGenAI);
}

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Strip HTML tags, entities, and extra whitespace.
 */
function cleanText(raw = '') {
  return String(raw)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Deterministic easy-to-read short summary for card previews (works with zero API keys).
 */
function buildEasyFallbackSummary(title = '', excerpt = '', category = 'technology') {
  const cleaned = cleanText(excerpt)
    .replace(new RegExp(`^${escapeRegExp(title)}\\s*[-–—:|]*\\s*`, 'i'), '')
    .trim();

  if (!cleaned || cleaned.length < 35) {
    const topicHint = {
      ai: 'artificial intelligence and leading AI labs',
      research: 'new AI research findings and technical breakthroughs',
      chips: 'semiconductors, GPUs, and computing hardware',
      cyber: 'cyberattacks, security breaches, and zero-day threats',
      quantum: 'quantum computing, qubits, and quantum technology',
      layoffs: 'tech layoffs, workforce shifts, and hiring news',
      startups: 'global and Indian startup funding, founders, and unicorns',
      india: 'India business, startups, tech policy, bills passed, and economy',
      world: 'world news, geopolitics, and major international developments',
      economy: 'global markets, macroeconomics, and policy shifts',
      technology: 'technology products, platforms, and industry news',
    }[category] || 'technology and global markets';

    return `Quick read on ${topicHint}: "${title}". Open the original source link for full details, numbers, and analysis.`;
  }

  const sentences = cleaned.match(/[^.!?]+[.!?]+/g) || [cleaned];
  let out = '';
  for (const s of sentences) {
    const trimmed = s.trim();
    if (!trimmed) continue;
    if ((out + ' ' + trimmed).trim().length > 260) {
      if (!out) out = trimmed.slice(0, 255).replace(/\s+\S*$/, '') + '...';
      break;
    }
    out = (out + ' ' + trimmed).trim();
    if (out.length >= 120) break;
  }
  return out || cleaned.slice(0, 240);
}

/**
 * Build structured fallback (paragraphs + bullets) when Gemini is unavailable.
 */
function buildStructuredFallback({ title, text, source, category }) {
  const cleaned = cleanText(text);
  const sentences = (cleaned.match(/[^.!?]+[.!?]+/g) || []).map((s) => s.trim()).filter((s) => s.length > 25);
  const shortSummary = buildEasyFallbackSummary(title, cleaned, category);

  const paragraphs = [];
  if (sentences.length >= 2) {
    paragraphs.push(sentences.slice(0, 2).join(' '));
    if (sentences.length >= 4) {
      paragraphs.push(sentences.slice(2, 4).join(' '));
    }
  } else {
    paragraphs.push(shortSummary);
  }

  const keyPoints = sentences.slice(0, 4).map((s) => s.length > 180 ? s.slice(0, 177).replace(/\s+\S*$/, '') + '...' : s);
  if (keyPoints.length === 0) {
    keyPoints.push(shortSummary);
    keyPoints.push(`Reported by ${source || 'Original Source'} under ${(category || 'news').toUpperCase()}.`);
  }

  return {
    summary: paragraphs[0],
    paragraphs,
    keyPoints,
    whyItMatters: `Open the original article from ${source || 'the publisher'} for full data, quotes, and technical context.`,
    whatNext: [],
    provider: 'built-in',
  };
}

/**
 * Generate a detailed, easy-to-understand summary using Gemini API with paragraphs & bullet points.
 */
async function summarizeWithGemini({ title, text, source, category, url }) {
  const client = getClient();
  if (!client) {
    return buildStructuredFallback({ title, text, source, category });
  }

  const model = (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim();
  const prompt = [
    'You are an exceptional news explainer writing for a busy reader who wants to truly understand complex AI, tech, chips, cybersecurity, quantum, layoffs, research, and world economy news in simple, everyday English.',
    'Explain the news clearly and thoroughly — avoid dense jargon (or briefly explain any technical term in plain words).',
    'Respond with STRICT valid JSON only (no markdown code fences, no extra commentary) using these exact keys:',
    '{',
    '  "paragraphs": [',
    '    "Paragraph 1 (2-3 clear sentences): What happened and who is involved, explained simply.",',
    '    "Paragraph 2 (2-3 clear sentences): How it works or the background context so a non-expert easily gets the full picture."',
    '  ],',
    '  "keyPoints": [',
    '    "4 to 5 short, punchy bullet points highlighting the most important facts, numbers, or announcements."',
    '  ],',
    '  "whyItMatters": "1 short, clear paragraph (2-3 sentences) explaining why this news matters for the industry, jobs, markets, or everyday people.",',
    '  "whatNext": [',
    '    "2 to 3 short bullet points on what to watch next or possible upcoming impacts."',
    '  ]',
    '}',
    '',
    `Headline: ${title}`,
    `Source: ${source || 'Unknown'}`,
    `Category: ${category || 'general'}`,
    `URL: ${url || ''}`,
    `Article Content: ${cleanText(text).slice(0, 4500)}`,
  ].join('\n');

  try {
    const response = await client.models.generateContent({
      model,
      contents: prompt,
    });

    const raw = (response.text || '').trim()
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '');

    const parsed = JSON.parse(raw);

    const paragraphs = Array.isArray(parsed.paragraphs) && parsed.paragraphs.length > 0
      ? parsed.paragraphs.map((p) => String(p).trim()).filter(Boolean).slice(0, 4)
      : [String(parsed.summary || buildEasyFallbackSummary(title, text, category)).trim()];

    const keyPoints = Array.isArray(parsed.keyPoints)
      ? parsed.keyPoints.map((x) => String(x).trim()).filter(Boolean).slice(0, 6)
      : [];

    const whatNext = Array.isArray(parsed.whatNext)
      ? parsed.whatNext.map((x) => String(x).trim()).filter(Boolean).slice(0, 4)
      : [];

    return {
      summary: paragraphs[0],
      paragraphs,
      keyPoints,
      whyItMatters: String(parsed.whyItMatters || '').trim(),
      whatNext,
      provider: `gemini (${model})`,
    };
  } catch (err) {
    console.warn('[summarizer] Gemini fallback triggered:', err.message);
    const fb = buildStructuredFallback({ title, text, source, category });
    fb.provider = 'built-in-fallback';
    return fb;
  }
}

module.exports = {
  cleanText,
  buildEasyFallbackSummary,
  summarizeWithGemini,
  isGeminiConfigured,
};
