'use strict';
const $ = id => document.getElementById(id);
const {t,language} = ASB;
document.documentElement.lang = language;
document.title = t('optionsTitle');
for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
for (const el of document.querySelectorAll('[data-aria]')) el.setAttribute('aria-label',t(el.dataset.aria));
for (const el of document.querySelectorAll('[data-placeholder]')) el.placeholder = t(el.dataset.placeholder);
const dateFormat = new Intl.DateTimeFormat(language);
let state = ASB.defaults();
for (const [site,name] of Object.entries(ASB.sites)) {
  const label = document.createElement('label'), input = document.createElement('input'), count = document.createElement('span');
  input.type='checkbox'; input.id=`enabled-${site}`; count.id=`count-${site}`; count.className='muted';
  label.append(input,document.createTextNode(name+' '),count); $('site-controls').append(label);
  for (const id of ['add-site','site-filter']) {
    const option=document.createElement('option'); option.value=site; option.textContent=name; $(id).append(option);
  }
}
if (globalThis.SlopCutTheme) {
  SlopCutTheme.ready.then(() => { $('theme').value = SlopCutTheme.preference; });
  $('theme').onchange = async () => {
    const control = $('theme'); control.disabled = true;
    try {await SlopCutTheme.set(control.value); message(t('themeSaved'));}
    catch (error) {control.value = SlopCutTheme.preference; message(error.message, true);}
    finally {control.disabled = false;}
  };
}
function message(text, error = false) { $('message').textContent = text; $('message').classList.toggle('error', error); }
async function change(type, payload, success) {
  try { state = await ASB.request(type, payload); render(); message(success); return true; }
  catch (error) {message(error.message, true); return false;}
}
function render() {
  $('count').replaceChildren(document.createTextNode(String(state.blocked.length)), Object.assign(document.createElement('span'),{textContent:t('countUnit')}));
  $('enabled').checked = state.enabled;
  for (const site of Object.keys(ASB.sites)) {
    $(`enabled-${site}`).checked = state.sitesEnabled[site];
    $(`count-${site}`).textContent = t('siteCount',state.blocked.filter(e => e.site === site).length);
  }
  const q = $('search').value.trim().toLocaleLowerCase();
  const site = $('site-filter').value;
  const entries = state.blocked.filter(e => (!site || e.site === site) && `${e.name} ${e.id} ${ASB.sites[e.site]}`.toLocaleLowerCase().includes(q)).sort((a,b) => b.addedAt-a.addedAt);
  $('list').replaceChildren();
  $('empty').hidden = entries.length > 0;
  $('empty').textContent = t(q || site ? 'noMatches' : 'emptyList');
  for (const e of entries) {
    const li = document.createElement('li'), record = document.createElement('div');
    record.className='record';
    const link = document.createElement('a'); link.textContent=e.name; link.href=ASB.sellerUrl(e); link.target='_blank'; link.rel='noopener noreferrer';
    const meta = document.createElement('span'); meta.className='meta'; meta.textContent=`${ASB.sites[e.site]} · ${e.id} · ${t('dateAdded',dateFormat.format(new Date(e.addedAt)))}`;
    const remove = document.createElement('button'); remove.textContent=t('unblock'); remove.setAttribute('aria-label',t('unblockSeller',e.name));
    remove.onclick=()=>change('unblock',{site:e.site,id:e.id},t('unblocked',e.name));
    record.append(link,meta); li.append(record,remove); $('list').append(li);
  }
  $('clear').disabled = !state.blocked.some(e => !site || e.site === site);
  $('clear').textContent = site ? t('clearSite',ASB.sites[site]) : t('clearAll');
}
$('add').onsubmit = async e => {
  e.preventDefault(); const site = $('add-site').value, id = ASB.sellerId(site, $('publisher').value);
  if (!id) {message(t('invalidSeller'),true);return;}
  if (await change('block',{publisher:{site,id,name:$('name').value.trim()}},t('sellerAdded'))) {
    $('publisher').value=''; $('name').value='';
  }
};
$('add-site').onchange = () => { $('publisher').placeholder = ASB.placeholders[$('add-site').value]; };
$('enabled').onchange = async () => {await change('enabled',{enabled:$('enabled').checked},t('visibilityChanged')); render();};
$('search').oninput=render;
$('site-filter').onchange=render;
for (const site of Object.keys(ASB.sites)) $(`enabled-${site}`).onchange = async () => {await change('siteEnabled',{site,enabled:$(`enabled-${site}`).checked},t('siteChanged',ASB.sites[site]));render();};
$('clear').onclick = () => {
  const site=$('site-filter').value, count=state.blocked.filter(e=>!site||e.site===site).length;
  if(confirm(t('confirmClear',site ? ASB.sites[site] : t('allSites'),count))) change('clear',site?{site}:{},t('cleared'));
};
$('export').onclick=()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify({version:2,blocked:state.blocked},null,2)],{type:'application/json'}));
  const a=document.createElement('a'); a.href=url; a.download=`SlopCut-backup-${new Date().toISOString().slice(0,10)}.json`; a.click(); setTimeout(()=>URL.revokeObjectURL(url),3000); message(t('exported'));
};
$('import').onclick=()=>$('file').click();
$('file').onchange=async()=>{
  const f=$('file').files[0]; if(!f)return;
  try {
    if(f.size>2*1024*1024)throw new Error(t('backupTooLarge'));
    const data=JSON.parse(await f.text());
    if(!Array.isArray(data.blocked)||data.blocked.length>10000)throw new Error(t('invalidFile'));
    const entries=data.blocked.map(ASB.entry);
    await change('import',{entries},t('imported'));
  } catch(e) {message(e instanceof SyntaxError ? t('invalidFile') : e.message,true);} finally {$('file').value='';}
};
chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&changes.state){state=ASB.normalize(changes.state.newValue);render();}});
ASB.read().then(value=>{state=value;render();}).catch(e=>message(e.message,true));
