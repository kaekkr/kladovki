package handlers

import (
	"net/http"
	"os"
	"sync"
	"testing"

	"github.com/kaekkr/kladovki/internal/database"
)

// A difference the tenant hasn't answered yet is already theirs: nothing that
// happens before the answer may lose it (code review, 2026-12-19).

func (e *testEnv) answer(requestID, choice string) {
	e.t.Helper()
	if r := e.do(http.MethodPost, "/requests/"+requestID+"/choice", e.resident, map[string]any{"choice": choice}); r.Code != http.StatusOK {
		e.t.Fatalf("%s: %d %s", choice, r.Code, r.Body)
	}
}

func TestUnansweredDifferenceSurvivesATariffIncrease(t *testing.T) {
	for _, waited := range []int{10, 55} { // 55: already overdue
		for _, tariff := range []int64{1450, 1600} { // below and above what the tenant paid
			e := newTestEnv(t)
			_, q := papaCase(e, waited)
			e.setTariff(tariff)
			if got := e.tariffRequests("/requests/my", e.resident); len(got) != 1 || got[0].ID != q.ID || got[0].Amount != q.Amount {
				t.Fatalf("waited %d, tariff %d: %+v, want the question kept: %+v", waited, tariff, got, q)
			}
		}
	}
}

func TestUnansweredDifferenceOfAnOverdueRentalSurvivesADecrease(t *testing.T) {
	e := newTestEnv(t)
	_, q := papaCase(e, 55)
	e.setTariff(1300)
	if got := e.tariffRequests("/requests/my", e.resident); len(got) != 1 || got[0].ID != q.ID {
		t.Fatalf("%+v, want the question kept", got)
	}
}

// Two reductions: whoever waits gets as much as whoever answered at once.
func TestSecondDecreaseAddsToTheUnansweredDifference(t *testing.T) {
	total := func(answerFirst bool) (sum, rest int64) {
		e := newTestEnv(t)
		id, q := papaCase(e, 30)
		if answerFirst {
			e.answer(q.ID, "refund")
		}
		e.setTariff(1300)
		for _, r := range e.tariffRequests("/requests/my", e.resident) {
			sum += r.Amount
			if r.Status == "awaiting_choice" {
				e.answer(r.ID, "refund")
			}
		}
		return sum, e.earlyTerminationAmount(e.resident, id)
	}
	waited, restWaited := total(false)
	answered, restAnswered := total(true)
	if !near(waited, answered) || !near(restWaited, restAnswered) || waited < 1000 {
		t.Fatalf("waited: %d + %d, answered at once: %d + %d", waited, restWaited, answered, restAnswered)
	}
}

// An invoice sent at the old price and paid after the reduction keeps its worth,
// and its own difference joins the unanswered one (see late_invoice_test.go).
func TestOldInvoicePaidAfterTheReductionKeepsItsValue(t *testing.T) {
	for _, choice := range []string{"refund", "extend"} {
		e := newTestEnv(t)
		e.exec(`UPDATE storages SET area = 4.5 WHERE id = $1`, e.storageA)
		e.exec(`UPDATE tariffs SET amount = 1500 WHERE jk_id = $1`, e.jkA)
		id := e.lockAs(e.resident, e.storageA, 3)
		e.pay(e.resident, id)
		e.webhook(paidEvent(e.paymentIDFor(id)), "valid")
		_, invoice, price := e.renew(e.resident, id, 12)
		if price != 81000 {
			t.Fatalf("test data: renewal = %d", price)
		}
		e.setTariff(1400) // 20 250 unused → 1 350 owed; the invoice: 12 × 450 = 5 400
		e.webhook(paidEvent(invoice), "valid")
		q := e.tariffRequests("/requests/my", e.resident)[0]
		e.answer(q.ID, choice)
		want := int64(18900 + 75600)
		if choice == "extend" {
			want += q.Amount
		}
		if got := e.earlyTerminationAmount(e.resident, id); !near(q.Amount, 6750) || !near(got, want) {
			t.Fatalf("%s: difference %d, left after the answer %d, want 6750 and %d", choice, q.Amount, got, want)
		}
	}
}

