const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {JSDOM} = require('jsdom');
const root = path.resolve(__dirname, '../extension');
const source = name => fs.readFileSync(path.join(root,name),'utf8');
const copy = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
const settle = () => new Promise(resolve => setTimeout(resolve,200));
const markets = require('./marketplace-fixtures.cjs');
class VisibleObserver {
  constructor(callback){this.callback=callback;}
  observe(target){queueMicrotask(()=>this.callback([{target,isIntersecting:true}]));}
  unobserve(){}
}
const previewFetch=async url=>({ok:true,text:async()=>markets.preview(new URL(url).pathname.includes('/2/')?'other-seller':'sample-seller')});

test('three marketplace IDs are namespaced, canonical and reject off-site/profile injection',()=>{
  const {ASB}=environment({version:2,sitesEnabled:{booth:false},blocked:[{site:'booth',id:'keep',name:'Keep'}]});
  const cases=[['cgtrader','https://www.cgtrader.com/designers/Artist-3D','artist-3d'],['fab','https://www.fab.com/sellers/My%20Studio','my studio'],['turbosquid','https://www.turbosquid.com/Search/Artists/Studio_3D','studio_3d']];
  for(const [site,url,id] of cases){
    assert.equal(ASB.sellerId(site,url),id);assert.equal(ASB.sellerId(site,ASB.sellerUrl({site,id})),id);
    for(const value of [url.replace('https:','http:'),url.replace('.com/','.com.evil.test/'),'https://evil.test/'+id,'javascript:alert(1)','../seller','x%2Fy',url.replace('.com/','.com/private/')])assert.equal(ASB.sellerId(site,value),null,value);
    assert.equal(ASB.normalize({sitesEnabled:{booth:false}}).sitesEnabled[site],true);
  }
  assert.equal(ASB.normalize({sitesEnabled:{booth:false}}).sitesEnabled.booth,false);
  assert.equal(new Set(cases.map(([site])=>ASB.key({site,id:'same'}))).size,3);
});

for(const site of ['cgtrader','fab','turbosquid']) {
  test(`${site}: live DOM shape blocks all matching cells, preserves other sellers, appended and recycled cards`,async t=>{
    const e=environment(),html=`<main><h1>Results</h1><div id="results">${markets.card(site)}${markets.card(site,'other-seller',2)}${markets.card(site,'sample-seller',3)}</div></main>`;
    const dom=await e.tab(html,markets.urls[site],false,{IntersectionObserver:VisibleObserver,fetch:previewFetch});t.after(()=>dom.window.close());
    const d=dom.window.document;await settle();
    assert.equal(d.querySelectorAll('.asb-button').length,3);
    const b=d.querySelector('#card-1 .asb-button');assert.equal(b.previousElementSibling.tagName,'A');assert.equal(b.closest('a'),null);
    b.click();await settle();assert.equal(d.querySelectorAll('[data-asb-hidden]').length,2);assert.equal(d.querySelector('#card-2').dataset.asbHidden,undefined);
    assert.equal(e.stored().blocked[0].site,site);assert.equal(dom.backCount,0);assert.deepEqual(dom.navigations,[]);
    d.getElementById('results').insertAdjacentHTML('beforeend',markets.card(site,'sample-seller',4));await settle();await settle();
    assert.equal(d.getElementById('card-4').dataset.asbHidden,'true');
    await e.ASB.request('siteEnabled',{site,enabled:false});await settle();assert.equal(d.querySelectorAll('[data-asb-hidden]').length,0);
    await e.ASB.request('siteEnabled',{site,enabled:true});await settle();assert.equal(d.querySelectorAll('[data-asb-hidden]').length,3);
    await e.ASB.request('unblock',{site,id:'sample-seller'});await settle();assert.equal(d.querySelectorAll('[data-asb-hidden]').length,0);
    if(site==='cgtrader')d.getElementById('card-1').setAttribute('data-attributes',JSON.stringify({itemBrand:'replacement'}));
    if(site==='fab'){const a=d.querySelector('#card-1 a[href*="/sellers/"]');a.href='/sellers/replacement';a.textContent='replacement';}
    if(site==='turbosquid')d.querySelector('#card-1 [data-search-result-turbo-frame-src-value]').setAttribute('data-search-result-turbo-frame-src-value','/3d-models/2/previews?panel_id=2');
    await settle();await settle();
    const expected=site==='turbosquid'?'other-seller':'replacement';assert.equal(d.querySelector('#card-1 .asb-button').dataset.seller,`${site}:${expected}`);
  });
  test(`${site}: main seller returns after save; recommendations do not navigate`,async t=>{
    const e=environment(),dom=await e.tab(markets.detail(site),markets.details[site],false,{historyLength:2,IntersectionObserver:VisibleObserver,fetch:previewFetch});t.after(()=>dom.window.close());
    const d=dom.window.document;await settle();
    d.querySelector('#card-2 .asb-button').click();await settle();assert.equal(dom.backCount,0);assert.equal(d.querySelector('#card-2').dataset.asbHidden,'true');
    d.querySelector('main .asb-button').click();await settle();assert.equal(dom.backCount,1);assert.equal(e.stored().blocked.length,2);
  });
}

