package service

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image/jpeg"

	"github.com/kaekkr/kladovki/internal/models"
)

// MaxPhotoSide: the app shrinks photos to this (frontend core/utils/photo.ts).
const MaxPhotoSide = 1600

const photoQuality = 85

var ErrBadPhoto = errors.New("Не удалось прочитать фото. Нужен файл JPEG не больше 1600 пикселей по длинной стороне.")

// cleanPhoto accepts only a whole JPEG of at most MaxPhotoSide and encodes it
// again: whatever else the upload carried (EXIF location, extra bytes) is gone.
// The size is checked before the pixels are decoded.
func cleanPhoto(raw []byte) ([]byte, error) {
	size, err := jpeg.DecodeConfig(bytes.NewReader(raw))
	if err != nil || size.Width < 1 || size.Height < 1 || max(size.Width, size.Height) > MaxPhotoSide {
		return nil, ErrBadPhoto
	}
	img, err := jpeg.Decode(bytes.NewReader(raw))
	if err != nil {
		return nil, ErrBadPhoto
	}
	var out bytes.Buffer
	if err := jpeg.Encode(&out, img, &jpeg.Options{Quality: photoQuality}); err != nil {
		return nil, fmt.Errorf("service.cleanPhoto: %w", err)
	}
	return out.Bytes(), nil
}

// SetStoragePhoto works for a rented unit too: a photo is not one of the frozen parameters.
func (s *Service) SetStoragePhoto(ctx context.Context, storageID string, raw []byte) (string, error) {
	data, err := cleanPhoto(raw)
	if err != nil {
		return "", err
	}
	return s.repo.SetStoragePhoto(ctx, storageID, data)
}

func (s *Service) GetStoragePhoto(ctx context.Context, storageID string) (version string, data []byte, err error) {
	return s.repo.GetStoragePhoto(ctx, storageID)
}

func (s *Service) DeleteStoragePhoto(ctx context.Context, storageID string) error {
	return s.repo.DeleteStoragePhoto(ctx, storageID)
}

func (s *Service) ListStorageHistory(ctx context.Context, storageID string) ([]*models.StorageHistoryItem, error) {
	return s.repo.ListStorageHistory(ctx, storageID)
}
