/**
 * Curated news sources for Tech Pulse.
 * Combines famous official RSS/Atom feeds, specialized security/quantum/layoff wires,
 * and direct HTML scraping targets.
 */

const RSS_SOURCES = [
  // --- AI & Major Labs ---
  {
    name: 'OpenAI News',
    url: 'https://openai.com/news/rss.xml',
    category: 'ai',
    defaultCompany: 'OpenAI',
    type: 'official',
    weight: 10,
  },
  {
    name: 'Google AI Blog',
    url: 'https://blog.google/technology/ai/rss/',
    category: 'ai',
    defaultCompany: 'Google',
    type: 'official',
    weight: 10,
  },
  {
    name: 'DeepMind Coverage',
    url: 'https://news.google.com/rss/search?q=Google+DeepMind+AI+research&hl=en-US&gl=US&ceid=US:en',
    category: 'research',
    defaultCompany: 'Google',
    type: 'wire',
    weight: 8,
  },
  {
    name: 'Microsoft AI',
    url: 'https://news.google.com/rss/search?q=Microsoft+AI+Copilot+Azure&hl=en-US&gl=US&ceid=US:en',
    category: 'ai',
    defaultCompany: 'Microsoft',
    type: 'wire',
    weight: 8,
  },
  {
    name: 'TechCrunch AI',
    url: 'https://techcrunch.com/category/artificial-intelligence/feed/',
    category: 'ai',
    type: 'news',
    weight: 9,
  },
  {
    name: 'The Verge AI',
    url: 'https://www.theverge.com/rss/ai-artificial-intelligence/index.xml',
    category: 'ai',
    type: 'news',
    weight: 9,
  },
  {
    name: 'MIT Tech Review',
    url: 'https://www.technologyreview.com/feed/',
    category: 'ai',
    type: 'analysis',
    weight: 9,
  },
  {
    name: 'Anthropic Coverage',
    url: 'https://news.google.com/rss/search?q=Anthropic+OR+Claude+AI&hl=en-US&gl=US&ceid=US:en',
    category: 'ai',
    defaultCompany: 'Anthropic',
    type: 'wire',
    weight: 8,
  },
  {
    name: 'DeepSeek Coverage',
    url: 'https://news.google.com/rss/search?q=DeepSeek+AI&hl=en-US&gl=US&ceid=US:en',
    category: 'ai',
    defaultCompany: 'DeepSeek',
    type: 'wire',
    weight: 8,
  },
  {
    name: 'OpenAI Coverage',
    url: 'https://news.google.com/rss/search?q=OpenAI+GPT+ChatGPT&hl=en-US&gl=US&ceid=US:en',
    category: 'ai',
    defaultCompany: 'OpenAI',
    type: 'wire',
    weight: 8,
  },

  // --- AI Research Papers ---
  {
    name: 'arXiv cs.AI',
    url: 'https://rss.arxiv.org/rss/cs.AI',
    category: 'research',
    type: 'paper',
    weight: 7,
  },
  {
    name: 'arXiv cs.CL',
    url: 'https://rss.arxiv.org/rss/cs.CL',
    category: 'research',
    type: 'paper',
    weight: 7,
  },
  {
    name: 'arXiv cs.LG',
    url: 'https://rss.arxiv.org/rss/cs.LG',
    category: 'research',
    type: 'paper',
    weight: 7,
  },

  // --- Chips & Semiconductors ---
  {
    name: "Tom's Hardware",
    url: 'https://www.tomshardware.com/feeds/all',
    category: 'chips',
    type: 'news',
    weight: 8,
  },
  {
    name: 'Chips & Semi Wire',
    url: 'https://news.google.com/rss/search?q=(NVIDIA+OR+TSMC+OR+ASML+OR+semiconductor+OR+AI+chips)&hl=en-US&gl=US&ceid=US:en',
    category: 'chips',
    type: 'wire',
    weight: 8,
  },

  // --- Cyber Attacks & Security ---
  {
    name: 'The Hacker News',
    url: 'https://feeds.feedburner.com/TheHackersNews',
    category: 'cyber',
    type: 'news',
    weight: 10,
  },
  {
    name: 'BleepingComputer',
    url: 'https://www.bleepingcomputer.com/feed/',
    category: 'cyber',
    type: 'news',
    weight: 9,
  },
  {
    name: 'Krebs on Security',
    url: 'https://krebsonsecurity.com/feed/',
    category: 'cyber',
    type: 'analysis',
    weight: 9,
  },
  {
    name: 'Dark Reading',
    url: 'https://www.darkreading.com/rss.xml',
    category: 'cyber',
    type: 'news',
    weight: 8,
  },
  {
    name: 'Cyber Attacks Wire',
    url: 'https://news.google.com/rss/search?q=(cyberattack+OR+ransomware+OR+data+breach+OR+zero-day+vulnerability)&hl=en-US&gl=US&ceid=US:en',
    category: 'cyber',
    type: 'wire',
    weight: 8,
  },

  // --- Quantum Technology ---
  {
    name: 'The Quantum Insider',
    url: 'https://thequantuminsider.com/feed/',
    category: 'quantum',
    type: 'news',
    weight: 9,
  },
  {
    name: 'ScienceDaily Quantum',
    url: 'https://www.sciencedaily.com/rss/matter_energy/quantum_physics.xml',
    category: 'quantum',
    type: 'research',
    weight: 8,
  },
  {
    name: 'Quantum Tech Wire',
    url: 'https://news.google.com/rss/search?q=(quantum+computing+OR+quantum+chip+OR+qubit+OR+quantum+technology)&hl=en-US&gl=US&ceid=US:en',
    category: 'quantum',
    type: 'wire',
    weight: 8,
  },

  // --- Tech Layoffs & Workforce ---
  {
    name: 'Tech Layoffs Wire',
    url: 'https://news.google.com/rss/search?q=(tech+layoffs+OR+job+cuts+OR+workforce+reduction+AI+company)&hl=en-US&gl=US&ceid=US:en',
    category: 'layoffs',
    type: 'wire',
    weight: 9,
  },
  {
    name: 'Corporate Layoffs Wire',
    url: 'https://news.google.com/rss/search?q=(layoffs+Google+OR+Microsoft+OR+Amazon+OR+Meta+OR+Intel+OR+Nvidia+OR+Salesforce)&hl=en-US&gl=US&ceid=US:en',
    category: 'layoffs',
    type: 'wire',
    weight: 8,
  },
  {
    name: 'TechCrunch Layoffs',
    url: 'https://techcrunch.com/tag/layoffs/feed/',
    category: 'layoffs',
    type: 'news',
    weight: 9,
  },

  // --- Technology ---
  {
    name: 'Ars Technica',
    url: 'https://feeds.arstechnica.com/arstechnica/technology-lab',
    category: 'technology',
    type: 'news',
    weight: 9,
  },
  {
    name: 'Wired',
    url: 'https://www.wired.com/feed/rss',
    category: 'technology',
    type: 'news',
    weight: 9,
  },

  // --- World Economy ---
  {
    name: 'BBC Business',
    url: 'https://feeds.bbci.co.uk/news/business/rss.xml',
    category: 'economy',
    type: 'news',
    weight: 9,
  },
  {
    name: 'CNBC World Economy',
    url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=20910258',
    category: 'economy',
    type: 'news',
    weight: 9,
  },
  {
    name: 'Global Economy Wire',
    url: 'https://news.google.com/rss/search?q=(world+economy+OR+central+bank+OR+inflation+OR+global+markets+OR+GDP)&hl=en-US&gl=US&ceid=US:en',
    category: 'economy',
    type: 'wire',
    weight: 8,
  },
];