test('TurboSquid preview reads are same-origin, deduplicated, concurrent-bound and inert on failures',async t=>{
  let active=0,max=0,requests=[];
  const fetch=async(url,options)=>{
    requests.push(url);assert.equal(new URL(url).origin,'https://www.turbosquid.com');assert.equal(options.redirect,'error');
    active++;max=Math.max(max,active);await new Promise(r=>setTimeout(r,20));active--;
    if(url.includes('/3/'))throw new Error('network unavailable');
    return {ok:true,text:async()=>url.includes('/2/')?'<script>throw 1</script><a href="https://evil.test/Search/Artists/forged">forged</a>':markets.preview('sample-seller')};
  };
  const html=`<main>${markets.card('turbosquid','',1)}${markets.card('turbosquid','',2)}${markets.card('turbosquid','',3)}${markets.card('turbosquid','',4)}${markets.card('turbosquid','',5).replace('/3d-models/5/previews','https://evil.test/3d-models/5/previews')}${markets.card('turbosquid','',6).replaceAll('/6/','/1/').replaceAll('previews-6','previews-1').replaceAll('panel_id=6','panel_id=1')}</main>`;
  const dom=await environment().tab(html,markets.urls.turbosquid,false,{IntersectionObserver:VisibleObserver,fetch});t.after(()=>dom.window.close());await settle();
  assert.equal(max,2);assert.equal(requests.length,4);assert.equal(dom.window.document.querySelectorAll('.asb-button').length,3);
  dom.window.document.querySelector('main').append(dom.window.document.createElement('span'));await settle();assert.equal(requests.length,4);
});

test('management offers all five sites, validates additions, filters and preserves theme and legacy records',async t=>{
  const e=environment({blocked:[{id:'123',name:'Legacy'}]},'dark'),dom=await e.tab(source('options.html'),'https://extension.test/options.html',true);t.after(()=>dom.window.close());
  const d=dom.window.document;assert.equal(d.querySelector('#add-site').options.length,5);assert.equal(d.querySelector('#site-filter').options.length,6);
  for(const site of ['cgtrader','fab','turbosquid']){
    d.getElementById('add-site').value=site;d.getElementById('add-site').dispatchEvent(new dom.window.Event('change'));
    assert.ok(d.getElementById('publisher').placeholder.includes(site==='turbosquid'?'Artists':site==='fab'?'sellers':'designers'));
    d.getElementById('publisher').value=e.ASB.sellerUrl({site,id:'sample-seller'});d.getElementById('add').dispatchEvent(new dom.window.Event('submit',{cancelable:true}));await settle();
    d.getElementById('site-filter').value=site;d.getElementById('site-filter').dispatchEvent(new dom.window.Event('change'));assert.equal(d.querySelectorAll('#list li').length,1);assert.ok(d.getElementById('clear').textContent.includes(e.ASB.sites[site]));
  }
  assert.equal(e.stored().blocked.length,4);assert.equal(e.theme(),'dark');
});

// A shared, asynchronous chrome.storage + actual background.js across multiple DOM tabs.
function localeApi(locale) {
  const messages=JSON.parse(source(`_locales/${locale}/messages.json`));
  return {getMessage:key=>messages[key]?.message || ''};
}
function environment(initial, initialTheme, locale='ko') {
  let stored = copy(initial), uiTheme = initialTheme, failSave = false, messageHandler;
  const listeners = [], action = {addListener(){}};
  const runtime = {id:'test-extension',onMessage:{addListener(fn){messageHandler=fn;}},openOptionsPage:async()=>{}};
  const storage = {local:{
    async get(){await new Promise(r=>setTimeout(r,2));return {state:copy(stored),uiTheme};},
    async set(values){
      if(failSave)throw new Error('test storage write failed');
      const changes={};
      if(Object.hasOwn(values,'state')){const old=copy(stored);stored=copy(values.state);changes.state={oldValue:old,newValue:copy(stored)};}
      if(Object.hasOwn(values,'uiTheme')){const old=uiTheme;uiTheme=values.uiTheme;changes.uiTheme={oldValue:old,newValue:uiTheme};}
      for(const fn of listeners)fn(changes,'local');
    }
  },onChanged:{addListener(fn){listeners.push(fn);}}};
  const chrome = {runtime,storage,i18n:localeApi(locale),action:{onClicked:action}};
  const ctx = vm.createContext({chrome,URL,console,setTimeout,clearTimeout});
  ctx.importScripts = name => vm.runInContext(source(name),ctx);
  vm.runInContext(source('background.js'),ctx);
  runtime.sendMessage = message => new Promise(resolve=>messageHandler(copy(message),{id:runtime.id},value=>resolve(copy(value))));
  return {
    ASB:ctx.ASB, chrome, stored:()=>copy(stored), theme:()=>uiTheme, fail:()=>{failSave=true;},
    silentStore:value=>{stored=copy(value);},
    async tab(html,url,options=false,appearance={}) {
      const dom=new JSDOM(html,{url,runScripts:'outside-only'});
      dom.window.chrome=appearance.locale ? {...chrome,i18n:localeApi(appearance.locale)} : chrome;
      const media={matches:appearance.dark===true,addEventListener(_event,fn){this.listener=fn;}};
      dom.window.matchMedia=()=>media;
      dom.setBrowserDark=value=>{media.matches=value;media.listener?.({matches:value});};
      if(appearance.cached)dom.window.localStorage.setItem('slopblock.theme',appearance.cached);
      if(options) for(const file of ['theme.js','shared.js','options.js'])dom.window.eval(source(file));
      else {
        dom.navigations=[];dom.backCount=0;
        const location=Object.assign(new URL(url),{replace:target=>dom.navigations.push(target)});
        const context=vm.createContext({document:dom.window.document,window:dom.window,location,history:{length:appearance.historyLength ?? 1,back(){dom.backCount++;}},MutationObserver:dom.window.MutationObserver,DOMParser:dom.window.DOMParser,AbortController,IntersectionObserver:appearance.IntersectionObserver,fetch:appearance.fetch,chrome:dom.window.chrome,URL,console,setTimeout:dom.window.setTimeout.bind(dom.window),clearTimeout:dom.window.clearTimeout.bind(dom.window)});
        for(const file of JSON.parse(source('manifest.json')).content_scripts[0].js)vm.runInContext(source(file),context);
      }
      await settle();return dom;
    }
  };
}
const boothCard = (seller,id=1) => `<li class="item-card l-card"><div class="item-card__wrap" id="item_${id}"><a href="https://booth.pm/ko/items/${id}"><img alt="product"></a><div class="item-card__shop-info"><a class="item-card__shop-name-anchor nav" href="https://${seller}.booth.pm/"><div class="flex items-center"><img alt="${seller}"><div class="item-card__shop-name">${seller}</div></div></a></div></div></li>`;
const boothDetail = `<main><div class="flex"><a data-product-list="from market_show via market_item_detail to shop_index" href="https://n0m.booth.pm/"><img alt="NØM"><span>NØM</span></a><a href="https://n0m.booth.pm/cart">cart</a></div><h2 id="product-title">Overdose</h2><div id="description"><a href="https://mio3works.booth.pm/items/4013951">other product</a><a href="https://other.booth.pm/">other store in description</a></div><ul>${boothCard('n0m',2)}</ul></main>`;
const modernBoothCard = require('./booth-fixtures.cjs').card;

