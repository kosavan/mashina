import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
const html=readFileSync('dist/index.html','utf8');
const entry=[...html.matchAll(/src="(\/assets\/[^\"]+\.js)"/g)][0]?.[1];
// Vite's assets directory contains public build output, including lazy chunks
// and local fonts. Index HTML alone only names the entry JS and CSS.
function assets(directory, prefix='/assets') {
  return readdirSync(directory,{withFileTypes:true}).flatMap(item=>
    item.isDirectory() ? assets(join(directory,item.name),`${prefix}/${item.name}`)
      : [`${prefix}/${item.name}`]);
}
const paths = assets('dist/assets').sort();
// Keep the app ID, launch URL, scope and icons identical across languages.
const manifest=JSON.parse(readFileSync(new URL('../public/manifest.webmanifest', import.meta.url),'utf8'));
const catalogs=new URL('../src/locales/',import.meta.url);
const reminder='Есть напоминание об обслуживании. Откройте свой гараж.';
const reminders={ru:reminder};
for (const file of readdirSync(catalogs).filter(name=>/^[a-z]{2}\.json$/.test(name)).sort()) {
  const lang=file.slice(0,2);
  const strings=JSON.parse(readFileSync(new URL(file,catalogs),'utf8'));
  const name=strings[manifest.name], description=strings[manifest.description];
  if(!name || !description || !strings[reminder])throw new Error(`Incomplete PWA translations for ${lang}`);
  const path=`/manifest.${lang}.webmanifest`;
  writeFileSync('dist'+path,JSON.stringify({...manifest,name,description,lang,dir:lang==='ar'?'rtl':'ltr'}));
  paths.push(path);
  reminders[lang]=strings[reminder];
}
for (const family of ['Onest', 'Unbounded']) paths.push('/fonts/' + family + '.woff2');
const size=entry?gzipSync(readFileSync('dist'+entry)).length:0;
if(size>180*1024)throw new Error(`Entry JS exceeds 180KB gzip: ${size}`);
const hash=createHash('sha256').update(html);
for(const path of paths)hash.update(path).update(readFileSync('dist'+path));
let worker=readFileSync('public/sw.js','utf8').replace('/* LOCALIZED_REMINDERS */ {}',JSON.stringify(reminders));
hash.update(worker).update(JSON.stringify(manifest));
worker=worker.replace("'mashina-dev'",`'mashina-${hash.digest('hex').slice(0,12)}'`);
worker=worker.replace("'/index.html',",`'/index.html',${paths.map(p=>JSON.stringify(p)).join(',')},`);
writeFileSync('dist/sw.js',worker);
console.log(`App shell precached. Entry gzip: ${(size/1024).toFixed(1)} KB / 180 KB budget.`);
