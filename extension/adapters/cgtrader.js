(() => {
  const metadata = new WeakMap();
  function brand(card) {
    const raw = card.getAttribute('data-attributes');
    const cached = metadata.get(card);
    if (cached && cached.raw === raw) return cached.value;
    let value = {};
    try {
      const data = JSON.parse(raw);
      const id = ASB.sellerId('cgtrader',data.itemBrand || data.authorUsername);
      value = {id:String(data.id || ''), seller:id ? {site:'cgtrader',id,name:id} : null};
    } catch { /* Ignore malformed attributes. */ }
    metadata.set(card,{raw,value});
    return value;
  }
  function detailUrl(card) {
    const path = card.querySelector('a[href*="/3d-models/"],a[href*="/3d-print-models/"]')?.getAttribute('href');
    if (!path) return null;
    try {
      const url = new URL(path,location.origin);
      if (url.origin !== location.origin || url.username || url.password ||
          !/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?3d-(?:models|print-models)\/[\w-]+\/[\w-]+\/[\w-]+\/?$/i.test(url.pathname)) return null;
      return url.origin + url.pathname;
    } catch { return null; }
  }
  // CGTrader can serve a JSON listing to fetch() even with a text/html MIME type.
  function listing(text, number) {
    const {data,meta,listingPage} = JSON.parse(text);
    if (!listingPage || !Array.isArray(data) || Number(meta?.currentPage) !== number) return null;
    const doc = document.createElement('template').content.ownerDocument;
    const cards = [];
    for (const {attributes:a} of data.slice(0,150)) {
      if (!a?.title || !a.url || a.primaryImage?.isAdultContent || !/^\d+$/.test(a.id)) continue;
      const card = doc.createElement('div'), body = doc.createElement('article');
      card.className = 'card-3d-model card-3d-model--medium';
      card.dataset.attributes = JSON.stringify({id:a.id,itemBrand:a.itemBrand || a.gaAttributes?.itemBrand || a.authorUsername});
      body.className = 'card-3d-model__article';
      const link = doc.createElement('a'), image = doc.createElement('img'), name = doc.createElement('div');
      link.setAttribute('href',a.url);
      image.setAttribute('src',a.primaryImage?.gridFallbackUrl || a.schemaImageUrl || '');
      image.alt = a.title;
      image.className = 'cgt-model-card__image';
      name.textContent = a.title;
      link.append(image,name); body.append(link); card.append(body);
      if (detailUrl(card)) cards.push(card);
    }
    return {cards,more:number < Number(meta.totalPages)};
  }
  const lookup = ASBDOM.sellerLookup(detailUrl,root => {
    const a = root.querySelector('a.seller-area__header-content-username[href],.seller-area a[href*="/designers/"],a[rel="author"][href*="/designers/"]');
    const id = a && ASB.sellerId('cgtrader',a.getAttribute('href'));
    return id ? {site:'cgtrader',id,name:a.textContent.trim() || id} : null;
  });
  (globalThis.ASBAdapters ||= []).push({
    site:'cgtrader', label:'CGTrader', noun:'상품', home:'https://www.cgtrader.com/3d-models',
    matches:loc => ['www.cgtrader.com','cgtrader.com'].includes(loc.hostname) && !/^\/(?:profile|account|cart|checkout|messages|admin|dashboard)(?:\/|$)/i.test(loc.pathname),
    isDetail:loc => /^\/3d-(?:models|print-models)\/[^/]+\/[^/]+\/[^/]+\/?$/.test(loc.pathname),
    selector:'.seller-area__header-content-username, [data-asb-seller-row] > a',
    publisher(a) {
      const id = ASB.sellerId('cgtrader',a.getAttribute('href'));
      const name = a.textContent.trim();
      return id && name ? {site:'cgtrader',id,name} : null;
    },
    brand, lookup, listing,
    discover(doc) {
      for (const card of doc.querySelectorAll('.card-3d-model[data-attributes]:not([data-asb-fill])')) {
        lookup.watch(card,brand(card).seller);
      }
    },
    prepare(a) { if (!a.closest('[data-asb-seller-row]')) a.parentElement.classList.add('asb-publisher-row'); },
    cardFor:a => a.closest('.card-3d-model'),
    detailTarget:a => a.closest('.item-page__body')
  });
})();
