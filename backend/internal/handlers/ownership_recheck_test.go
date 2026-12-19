package handlers

import (
	"net/http"
	"strings"
	"testing"
)

// Tester (Nov): ownership is re-checked at every login. A former owner can
// still sign in and see the unit, but can't pay a further period or rent
// another one.

const residentIIN = "900101300001"

func (e *testEnv) loginIIN(iin string) resp {
	e.t.Helper()
	return e.do(http.MethodPost, "/auth/login", "", map[string]any{"login": iin, "password": "password123"})
}

func (e *testEnv) ownershipLost(userID string) bool {
	e.t.Helper()
	var lost bool
	if err := e.db.QueryRow(`SELECT ownership_lost_at IS NOT NULL FROM users WHERE id = $1`, userID).Scan(&lost); err != nil {
		e.t.Fatal(err)
	}
	return lost
}

func TestLoginRechecksOwnership(t *testing.T) {
	e := newTestEnv(t)
	e.exec(`UPDATE users SET iin = $2 WHERE id = $1`, e.resident, residentIIN)
	id := e.activeRental(e.resident, e.storageA)

	e.owns(residentIIN, jkBCadastral+":7") // sold the flat here, owns one elsewhere
	r := e.loginIIN(residentIIN)
	if r.Code != http.StatusOK || !strings.Contains(string(r.Body), `"ownership_lost":true`) {
		t.Fatalf("former owner login: %d %s, want 200 with ownership_lost", r.Code, r.Body)
	}

	if r := e.do(http.MethodPost, "/rentals/"+id+"/renew", e.resident, map[string]any{"months": 1, "phone": "+77001112233", "accepted_terms_version": termsV}); r.Code != http.StatusForbidden || !strings.Contains(string(r.Body), "собственник") {
		t.Fatalf("renew: %d %s, want 403 about ownership", r.Code, r.Body)
	}
	if r := e.do(http.MethodPost, "/rentals/lock", e.resident, map[string]any{"storage_id": e.storage2, "months": 1, "accepted_terms_version": termsV}); r.Code != http.StatusForbidden {
		t.Fatalf("book another: %d %s, want 403", r.Code, r.Body)
	}
	if r := e.do(http.MethodGet, "/rentals/"+id, e.resident, nil); r.Code != http.StatusOK {
		t.Fatalf("own rental must stay visible: %d", r.Code)
	}

	// The ОСИ hears once, with a link to the unit, and can free it.
	e.loginIIN(residentIIN)
	if n := kinds(e.notifications(e.adminA))["ownership_lost"]; n != 1 {
		t.Fatalf("ОСИ notifications = %d, want 1", n)
	}
	if r := e.do(http.MethodPatch, "/rentals/"+id+"/cancel", e.adminA, nil); r.Code != http.StatusOK {
		t.Fatalf("ОСИ frees the unit: %d %s", r.Code, r.Body)
	}

	// Ownership is back → so is renting.
	e.owns(residentIIN, jkACadastral+":7")
	e.loginIIN(residentIIN)
	if e.ownershipLost(e.resident) {
		t.Fatal("owner again, still restricted")
	}
	e.lockAs(e.resident, e.storage2, 1)
}

func TestLoginRecheckNeverRestrictsWithoutAnAnswer(t *testing.T) {
	e := newTestEnv(t)
	e.exec(`UPDATE users SET iin = $2 WHERE id = $1`, e.resident, residentIIN)
	e.egovDown(true)
	if r := e.loginIIN(residentIIN); r.Code != http.StatusOK || e.ownershipLost(e.resident) {
		t.Fatalf("egov down: %d, lost=%v; want a normal login", r.Code, e.ownershipLost(e.resident))
	}
	e.egovDown(false)
	// The ЖК has no cadastral number: nothing to compare with.
	e.exec(`UPDATE jks SET cadastral_number = '' WHERE id = $1`, e.jkA)
	e.owns(residentIIN)
	if r := e.loginIIN(residentIIN); r.Code != http.StatusOK || e.ownershipLost(e.resident) {
		t.Fatalf("ЖК without a number: %d, lost=%v", r.Code, e.ownershipLost(e.resident))
	}
}

// A company's premises are looked up by its БИН, and the person must still represent it.
func TestLoginRecheckForCompany(t *testing.T) {
	const bin = "990940012345"
	e := newTestEnv(t)
	e.exec(`UPDATE users SET iin = $2, owner_type = 'company', company_bin = $3, company_name = 'ТОО' WHERE id = $1`, e.resident, residentIIN, bin)
	e.owns(residentIIN) // the person owns nothing; the company does
	e.loginIIN(residentIIN)
	if e.ownershipLost(e.resident) {
		t.Fatal("company still owns the premises")
	}
	e.notRepresentative(residentIIN, bin)
	e.loginIIN(residentIIN)
	if !e.ownershipLost(e.resident) {
		t.Fatal("no longer represents the company: must be restricted")
	}
}

// Anyone can ask about anyone's ИИН here, so the answer must not reveal property.
func TestIINStatusDoesNotRevealOwnership(t *testing.T) {
	e := newTestEnv(t)
	r := e.do(http.MethodPost, "/auth/iin-status", "", map[string]any{"iin": newIIN})
	if r.Code != http.StatusOK || string(r.Body) != `{"registered":false}` {
		t.Fatalf("iin-status: %d %s", r.Code, r.Body)
	}
}
