package models

import "time"

type StorageStatus string

const (
	StatusFree     StorageStatus = "free"
	StatusOccupied StorageStatus = "occupied"
	StatusLocked   StorageStatus = "locked"
)

type Storage struct {
	ID            string        `json:"id"`
	JKID          string        `json:"jk_id"`
	Number        string        `json:"number"`
	Area          float64       `json:"area"`
	Floor         int           `json:"floor"`
	Entrance      int           `json:"entrance"`
	Status        StorageStatus `json:"status"`
	CreatedAt     time.Time     `json:"created_at"`
	TransferToIIN string        `json:"transfer_to_iin"`
	TransferUntil *time.Time    `json:"transfer_until"`
	// PhotoVersion changes with every upload; empty = no photo.
	PhotoVersion string `json:"photo_version,omitempty"`
}