test('Japanese settings preserve names, localize validation, search, clearing and backup errors',async t=>{
  const e=environment(undefined,'dark','ja');
  const dom=await e.tab(source('options.html'),'https://extension.test/options.html',true);
  t.after(()=>dom.window.close());
  const w=dom.window, d=w.document, el=id=>d.getElementById(id);
  assert.equal(d.title,'SlopCut - ブロックリストの管理');
  assert.equal(el('theme').selectedOptions[0].textContent,'ダーク');
  assert.match(el('empty').textContent,/販売者/);
  el('add-site').value='booth';el('add-site').onchange();
  assert.match(el('publisher').placeholder,/ショップID/);
  el('publisher').value='https://invalid.test/';
  await el('add').onsubmit({preventDefault(){}});
  assert.match(el('message').textContent,/正しく入力/);
  el('publisher').value='sample-shop';el('name').value='月の店 {0} $&';
  await el('add').onsubmit({preventDefault(){}});
  assert.equal(el('count').textContent,'1件');
  assert.equal(d.querySelector('#list button').getAttribute('aria-label'),'月の店 {0} $& のブロックを解除');
  assert.match(d.querySelector('.meta').textContent,/に追加/);
  el('search').value='別の店';el('search').oninput();
  assert.match(el('empty').textContent,/一致/);
  el('search').value='';el('search').oninput();
  let prompt;w.confirm=text=>{prompt=text;return false;};el('clear').click();
  assert.match(prompt,/すべてのサイト.*1件/);
  Object.defineProperty(el('file'),'files',{value:[{size:1,text:async()=>'!'}]});
  await el('file').onchange();assert.match(el('message').textContent,/有効な.*JSON/);
  d.querySelector('#list button').click();await settle();
  assert.equal(e.stored().blocked.length,0);assert.match(el('message').textContent,/解除しました/);
  assert.equal(e.theme(),'dark');
});
test('Japanese seller buttons work on all five sites regardless of page language',async t=>{
  const e=environment(undefined,undefined,'ja');
  for(const site of Object.keys(e.ASB.sites)){
    const html=site==='unity'?'<article><a href="/packages/package/1">Asset</a><a href="/publishers/123">Studio</a></article>':
      site==='booth'?modernBoothCard('sample-shop'):markets.card(site);
    const url=site==='unity'?'https://assetstore.unity.com/search':site==='booth'?'https://booth.pm/ko/search/chair':markets.urls[site];
    const dom=await e.tab(html,url,false,{IntersectionObserver:VisibleObserver,fetch:previewFetch});t.after(()=>dom.window.close());
    const d=dom.window.document,button=d.querySelector('.asb-button');
    assert.equal(button?.textContent,'ブロック',site);
    assert.equal(button.lang,'ja');
    assert.match(button.title,/非表示/);
    assert.match(button.getAttribute('aria-label'),/をブロック/);
    button.click();await settle();assert.ok(d.querySelector('[data-asb-hidden]'),site);
  }
});


const listing = (cards,next) => '<div class="market-items"><ul>'+cards+'</ul><div class="pager">'+
  (next?'<a rel="next" href="'+next+'">Next</a>':'')+'</div></div>';
const listUrl = 'https://booth.pm/ko/search/avatar?sort=new';
const resultUrl = n => listUrl+'&page='+n;
const shown = d => [...d.querySelectorAll('li:not([data-asb-hidden]) .item-card__wrap')].map(c=>c.id);

const searchUrls = {unity:'https://assetstore.unity.com/ko-KR/search?q=chair',...markets.urls};

