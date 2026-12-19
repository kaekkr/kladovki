package handlers

import (
	"net/http"
	"slices"
	"testing"

	"github.com/kaekkr/kladovki/internal/egov"
)

func (e *testEnv) useStub() {
	e.svc.SetPropertyRegistry(egov.Stub{Complex: egov.StaticComplex(jkACadastral), Rights: e.svc.Repo().TestOwnership})
}

func (e *testEnv) simulate(adminID, userID string, owns bool) int {
	return e.do(http.MethodPut, "/residents/"+userID+"/egov-test", adminID, map[string]any{"owns": owns}).Code
}

func (e *testEnv) simulation(adminID string) (available bool, former []string) {
	e.t.Helper()
	r := e.do(http.MethodGet, "/residents/egov-test", adminID, nil)
	if r.Code != http.StatusOK {
		e.t.Fatalf("simulation: %d %s", r.Code, r.Body)
	}
	var out struct {
		Available bool     `json:"available"`
		Former    []string `json:"former_owner_ids"`
	}
	r.json(e.t, &out)
	return out.Available, out.Former
}

// The whole life of a sale: access goes at the next login, the rental stays
// until the ОСИ frees the unit, freeing changes nothing for the former owner,
// and buying again restores access.
func TestSimulatedSaleOfTheFlat(t *testing.T) {
	e := newTestEnv(t)
	e.useStub()
	id := e.activeRental(e.resident, e.storageA)

	if code := e.simulate(e.adminA, e.resident, false); code != http.StatusOK {
		t.Fatalf("sell: %d", code)
	}
	if ok, former := e.simulation(e.adminA); !ok || !slices.Contains(former, e.resident) || slices.Contains(former, e.other) {
		t.Fatalf("simulation = %v %v", ok, former)
	}
	if e.ownershipLost(e.resident) {
		t.Fatal("the app learns about it at the next login, not before")
	}
	e.loginIIN(residentIIN)
	if code, _, _ := e.renew(e.resident, id, 1); !e.ownershipLost(e.resident) || code != http.StatusForbidden {
		t.Fatalf("after the login: lost %v, renewal %d", e.ownershipLost(e.resident), code)
	}
	if s := e.rentalState(id); s.Status != "active" || s.Storage != "occupied" {
		t.Fatalf("the unit stays until the ОСИ frees it: %+v", s)
	}

	e.do(http.MethodPatch, "/rentals/"+id+"/cancel", e.adminA, map[string]any{})
	e.loginIIN(residentIIN)
	lock := func() int {
		return e.do(http.MethodPost, "/rentals/lock", e.resident, map[string]any{"storage_id": e.storage2, "months": 1}).Code
	}
	if code := lock(); code != http.StatusForbidden {
		t.Fatalf("booking after the unit was freed: %d, want 403", code)
	}

	e.simulate(e.adminA, e.resident, true)
	e.loginIIN(residentIIN)
	if code := lock(); e.ownershipLost(e.resident) || code != http.StatusCreated {
		t.Fatalf("owner again: lost %v, booking %d", e.ownershipLost(e.resident), code)
	}
}

func TestSimulationIsOnlyForTheTestRegisterAndOwnResidents(t *testing.T) {
	e := newTestEnv(t)
	if ok, _ := e.simulation(e.adminA); ok { // another register is connected
		t.Fatal("available without the stub")
	}
	if code := e.simulate(e.adminA, e.resident, false); code != http.StatusForbidden {
		t.Fatalf("without the stub: %d, want 403", code)
	}
	e.useStub()
	if code := e.simulate(e.resident, e.resident, true); code != http.StatusForbidden {
		t.Fatalf("resident: %d, want 403", code)
	}
	if code := e.simulate(e.adminB, e.resident, false); code != http.StatusForbidden { // the stub knows only ЖК A
		t.Fatalf("another ЖК: %d, want 403", code)
	}
	if code := e.simulate(e.adminA, e.adminB, false); code != http.StatusNotFound {
		t.Fatalf("not a resident of the ЖК: %d, want 404", code)
	}
	if r := e.do(http.MethodPut, "/residents/"+e.resident+"/egov-test", e.adminA, map[string]any{}); r.Code != http.StatusBadRequest {
		t.Fatalf("no answer given: %d, want 400", r.Code)
	}
}
