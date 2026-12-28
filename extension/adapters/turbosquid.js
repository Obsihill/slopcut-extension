(() => {
  const cardSelector = '[data-monitor="srp-result-item"]';
  function previewUrl(card) {
    const path = card.querySelector('[data-search-result-turbo-frame-src-value]')?.getAttribute('data-search-result-turbo-frame-src-value');
    if (!path) return null;
    try {
      const u = new URL(path,location.origin);
      if (u.origin !== location.origin || !/^\/3d-models\/\d+\/previews$/.test(u.pathname) || u.username || u.password) return null;
      if ([...u.searchParams].some(([k,v]) => !['frame_id','panel_id'].includes(k) || !/^(?:product-previews-)?\d+$/.test(v))) return null;
      return u.href;
    } catch { return null; }
  }
  const lookup = ASBDOM.sellerLookup(previewUrl,root => {
    const a = root.querySelector('a[data-click-event-label-of-event-value="contributorName"][href*="/Search/Artists/"]');
    const id = a && ASB.sellerId('turbosquid',a.getAttribute('href')), name = a?.textContent.trim();
    return id && name ? {site:'turbosquid',id,name} : null;
  });
  (globalThis.ASBAdapters ||= []).push({
    site:'turbosquid', label:'TurboSquid', noun:'상품', home:'https://www.turbosquid.com/3d-models',
    matches:loc => ['www.turbosquid.com','turbosquid.com'].includes(loc.hostname) && !/^\/(?:Login|cart|checkout|Download|account|PublishYourStuff|help)(?:\/|$)/i.test(loc.pathname),
    isDetail:loc => /^\/3d-models\/[^/]+-\d+\/?$/i.test(loc.pathname),
    selector:'a[data-testid="artist-search-link"], a[data-click-event-label-of-event-value="contributorName"][href*="/Search/Artists/"], [data-asb-seller-row] > a',
    publisher(a) {
      if (a.closest('header,footer,nav')) return null;
      const id = ASB.sellerId('turbosquid',a.getAttribute('href')), name = a.textContent.replace(/\s+/g,' ').trim();
      return id && name ? {site:'turbosquid',id,name} : null;
    },
    lookup,
    discover(doc) {
      for (const card of doc.querySelectorAll(cardSelector+':not([data-asb-fill])')) lookup.watch(card,null);
    },
    prepare(a) { a.parentElement.classList.add('asb-publisher-row'); },
    cardFor:a => a.closest(cardSelector) || a.closest('turbo-frame[id^="product-previews-"]'),
    detailTarget:a => a.closest('[class*="smallDesk:grid-rows-"]')
  });
})();
