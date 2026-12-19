package handlers

import (
	"net/http"
	"slices"
	"strings"
	"testing"
)

// Tester (2026-11-30): the resident types no cadastral number — egov says
// which premises the ИИН owns — and the ОСИ no longer approves residents.

const newIIN = "010101500009"

func egovRegisterBody(extra map[string]any) map[string]any {
	m := map[string]any{
		"accepted_terms_version": termsV, "iin": newIIN, "full_name": "Асель",
		"phone": "+77019998877", "password": "secret1",
	}
	for k, v := range extra {
		m[k] = v
	}
	return m
}

func (e *testEnv) countUsers(iin string) int {
	var n int
	_ = e.db.QueryRow(`SELECT count(*) FROM users WHERE iin=$1`, iin).Scan(&n)
	return n
}

func TestRegisterTakesPremisesFromEgovAndIsActive(t *testing.T) {
	e := newTestEnv(t)
	e.owns(newIIN, jkBCadastral+":ВП-2")

	// Whatever the client claims is ignored.
	r := e.do(http.MethodPost, "/auth/register", "", egovRegisterBody(map[string]any{
		"premises_cadastral": jkACadastral + ":99", "premises_number": "99",
	}))
	if r.Code != http.StatusOK {
		t.Fatalf("register: %d %s", r.Code, r.Body)
	}
	var jk, number, kind, cad, status string
	_ = e.db.QueryRow(`SELECT jk_id, premises_number, premises_kind, premises_cadastral, status
		FROM users WHERE iin=$1`, newIIN).Scan(&jk, &number, &kind, &cad, &status)
	if jk != e.jkB || number != "ВП-2" || kind != "commercial" || cad != jkBCadastral+":ВП-2" {
		t.Fatalf("got jk=%s number=%s kind=%s cadastral=%s", jk, number, kind, cad)
	}
	if status != "active" {
		t.Fatalf("egov confirmed the owner, no ОСИ approval: status=%s", status)
	}
}

func TestRegisterRefusedWithoutPremisesInAConnectedJK(t *testing.T) {
	for name, owned := range map[string][]string{
		"owns nothing":          nil,
		"owns in an unknown ЖК": {"11:111:111:111:1:5"},
		"register returns junk": {"not-a-number"},
	} {
		t.Run(name, func(t *testing.T) {
			e := newTestEnv(t)
			e.owns(newIIN, owned...)
			r := e.do(http.MethodPost, "/auth/register", "", egovRegisterBody(nil))
			if r.Code != http.StatusBadRequest || !strings.Contains(string(r.Body), "egov") {
				t.Fatalf("want 400 about egov, got %d %s", r.Code, r.Body)
			}
			if e.countUsers(newIIN) != 0 {
				t.Fatal("no account may be created")
			}
		})
	}
}

func TestRegisterWhenEgovIsDown(t *testing.T) {
	e := newTestEnv(t)
	e.egovDown(true)
	r := e.do(http.MethodPost, "/auth/register", "", egovRegisterBody(nil))
	if r.Code != http.StatusServiceUnavailable || !strings.Contains(string(r.Body), "egov") {
		t.Fatalf("want 503 about egov, got %d %s", r.Code, r.Body)
	}
	if e.countUsers(newIIN) != 0 {
		t.Fatal("no account may be created")
	}
}

func TestRegisterQRPicksTheJKWhenOwningInSeveral(t *testing.T) {
	e := newTestEnv(t)
	e.owns(newIIN, jkACadastral+":1", jkBCadastral+":2")
	r := e.do(http.MethodPost, "/auth/register", "", egovRegisterBody(map[string]any{"jk_id": e.jkB}))
	if r.Code != http.StatusOK {
		t.Fatalf("register: %d %s", r.Code, r.Body)
	}
	var jk, number string
	_ = e.db.QueryRow(`SELECT jk_id, premises_number FROM users WHERE iin=$1`, newIIN).Scan(&jk, &number)
	if jk != e.jkB || number != "2" {
		t.Fatalf("jk=%s number=%s, want ЖК B flat 2", jk, number)
	}
}

