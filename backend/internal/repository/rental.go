package repository

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/kaekkr/kladovki/internal/models"
)

const rentalDetailsColumns = `
	r.id,
	r.storage_id,
	s.number,
	r.user_id,
	u.full_name,
	u.phone,
	r.jk_id,
	r.months,
	r.price_per_month,
	r.total_paid + ` + legacyDeductedRefundSQL + `,
	r.starts_at,
	r.ends_at,
	r.status,
	r.created_at,
	COALESCE((SELECT SUM(q.amount) FROM requests q
	          WHERE q.rental_id = r.id AND q.status = 'open'
	            AND q.type IN ('payment_refund', 'tariff_recalc')), 0)::bigint,
	u.owner_type, u.premises_kind, u.premises_number, u.company_name,
	u.ownership_lost_at IS NOT NULL,
	(SELECT json_build_object('request_id', q.id, 'old_price', q.old_price, 'new_price', q.new_price,
	                          'amount', q.amount, 'created_at', q.created_at)::text
	 FROM requests q
	 WHERE q.rental_id = r.id AND q.type = 'tariff_recalc' AND q.status = 'awaiting_choice'
	 ORDER BY q.created_at DESC LIMIT 1)
`

// legacyDeductedRefundSQL: open tariff refunds chosen before 2026-11-22 were
// already taken off total_paid. They are added back for display, so «Оплачено»
// and refund_pending read the same as for a new refund until it is returned.
const legacyDeductedRefundSQL = `COALESCE((SELECT SUM(q.amount) FROM requests q
	WHERE q.rental_id = r.id AND q.type = 'tariff_recalc' AND q.status = 'open'
	  AND q.refund_deducted), 0)::bigint`

// MaxUnpaidHoldsPerUser: live `locked` (unpaid) bookings one user may have at once.
const MaxUnpaidHoldsPerUser = 1