test('CGTrader JSON results use the public seller label and skip unavailable previews',async t=>{
  const e=environment({blocked:[{site:'cgtrader',id:'bad'}]});
  const item=i=>({attributes:{id:i,title:'Chair '+i,url:searchUrls.cgtrader.split('/search')[0]+'/3d-models/furniture/chair/chair-'+i}});
  const requests=[];
  const fetch=async url=>{
    requests.push(url);
    if(url.includes('/search?'))return {ok:true,text:async()=>JSON.stringify({listingPage:true,meta:{currentPage:'2',totalPages:3},data:[item(2),item(3),item(4)]})};
    return {ok:true,text:async()=>markets.seller('cgtrader',url.endsWith('2')?'bad':'fresh')};
  };
  const dom=await e.tab(resultsPage('cgtrader',markets.card('cgtrader','bad',1)),searchUrls.cgtrader,false,{fetch});
  t.after(()=>dom.window.close());
  await settle(); await settle();
  const d=dom.window.document;
  assert.equal(d.querySelector('[data-asb-fill] .asb-button')?.dataset.seller,'cgtrader:fresh');
  assert.equal(d.querySelector('[data-asb-fill] article a').textContent,'Chair 3');
  assert.equal(requests.length,3);
});

const resultCard = (site,id,seller) => site === 'unity'
  ? '<li><article><a href="/packages/package/'+id+'">Chair</a><a href="/publishers/'+seller+'">Publisher</a></article></li>'
  : markets.card(site,seller,id);
function resultsPage(site,cards,n=1) {
  if (site==='unity') return '<ul data-test="search-results-list">'+cards+'</ul><nav data-test="pagination"><button aria-current="page">'+n+'</button><button disabled>'+(n+1)+'</button></nav>';
  if (site==='cgtrader') return '<div class="search-page__results-grid">'+cards+'</div><div class="shared-pagination"><input class="shared-pagination__input" value="'+n+'"><button class="shared-pagination__arrow-btn"></button></div>';
  return '<div>'+cards+'</div><div class="pagination"><a href="/Search/3D-Models/chair/page/'+(n+1)+'">Next</a></div>';
}
for (const site of ['unity','cgtrader','turbosquid']) {
  test(site+': fills only hidden slots in order and reuses the same page after another block',async t=>{
    const ids=['','111','222','111','444','555','666'].map(x=>site==='unity'?x:'studio-'+x);
    const card=i=>resultCard(site,i,ids[i]);
    const requests=[], previews=[];
    const fetch=async (url,options)=>{
      assert.equal(options.redirect,'error');
      const preview=url.match(/3d-models\/(\d+)\/previews/);
      if(preview){previews.push(+preview[1]);return {ok:true,text:async()=>markets.preview(ids[preview[1]])};}
      requests.push(url);
      return {ok:true,text:async()=>resultsPage(site,card(2)+card(3)+card(4)+card(5)+card(6),2)};
    };
    const e=environment(),dom=await e.tab(resultsPage(site,card(1)+card(2)),searchUrls[site],false,{fetch,IntersectionObserver:VisibleObserver});
    t.after(()=>dom.window.close());
    const d=dom.window.document;await settle();
    assert.equal(requests.length,0);
    d.querySelector('.asb-button').click();
    for(let i=0;i<5 && !d.querySelector('[data-asb-fill]');i++)await settle();
    const fills=()=>[...d.querySelectorAll('[data-asb-fill] .asb-button')].map(b=>b.dataset.seller);
    assert.deepEqual(fills(),[site+':'+ids[4]]);
    assert.deepEqual(requests,[searchUrls[site]+({unity:'&firstResult=2',cgtrader:'&page=2',turbosquid:'/page/2'})[site]]);
    if(site==='turbosquid')assert.deepEqual(previews,[1,2,3,4]);
    const hidden=d.querySelector('[data-asb-hidden]');
    const mutations=new dom.window.MutationObserver(()=>{});
    mutations.observe(hidden,{attributeFilter:['data-asb-hidden']});
    d.querySelector('[data-asb-fill] .asb-button').click();await settle();await settle();
    assert.deepEqual(fills(),[site+':'+ids[5]]);
    assert.equal(requests.length,1);
    assert.equal(mutations.takeRecords().length,0);
    await e.ASB.request('siteEnabled',{site,enabled:false});await settle();
    assert.equal(d.querySelector('[data-asb-fill],[data-asb-hidden]'),null);
  });
}
test('Fab requests a native batch once and releases the placeholder on insertion',async t=>{
  const e=environment({blocked:[{site:'fab',id:'bad'}]});
  const html='<main><div id="grid">'+markets.card('fab','bad',1)+markets.card('fab','good',2)+'<div id="wait"><div></div></div></div></main>';
  const dom=await e.tab(html,searchUrls.fab);t.after(()=>dom.window.close());
  const d=dom.window.document, placeholder=d.querySelector('#wait');
  assert.ok(placeholder.matches('.asb-fab-load'));
  placeholder.insertAdjacentHTML('beforebegin',markets.card('fab','bad',3)+markets.card('fab','good',4));
  await settle();
  assert.equal(d.querySelectorAll('[data-asb-hidden]').length,2);
  assert.equal(d.querySelectorAll('#grid .asb-button').length,2);
  assert.equal(d.querySelector('.asb-fab-load'),null);
});
test('CGTrader missing brands are obtained only from validated product URLs and stop on rate limits',async t=>{
  const requests=[];
  const fetch=async url=>{
    requests.push(url);
    if(url.endsWith('chair-1'))return {ok:true,text:async()=>markets.seller('cgtrader','creator')};
    return {ok:false,status:429};
  };
  const html=Array.from({length:9},(_,i)=>markets.card('cgtrader','',i+1)).join('').replace('href="/3d-models/furniture/chair/chair-2','href="https://invalid.test/3d-models/furniture/chair/chair-2');
  const dom=await environment().tab(html,searchUrls.cgtrader,false,{fetch,IntersectionObserver:VisibleObserver});t.after(()=>dom.window.close());
  await settle();
  assert.equal(requests.length,2);
  assert.ok(requests.every(url=>url.startsWith('https://www.cgtrader.com/3d-models/')));
  assert.equal(dom.window.document.querySelector('.asb-button')?.dataset.seller,'cgtrader:creator');
});