func TestCompanyOwnershipIsLookedUpByBIN(t *testing.T) {
	e := newTestEnv(t)
	const bin = "123456789012"
	e.owns(newIIN) // the representative personally owns nothing
	e.owns(bin, jkACadastral+":НП-14")
	r := e.do(http.MethodPost, "/auth/register", "", egovRegisterBody(map[string]any{
		"owner_type": "company", "company_bin": bin, "company_name": "ТОО Аптека",
	}))
	if r.Code != http.StatusOK {
		t.Fatalf("register: %d %s", r.Code, r.Body)
	}
	if !slices.Contains(e.registry.calls, bin) {
		t.Fatalf("egov asked for %v, want the БИН", e.registry.calls)
	}
}

// Review: a БИН is public — only the company's director / authorised
// representative (ГБД ЮЛ via egov) may register on its behalf.
func TestCompanyRegistrationRequiresARepresentative(t *testing.T) {
	e := newTestEnv(t)
	const bin = "123456789012"
	e.owns(bin, jkACadastral+":НП-14")
	e.notRepresentative(newIIN, bin)
	body := egovRegisterBody(map[string]any{"owner_type": "company", "company_bin": bin, "company_name": "ТОО Аптека"})

	r := e.do(http.MethodPost, "/auth/register", "", body)
	if r.Code != http.StatusBadRequest || !strings.Contains(string(r.Body), "представитель") {
		t.Fatalf("not a representative: want 400, got %d %s", r.Code, r.Body)
	}
	if e.countUsers(newIIN) != 0 {
		t.Fatal("no account may be created")
	}
	for _, c := range e.registry.calls {
		if c == bin {
			t.Fatal("the company's premises must not be looked up before the representative check")
		}
	}

	e.egovDown(true)
	if r := e.do(http.MethodPost, "/auth/register", "", body); r.Code != http.StatusServiceUnavailable {
		t.Fatalf("egov down: want 503, got %d %s", r.Code, r.Body)
	}
}

func TestLegacyCompanyRecheckRequiresARepresentative(t *testing.T) {
	e := newTestEnv(t)
	const bin = "123456789012"
	e.exec(`UPDATE users SET status='pending' WHERE id=$1`, e.resident)
	e.owns(bin, jkACadastral+":НП-14")
	e.notRepresentative("900101300001", bin)
	r := e.do(http.MethodPut, "/me/verification", e.resident, map[string]any{
		"owner_type": "company", "company_bin": bin, "company_name": "ТОО Аптека",
	})
	if r.Code != http.StatusBadRequest || e.me(e.resident).Status != "pending" {
		t.Fatalf("not a representative: want 400 and still pending, got %d %s", r.Code, r.Body)
	}
}

func TestLegacyPendingResidentRechecksViaEgov(t *testing.T) {
	e := newTestEnv(t)
	e.exec(`UPDATE users SET status='rejected', review_comment='нет' WHERE id=$1`, e.resident)

	e.owns("900101300001", jkBCadastral+":3")
	if r := e.do(http.MethodPut, "/me/verification", e.resident, map[string]any{}); r.Code != http.StatusBadRequest {
		t.Fatalf("premises in another ЖК: want 400, got %d %s", r.Code, r.Body)
	}
	e.owns("900101300001", jkACadastral+":17")
	if r := e.do(http.MethodPut, "/me/verification", e.resident, map[string]any{}); r.Code != http.StatusOK {
		t.Fatalf("recheck: %d %s", r.Code, r.Body)
	}
	var status, number string
	_ = e.db.QueryRow(`SELECT status, premises_number FROM users WHERE id=$1`, e.resident).Scan(&status, &number)
	if status != "active" || number != "17" {
		t.Fatalf("status=%s number=%s, want active 17", status, number)
	}
	if r := e.do(http.MethodPut, "/me/verification", e.resident, map[string]any{}); r.Code != http.StatusConflict {
		t.Fatalf("already active: want 409, got %d %s", r.Code, r.Body)
	}
}

