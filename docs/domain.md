# Domain & business rules

## Glossary

| Term | Meaning |
|---|---|
| **ЖК** (`jks`) | Residential complex. Everything (storage rooms, tariff, users, requests) belongs to exactly one ЖК |
| **ОСИ** | Building owners' association, the **admin** role. One ОСИ admin manages one ЖК |
| **Оператор платформы** | The **superadmin** role (us). Creates ЖК and their ОСИ accounts in `/platform`; has no ЖК and can't use ОСИ pages |
| **Кадастровый номер** | ЖК: `21:319:021:848:8`. Premises: the ЖК number + `:unit`, e.g. `21:319:021:848:8:ВП-2`. Used to find a resident's ЖК |
| **Житель** | Resident, the **resident** role. Rents storage rooms in their own ЖК |
| **Кладовка** (`storages`) | A storage room: number, area (м²), floor, entrance |
| **Аренда** (`rentals`) | A rental of one storage room by one resident for N months at a fixed monthly price |
| **Тариф** (`tariffs`) | Monthly price in ₸ **per m²** in this ЖК, a whole number from 1 to 1 000 000 (400 otherwise, also for the preview). Saving it and creating the recalc requests is one transaction. A room's monthly price = `round(area × tariff)`, fixed into the rental when it is booked or renewed |
| **Заявка** (`requests`) | Something the ОСИ must act on, or a resident must answer (refund, early termination, tariff choice) |
| **Долг** | Money owed for an overdue rental: every started day after `ends_at` costs `price_per_month / 30`. For a rental released for debt: frozen at the release + termination costs |
| **ИИН** | 12-digit Kazakh personal ID number, used as the resident's login |

## Roles

| | Resident (`resident`) | ОСИ (`admin`) |
|---|---|---|
| Sees | storage rooms of their ЖК, **their own** rentals, payments, requests, notifications | everything in **their** ЖК |
| Can | book + pay, choose extend/refund, ask for early termination, name a successor (transfer) | create, edit and delete storage rooms; set their photo; see who rented a room before; set the tariff; cancel or release rentals; resolve requests; see dashboards |
| Logs in with | ИИН (also phone / email) | phone / email / ИИН |

Users of one ЖК can never see or change anything in another ЖК. See [security.md](security.md).

The **platform operator** (`superadmin`) belongs to no ЖК. In the super-admin panel (`/platform`) they list all ЖК with counts, create a ЖК together with its first ОСИ account, edit a ЖК's name, address and cadastral number, add more ОСИ accounts and reset an ОСИ's password. They see no rentals, payments or residents' data. The first superadmin comes from env (see [operations.md](operations.md)).

## User agreement (consent)

- The product owner wrote two agreements in Russian and Kazakh: **«Пользовательское соглашение и правила аренды кладовых»** for residents, and **«Регламент использования сервиса для ОСИ»**. They live in `backend/internal/legal/texts/`, can be read at `/terms/resident_terms` and `/terms/osi_rules`, and are linked from the profile and from Настройки.
- **Residents** tick «Я принимаю…» at **registration** and at **every payment and renewal**. Per the product owner, that tick at payment *is* the rental contract. The checkbox opens the full text with a Русский / Қазақша switch.
- **ОСИ** see a full-screen prompt in the admin panel until they accept the current version of the regulation.
- Each acceptance is stored in `agreement_acceptances` with user, document, version, context (`registration`/`payment`/`renewal`/`prompt`), rental, IP, browser and time, as evidence.
- **Changing a text:** edit the file and bump its version in `legal.go`. Residents accept the new version at their next payment; ОСИ are prompted again.

## Who may rent

Per the user agreement (п. 2.1), only **owners of a flat or commercial premises** in the ЖК may rent. This covers individuals and companies; one owner may rent several rooms. Flat tenants and outsiders may not.

