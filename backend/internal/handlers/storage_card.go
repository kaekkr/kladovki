package handlers

import (
	"errors"
	"io"
	"log"
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/kaekkr/kladovki/internal/service"
)

// ListStorageHistory: who rented the unit, for the ОСИ of its ЖК only.
func (h *Handler) ListStorageHistory(c *gin.Context) {
	storage, ok := h.storageInMyJK(c, c.Param("id"))
	if !ok {
		return
	}
	history, err := h.svc.ListStorageHistory(c.Request.Context(), storage.ID)
	if err != nil {
		log.Printf("ListStorageHistory: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Не удалось получить историю аренды"})
		return
	}
	c.JSON(http.StatusOK, history)
}

// GetStoragePhoto: the browser may keep the photo but asks every time whether it
// may still show it (no-cache), so a signed-out or another user gets nothing.
func (h *Handler) GetStoragePhoto(c *gin.Context) {
	storage, ok := h.storageInMyJK(c, c.Param("id"))
	if !ok {
		return
	}
	c.Header("X-Content-Type-Options", "nosniff")
	c.Header("Cache-Control", "private, no-cache")
	if v := storage.PhotoVersion; v != "" && c.GetHeader("If-None-Match") == `"`+v+`"` {
		c.Header("ETag", `"`+v+`"`)
		c.Status(http.StatusNotModified)
		return
	}
	version, data, err := h.svc.GetStoragePhoto(c.Request.Context(), storage.ID)
	if isNotFound(err) {
		c.JSON(http.StatusNotFound, gin.H{"error": "У кладовки нет фото"})
		return
	}
	if err != nil {
		log.Printf("GetStoragePhoto: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Не удалось получить фото"})
		return
	}
	c.Header("ETag", `"`+version+`"`)
	c.Data(http.StatusOK, "image/jpeg", data)
}

// SetStoragePhoto takes the JPEG itself as the body and replaces the old photo.
func (h *Handler) SetStoragePhoto(c *gin.Context) {
	storage, ok := h.storageInMyJK(c, c.Param("id"))
	if !ok {
		return
	}
	raw, err := io.ReadAll(c.Request.Body)
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		c.JSON(http.StatusRequestEntityTooLarge, gin.H{"error": "Фото слишком большое"})
		return
	}
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Не удалось получить фото. Попробуйте ещё раз."})
		return
	}
	version, err := h.svc.SetStoragePhoto(c.Request.Context(), storage.ID, raw)
	if errors.Is(err, service.ErrBadPhoto) {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if err != nil {
		log.Printf("SetStoragePhoto: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Не удалось сохранить фото"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"photo_version": version})
}

func (h *Handler) DeleteStoragePhoto(c *gin.Context) {
	storage, ok := h.storageInMyJK(c, c.Param("id"))
	if !ok {
		return
	}
	if err := h.svc.DeleteStoragePhoto(c.Request.Context(), storage.ID); err != nil {
		log.Printf("DeleteStoragePhoto: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Не удалось удалить фото"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "Фото удалено"})
}
