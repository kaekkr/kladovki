package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"github.com/google/uuid"
)

// SetStoragePhoto saves the unit's only photo, replacing an older one, and
// returns its new version.
func (r *Repo) SetStoragePhoto(ctx context.Context, storageID string, data []byte) (string, error) {
	version := uuid.NewString()
	if _, err := r.db.ExecContext(ctx, `
		INSERT INTO storage_photos (storage_id, version, data) VALUES ($1, $2, $3)
		ON CONFLICT (storage_id) DO UPDATE
		SET version = EXCLUDED.version, data = EXCLUDED.data, updated_at = now()`,
		storageID, version, data); err != nil {
		return "", fmt.Errorf("repository.SetStoragePhoto: %w", err)
	}
	return version, nil
}

func (r *Repo) GetStoragePhoto(ctx context.Context, storageID string) (version string, data []byte, err error) {
	err = r.db.QueryRowContext(ctx, `SELECT version, data FROM storage_photos WHERE storage_id = $1`, storageID).
		Scan(&version, &data)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil, ErrNotFound
	}
	if err != nil {
		return "", nil, fmt.Errorf("repository.GetStoragePhoto: %w", err)
	}
	return version, data, nil
}

func (r *Repo) DeleteStoragePhoto(ctx context.Context, storageID string) error {
	if _, err := r.db.ExecContext(ctx, `DELETE FROM storage_photos WHERE storage_id = $1`, storageID); err != nil {
		return fmt.Errorf("repository.DeleteStoragePhoto: %w", err)
	}
	return nil
}
