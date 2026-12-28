const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),ext=path.join(root,'extension');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));const m=read(path.join(ext,'manifest.json'));
assert.equal(m.name,'__MSG_extensionName__');assert.equal(m.default_locale,'en');assert.deepEqual(m.permissions,['storage']);assert.equal(m.version,read(path.join(root,'package.json')).version);
const catalog=lang=>read(path.join(ext,'_locales',lang,'messages.json'));
const english=catalog('en');
for(const lang of ['ko','en','ja']){
  const l=catalog(lang);
  assert.deepEqual(Object.keys(l).sort(),Object.keys(english).sort());
  for(const [key,entry] of Object.entries(l)){
    assert(entry.message.trim(),lang+' '+key);
    const tokens=s=>(s.match(/\{\d+\}/g)||[]).sort();
    assert.deepEqual(tokens(entry.message),tokens(english[key].message),lang+' '+key);
  }
  assert.equal(l.language.message,lang);
  assert(l.extensionDescription.message.length<=132);
  assert.equal(l.extensionName.message,lang==='ko'?'딸깍컷':'SlopCut');
}
for(const [,key] of fs.readFileSync(path.join(ext,'options.html'),'utf8').matchAll(/data-(?:i18n|aria|placeholder)="([^"]+)"/g))assert(english[key],key);
const refs=[m.background.service_worker,m.options_page,...Object.values(m.icons),...Object.values(m.action.default_icon),...m.content_scripts.flatMap(c=>[...c.js,...c.css])];for(const p of refs)assert(fs.existsSync(path.join(ext,p)),p);
for(const f of fs.readdirSync(path.join(root,'docs/store/screenshots')).filter(f=>f.endsWith('.png'))){const b=fs.readFileSync(path.join(root,'docs/store/screenshots',f));assert.equal(b.readUInt32BE(16),1280);assert.equal(b.readUInt32BE(20),800);}
assert.equal(fs.readdirSync(path.join(root,'docs/store/screenshots')).filter(f=>f.endsWith('.png')).length,5);
const logo=fs.readFileSync(path.join(root,'docs/store/icons/logo-300.png'));assert.equal(logo.readUInt32BE(16),300);assert.equal(logo.readUInt32BE(20),300);
for(const f of ['privacy.html','privacy.md','privacy.en.md','privacy.ja.md'])assert(fs.statSync(path.join(root,'docs',f)).size>500);
for(const [lang,title,keywords] of [
  ['ko-KR','상세 설명','검색어 — 7개, 21단어 이내'],
  ['en-US','Detailed description','Search terms — seven terms'],
  ['ja-JP','詳細説明','検索キーワード']
]){
  const text=fs.readFileSync(path.join(root,'docs/store',lang+'.txt'),'utf8').replace(/\r/g,'');
  const [detail,terms]=text.split(title+'\n')[1].split(keywords+'\n').map(s=>s.trim());
  assert(detail.length>=250&&detail.length<=10000);
  assert(terms.split('\n').length<=7 && terms.split('\n').every(t=>t.length<=30));
  assert(terms.split(/\s+/).length<=21);
  assert(text.includes(catalog(lang.slice(0,2)).extensionDescription.message));
}
for(const name of ['management','dark']){
  const b=fs.readFileSync(path.join(root,'docs/store/ja',name+'.png'));
  assert.deepEqual([b.readUInt32BE(16),b.readUInt32BE(20)],[1280,800]);
}
console.log('Release metadata, permissions, runtime files, policies, seven 1280x800 screenshots and 300x300 logo verified.');
