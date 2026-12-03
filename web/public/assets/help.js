// Åpner Lenas panel på hjelpesiden. Rammen lastes først når kunden åpner den.
(() => {
  'use strict';

  const panel = document.getElementById('chat');
  let updateScrollTopButton = () => {};

  if (window.location.pathname !== '/') {
    const scrollTopButton = document.createElement('button');
    scrollTopButton.type = 'button';
    scrollTopButton.className = 'scroll-to-top';
    scrollTopButton.textContent = '↑ Til toppen';
    scrollTopButton.setAttribute('aria-label', 'Rull til toppen av siden');
    scrollTopButton.setAttribute('aria-hidden', 'true');
    scrollTopButton.tabIndex = -1;
    document.body.appendChild(scrollTopButton);

    updateScrollTopButton = () => {
      const chatIsOpen = panel instanceof HTMLElement && !panel.hidden;
      const isVisible = window.scrollY >= 320 && !chatIsOpen;
      scrollTopButton.classList.toggle('is-visible', isVisible);
      scrollTopButton.setAttribute('aria-hidden', String(!isVisible));
      scrollTopButton.tabIndex = isVisible ? 0 : -1;
    };

    scrollTopButton.addEventListener('click', () => {
      window.scrollTo({
        top: 0,
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      });
    });
    window.addEventListener('scroll', updateScrollTopButton, { passive: true });
    requestAnimationFrame(updateScrollTopButton);
  }

  const launcher = document.getElementById('chat-launcher');
  const OPEN = 'ca_chat_open';
  const MINIMIZED = 'ca_chat_minimized';

  if (panel) {
    const origin = panel.dataset.origin;
    const minimizeButton = panel.querySelector('[data-chat-minimize]');
    let closeTimer;

    function setMinimized(minimized) {
      panel.classList.toggle('is-minimized', minimized);
      minimizeButton?.setAttribute('aria-label', minimized ? 'Åpne chatten' : 'Minimer chatten');
      minimizeButton?.setAttribute('aria-expanded', String(!minimized));
      try {
        if (minimized) sessionStorage.setItem(MINIMIZED, '1');
        else sessionStorage.removeItem(MINIMIZED);
      } catch (error) { /* uten lagring huskes ikke tilstanden */ }
    }

    function open(restoreMinimized = false) {
      window.clearTimeout(closeTimer);
      if (!panel.querySelector('iframe')) {
        const frame = document.createElement('iframe');
        const query = new URLSearchParams({ page: location.pathname, title: document.title });
        frame.src = `${origin}/?${query}`;
        frame.title = 'Chat med Lena';
        panel.appendChild(frame);
      }
      let minimized = false;
      if (restoreMinimized) {
        try { minimized = sessionStorage.getItem(MINIMIZED) === '1'; } catch (error) { /* se over */ }
      }
      setMinimized(minimized);
      panel.hidden = false;
      requestAnimationFrame(() => panel.classList.add('is-open'));
      updateScrollTopButton();
      if (launcher) launcher.hidden = true;
      try { sessionStorage.setItem(OPEN, '1'); } catch (error) { /* uten lagring huskes ikke tilstanden */ }
    }

    function close() {
      panel.classList.remove('is-open');
      const closeDelay = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 450;
      closeTimer = window.setTimeout(() => {
        if (!panel.classList.contains('is-open')) {
          panel.hidden = true;
          setMinimized(false);
          updateScrollTopButton();
        }
      }, closeDelay);
      updateScrollTopButton();
      if (launcher) launcher.hidden = false;
      try { sessionStorage.removeItem(OPEN); } catch (error) { /* se over */ }
      try { sessionStorage.removeItem(MINIMIZED); } catch (error) { /* se over */ }
    }

    document.addEventListener('click', (event) => {
      if (!(event.target instanceof Element)) return;
      if (event.target.closest('[data-chat-open]')) { event.preventDefault(); open(); }
      if (event.target.closest('[data-chat-minimize]')) {
        setMinimized(!panel.classList.contains('is-minimized'));
        updateScrollTopButton();
      }
      if (event.target.closest('[data-chat-close]')) close();
    });

    // Panelet følger med fra side til side.
    try { if (sessionStorage.getItem(OPEN) === '1') open(true); } catch (error) { /* se over */ }
  }

  // «Se alle spørsmål» åpner alle FAQ-radene på forsiden.
  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    const toggle = event.target.closest('[data-faq-toggle]');
    if (!toggle) return;
    event.preventDefault();
    const items = document.querySelectorAll('.faq-item');
    const allOpen = Array.from(items).every((el) => el instanceof HTMLDetailsElement && el.open);
    for (const item of items) {
      if (item instanceof HTMLDetailsElement) item.open = !allOpen;
    }
    document.getElementById('populaere-sporsmal')?.scrollIntoView({ behavior: 'smooth' });
  });

  // Google-aktig søkefelt med direkte forslag mens kunden skriver.
  const searchForm = document.querySelector('.hero-search');
  const searchInput = searchForm?.querySelector('.hero-search-input');
  const suggestionList = document.getElementById('search-suggestions');

  if (
    searchForm instanceof HTMLFormElement &&
    searchInput instanceof HTMLInputElement &&
    suggestionList instanceof HTMLUListElement
  ) {
    let SUGGESTIONS = [];
    const scriptUrl = new URL(document.querySelector('script[src*="/assets/help.js"]')?.src ?? location.href, location.href);
    const catalogUrl = new URL('/assets/search-catalog.json', location.origin);
    const assetVersion = scriptUrl.searchParams.get('v');
    if (assetVersion) catalogUrl.searchParams.set('v', assetVersion);

    fetch(catalogUrl, { credentials: 'same-origin' })
      .then((response) => response.ok ? response.json() : [])
      .then((entries) => {
        SUGGESTIONS = Array.isArray(entries) ? entries : [];
        if (document.activeElement === searchInput) renderSuggestions();
      })
      .catch(() => {});

    const STOP_WORDS = new Set(['hva', 'hvordan', 'hvorfor', 'hvilken', 'hvor', 'når', 'kan', 'skal', 'jeg', 'det', 'den', 'seg', 'ikke', 'er', 'på', 'i', 'og', 'til', 'for', 'med', 'av', 'en', 'et']);

    function normalizeText(str) {
      return str
        .toLowerCase()
        .replace(/venyl/g, 'vinyl')
        .replace(/sublemer|sublimir/g, 'sublimer')
        .replace(/varmpress/g, 'varmepress')
        .replace(/varmeinstill/g, 'varmeinnstill')
        .replace(/[^a-z0-9æøå\s-]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }

    function editDistance(a, b) {
      if (Math.abs(a.length - b.length) > 2) return 99;
      const dp = Array.from({ length: a.length + 1 }, (_, i) => i);
      for (let j = 1; j <= b.length; j++) {
        let prev = dp[0];
        dp[0] = j;
        for (let i = 1; i <= a.length; i++) {
          const temp = dp[i];
          dp[i] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[i], dp[i - 1]);
          prev = temp;
        }
      }
      return dp[a.length];
    }

    function scoreItem(item, rawQuery) {
      const q = normalizeText(rawQuery);
      if (!q) return rawQuery.trim() === '' && item.popular ? 10 : 0;

      const titleNorm = normalizeText(item.title);
      const fullNorm = `${titleNorm} ${normalizeText(item.desc)} ${normalizeText(item.keywords)} ${normalizeText(item.badge)}`;
      let score = 0;

      if (titleNorm.includes(q)) score += 60;
      else if (fullNorm.includes(q)) score += 35;

      const queryTokens = q.split(' ').filter((w) => w.length >= 2);
      const meaningfulTokens = queryTokens.filter((w) => !STOP_WORDS.has(w));
      const tokensToUse = meaningfulTokens.length > 0 ? meaningfulTokens : queryTokens;
      const targetWords = fullNorm.split(' ');

      for (const token of tokensToUse) {
        if (titleNorm.includes(token)) {
          score += 25;
        } else if (fullNorm.includes(token)) {
          score += 16;
        } else if (token.length >= 4) {
          const stem = token.slice(0, Math.max(4, token.length - 2));
          if (fullNorm.includes(stem)) {
            score += 12;
          } else {
            for (const tw of targetWords) {
              if (tw.length >= 4 && editDistance(token, tw) <= 2) {
                score += 10;
                break;
              }
            }
          }
        }
      }

      return score;
    }

    function escapeHtml(text) {
      return text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] || ch));
    }

    function highlightTitle(title, rawQuery) {
      const q = normalizeText(rawQuery);
      if (!q) return escapeHtml(title);
      const tokens = q.split(' ').filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
      const words = tokens.length > 0 ? tokens : q.split(' ').filter((w) => w.length >= 2);
      if (words.length === 0) return escapeHtml(title);

      const pattern = words
        .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('|');
      if (!pattern) return escapeHtml(title);

      const regex = new RegExp(`(${pattern})`, 'gi');
      return escapeHtml(title).replace(regex, '<mark>$1</mark>');
    }

    let activeIndex = -1;
    let currentMatches = [];
    let selectedItem = null;

    function positionSuggestions() {
      const bounds = searchForm.getBoundingClientRect();
      suggestionList.style.top = `${bounds.bottom + 7}px`;
      suggestionList.style.left = `${bounds.left}px`;
      suggestionList.style.width = `${bounds.width}px`;
    }

    function renderSuggestions() {
      const rawQuery = searchInput.value.trim();
      const scored = SUGGESTIONS
        .map((item) => ({ item, score: scoreItem(item, rawQuery) }))
        .filter((entry) => entry.score > 0)
        .sort((a, b) => b.score - a.score);

      const results = scored.length > 0
        ? scored
        : rawQuery === ''
          ? SUGGESTIONS.filter((item) => item.popular).map((item) => ({ item, score: 1 }))
          : [];

      currentMatches = results.slice(0, 8).map((entry) => entry.item);

      activeIndex = -1;
      suggestionList.innerHTML = '';

      if (rawQuery !== '' && currentMatches.length === 0) {
        const li = document.createElement('li');
        li.className = 'search-suggestion-empty';
        li.setAttribute('role', 'option');
        li.setAttribute('aria-disabled', 'true');
        li.textContent = 'Ingen hurtigforslag. Trykk Enter for å søke i alle hjelpeartiklene.';
        suggestionList.appendChild(li);
        suggestionList.hidden = false;
        positionSuggestions();
        return;
      }

      currentMatches.forEach((item, index) => {
        const li = document.createElement('li');
        li.setAttribute('role', 'option');
        const a = document.createElement('a');
        a.className = 'search-suggestion-item';
        a.href = item.url;
        a.innerHTML = `
          <span class="search-suggestion-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="11" cy="11" r="7"></circle>
              <path d="M20 20l-4.2-4.2"></path>
            </svg>
          </span>
          <span class="search-suggestion-body">
            <span class="search-suggestion-title">${highlightTitle(item.title, rawQuery)}</span>
            <span class="search-suggestion-desc">${escapeHtml(item.desc)}</span>
          </span>
          <span class="search-suggestion-badge">${escapeHtml(item.badge)}</span>
        `;
        a.addEventListener('mouseenter', () => {
          setActive(index, false);
        });
        a.addEventListener('click', (event) => {
          // Fyll inn forslaget i søkefeltet først, slik at kunden trykker Søk/Enter for å gå videre.
          event.preventDefault();
          selectedItem = item;
          searchInput.value = item.title;
          suggestionList.hidden = true;
          searchInput.focus();
        });
        li.appendChild(a);
        suggestionList.appendChild(li);
      });

      suggestionList.hidden = currentMatches.length === 0;
      if (!suggestionList.hidden) positionSuggestions();
    }

    function setActive(index, fillInput = false) {
      const links = suggestionList.querySelectorAll('.search-suggestion-item');
      links.forEach((el, idx) => {
        el.classList.toggle('is-active', idx === index);
      });
      activeIndex = index;
      if (fillInput && currentMatches[index]) {
        selectedItem = currentMatches[index];
        searchInput.value = currentMatches[index].title;
      }
    }

    searchInput.addEventListener('focus', renderSuggestions);
    searchInput.addEventListener('click', renderSuggestions);
    window.addEventListener('resize', () => {
      if (!suggestionList.hidden) positionSuggestions();
    });
    window.addEventListener('scroll', () => {
      if (!suggestionList.hidden) positionSuggestions();
    }, true);
    searchInput.addEventListener('input', () => {
      selectedItem = null;
      renderSuggestions();
    });

    searchInput.addEventListener('keydown', (event) => {
      if (suggestionList.hidden || currentMatches.length === 0) return;
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActive((activeIndex + 1) % currentMatches.length, true);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActive((activeIndex - 1 + currentMatches.length) % currentMatches.length, true);
      } else if (event.key === 'Escape') {
        suggestionList.hidden = true;
      }
    });

    document.addEventListener('click', (event) => {
      if (!(event.target instanceof Node)) return;
      if (!searchForm.contains(event.target)) {
        suggestionList.hidden = true;
      }
    });

    searchForm.addEventListener('submit', (event) => {
      if (selectedItem) {
        event.preventDefault();
        location.href = selectedItem.url;
        return;
      }
      if (searchInput.value.trim() === '') {
        event.preventDefault();
        selectedItem = null;
        renderSuggestions();
        searchInput.focus();
        return;
      }
      // Et vanlig søk sendes til resultatsiden; bare et valgt hurtigforslag går direkte.
    });
  }

  // Rullegardin (trekkspill) for Markdown-artikler med 2 eller flere H2-overskrifter.
  function labelResponsiveTables(root) {
    const tables = root.querySelectorAll('table');
    for (const table of tables) {
      const headers = Array.from(table.querySelectorAll('thead th')).map((th) => (th.textContent || '').trim());
      if (headers.length === 0) continue;
      for (const row of table.querySelectorAll('tbody tr')) {
        const cells = row.querySelectorAll('td');
        cells.forEach((cell, idx) => {
          if (!cell.hasAttribute('data-label') && headers[idx]) {
            cell.setAttribute('data-label', headers[idx]);
          }
        });
      }
    }
  }

  function createSvgIcon(pathD, size, strokeWidth) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', String(strokeWidth));
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of pathD) {
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', d);
      svg.appendChild(path);
    }
    return svg;
  }

  function enhanceMarkdownArticles() {
    const containers = document.querySelectorAll('[data-collapsible-markdown]');
    for (const container of containers) {
      const directHeadings = Array.from(container.children).filter((el) => el.tagName === 'H2');
      if (directHeadings.length < 2) continue;

      const article = container.closest('.article');
      if (article) article.classList.add('article-guide');
      const layout = container.closest('.article-layout');
      if (layout) layout.classList.add('article-layout-collapsible');

      const introNodes = [];
      const groups = [];
      let current = null;

      for (const node of Array.from(container.childNodes)) {
        if (node instanceof Element && node.tagName === 'H2') {
          current = { heading: node, nodes: [] };
          groups.push(current);
        } else if (current === null) {
          introNodes.push(node);
        } else if (!(node instanceof Element && node.tagName === 'HR')) {
          current.nodes.push(node);
        }
      }

      container.textContent = '';

      if (introNodes.some((n) => n.nodeType === Node.ELEMENT_NODE || (n.textContent || '').trim() !== '')) {
        const introWrap = document.createElement('div');
        introWrap.className = 'guide-intro prose';
        for (const n of introNodes) introWrap.appendChild(n);
        container.appendChild(introWrap);
      }

      const controls = document.createElement('div');
      controls.className = 'guide-controls';
      const hint = document.createElement('p');
      hint.className = 'guide-hint';
      const infoIcon = createSvgIcon(['M12 16v-4', 'M12 8h.01'], 20, 2);
      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circle.setAttribute('cx', '12');
      circle.setAttribute('cy', '12');
      circle.setAttribute('r', '9');
      infoIcon.prepend(circle);
      const hintText = document.createElement('span');
      hintText.textContent = 'Trykk på et tema under for å åpne og lese veiledningen.';
      hint.append(infoIcon, hintText);

      const toggleAll = document.createElement('button');
      toggleAll.type = 'button';
      toggleAll.className = 'guide-toggle-all';
      toggleAll.setAttribute('data-guide-toggle-all', '');
      toggleAll.setAttribute('aria-expanded', 'false');
      toggleAll.textContent = 'Åpne alle temaer';

      controls.append(hint, toggleAll);
      container.appendChild(controls);

      const list = document.createElement('div');
      list.className = 'guide-sections';

      groups.forEach((group, index) => {
        const details = document.createElement('details');
        details.className = 'guide-section';
        if (group.heading.id) {
          details.id = group.heading.id;
          group.heading.removeAttribute('id');
        }

        const summary = document.createElement('summary');
        summary.className = 'guide-toggle';

        const step = document.createElement('span');
        step.className = 'guide-step';
        step.setAttribute('aria-hidden', 'true');
        step.textContent = String(index + 1);

        const headingWrap = document.createElement('span');
        headingWrap.className = 'guide-heading';
        group.heading.classList.add('guide-title');
        const headingText = group.heading.textContent || '';
        const cardHeading = headingText.replace(/^\d+\.\s*/, '');
        if (cardHeading !== headingText) {
          group.heading.textContent = cardHeading;
        }
        headingWrap.appendChild(group.heading);

        const action = document.createElement('span');
        action.className = 'guide-action';
        action.setAttribute('aria-hidden', 'true');
        const chevron = createSvgIcon(['M6 9l6 6 6-6'], 20, 2.4);
        chevron.classList.add('guide-chevron');
        action.append(chevron);

        summary.append(step, headingWrap, action);

        const body = document.createElement('div');
        body.className = 'guide-body prose';
        for (const n of group.nodes) body.appendChild(n);
        labelResponsiveTables(body);

        details.append(summary, body);
        list.appendChild(details);
      });

      container.appendChild(list);
    }
  }

  enhanceMarkdownArticles();

  // Felles styring for rullegardin-temaene: «Åpne alle», «Lukk dette temaet», TOC og #lenker.
  const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function syncGuideToggleAll() {
    const sections = Array.from(document.querySelectorAll('details.guide-section'));
    if (sections.length === 0) return;
    const allOpen = sections.every((el) => el instanceof HTMLDetailsElement && el.open);
    for (const btn of document.querySelectorAll('[data-guide-toggle-all]')) {
      btn.textContent = allOpen ? 'Lukk alle temaer' : 'Åpne alle temaer';
      btn.setAttribute('aria-expanded', allOpen ? 'true' : 'false');
    }
  }

  function highlightSection(details) {
    details.classList.remove('is-highlighted');
    void details.offsetWidth;
    details.classList.add('is-highlighted');
    window.setTimeout(() => {
      details.classList.remove('is-highlighted');
    }, 1800);
  }

  function openSectionForHash(hash, shouldScroll) {
    if (!hash || hash.length < 2) return false;
    let id;
    try {
      id = decodeURIComponent(hash.slice(1));
    } catch (error) {
      id = hash.slice(1);
    }
    const target = document.getElementById(id);
    if (!target) return false;
    const details = target.closest('details.guide-section');
    if (!(details instanceof HTMLDetailsElement)) return false;

    details.open = true;
    syncGuideToggleAll();
    highlightSection(details);

    if (shouldScroll) {
      const behavior = prefersReducedMotion() ? 'auto' : 'smooth';
      target.scrollIntoView({ behavior, block: 'start' });
    }
    return true;
  }

  document.addEventListener('toggle', (event) => {
    if (event.target instanceof HTMLDetailsElement && event.target.classList.contains('guide-section')) {
      syncGuideToggleAll();
    }
  }, true);

  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;

    const toggleAllBtn = event.target.closest('[data-guide-toggle-all]');
    if (toggleAllBtn) {
      const sections = Array.from(document.querySelectorAll('details.guide-section'));
      const allOpen = sections.every((el) => el instanceof HTMLDetailsElement && el.open);
      for (const section of sections) {
        if (section instanceof HTMLDetailsElement) section.open = !allOpen;
      }
      syncGuideToggleAll();
      return;
    }

    const tocLink = event.target.closest('.toc a[href^="#"]');
    if (tocLink instanceof HTMLAnchorElement) {
      const hash = tocLink.getAttribute('href') || '';
      if (openSectionForHash(hash, true)) {
        event.preventDefault();
        try { history.replaceState(null, '', hash); } catch (error) { /* ignorer */ }
      }
    }
  });

  window.addEventListener('hashchange', () => {
    openSectionForHash(location.hash, true);
  });

  if (location.hash) {
    openSectionForHash(location.hash, true);
  }
  syncGuideToggleAll();
})();