test('BOOTH fills in order, skips duplicates and blocked shops, reuses cards, and restores originals', async t=>{
  const calls=[],e=environment();
  const pages=[listing(boothCard('bad',4)+boothCard('keep',2)+boothCard('fresh',5),resultUrl(3)),
    listing(boothCard('new',6)+boothCard('new',7))];
  const fetch=async(url,opts)=>{
    calls.push(url);assert.equal(opts.credentials,'same-origin');assert.equal(opts.redirect,'error');
    return {ok:true,text:async()=>pages[calls.length-1]};
  };
  const dom=await e.tab(listing(boothCard('bad',1)+boothCard('keep',2)+boothCard('bad',3),resultUrl(2)),listUrl,false,{fetch});
  t.after(()=>dom.window.close());
  const d=dom.window.document;
  assert.equal(calls.length,0);
  d.querySelector('.asb-button').click();await settle();await settle();
  assert.deepEqual(calls,[resultUrl(2),resultUrl(3)]);
  assert.deepEqual(shown(d),['item_2','item_5','item_6']);
  d.querySelector('#item_5 .asb-button').click();await settle();
  assert.deepEqual(shown(d),['item_2','item_6','item_7']);
  assert.equal(calls.length,2);
  await e.ASB.request('unblock',{site:'booth',id:'bad'});await settle();
  assert.deepEqual(shown(d),['item_1','item_2','item_3']);
  assert.equal(d.querySelector('[data-asb-fill]'),null);
});
test('BOOTH rejects other origins, changed searches, skipped pages and scriptable card content',async t=>{
  const calls=[],e=environment({blocked:[{site:'booth',id:'bad'}]});
  const fetch=async url=>{
    calls.push(url);
    return {ok:true,text:async()=>listing(boothCard('new',8).replace('<img alt="product">','<img src="https://external.test/a" onerror="bad()"><script>bad()</script><a href="javascript:bad()">x</a>'))};
  };
  for(const next of ['https://other.test/ko/search/avatar?sort=new&page=2','?sort=popular&page=2',resultUrl(3),null,resultUrl(2)]) {
    const dom=await e.tab(listing(boothCard('bad',1),next),listUrl,false,{fetch});t.after(()=>dom.window.close());
    const d=dom.window.document;
    if(next===resultUrl(2)) {
      assert.deepEqual(shown(d),['item_8']);
      assert.equal(d.querySelector('[data-asb-fill] :is(script,[onerror],[href^="javascript:"],[src])'),null);
    }
  }
  assert.deepEqual(calls,[resultUrl(2)]);
});
test('BOOTH ignores a delayed response after pause and never loops on network failure',async t=>{
  let resolve,calls=0;
  const e=environment({blocked:[{site:'booth',id:'bad'}]});
  const fetch=async()=>{if(++calls>1)throw Error('offline');return new Promise(r=>resolve=r);};
  const dom=await e.tab(listing(boothCard('bad',1),resultUrl(2)),listUrl,false,{fetch});t.after(()=>dom.window.close());
  await e.ASB.request('enabled',{enabled:false});await settle();
  resolve({ok:true,text:async()=>listing(boothCard('other',2))});await settle();
  assert.deepEqual(shown(dom.window.document),['item_1']);
  await e.ASB.request('enabled',{enabled:true});await settle();await settle();
  assert.deepEqual(shown(dom.window.document),[]);assert.equal(calls,2);
});

test('BOOTH React recommendations and legacy cards share blocks without navigating or selecting unrelated links',async t=>{
  const e=environment(),dom=await e.tab(`<main><div id="recommendations">${modernBoothCard('sample-shop',1)}${modernBoothCard('other-shop',2)}${modernBoothCard('sample-shop',3)}<div class="item-card-wrapper"><a href="https://accounts.booth.pm/">Account</a><a href="https://sample-shop.booth.pm/cart">Cart</a><a href="https://sample-shop.booth.pm/"><img alt="Avatar only"></a><a href="https://sample-shop.booth.pm.evil.test/">Lookalike</a></div></div><ul>${boothCard('sample-shop',4)}</ul><div id="description"><a href="https://unrelated.booth.pm/">Description shop</a></div></main>`,'https://booth.pm/ko');t.after(()=>dom.window.close());
  const d=dom.window.document;
  assert.equal(d.querySelectorAll('.asb-button').length,4);
  const button=d.querySelector('#modern-1 .asb-button');assert.ok(button);assert.equal(button.previousElementSibling.tagName,'A');assert.equal(button.closest('a'),null);
  assert.equal(d.querySelector('#description .asb-button'),null);
  button.click();await settle();assert.equal(d.querySelectorAll('[data-asb-hidden]').length,3);assert.equal(d.getElementById('modern-1').dataset.asbHidden,'true');assert.equal(d.getElementById('modern-2').dataset.asbHidden,undefined);assert.equal(dom.backCount,0);assert.deepEqual(dom.navigations,[]);
  d.getElementById('recommendations').insertAdjacentHTML('beforeend',modernBoothCard('sample-shop',5));await settle();assert.equal(d.getElementById('modern-5').dataset.asbHidden,'true');
  await e.ASB.request('unblock',{site:'booth',id:'sample-shop'});await settle();assert.equal(d.querySelectorAll('[data-asb-hidden]').length,0);assert.equal(d.querySelectorAll('.asb-button').length,5);
});

