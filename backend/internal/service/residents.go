package service

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/kaekkr/kladovki/internal/models"
	"github.com/kaekkr/kladovki/internal/notify"
	"github.com/kaekkr/kladovki/internal/repository"
)

// Only owners of a flat or commercial premises in the ЖК may rent (user
// agreement п. 2.1). egov confirms it at registration (see ownership.go); the
// ОСИ can still block a resident. "pending"/"rejected" remain only on accounts
// created before the egov check — they re-check via ResubmitVerification.
var (
	ErrNotApproved      = errors.New("Собственность не подтверждена. Нажмите «Проверить через egov» на главной странице — после подтверждения бронирование станет доступно.")
	ErrPremisesRequired = errors.New("Укажите номер квартиры или помещения.")
	ErrPremisesKind     = errors.New("Укажите тип помещения: квартира или коммерческое помещение.")
	ErrInvalidBIN       = errors.New("БИН компании должен состоять из 12 цифр.")
	ErrCompanyName      = errors.New("Укажите название компании.")
	ErrReasonRequired   = errors.New("Укажите причину отказа.")
	ErrAlreadyReviewed  = errors.New("Аккаунт уже подтверждён.")
)

// normalizeVerification validates what a user declares about their property.
func normalizeVerification(v models.Verification) (models.Verification, error) {
	if !cleanText(v.OwnerType, v.PremisesKind, v.PremisesNumber, v.CompanyBIN, v.CompanyName, v.PremisesCadastral) {
		return v, ErrInvalidText
	}
	v.OwnerType = strings.TrimSpace(v.OwnerType)
	v.PremisesKind = strings.TrimSpace(v.PremisesKind)
	v.PremisesNumber = strings.TrimSpace(v.PremisesNumber)
	v.CompanyBIN = strings.TrimSpace(v.CompanyBIN)
	v.CompanyName = strings.TrimSpace(v.CompanyName)
	v.PremisesCadastral = strings.TrimSpace(v.PremisesCadastral)

	if v.OwnerType == "" {
		v.OwnerType = models.OwnerPerson
	}
	if v.PremisesKind == "" {
		v.PremisesKind = models.PremisesFlat
	}
	if v.PremisesKind != models.PremisesFlat && v.PremisesKind != models.PremisesCommercial {
		return v, ErrPremisesKind
	}
	if v.PremisesNumber == "" || len([]rune(v.PremisesNumber)) > 50 {
		return v, ErrPremisesRequired
	}
	switch v.OwnerType {
	case models.OwnerPerson:
		v.CompanyBIN, v.CompanyName = "", ""
	case models.OwnerCompany:
		if !ValidIIN(v.CompanyBIN) { // БИН has the same 12-digit format as ИИН
			return v, ErrInvalidBIN
		}
		if v.CompanyName == "" || len([]rune(v.CompanyName)) > 255 {
			return v, ErrCompanyName
		}
	default:
		return v, ErrMissingFields
	}
	return v, nil
}

// approvalError is a status-specific variant of ErrNotApproved: errors.Is(err,
// ErrNotApproved) holds for all of them, and Error() is the message to show.
type approvalError struct{ msg string }

func (e approvalError) Error() string        { return e.msg }
func (e approvalError) Is(target error) bool { return target == ErrNotApproved }

var (
	ErrAccountRejected = approvalError{"Собственность не подтверждена. Нажмите «Проверить через egov» на главной странице — после подтверждения бронирование и оплата станут доступны."}
	ErrAccountBlocked  = approvalError{"Аккаунт заблокирован ОСИ. Бронирование, продление и оплата недоступны — обратитесь в ОСИ."}
	ErrOwnershipLost   = approvalError{"По данным egov вы больше не собственник в этом ЖК. Бронирование, продление и оплата недоступны — обратитесь в ОСИ."}
)

