
'use strict';

/*
 * MEU CONTROLE FINANCEIRO
 * Service Worker v12.0
 *
 * Aplicativo independente do Supabase.
 *
 * Recursos:
 * - Funcionamento offline.
 * - Atualização automática do aplicativo.
 * - Cache versionado.
 * - Limpeza de caches antigos.
 * - Cache dos ícones.
 * - Compatibilidade com GitHub Pages.
 * - Suporte a arquivos com parâmetros de versão.
 */

const CACHE_NAME = 'mcf-offline-v12-0';

const APP_FILES = [
  './',
  './index.html',
  './app.js',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

const APP_URLS = APP_FILES.map(
  path => new URL(path, self.registration.scope).href
);

const INDEX_URL = new URL(
  './index.html',
  self.registration.scope
).href;

/* INSTALAÇÃO */

self.addEventListener('install', event => {

  event.waitUntil(

    caches.open(CACHE_NAME)

      .then(cache => cache.addAll(APP_URLS))

      .then(() => self.skipWaiting())

  );

});

/* ATIVAÇÃO E LIMPEZA DOS CACHES ANTIGOS */

self.addEventListener('activate', event => {

  event.waitUntil(

    caches.keys()

      .then(keys => Promise.all(

        keys

          .filter(name =>
            name.startsWith('mcf-offline-') &&
            name !== CACHE_NAME
          )

          .map(name => caches.delete(name))

      ))

      .then(() => self.clients.claim())

  );

});

/* IDENTIFICAÇÃO DOS ARQUIVOS DO APLICATIVO */

function isAppFile(url) {

  return APP_URLS.some(asset => {

    return new URL(asset).pathname === url.pathname;

  });

}

/* CONSULTA AO CACHE */

async function getCached(request, fallbackUrl = null) {

  const cache = await caches.open(CACHE_NAME);

  const cached = await cache.match(request, {
    ignoreSearch: true
  });

  if (cached) return cached;

  if (fallbackUrl) {

    const fallback = await cache.match(fallbackUrl);

    if (fallback) return fallback;

  }

  return null;

}

/* REQUISIÇÕES */

self.addEventListener('fetch', event => {

  const request = event.request;

  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  /*
   * Não interceptar serviços externos.
   * O aplicativo não depende de serviços externos.
   */

  if (url.origin !== self.location.origin) return;

  /*
   * ARQUIVOS PRINCIPAIS
   *
   * Rede primeiro.
   * Cache como alternativa offline.
   */

  if (
    request.mode === 'navigate' ||
    isAppFile(url)
  ) {

    event.respondWith(

      (async () => {

        const cacheKey = request.mode === 'navigate'
          ? INDEX_URL
          : APP_URLS.find(asset =>
              new URL(asset).pathname === url.pathname
            );

        try {

          const response = await fetch(request, {
            cache: 'no-store'
          });

          if (response && response.ok) {

            const cache = await caches.open(CACHE_NAME);

            await cache.put(
              cacheKey,
              response.clone()
            );

          }

          if (response) return response;

          throw new Error('Resposta de rede inválida.');

        } catch (error) {

          const cached = await getCached(
            cacheKey,
            request.mode === 'navigate'
              ? INDEX_URL
              : null
          );

          if (cached) return cached;

          return new Response(
            'Aplicativo indisponível offline. Abra o aplicativo conectado à internet pelo menos uma vez.',
            {
              status: 503,
              headers: {
                'Content-Type': 'text/plain; charset=utf-8'
              }
            }
          );

        }

      })()

    );

    return;

  }

  /*
   * OUTROS ARQUIVOS DO MESMO DOMÍNIO
   *
   * Cache primeiro.
   * Rede como alternativa.
   * Armazena respostas válidas para uso posterior.
   */

  event.respondWith(

    (async () => {

      const cached = await caches.match(request);

      if (cached) return cached;

      try {

        const response = await fetch(request);

        if (response && response.ok) {

          const cache = await caches.open(CACHE_NAME);

          await cache.put(
            request,
            response.clone()
          );

        }

        return response;

      } catch (error) {

        return Response.error();

      }

    })()

  );

});
