# Рев’ю Conversations — 2026-11-01

> Історичний звіт до виправлень. Усі шість дефектів нижче виправлено в поточному working tree. Актуальні результати й порядок релізу: [release checklist](conversations-release-2026-11-01.md).

Scope: backend `8e06c65..0e6da8b`, dashboard `fc1d698..e817f9a`, widget `382cd44..cb7d625`. Перевірено код і поточний локальний UI в Chrome. Код застосунків під час рев’ю не змінювався.

Висновок: не готово до релізу без виправлення наведених дефектів. Основна модель ACTIVE/CLOSED і окремих ескалацій реалізована; проблеми нижче стосуються реальної поведінки, а не стилю коду. P1 — виправити першочергово; P2 — функціональна помилка, потрібне виправлення до завершення функціоналу.

## 1. [P1] Однакові sibling keys залишають історії попередніх розмов на екрані

Місце: `dashboard/src/widgets/conversation/thread/ui/ConversationThread.tsx:198–211`.

`MessageList` і `ReplyComposer` — сусідні дочірні компоненти одного div, обидва з `key={conversation.id}`. При перемиканні conversation React не може коректно зіставити старих і нових дітей. У відкритому браузері підтверджено `Encountered two children with the same key`, чотири видимі message logs різних розмов у межах одного thread і чотири їхні копії у прихованому mobile layout. Це точна причина наданого користувачем скриншота: залишаються повідомлення попередніх розмов, актуальний заголовок опиняється під ними.

Виправлення: різні ключі, наприклад `history:${id}` / `composer:${id}`, або один keyed container зі стабільними дочірніми позиціями. Після виправлення перевірити чисте завантаження та багаторазове перемикання A→B→C→A. Має існувати лише поточна історія, без duplicate-key errors і старих DOM-вузлів. Не маскувати дефект overflow/CSS.

## 2. [P2] Історія не наздоганяє повідомлення при поверненні до кешованого діалогу

Місце: `dashboard/src/features/conversation-realtime/model/use-inbox-realtime.ts:48–50,93–102`; `dashboard/src/entities/conversation/api/use-history.ts:42–44`.

Сценарій: відкрити A, перейти в B, отримати visitor message в A, повернутися в A. Для неактивної A changed hint інвалідує тільки detail. History має `staleTime: Infinity`, а зміна selectedId лише переписує openRef і не викликає catch-up. Detail/list можуть уже показувати нове повідомлення, але сама історія лишається старою до наступного hint, visibility event або server resync (~90 s).

Виправлення: на кожний вибір діалогу запускати single-flight delta catch-up і зіставляти history cursor з detail.latestSeq. Для initial fetch зберігати pending hint/watermark і повторювати catch-up після завершення завантаження: зараз `catchUpHistory` за відсутності cache просто повертається, що також залишає race із initial GET. Test: A→B→message A→A, без нового SSE event після повернення; повідомлення має бути доступне одразу після delta request.

## 3. [P2] Retry може відправити стару відповідь у нову ескалацію

Місце: `dashboard/src/features/conversation-reply/model/use-send-reply.ts:86–106`; `dashboard/src/features/conversation-reply/ui/PendingReplyBubble.tsx:40–44`.

Pending reply зберігає content/clientMessageId, але не escalationId первинної спроби. Retry отримує ID поточної активної ескалації з UI. Якщо відправлення в E1 не дійшло до сервера, E1 завершили, а відвідувач створив E2, натискання Retry надсилає текст E1 з escalationId=E2. Backend правильно перевіряє переданий ID, але клієнт непомітно змінив прив’язку, тому stale reply буде прийнятий у новому циклі.

Виправлення: зберігати immutable payload первинної спроби, включно з escalationId, і повторювати його без змін. Для завершеного циклу — conflict та можливість явно перенести текст у чернетку. Test: failed-before-commit E1→resolve→E2→retry не створює message у E2; timeout-after-commit повертає первинний message.

## 4. [P2] Resolve вважає завантажені повідомлення переглянутими

Місце: `dashboard/src/widgets/conversation/thread/ui/ConversationThread.tsx:74–80`; `dashboard/src/features/conversation-actions/ui/ResolveButton.tsx:49–57`.