func (r *Repo) LockStorage(
	ctx context.Context,
	storageID string,
	userID string,
	jkID string,
	months int,
	pricePerMonth int64,
	lockDuration time.Duration,
) (*models.Rental, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, fmt.Errorf("repository.LockStorage begin tx: %w", err)
	}
	defer tx.Rollback()

	now := time.Now().UTC()
	lockEndsAt := now.Add(lockDuration)

	// 0. One live unpaid hold per user (QA: one resident could hold every free
	// storage). The user row lock serialises concurrent bookings by one user.
	var holds int
	err = tx.QueryRowContext(ctx, `SELECT 1 FROM users WHERE id = $1 FOR UPDATE`, userID).Scan(new(int))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("repository.LockStorage lock user: %w", err)
	}
	if err := tx.QueryRowContext(ctx, `
		SELECT count(*) FROM rentals WHERE user_id = $1 AND status = 'locked' AND ends_at > $2`,
		userID, now).Scan(&holds); err != nil {
		return nil, fmt.Errorf("repository.LockStorage count holds: %w", err)
	}
	if holds >= MaxUnpaidHoldsPerUser {
		return nil, ErrHoldLimit
	}

	// 1. Lock the storage row.
	var storageStatus string
	var transferToIIN sql.NullString
	var transferUntil sql.NullTime
	err = tx.QueryRowContext(
		ctx,
		`SELECT status, transfer_to_iin, transfer_until
FROM storages
WHERE id = $1
FOR UPDATE`,
		storageID,
	).Scan(&storageStatus, &transferToIIN, &transferUntil)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("repository.LockStorage get storage: %w", err)
	}

	// A handover whose window has passed no longer reserves the storage.
	if transferToIIN.Valid && transferToIIN.String != "" && (!transferUntil.Valid || !transferUntil.Time.After(now)) {
		if _, err := tx.ExecContext(ctx, `UPDATE storages SET transfer_to_iin = NULL, transfer_until = NULL WHERE id = $1`, storageID); err != nil {
			return nil, fmt.Errorf("repository.LockStorage clear lapsed transfer: %w", err)
		}
		transferToIIN = sql.NullString{}
	}

	if transferToIIN.Valid && transferToIIN.String != "" {

		var userIIN sql.NullString
		err = tx.QueryRowContext(ctx, `
			SELECT iin
			FROM users
			WHERE id = $1
		`, userID).Scan(&userIIN)
		if err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return nil, ErrNotFound
			}
			return nil, fmt.Errorf("repository.LockStorage get user IIN: %w", err)
		}

		if !userIIN.Valid || userIIN.String != transferToIIN.String {
			return nil, ErrInvalid
		}
	}

	// The named successor may take over an occupied storage while the transfer
	// window is open — but only while the current tenant owes nothing: an
	// overdue rental (ends_at passed) must be paid first (owner, 2026-11-22).
	if storageStatus == string(models.StatusOccupied) {
		if !transferToIIN.Valid || transferToIIN.String == "" || !transferUntil.Valid || !transferUntil.Time.After(now) {
			return nil, ErrStorageAlreadyLocked
		}
		var overdue bool
		err = tx.QueryRowContext(ctx, `
			SELECT EXISTS (SELECT 1 FROM rentals WHERE storage_id = $1 AND status = 'active' AND ends_at <= $2)`,
			storageID, now).Scan(&overdue)
		if err != nil {
			return nil, fmt.Errorf("repository.LockStorage check previous tenant debt: %w", err)
		}
		if overdue {
			return nil, ErrPreviousTenantDebt
		}
		// The previous tenant keeps the rental until the successor actually
		// pays (ActivatePaidRental closes it then); an unpaid takeover must not
		// leave the storage without a tenant.
	}

	// 2. Expire any stale locks on this storage and free it if needed.
	_, err = tx.ExecContext(ctx, `
		UPDATE rentals
		SET status = 'expired'
		WHERE storage_id = $1
		  AND status = 'locked'
		  AND ends_at <= $2
	`, storageID, now)
	if err != nil {
		return nil, fmt.Errorf("repository.LockStorage expire old locks: %w", err)
	}

	// If storage was locked/occupied but no longer has a live rental → free it.
	// Automatically free only stale temporary locks.
	// Occupied storage must be released manually by the manager.
	if storageStatus == "locked" {
		var hasLive bool
		err = tx.QueryRowContext(ctx, `
			SELECT EXISTS (
				SELECT 1 FROM rentals
				WHERE storage_id = $1
				  AND (
                                  status = 'active'
                                  OR (status = 'locked' AND ends_at > $2)
                              )
			)
		`, storageID, now).Scan(&hasLive)
		if err != nil {
			return nil, fmt.Errorf("repository.LockStorage check live rental: %w", err)
		}
		if !hasLive {
			_, err = tx.ExecContext(ctx, `
				UPDATE storages SET status = 'free' WHERE id = $1
			`, storageID)
			if err != nil {
				return nil, fmt.Errorf("repository.LockStorage free storage: %w", err)
			}
			storageStatus = string(models.StatusFree)
		}
	}

	// 3. Atomic claim: only succeed if status is still free.
	res, err := tx.ExecContext(ctx, `
    UPDATE storages
SET status = 'locked'
WHERE id = $1 AND status IN ('free', 'occupied')`, storageID)
	if err != nil {
		return nil, fmt.Errorf("repository.LockStorage claim storage: %w", err)
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return nil, ErrStorageAlreadyLocked
	}

	// 4. Insert the new lock rental.
	rental := &models.Rental{
		ID:            uuid.NewString(),
		StorageID:     storageID,
		UserID:        userID,
		JKID:          jkID,
		Months:        months,
		PricePerMonth: pricePerMonth,
		TotalPaid:     0,
		StartsAt:      now,
		EndsAt:        lockEndsAt,
		Status:        models.RentalStatusLocked,
		CreatedAt:     now,
	}

	_, err = tx.ExecContext(
		ctx, `
		INSERT INTO rentals (
			id, storage_id, user_id, jk_id, months, price_per_month,
			total_paid, starts_at, ends_at, status, created_at, booked_area
		) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11, (SELECT area FROM storages WHERE id = $12))
	`,
		rental.ID, rental.StorageID, rental.UserID, rental.JKID,
		rental.Months, rental.PricePerMonth, rental.TotalPaid,
		rental.StartsAt, rental.EndsAt, rental.Status, rental.CreatedAt, rental.StorageID,
	)
	if err != nil {
		return nil, fmt.Errorf("repository.LockStorage insert rental: %w", err)
	}

	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("repository.LockStorage commit: %w", err)
	}

	return r.GetRentalByID(ctx, rental.ID)
}

