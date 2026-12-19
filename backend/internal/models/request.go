package models

import "time"

type RequestType string

const (
	// Tariff went down: tenant chooses to extend the period or get money back.
	RequestTariffRecalc RequestType = "tariff_recalc"
	// Tenant wants to end the rental early and get the unused part back.
	RequestEarlyTermination RequestType = "early_termination"
	// Kaspi payment arrived after the storage was taken by someone else.
	RequestPaymentRefund RequestType = "payment_refund"
)

type RequestStatus string

const (
	RequestAwaitingChoice RequestStatus = "awaiting_choice" // waiting for the tenant
	RequestOpen           RequestStatus = "open"            // waiting for the OSI
	RequestDone           RequestStatus = "done"
	RequestRejected       RequestStatus = "rejected"
	RequestSuperseded     RequestStatus = "superseded" // replaced by a newer tariff change
)

type Request struct {
	ID            string        `json:"id"`
	JKID          string        `json:"jk_id"`
	UserID        string        `json:"user_id"`
	UserName      string        `json:"user_name"`
	UserPhone     string        `json:"user_phone"`
	RentalID      string        `json:"rental_id"`
	StorageNumber string        `json:"storage_number"`
	Type          RequestType   `json:"type"`
	Status        RequestStatus `json:"status"`
	Amount        int64         `json:"amount"`
	Choice        string        `json:"choice"`
	OldPrice      int64         `json:"old_price"`
	NewPrice      int64         `json:"new_price"`
	Comment       string        `json:"comment"`
	Resolution    string        `json:"resolution"`
	// CreatedAt of a tariff_recalc is the day the tariff was reduced.
	CreatedAt  time.Time  `json:"created_at"`
	ResolvedAt *time.Time `json:"resolved_at"`

	// tariff_recalc only, so the sum can be checked:
	// Amount = UnusedValue × (1 − NewPrice/OldPrice) + CarriedAmount, as of CreatedAt.
	// UnusedValue is 0 for requests from before 2026-12-19.
	UnusedValue int64 `json:"unused_value,omitempty"`
	// CarriedAmount: the difference of an earlier reduction the tenant hadn't answered.
	CarriedAmount int64 `json:"carried_amount,omitempty"`
	// LateInvoice: the difference is of an invoice sent before the reduction and
	// paid after it: UnusedValue is that payment, CreatedAt the day it was paid.
	LateInvoice bool       `json:"late_invoice,omitempty"`
	EndsBefore  *time.Time `json:"ends_before,omitempty"` // paid until, on the day of the reduction
	// ExtendUntil: the end date the free extension gives (offered or applied).
	ExtendUntil *time.Time `json:"extend_until,omitempty"`
}
