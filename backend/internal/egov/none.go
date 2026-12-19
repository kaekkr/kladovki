package egov

import "context"

// None is used while no real register is connected and the stub is not
// allowed (production with real payments): every question is "could not ask",
// so nobody new can register, and existing residents sign in as usual.
type None struct{}

func (None) Name() string { return "none" }

func (None) OwnedPremises(context.Context, string) ([]Premises, error) {
	return nil, ErrUnavailable
}

func (None) CanRepresent(context.Context, string, string) (bool, error) {
	return false, ErrUnavailable
}
