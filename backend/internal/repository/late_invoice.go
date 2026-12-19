package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"github.com/kaekkr/kladovki/internal/models"
)

// A late invoice is one sent before a tariff reduction and paid after it: the
// tenant paid the old price for time that is all after the reduction. They are
// owed the difference to the tariff on the day of the payment and get the usual
// question (extend/refund). An invoice older than an increase keeps its price.

// lockPayer takes the lock a new request needs on the payer's row before the
// rental and the unit are locked: booking locks the user first too.
func lockPayer(ctx context.Context, tx *sql.Tx, paymentID string) error {
	if _, err := tx.ExecContext(ctx, `
		SELECT 1 FROM users WHERE id = (SELECT user_id FROM payments WHERE id = $1) FOR KEY SHARE`, paymentID); err != nil {
		return fmt.Errorf("repository.lockPayer: %w", err)
	}
	return nil
}

// lockTariffForPayment keeps the tariff of rentalID's ЖК unchanged until the
// payment is applied. It comes before the rental's lock, the order in which a
// tariff change takes them, so the two can't deadlock or miss each other.
func lockTariffForPayment(ctx context.Context, tx *sql.Tx, rentalID string) error {
	var amount int64
	err := tx.QueryRowContext(ctx, `
		SELECT t.amount FROM tariffs t JOIN rentals r ON r.jk_id = t.jk_id
		WHERE r.id = $1 FOR SHARE OF t`, rentalID).Scan(&amount)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return fmt.Errorf("repository.lockTariffForPayment: %w", err)
	}
	return nil
}

// priceForLateInvoice returns the monthly price a payment of amount for months
// is applied at: the current one if the tariff went down since the price was
// fixed at `since`, otherwise the invoice's own. The tariff log must show a
// change (with a margin for clocks), so rounding alone never makes a difference.
// `booking`: the price was fixed at the area of that day (booked_area), which the
// ОСИ may have edited since; the area of a rented unit can't change.
func priceForLateInvoice(ctx context.Context, tx *sql.Tx, rentalID string, invoicePrice int64, since time.Time, booking bool) (int64, error) {
	var current int64
	var changed bool
	err := tx.QueryRowContext(ctx, `
		SELECT ROUND(CASE WHEN $3 THEN COALESCE(r.booked_area, s.area) ELSE s.area END * t.amount)::bigint,
		       EXISTS (SELECT 1 FROM tariff_history h
		               WHERE h.jk_id = r.jk_id AND h.changed_at > $2::timestamptz - interval '1 minute')
		FROM rentals r JOIN storages s ON s.id = r.storage_id JOIN tariffs t ON t.jk_id = r.jk_id
		WHERE r.id = $1`, rentalID, since, booking).Scan(&current, &changed)
	if errors.Is(err, sql.ErrNoRows) {
		return invoicePrice, nil
	}
	if err != nil {
		return 0, fmt.Errorf("repository.priceForLateInvoice: %w", err)
	}
	if !changed || current < 1 || current >= invoicePrice {
		return invoicePrice, nil
	}
	return current, nil
}

// askAboutLateInvoice asks the tenant what to do with the difference of a late
// invoice of `paid` ₸; the rental is already at the new price and end date.
func askAboutLateInvoice(ctx context.Context, tx *sql.Tx, rentalID string, paid, invoicePrice, price, difference int64) error {
	x := tariffCut{rentalID: rentalID, oldPrice: invoicePrice, newPrice: price, unused: paid, amount: difference, lateInvoice: true}
	var jkID string
	if err := tx.QueryRowContext(ctx, `SELECT jk_id, user_id, ends_at FROM rentals WHERE id = $1`, rentalID).
		Scan(&jkID, &x.userID, &x.endsAt); err != nil {
		return fmt.Errorf("repository.askAboutLateInvoice: %w", err)
	}
	return askAboutDifference(ctx, tx, jkID, x)
}

// LateInvoiceQuestion is the unanswered question a payment led to (ErrNotFound = none).
func (r *Repo) LateInvoiceQuestion(ctx context.Context, paymentID string) (*models.Request, error) {
	return r.getRequest(ctx, `rq.late_invoice AND rq.status = 'awaiting_choice'
		AND rq.rental_id = (SELECT rental_id FROM payments WHERE id = $1)`, paymentID)
}
