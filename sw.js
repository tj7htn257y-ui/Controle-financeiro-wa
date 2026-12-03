'use strict';

/*
 * Meu Controle Financeiro
 * Service Worker v12.4
 *
 * Aplicativo local independente do Supabase.
 * - Rede primeiro para os arquivos do aplicativo.
 * - Cache como alternativa offline.
 * - Atualização automática e limpeza de caches antigos.
 * - Não intercepta serviços ou arquivos externos.
 * - Não intercepta métodos diferentes de GET.
 */

const CACHE_NAME = 'mcf-offline-v12-4';

const SCOPE_URL = new URL(self.registration.scope);
const SCOPE_PATH = SCOPE_URL.pathname;

const CORE_FILES = [
  './index.html',
  './app.js',
  './manifest.json'
];

const OPTIONAL_FILES = [
  './icon-192.png',
  './icon-512.png'
];

const CORE_URLS = CORE_FILES.map(path =>
  new URL(path, SCOPE_URL).href
);

const INDEX_URL = new URL('./index.html', SCOPE_URL).href;

const APP_PATHS = new Set(
  [...CORE_FILES, ...OPTIONAL_FILES].map(path =>
    new URL(path, SCOPE_URL).pathname
  )
);

/* INSTALAÇÃO */
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);

    // Os três arquivos essenciais precisam ser armazenados.
    await cache.addAll(CORE_URLS);

    // Ícones são opcionais para não impedir a instalação do app
    // caso algum deles ainda não esteja publicado no repositório.
    for (const path of OPTIONAL_FILES) {
      const url = new URL(path, SCOPE_URL).href;

      try {
        const response = await fetch(url, {
          cache: 'no-store'
        });

        if (response.ok && response.type !== 'opaque') {
          await cache.put(url, response);
        }
      } catch (error) {
        console.warn(
          '[MCF] Ícone opcional indisponível:',
          path
        );
      }
    }

    await self.skipWaiting();
  })());
});

/* ATIVAÇÃO E LIMPEZA */
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();

    await Promise.all(names
      .filter(name =>
        name.startsWith('mcf-offline-') &&
        name !== CACHE_NAME
      )
      .map(name => caches.delete(name))
    );

    await self.clients.claim();

    console.info(
      '[MCF] Service Worker v12.4 ativado.'
    );
  })());
});

/* IDENTIFICA ARQUIVOS DO APLICATIVO */
function getAppPath(requestUrl) {
  const url = new URL(requestUrl);

  if (url.origin !== SCOPE_URL.origin) return null;
  if (!url.pathname.startsWith(SCOPE_PATH)) return null;
  if (!APP_PATHS.has(url.pathname)) return null;

  return url.pathname;
}

/* ATUALIZA CACHE SEM INTERROMPER A RESPOSTA */
async function updateCache(cacheKey, response) {
  if (
    !response ||
    !response.ok ||
    response.type === 'opaque'
  ) {
    return;
  }

  try {
    const cache = await caches.open(CACHE_NAME);

    await cache.put(
      cacheKey,
      response.clone()
    );
  } catch (error) {
    console.warn(
      '[MCF] Não foi possível atualizar o cache:',
      error
    );
  }
}

/* ALTERNATIVA OFFLINE */
async function offlineFallback(
  request,
  appPath,
  isNavigation
) {
  const cache = await caches.open(CACHE_NAME);

  if (appPath) {
    const canonicalUrl = new URL(
      appPath,
      SCOPE_URL
    ).href;

    const cachedFile = await cache.match(
      canonicalUrl
    );

    if (cachedFile) return cachedFile;
  }

  if (isNavigation) {
    const home = await cache.match(INDEX_URL);

    if (home) return home;
  }

  return new Response(
    'Meu Controle Financeiro está indisponível no momento. Conecte-se à internet e abra o aplicativo novamente.',
    {
      status: 503,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store'
      }
    }
  );
}

/* REQUISIÇÕES */
self.addEventListener('fetch', event => {
  const request = event.request;

  if (request.method !== 'GET') return;

  const requestUrl = new URL(request.url);

  if (requestUrl.origin !== self.location.origin) {
    return;
  }

  const isNavigation =
    request.mode === 'navigate';

  if (
    isNavigation &&
    !requestUrl.pathname.startsWith(SCOPE_PATH)
  ) {
    return;
  }

  const appPath = getAppPath(request.url);

  if (!isNavigation && !appPath) {
    return;
  }

  event.respondWith((async () => {
    try {
      const response = await fetch(request, {
        cache: 'no-store'
      });

      if (response && response.ok) {
        const cacheKey = isNavigation
          ? INDEX_URL
          : new URL(appPath, SCOPE_URL).href;

        await updateCache(
          cacheKey,
          response
        );

        return response;
      }

      return offlineFallback(
        request,
        appPath,
        isNavigation
      );

    } catch (error) {
      return offlineFallback(
        request,
        appPath,
        isNavigation
      );
    }
  })());
});

console.info(
  '[MCF] Service Worker v12.4 carregado.'
);