`lastSeenVisitorSeq` — максимум seq серед усіх завантажених messages, а не реально видимих. Якщо оператор читає старішу частину історії, нове visitor message додається в cache, а autoscroll свідомо не виконується. Попри це lastSeenVisitorSeq і detail.revision оновлюються, і Resolve закриває звернення з непереглянутим повідомленням. Відкритий confirmation dialog теж отримує нові props, тому не фіксує версію, на яку оператор погоджувався.

Виправлення: передавати watermark реально побачених visitor messages з видимого MessageList, не виводити його з усього cache. Фіксувати revision/watermark на момент відкриття confirmation або вимагати повторного перегляду при зміні. Test: прокрутити вгору→нове visitor message→resolve має бути заблокований до перегляду нового повідомлення.

## 5. [P2] Прихована responsive-копія позначає непрочитані повідомлення прочитаними

Місце: `dashboard/src/widgets/conversation/thread/ui/MessageList.tsx:96–104`; `dashboard/src/views/conversations/ui/ConversationsPage.tsx:88–94,112–125`.

Desktop і mobile threads завжди mounted, один прихований через CSS. Read receipt перевіряє лише visibility браузерної вкладки і atBottomRef, який починається з true; видимість самого message list не перевіряється. Прихований thread продовжує hooks і через 800 ms надсилає read-state навіть коли у видимій версії оператор читає старі повідомлення. Це окремий дефект після виправлення однакових keys. Додатково timer не перевіряє видимість/scroll повторно перед send, а скрол угору не змінює readTick, щоб скасувати вже запланований receipt.

Виправлення: монтувати тільки одну активну responsive-версію або передавати explicit active/visible стан; перевіряти фактичну видимість та актуальний viewport cursor у момент flush. Test desktop і mobile: нове повідомлення поза viewport не змінює lastReadSeq, поки його не переглянули.

## 6. [P2] Видалення учасника має зворотний порядок locks і може deadlock із resolve/reassignment

Місце: `backend/src/modules/workspace/workspace.repository.ts:136–158`; порівняти `conversation-lifecycle.service.ts:552–557` і lifecycle updates.

Lifecycle commands блокують conversation, потім змінюють escalation. `removeMember`/demotion блокують membership, потім `releaseAssignments` оновлює escalation, і лише потім conversation. Конкурентний resolve може тримати conversation і чекати escalation, тоді як member cleanup тримає escalation і чекає conversation. PostgreSQL перерве одну транзакцію; retry для такого conflict тут немає, тож звичайні дії дають 500/rollback. ASSIGN із membership share-lock додає ще одну можливість циклу.

Виправлення: визначити спільний порядок блокувань для membership changes і lifecycle commands, обробляти множину conversation IDs у стабільному порядку, повторно перевіряти membership; або застосувати інший узгоджений concurrency protocol із bounded retries. Важливо покрити також TAKE_OVER/claim, які зараз не беруть assignee membership lock. Test з barriers: одночасні remove/demote та resolve/assign/claim завершуються детерміновано, без deadlock і без активного assignee, якого вже видалено.

## Перевірки і межі висновку

- Backend unit: 17 suites, 74 tests — passed (`pnpm exec jest --runInBand`).
- Inbox e2e: 10 tests — passed на ізольованих PostgreSQL/Redis; міграції застосувалися на порожню test DB.
- Conversation/escalation e2e: ще 24 tests — passed. У логах були помилки background outbox (відсутній рядок / connection closed) під час тестового cleanup; assertions suite завершилися успішно. Це не перевірка production fault recovery.
- Dashboard: 7 unit tests — passed; `pnpm exec tsc --noEmit` — passed.
- Widget: 20 source tests — passed (`pnpm test`).
- Browser: перевірено поточний DOM і console у відкритому локальному Conversations; defect №1 підтверджений живим UI. Повний desktop/mobile browser regression suite не запускався.
- Інші findings підтверджені аналізом відповідних шляхів коду; спеціальні race/UI regression tests для них у межах цього рев’ю не додавалися.
- High-load readiness не підтверджено. Доданий read-path benchmark не покриває writes, reconnect storm, Redis faults і resource saturation; це також прямо вказано у `backend/test/load/results-2026-10-31.md`.
- Production build та migration на великій populated DB у цьому рев’ю не запускалися.
