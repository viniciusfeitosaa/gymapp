/**
 * Pontos de extensão para GTM / Meta Pixel.
 * Só carrega se window.MYGYMCODE_ANALYTICS tiver IDs reais (não inventados).
 */
(function () {
  var cfg = window.MYGYMCODE_ANALYTICS || {};
  var gtmId = cfg.gtmId || cfg.GTM_ID;
  var metaId = cfg.metaPixelId || cfg.META_PIXEL_ID;

  if (gtmId && typeof gtmId === 'string' && gtmId.indexOf('GTM-') === 0 && gtmId !== 'GTM-XXXX') {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtm.js?id=' + encodeURIComponent(gtmId);
    document.head.appendChild(s);
  }

  if (metaId && typeof metaId === 'string' && /^\d+$/.test(metaId)) {
    !(function (f, b, e, v, n, t, s) {
      if (f.fbq) return;
      n = f.fbq = function () {
        n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
      };
      if (!f._fbq) f._fbq = n;
      n.push = n;
      n.loaded = true;
      n.version = '2.0';
      n.queue = [];
      t = b.createElement(e);
      t.async = true;
      t.src = v;
      s = b.getElementsByTagName(e)[0];
      s.parentNode.insertBefore(t, s);
    })(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
    window.fbq('init', metaId);
    window.fbq('track', 'PageView');
  }
})();
