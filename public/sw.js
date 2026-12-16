const V='entregas-p46';
const FILES=['./manifest.json','./icon-192.png','./icon-512.png','./icon-maskable-512.png','./icon-monochrome-512.png','./apple-touch-icon.png','./favicon-48.png','./fonts/inter-latin-wght-normal.woff2','./fonts/inter-latin-ext-wght-normal.woff2','./app.css','./desk.css','./js/tema.js','./js/base.js','./js/dados.js','./js/telas.js','./js/form.js','./js/config.js','./js/desktop.js','./js/analises.js','./js/relatorios.js','./js/sw-registro.js','./lib/calc.js','./lib/jspdf.umd.min.js','./lib/xlsx.full.min.js'];
// só guarda respostas que realmente vieram deste site (nunca a tela de login do Access)
const boa=r=>r&&r.ok&&new URL(r.url).origin===location.origin&&!/cloudflareaccess\.com/.test(r.url);
const clean=r=>r.redirected?new Response(r.body,{status:r.status,statusText:r.statusText,headers:r.headers}):r;
self.addEventListener('install',e=>{
  e.waitUntil(caches.open(V).then(c=>Promise.all(FILES.map(f=>fetch(f,{cache:'reload',credentials:'include'}).then(r=>{if(boa(r))return c.put(f,clean(r))}).catch(()=>{})))).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',e=>{
  e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',e=>{
  const req=e.request,u=new URL(req.url);
  if(req.method!=='GET'||u.origin!==location.origin)return;
  if(u.pathname.startsWith('/api/')||u.pathname.startsWith('/cdn-cgi/'))return; // dados e login: sempre direto da rede
  if(req.mode==='navigate'){
    // rede primeiro (o Access precisa poder pedir login); sem rede, usa a cópia guardada
    e.respondWith(fetch(req).then(res=>{
      if(boa(res)&&!res.redirected){const c=res.clone();caches.open(V).then(x=>x.put('./',c))}
      return res;
    }).catch(()=>caches.match('./').then(r=>r||new Response('Sem conexão e sem cópia guardada. Abra o app uma vez com internet.',{status:503,headers:{'content-type':'text/plain; charset=utf-8'}}))));
    return;
  }
  if(u.pathname.endsWith('/lib/calc.js')||/\/(app|desk)\.css$/.test(u.pathname)||/\/js\/[^/]+\.js$/.test(u.pathname)){ // código do app e cálculo: rede primeiro (nunca fica diferente do servidor); sem rede, usa a cópia guardada
    e.respondWith(fetch(req).then(res=>{if(boa(res)){const c=clean(res.clone());caches.open(V).then(x=>x.put(req,c))}return res}).catch(()=>caches.match(req,{ignoreSearch:true})));
    return;
  }
  e.respondWith(caches.match(req,{ignoreSearch:true}).then(r=>r||fetch(req).then(res=>{
    if(boa(res)){const c=clean(res.clone());caches.open(V).then(x=>x.put(req,c))}
    return res;
  })));
});
