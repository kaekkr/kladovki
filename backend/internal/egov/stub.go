package egov

import (
	"context"
	"fmt"
	"strconv"
	"strings"
)

// stubFlats: the stub hands out flat numbers 1..stubFlats.
const stubFlats = 300

// Stub pretends every ИИН/БИН owns exactly one flat in the test ЖК. The flat
// number is derived from the holder, so the same person always gets the same
// premises: <test ЖК cadastral>:<flat>. The exception, to test refusals: an
// ИИН/БИН ending in 0000 owns nothing. TESTING ONLY — it lets anyone register.
type Stub struct {
	// Complex returns the test ЖК's cadastral number; "" means the stub owns nothing.
	Complex func(ctx context.Context) (string, error)
	// Rights is what testers said about holder: sold (owns = false) or bought
	// back. Without an answer (known = false), or when nil, the default applies.
	Rights func(ctx context.Context, holder string) (owns, known bool, err error)
}

func (Stub) Name() string { return "stub" }

// CanRepresent: the stub lets every person represent every company. TESTING ONLY.
func (Stub) CanRepresent(context.Context, string, string) (bool, error) { return true, nil }

// Covers: the stub knows only the test ЖК, so it says nothing about residents of others.
func (s Stub) Covers(ctx context.Context, complexNo string) (bool, error) {
	if s.Complex == nil {
		return false, nil
	}
	test, err := s.Complex(ctx)
	if err != nil {
		return false, fmt.Errorf("%w: stub complex: %v", ErrUnavailable, err)
	}
	return test != "" && test == complexNo, nil
}

func (s Stub) OwnedPremises(ctx context.Context, holder string) ([]Premises, error) {
	if s.Complex == nil {
		return nil, nil
	}
	owns := !strings.HasSuffix(holder, "0000")
	if s.Rights != nil {
		told, known, err := s.Rights(ctx, holder)
		if err != nil {
			return nil, fmt.Errorf("%w: stub rights: %v", ErrUnavailable, err)
		}
		if known {
			owns = told
		}
	}
	if !owns {
		return nil, nil
	}
	complexNo, err := s.Complex(ctx)
	if err != nil {
		return nil, fmt.Errorf("%w: stub complex: %v", ErrUnavailable, err)
	}
	if complexNo == "" {
		return nil, nil
	}
	return []Premises{{Cadastral: fmt.Sprintf("%s:%d", complexNo, StubFlat(holder))}}, nil
}

// StubFlat is the flat number the stub gives holder: 1..stubFlats.
func StubFlat(holder string) int {
	tail := holder
	if len(tail) > 4 {
		tail = tail[len(tail)-4:]
	}
	n, err := strconv.Atoi(tail)
	if err != nil || n < 0 {
		return 1
	}
	return n%stubFlats + 1
}

// StaticComplex is a Stub.Complex that always returns number (EGOV_STUB_JK_CADASTRAL).
func StaticComplex(number string) func(context.Context) (string, error) {
	return func(context.Context) (string, error) { return number, nil }
}
