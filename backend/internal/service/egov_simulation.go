package service

import (
	"context"
	"errors"
	"fmt"

	"github.com/kaekkr/kladovki/internal/cadastral"
	"github.com/kaekkr/kladovki/internal/egov"
	"github.com/kaekkr/kladovki/internal/models"
)

// Until a real register is connected, testers play its part: they say that a
// resident sold (or got back) their premises, and the app finds out the way it
// will from egov — by asking at the next login. Nothing else here is special to
// testing, so connecting the real register changes only who answers.

// ErrNoSimulation: a real register (or none) is connected, or the stub doesn't know this ЖК.
var ErrNoSimulation = errors.New("Имитация egov доступна только на тестовом стенде.")

// OwnershipSimulation is the state of the test switch on «Жители».
type OwnershipSimulation struct {
	Available bool `json:"available"`
	// FormerOwnerIDs: residents the stub will answer "owns nothing" about.
	FormerOwnerIDs []string `json:"former_owner_ids"`
}

func (s *Service) simulationCovers(ctx context.Context, jkID string) (bool, error) {
	stub, ok := s.registry.(egov.Stub)
	if !ok {
		return false, nil
	}
	jk, err := s.repo.GetJKByID(ctx, jkID)
	if err != nil {
		return false, err
	}
	return stub.Covers(ctx, cadastral.Normalize(jk.CadastralNumber))
}

func (s *Service) OwnershipSimulation(ctx context.Context, jkID string) (OwnershipSimulation, error) {
	out := OwnershipSimulation{FormerOwnerIDs: []string{}}
	ok, err := s.simulationCovers(ctx, jkID)
	if err != nil || !ok {
		return out, err
	}
	residents, err := s.repo.ListResidents(ctx, jkID, "")
	if err != nil {
		return out, err
	}
	out.Available = true
	for _, u := range residents {
		holder := rightsHolder(u)
		if holder == "" {
			continue
		}
		owned, err := s.registry.OwnedPremises(ctx, holder)
		if err != nil {
			return out, fmt.Errorf("service.OwnershipSimulation: %w", err)
		}
		if len(owned) == 0 {
			out.FormerOwnerIDs = append(out.FormerOwnerIDs, u.ID)
		}
	}
	return out, nil
}

// SimulateOwnership makes the stub answer that the resident does or doesn't own
// their premises. The resident's access changes at their next login.
func (s *Service) SimulateOwnership(ctx context.Context, jkID, userID string, owns bool) error {
	ok, err := s.simulationCovers(ctx, jkID)
	if err != nil {
		return err
	}
	if !ok {
		return ErrNoSimulation
	}
	u, err := s.repo.GetUserByID(ctx, userID)
	if err != nil {
		return mapRepoErr(err)
	}
	if u.Role != models.RoleResident || u.JKID == nil || *u.JKID != jkID {
		return ErrNotFound
	}
	holder := rightsHolder(u)
	if holder == "" {
		return ErrInvalidIIN
	}
	return s.repo.SetTestOwnership(ctx, holder, owns)
}

// rightsHolder: the ИИН/БИН the premises are registered to ("" = unknown, old accounts).
func rightsHolder(u *models.User) string {
	if u.OwnerType == models.OwnerCompany {
		return u.CompanyBIN
	}
	return u.IIN
}
