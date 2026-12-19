package handlers

import (
	"context"
	"net/http"
	"testing"
	"time"
)

// expiredBooking is an invoiced 2-month booking whose hold has run out.
func (e *testEnv) expiredBooking() (rentalID, invoice string) {
	id := e.lockAs(e.resident, e.storageA, 2)
	e.pay(e.resident, id)
	e.exec(`UPDATE rentals SET ends_at = now() - interval '1 minute' WHERE id = $1`, id)
	return id, e.paymentIDFor(id)
}

// Once a hold lapses the ОСИ may correct the unit's area. Only the tariff
// decides whether the booking has a difference, at the area it was booked with.
func TestLateBookingIgnoresAnEditedArea(t *testing.T) {
	for _, c := range []struct {
		area         float64
		tariff, want int64
	}{{4, 1600, 0}, {6, 1400, 900}} {
		e := lateEnv(t)
		id, invoice := e.expiredBooking()
		e.exec(`UPDATE storages SET area = $2 WHERE id = $1`, e.storageA, c.area)
		e.setTariff(c.tariff)
		e.webhook(paidEvent(invoice), "valid")
		var got int64
		for _, q := range e.awaiting() {
			got += q.Amount
		}
		if s := e.rentalState(id); s.Status != "active" || got != c.want || s.Price != 6750-c.want/2 {
			t.Fatalf("area %v, tariff %d: difference %d, want %d; %+v", c.area, c.tariff, got, c.want, s)
		}
	}
}

// Only the tariff on the day of the payment counts.
func TestLateInvoiceAfterTwoTariffChanges(t *testing.T) {
	for _, c := range []struct{ first, second, want int64 }{{1300, 1400, 900}, {1400, 1600, 0}} {
		e := lateEnv(t)
		id := e.lockAs(e.resident, e.storageA, 2)
		e.pay(e.resident, id)
		e.setTariff(c.first)
		e.setTariff(c.second)
		e.webhook(paidEvent(e.paymentIDFor(id)), "valid")
		var got int64
		for _, q := range e.awaiting() {
			got += q.Amount
		}
		if got != c.want {
			t.Fatalf("%d then %d: difference %d, want %d", c.first, c.second, got, c.want)
		}
	}
}

// waitingOnLocks blocks until n statements of this database wait for a lock.
func (e *testEnv) waitingOnLocks(n int) {
	e.t.Helper()
	for deadline := time.Now().Add(5 * time.Second); time.Now().Before(deadline); time.Sleep(10 * time.Millisecond) {
		var got int
		if err := e.db.QueryRow(`SELECT count(*) FROM pg_stat_activity
			WHERE datname = current_database() AND wait_event_type = 'Lock'`).Scan(&got); err != nil {
			e.t.Fatal(err)
		}
		if got >= n {
			return
		}
	}
	e.t.Fatalf("expected %d statements waiting for a lock", n)
}

// The payment arrives while the same tenant books the unit again.
func TestLatePaymentAndRebookingDoNotDeadlock(t *testing.T) {
	e := lateEnv(t)
	id, invoice := e.expiredBooking()
	e.setTariff(1400)

	gate, err := e.db.BeginTx(context.Background(), nil)
	if err != nil {
		t.Fatal(err)
	}
	defer gate.Rollback()
	if _, err := gate.Exec(`SELECT 1 FROM storages WHERE id = $1 FOR UPDATE`, e.storageA); err != nil {
		t.Fatal(err)
	}
	paid, booked := make(chan int, 1), make(chan int, 1)
	go func() { paid <- e.webhook(paidEvent(invoice), "valid").Code }()
	e.waitingOnLocks(1)
	go func() {
		booked <- e.do(http.MethodPost, "/rentals/lock", e.resident, map[string]any{"storage_id": e.storageA, "months": 1}).Code
	}()
	e.waitingOnLocks(2)
	if err := gate.Rollback(); err != nil {
		t.Fatal(err)
	}
	if p, b := <-paid, <-booked; p != http.StatusOK || b != http.StatusConflict {
		t.Fatalf("payment %d, booking %d; want 200 and 409", p, b)
	}
	if s := e.rentalState(id); s.Status != "active" || len(e.awaiting()) != 1 {
		t.Fatalf("rental %+v, questions %+v", s, e.awaiting())
	}
}

// A repeated webhook must not call a payment that is being returned "received".
func TestRepeatedWebhookOfARefundedPaymentSaysNothingNew(t *testing.T) {
	e := newTestEnv(t)
	id := e.activeRental(e.resident, e.storageA)
	_, invoice, _ := e.renew(e.resident, id, 2)
	e.exec(`UPDATE rentals SET status = 'cancelled' WHERE id = $1`, id)
	e.webhook(paidEvent(invoice), "valid")
	before := kinds(e.notifications(e.resident))
	if r := e.webhook(paidEvent(invoice), "valid"); r.Code != http.StatusOK {
		t.Fatalf("repeated webhook: %d", r.Code)
	}
	after := kinds(e.notifications(e.resident))
	if after["payment_success"] != before["payment_success"] || after["refund_pending"] != 1 || len(e.adminRequests(e.adminA)) != 1 {
		t.Fatalf("before %v, after %v", before, after)
	}
}
