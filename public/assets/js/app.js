/* global io, $ */
(function () {
  'use strict';

  const state = {
    articles: [],
    top15: [],
    category: 'all',
    company: 'all',
    q: '',
    lastUpdated: null,
    sourcesSucceeded: 0,
    sourcesChecked: 0,
    geminiConfigured: false,
    pushConfigured: false,
    connectionMode: 'polling',
    activeArticle: null,
    deferredInstallPrompt: null,
    swRegistration: null,
  };

  const CATEGORY_TITLES = {
    all: 'All Latest Headlines',
    ai: 'AI & Major Labs',
    research: 'AI Research Papers',
    chips: 'Chips & Semiconductors',
    cyber: 'Cyber Attacks & Security',
    quantum: 'Quantum Technology',
    layoffs: 'Tech Layoffs & Workforce',
    startups: 'Global & India Startups',
    india: 'India News — Business, Tech Policy & Bills',
    world: 'World News & Geopolitics',
    technology: 'Technology News',
    economy: 'World Economy & Markets',
  };

  const els = {
    top15Section: document.getElementById('top15-section'),
    top15Grid: document.getElementById('top15-grid'),
    grid: document.getElementById('news-grid'),
    feedHeading: document.getElementById('feed-heading'),
    empty: document.getElementById('empty-state'),
    connDot: document.getElementById('conn-dot'),
    connLabel: document.getElementById('conn-label'),
    scrapeMeta: document.getElementById('scrape-meta'),
    aiMeta: document.getElementById('ai-meta'),
    footerCount: document.getElementById('footer-count'),
    searchInput: document.getElementById('search-input'),
    btnRefresh: document.getElementById('btn-refresh'),
    btnAlerts: document.getElementById('btn-alerts'),
    btnFooterAlerts: document.getElementById('btn-footer-alerts'),
    btnInstall: document.getElementById('btn-install'),
    btnResetFilters: document.getElementById('btn-reset-filters'),
    btnEnablePush: document.getElementById('btn-enable-push'),
    btnTestAlert: document.getElementById('btn-test-alert'),
    btnRegenerate: document.getElementById('btn-regenerate-summary'),
    toastStack: document.getElementById('toast-stack'),
  };

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeUrl(raw) {
    try {
      const u = new URL(String(raw || ''), window.location.origin);
      if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
    } catch {
      // fall through
    }
    return '#';
  }

  function timeAgo(iso) {
    if (!iso) return 'just now';
    const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (diffSec < 60) return 'just now';
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.floor(hrs / 24)}d ago`;
  }

  function categoryIcon(cat) {
    return {
      ai: 'fa-bolt',
      research: 'fa-flask',
      chips: 'fa-microchip',
      cyber: 'fa-shield',
      quantum: 'fa-snowflake-o',
      layoffs: 'fa-users',
      startups: 'fa-rocket',
      india: 'fa-flag',
      world: 'fa-globe',
      technology: 'fa-cogs',
      economy: 'fa-line-chart',
    }[cat] || 'fa-newspaper-o';
  }

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = window.atob(base64);
    const out = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; i++) out[i] = rawData.charCodeAt(i);
    return out;
  }

  function showToast(title, body, url) {
    const div = document.createElement('div');
    div.className = 'pulse-toast';
    div.innerHTML =
      `<strong style="display:block; font-family:'Roboto Condensed',sans-serif; letter-spacing:1px; text-transform:uppercase;">${escapeHtml(title)}</strong>` +
      `<span>${escapeHtml(body)}</span>` +
      (url ? `<div><a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">Open Article &rarr;</a></div>` : '');
    els.toastStack.appendChild(div);
    setTimeout(() => div.remove(), 7500);
  }

  function setConnectionStatus(mode, label, isLive) {
    state.connectionMode = mode;
    els.connLabel.textContent = label;
    els.connDot.className = 'status-dot' + (isLive === 'busy' ? ' busy' : isLive ? ' live' : '');
  }

  function updateStatusMeta() {
    if (state.lastUpdated) {
      els.scrapeMeta.textContent =
        `${state.sourcesSucceeded}/${state.sourcesChecked} sources live · updated ${timeAgo(state.lastUpdated)}`;
    }
    els.aiMeta.textContent = state.geminiConfigured
      ? '· Gemini AI Summaries Active'
      : '· Built-in Easy Summaries';
  }

  function renderThumbFallbackHtml(a) {
    return `
      <div class="post-thumb-art thumb-theme-${escapeHtml(a.category || 'technology')}">
        <div class="thumb-art-top"><i class="fa ${categoryIcon(a.category)}"></i></div>
        <div>
          <div class="thumb-art-title">${escapeHtml(a.title)}</div>
          <div class="thumb-art-source">${escapeHtml(a.source)}</div>
        </div>
      </div>`;
  }

  function renderCardHtml(a, rankNumber = null) {
    const fallback = renderThumbFallbackHtml(a);
    const articleUrl = escapeHtml(safeUrl(a.url));
    const safeImg = a.image ? safeUrl(a.image) : null;
    const altText = escapeHtml(`${a.title} — ${a.source}`);
    const thumb = safeImg && safeImg !== '#'
      ? `<img src="${escapeHtml(safeImg)}" alt="${altText}" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';">
         <div class="post-thumb-art thumb-theme-${escapeHtml(a.category || 'technology')}" style="display:none;">
           <div class="thumb-art-top"><i class="fa ${categoryIcon(a.category)}"></i></div>
           <div>
             <div class="thumb-art-title">${escapeHtml(a.title)}</div>
             <div class="thumb-art-source">${escapeHtml(a.source)}</div>
           </div>
         </div>`
      : fallback;

    const companies = (a.companies || [])
      .slice(0, 4)
      .map((c) => `<span class="company-tag">${escapeHtml(c)}</span>`)
      .join('');

    const rankBadge = rankNumber !== null
      ? `<span class="rank-badge">#${String(rankNumber).padStart(2, '0')}</span>`
      : '';

    return `
      <div class="col-sm-6 col-md-4 col-lg-4">
        <article class="post post-card">
          <div class="post-thumbnail">
            <a href="${articleUrl}" target="_blank" rel="noopener noreferrer">${thumb}</a>
            <span class="cat-badge">${escapeHtml(a.categoryLabel)}</span>
            ${rankBadge}
          </div>
          <div class="post-header font-alt">
            <h2 class="post-title">
              <a href="${articleUrl}" target="_blank" rel="noopener noreferrer">${escapeHtml(a.title)}</a>
            </h2>
            <div class="post-meta">${escapeHtml(a.source)} &nbsp;|&nbsp; ${timeAgo(a.publishedAt)}</div>
          </div>
          ${companies ? `<div class="company-tags">${companies}</div>` : ''}
          <div class="post-entry">
            <p>${escapeHtml(a.summary)}</p>
          </div>
          <div class="post-more">
            <button type="button" class="btn-summary" data-id="${escapeHtml(a.id)}">
              <i class="fa fa-lightbulb-o"></i> Easy Summary
            </button>
            <a class="more-link" href="${articleUrl}" target="_blank" rel="noopener noreferrer">
              Source <i class="fa fa-external-link"></i>
            </a>
          </div>
        </article>
      </div>`;
  }

  function bindSummaryButtons(container) {
    container.querySelectorAll('.btn-summary').forEach((btn) => {
      btn.addEventListener('click', () => {
        const art = state.articles.find((x) => x.id === btn.dataset.id)
          || state.top15.find((x) => x.id === btn.dataset.id);
        if (art) openSummaryModal(art);
      });
    });
  }

  function renderSkeletons() {
    els.top15Section.style.display = 'none';
    els.grid.innerHTML = Array.from({ length: 6 })
      .map(() => `<div class="col-sm-6 col-md-4 col-lg-4"><div class="skeleton-card"></div></div>`)
      .join('');
    els.empty.style.display = 'none';
  }

  function syncActiveCategoryUI() {
    document.querySelectorAll('[data-cat-nav]').forEach((l) =>
      l.classList.toggle('active-nav', l.dataset.catNav === state.category)
    );
    document.querySelectorAll('[data-cat-chip]').forEach((c) =>
      c.classList.toggle('active', c.dataset.catChip === state.category)
    );
    els.feedHeading.textContent = CATEGORY_TITLES[state.category] || 'All Latest Headlines';
  }

  function renderArticles() {
    syncActiveCategoryUI();

    const isHomeUnfiltered = state.category === 'all' && state.company === 'all' && !state.q.trim();

    if (isHomeUnfiltered && state.top15.length > 0) {
      els.top15Section.style.display = 'block';
      els.top15Grid.innerHTML = state.top15
        .slice(0, 15)
        .map((a, idx) => renderCardHtml(a, idx + 1))
        .join('');
      bindSummaryButtons(els.top15Grid);
    } else {
      els.top15Section.style.display = 'none';
    }

    const topIds = isHomeUnfiltered ? new Set(state.top15.slice(0, 15).map((a) => a.id)) : new Set();

    let list = state.articles.slice();
    if (isHomeUnfiltered) {
      list = list.filter((a) => !topIds.has(a.id));
    }
    if (state.category !== 'all') {
      list = list.filter((a) => a.category === state.category);
    }
    if (state.company !== 'all') {
      list = list.filter((a) => (a.companies || []).includes(state.company));
    }
    if (state.q.trim()) {
      const needle = state.q.trim().toLowerCase();
      list = list.filter(
        (a) =>
          a.title.toLowerCase().includes(needle) ||
          (a.summary || '').toLowerCase().includes(needle) ||
          (a.source || '').toLowerCase().includes(needle) ||
          (a.categoryLabel || '').toLowerCase().includes(needle) ||
          (a.companies || []).some((c) => c.toLowerCase().includes(needle))
      );
    }

    els.footerCount.textContent = `${state.articles.length} Articles Indexed`;

    if (list.length === 0 && (!isHomeUnfiltered || state.top15.length === 0)) {
      els.grid.innerHTML = '';
      els.empty.style.display = 'block';
      return;
    }

    els.empty.style.display = 'none';
    els.grid.innerHTML = list.map((a) => renderCardHtml(a, null)).join('');
    bindSummaryButtons(els.grid);
  }

  async function loadNews(force = false, shuffle = false) {
    if (state.articles.length === 0) renderSkeletons();
    try {
      const params = new URLSearchParams();
      if (force) params.set('refresh', '1');
      if (shuffle) params.set('shuffle', '1');
      const qs = params.toString();
      const res = await fetch(qs ? `/api/news?${qs}` : '/api/news');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();

      state.articles = data.articles || [];
      state.top15 = data.top15 || [];
      state.lastUpdated = data.lastUpdated;
      state.sourcesSucceeded = data.sourcesSucceeded || 0;
      state.sourcesChecked = data.sourcesChecked || 0;
      state.geminiConfigured = Boolean(data.geminiConfigured);
      state.pushConfigured = Boolean(data.pushConfigured);

      updateStatusMeta();
      renderArticles();
    } catch (err) {
      els.scrapeMeta.textContent = `Could not reach backend: ${err.message}`;
      if (state.articles.length === 0) {
        els.grid.innerHTML = '';
        els.empty.style.display = 'block';
      }
    }
  }

  async function triggerRefresh() {
    const btn = els.btnRefresh;
    btn.disabled = true;
    btn.innerHTML = '<i class="fa fa-spinner fa-spin"></i> Scraping...';
    setConnectionStatus(state.connectionMode, 'Scraping Live...', 'busy');
    try {
      const res = await fetch('/api/refresh', { method: 'POST' });
      const data = await res.json();
      await loadNews(false);
      showToast(
        'Scrape Complete',
        `Loaded ${data.total} articles (${data.newCount || 0} new) from ${data.sourcesSucceeded}/${data.sourcesChecked} sources.`
      );
    } catch (err) {
      showToast('Refresh Error', err.message);
    } finally {
      btn.disabled = false;
      btn.innerHTML = '<i class="fa fa-refresh"></i> Scrape Fresh News';
      setConnectionStatus(
        state.connectionMode,
        state.connectionMode === 'socket' ? 'Live Socket' : state.connectionMode === 'sse' ? 'Live Stream' : 'Auto Sync',
        true
      );
    }
  }

  function openSummaryModal(article) {
    state.activeArticle = article;
    document.getElementById('summary-modal-source').textContent = `${article.source} · ${article.categoryLabel}`;
    document.getElementById('summary-modal-title').textContent = article.title;
    document.getElementById('summary-modal-meta').textContent =
      `Published ${timeAgo(article.publishedAt)}${article.companies?.length ? ' · ' + article.companies.join(', ') : ''}`;
    document.getElementById('summary-modal-paragraphs').innerHTML =
      `<p>${escapeHtml(article.summary || 'Loading summary...')}</p>`;
    document.getElementById('summary-modal-link').href = safeUrl(article.url);
    document.getElementById('summary-why-box').style.display = 'none';
    document.getElementById('summary-points-wrap').style.display = 'none';
    document.getElementById('summary-next-wrap').style.display = 'none';
    document.getElementById('summary-provider-note').textContent = state.geminiConfigured
      ? 'Click "Simplify with AI" for a detailed Gemini breakdown with paragraphs & bullet points.'
      : 'Showing clean built-in summary. Add GEMINI_API_KEY in .env for AI breakdowns.';
    $('#summaryModal').modal('show');
  }

  async function requestAiSummary() {
    const art = state.activeArticle;
    if (!art) return;
    const btn = els.btnRegenerate;
    btn.disabled = true;
    btn.innerHTML = '<i class="fa fa-spinner fa-spin"></i> Explaining...';
    try {
      const res = await fetch('/api/summarize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: art.title,
          excerpt: art.excerpt || art.summary,
          source: art.source,
          category: art.category,
          url: art.url,
        }),
      });
      const data = await res.json();

      const paras = Array.isArray(data.paragraphs) && data.paragraphs.length > 0
        ? data.paragraphs
        : (data.summary ? [data.summary] : []);
      if (paras.length > 0) {
        document.getElementById('summary-modal-paragraphs').innerHTML = paras
          .map((p) => `<p>${escapeHtml(p)}</p>`)
          .join('');
      }

      if (Array.isArray(data.keyPoints) && data.keyPoints.length > 0) {
        document.getElementById('summary-modal-points').innerHTML = data.keyPoints
          .map((p) => `<li>${escapeHtml(p)}</li>`)
          .join('');
        document.getElementById('summary-points-wrap').style.display = 'block';
      } else {
        document.getElementById('summary-points-wrap').style.display = 'none';
      }

      if (data.whyItMatters) {
        document.getElementById('summary-modal-why').textContent = data.whyItMatters;
        document.getElementById('summary-why-box').style.display = 'block';
      } else {
        document.getElementById('summary-why-box').style.display = 'none';
      }

      if (Array.isArray(data.whatNext) && data.whatNext.length > 0) {
        document.getElementById('summary-modal-next').innerHTML = data.whatNext
          .map((p) => `<li>${escapeHtml(p)}</li>`)
          .join('');
        document.getElementById('summary-next-wrap').style.display = 'block';
      } else {
        document.getElementById('summary-next-wrap').style.display = 'none';
      }

      document.getElementById('summary-provider-note').textContent = `Summary engine: ${data.provider || 'built-in'}`;
    } catch (err) {
      document.getElementById('summary-provider-note').textContent = `Summary request failed: ${err.message}`;
    } finally {
      btn.disabled = false;
      btn.innerHTML = '<i class="fa fa-magic"></i> Simplify with AI';
    }
  }

  function initRealtime() {
    if (typeof window.io === 'function' && !window.__noSocketIO) {
      const socket = io({ reconnectionAttempts: 3, timeout: 4000 });
      let connectedOnce = false;

      socket.on('connect', () => {
        connectedOnce = true;
        setConnectionStatus('socket', 'Live Socket', true);
      });
      socket.on('news:update', () => loadNews(false));
      socket.on('news:breaking', (payload) => {
        const lead = payload?.articles?.[0];
        if (!lead) return;
        showToast(`Breaking · ${lead.categoryLabel}`, lead.title, lead.url);
        notifyBrowser(lead);
      });
      socket.on('scraper:status', (s) => {
        if (s.state === 'scraping') setConnectionStatus('socket', 'Scraping Live...', 'busy');
        else setConnectionStatus('socket', 'Live Socket', true);
      });
      socket.on('connect_error', () => {
        if (!connectedOnce) {
          socket.close();
          initSSEFallback();
        }
      });
      return;
    }
    initSSEFallback();
  }

  function initSSEFallback() {
    if (!window.EventSource) {
      setConnectionStatus('polling', 'Auto Sync', true);
      setInterval(() => loadNews(false), 5 * 60 * 1000);
      return;
    }
    const es = new EventSource('/api/stream');
    es.addEventListener('connected', () => setConnectionStatus('sse', 'Live Stream', true));
    es.addEventListener('news:update', () => loadNews(false));
    es.onerror = () => setConnectionStatus('polling', 'Auto Sync', true);
    setInterval(() => loadNews(false), 5 * 60 * 1000);
  }

  function notifyBrowser(article) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    if (state.swRegistration && state.swRegistration.showNotification) {
      state.swRegistration.showNotification(`Tech Pulse · ${article.categoryLabel}`, {
        body: article.title,
        icon: '/assets/images/favicons/android-icon-192x192.png',
        data: { url: article.url },
        tag: `tech-pulse-${article.id}`,
      });
    } else {
      new Notification(`Tech Pulse · ${article.categoryLabel}`, { body: article.title });
    }
  }

  function initPWA() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => { state.swRegistration = reg; })
        .catch(() => {});
    }

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredInstallPrompt = e;
      els.btnInstall.style.display = 'inline-flex';
    });

    els.btnInstall.addEventListener('click', async () => {
      if (!state.deferredInstallPrompt) return;
      state.deferredInstallPrompt.prompt();
      const result = await state.deferredInstallPrompt.userChoice;
      if (result.outcome === 'accepted') {
        showToast('Installed', 'Tech Pulse has been added to your device.');
        els.btnInstall.style.display = 'none';
      }
      state.deferredInstallPrompt = null;
    });
  }

  function getSelectedPreferences() {
    const categories = Array.from(document.querySelectorAll('#pref-categories input:checked')).map((el) => el.value);
    const companies = Array.from(document.querySelectorAll('#pref-companies input:checked')).map((el) => el.value);
    return { categories, companies };
  }

  function updateAlertButtonUI() {
    const statusText = document.getElementById('push-status-text');
    if (!('Notification' in window)) {
      statusText.textContent = 'This browser does not support desktop/mobile push notifications.';
      return;
    }
    const banner = document.getElementById('notify-banner');
    if (banner) {
      const dismissed = sessionStorage.getItem('tp-notify-dismissed') === '1';
      banner.style.display = (Notification.permission === 'default' && !dismissed) ? 'block' : 'none';
    }
    if (Notification.permission === 'granted') {
      els.btnAlerts.classList.add('is-active');
      els.btnAlerts.innerHTML = '<i class="fa fa-bell"></i> Alerts On';
      statusText.textContent = '30-minute notifications are enabled on this device. Customize your topics below or send a test alert.';
    } else if (Notification.permission === 'denied') {
      statusText.textContent = 'Notifications are blocked in your browser settings. Allow them to receive 30-minute Tech Pulse alerts.';
    } else {
      statusText.textContent = 'Enable notifications to get Tech Pulse updates every 30 minutes even when the app is closed on your Phone or PC.';
    }
  }

  async function enablePushNotifications() {
    if (!('Notification' in window)) {
      showToast('Unsupported', 'Your browser does not support Notifications.');
      return;
    }
    const permission = await Notification.requestPermission();
    updateAlertButtonUI();
    if (permission !== 'granted') return;

    const preferences = getSelectedPreferences();
    localStorage.setItem('tech-pulse-prefs', JSON.stringify(preferences));

    try {
      const reg = state.swRegistration || (await navigator.serviceWorker.ready);
      const keyRes = await fetch('/api/push/vapid-key');
      const keyData = await keyRes.json();

      if (keyData.configured && keyData.publicKey && 'pushManager' in reg) {
        const subscription = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(keyData.publicKey),
        });
        await fetch('/api/push/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subscription, preferences }),
        });
        showToast('Alerts Enabled', '30-minute background Web Push notifications are now active.');
      } else {
        showToast('Alerts Enabled', 'In-browser real-time notifications are active.');
      }
    } catch (err) {
      showToast('Partial Setup', `Browser alerts enabled (${err.message}).`);
    }
  }

  function sendTestAlert() {
    if ('Notification' in window && Notification.permission === 'granted') {
      notifyBrowser({
        id: 'test-' + Date.now(),
        categoryLabel: 'Test Alert',
        title: 'Tech Pulse 30-minute notifications are working on this device!',
        url: window.location.origin,
      });
    } else {
      showToast('Enable First', 'Click "Enable Notifications" to grant permission first.');
    }
  }

  function bindEvents() {
    document.querySelectorAll('[data-cat-nav]').forEach((link) => {
      link.addEventListener('click', () => {
        state.category = link.dataset.catNav;
        renderArticles();
      });
    });

    document.querySelectorAll('[data-cat-chip]').forEach((chip) => {
      chip.addEventListener('click', () => {
        state.category = chip.dataset.catChip;
        renderArticles();
      });
    });

    document.querySelectorAll('#company-chips .filter-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        document.querySelectorAll('#company-chips .filter-chip').forEach((c) => c.classList.remove('active'));
        chip.classList.add('active');
        state.company = chip.dataset.company;
        renderArticles();
      });
    });

    let searchTimer = null;
    els.searchInput.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        state.q = els.searchInput.value;
        renderArticles();
      }, 150);
    });

    els.btnRefresh.addEventListener('click', triggerRefresh);
    els.btnRegenerate.addEventListener('click', requestAiSummary);

    els.btnAlerts.addEventListener('click', () => {
      updateAlertButtonUI();
      $('#alertsModal').modal('show');
    });
    els.btnFooterAlerts.addEventListener('click', () => {
      updateAlertButtonUI();
      $('#alertsModal').modal('show');
    });

    els.btnEnablePush.addEventListener('click', enablePushNotifications);
    els.btnTestAlert.addEventListener('click', sendTestAlert);

    const btnRotate = document.getElementById('btn-rotate-top15');
    if (btnRotate) {
      btnRotate.addEventListener('click', () => loadNews(false, true));
    }

    const btnBannerAllow = document.getElementById('btn-banner-allow');
    if (btnBannerAllow) {
      btnBannerAllow.addEventListener('click', enablePushNotifications);
    }

    const btnBannerDismiss = document.getElementById('btn-banner-dismiss');
    if (btnBannerDismiss) {
      btnBannerDismiss.addEventListener('click', () => {
        sessionStorage.setItem('tp-notify-dismissed', '1');
        const banner = document.getElementById('notify-banner');
        if (banner) banner.style.display = 'none';
      });
    }

    els.btnResetFilters.addEventListener('click', () => {
      state.category = 'all';
      state.company = 'all';
      state.q = '';
      els.searchInput.value = '';
      document.querySelectorAll('#company-chips .filter-chip').forEach((c) =>
        c.classList.toggle('active', c.dataset.company === 'all')
      );
      renderArticles();
    });
  }

  bindEvents();
  initPWA();
  updateAlertButtonUI();
  loadNews(false).then(() => initRealtime());
})();