// requireApproved blocks booking, payment and renewal for users the ОСИ has
// not confirmed (pending), rejected or blocked.
func (s *Service) requireApproved(ctx context.Context, userID string) error {
	u, err := s.repo.GetUserByID(ctx, userID)
	if err != nil {
		return err
	}
	if u.Role != models.RoleResident {
		return nil
	}
	switch u.Status {
	case models.UserActive:
		if u.OwnershipLost {
			return ErrOwnershipLost
		}
		return nil
	case models.UserRejected:
		return ErrAccountRejected
	case models.UserBlocked:
		return ErrAccountBlocked
	default:
		return ErrNotApproved
	}
}

func (s *Service) ListResidents(ctx context.Context, jkID, status string) ([]*models.User, error) {
	switch models.UserStatus(status) {
	case "", models.UserPending, models.UserActive, models.UserRejected, models.UserBlocked:
	default:
		return nil, ErrInvalid
	}
	return s.repo.ListResidents(ctx, jkID, status)
}

func (s *Service) CountPendingResidents(ctx context.Context, jkID string) (int64, error) {
	return s.repo.CountPendingResidents(ctx, jkID)
}

// ErrWrongResidentStatus: the action doesn't apply to the resident's current status.
var ErrWrongResidentStatus = errors.New("Это действие недоступно для текущего статуса жителя.")

// ReviewResident applies an ОСИ decision. Ownership is confirmed by egov, so
// the ОСИ can only block an active resident and unblock ("approve") a blocked
// one; reject (reason required) remains for legacy pending accounts.
func (s *Service) ReviewResident(ctx context.Context, jkID, adminID, userID, action, comment string) error {
	comment = strings.TrimSpace(comment)
	var from, status models.UserStatus
	var msg notify.Message
	switch action {
	case "approve":
		from, status, comment = models.UserBlocked, models.UserActive, ""
		msg = notify.Message{
			Title: "Доступ восстановлен",
			Body:  "ОСИ снял ограничение. Вы снова можете бронировать и продлевать кладовки.",
			Link:  "/app/storages",
		}
	case "reject":
		if comment == "" {
			return ErrReasonRequired
		}
		from, status = models.UserPending, models.UserRejected
		msg = notify.Message{
			Title: "Заявка на доступ отклонена",
			Body:  "ОСИ отклонил заявку: " + comment + ". Исправьте данные в профиле и отправьте заново.",
			Link:  "/app/profile",
		}
	case "block":
		from, status = models.UserActive, models.UserBlocked
		body := "ОСИ ограничил доступ к бронированию кладовок."
		if comment != "" {
			body += " Причина: " + comment + "."
		}
		msg = notify.Message{Title: "Доступ ограничен", Body: body, Link: "/app/profile"}
	default:
		return ErrInvalid
	}

	if err := s.repo.SetResidentStatus(ctx, userID, jkID, from, status, comment, adminID); err != nil {
		switch {
		case errors.Is(err, repository.ErrNotFound):
			return ErrNotFound
		case errors.Is(err, repository.ErrLocked):
			return ErrWrongResidentStatus
		}
		return err
	}
	s.Notify(ctx, userID, KindAccountStatus, msg, fmt.Sprintf("account:%s:%s:%d", userID, status, time.Now().UnixNano()))
	return nil
}

// ResubmitVerification re-asks egov for a pending or rejected user (accounts
// from before the egov check): when their premises in their ЖК are found the
// account becomes active. declared only says person / company (БИН).
func (s *Service) ResubmitVerification(ctx context.Context, userID string, declared models.Verification) error {
	u, err := s.repo.GetUserByID(ctx, userID)
	if err != nil {
		return err
	}
	if u.Status != models.UserPending && u.Status != models.UserRejected {
		return ErrAlreadyReviewed
	}
	if u.JKID == nil {
		return ErrNotOwner
	}
	v, jkID, err := s.verifyOwnership(ctx, u.IIN, declared, *u.JKID)
	if err != nil {
		return err
	}
	if jkID != *u.JKID {
		return ErrOwnerOtherJK
	}
	if err := s.repo.ActivateResident(ctx, userID, v); err != nil {
		if errors.Is(err, repository.ErrLocked) {
			return ErrAlreadyReviewed
		}
		return err
	}
	return nil
}
