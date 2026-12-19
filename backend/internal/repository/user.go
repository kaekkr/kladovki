package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/kaekkr/kladovki/internal/models"
)

const userColumns = `id, full_name, phone, email, password_hash, role, jk_id, created_at, iin,
	status, review_comment, owner_type, premises_kind, premises_number, company_bin, company_name, must_change_password,
	premises_cadastral, token_version, ownership_lost_at IS NOT NULL`

func (r *Repo) CreateUser(ctx context.Context, u *models.User) error {
	if u.ID == "" {
		u.ID = uuid.NewString()
	}

	query := `
    INSERT INTO users (
        id, full_name, phone, email, password_hash,
        role, jk_id, created_at, iin,
        status, owner_type, premises_kind, premises_number, company_bin, company_name,
        premises_cadastral
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
    RETURNING created_at
	`
	now := time.Now().UTC()
	if u.Status == "" {
		u.Status = models.UserActive
	}
	if u.OwnerType == "" {
		u.OwnerType = models.OwnerPerson
	}
	if u.PremisesKind == "" {
		u.PremisesKind = models.PremisesFlat
	}

	return r.db.QueryRowContext(
		ctx,
		query,
		u.ID,
		u.FullName,
		u.Phone,
		nullString(u.Email),
		u.PasswordHash,
		u.Role,
		nullStringPtr(u.JKID),
		now,
		u.IIN,
		u.Status, u.OwnerType, u.PremisesKind, u.PremisesNumber, u.CompanyBIN, u.CompanyName,
		u.PremisesCadastral,
	).Scan(&u.CreatedAt)
}

func (r *Repo) GetUserByID(ctx context.Context, id string) (*models.User, error) {
	query := fmt.Sprintf(`SELECT %s FROM users WHERE id = $1`, userColumns)
	return r.scanUser(r.db.QueryRowContext(ctx, query, id))
}

func (r *Repo) GetUserByPhone(ctx context.Context, phone string) (*models.User, error) {
	query := fmt.Sprintf(`SELECT %s FROM users WHERE phone = $1`, userColumns)
	return r.scanUser(r.db.QueryRowContext(ctx, query, phone))
}

// GetUserByIIN finds a user by ИИН (unique).
func (r *Repo) GetUserByIIN(ctx context.Context, iin string) (*models.User, error) {
	query := fmt.Sprintf(`SELECT %s FROM users WHERE iin = $1`, userColumns)
	return r.scanUser(r.db.QueryRowContext(ctx, query, iin))
}

// ErrAmbiguousPhone: more than one account holds this number (legacy rows).
var ErrAmbiguousPhone = errors.New("phone matches several users")

// GetUserByPhoneLogin finds a user by phone number: a valid KZ number
// (canonical non-empty) matches every stored spelling of it by digit key;
// anything else matches the raw text exactly. Two matching accounts (legacy
// duplicates) → ErrAmbiguousPhone: never pick one arbitrarily. The superadmin
// placeholder phone (superadmin:…) is never a login.
func (r *Repo) GetUserByPhoneLogin(ctx context.Context, canonical, raw string) (*models.User, error) {
	where, arg := `phone = $1`, raw
	if canonical != "" {
		where, arg = samePhoneSQL("phone", "$1"), canonical
	}
	rows, err := r.db.QueryContext(ctx, `SELECT `+userColumns+` FROM users
		WHERE phone NOT LIKE 'superadmin:%' AND `+where+` LIMIT 2`, arg)
	if err != nil {
		return nil, fmt.Errorf("repository.GetUserByPhoneLogin: %w", err)
	}
	defer rows.Close()
	var found []*models.User
	for rows.Next() {
		u, err := r.scanUser(rows)
		if err != nil {
			return nil, fmt.Errorf("repository.GetUserByPhoneLogin scan: %w", err)
		}
		found = append(found, u)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("repository.GetUserByPhoneLogin rows: %w", err)
	}
	switch len(found) {
	case 0:
		return nil, ErrNotFound
	case 1:
		return found[0], nil
	}
	return nil, ErrAmbiguousPhone
}

