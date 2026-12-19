package handlers

import (
	"net/http"
	"strings"
	"testing"
)

// Tester (2026-12-14): the ОСИ's unit cards show who rents the unit, their
// apartment and phone, and whether a tariff decision is awaited.
func TestAdminRentalCardShowsTenantAndAwaitedChoice(t *testing.T) {
	e := newTestEnv(t)
	id := e.activeRental(e.resident, e.storageA)
	e.exec(`UPDATE users SET premises_number = '71', premises_kind = 'flat' WHERE id = $1`, e.resident)

	type card struct {
		UserName       string `json:"user_name"`
		UserPhone      string `json:"user_phone"`
		PremisesNumber string `json:"premises_number"`
		PremisesKind   string `json:"premises_kind"`
		TariffChoice   *struct {
			OldPrice  int64  `json:"old_price"`
			NewPrice  int64  `json:"new_price"`
			Amount    int64  `json:"amount"`
			CreatedAt string `json:"created_at"`
		} `json:"tariff_choice"`
	}
	get := func() card {
		t.Helper()
		var c card
		r := e.do(http.MethodGet, "/rentals/storage/"+e.storageA, e.adminA, nil)
		if r.Code != http.StatusOK {
			t.Fatalf("card: %d %s", r.Code, r.Body)
		}
		r.json(t, &c)
		return c
	}

	c := get()
	if c.UserName == "" || c.UserPhone == "" || c.PremisesNumber != "71" || c.PremisesKind != "flat" || c.TariffChoice != nil {
		t.Fatalf("card = %+v", c)
	}
	req := func() string { e.setTariff(500); return e.awaitingTariffRequest(e.resident, id) }()
	c = get()
	if c.TariffChoice == nil || c.TariffChoice.OldPrice != 5000 || c.TariffChoice.NewPrice != 2500 ||
		!near(c.TariffChoice.Amount, 2500) || c.TariffChoice.CreatedAt == "" {
		t.Fatalf("awaited choice = %+v", c.TariffChoice)
	}
	e.do(http.MethodPost, "/requests/"+req+"/choice", e.resident, map[string]any{"choice": "extend"})
	if c = get(); c.TariffChoice != nil {
		t.Fatalf("answered choice still awaited: %+v", c.TariffChoice)
	}
}

// Clicking an overdue notification opens that unit's card.
func TestOverdueNotificationLinksToTheRental(t *testing.T) {
	e := newTestEnv(t)
	id := e.activeRental(e.resident, e.storageA)
	e.exec(`UPDATE rentals SET ends_at = now() - interval '70 days' WHERE id = $1`, id)
	if err := e.svc.RunReminders(t.Context()); err != nil {
		t.Fatal(err)
	}
	var links []string
	rows, err := e.db.Query(`SELECT link FROM notifications WHERE user_id = $1`, e.adminA)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	for rows.Next() {
		var l string
		_ = rows.Scan(&l)
		links = append(links, l)
	}
	if len(links) != 2 { // overdue + debt over 2 months
		t.Fatalf("links = %v", links)
	}
	for _, l := range links {
		if !strings.HasSuffix(l, "/admin/rentals?rental="+id) {
			t.Fatalf("link %q does not open the rental card", l)
		}
	}
}
