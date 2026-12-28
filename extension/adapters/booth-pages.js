(() => {
  const booth = ASBAdapters.find(a => a.site === 'booth');
  if (location.hostname !== 'booth.pm' || !booth.matches(location) || booth.isDetail(location)) return;
  const selector = '.market-items ul > li.item-card';
  const maxPages = 5;
  let view;

  function results(root) {
    const grid = root.querySelector(selector)?.parentElement;
    if (!grid) return null;
    const pager = grid.closest('.market-items').querySelector('.pager');
    return pager && {grid, pager};
  }
  function page(url) { return Number(url.searchParams.get('page') || 1); }
  function query(url) {
    const copy = new URL(url.href);
    copy.searchParams.delete('page');
    copy.searchParams.sort();
    return copy.pathname + '?' + copy.searchParams;
  }
  function nextPage(pager, url) {
    const href = pager.querySelector('a[rel~="next"]')?.getAttribute('href');
    if (!href) return null;
    try {
      const next = new URL(href, url);
      if (next.origin !== location.origin || next.username || next.password ||
          query(next) !== query(url) || page(next) !== page(url) + 1) return null;
      return next;
    } catch { return null; }
  }
  function product(card) {
    const id = card.dataset.productId || card.querySelector('.item-card__wrap')?.id.match(/^item_(\d+)$/)?.[1];
    if (!/^\d+$/.test(id)) return null;
    const link = card.querySelector('a.item-card__shop-name-anchor, a[data-product-list*="to shop_index"]');
    const seller = link && booth.publisher(link);
    return {card, id, key:seller && ASB.key(seller)};
  }
  // Remember each borrowed item's ID and source page until we reach it.
  // A short per-tab query fingerprint avoids storing search terms or seller IDs.
  function carryKey(url) {
    let hash = 2166136261;
    for (const ch of query(url)) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
    return String(hash >>> 0);
  }
  function carry(url, ids) {
    const key = 'slopcut.booth.pages';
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
    const allowed = new Set(['LI','ARTICLE','H2','H3','DIV','A','IMG','I','SPAN','B','P','BR','SMALL','STRONG']);
    function copy(node) {
      if (node.nodeType === 3) return document.createTextNode(node.data);
      if (!allowed.has(node.tagName)) return null;
      const el = document.createElement(node.localName);
      el.className = node.className;
      if (/^item_\d+$/.test(node.id)) el.id = node.id;
      for (const name of ['alt','title','data-item-id','data-product-id','data-product-brand','data-ga-from','data-ga-via']) {
        if (node.hasAttribute(name)) el.setAttribute(name, node.getAttribute(name));
      }
      if (node.tagName === 'A' && node.hasAttribute('href')) {
        let u;
        try { u = new URL(node.getAttribute('href'), base); } catch { return null; }
        if (u.protocol === 'https:' && !u.username && !u.password && !u.port &&
            (u.hostname === 'booth.pm' || ASB.boothId(u.href))) {
          el.href = u.href;
          if (node.target === '_blank') { el.target = '_blank'; el.rel = 'noopener noreferrer'; }
        }
      }
      const src = node.getAttribute('data-original') || node.getAttribute('src');
      if (src && /^https:\/\/(?:booth\.pximg\.net|(?:asset|s\d+)\.booth\.pm)\//i.test(src)) {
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
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(url.href, {credentials:'same-origin',redirect:'error',signal:controller.signal});
      if (!response.ok) throw new Error();
      const html = await response.text();
      if (v !== view || location.href !== v.href || !v.grid.isConnected) return;
      if (html.length > 4000000) throw new Error();
      const template = document.createElement('template');
      template.innerHTML = html;
      const result = results(template.content);
      if (!result) throw new Error();
      for (const card of result.grid.querySelectorAll(':scope > li.item-card')) {
        const item = product(card);
        if (item?.key) {
          card.remove();
          v.pool.push({...item, url});
        }
      }
      v.next = ++v.loaded < maxPages ? nextPage(result.pager, url) : null;
    } catch { v.next = null; }
    finally {
      clearTimeout(timeout);
      v.pending = null;
      if (v === view) refresh();
    }
  }
  function reset() {
    view?.pending?.abort();
    for (const item of view?.pool || []) item.element?.remove();
    view = null;
  }
  booth.refill = (blocked, active, refresh) => {
    const result = results(document), url = new URL(location.href);
    if (view && (view.grid !== result?.grid || view.href !== url.href)) reset();
    if (booth.isDetail(location)) return;
    if (!result) return;
    if (![...blocked].some(k => k.startsWith('booth:'))) {
      reset(); carry(url, []);
      return;
    }
    const {grid,pager} = result;
    const v = view ||= {grid, href:url.href, pool:[], next:nextPage(pager,url), loaded:0, incoming:carry(url)};
    const seen = new Set(v.incoming.keys());
    const outgoing = new Map([...v.incoming].filter(([,source]) => source > page(url)));
    const original = [...grid.querySelectorAll(':scope > li.item-card:not([data-asb-fill])')];
    if (!original.length) return reset();
    const hidden = key => blocked.has(key) && !active.has(key);
    let missing = 0, dissolving = 0;
    for (const card of original) {
      const item = product(card);
      if (!item) continue;
      if (v.incoming.has(item.id)) card.setAttribute('data-asb-hidden','true');
      if (v.incoming.has(item.id) || hidden(item.key)) missing++;
      else if (blocked.has(item.key) && active.has(item.key)) dissolving++;
      seen.add(item.id);
    }
    const selected = [];
    for (const item of v.pool) {
      // A moving search index sometimes repeats the last result on the next page.
      if (seen.has(item.id) && !hidden(item.key)) outgoing.set(item.id, page(item.url));
      if (missing && !hidden(item.key) && !seen.has(item.id)) {
        item.element ||= copyCard(item.card, item.url);
        item.element.dataset.asbFill = 'true';
        selected.push(item.element);
        outgoing.set(item.id, page(item.url));
        seen.add(item.id);
        missing--;
      } else item.element?.remove();
    }
    let after = original.at(-1);
    for (const el of selected) {
      if (after.nextElementSibling !== el) after.after(el);
      after = el;
    }
    if (!missing || !v.next) carry(url, [...outgoing]);
    // Fetch during the dust effect, but do not move any cards until it finishes.
    if ((missing || (dissolving && !v.loaded)) && v.next && !v.pending) load(v, refresh);
  };
})();
