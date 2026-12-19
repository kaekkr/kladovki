package handlers

import (
	"net/http"
	"testing"
	"time"
)

// Tester (2026-12-14): tariff 6 750 → 6 300 on 21.11, refund 728 ₸, but the
// extension offered was one day instead of 728 / 210 ≈ 3.5 days: the refund was
// fixed at the reduction, the extension shrank with every day the tenant waited.
// Both options are now worth the same money, fixed on the day of the reduction.

type tariffRequest struct {
	ID          string     `json:"id"`
	Status      string     `json:"status"`
	Amount      int64      `json:"amount"`
	UnusedValue int64      `json:"unused_value"`
	EndsBefore  *time.Time `json:"ends_before"`
	ExtendUntil *time.Time `json:"extend_until"`
}

func (e *testEnv) tariffRequests(path, userID string) []tariffRequest {
	e.t.Helper()
	r := e.do(http.MethodGet, path, userID, nil)
	if r.Code != http.StatusOK {
		e.t.Fatalf("requests: %d %s", r.Code, r.Body)
	}
	var out []tariffRequest
	r.json(e.t, &out)
	return out
}

func (e *testEnv) setTariff(amount int64) {
	e.t.Helper()
	if r := e.do(http.MethodPut, "/jks/"+e.jkA+"/tariff", e.adminA, map[string]any{"amount": amount}); r.Code != http.StatusOK {
		e.t.Fatalf("set tariff: %d %s", r.Code, r.Body)
	}
}

// papaCase: 6 750 → 6 300 ₸/month, noticed with ~49 of 91 days left, and
// answered `waited` days later.
func papaCase(e *testEnv, waited int) (rentalID string, q tariffRequest) {
	e.t.Helper()
	e.exec(`UPDATE storages SET area = 4.5 WHERE id = $1`, e.storageA)
	e.exec(`UPDATE tariffs SET amount = 1500 WHERE jk_id = $1`, e.jkA)
	rentalID = e.lockAs(e.resident, e.storageA, 3)
	e.pay(e.resident, rentalID)
	e.webhook(paidEvent(e.paymentIDFor(rentalID)), "valid")
	e.exec(`UPDATE rentals SET starts_at = now() - interval '41 days 22 hours', ends_at = now() + interval '49 days 2 hours' WHERE id = $1`, rentalID)
	e.setTariff(1400)
	// Time passes: everything that happened moves into the past.
	e.exec(`UPDATE rentals SET starts_at = starts_at - make_interval(days => $2), value_at = value_at - make_interval(days => $2), ends_at = ends_at - make_interval(days => $2) WHERE id = $1`, rentalID, waited)
	e.exec(`UPDATE requests SET created_at = created_at - make_interval(days => $2), ends_before = ends_before - make_interval(days => $2) WHERE rental_id = $1`, rentalID, waited)
	return rentalID, e.tariffRequests("/requests/my", e.resident)[0]
}

func (e *testEnv) endsAt(rentalID string) time.Time {
	e.t.Helper()
	var t time.Time
	if err := e.db.QueryRow(`SELECT ends_at FROM rentals WHERE id = $1`, rentalID).Scan(&t); err != nil {
		e.t.Fatal(err)
	}
	return t
}

// wantExtension: amount ÷ (new price / 30), as the ОСИ checks it by hand.
func wantExtension(amount, newPrice int64) time.Duration {
	return time.Duration(float64(amount) * 30 / float64(newPrice) * float64(24*time.Hour))
}

func assertExtended(t *testing.T, before, after time.Time, want time.Duration) {
	t.Helper()
	if d := after.Sub(before) - want; d > time.Second || d < -time.Second {
		t.Fatalf("extended by %v, want %v", after.Sub(before), want)
	}
}

func TestTariffExtensionIsWorthTheRefundHoweverLateTheAnswer(t *testing.T) {
	for _, waited := range []int{0, 23, 48, 55} { // 55: the paid period is already over
		e := newTestEnv(t)
		id, q := papaCase(e, waited)
		if !near(q.Amount, 728) {
			t.Fatalf("waited %d: refund offered = %d, want 728", waited, q.Amount)
		}
		before, want := e.endsAt(id), wantExtension(q.Amount, 6300)
		if want < 83*time.Hour || want > 84*time.Hour { // 728 / 210 = 3.47 days
			t.Fatalf("test data: extension %v", want)
		}
		if q.ExtendUntil == nil {
			t.Fatalf("waited %d: no extend_until offered", waited)
		}
		assertExtended(t, before, *q.ExtendUntil, want)
		if r := e.do(http.MethodPost, "/requests/"+q.ID+"/choice", e.resident, map[string]any{"choice": "extend"}); r.Code != http.StatusOK {
			t.Fatalf("extend: %d %s", r.Code, r.Body)
		}
		assertExtended(t, before, e.endsAt(id), want)
	}
}

