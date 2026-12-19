package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/kaekkr/kladovki/internal/models"
)

// ErrPaidButStorageTaken: money arrived but cannot be applied — the booking's
// storage was meanwhile rented by someone else, or the rental being renewed has
// ended. The payment is recorded as success and must be refunded by the OSI.
var ErrPaidButStorageTaken = errors.New("payment received but storage is no longer available")

// ErrPaymentPending: a Kaspi invoice for this booking is already waiting to be paid.
var ErrPaymentPending = errors.New("payment already pending")

// ErrTransferPending: the storage is being handed over to another resident by IIN.
var ErrTransferPending = errors.New("storage transfer pending")

// ErrTerminationPending: an early termination request for the rental is open.
var ErrTerminationPending = errors.New("early termination pending")

// ErrRenewalPending: a renewal invoice for the rental is waiting to be paid.
var ErrRenewalPending = errors.New("renewal payment pending")

// RenewalPendingWindow: a renewal invoice younger than this blocks an early
// termination request. Older unpaid invoices don't block (the Kaspi push was
// ignored); if one is paid anyway, applyRenewal refunds it.
const RenewalPendingWindow = 30 * time.Minute

// openTerminationSQL: is an early termination of rental $1 waiting for the ОСИ?
const openTerminationSQL = `SELECT EXISTS (SELECT 1 FROM requests
	WHERE rental_id = $1 AND type = 'early_termination' AND status = 'open')`

const (
	PaymentKindBooking = "booking"
	PaymentKindRenewal = "renewal"
)

const (
	refundReasonBookingLost = "Оплата поступила после окончания брони, кладовка уже занята"
	refundReasonRentalEnded = "Оплата продления поступила, когда аренда уже была завершена"
	refundReasonDuplicate   = "Повторная оплата уже оплаченной брони"
	refundReasonHandedOver  = "Кладовка передана новому арендатору — возврат за неиспользованный период"
	refundReasonTerminating = "Оплата продления поступила, когда была подана заявка на досрочное расторжение"
)

// ErrRenewalInvoicePending: a renewal invoice for the rental was sent less
// than RenewalPendingWindow ago and may still be paid.
var ErrRenewalInvoicePending = errors.New("renewal invoice already pending")

// renewalPendingSQL: is a renewal invoice for rental $1 younger than $2 still unpaid?
const renewalPendingSQL = `SELECT EXISTS (SELECT 1 FROM payments
	WHERE rental_id = $1 AND kind = 'renewal' AND status = 'pending' AND created_at > now() - $2::interval)`

func renewalWindowArg() string {
	return fmt.Sprintf("%d seconds", int(RenewalPendingWindow.Seconds()))
}

// PrepareRenewalPayment creates a pending payment that, once paid, extends the
// caller's active rental by `months` at `pricePerMonth` (the current tariff).
// The rental row is locked, so a double tap can't send two invoices that would
// both extend it; a stale (older than RenewalPendingWindow) or failed one doesn't block.
func (r *Repo) PrepareRenewalPayment(ctx context.Context, rentalID, userID string, months int, pricePerMonth int64) (*models.Payment, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, fmt.Errorf("repository.PrepareRenewalPayment begin: %w", err)
	}
	defer tx.Rollback()

	if err := checkRenewable(ctx, tx, rentalID, userID); err != nil {
		return nil, err
	}
	p := &models.Payment{
		ID:       uuid.NewString(),
		RentalID: rentalID,
		UserID:   userID,
		Amount:   pricePerMonth * int64(months),
		Provider: "apipay",
		Status:   models.PaymentStatusPending,
	}
	err = tx.QueryRowContext(ctx, `
		INSERT INTO payments (id, rental_id, user_id, amount, provider, status, kind, months, created_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8, now()) RETURNING created_at`,
		p.ID, p.RentalID, p.UserID, p.Amount, p.Provider, p.Status, PaymentKindRenewal, months).Scan(&p.CreatedAt)
	if err != nil {
		return nil, fmt.Errorf("repository.PrepareRenewalPayment insert: %w", err)
	}
	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("repository.PrepareRenewalPayment commit: %w", err)
	}
	return p, nil
}

