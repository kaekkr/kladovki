# API reference

Base path: **`/api/v1`** (configurable with `API_PREFIX`). All bodies are JSON. Errors look like `{"error": "<message in Russian>"}`.

**Auth.** After login the server sets an HTTP-only JWT cookie (`access_token`). It also accepts `Authorization: Bearer <token>`, which the Android app uses.

**Legend**

| Mark | Meaning |
|---|---|
| — | public |
| 🔑 | any logged-in user |
| 🛡 | ОСИ admin only |
| 🌐 | platform operator (`superadmin`) only |
| ЖК | the resource must belong to the caller's own ЖК (otherwise 403) |

Source of truth: [`backend/internal/handlers/router.go`](../backend/internal/handlers/router.go).

## User agreements

The texts live in `backend/internal/legal/texts/` (Russian + Kazakh). Each document has a version (`legal.go`).

| Method | Path | Who | Body / notes |
|---|---|---|---|
| GET | `/legal/:doc?lang=ru\|kk` | — | `{doc, version, lang, title, text}`; `doc` = `resident_terms` or `osi_rules` |
| GET | `/legal/status` | 🔑 | `{resident_terms: {version, accepted}, osi_rules: {…}}` for the caller |
| POST | `/legal/accept` | 🔑 | `{doc, version}`. Residents may accept only `resident_terms`, ОСИ only `osi_rules` (403 otherwise); 400 if the version is old |

`/auth/register`, `/payments` and `/rentals/:id/renew` require **`accepted_terms_version`** equal to the current `resident_terms` version, otherwise **400**. Every acceptance is stored in `agreement_acceptances`.

## Auth

| Method | Path | Who | Body / notes |
|---|---|---|---|
| POST | `/auth/iin-status` | — | `{iin}` → `{registered: bool}`. Step 1 of the IIN login. It never says whether the ИИН owns property |
| POST | `/auth/login` | — | `{login, password}`. `login` = ИИН, phone or email. 401 means bad credentials; 503 means the DB is unavailable |
| POST | `/auth/register` | — | `{iin, full_name, phone, password, jk_id?, owner_type (person\|company), company_bin?, company_name?}`. First login of a resident. The premises and the ЖК come from egov (by ИИН, or by БИН for a company); the account is **active**. 400 if egov finds no premises in a connected ЖК, 503 if egov is unavailable, 409 if the ИИН or phone is taken |
| POST | `/auth/logout` | — | Clears the cookie; a valid token also revokes all sessions of that user |
| GET | `/auth/me` | 🔑 | The current user, including `status` (`pending`/`active`/`rejected`/`blocked`), `review_comment`, `ownership_lost`, and the property fields |
| PUT | `/me/password` | 🔑 | `{current_password, new_password}`. Ends every session of the user and starts a new one for the caller: new cookie, plus `access_token` in the body when `X-Kladovki-Client: native` |
| PUT | `/me/phone` | 🔑 | `{phone, current_password}`. The phone Kaspi invoices go to, stored as `+7XXXXXXXXXX`. 400 bad phone / no password, 403 wrong password, 409 number taken (any spelling), 429 per-IP limit |