func (r *Repo) scanUser(s rowScanner) (*models.User, error) {
	var u models.User
	var email, jkID, iin sql.NullString

	err := s.Scan(
		&u.ID,
		&u.FullName,
		&u.Phone,
		&email,
		&u.PasswordHash,
		&u.Role,
		&jkID,
		&u.CreatedAt,
		&iin,
		&u.Status, &u.ReviewComment, &u.OwnerType, &u.PremisesKind, &u.PremisesNumber, &u.CompanyBIN, &u.CompanyName,
		&u.MustChangePassword,
		&u.PremisesCadastral,
		&u.TokenVersion,
		&u.OwnershipLost,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}

	if iin.Valid {
		u.IIN = iin.String
	}

	if email.Valid {
		u.Email = email.String
	}
	if jkID.Valid {
		u.JKID = &jkID.String
	}

	return &u, nil
}

// SetOwnershipLost records egov's answer at login. changed is false when
// nothing is new, so the ОСИ is told only once.
func (r *Repo) SetOwnershipLost(ctx context.Context, userID string, lost bool) (changed bool, err error) {
	res, err := r.db.ExecContext(ctx, `
		UPDATE users SET ownership_lost_at = CASE WHEN $2 THEN now() END
		WHERE id = $1 AND role = 'resident' AND (ownership_lost_at IS NOT NULL) <> $2`, userID, lost)
	if err != nil {
		return false, fmt.Errorf("repository.SetOwnershipLost: %w", err)
	}
	n, err := res.RowsAffected()
	return n > 0, err
}

func (r *Repo) IINRegistered(ctx context.Context, iin string) (bool, error) {
	var ok bool
	err := r.db.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM users WHERE iin = $1)`, iin).Scan(&ok)
	return ok, err
}

func (r *Repo) PhoneRegistered(ctx context.Context, phone string) (bool, error) {
	var ok bool
	err := r.db.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM users WHERE `+samePhoneSQL("phone", "$1")+`)`, phone).Scan(&ok)
	return ok, err
}

// ListResidents returns residents of a ЖК, optionally filtered by status, newest first.
func (r *Repo) ListResidents(ctx context.Context, jkID, status string) ([]*models.User, error) {
	rows, err := r.db.QueryContext(ctx, fmt.Sprintf(`
		SELECT %s FROM users
		WHERE jk_id = $1 AND role = 'resident' AND ($2 = '' OR status = $2)
		ORDER BY created_at DESC`, userColumns), jkID, status)
	if err != nil {
		return nil, fmt.Errorf("repository.ListResidents: %w", err)
	}
	defer rows.Close()
	list := []*models.User{}
	for rows.Next() {
		u, err := r.scanUser(rows)
		if err != nil {
			return nil, fmt.Errorf("repository.ListResidents scan: %w", err)
		}
		list = append(list, u)
	}
	return list, rows.Err()
}

func (r *Repo) CountPendingResidents(ctx context.Context, jkID string) (int64, error) {
	var n int64
	err := r.db.QueryRowContext(ctx, `
		SELECT count(*) FROM users WHERE jk_id = $1 AND role = 'resident' AND status = 'pending'`, jkID).Scan(&n)
	return n, err
}

// SetResidentStatus is the ОСИ decision on a resident of their own ЖК. It
// applies only while the resident is in status from: ErrNotFound when there is
// no such resident in the ЖК, ErrLocked when the status is different.
func (r *Repo) SetResidentStatus(ctx context.Context, userID, jkID string, from, status models.UserStatus, comment, adminID string) error {
	res, err := r.db.ExecContext(ctx, `
		UPDATE users SET status = $3, review_comment = $4, reviewed_by = $5, reviewed_at = now()
		WHERE id = $1 AND jk_id = $2 AND role = 'resident' AND status = $6`, userID, jkID, status, comment, adminID, from)
	if err != nil {
		return fmt.Errorf("repository.SetResidentStatus: %w", err)
	}
	if n, _ := res.RowsAffected(); n > 0 {
		return nil
	}
	var exists bool
	if err := r.db.QueryRowContext(ctx, `
		SELECT EXISTS (SELECT 1 FROM users WHERE id = $1 AND jk_id = $2 AND role = 'resident')`,
		userID, jkID).Scan(&exists); err != nil {
		return fmt.Errorf("repository.SetResidentStatus exists: %w", err)
	}
	if !exists {
		return ErrNotFound
	}
	return ErrLocked
}

