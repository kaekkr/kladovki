package service

import (
	"context"
	"errors"
	"strings"
	"sync"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/kaekkr/kladovki/internal/models"
	"github.com/kaekkr/kladovki/internal/repository"
	"golang.org/x/crypto/bcrypt"
)

type LoginInput struct {
	Login    string
	Password string
}

type RegisterInput struct {
	FullName     string
	Phone        string
	IIN          string
	Password     string
	JKID         *string
	Verification models.Verification
}

// Registration errors with user-facing meaning.
var (
	ErrIINTaken      = errors.New("Этот ИИН уже зарегистрирован. Войдите с паролем.")
	ErrPhoneTaken    = errors.New("Этот номер телефона уже используется.")
	ErrWeakPassword  = errors.New("Пароль должен быть не короче 6 символов.")
	ErrJKRequired    = errors.New("Откройте ссылку или QR-код, который выдал ваш ОСИ.")
	ErrInvalidIIN    = errors.New("ИИН должен состоять из 12 цифр.")
	ErrMissingFields = errors.New("Заполните ФИО и номер телефона.")
)

const minPasswordLen = 6

func ValidIIN(iin string) bool {
	if len(iin) != 12 {
		return false
	}
	for _, ch := range iin {
		if ch < '0' || ch > '9' {
			return false
		}
	}
	return true
}

// IINRegistered tells the login screen whether to ask for a password. It never
// says whether the ИИН owns property: anyone can call it with anyone's ИИН.
// Ownership is checked when the person registers.
func (s *Service) IINRegistered(ctx context.Context, iin string) (bool, error) {
	iin = strings.TrimSpace(iin)
	if !ValidIIN(iin) {
		return false, ErrInvalidIIN
	}
	return s.repo.IINRegistered(ctx, iin)
}

// validateRegistration checks the typed fields (all answered with 400) and
// returns the trimmed name, ИИН and canonical phone.
func validateRegistration(in RegisterInput) (fullName, iin, phone string, err error) {
	v := in.Verification
	if !cleanText(in.FullName, in.Phone, in.IIN, in.Password, v.OwnerType, v.PremisesKind,
		v.PremisesNumber, v.CompanyBIN, v.CompanyName, v.PremisesCadastral) {
		return "", "", "", ErrInvalidText
	}
	fullName = strings.TrimSpace(in.FullName)
	iin = strings.TrimSpace(in.IIN)
	switch {
	case !ValidIIN(iin):
		return "", "", "", ErrInvalidIIN
	case fullName == "" || strings.TrimSpace(in.Phone) == "":
		return "", "", "", ErrMissingFields
	case utf8.RuneCountInString(fullName) > maxNameLen:
		return "", "", "", ErrNameTooLong
	}
	phone, ok := NormalizePhone(in.Phone)
	if !ok {
		return "", "", "", ErrInvalidPhone
	}
	if err := checkPassword(in.Password); err != nil {
		return "", "", "", err
	}
	return fullName, iin, phone, nil
}

// Register creates a resident on first login. egov tells which premises the
// ИИН (or the company's БИН) owns and so which ЖК the resident belongs to; an
// old QR link (jk_id) only picks the ЖК when they own premises in several.
func (s *Service) Register(ctx context.Context, in RegisterInput) (*models.User, error) {
	fullName, iin, phone, err := validateRegistration(in)
	if err != nil {
		return nil, err
	}
	password := in.Password
	preferredJK := ""
	if in.JKID != nil {
		preferredJK = strings.TrimSpace(*in.JKID)
	}
	// Ownership and the ЖК come from egov; whatever premises the client sent is ignored.
	verification, jkID, err := s.verifyOwnership(ctx, iin, in.Verification, preferredJK)
	if err != nil {
		return nil, err
	}

	if taken, err := s.repo.IINRegistered(ctx, iin); err != nil {
		return nil, err
	} else if taken {
		return nil, ErrIINTaken
	}
	if taken, err := s.repo.PhoneRegistered(ctx, phone); err != nil {
		return nil, err
	} else if taken {
		return nil, ErrPhoneTaken
	}

	hashedPassword, err := HashPassword(password)
	if err != nil {
		return nil, err
	}

	user := &models.User{
		FullName:     fullName,
		Phone:        phone,
		PasswordHash: hashedPassword,
		Role:         models.RoleResident,
		JKID:         &jkID,
		IIN:          iin,

		// egov confirmed the ownership — no ОСИ approval needed.
		Status:         models.UserActive,
		OwnerType:      verification.OwnerType,
		PremisesKind:   verification.PremisesKind,
		PremisesNumber: verification.PremisesNumber,
		CompanyBIN:     verification.CompanyBIN,
		CompanyName:    verification.CompanyName,

		PremisesCadastral: verification.PremisesCadastral,
	}
	if err := s.repo.CreateUser(ctx, user); err != nil {
		return nil, err
	}
	return user, nil
}

func (s *Service) Login(ctx context.Context, in LoginInput) (*models.User, error) {
	login := strings.TrimSpace(in.Login)
	password := in.Password // not trimmed: registration keeps spaces too

	if login == "" || password == "" {
		return nil, ErrInvalid
	}

	user, err := s.GetUserByLogin(ctx, login)
	if err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			// Same bcrypt cost as a real check, so response time doesn't tell
			// whether an ИИН / phone / email is registered.
			CheckPassword(dummyHash(), password)
			return nil, ErrInvalidCredentials
		}
		return nil, err
	}

	if !CheckPassword(user.PasswordHash, password) {
		return nil, ErrInvalidCredentials
	}

	return s.recheckOwnership(ctx, user), nil
}

func (s *Service) Me(ctx context.Context, userID string) (*models.User, error) {
	userID = strings.TrimSpace(userID)
	if userID == "" {
		return nil, ErrInvalid
	}

	user, err := s.GetUserByID(ctx, userID)
	if err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			return nil, ErrNotFound
		}
		return nil, err
	}

	return user, nil
}

// ---------- Password Helpers ----------

// dummyHash is a bcrypt hash of a random value, computed once.
var dummyHash = sync.OnceValue(func() string {
	h, err := HashPassword(uuid.NewString())
	if err != nil {
		return "$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv"
	}
	return h
})

func HashPassword(pw string) (string, error) {
	b, err := bcrypt.GenerateFromPassword([]byte(pw), bcrypt.DefaultCost)
	return string(b), err
}

func CheckPassword(hash, pw string) bool {
	return bcrypt.CompareHashAndPassword([]byte(hash), []byte(pw)) == nil
}