func TestSuccessorMustOwnInTheSameJK(t *testing.T) {
	e := newTestEnv(t)
	e.activeRental(e.resident, e.storageA)
	const successor = "880202400555"
	transfer := func() resp {
		return e.do(http.MethodPatch, "/storages/"+e.storageA+"/transfer", e.resident, map[string]any{"iin": successor})
	}

	e.owns(successor)
	if r := transfer(); r.Code != http.StatusBadRequest || !strings.Contains(string(r.Body), "egov") {
		t.Fatalf("not an owner: want 400, got %d %s", r.Code, r.Body)
	}
	e.owns(successor, jkBCadastral+":5")
	if r := transfer(); r.Code != http.StatusBadRequest {
		t.Fatalf("owner in another ЖК: want 400, got %d %s", r.Code, r.Body)
	}
	e.egovDown(true)
	if r := transfer(); r.Code != http.StatusServiceUnavailable {
		t.Fatalf("egov down: want 503, got %d %s", r.Code, r.Body)
	}
	e.egovDown(false)
	e.owns(successor, jkACadastral+":5")
	if r := transfer(); r.Code != http.StatusOK {
		t.Fatalf("owner in this ЖК: %d %s", r.Code, r.Body)
	}
}

func TestOSIEditsOwnJKDetails(t *testing.T) {
	e := newTestEnv(t)
	// ЖК B has no residents yet: its ОСИ may set the cadastral number.
	body := map[string]any{"name": "ЖК Новый", "address": "Астана, ул. 2", "cadastral_number": " 21:319:021:777:1 "}
	if r := e.do(http.MethodPut, "/jks/"+e.jkB, e.adminB, body); r.Code != http.StatusOK {
		t.Fatalf("own ЖК: %d %s", r.Code, r.Body)
	}
	var name, cad string
	_ = e.db.QueryRow(`SELECT name, cadastral_number FROM jks WHERE id=$1`, e.jkB).Scan(&name, &cad)
	if name != "ЖК Новый" || cad != "21:319:021:777:1" {
		t.Fatalf("name=%s cadastral=%s", name, cad)
	}
	if r := e.do(http.MethodPut, "/jks/"+e.jkB, e.adminA, body); r.Code != http.StatusForbidden {
		t.Fatalf("another ЖК: want 403, got %d", r.Code)
	}
	if r := e.do(http.MethodPut, "/jks/"+e.jkB, e.resident, body); r.Code != http.StatusForbidden {
		t.Fatalf("resident: want 403, got %d", r.Code)
	}
	dup := map[string]any{"name": "ЖК Новый", "address": "Астана", "cadastral_number": jkACadastral}
	if r := e.do(http.MethodPut, "/jks/"+e.jkB, e.adminB, dup); r.Code != http.StatusConflict {
		t.Fatalf("taken number: want 409, got %d %s", r.Code, r.Body)
	}
	bad := map[string]any{"name": "ЖК Новый", "address": "Астана", "cadastral_number": "21-319"}
	if r := e.do(http.MethodPut, "/jks/"+e.jkB, e.adminB, bad); r.Code != http.StatusBadRequest {
		t.Fatalf("malformed: want 400, got %d %s", r.Code, r.Body)
	}
}

// Review: the cadastral number routes egov owners to a ЖК, so once residents
// are registered the ОСИ can't move it (e.g. onto another, unconnected building).
func TestOSICannotChangeCadastralOnceResidentsExist(t *testing.T) {
	e := newTestEnv(t) // ЖК A already has residents
	moved := map[string]any{"name": "JK A", "address": "Astana", "cadastral_number": "21:319:021:555:1"}
	if r := e.do(http.MethodPut, "/jks/"+e.jkA, e.adminA, moved); r.Code != http.StatusConflict {
		t.Fatalf("change with residents: want 409, got %d %s", r.Code, r.Body)
	}
	cleared := map[string]any{"name": "JK A", "address": "Astana", "cadastral_number": ""}
	if r := e.do(http.MethodPut, "/jks/"+e.jkA, e.adminA, cleared); r.Code != http.StatusConflict {
		t.Fatalf("clear with residents: want 409, got %d %s", r.Code, r.Body)
	}
	same := map[string]any{"name": "ЖК А новое имя", "address": "Astana", "cadastral_number": jkACadastral}
	if r := e.do(http.MethodPut, "/jks/"+e.jkA, e.adminA, same); r.Code != http.StatusOK {
		t.Fatalf("name only: %d %s", r.Code, r.Body)
	}
	// The refused changes left the number as it was.
	var cad string
	_ = e.db.QueryRow(`SELECT cadastral_number FROM jks WHERE id=$1`, e.jkA).Scan(&cad)
	if cad != jkACadastral {
		t.Fatalf("cadastral changed to %s", cad)
	}
}