- **Ownership comes from egov** (tester, 2026-11-30). At registration the user only says whether they act as a person or **represent a company**. A company representative adds the company's **БИН** (12 digits) and name; the ИИН stays the representative's own. An ИП registers as a person, since its БИН is the ИИН. The server asks the state real-estate register which premises the ИИН (or the БИН) owns. Nobody types a cadastral number.
- **Re-checked at every login** (`service/ownership_recheck.go`): if the register no longer lists the resident in their ЖК, `users.ownership_lost_at` is set. They can still log in and see their rental, but booking, renewal and payment answer 403. The ОСИ gets an `ownership_lost` notification with a link to the rental, and decides when to free the room. Freeing it changes nothing for the former owner: they stay without access until the register lists them again. If a later login finds them in the register again, the mark goes away. No answer from the register, or a ЖК without a cadastral number, changes nothing. A session that is already open isn't re-checked until the next login.
- The account is **active right away**. There is no ОСИ approval: if egov says you own premises in the ЖК, you may rent.
- No premises in a connected ЖК → 400 «По данным egov у вас нет квартиры или помещения…», and no account is created. If egov doesn't answer → 503 «Не удалось проверить собственность через egov…».
- The ОСИ can still **Заблокировать** on **Жители** (`/admin/residents`): existing rentals stay, but no new bookings or renewals. **Разблокировать** undoes it.
- **Legacy accounts** created before the egov check may still be `pending`/`rejected`. They can't book (403 «Собственность не подтверждена…») and see a banner with **«Проверить через egov»** (`PUT /me/verification`). If egov finds premises in their ЖК, they become `active`.
- **Successor (transfer)**: the ИИН a tenant names as the new owner must own premises in the same ЖК per egov (400 otherwise).

### egov register (`backend/internal/egov`)

