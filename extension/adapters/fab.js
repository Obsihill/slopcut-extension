(() => {
  const cardCache = new WeakMap();
  function cardFor(a) {
    const cached = cardCache.get(a);
    if (cached?.contains(a) && cached.querySelector('.fabkit-Thumbnail-root')) return cached;
    for (let e = a.parentElement, depth = 0; e && depth < 7; e = e.parentElement,depth++) {
      if (e.matches('main,header,footer,nav') || e.querySelector('h1')) break;
      const links = new Set([...e.querySelectorAll('a[href*="/listings/"],a[href*="/bundles/"]')].map(a => a.getAttribute('href')));
      if (links.size > 1) break;
      if (links.size === 1 && e.querySelector('.fabkit-Thumbnail-root')) {
        const card = e.parentElement?.tagName === 'LI' ? e.parentElement : e;
        cardCache.set(a,card); return card;
      }
    }
    return null;
  }
  // Fab observes the empty cards at the end of the result grid. Let Fab append
  // its own next batch, without changing scroll position or cloning React cards.
  let view;
  function release() {
    clearTimeout(view?.timer);
    view?.trigger?.classList.remove('asb-fab-load');
    if (view) view.trigger = null;
  }
  function refill(blocked,_active,_refresh,hidden) {
    if (!blocked.size || this.isDetail(location) || !this.matches(location)) {
      release(); view = null; return;
    }
    const card = [...hidden].find(el => el.querySelector('.fabkit-Thumbnail-root'));
    if (!card) { release(); view = null; return; }
    const grid = card.parentElement;
    if (!grid) return;
    if (view?.grid !== grid || view.href !== location.href) { release(); view = null; }
    const cells = [...grid.children];
    const cards = cells.filter(el => el.querySelector('a[href*="/listings/"],a[href*="/bundles/"]'));
    if (!cards.length) return;
    const v = view ||= {grid,href:location.href,target:cards.length,loads:0,count:cards.length};
    if (cards.length > v.count && !v.trigger) v.target += cards.length - v.count;
    v.count = cards.length;
    const ids = new Set();
    let visible = 0;
    for (const el of cards) {
      if (hidden.has(el)) continue;
      const id = el.querySelector('a[href*="/listings/"],a[href*="/bundles/"]').getAttribute('href').split('?')[0];
      if (ids.has(id)) hidden.add(el);
      else { ids.add(id); visible++; }
    }
    const next = cards.at(-1).nextElementSibling;
    if (v.trigger && (next !== v.trigger || visible >= v.target)) release();
    if (visible >= v.target || !next || v.loads >= 5 || v.last === cards.length ||
        !next.matches('div,li') || next.textContent.trim() || next.querySelector('a,button,img,input') ||
        !next.firstElementChild || !grid.closest('main')) return;
    v.last = cards.length; v.loads++;
    v.trigger = next;
    next.classList.add('asb-fab-load');
    v.timer = setTimeout(release,8000);
  }
  (globalThis.ASBAdapters ||= []).push({
    site:'fab', label:'Fab', noun:'상품', home:'https://www.fab.com/',
    matches:loc => ['www.fab.com','fab.com'].includes(loc.hostname) && !/^\/(?:portal|library|wishlist|cart|checkout|account|publish)(?:\/|$)/i.test(loc.pathname),
    isDetail:loc => /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:listings|bundles)\/[^/]+\/?$/i.test(loc.pathname),
    selector:'a[href*="/sellers/"]',
    publisher(a) {
      if (a.closest('header,footer,nav,h2,h3') || a.classList.contains('fabkit-Blades-titleWrapper')) return null;
      if (!a.matches('.fabkit-Badge-root') && !cardFor(a)) return null;
      const id = ASB.sellerId('fab',a.getAttribute('href'));
      const name = a.textContent.replace(/\s+/g,' ').trim();
      return id && name ? {site:'fab',id,name} : null;
    },
    prepare(a) { a.classList.add('asb-fab-seller'); a.parentElement.classList.add('asb-fab-info'); },
    cardFor, refill
  });
})();