test('BOOTH React recommendation on a detail page hides its card without triggering back navigation',async t=>{
  const e=environment(),dom=await e.tab(`<main><a data-product-list="to shop_index" href="https://main-shop.booth.pm/">Main shop</a><h2>Product</h2><div>${modernBoothCard('other-shop',1)}</div></main>`,'https://booth.pm/ko/items/123',false,{historyLength:2});t.after(()=>dom.window.close());
  dom.window.document.querySelector('#modern-1 .asb-button').click();await settle();
  assert.equal(dom.backCount,0);assert.equal(dom.window.document.getElementById('modern-1').dataset.asbHidden,'true');assert.equal(dom.window.document.querySelector('main').hasAttribute('data-asb-hidden'),false);
});
const unityCard = id => `<li><article data-test="search-results-product-card-10"><a href="/packages/package/10"><img></a><div class="h-5"><a data-test="product-card-publisher" href="/publishers/${id}">Unity Seller</a></div></article></li>`;

test('v1 migration preserves Unity blocks and global pause; v2 namespaces identical IDs',()=>{
  const {ASB}=environment();
  const old=ASB.normalize({version:1,enabled:false,blocked:[{id:'000123',name:'Original',addedAt:10}]});
  assert.equal(old.enabled,false);assert.equal(old.blocked[0].site,'unity');assert.equal(old.blocked[0].id,'123');
  const data=ASB.normalize({blocked:[...old.blocked,{site:'booth',id:'123',name:'Other'}]});
  assert.equal(data.blocked.length,2);assert.equal(ASB.key(data.blocked[0]),'unity:123');assert.equal(ASB.key(data.blocked[1]),'booth:123');
});
test('seller URL parsing rejects lookalikes, accounts, invalid schemes and missing subdomains',()=>{
  const {ASB}=environment();
  assert.equal(ASB.boothId('https://N0M.booth.pm/items/12'),'n0m');
  assert.equal(ASB.boothId('n0m.booth.pm'),'n0m');assert.equal(ASB.boothId('n0m'),'n0m');
  for(const input of ['https://booth.pm/ko/items/10','https://accounts.booth.pm/','https://x.booth.pm.evil.test/','http://n0m.booth.pm/','https://a.b.booth.pm/','javascript:alert(1)','https://u:p@n0m.booth.pm/'])assert.equal(ASB.boothId(input),null,input);
});
test('background serializes writes from tabs, de-duplicates, separates unblocks and filtered clearing',async()=>{
  const e=environment({blocked:[{id:'123',name:'legacy'}]});
  await Promise.all([e.ASB.request('block',{publisher:{site:'booth',id:'123'}}),e.ASB.request('block',{publisher:{site:'booth',id:'n0m'}}),e.ASB.request('block',{publisher:{site:'booth',id:'n0m'}})]);
  assert.equal(e.stored().blocked.length,3);
  await e.ASB.request('unblock',{site:'booth',id:'123'});assert.equal(e.stored().blocked.length,2);assert.ok(e.stored().blocked.some(x=>x.site==='unity'));
  await e.ASB.request('clear',{site:'booth'});assert.equal(e.stored().blocked.length,1);
  const before=e.stored();await assert.rejects(()=>e.ASB.request('import',{entries:[{site:'booth',id:'new'},{site:'invalid',id:'x'}]}));assert.deepEqual(e.stored(),before);
});
test('BOOTH adds adjacent buttons, hides complete card cells, keeps other sellers and reacts to appended items',async t=>{
  const e=environment(),dom=await e.tab(`<ul id="results">${boothCard('n0m',1)}${boothCard('other',2)}</ul>`,'https://booth.pm/ko/search/VRChat');t.after(()=>dom.window.close());
  const d=dom.window.document;
  const b=d.querySelector('#item_1 .asb-button');assert.equal(b.previousElementSibling.tagName,'A');assert.equal(b.closest('a'),null);
  b.click();await settle();assert.equal(d.querySelector('#item_1').parentElement.dataset.asbHidden,'true');assert.equal(d.querySelector('#item_2').parentElement.dataset.asbHidden,undefined);
  d.getElementById('results').insertAdjacentHTML('beforeend',boothCard('n0m',3));await settle();assert.equal(d.querySelector('#item_3').parentElement.dataset.asbHidden,'true');
  assert.equal(d.querySelectorAll('.asb-button').length,1);assert.equal(d.querySelector('#asb-panel'),null);assert.deepEqual(dom.navigations,[]);assert.equal(dom.backCount,0);
  await e.ASB.request('siteEnabled',{site:'booth',enabled:false});await settle();assert.equal(d.querySelectorAll('[data-asb-hidden]').length,0);
  assert.ok([...d.querySelectorAll('.asb-button')].every(b=>b.textContent==='차단'));
  await e.ASB.request('siteEnabled',{site:'booth',enabled:true});await settle();assert.equal(d.querySelectorAll('[data-asb-hidden]').length,2);
});
test('BOOTH detail blocks return immediately and other tabs hide cards without unblock controls',async t=>{
  const e=environment(),a=await e.tab(boothDetail,'https://booth.pm/ko/items/8674339',false,{historyLength:2}),b=await e.tab(boothDetail,'https://n0m.booth.pm/items/8674339');t.after(()=>{a.window.close();b.window.close();});
  for(const dom of [a,b]) {const d=dom.window.document;assert.equal(d.querySelectorAll('.asb-button').length,2);assert.equal(d.querySelectorAll('#description .asb-button').length,0);}
  a.window.document.querySelector('.asb-button').click();await settle();
  for(const dom of [a,b]) {const d=dom.window.document;assert.equal(d.querySelector('.asb-button'),null);assert.equal(d.querySelector('main').hasAttribute('data-asb-hidden'),false);assert.equal(d.querySelector('#asb-panel'),null);assert.equal(d.querySelectorAll('[data-asb-hidden]').length,1);}
  assert.equal(a.backCount,1);assert.equal(b.backCount,0);assert.deepEqual(b.navigations,[]);
});
test('BOOTH shop themes use hostname for product cards and root-relative seller links',async t=>{
  const e=environment({blocked:[{site:'booth',id:'n0m'}]}),dom=await e.tab('<nav><div class="home-link-container__nickname"><a href="/">NØM</a></div></nav><div class="item-list"><div class="item"><a href="/items/1"><img></a><h2>product</h2></div></div>','https://n0m.booth.pm/');t.after(()=>dom.window.close());
  assert.equal(dom.window.document.querySelectorAll('.asb-button').length,0);assert.equal(dom.window.document.querySelector('.item').dataset.asbHidden,'true');
});
test('transaction/account pages remain untouched',async t=>{
  const e=environment();
  for(const url of ['https://accounts.booth.pm/','https://manage.booth.pm/','https://booth.pm/carts','https://n0m.booth.pm/cart','https://n0m.booth.pm/conversations']){
    const dom=await e.tab(boothDetail,url);t.after(()=>dom.window.close());assert.equal(dom.window.document.querySelector('.asb-button,#asb-panel'),null,url);
  }
});
test('Unity regression: v1 blocks hide cards, preserve detail body, and site-specific identity',async t=>{
  const e=environment({blocked:[{id:'123'}]}),dom=await e.tab(`<main><h1>Detail</h1><div><a href="/publishers/123">Unity Seller</a></div><ul>${unityCard('123')}${unityCard('456')}</ul></main>`,'https://assetstore.unity.com/packages/package/1');t.after(()=>dom.window.close());
  const d=dom.window.document;assert.equal(d.querySelectorAll('.asb-button').length,1);assert.equal(d.querySelectorAll('[data-asb-hidden]').length,1);assert.equal(d.querySelector('main').hasAttribute('data-asb-hidden'),false);
  await e.ASB.request('unblock',{site:'unity',id:'123'});await settle();assert.equal(d.querySelectorAll('[data-asb-hidden]').length,0);
});
test('failed writes leave cards visible and report the error',async t=>{
  const e=environment(),dom=await e.tab(`<ul>${boothCard('n0m')}</ul>`,'https://booth.pm/ja/items');t.after(()=>dom.window.close());e.fail();
  dom.window.document.querySelector('.asb-button').click();await settle();assert.equal(dom.window.document.querySelectorAll('[data-asb-hidden]').length,0);assert.match(dom.window.document.querySelector('.asb-button').title,/test storage write failed/);assert.deepEqual(dom.navigations,[]);assert.equal(dom.window.document.querySelector('#asb-panel'),null);
});
test('detail opened directly falls back to the store home after saving, for both sites',async t=>{
  for(const [html,url,home] of [[boothDetail,'https://n0m.booth.pm/items/8674339','https://booth.pm/'],['<main><h1>Detail</h1><a href="/publishers/123">Seller</a></main>','https://assetstore.unity.com/packages/package/1','https://assetstore.unity.com/']]){
    const e=environment(),dom=await e.tab(html,url);t.after(()=>dom.window.close());dom.window.document.querySelector('.asb-button').click();await settle();
    assert.deepEqual(dom.navigations,[home]);assert.equal(e.stored().blocked.length,1);assert.equal(dom.window.document.querySelector('.asb-button,#asb-panel'),null);
  }
});
test('returning to a cached listing re-reads blocks before displaying products',async t=>{
  const e=environment(),dom=await e.tab(`<ul>${boothCard('n0m')}</ul>`,'https://booth.pm/ko/search/VRChat');t.after(()=>dom.window.close());
  e.silentStore({blocked:[{site:'booth',id:'n0m'}]});dom.window.dispatchEvent(new dom.window.Event('pageshow'));await settle();
  assert.equal(dom.window.document.querySelector('.item-card').dataset.asbHidden,'true');assert.equal(dom.window.document.querySelector('.asb-button,#asb-panel'),null);
});
test('management filters both sites, preserves same-ID sellers, and renders untrusted names as text',async t=>{
  const e=environment({blocked:[{id:'123',name:'Unity old'},{site:'booth',id:'123',name:'<img src=x onerror=alert(1)>'}]}),dom=await e.tab(source('options.html'),'https://extension.test/options.html',true);t.after(()=>dom.window.close());
  const w=dom.window,d=w.document;assert.equal(d.querySelectorAll('#list li').length,2);assert.equal(d.querySelectorAll('#list img').length,0);
  d.getElementById('site-filter').value='booth';d.getElementById('site-filter').dispatchEvent(new w.Event('change'));assert.equal(d.querySelectorAll('#list li').length,1);assert.equal(d.querySelector('#list a').href,'https://123.booth.pm/');
  d.querySelector('#list button').click();await settle();assert.equal(e.stored().blocked.length,1);assert.equal(e.stored().blocked[0].site,'unity');
  d.getElementById('add-site').value='booth';d.getElementById('publisher').value='https://n0m.booth.pm/';d.getElementById('add').dispatchEvent(new w.Event('submit',{cancelable:true}));await settle();assert.equal(e.stored().blocked.length,2);
});
test('theme defaults to the browser preference and tracks browser changes in system mode',async t=>{
  const e=environment(),dom=await e.tab(source('options.html'),'https://extension.test/options.html',true,{dark:true});t.after(()=>dom.window.close());
  const d=dom.window.document;
  assert.equal(d.documentElement.dataset.theme,'system');assert.equal(d.documentElement.dataset.colorMode,'dark');assert.equal(d.getElementById('theme').value,'system');
  dom.setBrowserDark(false);assert.equal(d.documentElement.dataset.colorMode,'light');assert.equal(d.documentElement.style.colorScheme,'light');
});
test('explicit theme persists, syncs pages, survives block writes, and overrides the browser',async t=>{
  const initial={version:1,enabled:false,blocked:[{id:'123',name:'Keep'}]},e=environment(initial);
  const a=await e.tab(source('options.html'),'https://extension.test/options.html',true,{dark:true}),b=await e.tab(source('options.html'),'https://extension.test/options.html',true,{dark:false});t.after(()=>{a.window.close();b.window.close();});
  const select=a.window.document.getElementById('theme');select.value='light';select.dispatchEvent(new a.window.Event('change'));await settle();
  assert.equal(e.theme(),'light');assert.deepEqual(e.stored(),initial);assert.equal(a.window.document.documentElement.dataset.colorMode,'light');assert.equal(b.window.document.getElementById('theme').value,'light');
  a.setBrowserDark(true);assert.equal(a.window.document.documentElement.dataset.colorMode,'light');
  await e.ASB.request('block',{publisher:{site:'booth',id:'n0m'}});assert.equal(e.theme(),'light');
  const reload=await e.tab(source('options.html'),'https://extension.test/options.html',true,{dark:true,cached:'dark'});t.after(()=>reload.window.close());assert.equal(reload.window.document.documentElement.dataset.colorMode,'light');
  await a.window.SlopCutTheme.set('system');assert.equal(a.window.document.documentElement.dataset.colorMode,'dark');assert.equal(b.window.document.documentElement.dataset.colorMode,'light');
});
test('failed theme save restores the selection and keeps the active theme',async t=>{
  const e=environment(undefined,'dark'),dom=await e.tab(source('options.html'),'https://extension.test/options.html',true);t.after(()=>dom.window.close());e.fail();
  const d=dom.window.document,select=d.getElementById('theme');select.value='light';select.dispatchEvent(new dom.window.Event('change'));await settle();
  assert.equal(d.documentElement.dataset.colorMode,'dark');assert.equal(select.value,'dark');assert.equal(select.disabled,false);assert.match(d.getElementById('message').textContent,/test storage write failed/);
});

