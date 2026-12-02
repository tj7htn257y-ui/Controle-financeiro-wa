
'use strict';

/*
 * MEU CONTROLE FINANCEIRO
 * Service Worker v12.2
 *
 * Aplicativo local independente do Supabase.
 *
 * Melhorias:
 * - Cache dos arquivos principais.
 * - Cache dos ícones 192 e 512.
 * - Estratégia Network First.
 * - Fallback offline para index.html.
 * - Atualização automática.
 * - Exclusão de caches antigos.
 * - Proteção de recursos externos.
 * - Somente requisições GET.
 * - Compatibilidade com GitHub Pages.
 */

const CACHE_NAME = 'mcf-offline-v12-2';

const APP_FILES = [
  './index.html',
  './app.js',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

const SCOPE_URL = new URL(
  self.registration.scope
);

const SCOPE_PATH = SCOPE_URL.pathname;

const APP_URLS = APP_FILES.map(path =>
  new URL(path, SCOPE_URL).href
);

const INDEX_URL = new URL(
  './index.html',
  SCOPE_URL
).href;

/* INSTALAÇÃO */

self.addEventListener('install', event => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);

      try {
        await cache.addAll(APP_URLS);

        await self.skipWaiting();

      } catch (error) {
        console.error(
          '[MCF] Falha ao preparar cache:',
          error
        );

        await caches.delete(CACHE_NAME);

        throw error;
      }
    })()
  );
});

/* ATIVAÇÃO E LIMPEZA */

self.addEventListener('activate', event => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();

      await Promise.all(
        cacheNames
          .filter(name =>
            name.startsWith('mcf-offline-') &&
            name !== CACHE_NAME
          )
          .map(name => caches.delete(name))
      );

      await self.clients.claim();

      console.info(
        '[MCF] Service Worker v12.2 ativado.'
      );
    })()
  );
});

/* IDENTIFICAÇÃO DOS ARQUIVOS DO APLICATIVO */

function getAppUrl(requestUrl) {
  const url = new URL(requestUrl);

  if (url.origin !== SCOPE_URL.origin) {
    return null;
  }

  if (!url.pathname.startsWith(SCOPE_PATH)) {
    return null;
  }

  return APP_URLS.find(appUrl => {
    const app = new URL(appUrl);

    return app.pathname === url.pathname;
  }) || null;
}

/* ARMAZENAMENTO SEGURO NO CACHE */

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

/* RECUPERAÇÃO OFFLINE */

async function offlineFallback(request, appUrl) {
  const cache = await caches.open(CACHE_NAME);

  // Primeiro tenta recuperar o arquivo solicitado.
  if (appUrl) {
    const cachedFile = await cache.match(appUrl);

    if (cachedFile) {
      return cachedFile;
    }
  }

  // Em navegação, recupera a página inicial.
  const home = await cache.match(INDEX_URL);

  if (home) {
    return home;
  }

  return new Response(
    'Meu Controle Financeiro está indisponível. ' +
    'Conecte-se à internet e abra o aplicativo novamente.',
    {
      status: 503,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store'
      }
    }
  );
}

/* INTERCEPTAÇÃO DE REQUISIÇÕES */

self.addEventListener('fetch', event => {
  const request = event.request;

  // Não interceptar POST, PUT, DELETE etc.
  if (request.method !== 'GET') {
    return;
  }

  // Não interceptar requisições externas.
  const requestUrl = new URL(request.url);

  if (requestUrl.origin !== self.location.origin) {
    return;
  }

  const isNavigation =
    request.mode === 'navigate';

  const appUrl = getAppUrl(request.url);

  // Ignorar recursos que não pertencem ao aplicativo.
  if (!isNavigation && !appUrl) {
    return;
  }

  // Não interceptar navegações fora do escopo.
  if (
    isNavigation &&
    !requestUrl.pathname.startsWith(SCOPE_PATH)
  ) {
    return;
  }

  event.respondWith(
    (async () => {
      try {
        // Tenta obter a versão mais recente da rede.
        const response = await fetch(request, {
          cache: 'no-store'
        });

        if (response && response.ok) {
          const cacheKey = isNavigation
            ? INDEX_URL
            : appUrl;

          await updateCache(
            cacheKey,
            response
          );

          return response;
        }

        // Respostas HTTP de erro também usam o cache como alternativa.
        console.warn(
          '[MCF] Resposta HTTP não satisfatória. Utilizando cache:',
          response ? response.status : 'sem resposta'
        );

        return offlineFallback(
          request,
          appUrl
        );

      } catch (error) {
        console.warn(
          '[MCF] Rede indisponível. Utilizando cache.'
        );

        return offlineFallback(
          request,
          appUrl
        );
      }
    })()
  );
});

/* FINALIZAÇÃO */

console.info(
  '[MCF] Service Worker v12.2 carregado.'
);
