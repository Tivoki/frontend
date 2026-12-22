# Conversations: release candidate — 2026-11-01

## Що виправлено

- Одна історія та один composer на розмову. Унікальні sibling keys; одночасно змонтована лише активна responsive-версія.
- При поверненні до кешованої розмови історія доганяє сервер через afterSeq. Початковий GET також запускає catch-up, щоб не втратити подію під час завантаження.
- Realtime burst об’єднується в один поточний і один наступний прохід. Черга ізольована за QueryClient та workspace/conversation.
- Retry зберігає первісні escalationId, clientMessageId і текст. Старий retry недоступний для нової ескалації; текст можна повернути у draft.
- Підтверджена сервером відповідь одразу потрапляє в cache, навіть якщо наступний history GET падає. Її seq не пересуває cursor через ще не завантажені повідомлення.
- Read receipt та resolve використовують повідомлення у видимому viewport після 800 ms без скролу. Прихована вкладка/компонент не позначає повідомлення прочитаними. Resolve фіксує revision, escalationId та seen cursor при відкритті підтвердження; зміна стану блокує підтвердження.
- Операторські команди повторно перевіряють членство й роль усередині транзакції. Єдиний порядок блокувань: memberships у порядку userId → conversation → escalation. Видалення/пониження оператора не створює зворотного порядку блокувань.
- На планшеті доступна кнопка повернення. URL-навігація не скидає прокрутку; ResizeObserver утримує кінець історії, коли responsive-панель отримує остаточну висоту.
- Помилка history GET відображається з Retry; не маскується під порожній діалог.
- Додано відсутню devDependency плагіна, уже зазначеного у Prettier-конфігурації.

## Перевірки

- Backend: 17 unit suites, 74 tests — PASS.
- Backend: повний `E2E_ISOLATED=1 pnpm test:e2e`, 6 suites, 53 tests — PASS. Реальні тимчасові PostgreSQL/Redis, fake AI/Telegram; усі 22 міграції застосовані з нуля.
- Нові backend regressions: guard пройшов до видалення учасника, але takeover/reply після видалення відхиляються; cleanup чекає conversation lock паралельно з resolve без deadlock.
- Backend Nest production build із тимчасовим tsconfig та output у `/tmp/tikketi-backend-release-build` — PASS; ESLint змінених TS-файлів — PASS.
- Dashboard: lint, TypeScript, 9 unit tests, production build — PASS. Нові тести coalescing перевіряють burst зі 100 hints, завершення і відновлення після помилки.
- Widget: `pnpm check` — PASS: 20 source tests, Vite builds, 2 built-artifact tests; код widget не змінювався.
- Chrome: перемикання розмов, повернення до списку, desktop/900 px/390 px; одна DOM history й один composer, без duplicate-key warnings; на 390 px немає горизонтального overflow. Після фінального scroll fix: scrollTop 265.5, viewport 511, scrollHeight 777 (кінець історії).

Перший повний e2e-прогін упав на стандартному 5-секундному таймауті startup/queue-сценаріїв. Таймаут e2e змінено на 30 секунд; повторний прогін пройшов. У логах залишаються тестові повідомлення про навмисний embedding outage та гонки очищення fixture/outbox під час teardown; вони не означають перевірку стійкості production shutdown.

## Порядок випуску

Цей changeset не додає міграцій і не змінює HTTP-контракт. Для першого випуску всього inbox потрібна вже наявна міграція `20261031120000_dashboard_inbox`.

1. Зібрати backend, dashboard і widget з узгоджених revision. Застосувати процедуру coordinated cutover з `backend/docs/conversations-inbox.md`: старі writers несумісні з новим enum статусів.
2. На staging перевірити public URLs, cookie/CORS та proxy для SSE (без buffering, idle timeout довший за heartbeat). Встановити `DASHBOARD_PUBLIC_URL` для Telegram deep links.
3. Забезпечити процеси для всіх ролей: `api`, `turns`, `delivery`, `sweeps`. Лише `api` не обробляє AI/доставку/таймер закриття. Таймаут неактивності — 3600 секунд.
4. Почати з `INBOX_WRITE_ENABLED=false`; перевірити список, deep link, history, пошук, фільтри й SSE через production proxy. Потім увімкнути записи на staging/canary.
5. Smoke на окремому тестовому workspace: visitor → AI → escalation → dashboard reply → Telegram reply → resolve → CLOSED → нове visitor message → той самий ACTIVE dialog; повторити escalation. Перевірити VIEWER, AGENT і ADMIN, непереглянуті повідомлення, reconnect та idle close.
6. Спостерігати за p95 HTTP, 5xx, reconnect rate, outbox backlog, turn queue lag, sweep lag та DB lock waits. Не розширювати canary при накопиченні backlog чи втраті оновлень.
7. При проблемі вимкнути dashboard writes та idle close відповідними flags. Відкат на старий enum backend потребує зупинки writers і зворотної міграції; простий rollback бінарника небезпечний. Деталі — у backend runbook.

## Межі готовності

Функціональний release candidate перевірено локально; deployment не виконувався. Notes, attachments, tags editing, presence, SLA й auto-assignment залишаються поза погодженим scope.

High-load SLO (10k widget SSE + 1k dashboard SSE, 200 messages/s) цими перевірками не підтверджено. Перед таким навантаженням потрібні write-load, reconnect storm, Redis outage/recovery і rolling restart на стенді, близькому до production. Наявний read-load benchmark не є доказом write-path capacity. Сценарії та seed є у `backend/test/load/`.
