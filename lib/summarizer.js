/**
 * Easy-to-read article summarizer.
 * Uses Google Gemini API (`@google/genai`) when GEMINI_API_KEY is configured,
 * and falls back cleanly to a smart deterministic plain-English summary otherwise.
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

/**
 * Strip HTML tags, entities, and extra whitespace for a crisp fallback summary.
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
 * Deterministic easy-to-read summary (works with zero API keys).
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
      economy: 'global markets, macroeconomics, and policy shifts',
      technology: 'technology products, platforms, and industry news',
    }[category] || 'technology and global markets';

    return `Quick read on ${topicHint}: "${title}". Open the original source link for full details, numbers, and analysis.`;
  }

  // Pick up to 2 concise sentences (~240 chars max)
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

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Generate a beginner-friendly easy summary with Gemini API if available.
 */
async function summarizeWithGemini({ title, text, source, category, url }) {
  const client = getClient();
  if (!client) {
    return {
      summary: buildEasyFallbackSummary(title, text, category),
      whyItMatters: 'Add GEMINI_API_KEY in .env (or Vercel env vars) to unlock AI-powered "Why It Matters" & ELI5 takeaways.',
      keyPoints: [
        buildEasyFallbackSummary(title, text, category),
        `Published by ${source || 'Original Source'} under ${(category || 'news').toUpperCase()}.`,
      ],
      provider: 'built-in',
    };
  }

  const model = (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim();
  const prompt = [
    'You are a crisp news editor explaining tech, AI, chips, research, and world economy news in simple, everyday English.',
    'Given the article details below, respond with STRICT valid JSON only (no markdown fences) with these keys:',
    '- "summary": 2-3 short, easy-to-understand sentences explaining what happened.',
    '- "whyItMatters": 1 short sentence explaining why a reader should care.',
    '- "keyPoints": array of 3 very short bullet strings.',
    '',
    `Headline: ${title}`,
    `Source: ${source || 'Unknown'}`,
    `Category: ${category || 'general'}`,
    `URL: ${url || ''}`,
    `Content snippet: ${cleanText(text).slice(0, 3500)}`,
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
    return {
      summary: String(parsed.summary || buildEasyFallbackSummary(title, text, category)).trim(),
      whyItMatters: String(parsed.whyItMatters || '').trim(),
      keyPoints: Array.isArray(parsed.keyPoints)
        ? parsed.keyPoints.slice(0, 4).map((x) => String(x).trim()).filter(Boolean)
        : [],
      provider: `gemini (${model})`,
    };
  } catch (err) {
    console.warn('[summarizer] Gemini fallback triggered:', err.message);
    return {
      summary: buildEasyFallbackSummary(title, text, category),
      whyItMatters: 'Gemini summary could not be generated for this item right now; showing cleaned source excerpt.',
      keyPoints: [],
      provider: 'built-in-fallback',
    };
  }
}

module.exports = {
  cleanText,
  buildEasyFallbackSummary,
  summarizeWithGemini,
  isGeminiConfigured,
};
