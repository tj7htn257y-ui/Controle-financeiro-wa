
'use strict';

/*
 * MEU CONTROLE FINANCEIRO
 * Service Worker v12.0
 *
 * Aplicativo local independente do Supabase.
 *
 * Estratégia:
 * - Rede primeiro para arquivos principais.
 * - Cache como alternativa offline.
 * - Recuperação da tela inicial sem internet.
 * - Atualização automática do cache.
 * - Exclusão dos caches antigos.
 * - Não intercepta serviços externos.
 * - Não intercepta operações que não sejam GET.
 */

const CACHE_NAME = 'mcf-offline-v12-0';

const APP_FILES = [
  './index.html',
  './app.js',
  './manifest.json'
];

// Converte os caminhos em URLs absolutas.
const APP_URLS = APP_FILES.map(path =>
  new URL(path, self.registration.scope).href
);

// URL oficial da página inicial.
const INDEX_URL = new URL(
  './index.html',
  self.registration.scope
).href;

// Instalação e preparação do cache.
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_URLS))
      .then(() => self.skipWaiting())
  );
});

// Ativação e limpeza das versões anteriores.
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

// Interceptação das requisições.
self.addEventListener('fetch', event => {
  const request = event.request;

  // Somente requisições GET.
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Não interceptar serviços externos.
  if (url.origin !== self.location.origin) return;

  // Verificar se a requisição pertence ao aplicativo.
  const isAppFile = APP_URLS.some(appUrl =>
    new URL(appUrl).pathname === url.pathname
  );

  const isNavigation = request.mode === 'navigate';

  // Arquivos principais e navegação:
  // rede primeiro, cache como alternativa.
  if (isNavigation || isAppFile) {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request, {
            cache: 'no-store'
          });

          if (response && response.ok) {
            const cache = await caches.open(CACHE_NAME);

            const cacheKey = isNavigation
              ? INDEX_URL
              : APP_URLS.find(appUrl =>
                  new URL(appUrl).pathname === url.pathname
                );

            if (cacheKey) {
              await cache.put(
                cacheKey,
                response.clone()
              );
            }
          }

          return response;

        } catch (error) {
          const cache = await caches.open(CACHE_NAME);

          // Recuperar arquivo solicitado.
          if (isAppFile) {
            const appUrl = APP_URLS.find(appUrl =>
              new URL(appUrl).pathname === url.pathname
            );

            const cachedFile = appUrl
              ? await cache.match(appUrl)
              : null;

            if (cachedFile) return cachedFile;
          }

          // Recuperar a tela inicial.
          const home = await cache.match(INDEX_URL);

          if (home) return home;

          return new Response(
            'Aplicativo indisponível. Abra o aplicativo conectado à internet pelo menos uma vez.',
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

  // Demais arquivos não são interceptados.
  // Isso evita armazenar recursos que não fazem
  // parte dos arquivos principais do aplicativo.
});
