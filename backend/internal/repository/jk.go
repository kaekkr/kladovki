package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"github.com/kaekkr/kladovki/internal/models"
)

const jkColumns = `id, name, address, owner_id, created_at, cadastral_number`

func (r *Repo) GetJKByID(ctx context.Context, id string) (*models.JK, error) {
	query := fmt.Sprintf(`SELECT %s FROM jks WHERE id = $1`, jkColumns)
	return r.scanJK(r.db.QueryRowContext(ctx, query, id))
}

func (r *Repo) GetJKByName(ctx context.Context, name string) (*models.JK, error) {
	query := fmt.Sprintf(`SELECT %s FROM jks WHERE name = $1`, jkColumns)
	return r.scanJK(r.db.QueryRowContext(ctx, query, name))
}

// GetJKByCadastral finds the ЖК whose cadastral number is exactly number.
func (r *Repo) GetJKByCadastral(ctx context.Context, number string) (*models.JK, error) {
	if number == "" {
		return nil, ErrNotFound
	}
	query := fmt.Sprintf(`SELECT %s FROM jks WHERE cadastral_number = $1`, jkColumns)
	return r.scanJK(r.db.QueryRowContext(ctx, query, number))
}

func (r *Repo) ListJKs(ctx context.Context) ([]*models.JK, error) {
	query := fmt.Sprintf(`SELECT %s FROM jks ORDER BY created_at DESC`, jkColumns)
	rows, err := r.db.QueryContext(ctx, query)
	if err != nil {
		return nil, fmt.Errorf("repository.ListJKs query: %w", err)
	}
	defer rows.Close()

	var jks []*models.JK
	for rows.Next() {
		jk, err := r.scanJK(rows)
		if err != nil {
			return nil, fmt.Errorf("repository.ListJKs scan: %w", err)
		}
		jks = append(jks, jk)
	}

	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("repository.ListJKs rows: %w", err)
	}

	return jks, nil
}

func (r *Repo) scanJK(s rowScanner) (*models.JK, error) {
	var jk models.JK

	err := s.Scan(
		&jk.ID,
		&jk.Name,
		&jk.Address,
		&jk.OwnerID,
		&jk.CreatedAt,
		&jk.CadastralNumber,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}

	return &jk, nil
}

// TestJKCadastral is the cadastral number of the oldest ЖК that has one — the
// "test ЖК" the egov stub hands out flats in. "" when no ЖК has a number yet.
func (r *Repo) TestJKCadastral(ctx context.Context) (string, error) {
	var number string
	err := r.db.QueryRowContext(ctx, `
		SELECT cadastral_number FROM jks WHERE cadastral_number <> ''
		ORDER BY created_at, id LIMIT 1`).Scan(&number)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	if err != nil {
		return "", fmt.Errorf("repository.TestJKCadastral: %w", err)
	}
	return number, nil
}

// ActivateResident marks a pending/rejected resident as a confirmed owner
// (the egov register found their premises) and stores the premises.
func (r *Repo) ActivateResident(ctx context.Context, userID string, v models.Verification) error {
	res, err := r.db.ExecContext(ctx, `
		UPDATE users SET status = 'active', review_comment = '',
		       owner_type = $2, premises_kind = $3, premises_number = $4, company_bin = $5, company_name = $6,
		       premises_cadastral = $7
		WHERE id = $1 AND role = 'resident' AND status IN ('pending', 'rejected')`,
		userID, v.OwnerType, v.PremisesKind, v.PremisesNumber, v.CompanyBIN, v.CompanyName, v.PremisesCadastral)
	if err != nil {
		return fmt.Errorf("repository.ActivateResident: %w", err)
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrLocked
	}
	return nil
}