func (r *Repo) ConfirmRentalPayment(
	ctx context.Context,
	rentalID string,
	userID string,
) (*models.Rental, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, fmt.Errorf("repository.ConfirmRentalPayment begin tx: %w", err)
	}
	defer tx.Rollback()

	rt, err := scanRentalDetails(tx.QueryRowContext(ctx, fmt.Sprintf(`
		SELECT %s
		FROM rentals r
		JOIN storages s ON s.id = r.storage_id
		JOIN users u ON u.id = r.user_id
		WHERE r.id = $1 AND r.user_id = $2
		FOR UPDATE OF r, s
	`, rentalDetailsColumns), rentalID, userID))
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("repository.ConfirmRentalPayment get rental: %w", err)
	}

	// Idempotent: already paid → just return current state.
	if rt.Status == models.RentalStatusActive {
		return rt, nil
	}

	if rt.Status != models.RentalStatusLocked {
		return nil, fmt.Errorf("rental is not locked (status=%s)", rt.Status)
	}

	now := time.Now().UTC()
	if !now.Before(rt.EndsAt) { // expired lock
		return nil, ErrLocked
	}

	rt.StartsAt = now
	rt.EndsAt = now.AddDate(0, rt.Months, 0)
	rt.TotalPaid = rt.PricePerMonth * int64(rt.Months)
	rt.Status = models.RentalStatusActive

	_, err = tx.ExecContext(ctx, `
		UPDATE rentals
		SET starts_at = $1, ends_at = $2, total_paid = $3, status = $4
		WHERE id = $5
	`, rt.StartsAt, rt.EndsAt, rt.TotalPaid, rt.Status, rt.ID)
	if err != nil {
		return nil, fmt.Errorf("repository.ConfirmRentalPayment update rental: %w", err)
	}

	if err := closePreviousTenant(ctx, tx, rt.StorageID, rt.ID); err != nil {
		return nil, fmt.Errorf("repository.ConfirmRentalPayment: %w", err)
	}

	res, err := tx.ExecContext(ctx, `
			UPDATE storages
			SET status = 'occupied',
			    transfer_to_iin = NULL,
			    transfer_until = NULL
			WHERE id = $1 AND status = 'locked'
		`, rt.StorageID)
	if err != nil {
		return nil, fmt.Errorf("repository.ConfirmRentalPayment update storage: %w", err)
	}

	n, err := res.RowsAffected()
	if err != nil {
		return nil, fmt.Errorf("repository.ConfirmRentalPayment storage rows affected: %w", err)
	}
	if n == 0 {
		return nil, ErrStorageAlreadyLocked
	}
	_, err = tx.ExecContext(
		ctx, `
		INSERT INTO payments (
			id, rental_id, user_id, amount, provider, status, created_at
		) VALUES ($1,$2,$3,$4,$5,$6,$7)
	`,
		uuid.NewString(), rentalID, userID, rt.TotalPaid,
		"kaspi", models.PaymentStatusSuccess, now,
	)
	if err != nil {
		return nil, fmt.Errorf("repository.ConfirmRentalPayment create payment: %w", err)
	}

	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("repository.ConfirmRentalPayment commit: %w", err)
	}

	// Fresh full object (same pattern as LockStorage)
	return r.GetRentalByID(ctx, rentalID)
}