// checkRenewable locks the caller's rental and refuses a renewal that must
// not happen now (ended, handover, early termination, invoice already sent).
func checkRenewable(ctx context.Context, tx *sql.Tx, rentalID, userID string) error {
	var status, transferIIN, storageID string
	var transferOpen, overdue bool
	err := tx.QueryRowContext(ctx, `
		SELECT r.status, COALESCE(s.transfer_to_iin, ''), s.id, COALESCE(s.transfer_until > now(), false), r.ends_at <= now()
		FROM rentals r JOIN storages s ON s.id = r.storage_id
		WHERE r.id = $1 AND r.user_id = $2
		FOR UPDATE OF r`, rentalID, userID).Scan(&status, &transferIIN, &storageID, &transferOpen, &overdue)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("repository.PrepareRenewalPayment get rental: %w", err)
	}
	if status != string(models.RentalStatusActive) {
		return ErrLocked
	}
	// While a handover is pending the tenant can't extend past it — except to
	// pay overdue time: the successor can't take over until that debt is paid.
	if transferIIN != "" && transferOpen && !overdue {
		return ErrTransferPending
	}
	var terminating, pending bool
	if err := tx.QueryRowContext(ctx, openTerminationSQL, rentalID).Scan(&terminating); err != nil {
		return fmt.Errorf("repository.PrepareRenewalPayment check termination: %w", err)
	}
	if terminating {
		return ErrTerminationPending
	}
	if err := tx.QueryRowContext(ctx, renewalPendingSQL, rentalID, renewalWindowArg()).Scan(&pending); err != nil {
		return fmt.Errorf("repository.PrepareRenewalPayment check pending: %w", err)
	}
	if pending {
		return ErrRenewalInvoicePending
	}
	if transferIIN != "" && !transferOpen { // the handover window passed — it no longer blocks the tenant
		if _, err := tx.ExecContext(ctx, `UPDATE storages SET transfer_to_iin = NULL, transfer_until = NULL WHERE id = $1`, storageID); err != nil {
			return fmt.Errorf("repository.PrepareRenewalPayment clear lapsed transfer: %w", err)
		}
	}
	return nil
}