const COMPANY_RULES = [
  { name: 'OpenAI', pattern: /\b(openai|chatgpt|gpt-?4|gpt-?5|o1|o3|o4|sora|codex|sam altman)\b/i },
  { name: 'Anthropic', pattern: /\b(anthropic|claude|sonnet|opus|haiku|dario amodei)\b/i },
  { name: 'DeepSeek', pattern: /\b(deepseek|deep seek|liang wenfeng)\b/i },
  { name: 'Google', pattern: /\b(google|deepmind|gemini|alphafold|tpu|sundar pichai|veo|willow)\b/i },
  { name: 'Microsoft', pattern: /\b(microsoft|copilot|azure ai|satya nadella|phi-?3|phi-?4|majorana)\b/i },
  { name: 'NVIDIA', pattern: /\b(nvidia|blackwell|rubin|cuda|jensen huang|h100|h200|b200|geforce)\b/i },
  { name: 'Meta', pattern: /\b(meta ai|llama|zuckerberg|pytorch|fair|meta platforms)\b/i },
  { name: 'TSMC', pattern: /\b(tsmc|2nm|3nm|cowos|wafer fab|foundry)\b/i },
  { name: 'AMD', pattern: /\b(amd|ryzen|epyc|instinct mi3|lisa su)\b/i },
  { name: 'Intel', pattern: /\b(intel|gaudi|18a|core ultra|xeon)\b/i },
  { name: 'IBM', pattern: /\b(ibm|qiskit|ibm quantum|watsonx)\b/i },
  { name: 'Apple', pattern: /\b(apple intelligence|m4 chip|m5 chip|tim cook|apple silicon)\b/i },
  { name: 'Amazon', pattern: /\b(amazon|aws|trainium|bedrock|andy jassy)\b/i },
];

const CATEGORY_META = {
  ai: { label: 'AI & Labs', short: 'AI', icon: 'fa-bolt' },
  research: { label: 'AI Research', short: 'Research', icon: 'fa-flask' },
  chips: { label: 'Chips & Hardware', short: 'Chips', icon: 'fa-microchip' },
  cyber: { label: 'Cyber Attacks', short: 'Cyber', icon: 'fa-shield' },
  quantum: { label: 'Quantum Tech', short: 'Quantum', icon: 'fa-snowflake-o' },
  layoffs: { label: 'Layoffs', short: 'Layoffs', icon: 'fa-users' },
  technology: { label: 'Technology', short: 'Tech', icon: 'fa-globe' },
  economy: { label: 'World Economy', short: 'Economy', icon: 'fa-line-chart' },
};

module.exports = {
  RSS_SOURCES,
  COMPANY_RULES,
  CATEGORY_META,
};
