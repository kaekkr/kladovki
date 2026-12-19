package service

import (
	"context"
	"errors"
	"log"
	"time"

	"github.com/kaekkr/kladovki/internal/cadastral"
	"github.com/kaekkr/kladovki/internal/models"
)

// registryTimeout bounds egov lookups made while the user waits on the login screen.
const registryTimeout = 5 * time.Second

// partialRegistry is a register that knows only some ЖК (the stub: one test
// ЖК). Its silence about any other ЖК doesn't mean the ownership ended.
type partialRegistry interface {
	Covers(ctx context.Context, complexNo string) (bool, error)
}

// recheckOwnership asks egov at login whether an active resident still owns
// premises in their ЖК (or represents a company that does) and records the
// answer. A former owner can sign in, but requireApproved stops new bookings,
// renewals and payments. Without a clear answer nothing changes, and the login
// never fails because of it.
func (s *Service) recheckOwnership(ctx context.Context, u *models.User) *models.User {
	if u.Role != models.RoleResident || u.Status != models.UserActive || u.IIN == "" || u.JKID == nil {
		return u
	}
	lookup, cancel := context.WithTimeout(ctx, registryTimeout)
	defer cancel()
	owns, known, err := s.stillOwns(lookup, u)
	if err != nil {
		log.Printf("recheckOwnership %s: %v", u.ID, err)
		return u
	}
	if !known {
		return u
	}
	changed, err := s.repo.SetOwnershipLost(ctx, u.ID, !owns)
	if err != nil {
		log.Printf("recheckOwnership %s: %v", u.ID, err)
		return u
	}
	checked := *u
	checked.OwnershipLost = !owns
	if changed && !owns {
		s.notifyOwnershipLost(ctx, &checked)
	}
	return &checked
}

// stillOwns: known is false when the question can't be answered for this ЖК.
func (s *Service) stillOwns(ctx context.Context, u *models.User) (owns, known bool, err error) {
	jk, err := s.repo.GetJKByID(ctx, *u.JKID)
	if err != nil {
		return false, false, err
	}
	number := cadastral.Normalize(jk.CadastralNumber)
	if number == "" {
		return false, false, nil
	}
	if p, ok := s.registry.(partialRegistry); ok {
		covered, err := p.Covers(ctx, number)
		if err != nil || !covered {
			return false, false, err
		}
	}
	holder, err := s.ownershipHolder(ctx, u.IIN, models.Verification{OwnerType: u.OwnerType, CompanyBIN: u.CompanyBIN})
	switch {
	case errors.Is(err, ErrNotRepresentative):
		return false, true, nil
	case errors.Is(err, ErrInvalidBIN): // old account without a БИН: nobody to look up
		return false, false, nil
	case err != nil:
		return false, false, err
	}
	owns, err = s.ownsInJK(ctx, holder, jk.ID)
	return owns, err == nil, err
}