// ForceReleaseLocked cancels a locked (unpaid) rental and frees the storage.
// Only works for status = locked. Called by admin (jk-scoped).
func (r *Repo) ForceReleaseLocked(
	ctx context.Context,
	rentalID string,
	jkID string,
) (*models.Rental, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, fmt.Errorf("repository.ForceReleaseLocked begin tx: %w", err)
	}
	defer tx.Rollback()

	rt, err := scanRentalDetails(tx.QueryRowContext(ctx, fmt.Sprintf(`
		SELECT %s
		FROM rentals r
		JOIN storages s ON s.id = r.storage_id
		JOIN users u ON u.id = r.user_id
		WHERE r.id = $1 AND r.jk_id = $2
		FOR UPDATE OF r, s
	`, rentalDetailsColumns), rentalID, jkID))
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("repository.ForceReleaseLocked get: %w", err)
	}

	if rt.Status != models.RentalStatusLocked {
		return nil, fmt.Errorf("only locked rentals can be force-released")
	}

	_, err = tx.ExecContext(ctx, `
		UPDATE rentals SET status = 'cancelled' WHERE id = $1
	`, rentalID)
	if err != nil {
		return nil, fmt.Errorf("repository.ForceReleaseLocked update rental: %w", err)
	}

	_, err = tx.ExecContext(ctx, `UPDATE storages s SET `+settleStorageSet+` WHERE s.id = $1`, rt.StorageID)
	if err != nil {
		return nil, fmt.Errorf("repository.ForceReleaseLocked free storage: %w", err)
	}

	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("repository.ForceReleaseLocked commit: %w", err)
	}

	rt.Status = models.RentalStatusCancelled
	return rt, nil
}

// ReleaseOverdueRental ends an overdue rental for debt, frees the storage and
// stores the termination record — all in one transaction.
func (r *Repo) ReleaseOverdueRental(
	ctx context.Context,
	rentalID string,
	jkID string,
	t models.Termination,
) (*models.Rental, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, fmt.Errorf("repository.ReleaseOverdueRental begin tx: %w", err)
	}
	defer tx.Rollback()

	rt, err := scanRentalDetails(tx.QueryRowContext(ctx, fmt.Sprintf(`
		SELECT %s
		FROM rentals r
		JOIN storages s ON s.id = r.storage_id
		JOIN users u ON u.id = r.user_id
		WHERE r.id = $1 AND r.jk_id = $2
		FOR UPDATE OF r, s
	`, rentalDetailsColumns), rentalID, jkID))
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("repository.ReleaseOverdueRental get rental: %w", err)
	}

	if rt.Status != models.RentalStatusActive {
		return nil, fmt.Errorf("only active rentals can be released as overdue")
	}

	var allowed bool
	err = tx.QueryRowContext(ctx, `
		SELECT $1::timestamptz < NOW() - INTERVAL '14 days'
	`, rt.EndsAt).Scan(&allowed)
	if err != nil {
		return nil, fmt.Errorf("repository.ReleaseOverdueRental check grace period: %w", err)
	}
	if !allowed {
		return nil, fmt.Errorf("rental must be overdue for more than 14 days")
	}

	_, err = tx.ExecContext(ctx, `
		UPDATE rentals SET status = 'expired' WHERE id = $1
	`, rt.ID)
	if err != nil {
		return nil, fmt.Errorf("repository.ReleaseOverdueRental expire rental: %w", err)
	}

	_, err = tx.ExecContext(ctx, `
    UPDATE storages
    SET status = 'free',
        transfer_to_iin = NULL,
        transfer_until = NULL
    WHERE id = $1
`, rt.StorageID)
	if err != nil {
		return nil, fmt.Errorf("repository.ReleaseOverdueRental free storage: %w", err)
	}

	if _, err := oweUnansweredDifference(ctx, tx, rt.ID); err != nil {
		return nil, err
	}
	if _, err := tx.ExecContext(ctx, supersedeRentalRequestsSQL, rt.ID, ""); err != nil {
		return nil, fmt.Errorf("repository.ReleaseOverdueRental supersede requests: %w", err)
	}

	if _, err := tx.ExecContext(ctx, `
		INSERT INTO terminations (id, rental_id, reason, note, police, costs, created_by)
		VALUES ($1, $2, $3, $4, $5, $6, NULLIF($7, ''))`,
		uuid.NewString(), rt.ID, t.Reason, t.Note, t.Police, t.Costs, t.CreatedBy); err != nil {
		return nil, fmt.Errorf("repository.ReleaseOverdueRental termination record: %w", err)
	}

	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("repository.ReleaseOverdueRental commit: %w", err)
	}

	rt.Status = models.RentalStatusExpired
	rt.Termination = &t
	return rt, nil
}

