package repository

import (
	"context"
	"database/sql"
	"fmt"

	"github.com/kaekkr/kladovki/internal/models"
)

// wasRentedSQL: the rental (alias "r") really ran, unlike a booking nobody paid,
// which ends as `expired` or `cancelled` too. total_paid is set only when a
// rental starts; a successful payment proves nothing, because money that came
// after the unit was taken is returned. Returned tariff refunds can bring
// total_paid back to 0, but only a running rental ever gets a tariff_recalc.
const wasRentedSQL = `(` + paidRentalSQL + ` OR EXISTS (
	SELECT 1 FROM requests q WHERE q.rental_id = r.id AND q.type = 'tariff_recalc'))`

// ListStorageHistory returns who rented a unit, the newest rental first.
// A cancel by the ОСИ leaves its date only in the notice sent to the tenant.
func (r *Repo) ListStorageHistory(ctx context.Context, storageID string) ([]*models.StorageHistoryItem, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT h.id, h.full_name, h.phone, h.owner_type, h.premises_kind, h.premises_number, h.company_name,
		       h.starts_at, h.ends_at, h.outcome,
		       CASE h.outcome
		           WHEN 'released_for_debt' THEN h.released_at
		           WHEN 'early_termination' THEN h.terminated_at
		           WHEN 'handed_over' THEN h.ends_at
		           WHEN 'cancelled' THEN (SELECT n.created_at FROM notifications n
		               WHERE n.user_id = h.user_id AND n.dedupe_key = 'cancelled:' || h.id)
		       END
		FROM (
			SELECT r.id, r.user_id, u.full_name, u.phone, u.owner_type, u.premises_kind, u.premises_number,
			       u.company_name, r.starts_at, r.ends_at, t.created_at AS released_at, et.resolved_at AS terminated_at,
			       CASE
			           WHEN r.status = 'active' THEN 'active'
			           WHEN t.id IS NOT NULL THEN 'released_for_debt'
			           WHEN r.status = 'cancelled' AND et.id IS NOT NULL THEN 'early_termination'
			           WHEN r.status = 'cancelled' THEN 'cancelled'
			           WHEN EXISTS (SELECT 1 FROM requests q WHERE q.rental_id = r.id
			                        AND q.type = 'payment_refund' AND q.comment = $2) THEN 'handed_over'
			           ELSE 'ended' END AS outcome
			FROM rentals r
			JOIN users u ON u.id = r.user_id
			LEFT JOIN terminations t ON t.rental_id = r.id
			LEFT JOIN requests et ON et.rental_id = r.id AND et.type = 'early_termination' AND et.status = 'done'
			WHERE r.storage_id = $1 AND `+wasRentedSQL+`
		) h
		ORDER BY h.starts_at DESC, h.id`, storageID, refundReasonHandedOver)
	if err != nil {
		return nil, fmt.Errorf("repository.ListStorageHistory: %w", err)
	}
	defer rows.Close()

	list := []*models.StorageHistoryItem{}
	for rows.Next() {
		var h models.StorageHistoryItem
		var ended sql.NullTime
		if err := rows.Scan(&h.RentalID, &h.UserName, &h.UserPhone, &h.OwnerType, &h.PremisesKind,
			&h.PremisesNumber, &h.CompanyName, &h.StartsAt, &h.PaidUntil, &h.Outcome, &ended); err != nil {
			return nil, fmt.Errorf("repository.ListStorageHistory scan: %w", err)
		}
		h.EndedAt = timePtr(ended)
		list = append(list, &h)
	}
	return list, rows.Err()
}
