// Package egov answers "which premises does this ИИН/БИН own?" from the state
// real-estate register (egov.kz, reached through Smart Bridge).
//
// Only owners of a flat or non-residential premises in a ЖК may rent its
// storages (user agreement п. 2.1). The app asks the Registry at registration
// and when a tenant names a successor; nobody types a cadastral number and the
// ОСИ does not confirm owners by hand.
//
// Until the Smart Bridge access is approved, Stub stands in for the register.
package egov

import (
	"context"
	"errors"
)

// Premises is one registered ownership right.
type Premises struct {
	// Cadastral number of the flat / non-residential premises, normalized
	// (see package cadastral), e.g. 21:319:021:848:8:154.
	Cadastral string
}

// Registry looks up property rights by the owner's ИИН (person) or БИН (company).
type Registry interface {
	// OwnedPremises lists the premises registered to holder (12 digits).
	// An empty list means "owns nothing"; ErrUnavailable means "could not ask".
	OwnedPremises(ctx context.Context, holder string) ([]Premises, error)
	// CanRepresent reports whether the person (ИИН) may act for the company
	// (БИН): its director or an authorised representative per the state
	// register of legal entities (ГБД ЮЛ). A БИН is public, so it is never
	// trusted without this. ErrUnavailable means "could not ask".
	CanRepresent(ctx context.Context, iin, bin string) (bool, error)
	// Name is shown in logs ("stub", "smartbridge").
	Name() string
}

// ErrUnavailable: the register could not be reached or answered with an error.
var ErrUnavailable = errors.New("egov: property registry unavailable")
