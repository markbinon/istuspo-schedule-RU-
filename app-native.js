(function () {
  'use strict';

  var cap = window.Capacitor;
  if (!cap || typeof cap.isNativePlatform !== 'function' || !cap.isNativePlatform()) return;

  var App = (cap.Plugins && cap.Plugins.App) || (typeof cap.registerPlugin === 'function' && cap.registerPlugin('App'));
  if (!App || typeof App.addListener !== 'function') return;

  function openOverlay() {
    return document.querySelector('#settings-overlay.open, #group-menu.open');
  }

  function minimize() {
    if (typeof App.minimizeApp === 'function') App.minimizeApp();
    else if (typeof App.exitApp === 'function') App.exitApp();
  }

  function onBack(info) {
    var upd = document.getElementById('appUpdateLater');
    if (upd) { upd.click(); return; }

    if (openOverlay()) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      if (openOverlay()) minimize();
      return;
    }

    if (info && info.canGoBack) { history.back(); return; }

    minimize();
  }

  App.addListener('backButton', onBack);

  window.appNativeBack = function () { onBack({ canGoBack: false }); };
})();