func TestTariffRefundIsTheAmountShown(t *testing.T) {
	e := newTestEnv(t)
	_, q := papaCase(e, 23)
	if r := e.do(http.MethodPost, "/requests/"+q.ID+"/choice", e.resident, map[string]any{"choice": "refund"}); r.Code != http.StatusOK {
		t.Fatalf("refund: %d %s", r.Code, r.Body)
	}
	if got := e.adminRequests(e.adminA)[0]; got.Status != "open" || got.Amount != q.Amount {
		t.Fatalf("refund = %+v, want the %d shown to the tenant", got, q.Amount)
	}
}

// A late refund plus an early termination returns the difference since the
// reduction and the rest at the new price — never more.
func TestLateTariffRefundThenTerminationPaysOnce(t *testing.T) {
	e := newTestEnv(t)
	id, q := papaCase(e, 23)
	e.do(http.MethodPost, "/requests/"+q.ID+"/choice", e.resident, map[string]any{"choice": "refund"})
	// 26.08 of 91 days left at 20 250, now at 6 300/6 750 of the price.
	if got := e.earlyTerminationAmount(e.resident, id); got < 5410 || got > 5425 {
		t.Fatalf("termination after a late refund = %d, want ≈ 5417", got)
	}
}

// Renewing (at the new price) before answering must not lose the recalculation.
func TestTariffChoiceSurvivesARenewalInBetween(t *testing.T) {
	e := newTestEnv(t)
	id, q := papaCase(e, 10)
	_, payID, _ := e.renew(e.resident, id, 1)
	e.webhook(paidEvent(payID), "valid")
	before := e.endsAt(id)
	if r := e.do(http.MethodPost, "/requests/"+q.ID+"/choice", e.resident, map[string]any{"choice": "extend"}); r.Code != http.StatusOK {
		t.Fatalf("extend: %d %s", r.Code, r.Body)
	}
	assertExtended(t, before, e.endsAt(id), wantExtension(q.Amount, 6300))
}

// The ОСИ can check the sum: what was unused on the day of the reduction, and until when.
func TestOSISeesHowTheTariffDifferenceWasCalculated(t *testing.T) {
	e := newTestEnv(t)
	id, q := papaCase(e, 0)
	ends := e.endsAt(id)
	e.do(http.MethodPost, "/requests/"+q.ID+"/choice", e.resident, map[string]any{"choice": "extend"})
	got := e.tariffRequests("/requests/jk/"+e.jkA, e.adminA)[0]
	if got.Status != "done" || !near(got.UnusedValue, 10920) || got.EndsBefore == nil || !got.EndsBefore.Equal(ends) {
		t.Fatalf("log entry = %+v, want unused ≈ 10920 until %v", got, ends)
	}
	if got.ExtendUntil == nil || !got.ExtendUntil.Equal(e.endsAt(id)) {
		t.Fatalf("extend_until = %v, want the applied end %v", got.ExtendUntil, e.endsAt(id))
	}
	if n := kinds(e.notifications(e.adminA))["request_new"]; n != 1 {
		t.Fatalf("ОСИ notifications about the choice = %d, want 1", n)
	}
}

// The settings page sends the tariff with every save: an unchanged one must
// not restart the tenants' questions (new date, new amount) or add log rows.
func TestSavingTheSameTariffChangesNothing(t *testing.T) {
	e := newTestEnv(t)
	_, q := papaCase(e, 5)
	e.setTariff(1400)
	if again := e.tariffRequests("/requests/my", e.resident); len(again) != 1 || again[0].ID != q.ID {
		t.Fatalf("requests = %+v, want the same one %s", again, q.ID)
	}

	var log []struct {
		Amount    int64     `json:"amount"`
		ChangedAt time.Time `json:"changed_at"`
	}
	r := e.do(http.MethodGet, "/jks/"+e.jkA+"/tariff/history", e.adminA, nil)
	if r.Code != http.StatusOK {
		t.Fatalf("history: %d %s", r.Code, r.Body)
	}
	r.json(t, &log)
	if len(log) != 1 || log[0].Amount != 1400 || log[0].ChangedAt.IsZero() {
		t.Fatalf("tariff log = %+v, want one change to 1400", log)
	}
	if r := e.do(http.MethodGet, "/jks/"+e.jkA+"/tariff/history", e.adminB, nil); r.Code != http.StatusForbidden {
		t.Fatalf("another ЖК: want 403, got %d", r.Code)
	}
	if r := e.do(http.MethodGet, "/jks/"+e.jkA+"/tariff/history", e.resident, nil); r.Code != http.StatusForbidden {
		t.Fatalf("resident: want 403, got %d", r.Code)
	}
}
