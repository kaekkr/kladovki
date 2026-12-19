package handlers

import (
	"context"
	"fmt"
	"sync"

	"github.com/kaekkr/kladovki/internal/egov"
)

// Cadastral numbers of the two test ЖК (set by seed).
const (
	jkACadastral = "90:900:900:900:1"
	jkBCadastral = "90:900:900:900:2"
)

// fakeRegistry is the egov register in tests. By default every holder owns
// one flat in ЖК A (like the stub); owns() overrides a holder, down makes egov fail.
type fakeRegistry struct {
	mu    sync.Mutex
	owned map[string][]string
	// notRep lists "ИИН/БИН" pairs egov says may NOT represent the company (default: may).
	notRep map[string]bool
	down   bool
	calls  []string
}

func (*fakeRegistry) Name() string { return "fake" }

func (f *fakeRegistry) OwnedPremises(_ context.Context, holder string) ([]egov.Premises, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls = append(f.calls, holder)
	if f.down {
		return nil, egov.ErrUnavailable
	}
	numbers, ok := f.owned[holder]
	if !ok {
		numbers = []string{fmt.Sprintf("%s:%d", jkACadastral, egov.StubFlat(holder))}
	}
	out := make([]egov.Premises, 0, len(numbers))
	for _, n := range numbers {
		out = append(out, egov.Premises{Cadastral: n})
	}
	return out, nil
}

func (f *fakeRegistry) CanRepresent(_ context.Context, iin, bin string) (bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls = append(f.calls, iin+"/"+bin)
	if f.down {
		return false, egov.ErrUnavailable
	}
	return !f.notRep[iin+"/"+bin], nil
}

// notRepresentative makes egov say iin may not act for bin.
func (e *testEnv) notRepresentative(iin, bin string) {
	e.registry.mu.Lock()
	defer e.registry.mu.Unlock()
	if e.registry.notRep == nil {
		e.registry.notRep = map[string]bool{}
	}
	e.registry.notRep[iin+"/"+bin] = true
}

// owns sets exactly which premises holder owns (none when cadastrals is empty).
func (e *testEnv) owns(holder string, cadastrals ...string) {
	e.registry.mu.Lock()
	defer e.registry.mu.Unlock()
	if e.registry.owned == nil {
		e.registry.owned = map[string][]string{}
	}
	e.registry.owned[holder] = cadastrals
}

func (e *testEnv) egovDown(down bool) {
	e.registry.mu.Lock()
	defer e.registry.mu.Unlock()
	e.registry.down = down
}
