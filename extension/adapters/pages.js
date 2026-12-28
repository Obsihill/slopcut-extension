(() => {
  'use strict';
  const adapter = ASBAdapters.find(a => a.matches(location));
  if (!adapter || adapter.site === 'fab' || (adapter.site === 'booth' && location.hostname !== 'booth.pm')) return;
  const site = adapter.site, maxPages = 5;
  const config = {
    booth: {grid:'.market-items ul > li.item-card', card:'li.item-card', pager:'.pager', images:/^(booth\.pximg\.net|(?:asset|s\d+)\.booth\.pm)$/},
    unity: {grid:'[data-test="search-results-list"] > li', card:'li', pager:'[data-test="pagination"]', images:/(^|\.)unity(?:3d)?\.com$/},
    cgtrader: {grid:'.search-page__results-grid > .card-3d-model', card:'.card-3d-model', pager:'.shared-pagination', images:/(^|\.)cgtrader\.com$/},
    turbosquid: {grid:'[data-monitor="srp-result-item"]', card:'[data-monitor="srp-result-item"]', pager:'.pagination,[aria-label*="pagination" i],.pager', images:/(^|\.)(turbosquid\.com|turbosquid\.net|tsimg\.com)$/}
  }[site];
  let view;

  function results(root) {
    const grid = root.querySelector(config.grid)?.parentElement;
    if (!grid) return null;
    const scope = site === 'booth' ? grid.closest('.market-items') : root;
    const pager = scope.querySelector(config.pager);
    const cards = [...grid.children].filter(el => el.matches(config.card) && !el.hasAttribute('data-asb-fill'));
    if (!cards.length || (!pager && site === 'booth')) return null;
    return {grid, pager, cards, scope};
  }
  function parameter(url) {
    if (site === 'unity') return 'firstResult';
    if (site === 'turbosquid') return ['page_num','page','pageNumber'].find(k=>url.searchParams.has(k)) || 'page';
    return 'page';
  }
  function page(url) {
    if (site === 'unity') return Math.floor(Number(url.searchParams.get('firstResult')) / view.size) + 1;
    const path = site === 'turbosquid' && url.pathname.match(/\/page\/?(\d+)(?=\/|$)/i);
    return Number(path?.[1] || url.searchParams.get(parameter(url)) || 1);
  }
  function query(url) {
    const copy = new URL(url.href);
    copy.searchParams.delete(parameter(url));
    copy.searchParams.sort();
    const path = site === 'turbosquid' ? copy.pathname.replace(/\/page\/?\d+(?=\/|$)/i,'').replace(/\/$/,'') : copy.pathname;
    return path + '?' + copy.searchParams;
  }
  function nextPage({pager, scope, cards, more}, url) {
    const n = page(url);
    if (!Number.isSafeInteger(n) || n < 1) return null;
    const next = new URL(url.href);
    if (site === 'unity') {
      // Server-rendered Unity disables every button until hydration.
      const current = pager?.querySelector('[aria-current="page"]');
      if (!current || Number(current.textContent) !== n ||
          ![...pager.querySelectorAll('button,a')].some(b => Number(b.textContent) === n+1)) return null;
      next.searchParams.set('firstResult',String(Number(url.searchParams.get('firstResult')) + cards.length));
      return next;
    }
    if (site === 'cgtrader') {
      const arrow = [...(pager?.querySelectorAll('.shared-pagination__arrow-btn') || [])].at(-1);
      const current = pager?.querySelector('.shared-pagination__input');
      if (!more && (!arrow || arrow.matches(':disabled,[aria-disabled="true"]') || (current && Number(current.value) !== n))) return null;
      next.searchParams.set('page',String(n+1));
      return next;
    }
    const links = [...(pager?.querySelectorAll('a[href]') || [])];
    if (site === 'turbosquid') links.push(...scope.querySelectorAll('a[rel~="next"],link[rel~="next"],a[href*="/page/"],a[href*="page_num="]'));
    for (const link of links) {
      if (site === 'booth' && !link.matches('[rel~="next"]')) continue;
      try {
        const target = new URL(link.getAttribute('href'), url);
        if (target.origin === location.origin && !target.username && !target.password &&
            query(target) === query(url) && page(target) === n+1) return target;
      } catch { /* Invalid page link. */ }
    }
    return null;
  }
  function product(card) {
    let id, seller;
    if (site === 'booth') {
      id = card.dataset.productId || card.querySelector('.item-card__wrap')?.id.match(/^item_(\d+)$/)?.[1];
    } else if (site === 'unity') {
      const href = card.querySelector('a[href*="/packages/"]')?.getAttribute('href');
      id = href?.split(/[?#]/)[0].match(/[-/](\d+)\/?$/)?.[1];
    } else if (site === 'cgtrader') {
      ({id,seller} = adapter.brand(card));
      id ||= card.querySelector('[data-model-id]')?.dataset.modelId;
    } else {
      id = card.querySelector('[data-ts-id]')?.dataset.tsId || card.dataset.tsId ||
        card.querySelector('a[href*="/3d-models/"]')?.getAttribute('href').match(/-(\d+)\/?(?:[?#]|$)/)?.[1];
    }
    if (!/^\d{1,18}$/.test(id)) return null;
    if (!seller) {
      const link = card.querySelector(site === 'booth' ? 'a.item-card__shop-name-anchor, a[data-product-list*="to shop_index"]' : adapter.selector);
      if (link) seller = adapter.publisher(link);
    }
    return {card, id, seller, key:seller && ASB.key(seller)};
  }
  // Remember each borrowed item's ID and source page until we reach it.
  // A short per-tab query fingerprint avoids storing search terms or seller IDs.
  function carryKey(url) {
    let hash = 2166136261;
    for (const ch of query(url)) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
    return String(hash >>> 0);
  }
  function carry(url, ids) {
    const key = 'slopcut.' + site + '.pages';
    try {
      const store = window.sessionStorage, search = carryKey(url);
      let data = JSON.parse(store.getItem(key) || 'null');
      if (data?.search !== search) data = {search, pages:{}};
      const n = page(url);
      if (!ids) return new Map((data.pages[n] || []).filter(row =>
        Array.isArray(row) && /^\d+$/.test(row[0]) && Number.isSafeInteger(row[1]) && row[1] >= n && row[1] < n+maxPages));
      if (JSON.stringify(data.pages[n+1] || []) === JSON.stringify(ids)) return;
      for (const k of Object.keys(data.pages)) if (+k > n || +k < n-20) delete data.pages[k];
      if (ids.length) data.pages[n+1] = ids;
      if (Object.keys(data.pages).length) store.setItem(key, JSON.stringify(data));
      else store.removeItem(key);
    } catch { return new Map(); }
  }

  // Rebuild only inert presentation and links. Never attach markup, handlers,
  // forms or scripts from another document to the live page.
  function copyCard(source, base) {
    const allowed = new Set(['LI','ARTICLE','H2','H3','DIV','A','IMG','I','SPAN','B','P','BR','SMALL','STRONG','PICTURE','H4','DEL','S','EM','SECTION','FIGURE','FIGCAPTION']);
    function copy(node) {
      if (node.nodeType === 3) return document.createTextNode(node.data);
      if (!allowed.has(node.tagName)) return null;
      const el = document.createElement(node.localName);
      el.className = node.className;
      if (/^item_\d+$/.test(node.id)) el.id = node.id;
      for (const name of ['alt','title','data-item-id','data-product-id','data-product-brand','data-ga-from','data-ga-via','data-test','data-nimg','data-ts-id','data-monitor','data-model-id']) {
        if (node.hasAttribute(name)) el.setAttribute(name, node.getAttribute(name));
      }
      if (node.tagName === 'A' && node.hasAttribute('href')) {
        let u;
        try { u = new URL(node.getAttribute('href'), base); } catch { return null; }
        if (u.protocol === 'https:' && !u.username && !u.password && !u.port &&
            (u.origin === location.origin || (site === 'booth' && ASB.boothId(u.href)))) {
          el.href = u.href;
          if (node.target === '_blank') { el.target = '_blank'; el.rel = 'noopener noreferrer'; }
        }
      }
      const raw = node.getAttribute('data-original') || node.getAttribute('data-src') || node.getAttribute('src');
      let src;
      if (raw) try {
        const u = new URL(raw,base);
        if (u.protocol === 'https:' && !u.username && !u.password && !u.port && config.images.test(u.hostname)) src = u.href;
      } catch { /* Invalid image. */ }
      if (src) {
        if (node.tagName === 'IMG') { el.loading = 'lazy'; el.src = src; }
        else if (node.classList.contains('item-card__thumbnail-image')) {
          el.dataset.original = src;
          if (!node.classList.contains('!hidden')) el.style.backgroundImage = 'url("' + src.replaceAll('"','%22') + '")';
        }
      }
      for (const child of node.childNodes) {
        const safe = copy(child);
        if (safe) el.append(safe);
      }
      return el;
    }
    return copy(source);
  }

  async function load(v, refresh) {
    const url = v.next, controller = new AbortController();
    v.pending = controller;
    const timeout = setTimeout(() => controller.abort(),8000);
    try {
      const response = await fetch(url.href,{credentials:'same-origin',redirect:'error',signal:controller.signal});
      if (!response.ok || Number(response.headers?.get('content-length')) > 5000000) throw new Error();
      const html = await response.text();
      if (!current(v)) return;
      if (html.length > 5000000) throw new Error();
      let result;
      if (adapter.listing && html.trimStart().startsWith('{')) {
        result = adapter.listing(html,page(url));
      } else {
        const template = document.createElement('template');
        template.innerHTML = html;
        result = results(template.content);
      }
      if (!result) throw new Error();
      let added = 0;
      for (const card of result.cards) {
        const item = product(card);
        if (!item || v.ids.has(item.id)) continue;
        if (!item.key) {
          item.lookup = adapter.lookup?.urlFor(card);
          if (!item.lookup) continue;
        }
        card.remove();
        v.ids.add(item.id);
        v.pool.push({...item,url});
        added++;
      }
      v.loaded++;
      v.next = added && v.loaded < maxPages ? nextPage(result,url) : null;
    } catch { v.failed = true; v.next = null; }
    finally {
      clearTimeout(timeout);
      v.pending = null;
      if (current(v)) refresh();
    }
  }
  const current = v => v === view && v.href === location.href && v.grid.isConnected;
  function reset() {
    view?.pending?.abort();
    for (const item of view?.pool || []) item.element?.remove();
    view = null;
  }
  function lookup(v,item,refresh) {
    item.pending = true;
    adapter.lookup.lookup(item.lookup,()=>current(v)).then(seller => {
      if (!current(v)) return;
      item.pending = false;
      item.lookup = null;
      if (seller) { item.seller = seller; item.key = ASB.key(seller); }
      else v.failures++;
      refresh();
    });
  }
  adapter.refill = (blocked,active,refresh,hidden) => {
    if (!adapter.matches(location) || adapter.isDetail(location) ||
        (site === 'turbosquid' && !/^\/(?:Search|3d-models)(?:\/|$)/i.test(location.pathname))) return reset();
    if (!blocked.size && !view) return;
    if (!blocked.size) { carry(new URL(view.href),[]); return reset(); }
    const result = results(document), url = new URL(location.href);
    if (view && (view.grid !== result?.grid || view.href !== url.href)) reset();
    if (!result) return;
    const {grid,cards} = result;
    const number = Number(result.pager?.querySelector('[aria-current="page"]')?.textContent);
    const offset = Number(url.searchParams.get('firstResult'));
    if (site === 'unity' && (!number || (number === 1) !== (offset === 0))) return reset();
    if (view && !view.pending && !view.loaded && !view.failed) view.next = nextPage(result,url);
    if (!view) {
      const size = site === 'unity' && number > 1 && offset ? offset/(number-1) : cards.length;
      view = {grid,href:url.href,pool:[],ids:new Set(),loaded:0,failures:0,size};
      view.incoming = carry(url);
      view.next = nextPage(result,url);
    }
    const v = view, n = page(url);
    const seen = new Set(v.incoming.keys());
    const outgoing = new Map([...v.incoming].filter(([,source]) => source > n));
    let missing = 0, dissolving = 0;
    for (const card of cards) {
      const item = product(card);
      if (!item) continue;
      if (v.incoming.has(item.id)) hidden.add(card);
      if (hidden.has(card)) missing++;
      else if (active.has(item.key)) dissolving++;
      seen.add(item.id);
    }
    const selected = [], inserted = [];
    let waiting = 0;
    for (const item of v.pool) {
      const unavailable = blocked.has(item.key) && !active.has(item.key);
      if (seen.has(item.id) && !unavailable) outgoing.set(item.id,page(item.url));
      if (missing && !unavailable && !seen.has(item.id)) {
        if (item.lookup && v.failures < 3 && adapter.lookup.available()) {
          if (waiting < Math.min(2,missing) && !item.pending) lookup(v,item,refresh);
          waiting++;
        }
        if (item.key && !waiting) {
          if (!item.element) {
            item.element = copyCard(item.card,item.url);
            if (!item.element) continue;
            item.element.dataset.asbFill = 'true';
            if (adapter.lookup) ASBDOM.sellerRow(item.element,item.seller);
          }
          selected.push(item.element);
          outgoing.set(item.id,page(item.url));
          seen.add(item.id);
          missing--;
          continue;
        }
      }
      item.element?.remove();
    }
    let after = cards.at(-1);
    for (const el of selected) {
      if (!el.isConnected) inserted.push(el);
      if (after.nextElementSibling !== el) after.after(el);
      after = el;
    }
    const canLoad = v.next && v.failures < 3 && (!adapter.lookup || adapter.lookup.available() || !v.loaded);
    if ((!missing || !canLoad) && !waiting) {
      const ids = [...outgoing], signature = JSON.stringify(ids);
      if (signature !== v.saved) { carry(url,ids); v.saved = signature; }
    }
    if ((missing || (dissolving && !v.loaded)) && canLoad && !waiting && !v.pending) load(v,refresh);
    return inserted;
  };
})();
