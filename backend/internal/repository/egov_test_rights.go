package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
)

// egov_test_rights holds what testers told the egov stub: whether an ИИН/БИН
// owns its premises. Only the stub reads it; a real register never does.

// TestOwnership is the tester's answer for holder; known is false without one.
func (r *Repo) TestOwnership(ctx context.Context, holder string) (owns, known bool, err error) {
	err = r.db.QueryRowContext(ctx, `SELECT owns FROM egov_test_rights WHERE holder = $1`, holder).Scan(&owns)
	if errors.Is(err, sql.ErrNoRows) {
		return false, false, nil
	}
	if err != nil {
		return false, false, fmt.Errorf("repository.TestOwnership: %w", err)
	}
	return owns, true, nil
}

func (r *Repo) SetTestOwnership(ctx context.Context, holder string, owns bool) error {
	_, err := r.db.ExecContext(ctx, `
		INSERT INTO egov_test_rights (holder, owns) VALUES ($1, $2)
		ON CONFLICT (holder) DO UPDATE SET owns = EXCLUDED.owns, changed_at = now()`, holder, owns)
	if err != nil {
		return fmt.Errorf("repository.SetTestOwnership: %w", err)
	}
	return nil
}