- `login` is looked up by type: 12 digits → ИИН, contains `@` → email, otherwise → phone. `phone` at registration must be a Kazakhstan number (`+7XXXXXXXXXX`, `8XXXXXXXXXX`, `7XXXXXXXXXX`); it is stored as `+7XXXXXXXXXX`; anything else is 400.
- Rate limits answer **429** `{"error": "…", "code": "rate_limited"}` with `Retry-After` (see [security.md](security.md#rate-limits)).
- While `must_change_password` is true, every 🔑 route except `GET /auth/me`, `PUT /me/password`, `GET /legal/status` and `POST /legal/accept` answers **403** `{"code": "password_change_required"}`.
- A token stops working (401) after logout, a password change or reset, or when the user is deleted.

## ЖК & tariff

| Method | Path | Who | Body / notes |
|---|---|---|---|
| GET | `/jks/:id` | 🔑 ЖК | Name and address |
| GET | `/jks/:id/tariff` | 🔑 ЖК | `{amount}` ₸ per m² per month |
| PUT | `/jks/:id/tariff` | 🛡 ЖК | `{amount}` → `{recalc_requests: n}`. A decrease creates tariff_recalc requests |
| GET | `/jks/:id/tariff/preview?amount=` | 🛡 ЖК | `{affected_count, total_difference}` for a planned decrease |
| GET | `/jks/:id/tariff/history` | 🛡 ЖК | `[{id, amount, changed_at}]`, newest first |
| GET | `/jks/:id/rental-settings` | 🔑 ЖК | `{lock_duration_minutes}` |
| PUT | `/jks/:id/rental-settings` | 🛡 ЖК | `{lock_duration_minutes: 1–60}`; 400 outside the range |

## Storage rooms

| Method | Path | Who | Body / notes |
|---|---|---|---|
| GET | `/storages/jk/:jk_id` | 🔑 ЖК | All storage rooms of the ЖК with status. `photo_version` is present only when the room has a photo |
| GET | `/storages/:id` | 🔑 ЖК | One storage room |
| POST | `/storages` | 🛡 | `{number, area, floor, entrance}`. The ЖК is taken from the token. 409 if the number is taken |
| PUT | `/storages/:id` | 🛡 ЖК | `{number, area, floor, entrance, status}`. 409 when changing the details of a room that isn't free |
| DELETE | `/storages/:id` | 🛡 ЖК | |
| PATCH | `/storages/:id/transfer` | 🔑 ЖК | `{iin}`. Name a successor. Only the current tenant or the ОСИ |
| GET | `/storages/:id/history` | 🛡 ЖК | Who rented the room, newest first, without unpaid bookings: `[{rental_id, user_name, user_phone, owner_type, premises_kind, premises_number, company_name, starts_at, paid_until, outcome, ended_at}]`. `outcome`: `active`, `early_termination`, `cancelled`, `released_for_debt`, `handed_over`, `ended` (reason not recorded). `ended_at` is `null` when not recorded |
| GET | `/storages/:id/photo` | 🔑 ЖК | The photo (`image/jpeg`) with an `ETag`; 304 when unchanged, 404 without a photo |
| PUT | `/storages/:id/photo` | 🛡 ЖК | The body is the JPEG itself, at most 1600 px on the long side. Returns `{photo_version}`. 400 for anything else, 413 over 1 MB. Works for a rented room |
| DELETE | `/storages/:id/photo` | 🛡 ЖК | |

## Rentals

| Method | Path | Who | Body / notes |
|---|---|---|---|
| GET | `/rentals/my` | 🔑 | The caller's rentals |
| GET | `/rentals/:id` | 🔑 | Owner or the ОСИ of that ЖК |
| POST | `/rentals/lock` | 🔑 | `{storage_id, months}`. Hold for the ЖК's lock duration (default 2 min); 409 if not free |
| POST | `/rentals/:id/renew` | 🔑 owner | `{months (1–120), phone?}` → 201 payment `{id, amount, …}`. Kaspi invoice at the **current** tariff; when paid, `ends_at += months` from the current end. 409 if the rental isn't active or a transfer is pending. In development it is applied immediately |
| POST | `/rentals/:id/terminate` | 🔑 owner | `{comment?}` → an early_termination request |
| GET | `/rentals/jk/:jk_id` | 🛡 ЖК | All rentals in the ЖК |
| GET | `/rentals/storage/:storage_id` | 🛡 ЖК | The active rental of a storage room, with the tenant's property, `ownership_lost` and the unanswered `tariff_choice` |
| PATCH | `/rentals/:id/cancel` | 🛡 ЖК | Cancel a rental; the room becomes free |
| PATCH | `/rentals/:id/force-release` | 🛡 ЖК | Clear a stuck hold |
| PATCH | `/rentals/:id/release-overdue` | 🛡 ЖК | End an overdue rental; the room becomes free |
| POST | `/rentals/confirm-payment` | 🔑 | **Development only** (`APP_ENV=development`): activate without paying. Not registered in production |

## Payments

| Method | Path | Who | Body / notes |
|---|---|---|---|
| POST | `/payments` | 🔑 owner | `{rental_id, phone?}`. Creates the Kaspi invoice. The server computes the amount. Hold → 10 min |
| GET | `/payments/my` | 🔑 | The caller's payments |
| GET | `/payments/jk/:jk_id` | 🛡 ЖК | All payments in the ЖК |
| POST | `/payments/webhook` | ApiPay | Requires `X-Webhook-Signature: sha256=<hmac>`. See [payments.md](payments.md) |

## Requests (заявки)

| Method | Path | Who | Body / notes |
|---|---|---|---|
| GET | `/requests/my` | 🔑 | The caller's requests |
| POST | `/requests/:id/choice` | 🔑 owner | `{choice: "extend" \| "refund"}` for a tariff_recalc request |
| GET | `/requests/jk/:jk_id` | 🛡 ЖК | All requests of the ЖК. A tariff_recalc also has `unused_value`, `carried_amount`, `late_invoice`, `ends_before`, `extend_until` |
| GET | `/requests/open-count` | 🛡 | `{open}` for the nav badge |
| PATCH | `/requests/:id/resolve` | 🛡 ЖК | `{action: "approve" \| "reject", comment?}` |

## Notifications

| Method | Path | Who | Body / notes |
|---|---|---|---|
| GET | `/notifications` | 🔑 | The latest notifications of the caller |
| GET | `/notifications/unread-count` | 🔑 | `{unread}` |
| POST | `/notifications/read-all` | 🔑 | |
| POST | `/notifications/:id/read` | 🔑 | |
| GET | `/me/channels` | 🔑 | Which channels reach me: `{email, telegram, sms, whatsapp, telegram_available}` |
| POST | `/me/telegram/link` | 🔑 | `{url}`, a `t.me/<bot>?start=<token>` deep link (valid 1 day). 503 if the bot isn't configured |
| DELETE | `/me/telegram` | 🔑 | Unlink Telegram |
| POST | `/telegram/webhook` | Telegram | Requires `X-Telegram-Bot-Api-Secret-Token`. Handles `/start <token>` |

## Residents

Only owners of a flat or commercial premises may rent (user agreement п. 2.1). egov confirms ownership at registration, so new users are `active`. `pending`/`rejected` exist only on accounts from before the egov check; for them and for `blocked` users, `/rentals/lock`, payments and `/rentals/:id/renew` return **403**.

| Method | Path | Who | Body / notes |
|---|---|---|---|
| GET | `/residents/jk/:jk_id?status=` | 🛡 ЖК | Residents of the ЖК, optionally by status |
| GET | `/residents/pending-count` | 🛡 | `{pending}` (legacy accounts; no longer shown in the UI) |
| GET | `/residents/egov-test` | 🛡 | Test deployments (egov stub): `{available, former_owner_ids}` |
| PUT | `/residents/:id/egov-test` | 🛡 ЖК | `{owns}`: what the stub answers about this resident from now on. 403 with any other register |
| PATCH | `/residents/:id/approve` | 🛡 ЖК | Unblock: only from `blocked` (409 otherwise). It never activates an account egov hasn't confirmed |
| PATCH | `/residents/:id/reject` | 🛡 ЖК | `{comment}`, **required**. Only from `pending` (legacy); not shown in the UI |
| PATCH | `/residents/:id/block` | 🛡 ЖК | `{comment?}`. Only from `active` (409 otherwise). Existing rentals stay; no new bookings or renewals |
| PUT | `/me/verification` | 🔑 | `{owner_type, company_bin?, company_name?}`. A pending or rejected user asks egov again; premises in their ЖК → `active`. 400 if not found or in another ЖК, 503 if egov is unavailable, 409 if already active |
| PUT | `/jks/:id` | 🛡 own ЖК | `{name, address, cadastral_number}`. The ОСИ edits its ЖК. Same 400/409 rules as `/platform/jks/:id`. The cadastral number can change only while the ЖК has no residents (409 otherwise; then only the platform operator can change it) |

## ОСИ dashboard

All are 🛡 and scoped to the admin's ЖК.

| Method | Path | Returns |
|---|---|---|
| GET | `/dashboard/stats` | received (+ change), debt, debt_apartments, occupied/total storage rooms, active/new rentals |
| GET | `/dashboard/revenue` | Revenue by month |
| GET | `/dashboard/attention` | Rentals needing action (ending soon, overdue) with tenant contacts |
| GET | `/dashboard/activity` | Recent events |
| GET | `/dashboard/occupancy` | Free / occupied / locked breakdown |

## Platform (super-admin panel)

All are 🌐. A superadmin has no ЖК, so every ОСИ / ЖК-scoped route above answers 403 for them. Temporary passwords are 10 characters, returned **once**, and the account gets `must_change_password = true`.

| Method | Path | Body / notes |
|---|---|---|
| GET | `/platform/jks` | `[{id, name, address, cadastral_number, owner_id, created_at, storages_count, admins_count, residents_count}]`, newest first |
| POST | `/platform/jks` | `{name, address, cadastral_number?, admin: {full_name, email, phone}}` → 201 `{jk, admin: {id, full_name, email, phone, jk_id, created_at, must_change_password}, temporary_password}`. ЖК and its first ОСИ are created in one transaction. 400: empty/too long fields, bad email, cadastral not like `21:319:021:848:8`; 409: cadastral, email (case-insensitive) or phone taken |
| GET | `/platform/jks/:id` | One ЖК with the counts; 404 if unknown |
| PUT | `/platform/jks/:id` | `{name, address, cadastral_number}` (empty cadastral clears it) → the ЖК with counts. Same 400/409 rules |
| GET | `/platform/jks/:id/admins` | ОСИ accounts of the ЖК `[{id, full_name, email, phone, jk_id, created_at, must_change_password}]` |
| POST | `/platform/jks/:id/admins` | `{full_name, email, phone}` → 201 `{admin, temporary_password}` |
| POST | `/platform/admins/:id/reset-password` | → `{temporary_password}`. Only `admin` accounts; 404 otherwise |

## Misc

| Method | Path | Who | Notes |
|---|---|---|---|
| POST | `/lead` | — | `{full_name, phone, email?}` from the landing page |

## Status codes

| Code | When |
|---|---|
| 400 | Invalid body / validation (e.g. weak password, bad ИИН) |
| 401 | Not logged in / bad credentials / bad webhook signature |
| 403 | Logged in but not allowed (wrong role, other ЖК, not the owner) |
| 404 | Not found (also used for "not in your ЖК" on some reads) |
| 409 | Conflict: storage room not free, duplicate number, ИИН taken, etc. |
| 502 | ApiPay failed when creating an invoice |
| 503 | Database unavailable |