func (r *Repo) ExpireRentals(ctx context.Context) error {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("repository.ExpireRentals begin tx: %w", err)
	}
	defer tx.Rollback()

	// Expire locked rentals.
	_, err = tx.ExecContext(ctx, `
		UPDATE rentals
		SET status = 'expired'
		WHERE status = 'locked'
		  AND ends_at <= NOW()
	`)
	if err != nil {
		return fmt.Errorf(
			"repository.ExpireRentals expire locked: %w",
			err,
		)
	}

	// Paid active rentals are not expired automatically.
	// Their storage remains occupied until a manager releases it.

	// Settle storages whose booking lapsed: back to the current tenant
	// (successor never paid) or free; never free a storage someone rents.
	_, err = tx.ExecContext(ctx, `UPDATE storages s SET `+settleStorageSet+`
		WHERE s.status = 'locked'
		  AND NOT EXISTS (
		      SELECT 1 FROM rentals r
		      WHERE r.storage_id = s.id AND r.status = 'locked' AND r.ends_at > now())`)
	if err != nil {
		return fmt.Errorf("repository.ExpireRentals free stale locks: %w", err)
	}

	if err := tx.Commit(); err != nil {
		return fmt.Errorf(
			"repository.ExpireRentals commit: %w",
			err,
		)
	}

	return nil
}

func (r *Repo) CreateRental(ctx context.Context, rt *models.Rental) error {
	if rt.ID == "" {
		rt.ID = uuid.NewString()
	}

	query := `
		INSERT INTO rentals (
			id, storage_id, user_id, jk_id, months, price_per_month, total_paid,
			starts_at, ends_at, status, created_at
		) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
		RETURNING created_at
	`

	now := time.Now().UTC()

	return r.db.QueryRowContext(
		ctx,
		query,
		rt.ID,
		rt.StorageID,
		rt.UserID,
		rt.JKID,
		rt.Months,
		rt.PricePerMonth,
		rt.TotalPaid,
		rt.StartsAt,
		rt.EndsAt,
		rt.Status,
		now,
	).Scan(&rt.CreatedAt)
}

// GetRentalByID reads a rental without side effects. A booking whose hold has
// passed is reported as expired; the expiry worker persists that within seconds
// (reads must not write — and must not run before the caller's permission check).
func (r *Repo) GetRentalByID(ctx context.Context, id string) (*models.Rental, error) {
	query := fmt.Sprintf(`
		SELECT %s
		FROM rentals r
		JOIN storages s ON s.id = r.storage_id
		JOIN users u ON u.id = r.user_id
		WHERE r.id = $1
	`, rentalDetailsColumns)

	rt, err := scanRentalDetails(r.db.QueryRowContext(ctx, query, id))
	if err != nil {
		return nil, err
	}
	if rt.Status == models.RentalStatusLocked && time.Now().UTC().After(rt.EndsAt) {
		rt.Status = models.RentalStatusExpired
	}
	return rt, nil
}

func (r *Repo) GetActiveRentalByStorage(ctx context.Context, storageID string) (*models.Rental, error) {
	query := fmt.Sprintf(`
		SELECT %s
		FROM rentals r
		JOIN storages s ON s.id = r.storage_id
		JOIN users u ON u.id = r.user_id
		WHERE r.storage_id = $1
		  AND r.status = 'active'
		ORDER BY r.created_at DESC
		LIMIT 1
	`, rentalDetailsColumns)

	return scanRentalDetails(
		r.db.QueryRowContext(ctx, query, storageID),
	)
}

