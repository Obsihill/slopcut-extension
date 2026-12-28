/* Only generated rows are edited; existing site-owned links stay in place. */
globalThis.ASBDOM = {
  // Share a small queue between visible cards and the next few replacement candidates.
  sellerLookup(urlFor, parse) {
    const cache = new Map(), watched = new WeakMap(), queue = [];
    let observer, running = 0, denied = false, failures = 0;
    async function pump() {
      if (running >= 2 || !queue.length) return;
      const {url, resolve, needed} = queue.shift();
      running++;
      const controller = new AbortController(), timer = setTimeout(() => controller.abort(),8000);
      let seller = null;
      try {
        if (denied || !needed()) { cache.delete(url); return; }
        const response = await fetch(url,{credentials:'same-origin',redirect:'error',signal:controller.signal});
        if ([401,403,429,202].includes(response.status)) denied = true;
        if (!response.ok || denied || Number(response.headers?.get('content-length')) > 4000000) return;
        const text = await response.text();
        if (!text || text.length > 4000000) return;
        const template = document.createElement('template');
        template.innerHTML = text;
        seller = parse(template.content);
      } catch { /* Leave the original card intact on a failed lookup. */ }
      finally {
        if (seller) failures = 0;
        else if (cache.has(url) && ++failures >= 3) denied = true;
        clearTimeout(timer); running--; resolve(seller); pump();
      }
    }
    function lookup(url, needed) {
      if (!url || denied) return Promise.resolve(null);
      if (cache.has(url)) return cache.get(url);
      const promise = new Promise(resolve => queue.push({url,resolve,needed}));
      cache.set(url,promise);
      if (cache.size > 256) cache.delete(cache.keys().next().value);
      pump(); return promise;
    }
    function watch(card, known) {
      const url = known ? null : urlFor(card);
      const token = known ? ASB.key(known) : url;
      if (watched.get(card) === token) return;
      observer?.unobserve(card);
      watched.set(card,token);
      ASBDOM.sellerRow(card,known);
      if (!url || denied || typeof IntersectionObserver === 'undefined') return;
      observer ||= new IntersectionObserver(entries => {
        for (const {target,isIntersecting} of entries) if (isIntersecting) {
          const href = watched.get(target);
          observer.unobserve(target);
          if (!href?.startsWith('https://')) continue;
          const valid = () => target.isConnected && watched.get(target) === href && urlFor(target) === href;
          lookup(href,valid).then(item => { if (item && valid()) ASBDOM.sellerRow(target,item); });
        }
      },{rootMargin:'250px'});
      observer.observe(card);
    }
    return {watch, urlFor, lookup, available:() => !denied};
  },
  sellerRow(container, item) {
    let row = [...container.children].find(e => e.hasAttribute('data-asb-seller-row'));
    if (!item) { row?.remove(); return; }
    if (!row) {
      row = document.createElement('div'); row.className = 'asb-seller-row';
      row.setAttribute('data-asb-seller-row','');
      row.append(document.createElement('a')); container.append(row);
    }
    const a = row.querySelector('a'), href = ASB.sellerUrl(item);
    if (a.getAttribute('href') !== href) a.setAttribute('href',href);
    if (a.textContent !== item.name) a.textContent = item.name;
    return a;
  }
};
