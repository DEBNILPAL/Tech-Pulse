# Tech Pulse

> **Live Daily Intelligence Feed** covering **AI & Major Labs**, **AI Research**, **Chips & Semiconductors**, **Cyber Attacks**, **Quantum Technology**, **Tech Layoffs**, **Technology**, and **World Economy** — powered by live web scraping, Socket.IO / SSE real-time updates, optional Gemini AI easy summaries, and 30-minute background Web Push notifications.

**Created by Debnil Pal**

---

## Key Features

- **Top 15 Today — Quick Briefing:** Home page highlights the top 15 stories balanced across all 8 verticals so you can catch up in minutes.
- **33 Live Famous Sources:** Combines RSS/Atom feeds and direct Cheerio HTML scraping (Hugging Face Daily Papers, Hacker News front page, OpenAI, Google AI, DeepMind, Anthropic, DeepSeek, Microsoft, The Hacker News, BleepingComputer, Krebs on Security, Dark Reading, The Quantum Insider, ScienceDaily Quantum, TechCrunch Layoffs, arXiv `cs.AI`/`cs.CL`/`cs.LG`, Tom's Hardware, Ars Technica, Wired, BBC Business, CNBC, and more).
- **Rich Thumbnails on Every Card:** Scrapes `og:image` / `twitter:image` and RSS media thumbnails, with category-themed editorial graphic thumbnails as fallback so no card is ever blank.
- **Direct Source Links & Easy Summaries:** Every headline links straight to the original publisher/paper. Click **Easy Summary** for a plain-English breakdown powered by **Google Gemini (`@google/genai`)** when `GEMINI_API_KEY` is set (or a clean built-in fallback without a key).
- **Real-Time Streaming:** Uses **Socket.IO WebSockets** locally and automatically falls back to **Server-Sent Events (SSE)** on Vercel serverless deployments.
- **Installable PWA & 30-Min Background Alerts:** Install **Tech Pulse** as a standalone app on Android, iOS, Windows, or macOS. Receives **VAPID Web Push** notifications every 30 minutes even when the app is closed.
- **Company & Topic Filters:** Filter live by `OpenAI`, `Anthropic`, `DeepSeek`, `Google`, `Microsoft`, `NVIDIA`, `Meta`, `IBM`, `Amazon`, `TSMC`, `AMD`, `Intel`, or instant keyword search.
- **Production Security & SEO:** SSRF guard, per-IP rate limiting, strict HTTP security headers (CSP, HSTS, `X-Frame-Options`, `nosniff`, `Referrer-Policy`), constant-time `CRON_SECRET` checks, XSS URL sanitization, Open Graph/Twitter cards, JSON-LD structured data, `robots.txt`, and `sitemap.xml`.

---

## Project Structure

```text
titan-master/
├── server.js                 # Express + Socket.IO + node-cron server (local/persistent hosting)
├── vercel.json               # Vercel Cron (every 30 min), rewrites & security/cache headers
├── .env.example              # Environment variable template
├── lib/
│   ├── sources.js            # 33 curated RSS/Atom & topic definitions
│   ├── scraper.js            # RSS parser, Cheerio HTML scraper, og:image enricher, Top 15 ranker
│   ├── summarizer.js         # Gemini AI (@google/genai) + built-in easy summary fallback
│   ├── push.js               # VAPID Web Push subscription & notification manager
│   └── security.js           # SSRF guard, rate limiter, timing-safe secret check, headers
├── api/                      # Vercel Serverless API routes
│   ├── news.js               # GET /api/news (supports ?category=&company=&q=&refresh=1)
│   ├── refresh.js            # POST /api/refresh
│   ├── summarize.js          # POST /api/summarize (rate-limited + SSRF-safe)
│   ├── stream.js             # GET /api/stream (SSE fallback on Vercel)
│   ├── status.js             # GET /api/status
│   ├── cron/scrape.js        # Vercel Cron target (*/30 * * * *)
│   └── push/
│       ├── vapid-key.js      # GET /api/push/vapid-key
│       ├── subscribe.js      # POST /api/push/subscribe
│       └── test.js           # POST /api/push/test
└── public/
    ├── index.html            # Titan-formatted editorial newsroom UI + SEO & JSON-LD
    ├── manifest.json         # PWA manifest
    ├── sw.js                 # Service Worker (offline shell + background push handler)
    ├── robots.txt            # Crawler rules
    ├── sitemap.xml           # Sitemap (update domain after Vercel deploy)
    └── assets/
        ├── css/              # Titan base styles + newsroom.css overrides
        ├── js/app.js         # Frontend logic (Socket.IO/SSE, filters, modals, PWA, Push)
        ├── images/favicons/  # App & PWA icons
        └── lib/              # Bootstrap, FontAwesome, et-line-font
```

---

## Local Setup

### Prerequisites
- **Node.js** `>= 18`

### Steps

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   ```bash
   cp .env.example .env
   ```
   Generate VAPID keys for Web Push notifications:
   ```bash
   npm run generate-vapid
   ```
   Paste `publicKey` and `privateKey` into `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` in `.env`.  
   *(Optional)* Add your Gemini API key from [Google AI Studio](https://aistudio.google.com/app/apikey) to `GEMINI_API_KEY`.

3. **Run the server**
   - Development (auto-restart on changes):
     ```bash
     npm run dev
     ```
   - Production:
     ```bash
     npm start
     ```

4. **Open in browser**
   Visit **http://localhost:3000**.

### Useful Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start server with `node --watch server.js` |
| `npm start` | Start production Express + Socket.IO server |
| `npm run scrape` | Run a one-off live scrape from the terminal |
| `npm run generate-vapid` | Generate a fresh VAPID key pair for Web Push |

---

## Environment Variables

| Variable | Required | Default | Purpose |
| :--- | :---: | :--- | :--- |
| `PORT` | No | `3000` | Local server port |
| `GEMINI_API_KEY` | No | *(empty)* | Enables Gemini AI plain-English summaries |
| `GEMINI_MODEL` | No | `gemini-2.5-flash` | Gemini model used for summaries |
| `SCRAPE_INTERVAL_MINUTES` | No | `30` | Local auto-scrape & push digest interval |
| `CACHE_TTL_MINUTES` | No | `10` | Cache lifetime before re-scraping sources |
| `MAX_ARTICLES` | No | `180` | Max rolling articles kept in the feed |
| `VAPID_PUBLIC_KEY` | Yes (for Push) | — | Public VAPID key shared with browsers |
| `VAPID_PRIVATE_KEY` | Yes (for Push) | — | Private VAPID key kept server-side |
| `VAPID_SUBJECT` | No | `mailto:news-alerts@techpulse.local` | Contact URI for Web Push |
| `CRON_SECRET` | Recommended | *(empty)* | Bearer token protecting `/api/cron/scrape` and broadcast `/api/push/test` |
| `PUBLIC_SITE_URL` | Recommended | `http://localhost:3000` | Allowed CORS origin & deployed site URL |

> Never commit `.env` to Git. It is already listed in `.gitignore`.

---

## Deploying to Vercel

1. Push this repository to **GitHub** (ensure `.env` is ignored).
2. Import the repository in [Vercel](https://vercel.com/new).
3. In **Project Settings → Environment Variables**, add:
   - `VAPID_PUBLIC_KEY`
   - `VAPID_PRIVATE_KEY`
   - `VAPID_SUBJECT`
   - `GEMINI_API_KEY` *(optional, recommended)*
   - `GEMINI_MODEL` (`gemini-2.5-flash`)
   - `CRON_SECRET` *(a long random string)*
   - `PUBLIC_SITE_URL` (your deployed `https://your-app.vercel.app` URL)
4. Click **Deploy**. Vercel automatically:
   - Serves the static frontend from `public/`
   - Deploys all serverless endpoints under `api/`
   - Applies all security & cache headers from `vercel.json`
   - Runs `/api/cron/scrape` daily at `08:00 UTC` (Vercel Hobby plan limit). For **every 30 minutes** on the free Hobby plan, ping `https://your-app.vercel.app/api/cron/scrape` using [cron-job.org](https://cron-job.org) or a GitHub Actions workflow with header `Authorization: Bearer <CRON_SECRET>`.
5. Update the domain in `public/sitemap.xml` to your live Vercel URL.

---

## Installing as an App & Enabling 30-Min Alerts

- **Android (Chrome / Edge):** Open your Vercel HTTPS URL → tap the **App** button in the navbar (or browser menu → *Install app*) → tap **Alerts → Enable Notifications**.
- **iPhone / iPad (Safari, iOS 16.4+):** Open your Vercel HTTPS URL → tap **Share → Add to Home Screen** → open **Tech Pulse** from your Home Screen → tap **Alerts → Enable Notifications**.
- **Windows / macOS (Chrome / Edge):** Click the **App** button in the navbar (or the install icon in the address bar) → enable notifications in **Alerts**.

> Note: On serverless platforms like Vercel, `/tmp` storage is ephemeral across cold starts. For permanent multi-device push subscription persistence across cold starts, plug a managed store (such as Upstash Redis, Vercel KV, or Supabase/Postgres) into `lib/push.js`.

---

## Security & SEO Highlights

- **SSRF Guard:** `lib/security.js` validates all outbound URLs against private/loopback/metadata IP ranges and enforces `http:`/`https:` only.
- **Rate Limiting:** Per-IP throttling on `/api/summarize`, `/api/refresh`, and `/api/push/*` prevents Gemini API quota exhaustion and scrape flooding.
- **HTTP Security Headers:** CSP, HSTS (`preload`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy`.
- **XSS Protection:** HTML escaping + `safeUrl()` protocol validation on every rendered link and image.
- **SEO Ready:** Canonical URL, Open Graph & Twitter/X meta tags, Schema.org JSON-LD (`WebSite`, `NewsMediaOrganization`, `Person`), `robots.txt`, `sitemap.xml`, `preconnect` font hints, and descriptive image `alt` text.

---

## License & Author

Licensed under the [MIT License](LICENSE) — Copyright &copy; 2026 **Debnil Pal**.  
Layout foundation adapted from the Titan minimalist editorial grid (with all demo content removed).