func (r *Repo) UpdateRental(ctx context.Context, rt *models.Rental) error {
	query := `
		UPDATE rentals SET
			months = $1,
			price_per_month = $2,
			total_paid = $3,
			starts_at = $4,
			ends_at = $5,
			status = $6
		WHERE id = $7
	`

	_, err := r.db.ExecContext(
		ctx,
		query,
		rt.Months,
		rt.PricePerMonth,
		rt.TotalPaid,
		rt.StartsAt,
		rt.EndsAt,
		rt.Status,
		rt.ID,
	)
	if err != nil {
		return fmt.Errorf("repository.UpdateRental: %w", err)
	}

	return nil
}

func (r *Repo) ListRentalsByJK(ctx context.Context, jkID string) ([]*models.Rental, error) {
	query := fmt.Sprintf(`
		SELECT %s
		FROM rentals r
		JOIN storages s ON s.id = r.storage_id
		JOIN users u ON u.id = r.user_id
		WHERE r.jk_id = $1
		ORDER BY r.created_at DESC
	`, rentalDetailsColumns)

	rows, err := r.db.QueryContext(ctx, query, jkID)
	if err != nil {
		return nil, fmt.Errorf("repository.ListRentalsByJK query: %w", err)
	}
	defer rows.Close()

	var list []*models.Rental

	for rows.Next() {
		rt, err := scanRentalDetails(rows)
		if err != nil {
			return nil, fmt.Errorf("repository.ListRentalsByJK scan: %w", err)
		}

		list = append(list, rt)
	}

	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("repository.ListRentalsByJK rows: %w", err)
	}

	return list, nil
}

func (r *Repo) ListActiveRentalsByJK(ctx context.Context, jkID string) ([]*models.Rental, error) {
	query := fmt.Sprintf(`
		SELECT %s
		FROM rentals r
		JOIN storages s ON s.id = r.storage_id
		JOIN users u ON u.id = r.user_id
		WHERE r.jk_id = $1
		  AND r.status = 'active'
		ORDER BY r.created_at DESC
	`, rentalDetailsColumns)

	rows, err := r.db.QueryContext(ctx, query, jkID)
	if err != nil {
		return nil, fmt.Errorf("repository.ListActiveRentalsByJK query: %w", err)
	}
	defer rows.Close()

	var list []*models.Rental

	for rows.Next() {
		rt, err := scanRentalDetails(rows)
		if err != nil {
			return nil, fmt.Errorf("repository.ListActiveRentalsByJK scan: %w", err)
		}

		list = append(list, rt)
	}

	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("repository.ListActiveRentalsByJK rows: %w", err)
	}

	return list, nil
}