// applyRenewal extends an active rental from its current end (so an overdue
// period is paid first). If the rental has ended meanwhile, a refund request is opened.
func applyRenewal(ctx context.Context, tx *sql.Tx, paymentID, rentalID string, months int, amount int64, invoicedAt time.Time) error {
	var status string
	var endsAt time.Time
	err := tx.QueryRowContext(ctx, `SELECT status, ends_at FROM rentals WHERE id = $1 FOR UPDATE`, rentalID).
		Scan(&status, &endsAt)
	if err != nil {
		return fmt.Errorf("repository.applyRenewal get rental: %w", err)
	}
	// The tenant asked to end the rental early: extending it now would change
	// the amount the ОСИ is about to approve. The money goes back instead.
	var terminating bool
	if err := tx.QueryRowContext(ctx, openTerminationSQL, rentalID).Scan(&terminating); err != nil {
		return fmt.Errorf("repository.applyRenewal check termination: %w", err)
	}
	if status != string(models.RentalStatusActive) || months < 1 || terminating {
		reason := refundReasonRentalEnded
		if terminating && status == string(models.RentalStatusActive) {
			reason = refundReasonTerminating
		}
		if err := insertPaymentRefundRequest(ctx, tx, paymentID, reason); err != nil {
			return fmt.Errorf("repository.applyRenewal refund request: %w", err)
		}
		if err := tx.Commit(); err != nil {
			return err
		}
		return ErrPaidButStorageTaken
	}
	invoicePrice := amount / int64(months)
	price, err := priceForLateInvoice(ctx, tx, rentalID, invoicePrice, invoicedAt, false)
	if err != nil {
		return err
	}
	difference := (invoicePrice - price) * int64(months)
	// Re-anchor the remaining value: what was left unused plus the whole
	// renewal (without a late invoice's difference), running down from now (or from the old end when overdue —
	// that overdue time is used up already) to the new end.
	if _, err := tx.ExecContext(ctx, `
		UPDATE rentals r
		SET ends_at = $2, total_paid = r.total_paid + $3, months = r.months + $4, price_per_month = $5,
		    value_left = `+remainingValueRoundedSQL+` + $6, value_at = LEAST(now(), r.ends_at)
		WHERE r.id = $1`, rentalID, endsAt.UTC().AddDate(0, months, 0), amount, months, price, amount-difference); err != nil {
		return fmt.Errorf("repository.applyRenewal extend: %w", err)
	}
	if difference > 0 {
		if err := askAboutLateInvoice(ctx, tx, rentalID, amount, invoicePrice, price, difference); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// PreparePayment creates a pending payment for the caller's own locked rental.
// The amount is always price_per_month × months from the DB, never from the client.
// The booking is extended to at least `window` so the Kaspi push has time to be paid.
func (r *Repo) PreparePayment(ctx context.Context, rentalID, userID string, window time.Duration) (*models.Payment, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, fmt.Errorf("repository.PreparePayment begin: %w", err)
	}
	defer tx.Rollback()

	var status string
	var months int
	var price int64
	var endsAt time.Time
	err = tx.QueryRowContext(ctx, `
		SELECT status, months, price_per_month, ends_at
		FROM rentals WHERE id = $1 AND user_id = $2
		FOR UPDATE`, rentalID, userID).Scan(&status, &months, &price, &endsAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("repository.PreparePayment get rental: %w", err)
	}

	now := time.Now().UTC()
	if status != string(models.RentalStatusLocked) || !endsAt.After(now) {
		return nil, ErrLocked
	}
	// One open invoice per booking: a double tap must not send a second Kaspi
	// invoice (both could be paid) nor push the hold further each time.
	var pending bool
	if err := tx.QueryRowContext(ctx, `
		SELECT EXISTS (SELECT 1 FROM payments WHERE rental_id = $1 AND status = 'pending')`,
		rentalID).Scan(&pending); err != nil {
		return nil, fmt.Errorf("repository.PreparePayment check pending: %w", err)
	}
	if pending {
		return nil, ErrPaymentPending
	}

	p := &models.Payment{
		ID:       uuid.NewString(),
		RentalID: rentalID,
		UserID:   userID,
		Amount:   price * int64(months),
		Provider: "apipay",
		Status:   models.PaymentStatusPending,
	}
	err = tx.QueryRowContext(ctx, `
		INSERT INTO payments (id, rental_id, user_id, amount, provider, status, created_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING created_at`,
		p.ID, p.RentalID, p.UserID, p.Amount, p.Provider, p.Status, now).Scan(&p.CreatedAt)
	if err != nil {
		return nil, fmt.Errorf("repository.PreparePayment insert: %w", err)
	}

	if until := now.Add(window); until.After(endsAt) {
		if _, err := tx.ExecContext(ctx, `UPDATE rentals SET ends_at = $1 WHERE id = $2`, until, rentalID); err != nil {
			return nil, fmt.Errorf("repository.PreparePayment extend lock: %w", err)
		}
	}

	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("repository.PreparePayment commit: %w", err)
	}
	return p, nil
}

