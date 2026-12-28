(() => {
  'use strict';
  const adapter = globalThis.ASBAdapters?.find(a => a.matches(location));
  if (!adapter || globalThis.__asbLoaded) return;
  globalThis.__asbLoaded = true;
  let state = ASB.defaults(), timer, observer;
  const buttons = new Map(), empty = new Set();
  let blocked = empty, previous = empty;
  function update(value) {
    state = value;
    blocked = new Set(value.blocked.filter(item => item.site === adapter.site).map(ASB.key));
  }
  const activeSellers = new Set();
  const isEnabled = () => state.enabled && state.sitesEnabled[adapter.site] !== false;
  function sellerCards(key) {
    const cards = new Set();
    for (const a of document.querySelectorAll(adapter.selector)) {
      const item = adapter.publisher(a);
      if (item && ASB.key(item) === key) {
        const card = adapter.cardFor(a); if (card) cards.add(card);
      }
    }
    for (const {card, publisher} of adapter.extraCards?.(document) || []) if (ASB.key(publisher) === key) cards.add(card);
    return [...cards];
  }

  function scan() {
    clearTimeout(timer); timer = null;
    observer?.disconnect();
    try {
      adapter.discover?.(document);
      const hidden = new Set(), keep = new Set(), enabled = isEnabled();
      function visit(root) {
        for (const a of root.querySelectorAll(adapter.selector)) {
          const item = adapter.publisher(a); if (!item) continue;
          const key = ASB.key(item);
          if (blocked.has(key)) {
            if (enabled && !activeSellers.has(key)) {
              const card = adapter.cardFor(a);
              if (card) hidden.add(card);
            }
            continue;
          }
          keep.add(a);
          const existing = buttons.get(a);
          if (existing && existing.previousElementSibling !== a) {
            existing.remove(); buttons.delete(a);
          }
          attach(a,item);
        }
      }
      function attach(a,item) {
        if (buttons.has(a)) {
          const b = buttons.get(a);
          if (b.dataset.seller !== ASB.key(item)) {
            b.dataset.seller = ASB.key(item); b.textContent = '차단';
            b.title = `${item.name} 판매자 ${adapter.noun} 숨기기`;
            b.setAttribute('aria-label', `${item.name} 차단`);
          }
          adapter.prepare?.(a); return;
        }
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'asb-button'; b.textContent = '차단';
        b.dataset.seller = ASB.key(item);
        b.title = `${item.name} 판매자 ${adapter.noun} 숨기기`;
        b.setAttribute('aria-label', `${item.name} 차단`);
        b.addEventListener('click', async e => {
          e.preventDefault(); e.stopPropagation();
          const current = adapter.publisher(a); if (!current) return;
          const key = ASB.key(current); if (activeSellers.has(key)) return;
          const detail = adapter.isDetail(location) && !adapter.cardFor(a);
          const pageUrl = location.href;
          activeSellers.add(key);
          b.disabled = true;
          try {
            update(await ASB.request('block', {publisher:current}));
            const targets = detail ? [adapter.detailTarget?.(a) || a.closest('main,[role="main"]') || document.querySelector('main,[role="main"]')] : sellerCards(key);
            const valid = () => isEnabled() && location.href === pageUrl && blocked.has(key);
            let committed = false;
            const commit = () => {
              if (committed) return;
              committed = true; activeSellers.delete(key); scan();
              if (detail && valid()) {
                if (history.length > 1) history.back();
                else location.replace(adapter.home);
              }
            };
            // Animation failure must never undo a successful save or strand a card.
            try {
              if (valid() && globalThis.ASBEffects) await ASBEffects.dissolve(targets, commit, valid);
              else commit();
            } catch { commit(); }
          } catch (error) {
            b.textContent = '다시 시도';
            b.title = error.message || '저장하지 못했습니다.';
            b.setAttribute('aria-label', `${current.name} 차단 실패, 다시 시도`);
          } finally { activeSellers.delete(key); b.disabled = false; }
        });
        a.after(b); buttons.set(a,b); adapter.prepare?.(a);
      }
      visit(document);
      if (enabled) for (const {card,publisher:item} of adapter.extraCards?.(document) || []) {
        if (blocked.has(ASB.key(item)) && !activeSellers.has(ASB.key(item))) hidden.add(card);
      }
      const added = adapter.refill?.(enabled ? blocked : empty,activeSellers,schedule,hidden);
      for (const root of added || []) visit(root);
      for (const [a,b] of buttons) if (!keep.has(a) || !a.isConnected) {
        b.remove(); buttons.delete(a);
      }
      for (const el of previous) if (!hidden.has(el)) el.removeAttribute('data-asb-hidden');
      for (const el of hidden) if (el.dataset.asbHidden !== 'true') el.dataset.asbHidden = 'true';
      previous = hidden;
    } finally {
      observer?.observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['href','data-attributes','data-search-result-turbo-frame-src-value'],characterData:true});
    }
  }
  function schedule() { timer ??= setTimeout(scan,100); }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.state) { update(ASB.normalize(changes.state.newValue)); schedule(); }
  });
  ASB.read().then(value => {
    update(value); observer = new MutationObserver(schedule); scan();
    window.addEventListener('popstate',schedule);
    window.addEventListener('pageshow', () => {
      ASB.read().then(value => { update(value); scan(); }).catch(error => console.warn('[SlopCut]', error.message));
    });
  }).catch(error => console.warn('[SlopCut]', error.message));
})();