func (r *Repo) CancelRental(
	ctx context.Context,
	rentalID string,
	jkID string,
) (*models.Rental, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, fmt.Errorf(
			"repository.CancelRental begin tx: %w",
			err,
		)
	}
	defer tx.Rollback()

	rt, err := scanRentalDetails(tx.QueryRowContext(ctx, fmt.Sprintf(`
		SELECT %s
		FROM rentals r
		JOIN storages s ON s.id = r.storage_id
		JOIN users u ON u.id = r.user_id
		WHERE r.id = $1
		  AND r.jk_id = $2
		FOR UPDATE OF r, s
	`, rentalDetailsColumns), rentalID, jkID))
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}

		return nil, fmt.Errorf(
			"repository.CancelRental get rental: %w",
			err,
		)
	}

	if rt.Status != models.RentalStatusActive {
		return nil, ErrLocked
	}

	// The unused, already paid part is owed back to the tenant (agreement 4.2:
	// refunds are handled by the ОСИ through a request).
	var refund int64
	if err := tx.QueryRowContext(ctx, `SELECT `+remainingValueRoundedSQL+` FROM rentals r WHERE r.id = $1`,
		rentalID).Scan(&refund); err != nil {
		return nil, fmt.Errorf("repository.CancelRental remaining value: %w", err)
	}
	if refund > 0 {
		if _, err := tx.ExecContext(ctx, `
			INSERT INTO requests (id, jk_id, user_id, rental_id, type, status, amount, comment)
			VALUES ($1, $2, $3, $4, 'payment_refund', 'open', $5, 'Аренда отменена ОСИ — возврат за неиспользованный период')`,
			uuid.NewString(), rt.JKID, rt.UserID, rt.ID, refund); err != nil {
			return nil, fmt.Errorf("repository.CancelRental refund request: %w", err)
		}
	}
	difference, err := oweUnansweredDifference(ctx, tx, rentalID)
	if err != nil {
		return nil, err
	}
	// Termination requests about this rental are moot now.
	if _, err := tx.ExecContext(ctx, supersedeRentalRequestsSQL, rentalID, ""); err != nil {
		return nil, fmt.Errorf("repository.CancelRental supersede requests: %w", err)
	}
	rt.RefundDue = refund + difference

	_, err = tx.ExecContext(ctx, `
		UPDATE rentals
		SET status = 'cancelled'
		WHERE id = $1
	`, rentalID)
	if err != nil {
		return nil, fmt.Errorf(
			"repository.CancelRental update rental: %w",
			err,
		)
	}

	_, err = tx.ExecContext(ctx, `
		UPDATE storages
		SET status = 'free', transfer_to_iin = NULL, transfer_until = NULL
		WHERE id = $1
	`, rt.StorageID)
	if err != nil {
		return nil, fmt.Errorf(
			"repository.CancelRental update storage: %w",
			err,
		)
	}

	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf(
			"repository.CancelRental commit: %w",
			err,
		)
	}

	rt.Status = models.RentalStatusCancelled

	return rt, nil
}

func (r *Repo) scanRental(s rowScanner) (*models.Rental, error) {
	var rt models.Rental

	err := s.Scan(
		&rt.ID,
		&rt.StorageID,
		&rt.UserID,
		&rt.JKID,
		&rt.Months,
		&rt.PricePerMonth,
		&rt.TotalPaid,
		&rt.StartsAt,
		&rt.EndsAt,
		&rt.Status,
		&rt.CreatedAt,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}

	return &rt, nil
}

func scanRentalDetails(s rowScanner) (*models.Rental, error) {
	var rt models.Rental
	var choice sql.NullString

	err := s.Scan(
		&rt.ID,
		&rt.StorageID,
		&rt.StorageNumber,
		&rt.UserID,
		&rt.UserName,
		&rt.UserPhone,
		&rt.JKID,
		&rt.Months,
		&rt.PricePerMonth,
		&rt.TotalPaid,
		&rt.StartsAt,
		&rt.EndsAt,
		&rt.Status,
		&rt.CreatedAt,
		&rt.RefundPending,
		&rt.OwnerType, &rt.PremisesKind, &rt.PremisesNumber, &rt.CompanyName,
		&rt.OwnershipLost, &choice,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}

		return nil, err
	}
	if choice.Valid {
		rt.TariffChoice = &models.TariffChoice{}
		if err := json.Unmarshal([]byte(choice.String), rt.TariffChoice); err != nil {
			return nil, fmt.Errorf("tariff choice: %w", err)
		}
	}

	return &rt, nil
}

// settleStorageSet recomputes a storage's status from its rentals (alias "s"):
// occupied while someone rents it, locked during a live booking, else free.
// A handover (transfer_to_iin) survives only while someone rents the storage
// and its window is open.
const settleStorageSet = `
	status = CASE
		WHEN EXISTS (SELECT 1 FROM rentals r WHERE r.storage_id = s.id AND r.status = 'active') THEN 'occupied'::storage_status
		WHEN EXISTS (SELECT 1 FROM rentals r WHERE r.storage_id = s.id AND r.status = 'locked' AND r.ends_at > now()) THEN 'locked'::storage_status
		ELSE 'free'::storage_status END,
	transfer_to_iin = CASE
		WHEN s.transfer_until > now() AND EXISTS (SELECT 1 FROM rentals r WHERE r.storage_id = s.id AND r.status = 'active')
		THEN s.transfer_to_iin END,
	transfer_until = CASE
		WHEN s.transfer_until > now() AND EXISTS (SELECT 1 FROM rentals r WHERE r.storage_id = s.id AND r.status = 'active')
		THEN s.transfer_until END`