- `egov.Registry.OwnedPremises(ИИН/БИН)` → the cadastral numbers of the premises owned. The service keeps the ones whose ЖК part matches a connected ЖК (`jks.cadastral_number`).
- **Playing egov's part (stub only)**: on «Жители» the ОСИ of the test ЖК can press «Имитировать продажу помещения» / «Вернуть право собственности» (`PUT /residents/:id/egov-test`, stored in `egov_test_rights`). It changes only the stub's answer; the app reacts at the resident's next login, as with a real register. With another register the switch is hidden and the endpoint answers 403.
- **None (`EGOV_REGISTRY=none`)**: the default where payments are real. It never answers, so nobody new can register and nobody loses access.
- **Stub (`EGOV_REGISTRY=stub`, the default in development and with `FAKE_PAYMENTS`; refused at startup with real payments)**: every ИИН/БИН owns one flat in the **test ЖК**: `<test ЖК cadastral>:<n>`, where n is 1–300, derived from the last 4 digits. The test ЖК is `EGOV_STUB_JK_CADASTRAL`, or else the oldest ЖК that has a cadastral number. An ИИН/БИН ending in `0000` owns nothing, to test refusals. **Testing only**: anyone can register.
- **Real register (to do)**: the Smart Bridge service `GbdrnRealtyInfoByPerson` (НАО «Правительство для граждан», «сведения об объектах недвижимости по ИИН/БИН»). It needs:
  - sb.egov.kz registration with the company ЭЦП;
  - an approved application;
  - a network setup (VPN), and a GOST transport certificate or mTLS;
  - connection to КДП (the citizen's consent to personal data access);
  - an ИБ test protocol before production.

  The test environment opens only after approval. Implement it as another `egov.Registry` and select it in `cmd/server` (`configureEgov`).

## Registration & login (IIN flow)

1. The resident types their ИИН (an ОСИ or the platform operator types an email). The app calls `POST /auth/iin-status`.
   - **Known ИИН**: ask for the password.
   - **Unknown ИИН**: go to `/auth/register?iin=…`, the "Вы впервые входите в систему. Придумайте пароль." screen. It asks for name, phone, owner type (person / company + БИН), and the password twice.
2. **The ЖК is found from egov** (since 2026-11-30). egov returns e.g. `21:319:021:848:8:ВП-2`; the ЖК is the one whose `jks.cadastral_number` is `21:319:021:848:8`. The last facet is the unit: digits mean a flat (`154`), anything else a non-residential premises (`ВП-2`, `НП-14`). The rules live in `backend/internal/cadastral`. Premises fields sent by the client are ignored. An old QR link (`jk_id`) only picks the ЖК when the owner has premises in several.
3. The ЖК's cadastral number is set by the platform operator, or by the ОСИ in **Настройки** (`PUT /jks/:id`). The ОСИ can change it only while the ЖК has no residents; otherwise an ОСИ could pull another building's owners into its ЖК. Without a number, nobody can register into that ЖК.
4. Validation: the ИИН must be exactly 12 digits (the checksum is not verified yet), the password at least 6 characters, and the phone and ИИН unique. Errors are in Russian.
5. **Android app**: opens on the login screen (or the user's home if a session is stored). The marketing landing is website-only.

Password reset: the ОСИ sets a temporary password on «Жители», and the resident must change it at the next login.

## Booking & payment

![booking](diagrams/booking-payment-flow.svg)

| Step | Rule |
|---|---|
| Lock | Only a `free` storage room can be locked. The hold lasts the ЖК's **lock duration**: set by the ОСИ in Настройки (1–60 min, default 2; `jks.lock_minutes`). A second resident gets 409 "ожидается подтверждение оплаты". **One unpaid hold per resident**: a second live hold → 409 «У вас уже есть неоплаченная бронь…» (checked inside the lock transaction under a row lock on the user, so parallel taps can't get around it) |
| Invoice | `POST /payments` with `rental_id` (+ optional Kaspi phone). The amount is `price_per_month × months`, **computed on the server**. The hold is extended to **10 minutes** (`service.PaymentWindow`) |
| Paid | The webhook sets the rental to `active`, `starts_at = now`, `ends_at = now + months`, `total_paid = amount`, and the storage room to `occupied`. Repeated webhooks are no-ops |
| Paid late | If the hold expired but the storage room is still free, the rental is activated anyway |
| Paid, room taken | Someone else rents the room (an **overdue** tenant included — a late webhook never evicts anyone) or holds a live booking. The rental is not activated. A **payment_refund** request is opened for the ОСИ. Exception: a handover to the payer by ИИН while the current paid period is still running (a payer with no ИИН on file never matches a handover) |
| Not paid | Invoice `cancelled` / `expired` / `error` → payment `failed`. The hold runs out → storage room `free` |

## Rental lifecycle

![lifecycle](diagrams/rental-lifecycle.svg)

- **Overdue** is not a separate status. It is an `active` rental whose `ends_at` has passed. The storage room stays `occupied` (the resident's things are inside). Reminders and debt warnings go out, and the ОСИ decides what to do.
- ОСИ actions:
  - **cancel** (any active rental);
  - **release-overdue** (rental → `expired`, room → `free`, with a termination record). The debt does **not** disappear: it is frozen at the release moment (`price_per_month / 30` × started days from `ends_at` to the release) plus the recorded `costs`, and keeps showing in «Начисления», «Задолженности» and the dashboard total. There is no «settled» mark yet: the ОСИ collects it outside the app;
  - **force-release** (clear a stuck hold).
- The UI shows an unpaid expired hold as "Бронь истекла". The cost of a hold is shown as `price × months`; once paid, it's `total_paid`.

## Renewal (продление)

- Any **active** rental can be renewed by its tenant, **overdue included**: «Оплатить продление» on the rental page → choose 1/3/6/12 months → Kaspi invoice (`POST /rentals/:id/renew`).
- The price is the **current** tariff: `round(area × tariff) × months`. After payment the rental's `price_per_month` becomes that price.
- When paid: `ends_at += months` **from the current end date**, not from today. An overdue tenant therefore pays for the overdue time first. `total_paid += amount`, `months += months`.
- Not allowed while a transfer to a successor is pending (409).
- Not allowed while the tenant's **early termination** request is open (409 «Подана заявка на досрочное расторжение…»).
- **One invoice at a time**: while a renewal invoice sent less than 30 minutes ago is still pending, another one is refused (409 «Счёт на продление уже отправлен в Kaspi…»), so a double tap can't produce two invoices that both extend the rental. A failed or older invoice doesn't block. Checked under a row lock on the rental.
- If the rental was ended (cancelled or released) before the money arrived, it is not revived. A `payment_refund` request is opened instead.

## Remaining value

Several rules need "how much of what was paid is still unused" (early termination, ОСИ cancel, the refund option of a tariff decrease and its preview). Each rental keeps an **anchor**: the unused time was worth `V` ₸ at moment `A`, and the value runs down evenly to 0 at `ends_at`:

```
remaining value = V × (ends_at − now) / (ends_at − A)      clamped to [0, V]
```

| Event | Anchor after it |
|---|---|
| Paid booking (fresh rental) | none stored: `V = total_paid`, `A = starts_at`. So an N-month rental at price P is worth exactly **P × N** at the start and **0** at the end |
| Renewal paid | `V = remaining value now + renewal amount`, `A = now` (or the old `ends_at` if the rental was overdue: that overdue time is already used up) |
| Tariff decrease | `V = remaining value now × new/old` (the difference moves to the request), `A = now` |
| Tenant chooses **extend** | `V = remaining value now + amount` (the amount is now time), `A = now` |
| Tenant chooses **refund** | unchanged: the amount is paid back |

Stored in `rentals.value_left` / `rentals.value_at` (NULL = no anchor yet). Rentals extended or refunded before this rule (2026-11-22) keep their old anchor and may still be over-valued; the ОСИ checks such an amount before approving.

Worked examples (QA, 2026-11-22; the tenant answers on the day of the reduction):

- 15 000 ₸ for 6 months, 3 months used, tariff halved, **extend**: remaining value was 7 500 ₸ at the choice, so the anchor is `V = 7 500`, `A = now`, `ends_at` = now + 6 months. Early termination right away returns **7 500 ₸** (the old formula returned 10 000).
- 24 000 ₸ for 6 months, 5 months left (≈ 19 912 ₸), tariff halved, **refund** (≈ 9 956 ₸ owed): anchor `V ≈ 9 956`, `A = now`. A later early termination returns ≈ 9 956 ₸ × (time left / time left at the choice), not 11 652.
- 10 000 ₸ for 2 months, half used (5 000 left), then a 1-month renewal at 6 000 ₸: remaining value right after it = **11 000 ₸**.

## Tariff change

![requests](diagrams/requests-flow.svg)

- **Increase**: existing rentals keep their price until they end. Residents get a `tariff_changed` notification.
- **Decrease**: before saving, the ОСИ sees a preview: how many rentals are affected and the total difference (`GET /jks/:id/tariff/preview?amount=`). When saved, each active rental with time left whose new monthly price is still at least 1 ₸ (a tiny room at a tiny tariff can round to 0, which can't stretch the term) gets a **tariff_recalc** request in status `awaiting_choice`. The resident picks one of two options:
  - **The difference is fixed on the day of the reduction**: `amount = unused value × (1 − new/old)`, stored on the request with the numbers it came from (`unused_value`, `ends_before`). Both options are worth that amount, however late the tenant answers.
  - **The rental is repriced at once**: on the day of the reduction `price_per_month = new` and the remaining value drops by the difference, which is kept on the request. So nothing that happens before the answer loses it:
    - another **reduction** asks one new question for both differences (`carried_amount` = the earlier one; the old request becomes `superseded`);
    - an **increase**, or a reduction that doesn't affect the rental (overdue, for example), leaves the question as it is;
    - a **renewal** only adds its own money;
    - if the rental **ends** unanswered (ОСИ cancel, release for debt, handover), the difference becomes an open refund.
  - **extend**: `ends_at += amount ÷ (new price / 30)` days. Applied immediately, request `done`, the new end stored in `ends_after`. The ОСИ gets «Арендатор выбрал продление по тарифу».
  - **refund**: the request becomes `open` with the same amount. The ОСИ gets «Новая заявка: возврат разницы по тарифу», returns the money and presses «Деньги возвращены» (approve); only then `total_paid −= amount`. Until then the rental shows `total_paid` unchanged and `refund_pending` = the amount. The ОСИ **cannot reject** it (409): the tenant already gave up the extension. The refund stays open (owed) even if the rental ends before it is paid.
  - **Example** (tester, 2026-11-21): 6 750 → 6 300 ₸, 728 ₸ owed. 728 ÷ 210 ₸ a day ≈ 3.5 days: 9 Jan → 12 Jan. Until December 2026 the extension was recomputed from the day the page was opened, so it shrank (10 Jan) while the refund stayed 728 ₸.
- **Late invoice**: sent before a reduction, paid after it (renewal or first booking). The rental goes to the current price and the tenant gets the same question about `(invoice price − current price) × months`, added to any unanswered difference (`requests.late_invoice`). Only the tariff on the day of the payment counts, at the area the unit was booked with (`rentals.booked_area`). After an increase the invoice keeps its price.
- Saving the **same** tariff again changes nothing: no history row, no new questions.
- **Log**: Настройки → «История изменений» lists every tariff change with its date (`GET /jks/:id/tariff/history`); «Заявки» shows the calculation for each tenant.
  - **Refunds chosen before 2026-11-22** had already lowered `total_paid` at choice time. They carry `requests.refund_deducted = true` (set by the migration for every row that existed when the column was added), so approval doesn't deduct them a second time. While open, the rental shows them like a new refund (`total_paid` with the amount added back, plus `refund_pending`). A still-unanswered old request is answered under the new rule (the choice clears the flag).
- **Early termination and a tariff refund never pay the same money twice** (code review 2026-11-22). The termination amount is the whole remaining value, so:
  - a rental with an **open early termination** gets no tariff_recalc request (and is not in the preview); an older unanswered one can't be answered: 409 «Подана заявка на досрочное расторжение — перерасчёт по тарифу недоступен…»;
  - while a tariff_recalc for the rental is **awaiting_choice**, early termination is refused: 409 «Сначала выберите вариант перерасчёта…». Chosen over superseding the question: nothing is decided for the tenant, and the answer is applied first. After **refund**, the remaining value is re-anchored without the refund, so termination returns only the rest (refund + termination = the unused value); after **extend**, termination returns the unchanged remaining value.
- **How the ОСИ sees it:** «Заявки» shows unanswered requests (`awaiting_choice`) in a separate block, «Ждем ответа арендатора». Once the tenant answers, the item leaves that block and appears as the tenant's заявка: «Возврат разницы после снижения тарифа» (to act on) or «Продление срока после снижения тарифа» (already applied, closed). It is the same DB row, shown differently.

## Early termination

- The resident clicks «Досрочное расторжение» (with an optional comment, up to 1000 characters). This creates an **early_termination** request (`open`) with `amount` = remaining value. Only one open request per rental is allowed.
- Refused (409 «Сначала выберите вариант перерасчёта…») while a tariff decrease for the rental is still unanswered (see "Tariff change").
- Refused (409 «Счёт на продление ещё ожидает оплаты…») while a renewal invoice for the rental, sent less than **30 minutes** ago (`repository.RenewalPendingWindow`), is still pending.
- **A renewal paid after the request was filed** (an older Kaspi invoice paid late) does not extend the rental: the money goes to a `payment_refund` request, as when the rental has ended. So the amount the ОСИ approves stays correct, and the renewal is returned whether the ОСИ approves or rejects. (Chosen over recomputing the amount at approval: one rule, no hidden change of an amount the tenant already saw.)
- The ОСИ can **approve**: the rental becomes `cancelled`, `ends_at = now`, the storage room becomes `free`, and the ОСИ refunds the amount. Or **reject**, with a comment.

## Transfer to another resident (by ИИН)

- The current tenant (or the ОСИ) sets `transfer_to_iin` on an occupied storage room (`PATCH /storages/:id/transfer`), **at any time during the rental** (or after it ended). `transfer_until` = rental `ends_at` + **14 days**. The tenant's own ИИН → 400 «Нельзя передать кладовку текущему арендатору…».
- Only the resident with that ИИН can book this storage room while the window is open.
- **Debt first** (owner, 2026-11-22): while the current rental is overdue (`active` and `ends_at` passed, i.e. it has a debt), the successor's booking is refused: 409 «Предыдущий арендатор не оплатил задолженность…». The overdue tenant can still renew (pay the debt) despite the pending transfer; a tenant who is not overdue can't renew while the transfer is pending (409).
- When the successor pays, the previous rental ends **now** (`expired`, `ends_at = now`); its unused part (remaining value) is owed back to the previous tenant as a `payment_refund` request («Кладовка передана новому арендатору…»), and its pending requests are closed.
- If the successor's booking is paid after the previous rental became overdue (the 10-minute payment window crossed `ends_at`), the room counts as taken and the successor's money goes to a `payment_refund`.

## Storage editing rules

- Bounds (400 otherwise; same in the admin form, `frontend/src/app/core/utils/storage-form.ts` ↔ `backend/internal/service/limits.go`): number 1–50 characters; area 0.01–10 000 м², checked **after** rounding to 2 decimals (0.0001 → 0.00 is refused, so a room can't cost 0 ₸); floor −10…200; entrance 0…100.
- Room numbers are unique per ЖК (case- and space-insensitive) → 409.
- Number, area, floor and entrance of a room that is not `free` cannot be changed → 409.
- Creating a storage room always uses the admin's own ЖК, whatever the body says.
- **Photo:** one per room. The ОСИ can add, replace or remove it at any time, also while the room is rented. Every resident of the ЖК sees it on the room's page.

## Rental history of a room

Only the ОСИ of the ЖК sees it, in the storage card (`GET /storages/:id/history`). Residents get neither the data nor a hint that it exists.

- **Only rentals that really ran.** An unpaid booking also ends as `expired` or `cancelled`, so the status proves nothing. A rental counts when it is `active`, has `total_paid > 0` (set only when a rental starts), or has a `tariff_recalc` request (only running rentals get one; its refund can bring `total_paid` back to 0). A successful payment alone does not count: money that came after the room was taken is returned.
- **How it ended** is shown only as far as it is recorded: released for debt (`terminations`), early termination (the resolved request), cancelled by the ОСИ (status `cancelled` without such a request; the date comes from the notice to the tenant), handed over to a successor (its `payment_refund`). Anything else is «Завершена, причина не записана», with no end date.
- Name, phone and premises are the tenant's **current** profile, not a copy from the time of the rental.

## Known gaps

- **Company owners (before the real register goes live):** the БИН is taken from the user, and nothing yet checks that this ИИН may represent the company. The real integration must check the representative (ГБД ЮЛ: director or authorised person) before trusting the БИН. Without that check, anyone could type a public БИН.
- The real egov register (Smart Bridge) isn't connected yet; the **stub** confirms everyone (see "egov register").
- Refunds are tracked as requests. The money itself is returned manually by the ОСИ; ApiPay refund isn't automated.
