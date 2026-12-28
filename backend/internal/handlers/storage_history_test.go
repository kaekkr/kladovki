package handlers

import (
	"net/http"
	"testing"
	"time"
)

type historyItem struct {
	RentalID       string     `json:"rental_id"`
	UserName       string     `json:"user_name"`
	UserPhone      string     `json:"user_phone"`
	PremisesNumber string     `json:"premises_number"`
	StartsAt       time.Time  `json:"starts_at"`
	PaidUntil      time.Time  `json:"paid_until"`
	Outcome        string     `json:"outcome"`
	EndedAt        *time.Time `json:"ended_at"`
}

func (e *testEnv) history(storageID string) []historyItem {
	e.t.Helper()
	r := e.do(http.MethodGet, "/storages/"+storageID+"/history", e.adminA, nil)
	if r.Code != http.StatusOK {
		e.t.Fatalf("history: %d %s", r.Code, r.Body)
	}
	var list []historyItem
	r.json(e.t, &list)
	return list
}

func (e *testEnv) onlyRental(storageID string) historyItem {
	e.t.Helper()
	list := e.history(storageID)
	if len(list) != 1 {
		e.t.Fatalf("history = %+v, want one rental", list)
	}
	return list[0]
}

func justNow(t *time.Time) bool { return t != nil && time.Since(*t).Abs() < time.Minute }

func TestStorageHistoryOnlyForItsOSI(t *testing.T) {
	e := newTestEnv(t)
	e.activeRental(e.resident, e.storageA)
	path := "/storages/" + e.storageA + "/history"

	// The tenant themselves, a neighbour, the ОСИ of another ЖК, the platform, nobody.
	for name, c := range map[string]struct {
		user string
		want int
	}{
		"tenant":     {e.resident, http.StatusForbidden},
		"neighbour":  {e.other, http.StatusForbidden},
		"other ОСИ":  {e.adminB, http.StatusNotFound},
		"superadmin": {e.mkSuperadmin(), http.StatusForbidden},
		"nobody":     {"", http.StatusUnauthorized},
	} {
		if r := e.do(http.MethodGet, path, c.user, nil); r.Code != c.want {
			t.Errorf("%s: %d %s, want %d", name, r.Code, r.Body, c.want)
		}
	}

	// Nothing a resident may read about units differs once a unit has a history.
	e.exec(`UPDATE storages SET status = 'free' WHERE id = $1`, e.storageA)
	keys := func(id string) int {
		var m map[string]any
		e.do(http.MethodGet, "/storages/"+id, e.other, nil).json(t, &m)
		return len(m)
	}
	if used, fresh := keys(e.storageA), keys(e.storage2); used != fresh {
		t.Fatalf("a unit with a history shows a resident %d fields, an unused one %d", used, fresh)
	}
}

func TestStorageHistoryLeavesOutUnpaidBookings(t *testing.T) {
	e := newTestEnv(t)
	if r := e.do(http.MethodGet, "/storages/"+e.storageA+"/history", e.adminA, nil); string(r.Body) != "[]" {
		t.Fatalf("a unit nobody rented: %s, want []", r.Body)
	}

	// A lapsed booking, one the ОСИ released, and one that is still held.
	lapsed := e.lockAs(e.resident, e.storageA, 1)
	e.exec(`UPDATE rentals SET ends_at = now() - interval '1 minute' WHERE id = $1`, lapsed)
	e.runExpiryWorker()
	released := e.lockAs(e.resident, e.storageA, 1)
	e.do(http.MethodPatch, "/rentals/"+released+"/force-release", e.adminA, nil)
	held := e.lockAs(e.resident, e.storageA, 1)
	if list := e.history(e.storageA); len(list) != 0 {
		t.Fatalf("unpaid bookings in the history: %+v", list)
	}

	// Paid after someone else took the unit: the payment succeeds, the rental never starts.
	e.pay(e.resident, held)
	e.exec(`UPDATE rentals SET ends_at = now() - interval '1 minute' WHERE id = $1`, held)
	e.runExpiryWorker()
	winner := e.activeRental(e.other, e.storageA)
	e.webhook(paidEvent(e.paymentIDFor(held)), "valid")
	if n := e.count(`SELECT count(*) FROM payments WHERE rental_id = $1 AND status = 'success'`, held); n != 1 {
		t.Fatalf("late payment not recorded: %d", n)
	}
	if h := e.onlyRental(e.storageA); h.RentalID != winner {
		t.Fatalf("history = %+v, want only %s", h, winner)
	}
}

