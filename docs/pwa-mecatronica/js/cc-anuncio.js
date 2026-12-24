/* Espaço de anúncio — o motor é o Google AdSense da conta da casa.
   As duas constantes abaixo são a única configuração da face: nelas moram o ID do
   cliente e o slot da unidade responsiva. O script entra sozinho quando o visitante
   está online; a unidade só nasce com o slot preenchido, porque pedir uma unidade que
   a casa ainda não publicou gera requisição inválida contra a conta.
   Offline, com o anúncio desativado no cartão, sem ID de cliente ou com o script
   bloqueado, fica no mesmo lugar o aviso da própria Cara Core — a altura já está
   reservada pelo CSS (.cc-reserva, min-height: 90px), então a página não pula.
   Este arquivo é idêntico byte a byte nas cinco casas do Caracol Lab. */
(function () {
    'use strict';

    /* Cola aqui o ID da conta, sem o prefixo "ca-": fica pub-16-dígitos.
       O ads.txt das cinco casas já grafa este mesmo valor. */
    var ADSENSE_CLIENT = 'pub-1497735070111109';
    /* Cola aqui o data-ad-slot da unidade responsiva criada no console do AdSense.
       Enquanto for zeros, nenhuma unidade é montada e nenhum pedido de unidade sai. */
    var ADSENSE_SLOT = '0000000000';

    var URL_ADS = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=';
    var carregando = false;

    function preenchido(v) {
        return !!v && !/x{4}/i.test(v) && !/^0+$/.test(v);
    }
    function cartoes() {
        return Array.prototype.slice.call(document.querySelectorAll('aside[data-cc-anuncio-casa]'));
    }
    function chave(el) {
        return 'cc_anuncio_' + (el.getAttribute('data-cc-anuncio-casa') || location.hostname);
    }
    function ler(k) {
        try { return localStorage.getItem(k); } catch (e) { return null; }
    }
    /* Casas com faixa própria de cookies informam a chave via
       data-cc-anuncio-consent="chave=valor". Sem aceite, o pedido sai como anúncio não
       personalizado, que é a opção oficial do AdSense para cookies não essenciais. */
    function consentido(el) {
        var sim = false;
        (el.getAttribute('data-cc-anuncio-consent') || '').split(',').forEach(function (par) {
            var p = par.split('=');
            if (p.length === 2 && ler(p[0].trim()) === p[1].trim()) { sim = true; }
        });
        return sim;
    }
    function estado(el, texto) {
        var n = el.querySelector('[data-cc-anuncio-estado]');
        if (n) { n.textContent = texto; }
    }
    function slotDe(el) {
        return el.getAttribute('data-cc-ad-slot') || ADSENSE_SLOT;
    }
    function botao(el, rotulo) {
        var b = el.querySelector('[data-cc-anuncio-botao]');
        if (b) { b.textContent = rotulo; }
    }
    function unidade(el, semConsentimento) {
        if (el.querySelector('ins.adsbygoogle')) { return; }
        var ins = document.createElement('ins');
        ins.className = 'adsbygoogle';
        ins.style.display = 'block';
        ins.setAttribute('data-ad-client', ADSENSE_CLIENT);
        ins.setAttribute('data-ad-slot', slotDe(el));
        ins.setAttribute('data-ad-format', 'auto');
        ins.setAttribute('data-full-width-responsive', 'true');
        el.appendChild(ins);
        try {
            (window.adsbygoogle = window.adsbygoogle || []).push(semConsentimento ? { requestNonPersonalizedAds: 1 } : {});
        } catch (e) {
            if (ins.parentNode) { ins.parentNode.removeChild(ins); }
        }
    }
    function carregarScript(erro) {
        if (carregando || (window.adsbygoogle && window.adsbygoogle.loaded)) { return; }
        carregando = true;
        var s = document.createElement('script');
        s.async = true;
        s.id = 'adsbygoogle-js';
        s.crossOrigin = 'anonymous';
        s.src = URL_ADS + ADSENSE_CLIENT;
        s.onerror = function () { carregando = false; erro(); };
        document.head.appendChild(s);
    }
    function preencher(el) {
        var faixa = consentido(el);
        var recusado = ler(chave(el)) === 'negado';
        botao(el, recusado ? 'Reativar anúncios' : 'Desativar anúncios');
        if (!navigator.onLine) {
            estado(el, 'Você está offline: o espaço mostra o aviso da casa, sem pedido a terceiros.');
            return;
        }
        if (recusado) {
            estado(el, 'Você desativou os anúncios: o espaço mostra só o aviso da casa.');
            return;
        }
        if (!preenchido(ADSENSE_CLIENT)) {
            estado(el, 'A casa ainda não publicou o ID da conta de anúncio: fica o aviso da própria Cara Core.');
            return;
        }
        estado(el, 'Online: publicidade gerenciada pelo Google AdSense neste espaço'
            + (preenchido(slotDe(el)) ? '.'
               : '; a unidade responsiva da casa ainda não foi publicada, então só o auto-ads da conta pode aparecer.')
            + (faixa ? '' : ' Sem aceite dos cookies não essenciais, o pedido sai como anúncio não personalizado.'));
        carregarScript(function () {
            estado(el, 'O script de anúncio não respondeu: o espaço volta a mostrar o aviso da casa.');
        });
        if (preenchido(slotDe(el))) { unidade(el, !faixa); }
    }
    function iniciar() {
        var todos = cartoes();
        if (!todos.length) { return; }
        todos.forEach(function (el) {
            preencher(el);
            var b = el.querySelector('[data-cc-anuncio-botao]');
            if (b) {
                b.addEventListener('click', function () {
                    var k = chave(el);
                    try {
                        if (localStorage.getItem(k) === 'negado') { localStorage.removeItem(k); }
                        else { localStorage.setItem(k, 'negado'); }
                    } catch (e) { /* sem armazenamento: o cartão só mostra o aviso da casa */ }
                    location.reload();
                });
            }
        });
        window.addEventListener('online', function () { cartoes().forEach(preencher); });
        window.addEventListener('offline', function () {
            cartoes().forEach(function (el) {
                estado(el, 'Você está offline: o espaço mostra o aviso da casa, sem pedido a terceiros.');
            });
        });
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', iniciar);
    } else {
        iniciar();
    }
})();
