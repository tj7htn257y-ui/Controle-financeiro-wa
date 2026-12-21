'use strict';

/* Meu Controle Financeiro — Service Worker v15.11
   Cache dos arquivos do app; não intercepta chamadas externas ao Supabase. */

const CACHE_NAME = 'mcf-offline-v15-11';
const SCOPE_URL = new URL(self.registration.scope);
const SCOPE_PATH = SCOPE_URL.pathname;
const CORE_FILES = ['./index.html','./app.js','./manifest.json'];
const OPTIONAL_FILES = ['./icon-192.png','./icon-512.png','./privacidade.html','./excluir-conta.html'];
const CORE_URLS = CORE_FILES.map(path=>new URL(path,SCOPE_URL).href);
const INDEX_URL = new URL('./index.html',SCOPE_URL).href;
const APP_PATHS = new Set([...CORE_FILES,...OPTIONAL_FILES].map(path=>new URL(path,SCOPE_URL).pathname));

self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE_NAME);
    await cache.addAll(CORE_URLS);
    for(const path of OPTIONAL_FILES){
      const url=new URL(path,SCOPE_URL).href;
      try{
        const response=await fetch(url,{cache:'no-store'});
        if(response.ok&&response.type!=='opaque')await cache.put(url,response);
      }catch(_){console.warn('[MCF] Ícone opcional indisponível:',path);}
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const names=await caches.keys();
    await Promise.all(names.filter(name=>name.startsWith('mcf-offline-')&&name!==CACHE_NAME).map(name=>caches.delete(name)));
    await self.clients.claim();
    console.info('[MCF] Service Worker v15.11 ativado.');
  })());
});

function getAppPath(requestUrl){
  const url=new URL(requestUrl);
  if(url.origin!==SCOPE_URL.origin||!url.pathname.startsWith(SCOPE_PATH)||!APP_PATHS.has(url.pathname))return null;
  return url.pathname;
}
async function cacheResponse(url,response){
  if(!response||!response.ok||response.type==='opaque')return;
  try{const cache=await caches.open(CACHE_NAME);await cache.put(url,response.clone());}
  catch(e){console.warn('[MCF] Falha ao atualizar cache:',e);}
}
async function offlineFallback(appPath,isNavigation){
  const cache=await caches.open(CACHE_NAME);
  if(appPath){const cached=await cache.match(new URL(appPath,SCOPE_URL).href);if(cached)return cached;}
  if(isNavigation){const home=await cache.match(INDEX_URL);if(home)return home;}
  return new Response('Meu Controle Financeiro indisponível. Conecte-se à internet e abra o aplicativo novamente.',{
    status:503,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}
  });
}
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET')return;
  const url=new URL(request.url);
  /* Chamadas ao Supabase e ao CDN passam direto, sem cache do Service Worker. */
  if(url.origin!==self.location.origin)return;
  const isNavigation=request.mode==='navigate';
  if(isNavigation&&!url.pathname.startsWith(SCOPE_PATH))return;
  const appPath=getAppPath(request.url);
  if(!isNavigation&&!appPath)return;
  event.respondWith((async()=>{
    try{
      const response=await fetch(request,{cache:'no-store'});
      if(response&&response.ok){
        const cacheUrl=isNavigation?INDEX_URL:new URL(appPath,SCOPE_URL).href;
        await cacheResponse(cacheUrl,response);
        return response;
      }
      return offlineFallback(appPath,isNavigation);
    }catch(_){return offlineFallback(appPath,isNavigation);}
  })());
});