// GetTermination returns the termination record of a rental, or nil.
func (r *Repo) GetTermination(ctx context.Context, rentalID string) (*models.Termination, error) {
	var t models.Termination
	err := r.db.QueryRowContext(ctx, `
		SELECT reason, note, police, costs, created_at FROM terminations WHERE rental_id = $1`, rentalID).
		Scan(&t.Reason, &t.Note, &t.Police, &t.Costs, &t.CreatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("repository.GetTermination: %w", err)
	}
	return &t, nil
}

// closePreviousTenant ends the rental of the tenant who handed storageID over
// to newRentalID's tenant (transfer by ИИН): it ends now, its unused part is
// owed back through a payment_refund, and its pending requests are closed.
func closePreviousTenant(ctx context.Context, tx *sql.Tx, storageID, newRentalID string) error {
	rows, err := tx.QueryContext(ctx, `
		SELECT r.id, r.jk_id, r.user_id, `+remainingValueRoundedSQL+`
		FROM rentals r WHERE r.storage_id = $1 AND r.id <> $2 AND r.status = 'active'
		FOR UPDATE`, storageID, newRentalID)
	if err != nil {
		return fmt.Errorf("closePreviousTenant select: %w", err)
	}
	type prev struct {
		id, jkID, userID string
		refund           int64
	}
	var list []prev
	for rows.Next() {
		var p prev
		if err := rows.Scan(&p.id, &p.jkID, &p.userID, &p.refund); err != nil {
			rows.Close()
			return err
		}
		list = append(list, p)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	for _, p := range list {
		if _, err := oweUnansweredDifference(ctx, tx, p.id); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, supersedeRentalRequestsSQL, p.id, ""); err != nil {
			return fmt.Errorf("closePreviousTenant supersede: %w", err)
		}
		if p.refund > 0 {
			if _, err := tx.ExecContext(ctx, `
				INSERT INTO requests (id, jk_id, user_id, rental_id, type, status, amount, comment)
				VALUES ($1, $2, $3, $4, 'payment_refund', 'open', $5, $6)`,
				uuid.NewString(), p.jkID, p.userID, p.id, p.refund, refundReasonHandedOver); err != nil {
				return fmt.Errorf("closePreviousTenant refund: %w", err)
			}
		}
		if _, err := tx.ExecContext(ctx, `
			UPDATE rentals SET status = 'expired', ends_at = LEAST(ends_at, now()) WHERE id = $1`, p.id); err != nil {
			return fmt.Errorf("closePreviousTenant expire: %w", err)
		}
	}
	return nil
}

// supersedeRentalRequestsSQL closes choices and requests that no longer make
// sense because the rental ended ($1 rental, $2 request to keep or ”). Refund
// requests stay: that money is still owed.
const supersedeRentalRequestsSQL = `
	UPDATE requests SET status = 'superseded', resolved_at = now()
	WHERE rental_id = $1 AND id <> $2
	  AND status IN ('open', 'awaiting_choice') AND NOT ` + refundOwedSQL

// refundOwedSQL: requests (alias-free) that are money still owed to the tenant —
// a payment refund, or a tariff difference the tenant chose to get back.
const refundOwedSQL = `(type = 'payment_refund' OR (type = 'tariff_recalc' AND status = 'open'))`

// StorageHasRentals: a storage with any rental history cannot be deleted.
func (r *Repo) StorageHasRentals(ctx context.Context, storageID string) (bool, error) {
	var ok bool
	err := r.db.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM rentals WHERE storage_id = $1)`, storageID).Scan(&ok)
	return ok, err
}
