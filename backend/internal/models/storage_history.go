package models

import "time"

// RentalOutcome is how a rental ended, as far as the stored data says.
type RentalOutcome string

const (
	OutcomeActive           RentalOutcome = "active"
	OutcomeEarlyTermination RentalOutcome = "early_termination" // the tenant asked, the ОСИ approved
	OutcomeCancelled        RentalOutcome = "cancelled"         // by the ОСИ
	OutcomeReleasedForDebt  RentalOutcome = "released_for_debt"
	OutcomeHandedOver       RentalOutcome = "handed_over"
	OutcomeEnded            RentalOutcome = "ended" // over, the reason is not recorded
)

// StorageHistoryItem is one past or current tenant of a unit, for the ОСИ.
type StorageHistoryItem struct {
	RentalID       string        `json:"rental_id"`
	UserName       string        `json:"user_name"`
	UserPhone      string        `json:"user_phone"`
	OwnerType      string        `json:"owner_type"`
	PremisesKind   string        `json:"premises_kind"`
	PremisesNumber string        `json:"premises_number"`
	CompanyName    string        `json:"company_name"`
	StartsAt       time.Time     `json:"starts_at"`
	PaidUntil      time.Time     `json:"paid_until"`
	Outcome        RentalOutcome `json:"outcome"`
	// EndedAt is when the rental really ended; nil = still running or not recorded.
	EndedAt *time.Time `json:"ended_at"`
}
