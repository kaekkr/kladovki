package models

import "time"

type RentalStatus string

const (
	RentalStatusLocked    RentalStatus = "locked"
	RentalStatusActive    RentalStatus = "active"
	RentalStatusExpired   RentalStatus = "expired"
	RentalStatusCancelled RentalStatus = "cancelled"
)

type Rental struct {
	ID            string `json:"id"`
	StorageID     string `json:"storage_id"`
	StorageNumber string `json:"storage_number"`

	UserID    string `json:"user_id"`
	UserName  string `json:"user_name"`
	UserPhone string `json:"user_phone"`

	// The tenant's property and whether egov still lists them as its owner.
	OwnerType      string `json:"owner_type"`
	PremisesKind   string `json:"premises_kind"`
	PremisesNumber string `json:"premises_number"`
	CompanyName    string `json:"company_name"`
	OwnershipLost  bool   `json:"ownership_lost"`

	// TariffChoice: the tariff went down and the tenant hasn't chosen yet
	// between a longer term and a refund.
	TariffChoice *TariffChoice `json:"tariff_choice,omitempty"`

	JKID string `json:"jk_id"`

	Months        int   `json:"months"`
	PricePerMonth int64 `json:"price_per_month"`
	TotalPaid     int64 `json:"total_paid"`

	StartsAt  time.Time    `json:"starts_at"`
	EndsAt    time.Time    `json:"ends_at"`
	Status    RentalStatus `json:"status"`
	CreatedAt time.Time    `json:"created_at"`

	// RefundPending: money the ОСИ still has to return for this rental (open
	// payment_refund / tariff refund requests). «Оплачено» (total_paid) drops
	// only once it is returned.
	RefundPending int64 `json:"refund_pending"`

	// RefundDue is set when the ОСИ cancels a paid rental: money owed for the unused period.
	RefundDue int64 `json:"refund_due,omitempty"`

	// Termination: record of a forced release for debt, if any.
	Termination *Termination `json:"termination,omitempty"`
}

// TariffChoice is an unanswered tariff_recalc request of a rental.
type TariffChoice struct {
	RequestID string    `json:"request_id"`
	OldPrice  int64     `json:"old_price"`
	NewPrice  int64     `json:"new_price"`
	Amount    int64     `json:"amount"`
	CreatedAt time.Time `json:"created_at"`
}

// Termination records how the ОСИ ended a rental for debt (agreement п. 5.2):
// reason, opening/inventory note, whether police were present, and costs
// (opening, transport, storage) charged to the debtor.
type Termination struct {
	Reason    string    `json:"reason"`
	Note      string    `json:"note"`
	Police    bool      `json:"police"`
	Costs     int64     `json:"costs"`
	CreatedBy string    `json:"-"`
	CreatedAt time.Time `json:"created_at"`
}

// RentalSettings are per-ЖК rental rules editable by the ОСИ.
type RentalSettings struct {
	LockDurationMinutes int `json:"lock_duration_minutes"`
}
