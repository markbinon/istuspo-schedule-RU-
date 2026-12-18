# Расписание СПО МСК

Неофициальный студенческий сайт с расписанием групп и заменами. Работает как PWA, есть приложение для Android (Capacitor).

## Структура

- `index.html` — весь сайт: стили, данные расписаний групп и логика.
- `app-config.js`, `app-pwa.js`, `app-update.js`, `app-notify.js` — подключение PWA, обновления и push-уведомления; `app-native.js` подгружается только в Android-приложении.
- `sw.js`, `manifest.webmanifest`, `icons/` — service worker, манифест и иконки.
- `liquid-glass.min.js` — эффект стеклянных кнопок (библиотека Liquid Glass, MIT); лицензии в `licenses/`. Подгружается, только если включено «Жидкое стекло».
- `college.webp` — фото для экрана выбора группы.
- `admin.html` — админка (замены, объявление на сайте, распознавание файлов).
- `server.js` и `api/` — сервер на Express: `parse.js` (распознавание замен), `replacements.js`, `site-notice.js`, `_store.js` (Redis).

## Запуск

```
npm install
npm start
```

Сервер слушает порт из `PORT` (по умолчанию 3000), сжимает текстовые файлы (brotli/gzip) и не отдаёт `server.js`, `api/` и служебные файлы.

## Переменные окружения

- `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` — хранилище замен и объявлений.
- `ADMIN_PASSWORD` — пароль админки.
- `GEMINI_API_KEY` (и необязательные `GEMINI_MODEL`, `GEMINI_BASE_URL`, `GEMINI_TIMEOUT_MS`, `GEMINI_RELAY_TOKEN`) — распознавание замен.

## Как добавить группу

1. В `index.html` объявите расписание `const SCHEDULE_xxx = { top: {...}, bottom: {...} }`.
2. Добавьте группу в список групп рядом (id, название, курс).
3. Добавьте её же в `GROUPS` в `api/parse.js` с тем же id, чтобы отслеживались замены.