func TestUnansweredDifferenceIsOwedWhenTheRentalEnds(t *testing.T) {
	end := map[string]func(e *testEnv, id string) int{
		"cancel": func(e *testEnv, id string) int {
			return e.do(http.MethodPatch, "/rentals/"+id+"/cancel", e.adminA, map[string]any{}).Code
		},
		"release for debt": func(e *testEnv, id string) int {
			e.exec(`UPDATE rentals SET starts_at = starts_at - interval '70 days', ends_at = ends_at - interval '70 days' WHERE id = $1`, id)
			return e.do(http.MethodPatch, "/rentals/"+id+"/release-overdue", e.adminA, map[string]any{"reason": "долг"}).Code
		},
	}
	for name, finish := range end {
		e := newTestEnv(t)
		id, q := papaCase(e, 0)
		if code := finish(e, id); code != http.StatusOK {
			t.Fatalf("%s: %d", name, code)
		}
		var sum int64
		for _, r := range e.tariffRequests("/requests/jk/"+e.jkA, e.adminA) {
			if r.Status != "open" {
				t.Fatalf("%s: %+v, want only money owed", name, r)
			}
			sum += r.Amount
		}
		want := q.Amount
		if name == "cancel" {
			want = 10920 // everything unused at the price paid
		}
		if !near(sum, want) {
			t.Fatalf("%s: owed %d, want %d", name, sum, want)
		}
	}
}

// Questions asked by the previous version are brought to the new rule once.
func TestOldUnansweredRequestsAreRepricedOnce(t *testing.T) {
	e := newTestEnv(t)
	id, q := papaCase(e, 0)
	e.exec(`UPDATE rentals SET price_per_month = 6750, value_left = NULL, value_at = NULL WHERE id = $1`, id)
	e.exec(`UPDATE requests SET repriced = false WHERE id = $1`, q.ID)
	for range 2 {
		db, err := database.Open(os.Getenv("TEST_DATABASE_URL"))
		if err != nil {
			t.Fatal(err)
		}
		_ = db.Close()
	}
	var price, left int64
	if err := e.db.QueryRow(`SELECT price_per_month, value_left FROM rentals WHERE id = $1`, id).Scan(&price, &left); err != nil {
		t.Fatal(err)
	}
	if price != 6300 || !near(left, 10192) { // 10 920 − 728
		t.Fatalf("price %d, value %d; want 6300 and 10192", price, left)
	}
}

// An answer and a tariff change at the same moment must both finish.
func TestAnswerRacingATariffChangeDoesNotDeadlock(t *testing.T) {
	e := newTestEnv(t)
	for i := range 10 {
		id, q := "", tariffRequest{}
		if i == 0 {
			id, q = papaCase(e, 0)
			_ = id
		} else {
			e.setTariff(1400 - int64(i)*20 + 10)
			for _, r := range e.tariffRequests("/requests/my", e.resident) {
				if r.Status == "awaiting_choice" {
					q = r
				}
			}
		}
		var wg sync.WaitGroup
		codes := make([]int, 2)
		wg.Add(2)
		go func() {
			defer wg.Done()
			codes[0] = e.do(http.MethodPost, "/requests/"+q.ID+"/choice", e.resident, map[string]any{"choice": "refund"}).Code
		}()
		go func() {
			defer wg.Done()
			codes[1] = e.do(http.MethodPut, "/jks/"+e.jkA+"/tariff", e.adminA, map[string]any{"amount": 1400 - int64(i)*20 - 5}).Code
		}()
		wg.Wait()
		if (codes[0] != http.StatusOK && codes[0] != http.StatusConflict) || codes[1] != http.StatusOK {
			t.Fatalf("round %d: answer %d, tariff %d", i, codes[0], codes[1])
		}
	}
}
