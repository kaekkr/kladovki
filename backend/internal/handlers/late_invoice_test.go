package handlers

import (
	"net/http"
	"sync"
	"testing"
)

// An invoice sent before a tariff reduction and paid after it (2026-12-19).

func lateEnv(t *testing.T) *testEnv {
	e := newTestEnv(t)
	e.exec(`UPDATE storages SET area = 4.5 WHERE id = $1`, e.storageA)
	e.exec(`UPDATE tariffs SET amount = 1500 WHERE jk_id = $1`, e.jkA)
	return e
}

func (e *testEnv) paidRental(months int) string {
	id := e.lockAs(e.resident, e.storageA, months)
	e.pay(e.resident, id)
	e.webhook(paidEvent(e.paymentIDFor(id)), "valid")
	return id
}

func (e *testEnv) awaiting() []tariffRequest {
	var out []tariffRequest
	for _, q := range e.tariffRequests("/requests/my", e.resident) {
		if q.Status == "awaiting_choice" {
			out = append(out, q)
		}
	}
	return out
}

func TestLateRenewalInvoiceOwesTheDifference(t *testing.T) {
	for _, overdue := range []bool{false, true} {
		e := lateEnv(t)
		id := e.paidRental(1)
		_, invoice, paid := e.renew(e.resident, id, 12)
		if overdue { // the reduction itself doesn't ask overdue tenants anything
			e.exec(`UPDATE rentals SET starts_at = starts_at - interval '40 days', ends_at = ends_at - interval '40 days' WHERE id = $1`, id)
		}
		e.setTariff(1400)
		e.webhook(paidEvent(invoice), "valid")
		e.webhook(paidEvent(invoice), "valid") // repeated webhook: nothing more

		want := int64(5400) // 12 × (6 750 − 6 300)
		if !overdue {
			want += 450 // the month paid before the reduction, carried over
		}
		q := e.awaiting()
		if paid != 81000 || len(q) != 1 || !near(q[0].Amount, want) || q[0].UnusedValue != paid {
			t.Fatalf("overdue %v: paid %d, questions %+v, want one of %d", overdue, paid, q, want)
		}
		if s := e.rentalState(id); s.Price != 6300 || s.Total != 6750+81000 {
			t.Fatalf("overdue %v: rental %+v", overdue, s)
		}
		before := e.endsAt(id)
		e.answer(q[0].ID, "extend")
		assertExtended(t, before, e.endsAt(id), wantExtension(q[0].Amount, 6300))
	}
}

func TestLateRenewalRefundThenTerminationPaysOnce(t *testing.T) {
	e := lateEnv(t)
	id := e.paidRental(1)
	_, invoice, _ := e.renew(e.resident, id, 12)
	e.setTariff(1400)
	e.webhook(paidEvent(invoice), "valid")
	q := e.awaiting()[0]
	e.answer(q.ID, "refund")
	if rest := e.earlyTerminationAmount(e.resident, id); !near(q.Amount+rest, 6750+81000) {
		t.Fatalf("refund %d + termination %d, want everything paid: %d", q.Amount, rest, 6750+81000)
	}
}

func TestLateBookingInvoiceOwesTheDifference(t *testing.T) {
	e := lateEnv(t)
	id := e.lockAs(e.resident, e.storageA, 2)
	e.pay(e.resident, id)
	e.setTariff(1400)
	e.webhook(paidEvent(e.paymentIDFor(id)), "valid")
	q := e.awaiting()
	if len(q) != 1 || q[0].Amount != 900 {
		t.Fatalf("questions %+v, want one of 900", q)
	}
	if n := kinds(e.notifications(e.resident))["tariff_recalc"]; n != 1 {
		t.Fatalf("tenant notices about the difference = %d, want 1", n)
	}
	e.answer(q[0].ID, "refund")
	if rest := e.earlyTerminationAmount(e.resident, id); !near(rest, 12600) {
		t.Fatalf("left after the refund = %d, want 12600", rest)
	}
}

func TestInvoiceKeepsItsPriceWithoutAReduction(t *testing.T) {
	for _, tariff := range []int64{0, 1600} { // no change, increase
		e := lateEnv(t)
		id := e.paidRental(1)
		_, invoice, _ := e.renew(e.resident, id, 3)
		if tariff > 0 {
			e.setTariff(tariff)
		}
		e.webhook(paidEvent(invoice), "valid")
		if s := e.rentalState(id); s.Price != 6750 || len(e.awaiting()) != 0 {
			t.Fatalf("tariff %d: %+v, questions %+v", tariff, s, e.awaiting())
		}
	}
}

// Whichever comes first, a payment and a reduction at the same moment must
// leave the tenant with the same difference.
func TestPaymentRacingAReductionOwesTheSame(t *testing.T) {
	for range 8 {
		e := lateEnv(t)
		id := e.lockAs(e.resident, e.storageA, 2)
		e.pay(e.resident, id)
		invoice := e.paymentIDFor(id)
		var wg sync.WaitGroup
		var paid, saved int
		wg.Add(2)
		go func() { defer wg.Done(); paid = e.webhook(paidEvent(invoice), "valid").Code }()
		go func() {
			defer wg.Done()
			saved = e.do(http.MethodPut, "/jks/"+e.jkA+"/tariff", e.adminA, map[string]any{"amount": 1400}).Code
		}()
		wg.Wait()
		q := e.awaiting()
		if paid != http.StatusOK || saved != http.StatusOK || len(q) != 1 || !near(q[0].Amount, 900) {
			t.Fatalf("payment %d, tariff %d, questions %+v; want one of 900", paid, saved, q)
		}
	}
}