// ActivatePaidRental marks a payment successful. A booking payment turns its hold into an
// active rental: period starts now, ends after `months`, total_paid = amount,
// storage becomes occupied. Idempotent — repeated webhooks change nothing.
// A payment that arrives after the booking expired still activates it as long
// as nobody else has taken the storage in the meantime.
func (r *Repo) ActivatePaidRental(ctx context.Context, paymentID string) error {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("repository.ActivatePaidRental begin: %w", err)
	}
	defer tx.Rollback()

	var rentalID, payStatus, kind string
	var amount int64
	var payMonths int
	var invoicedAt time.Time
	err = tx.QueryRowContext(ctx, `
		SELECT rental_id, status, amount, kind, months, created_at FROM payments WHERE id = $1 FOR UPDATE`,
		paymentID).Scan(&rentalID, &payStatus, &amount, &kind, &payMonths, &invoicedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("repository.ActivatePaidRental get payment: %w", err)
	}
	if payStatus == string(models.PaymentStatusSuccess) {
		return alreadyApplied(ctx, tx, paymentID)
	}
	if _, err := tx.ExecContext(ctx, `UPDATE payments SET status = 'success' WHERE id = $1`, paymentID); err != nil {
		return fmt.Errorf("repository.ActivatePaidRental mark payment: %w", err)
	}
	if err := lockPayer(ctx, tx, paymentID); err != nil {
		return err
	}
	if err := lockTariffForPayment(ctx, tx, rentalID); err != nil {
		return err
	}
	if kind == PaymentKindRenewal {
		return applyRenewal(ctx, tx, paymentID, rentalID, payMonths, amount, invoicedAt)
	}

	var storageID, rentalStatus string
	var months int
	var bookedPrice int64
	var bookedAt time.Time
	err = tx.QueryRowContext(ctx, `
		SELECT r.storage_id, r.status, r.months, r.price_per_month, r.created_at
		FROM rentals r JOIN storages s ON s.id = r.storage_id
		WHERE r.id = $1
		FOR UPDATE OF r, s`, rentalID).Scan(&storageID, &rentalStatus, &months, &bookedPrice, &bookedAt)
	if err != nil {
		return fmt.Errorf("repository.ActivatePaidRental get rental: %w", err)
	}
	if rentalStatus == string(models.RentalStatusActive) {
		// This booking was already paid by another invoice — return this money.
		if err := insertPaymentRefundRequest(ctx, tx, paymentID, refundReasonDuplicate); err != nil {
			return fmt.Errorf("repository.ActivatePaidRental duplicate refund: %w", err)
		}
		if err := tx.Commit(); err != nil {
			return err
		}
		return ErrPaidButStorageTaken
	}

	now := time.Now().UTC()
	// Taken: someone else rents the storage (overdue included — a very late
	// webhook must not evict them) or holds a live booking. The only exception
	// is a handover to this payer by ИИН while the current tenant's paid period
	// is still running (an overdue tenant must pay the debt first). A NULL in
	// that test (payer without ИИН, no transfer) means "no handover": taken.
	var taken bool
	err = tx.QueryRowContext(ctx, `
		SELECT EXISTS (
			SELECT 1 FROM rentals o
			JOIN storages s ON s.id = o.storage_id
			LEFT JOIN users payer ON payer.id = (SELECT user_id FROM rentals WHERE id = $2)
			WHERE o.storage_id = $1 AND o.id <> $2
			  AND ((o.status = 'locked' AND o.ends_at > $3)
			       OR (o.status = 'active' AND NOT COALESCE(
			           o.ends_at > $3 AND s.transfer_until > $3 AND s.transfer_to_iin = payer.iin, false)))
		)`, storageID, rentalID, now).Scan(&taken)
	if err != nil {
		return fmt.Errorf("repository.ActivatePaidRental check storage: %w", err)
	}
	if taken || rentalStatus == string(models.RentalStatusCancelled) {
		if err := insertPaymentRefundRequest(ctx, tx, paymentID, refundReasonBookingLost); err != nil {
			return fmt.Errorf("repository.ActivatePaidRental refund request: %w", err)
		}
		if err := tx.Commit(); err != nil {
			return err
		}
		return ErrPaidButStorageTaken
	}

	if err := activateBooking(ctx, tx, rentalID, months, amount, bookedPrice, bookedAt, now); err != nil {
		return err
	}
	// The tenant who handed the storage over (transfer by ИИН) is closed now.
	if err := closePreviousTenant(ctx, tx, storageID, rentalID); err != nil {
		return fmt.Errorf("repository.ActivatePaidRental: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `
		UPDATE storages SET status = 'occupied', transfer_to_iin = NULL, transfer_until = NULL
		WHERE id = $1`, storageID); err != nil {
		return fmt.Errorf("repository.ActivatePaidRental occupy storage: %w", err)
	}
	return tx.Commit()
}

// alreadyApplied is the outcome of a payment that was processed before, so a
// repeated webhook repeats the same notices: nil, or ErrPaidButStorageTaken if
// the money is being returned.
func alreadyApplied(ctx context.Context, tx *sql.Tx, paymentID string) error {
	var refunded bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS (
		SELECT 1 FROM requests WHERE type = 'payment_refund' AND payment_id = $1)`, paymentID).Scan(&refunded); err != nil {
		return fmt.Errorf("repository.alreadyApplied: %w", err)
	}
	if refunded {
		return ErrPaidButStorageTaken
	}
	return nil
}

