/* Уведомления о новых заменах для выбранной группы.
   Как работает: после каждой загрузки замен сайт вызывает replNotify(). Здесь сравнивается набор замен
   группы на сегодня и следующие дни с тем, что устройство уже видело. Если появилось новое или
   изменилось старое, показывается уведомление.
   Показ: в Android-приложении через Capacitor Background Runner, в браузере через Notification API,
   если пользователь разрешил.
   Когда приложение закрыто, замены проверяет фоновый обработчик (runners/replacements.js в проекте
   приложения): он раз в 15+ минут (точное время решает Android) запрашивает /api/replacements, сравнивает с тем,
   что уже видел, и показывает уведомление. Сайт передаёт ему группу, включены ли уведомления и список
   уже виденных замен, чтобы одно и то же не приходило дважды. Мгновенный серверный push (FCM) для этого не нужен. */
(function () {
  'use strict';

  var SEEN_KEY = 'ksk-repl-seen';
  var RUNNER_LABEL = 'ru.markbinon.raspisanie.replacements';
  var MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

  // Плагин считается доступным, только если он действительно есть в сборке приложения.
  // В старых версиях приложения его нет, и тогда пункт уведомлений лучше скрыть, чем показывать неработающим.
  function pluginPresent(c, name) {
    return typeof c.isPluginAvailable !== 'function' || c.isPluginAvailable(name);
  }

  function runnerPlugin() {
    var c = window.Capacitor;
    if (!c || typeof c.isNativePlatform !== 'function' || !c.isNativePlatform()) return null;
    if (!pluginPresent(c, 'BackgroundRunner')) return null;
    if (c.Plugins && c.Plugins.BackgroundRunner) return c.Plugins.BackgroundRunner;
    if (typeof c.registerPlugin === 'function') {
      try { return c.registerPlugin('BackgroundRunner'); } catch (e) { return null; }
    }
    return null;
  }

  function runnerDispatch(event, details) {
    var runner = runnerPlugin();
    if (!runner || typeof runner.dispatchEvent !== 'function') return false;
    try {
      var result = runner.dispatchEvent({ label: RUNNER_LABEL, event: event, details: details || {} });
      if (result && typeof result.catch === 'function') result.catch(function () {});
      return true;
    } catch (e) { return false; }
  }

  // Сообщает фоновому обработчику, для какой группы и включены ли уведомления, и передаёт список уже виденных замен.
  function syncRunner(groupId, enabled, seen) {
    var api = String(window.APP_API_BASE || (window.location && window.location.origin) || '').replace(/\/+$/, '');
    return runnerDispatch('configure', {
      group: groupId || '',
      enabled: !!enabled,
      api: api,
      seen: JSON.stringify(seen || {})
    });
  }

  function nativePlugin() {
    var c = window.Capacitor;
    if (!c || typeof c.isNativePlatform !== 'function' || !c.isNativePlatform()) return null;
    if (!pluginPresent(c, 'LocalNotifications')) return null;
    if (c.Plugins && c.Plugins.LocalNotifications) return c.Plugins.LocalNotifications;
    if (typeof c.registerPlugin === 'function') {
      try { return c.registerPlugin('LocalNotifications'); } catch (e) { return null; }
    }
    return null;
  }

  function webSupported() {
    return typeof window.Notification === 'function';
  }

  function supported() {
    return !!runnerPlugin() || !!nativePlugin() || webSupported();
  }

  function loadSeen() {
    try {
      var raw = localStorage.getItem(SEEN_KEY);
      var obj = raw ? JSON.parse(raw) : {};
      return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {};
    } catch (e) { return {}; }
  }

  function saveSeen(seen) {
    try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch (e) {}
  }

  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function dateLabel(iso) {
    var p = iso.split('-');
    return Number(p[2]) + ' ' + MONTHS[Number(p[1]) - 1];
  }

  // Одинаковый набор строк всегда даёт одну и ту же подпись, независимо от порядка.
  function signature(rows) {
    return rows.map(function (r) {
      return [Number(r.pair) || 0, r.sub || 0, r.to ? JSON.stringify(r.to) : ''].join(':');
    }).sort().join('|');
  }

  function pairsText(rows) {
    var nums = [];
    rows.forEach(function (r) {
      var n = Number(r.pair);
      if (n && nums.indexOf(n) < 0) nums.push(n);
    });
    nums.sort(function (a, b) { return a - b; });
    return nums.length ? (nums.length === 1 ? 'пара ' : 'пары ') + nums.join(', ') : '';
  }

  function show(title, body, tag) {
    // В приложении уведомление показывает фоновый обработчик
    if (runnerDispatch('notify', { title: title, body: body, tag: tag })) return;
    var plugin = nativePlugin();
    if (plugin && typeof plugin.schedule === 'function') {
      try {
        var result = plugin.schedule({
          notifications: [{
            id: Math.floor(Date.now() / 1000) % 2147483647,
            title: title,
            body: body,
            schedule: { at: new Date(Date.now() + 500) }
          }]
        });
        if (result && typeof result.catch === 'function') result.catch(function () { showWeb(title, body, tag); });
        return;
      } catch (e) { /* пробуем вариант для браузера */ }
    }
    showWeb(title, body, tag);
  }

  function showWeb(title, body, tag) {
    if (!webSupported() || Notification.permission !== 'granted') return;
    try { new Notification(title, { body: body, tag: tag }); } catch (e) {}
  }

  /* Вызывается после загрузки замен.
     repl — объект вида { 'ГГГГ-ММ-ДД': { идентификатор_группы: [строки замен] } },
     enabled — включены ли уведомления в настройках,
     silent — только запомнить текущее состояние, ничего не показывая. */
  function check(repl, groupId, enabled, silent) {
    if (!repl || typeof repl !== 'object' || !groupId) return;
    var seen = loadSeen();
    var today = todayStr();
    var baseKey = '__g:' + groupId;
    var firstForGroup = !seen[baseKey];
    var changedDates = [];
    var pairsByDate = {};

    // Забываем уже прошедшие дни, чтобы хранилище не росло.
    Object.keys(seen).forEach(function (k) {
      if (k.indexOf('__g:') === 0) return;
      var date = k.split('|')[1];
      if (date && date < today) delete seen[k];
    });

    Object.keys(repl).sort().forEach(function (date) {
      if (date < today) return;
      var rows = (repl[date] || {})[groupId];
      var key = groupId + '|' + date;
      if (!Array.isArray(rows) || !rows.length) { delete seen[key]; return; }
      var sig = signature(rows);
      if (seen[key] !== sig) {
        changedDates.push(date);
        pairsByDate[date] = pairsText(rows);
        seen[key] = sig;
      }
    });

    seen[baseKey] = 1;
    saveSeen(seen);
    // Фоновый обработчик получает тот же список «виденного», поэтому не повторит уведомление
    syncRunner(groupId, enabled, seen);

    // При первом запуске для группы и при включении уведомлений только запоминаем состояние.
    if (!enabled || silent || firstForGroup || !changedDates.length) return;

    var title = 'Новые замены в расписании';
    var parts = changedDates.map(function (date) {
      var pairs = pairsByDate[date];
      return dateLabel(date) + (pairs ? ': ' + pairs : '');
    });
    show(title, parts.join('. '), 'repl-' + groupId);
  }

  // Запрашивает разрешение на показ уведомлений. Возвращает Promise<boolean>.
  function enable() {
    var runner = runnerPlugin();
    if (runner && typeof runner.requestPermissions === 'function') {
      return Promise.resolve(runner.requestPermissions({ apis: ['notifications'] })).then(function (r) {
        return !!r && r.notifications === 'granted';
      }).catch(function () { return false; });
    }
    var plugin = nativePlugin();
    if (plugin && typeof plugin.requestPermissions === 'function') {
      return Promise.resolve(plugin.requestPermissions()).then(function (r) {
        return !!r && r.display === 'granted';
      }).catch(function () { return false; });
    }
    if (webSupported()) {
      if (Notification.permission === 'granted') return Promise.resolve(true);
      if (Notification.permission === 'denied') return Promise.resolve(false);
      try {
        return Promise.resolve(Notification.requestPermission()).then(function (p) { return p === 'granted'; });
      } catch (e) { return Promise.resolve(false); }
    }
    return Promise.resolve(false);
  }

  // Вызывается при смене группы и при выключении уведомлений (проверка замен в этот момент не нужна).
  window.replNotifySync = function (groupId, enabled) { syncRunner(groupId, enabled, loadSeen()); };
  // Проверка из настроек: запрашивает разрешение (если нужно) и сразу показывает тестовое уведомление.
  // Возвращает Promise: 'sent', 'denied' или 'unsupported'.
  window.replNotifyTest = function () {
    if (!supported()) return Promise.resolve('unsupported');
    return enable().then(function (ok) {
      if (!ok) return 'denied';
      show('Тестовое уведомление', 'Уведомления работают: сюда придут новые замены вашей группы.', 'repl-test');
      return 'sent';
    });
  };
  window.replNotify = check;
  window.replNotifyEnable = enable;
  window.replNotifySupported = supported;
})();