// ResubmitVerification updates what a pending/rejected user declares and puts them back in the queue.
func (r *Repo) ResubmitVerification(ctx context.Context, userID string, v models.Verification) error {
	res, err := r.db.ExecContext(ctx, `
		UPDATE users SET status = 'pending', review_comment = '',
		       owner_type = $2, premises_kind = $3, premises_number = $4, company_bin = $5, company_name = $6,
		       premises_cadastral = $7
		WHERE id = $1 AND role = 'resident' AND status IN ('pending', 'rejected')`,
		userID, v.OwnerType, v.PremisesKind, v.PremisesNumber, v.CompanyBIN, v.CompanyName, v.PremisesCadastral)
	if err != nil {
		return fmt.Errorf("repository.ResubmitVerification: %w", err)
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrLocked
	}
	return nil
}

// SetPassword stores a new password hash; mustChange forces a change at next login.
// It bumps token_version, so every existing session of the user ends.
func (r *Repo) SetPassword(ctx context.Context, userID, hash string, mustChange bool) error {
	res, err := r.db.ExecContext(ctx, `UPDATE users SET password_hash = $2, must_change_password = $3,
		token_version = token_version + 1 WHERE id = $1`,
		userID, hash, mustChange)
	if err != nil {
		return fmt.Errorf("repository.SetPassword: %w", err)
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}

// ResetResidentPassword sets a temporary password for a resident of the given ЖК.
func (r *Repo) ResetResidentPassword(ctx context.Context, userID, jkID, hash string) error {
	res, err := r.db.ExecContext(ctx, `
		UPDATE users SET password_hash = $3, must_change_password = true, token_version = token_version + 1
		WHERE id = $1 AND jk_id = $2 AND role = 'resident'`, userID, jkID, hash)
	if err != nil {
		return fmt.Errorf("repository.ResetResidentPassword: %w", err)
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}

// GetSessionUser is the per-request auth lookup (primary key, one row).
func (r *Repo) GetSessionUser(ctx context.Context, id string) (*models.SessionUser, error) {
	var u models.SessionUser
	var jkID sql.NullString
	err := r.db.QueryRowContext(ctx, `
		SELECT id, role, jk_id, status, token_version, must_change_password FROM users WHERE id = $1`, id).
		Scan(&u.ID, &u.Role, &jkID, &u.Status, &u.TokenVersion, &u.MustChangePassword)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("repository.GetSessionUser: %w", err)
	}
	u.JKID = jkID.String
	return &u, nil
}

// RevokeSessions bumps token_version when it still equals version (the
// session being logged out), ending every session issued before.
func (r *Repo) RevokeSessions(ctx context.Context, userID string, version int) error {
	_, err := r.db.ExecContext(ctx, `
		UPDATE users SET token_version = token_version + 1 WHERE id = $1 AND token_version = $2`, userID, version)
	if err != nil {
		return fmt.Errorf("repository.RevokeSessions: %w", err)
	}
	return nil
}

// UpdatePhone sets a user's (already normalized) phone. ErrPhoneTaken when another user has it.
func (r *Repo) UpdatePhone(ctx context.Context, userID, phone string) error {
	var taken bool
	if err := r.db.QueryRowContext(ctx,
		`SELECT EXISTS (SELECT 1 FROM users WHERE `+samePhoneSQL("phone", "$1")+` AND id <> $2)`, phone, userID).Scan(&taken); err != nil {
		return fmt.Errorf("repository.UpdatePhone check: %w", err)
	}
	if taken {
		return ErrPhoneTaken
	}
	res, err := r.db.ExecContext(ctx, `UPDATE users SET phone = $2 WHERE id = $1`, userID, phone)
	if err != nil {
		if isUniqueViolation(err) {
			return ErrPhoneTaken
		}
		return fmt.Errorf("repository.UpdatePhone: %w", err)
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}

// isUniqueViolation: Postgres 23505 (two concurrent updates to the same phone).
func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}