// activateBooking starts the paid period. A booking priced before a tariff
// reduction starts at the new price, and the tenant is asked about the difference.
func activateBooking(ctx context.Context, tx *sql.Tx, rentalID string, months int, amount, bookedPrice int64, bookedAt, now time.Time) error {
	price, err := priceForLateInvoice(ctx, tx, rentalID, bookedPrice, bookedAt, true)
	if err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `
		UPDATE rentals SET status = 'active', starts_at = $1, ends_at = $2, total_paid = $3
		WHERE id = $4`, now, now.AddDate(0, months, 0), amount, rentalID); err != nil {
		return fmt.Errorf("repository.ActivatePaidRental activate: %w", err)
	}
	difference := (bookedPrice - price) * int64(months)
	if difference <= 0 {
		return nil
	}
	if _, err := tx.ExecContext(ctx, `
		UPDATE rentals SET price_per_month = $2, value_left = $3, value_at = starts_at WHERE id = $1`,
		rentalID, price, amount-difference); err != nil {
		return fmt.Errorf("repository.ActivatePaidRental reprice: %w", err)
	}
	return askAboutLateInvoice(ctx, tx, rentalID, amount, bookedPrice, price, difference)
}

// MarkPaymentFailed records a cancelled/expired/failed invoice. Successful payments are never downgraded.
func (r *Repo) MarkPaymentFailed(ctx context.Context, paymentID string) error {
	_, err := r.db.ExecContext(ctx, `
		UPDATE payments SET status = 'failed' WHERE id = $1 AND status = 'pending'`, paymentID)
	return err
}

func (r *Repo) ListRentalsByUser(ctx context.Context, userID string) ([]*models.Rental, error) {
	rows, err := r.db.QueryContext(ctx, fmt.Sprintf(`
		SELECT %s
		FROM rentals r
		JOIN storages s ON s.id = r.storage_id
		JOIN users u ON u.id = r.user_id
		WHERE r.user_id = $1
		ORDER BY r.created_at DESC`, rentalDetailsColumns), userID)
	if err != nil {
		return nil, fmt.Errorf("repository.ListRentalsByUser: %w", err)
	}
	defer rows.Close()

	var list []*models.Rental
	for rows.Next() {
		rt, err := scanRentalDetails(rows)
		if err != nil {
			return nil, fmt.Errorf("repository.ListRentalsByUser scan: %w", err)
		}
		list = append(list, rt)
	}
	return list, rows.Err()
}

func (r *Repo) ListPaymentResponsesByUser(ctx context.Context, userID string) ([]*models.PaymentResponse, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT p.id, p.rental_id, p.user_id, p.amount, p.provider, p.status, p.created_at,
		       u.full_name, s.number
		FROM payments p
		JOIN users u ON p.user_id = u.id
		JOIN rentals r ON p.rental_id = r.id
		JOIN storages s ON r.storage_id = s.id
		WHERE p.user_id = $1
		ORDER BY p.created_at DESC`, userID)
	if err != nil {
		return nil, fmt.Errorf("repository.ListPaymentResponsesByUser: %w", err)
	}
	defer rows.Close()

	list := []*models.PaymentResponse{}
	for rows.Next() {
		p := &models.PaymentResponse{}
		if err := rows.Scan(&p.ID, &p.RentalID, &p.UserID, &p.Amount, &p.Provider, &p.Status,
			&p.CreatedAt, &p.UserName, &p.StorageNumber); err != nil {
			return nil, err
		}
		list = append(list, p)
	}
	return list, rows.Err()
}

// LockMinutes returns how long a booking is held in this ЖК before payment.
func (r *Repo) LockMinutes(ctx context.Context, jkID string) (int, error) {
	var n int
	err := r.db.QueryRowContext(ctx, `SELECT lock_minutes FROM jks WHERE id = $1`, jkID).Scan(&n)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, ErrNotFound
	}
	return n, err
}

func (r *Repo) SetLockMinutes(ctx context.Context, jkID string, minutes int) error {
	res, err := r.db.ExecContext(ctx, `UPDATE jks SET lock_minutes = $2 WHERE id = $1`, jkID, minutes)
	if err != nil {
		return fmt.Errorf("repository.SetLockMinutes: %w", err)
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}