// Tariff refunds lower total_paid when they are returned; the rental still took place.
func TestStorageHistoryKeepsAFullyRefundedRental(t *testing.T) {
	e := newTestEnv(t)
	id := e.activeRental(e.resident, e.storageA)
	req := e.chooseTariff(e.resident, 500, "refund")
	e.exec(`UPDATE requests SET amount = 10000 WHERE id = $1`, req.ID)
	if r := e.do(http.MethodPatch, "/requests/"+req.ID+"/resolve", e.adminA, map[string]any{"action": "approve"}); r.Code != http.StatusOK {
		t.Fatalf("approve: %d %s", r.Code, r.Body)
	}
	e.do(http.MethodPatch, "/rentals/"+id+"/cancel", e.adminA, nil)
	if n := e.count(`SELECT total_paid FROM rentals WHERE id = $1`, id); n != 0 {
		t.Fatalf("total_paid = %d, want 0", n)
	}
	if h := e.onlyRental(e.storageA); h.RentalID != id || h.Outcome != "cancelled" {
		t.Fatalf("history = %+v", h)
	}
}

func TestStorageHistoryOutcomes(t *testing.T) {
	overdue := func(e *testEnv, id string) {
		e.exec(`UPDATE rentals SET ends_at = now() - interval '75 days' WHERE id = $1`, id)
	}
	cancel := func(e *testEnv, id string) { e.do(http.MethodPatch, "/rentals/"+id+"/cancel", e.adminA, nil) }
	for name, c := range map[string]struct {
		end   func(e *testEnv, id string)
		want  string
		dated bool
	}{
		"running":            {func(*testEnv, string) {}, "active", false},
		"overdue":            {overdue, "active", false},
		"cancelled":          {cancel, "cancelled", true},
		"cancelled, overdue": {func(e *testEnv, id string) { overdue(e, id); cancel(e, id) }, "cancelled", true},
		// The notice is the only record of the date; without it the date is unknown.
		"cancelled, no notice": {func(e *testEnv, id string) {
			cancel(e, id)
			e.exec(`UPDATE notifications SET dedupe_key = NULL`)
		}, "cancelled", false},
		"early termination": {func(e *testEnv, id string) {
			e.do(http.MethodPost, "/rentals/"+id+"/terminate", e.resident, map[string]any{})
			for _, q := range e.myRequests(e.resident) {
				e.do(http.MethodPatch, "/requests/"+q.ID+"/resolve", e.adminA, map[string]any{"action": "approve"})
			}
		}, "early_termination", true},
		"released for debt": {func(e *testEnv, id string) {
			overdue(e, id)
			e.do(http.MethodPatch, "/rentals/"+id+"/release-overdue", e.adminA, map[string]any{"reason": "Долг"})
		}, "released_for_debt", true},
		// Released before termination records existed: only the status is left.
		"not recorded": {func(e *testEnv, id string) {
			e.exec(`UPDATE rentals SET status = 'expired' WHERE id = $1`, id)
		}, "ended", false},
	} {
		t.Run(name, func(t *testing.T) {
			e := newTestEnv(t)
			e.exec(`UPDATE users SET premises_number = '71' WHERE id = $1`, e.resident)
			id := e.activeRental(e.resident, e.storageA)
			c.end(e, id)
			h := e.onlyRental(e.storageA)
			if h.RentalID != id || h.UserName != "User" || h.UserPhone == "" || h.PremisesNumber != "71" ||
				h.StartsAt.IsZero() || h.PaidUntil.IsZero() {
				t.Fatalf("history = %+v", h)
			}
			if h.Outcome != c.want || (h.EndedAt != nil) != c.dated || (c.dated && !justNow(h.EndedAt)) {
				t.Fatalf("outcome %s, ended %v; want %s, dated %v", h.Outcome, h.EndedAt, c.want, c.dated)
			}
		})
	}
}

func TestStorageHistoryAfterAHandover(t *testing.T) {
	e := newTestEnv(t)
	first := e.setUpHandover()
	second := e.lockAs(e.other, e.storageA, 1)
	e.pay(e.other, second)
	e.webhook(paidEvent(e.paymentIDFor(second)), "valid")

	list := e.history(e.storageA)
	if len(list) != 2 || list[0].RentalID != second || list[1].RentalID != first {
		t.Fatalf("history = %+v, want the newest first", list)
	}
	if list[0].Outcome != "active" || list[1].Outcome != "handed_over" || !justNow(list[1].EndedAt) {
		t.Fatalf("history = %+v", list)
	}
}