test('renamed brand resolves Korean/English/Japanese metadata and titles without resetting stored blocks or theme',async t=>{
  const manifest=JSON.parse(source('manifest.json'));
  assert.equal(manifest.name,'__MSG_extensionName__');assert.equal(manifest.default_locale,'en');
  const initial={version:2,enabled:true,sitesEnabled:{unity:true,booth:true},blocked:[{site:'booth',id:'keep-shop',name:'Keep',addedAt:1}]};
  const e=environment(initial,'dark');
  for(const [locale,name] of [['ko','딸깍컷'],['en','SlopCut'],['ja','SlopCut']]) {
    const messages=JSON.parse(source(`_locales/${locale}/messages.json`));assert.equal(messages.extensionName.message,name);
    const dom=await e.tab(source('options.html'),'https://extension.test/options.html',true,{locale});t.after(()=>dom.window.close());
    assert.equal(dom.window.document.title,messages.optionsTitle.message);
    assert.equal(dom.window.document.documentElement.lang,locale);
    assert.equal(dom.window.document.querySelector('#list button').textContent,messages.unblock.message);
    assert.equal(dom.window.document.querySelector('#search').placeholder,messages.searchHint.message);
    if(locale!=='ko')assert.doesNotMatch(dom.window.document.body.textContent,/[가-힣]/);
    assert.equal(dom.window.document.getElementById('brand-title').textContent,messages.optionsTitle.message);
    assert.equal(dom.window.document.querySelectorAll('#list li').length,1);
    assert.equal(dom.window.document.documentElement.dataset.colorMode,'dark');
  }
  assert.deepEqual(e.stored(),initial);assert.equal(e.theme(),'dark');
});
