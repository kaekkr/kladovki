package service

import (
	"context"
	"errors"
	"fmt"
	"log"
	"strings"

	"github.com/kaekkr/kladovki/internal/cadastral"
	"github.com/kaekkr/kladovki/internal/egov"
	"github.com/kaekkr/kladovki/internal/models"
	"github.com/kaekkr/kladovki/internal/repository"
)

// Ownership comes from the egov real-estate register (package egov): the
// resident types no cadastral number and the ОСИ confirms nobody by hand.
// A premises 21:319:021:848:8:154 belongs to the ЖК 21:319:021:848:8.
var (
	ErrNotOwner = errors.New("По данным egov у вас нет квартиры или помещения в ЖК, подключённом к Kladovki. " +
		"Арендовать кладовки могут только собственники.")
	ErrOwnerOtherJK = errors.New("По данным egov ваше помещение находится в другом ЖК.")
	// ErrRegistryUnavailable: egov did not answer — nothing the user typed is wrong.
	ErrRegistryUnavailable = errors.New("Не удалось проверить собственность через egov. Попробуйте ещё раз через несколько минут.")
	ErrNotRepresentative   = errors.New("По данным egov вы не руководитель и не уполномоченный представитель компании с этим БИН. " +
		"Зарегистрироваться от имени компании может только её представитель.")
	ErrSuccessorNotOwner = errors.New("По данным egov у владельца этого ИИН нет квартиры или помещения в вашем ЖК. " +
		"Передать кладовку можно только собственнику в этом ЖК.")
)

// SetPropertyRegistry replaces the egov register (default: the stub).
func (s *Service) SetPropertyRegistry(r egov.Registry) { s.registry = r }

// PropertyRegistryName is "stub" or the real integration's name.
func (s *Service) PropertyRegistryName() string { return s.registry.Name() }

// ownedPremises is one registered premises inside a ЖК connected to Kladovki.
type ownedPremises struct {
	JKID      string
	Cadastral string
	Unit      string
}

// premisesInJKs asks egov what holder (ИИН/БИН) owns and keeps the premises
// that lie in a connected ЖК.
func (s *Service) premisesInJKs(ctx context.Context, holder string) ([]ownedPremises, error) {
	rights, err := s.registry.OwnedPremises(ctx, holder)
	if err != nil {
		log.Printf("egov %s: %v", s.registry.Name(), err)
		return nil, ErrRegistryUnavailable
	}
	var out []ownedPremises
	for _, p := range rights {
		number := cadastral.Normalize(p.Cadastral)
		complexNo, unit, ok := cadastral.SplitPremises(number)
		if !ok {
			continue
		}
		jk, err := s.repo.GetJKByCadastral(ctx, complexNo)
		if errors.Is(err, repository.ErrNotFound) {
			continue
		}
		if err != nil {
			return nil, fmt.Errorf("service.premisesInJKs: %w", err)
		}
		out = append(out, ownedPremises{JKID: jk.ID, Cadastral: number, Unit: unit})
	}
	return out, nil
}

// ownershipHolder is whose rights are looked up: the company's БИН when the
// user represents a company (egov must confirm they may), otherwise their own ИИН.
func (s *Service) ownershipHolder(ctx context.Context, iin string, declared models.Verification) (string, error) {
	if strings.TrimSpace(declared.OwnerType) != models.OwnerCompany {
		return iin, nil
	}
	bin := strings.TrimSpace(declared.CompanyBIN)
	if !ValidIIN(bin) {
		return "", ErrInvalidBIN
	}
	ok, err := s.registry.CanRepresent(ctx, iin, bin)
	if err != nil {
		log.Printf("egov %s: represent: %v", s.registry.Name(), err)
		return "", ErrRegistryUnavailable
	}
	if !ok {
		return "", ErrNotRepresentative
	}
	return bin, nil
}

// verifyOwnership finds the premises iin (or the declared company) owns in a
// connected ЖК. preferredJK ("" = any) wins when the owner has premises in several.
// Only OwnerType / CompanyBIN / CompanyName are taken from declared; the
// premises come from egov.
func (s *Service) verifyOwnership(ctx context.Context, iin string, declared models.Verification, preferredJK string) (models.Verification, string, error) {
	holder, err := s.ownershipHolder(ctx, iin, declared)
	if err != nil {
		return declared, "", err
	}
	owned, err := s.premisesInJKs(ctx, holder)
	if err != nil {
		return declared, "", err
	}
	if len(owned) == 0 {
		return declared, "", ErrNotOwner
	}
	pick := owned[0]
	for _, p := range owned {
		if p.JKID == preferredJK {
			pick = p
			break
		}
	}
	v := declared
	v.PremisesCadastral = pick.Cadastral
	v.PremisesNumber = pick.Unit
	v.PremisesKind = cadastral.UnitKind(pick.Unit)
	v, err = normalizeVerification(v)
	if err != nil {
		return declared, "", err
	}
	return v, pick.JKID, nil
}

// ownsInJK reports whether holder owns premises in the ЖК jkID.
func (s *Service) ownsInJK(ctx context.Context, holder, jkID string) (bool, error) {
	owned, err := s.premisesInJKs(ctx, holder)
	if err != nil {
		return false, err
	}
	for _, p := range owned {
		if p.JKID == jkID {
			return true, nil
		}
	}
	return false, nil
}
