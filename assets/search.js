/* SOB Docs: index rendered sections, not flattened Markdown or browser text fragments. */
(() => {
  'use strict';
  const overlay = document.getElementById('search-dialog');
  const input = document.getElementById('search-input');
  const results = document.getElementById('search-results');
  const trigger = document.getElementById('open-search');
  const sidebarSearch = document.getElementById('sidebar-search');
  const close = document.getElementById('close-search');
  const menu = document.getElementById('menu-toggle');
  const siteRoot = new URL(document.querySelector('.brand')?.href || './', location.href);
  siteRoot.pathname = siteRoot.pathname.replace(/\/?$/, '/');
  const indexUrl = new URL('search.json', siteRoot);
  const cacheKey = 'sob:section-search:v1:' + siteRoot.pathname;
  const kitDivisions = { Trooper: 'trooper', ARC: 'arc', Commando: 'commando', 'Jump Trooper': 'jumptrooper', Warden: 'warden' };
  const headingSelector = 'h1,h2,h3,h4,h5,h6,[data-search-heading]';
  const skipSelector = 'script,style,noscript,svg,button,input,select,textarea,[hidden],[data-search-ignore],.archive-label,.mvc-overview,.mvc-section-count,.mvc-copy-feedback';
  const blockSelector = '.mvc-item,.kg-item,p,li,pre,blockquote,dt,dd,summary,legend,figcaption,div';
  const whitespace = value => String(value || '').replace(/\s+/g, ' ').trim();
  const slug = value => String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const lower = text => String(text || '').toLowerCase();
  const tokens = query => [...new Set(lower(query).trim().split(/\s+/).filter(Boolean))].slice(0, 12);
  const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let entries = null, loading = null, lastFocus = null, failures = 0;

  // Kramdown supplies IDs for Markdown headings, including repeated headings.
  // Only headings without IDs need our deterministic fallback.
  function ensureHeadingIds(root) {
    const ids = new Set([...root.ownerDocument.querySelectorAll('[id]')].map(el => el.id));
    root.querySelectorAll(headingSelector).forEach(heading => {
      if (heading.id || heading.closest(skipSelector)) return;
      const base = 'sob-section-' + (slug(heading.textContent) || 'heading');
      let id = base, n = 2;
      while (ids.has(id)) id = base + '-' + n++;
      heading.id = id;
      ids.add(id);
    });
  }

  // Read only the article from the actual published page. Record the heading
  // hierarchy and text blocks in DOM order; nested headings become separate results.
  function collectSections(root) {
    ensureHeadingIds(root);
    const sections = [];
    const ancestors = [];
    let section;
    function start(heading, level, label) {
      while (ancestors.length && ancestors.at(-1).level >= level) ancestors.pop();
      section = { anchor: heading?.id || '', heading: label, path: ancestors.map(x => x.label), blocks: [] };
      sections.push(section);
      if (heading) {
        ancestors.push({ level, label });
        section.blocks.push({ element: heading, parts: [label], heading: true });
      }
    }
    start(null, 0, '');
    function walk(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        const parent = node.parentElement;
        if (!parent) return;
        const element = parent.closest('.mvc-item,.kg-item,tr') || parent.closest(blockSelector) || parent;
        let block = section.blocks.at(-1);
        if (!block || block.element !== element || block.heading) {
          block = { element, parts: [] };
          section.blocks.push(block);
        }
        block.parts.push(node.nodeValue);
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE || node.matches(skipSelector)) return;
      if (node.matches(headingSelector)) {
        const level = Number(node.dataset.searchHeading || node.tagName.slice(1)) || 2;
        start(node, level, whitespace(node.dataset.searchLabel || node.textContent));
        return;
      }
      if (node.tagName === 'BR') {
        section.blocks.at(-1)?.parts.push(' ');
        return;
      }
      node.childNodes.forEach(walk);
      if (node.matches('div,p,li,td,th,dd,dt,figcaption,code,small')) section.blocks.at(-1)?.parts.push(' ');
    }
    root.childNodes.forEach(walk);
    return sections.map(s => ({
      ...s,
      blocks: s.blocks.map(b => ({ ...b, text: whitespace(b.parts.join('')) })).filter(b => b.text)
    }));
  }

  function staticEntries(doc, root) {
    const sections = collectSections(root);
    const page = { title: doc.title, heading: doc.title, path: [], url: doc.url, anchor: '', blocks: [], page: true };
    const found = [page];
    for (const sec of sections) {
      const blocks = sec.blocks.filter(b => !b.heading).map(b => b.text);
      if (!sec.anchor && blocks.length) { page.blocks.push(...blocks); continue; }
      if (!sec.anchor || !sec.heading) continue;
      const path = sec.path.filter(x => lower(x) !== lower(doc.title));
      found.push({ title: doc.title, heading: sec.heading, path, url: doc.url, anchor: sec.anchor, blocks });
    }
    return found;
  }

  async function fetchJSON(url, options) {
    const response = await fetch(url, options);
    if (!response.ok) throw new Error('HTTP ' + response.status + ': ' + url);
    return response.json();
  }

  async function readPage(doc) {
    const url = new URL(doc.url, siteRoot);
    if (url.origin !== siteRoot.origin) throw Error('Unexpected document origin');
    const response = await fetch(url);
    if (!response.ok) throw Error('HTTP ' + response.status + ': ' + url);
    const parsed = new DOMParser().parseFromString(await response.text(), 'text/html');
    const root = parsed.querySelector('main article');
    if (!root) throw Error('Missing documentation article: ' + url);
    if (root.querySelector('#arc-kit')) return [];
    return staticEntries(doc, root);
  }

  // Index qualification and MOS views by category. Search links restore all
  // controls required to display the matching row, including Warden Air rules.
  async function readKit(doc) {
    const output = [];
    await Promise.all(Object.entries(kitDivisions).map(async ([division, filename]) => {
      try {
        const data = await fetchJSON(new URL('assets/data/' + filename + '.json', siteRoot));
        for (const [qualification, q] of Object.entries(data.qualification)) {
          const roles = division === 'Warden' && qualification === 'Air' ? ['Basic Equipment'] : Object.keys(data.mos);
          const baseRole = roles.includes('Rifleman') ? 'Rifleman' : roles[0];
          function add(heading, blocks, mos, anchor, path, kind) {
            blocks = blocks.map(whitespace).filter(Boolean);
            if (!blocks.length) return;
            output.push({
              title: doc.title, heading, path: [division, qualification, ...path],
              url: doc.url, anchor, blocks, kit: { division, qualification, mos }, kind
            });
          }
          add('Qualification training', [q.training], baseRole, 'kg-training', [], 'training');
          for (const category of data.categories) {
            add(category, q.equipment[category] || [], baseRole, 'kg-category-' + slug(category), ['Basic equipment'], 'basic');
          }
          for (const mos of roles) {
            const m = data.mos[mos];
            if (!m) continue;
            add('MOS training & restrictions', [m.training, m.limit], mos, 'kg-training', [mos], 'training');
            for (const category of data.categories) {
              add(category, m.equipment[category] || [], mos, 'kg-category-' + slug(category), [mos], 'mos');
            }
          }
        }
      } catch (error) {
        failures++;
        console.warn('SOB search kit index:', filename, error);
      }
    }));
    return output;
  }

  async function loadEntries() {
    if (entries) return;
    if (loading) return loading;
    loading = (async () => {
      failures = 0;
      results.innerHTML = '<p class="search-hint">Loading documentation sections…</p>';
      try {
        const data = await fetchJSON(indexUrl, { cache: 'no-cache' });
        const docs = Array.isArray(data) ? data : data.documents || data.pages;
        if (!Array.isArray(docs)) throw Error('Invalid search index');
        // Reuse the first successful index throughout this tab. A new Jekyll
        // build changes the manifest version and automatically invalidates it.
        try {
          const saved = JSON.parse(sessionStorage.getItem(cacheKey) || 'null');
          if (data.version && saved?.version === data.version && Array.isArray(saved.entries)) {
            entries = saved.entries;
            render();
            return;
          }
        } catch (_) { /* Storage can be blocked; search still works. */ }
        const output = [];
        const kit = docs.find(d => new URL(d.url, siteRoot).pathname.replace(/\/$/, '').endsWith('/kit-guides'));
        if (kit) {
          output.push({ title: kit.title, heading: kit.title, path: [], url: kit.url, anchor: '', blocks: [], page: true });
        }
        const queue = docs.filter(d => d !== kit);
        // Limit simultaneous page requests, then retain parsed results in memory.
        const workers = Array.from({ length: Math.min(6, queue.length) }, async () => {
          while (queue.length) {
            const doc = queue.shift();
            try { output.push(...await readPage(doc)); }
            catch (err) {
              failures++;
              console.warn('SOB search page index:', doc.url, err);
              // Still expose the title if a document could not be fetched.
              output.push({ title: doc.title, heading: doc.title, path: [], url: doc.url, anchor: '', blocks: [], page: true });
            }
          }
        });
        const [kitEntries] = await Promise.all([kit ? readKit(kit) : [], ...workers]);
        entries = output.concat(kitEntries);
        if (!failures && data.version) {
          try { sessionStorage.setItem(cacheKey, JSON.stringify({ version: data.version, entries })); }
          catch (_) { /* Storage quota/private mode is not fatal. */ }
        }
        render();
      } catch (error) {
        console.error('SOB Docs search:', error);
        results.innerHTML = '<p class="search-hint">Search could not load. Close and reopen search to retry.</p>';
      } finally { loading = null; }
    })();
    return loading;
  }

  function matchScore(text, terms, phrase) {
    const hay = lower(text);
    const hits = terms.filter(term => hay.includes(term)).length;
    return hits * 5 + (hits && hay.includes(phrase) ? 9 : 0);
  }
  function bestBlock(blocks, terms, phrase) {
    return blocks.map((text, position) => ({ text, position, score: matchScore(text, terms, phrase) }))
      .sort((a, b) => b.score - a.score || a.position - b.position)[0];
  }
  function snippet(text, terms) {
    if (!text) return '';
    const hay = lower(text);
    const positions = terms.map(t => hay.indexOf(t)).filter(i => i >= 0);
    const start = Math.max(0, (positions.length ? Math.min(...positions) : 0) - 60);
    return (start ? '…' : '') + text.slice(start, start + 210).trim() + (text.length > start + 210 ? '…' : '');
  }
  function search(query) {
    const terms = tokens(query), phrase = lower(query).trim();
    if (!terms.length) return [];
    return entries.flatMap(entry => {
      const title = lower(entry.title), heading = lower(entry.heading), path = lower(entry.path.join(' '));
      const content = lower(entry.blocks.join(' '));
      const haystack = [title, heading, path, content].join(' ');
      if (!terms.every(t => haystack.includes(t))) return [];
      // Avoid crowding a page-title search with unrelated sections from that page.
      if (!entry.page && !terms.some(t => [heading, path, content].join(' ').includes(t))) return [];
      if (!entry.page && heading === title && title === phrase) return [];
      let score = terms.reduce((sum, t) => sum + (heading.includes(t) ? 12 : 0) +
        (title.includes(t) ? 5 : 0) + (path.includes(t) ? 4 : 0) + (content.includes(t) ? 2 : 0), 0);
      if (heading === phrase) score += 32;
      else if (heading.includes(phrase)) score += 15;
      if (title === phrase && entry.page) score += 50;
      const block = bestBlock(entry.blocks, terms, phrase);
      score += block?.score || 0;
      // Prefer actual section content over directory links and heading-only results.
      if (entry.title === 'Home') score -= 12;
      return [{ ...entry, score, preview: snippet(block?.text, terms), match: block?.score ? block.text : '' }];
    }).sort((a, b) => b.score - a.score || a.title.localeCompare(b.title) ||
      a.path.join(' ').localeCompare(b.path.join(' ')) || a.heading.localeCompare(b.heading) || a.anchor.localeCompare(b.anchor));
  }

  function resultUrl(entry, query) {
    const url = new URL(entry.url, siteRoot);
    url.searchParams.set('sob_search', query);
    // This makes matches precise even if the same term is used several times on a page.
    if (entry.match) url.searchParams.set('sob_match', entry.match.slice(0, 180));
    if (entry.kit) Object.entries(entry.kit).forEach(([key, value]) => url.searchParams.set(key, value));
    if (entry.anchor) url.hash = encodeURIComponent(entry.anchor);
    return url.href;
  }
  function appendHighlighted(parent, text, terms, destination = false) {
    if (!terms.length) { parent.append(document.createTextNode(text)); return; }
    const re = new RegExp(terms.slice().sort((a,b) => b.length - a.length).map(escapeRegex).join('|'), 'gi');
    let end = 0;
    for (const match of text.matchAll(re)) {
      parent.append(document.createTextNode(text.slice(end, match.index)));
      const mark = document.createElement('mark');
      if (destination) mark.dataset.sobSearchMark = '';
      mark.textContent = match[0];
      parent.append(mark);
      end = match.index + match[0].length;
    }
    parent.append(document.createTextNode(text.slice(end)));
  }
  function render() {
    if (!entries || !input || !results) return;
    const query = input.value.trim();
    results.replaceChildren();
    const hint = text => {
      const p = document.createElement('p'); p.className = 'search-hint'; p.textContent = text; results.append(p);
    };
    if (!query) { hint('Start typing to search all documentation.'); return; }
    const matches = search(query);
    if (!matches.length) { hint('No matching sections found. Try a different term.'); }
    else {
      const count = document.createElement('div');
      count.className = 'search-count';
      count.textContent = matches.length + ' matching results' + (matches.length > 40 ? ' · showing first 40' : '');
      results.append(count);
      for (const entry of matches.slice(0, 40)) {
        const link = document.createElement('a');
        link.className = 'result';
        link.href = resultUrl(entry, query);
        if (!entry.page) {
          const path = document.createElement('div');
          path.className = 'result-path';
          path.textContent = [entry.title, ...entry.path].join(' › ');
          link.append(path);
        }
        const title = document.createElement('div'); title.className = 'result-title';
        appendHighlighted(title, entry.heading, tokens(query)); link.append(title);
        if (entry.preview) {
          const preview = document.createElement('div'); preview.className = 'result-snippet';
          appendHighlighted(preview, entry.preview, tokens(query)); link.append(preview);
        }
        results.append(link);
      }
    }
    if (failures) hint('Some pages or kit datasets could not be loaded. Results may be incomplete.');
  }

  function openSearch() {
    if (!overlay || !input || !results) return;
    lastFocus = document.activeElement;
    overlay.hidden = false;
    document.body.style.overflow = 'hidden';
    input.focus();
    if (entries) render(); else loadEntries();
  }
  function closeSearch(restore = true) {
    if (!overlay) return;
    overlay.hidden = true;
    document.body.style.overflow = '';
    if (restore) lastFocus?.focus();
  }

  // On the destination, find the real heading and best matching text block.
  // Highlight text without replacing existing links, controls or event handlers.
  function highlightTarget() {
    const root = document.querySelector('main article');
    if (!root) return;
    const params = new URLSearchParams(location.search);
    const query = params.get('sob_search') || '';
    if (!query.trim()) return;
    if (root.querySelector('#arc-kit:not([data-search-ready])')) return;
    root.querySelectorAll('mark[data-sob-search-mark]').forEach(mark => {
      const parent = mark.parentNode;
      mark.replaceWith(document.createTextNode(mark.textContent)); parent.normalize();
    });
    root.querySelectorAll('[data-sob-search-focus]').forEach(el => el.removeAttribute('data-sob-search-focus'));
    const terms = tokens(query), phrase = lower(query).trim();
    let anchor = '';
    try { anchor = decodeURIComponent(location.hash.slice(1)); } catch (_) {}
    const sections = collectSections(root);
    const selected = sections.find(s => s.anchor === anchor && anchor);
    let target = anchor ? document.getElementById(anchor) : null;
    let blocks = selected ? selected.blocks : sections.flatMap(s => s.blocks);
    if (anchor === 'kg-training' && target) blocks = [{ element: target, text: whitespace(target.textContent) }];
    const expected = lower(params.get('sob_match') || '');
    const ordered = blocks.map((b, i) => ({ ...b, i, score: matchScore(b.text, terms, phrase) +
      (expected && lower(b.text).includes(expected) ? 100 : 0) }))
      .sort((a,b) => b.score - a.score || a.i - b.i);
    // A title-only page result should land at the top, not an accidental body reference.
    if (ordered[0]?.score > 0 && (anchor || expected)) target = ordered[0].element;
    if (!target) target = root.querySelector('h1') || root;
    // Do not allow a missing section to scroll outside the article.
    if (!root.contains(target)) target = root;
    for (let parent = target; parent && root.contains(parent); parent = parent.parentElement) {
      if (parent.tagName === 'DETAILS') parent.open = true;
    }
    const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT, {
      acceptNode: node => node.parentElement?.closest(skipSelector) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(node => {
      if (!terms.some(term => lower(node.nodeValue).includes(term))) return;
      const fragment = document.createDocumentFragment();
      appendHighlighted(fragment, node.nodeValue, terms, true);
      node.replaceWith(fragment);
    });
    target.dataset.sobSearchFocus = '';
    requestAnimationFrame(() => target.scrollIntoView({ block: 'start', behavior: 'instant' }));
  }

  trigger?.addEventListener('click', openSearch);
  sidebarSearch?.addEventListener('click', openSearch);
  close?.addEventListener('click', () => closeSearch());
  overlay?.addEventListener('click', e => { if (e.target === overlay) closeSearch(); });
  results?.addEventListener('click', e => {
    if (e.target.closest('a.result') && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) closeSearch(false);
  });
  input?.addEventListener('input', render);
  document.addEventListener('keydown', e => {
    if (overlay && !overlay.hidden) {
      if (e.key === 'Escape') { e.preventDefault(); closeSearch(); }
      if (e.key === 'Enter' && document.activeElement === input) {
        const first = results.querySelector('a.result');
        if (first) { e.preventDefault(); first.click(); }
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const links = [...results.querySelectorAll('a.result')];
        if (links.length) {
          e.preventDefault();
          const i = links.indexOf(document.activeElement);
          const next = e.key === 'ArrowDown' ? Math.min(i + 1, links.length - 1) : i - 1;
          (links[next] || input).focus();
        }
      }
      return;
    }
    const active = document.activeElement;
    if ((e.key === '/' || (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey))) &&
        !['INPUT','TEXTAREA','SELECT'].includes(active?.tagName) && !active?.isContentEditable) {
      e.preventDefault(); openSearch();
    }
  });
  menu?.addEventListener('click', () => {
    menu.setAttribute('aria-expanded', String(document.body.classList.toggle('nav-open')));
  });
  // Assign fallback IDs even on normal visits so section URLs work without a query.
  const article = document.querySelector('main article');
  if (article) ensureHeadingIds(article);
  highlightTarget();
  window.addEventListener('hashchange', highlightTarget);
  document.addEventListener('sob:kit-ready', highlightTarget);
})();
