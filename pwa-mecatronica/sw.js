/* Service worker do Tres Dedos: cache-first para uma aplicacao 100% estatica.
   Estrategia: versionar tudo o que e proprio; nunca envenenar o cache com
   respostas de outra origem ou de métodos que não sejam GET. */
"use strict";

var CACHE_VERSION = "v20";
var CACHE_NAME = "mecatronica-tres-dedos-" + CACHE_VERSION;
var CACHE_PREFIX = "mecatronica-tres-dedos-";

/* A query dos assets casa com CACHE_VERSION: quando a casca sobe, sobem juntas
   as duas entradas do PRECACHE e os dois href/src de index.html. */
var PRECACHE = [
  "./",
  "./index.html",
  "./styles.css?v=20",
  "./manifest.webmanifest",
  "./js/app.js?v=20",
  "./js/cc-anuncio.js?v=20",
  "./data/cenario-tres-dedos.json",
  "./icons/icone.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
  "./icons/portraits/alex-foco.webp",
  "./icons/portraits/alex-alerta.webp",
  "./icons/portraits/alex-fechado.webp",
  "./icons/portraits/devia-contrato.webp",
  "./icons/portraits/devia-objecao.webp",
  "./icons/portraits/devia-ok.webp"
];

self.addEventListener("install", function (evento) {
  evento.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(PRECACHE);
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener("activate", function (evento) {
  evento.waitUntil(
    caches.keys().then(function (chaves) {
      return Promise.all(chaves.map(function (chave) {
        if (chave.startsWith(CACHE_PREFIX) && chave !== CACHE_NAME) return caches.delete(chave);
        return null;
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener("fetch", function (evento) {
  var pedido = evento.request;
  if (pedido.method !== "GET") return;

  var url = new URL(pedido.url);
  if (url.origin !== self.location.origin) return;
  if (!pedido.url.startsWith(self.registration.scope)) return;

  if (pedido.mode === "navigate") {
    evento.respondWith(
      fetch(pedido).catch(function () {
        return caches.match("./index.html");
      })
    );
    return;
  }

  evento.respondWith(
    caches.match(pedido).then(function (sobrando) {
      if (sobrando) return sobrando;
      return fetch(pedido).then(function (resposta) {
        if (resposta && resposta.status === 200 && resposta.type === "basic") {
          var copia = resposta.clone();
          caches.open(CACHE_NAME).then(function (cache) { cache.put(pedido, copia); });
        }
        return resposta;
      });
    })
  );
});
