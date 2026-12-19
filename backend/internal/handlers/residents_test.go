package handlers

import (
	"net/http"
	"testing"
)

type residentView struct {
	ID             string `json:"id"`
	FullName       string `json:"full_name"`
	IIN            string `json:"iin"`
	Status         string `json:"status"`
	ReviewComment  string `json:"review_comment"`
	OwnerType      string `json:"owner_type"`
	PremisesKind   string `json:"premises_kind"`
	PremisesNumber string `json:"premises_number"`
	CompanyBIN     string `json:"company_bin"`
	CompanyName    string `json:"company_name"`
}

// register signs up a new resident in jkA and returns their user id.
func (e *testEnv) register(body map[string]any) string {
	e.t.Helper()
	base := map[string]any{
		"iin": "010101500009", "full_name": "Асель", "phone": "+77019998877",
		"password": "secret1", "jk_id": e.jkA, "premises_number": "45",
		"accepted_terms_version": termsV,
	}
	for k, v := range body {
		base[k] = v
	}
	r := e.do(http.MethodPost, "/auth/register", "", base)
	if r.Code != http.StatusOK {
		e.t.Fatalf("register: %d %s", r.Code, r.Body)
	}
	var u residentView
	r.json(e.t, &u)
	return u.ID
}

func (e *testEnv) me(userID string) residentView {
	e.t.Helper()
	var u residentView
	e.do(http.MethodGet, "/auth/me", userID, nil).json(e.t, &u)
	return u
}

func (e *testEnv) residents(adminID, jkID, status string) (int, []residentView) {
	e.t.Helper()
	r := e.do(http.MethodGet, "/residents/jk/"+jkID+"?status="+status, adminID, nil)
	var list []residentView
	if r.Code == http.StatusOK {
		r.json(e.t, &list)
	}
	return r.Code, list
}

func (e *testEnv) review(adminID, userID, action, comment string) int {
	e.t.Helper()
	return e.do(http.MethodPatch, "/residents/"+userID+"/"+action, adminID, map[string]any{"comment": comment}).Code
}

// Tester (2026-11-30): egov confirms ownership — new residents are active at once.
func TestNewResidentIsActiveAndCanBook(t *testing.T) {
	e := newTestEnv(t)
	id := e.register(nil)

	if u := e.me(id); u.Status != "active" || u.PremisesNumber != "10" || u.OwnerType != "person" {
		t.Fatalf("me = %+v", u)
	}
	r := e.do(http.MethodPost, "/rentals/lock", id, map[string]any{"storage_id": e.storageA, "months": 1})
	if r.Code != http.StatusCreated {
		t.Fatalf("new owner booking: %d %s", r.Code, r.Body)
	}
	if n := kinds(e.notifications(e.adminA))["resident_new"]; n != 0 {
		t.Fatalf("nothing for the ОСИ to confirm, got %d notifications", n)
	}
}

func TestCompanyRegistration(t *testing.T) {
	e := newTestEnv(t)
	e.owns("180940012345", jkACadastral+":НП-3")
	id := e.register(map[string]any{
		"owner_type": "company", "company_bin": "180940012345", "company_name": "ТОО Аптека Плюс",
	})
	_, list := e.residents(e.adminA, e.jkA, "active")
	var got *residentView
	for i := range list {
		if list[i].ID == id {
			got = &list[i]
		}
	}
	if got == nil || got.CompanyBIN != "180940012345" || got.CompanyName != "ТОО Аптека Плюс" ||
		got.PremisesKind != "commercial" || got.PremisesNumber != "НП-3" || got.IIN != "010101500009" {
		t.Fatalf("active list = %+v", list)
	}
}

func TestResidentListAccessAndStatusGuards(t *testing.T) {
	e := newTestEnv(t)
	id := e.register(nil)

	if code, _ := e.residents(e.adminB, e.jkA, ""); code != http.StatusForbidden {
		t.Fatalf("other ЖК admin list: %d", code)
	}
	if code, _ := e.residents(e.resident, e.jkA, ""); code != http.StatusForbidden {
		t.Fatalf("resident list: %d", code)
	}
	if code := e.review(e.adminB, id, "block", ""); code != http.StatusNotFound {
		t.Fatalf("other ЖК admin block: %d, want 404", code)
	}
	if code := e.review(e.adminA, e.adminB, "block", ""); code != http.StatusNotFound {
		t.Fatalf("blocking an admin: %d, want 404", code)
	}
	if _, all := e.residents(e.adminA, e.jkA, ""); len(all) != 3 { // resident, other, new one
		t.Fatalf("all residents = %d", len(all))
	}

	// Review: "approve" must not activate an account egov hasn't confirmed.
	e.exec(`UPDATE users SET status='pending' WHERE id=$1`, id)
	if code := e.review(e.adminA, id, "approve", ""); code != http.StatusConflict {
		t.Fatalf("approve a pending account: %d, want 409", code)
	}
	if code := e.review(e.adminA, id, "block", ""); code != http.StatusConflict {
		t.Fatalf("block a pending account: %d, want 409 (unblock would activate it)", code)
	}
	if e.me(id).Status != "pending" {
		t.Fatal("status must stay pending")
	}
	if code := e.review(e.adminA, e.resident, "approve", ""); code != http.StatusConflict {
		t.Fatalf("approve an active resident: %d, want 409", code)
	}
}

func TestBlockedResidentCannotBookOrRenew(t *testing.T) {
	e := newTestEnv(t)
	rentalID := e.activeRental(e.resident, e.storageA)

	if code := e.review(e.adminA, e.resident, "block", "Переехал"); code != http.StatusOK {
		t.Fatalf("block: %d", code)
	}
	if r := e.do(http.MethodPost, "/rentals/lock", e.resident, map[string]any{"storage_id": e.storage2, "months": 1}); r.Code != http.StatusForbidden {
		t.Fatalf("blocked booking: %d", r.Code)
	}
	if code, _, _ := e.renew(e.resident, rentalID, 1); code != http.StatusForbidden {
		t.Fatalf("blocked renewal: %d", code)
	}
	// The existing paid rental stays.
	if s := e.rentalState(rentalID); s.Status != "active" {
		t.Fatalf("rental status = %s", s.Status)
	}
	if code := e.review(e.adminA, e.resident, "approve", ""); code != http.StatusOK {
		t.Fatalf("unblock: %d", code)
	}
	if code, _, _ := e.renew(e.resident, rentalID, 1); code != http.StatusCreated {
		t.Fatalf("renew after unblock: %d", code)
	}
}
