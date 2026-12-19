package handlers

import (
	"errors"
	"log"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/kaekkr/kladovki/internal/middleware"
	"github.com/kaekkr/kladovki/internal/models"
	"github.com/kaekkr/kladovki/internal/repository"
	"github.com/kaekkr/kladovki/internal/service"
)

type createStorageRequest struct {
	JKID     string  `json:"jk_id"`
	Number   string  `json:"number" binding:"required"`
	Area     float64 `json:"area" binding:"required,gt=0"`
	Floor    int     `json:"floor"`
	Entrance int     `json:"entrance"`
}

func (h *Handler) CreateStorage(c *gin.Context) {
	var req createStorageRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Неверные параметры запроса"})
		return
	}

	// If JKID isn't passed in payload, fall back to user's assigned JKID from context
	jkID := middleware.JKID(c)
	if req.JKID != "" && req.JKID != jkID {
		middleware.Forbidden(c)
		return
	}

	storage, err := h.svc.CreateStorage(c.Request.Context(), service.CreateStorageInput{
		JKID:     jkID,
		Number:   req.Number,
		Area:     req.Area,
		Floor:    req.Floor,
		Entrance: req.Entrance,
	})
	if err != nil {
		if errors.Is(err, service.ErrInvalid) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Неверные данные кладовки"})
			return
		}
		if errors.Is(err, service.ErrAlreadyExists) {
			c.JSON(http.StatusConflict, gin.H{"error": "Кладовка с таким номером уже есть в этом ЖК"})
			return
		}
		if errors.Is(err, service.ErrLocked) {
			c.JSON(http.StatusConflict, gin.H{"error": "Нельзя менять параметры кладовки, пока она занята или забронирована"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Не удалось создать кладовку"})
		return
	}

	c.JSON(http.StatusCreated, storage)
}

func (h *Handler) ListStoragesByJK(c *gin.Context) {
	jkID := c.Param("jk_id")
	if !middleware.SameJK(c, jkID) {
		middleware.Forbidden(c)
		return
	}

	storages, err := h.svc.ListStoragesByJK(c.Request.Context(), jkID)
	if err != nil {
		if errors.Is(err, service.ErrInvalid) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Некорректный ID ЖК"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Не удалось получить список кладовок"})
		return
	}

	c.JSON(http.StatusOK, storages)
}

func (h *Handler) GetStorageByID(c *gin.Context) {
	storage, ok := h.storageInMyJK(c, c.Param("id"))
	if !ok {
		return
	}

	c.JSON(http.StatusOK, storage)
}

type updateStorageRequest struct {
	Number   string  `json:"number" binding:"required"`
	Area     float64 `json:"area" binding:"required,gt=0"`
	Floor    int     `json:"floor"`
	Entrance int     `json:"entrance"`
	Status   string  `json:"status"`
}

func (h *Handler) UpdateStorage(c *gin.Context) {
	id := c.Param("id")
	if _, ok := h.storageInMyJK(c, id); !ok {
		return
	}

	var req updateStorageRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Неверные параметры запроса"})
		return
	}

	storage, err := h.svc.UpdateStorage(c.Request.Context(), service.UpdateStorageInput{
		ID:       id,
		Number:   req.Number,
		Area:     req.Area,
		Floor:    req.Floor,
		Entrance: req.Entrance,
		Status:   models.StorageStatus(req.Status),
	})
	if err != nil {
		if errors.Is(err, service.ErrNotFound) {
			c.JSON(http.StatusNotFound, gin.H{"error": "Кладовка не найдена"})
			return
		}
		if errors.Is(err, service.ErrInvalid) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Неверные данные кладовки"})
			return
		}
		if errors.Is(err, service.ErrAlreadyExists) {
			c.JSON(http.StatusConflict, gin.H{"error": "Кладовка с таким номером уже есть в этом ЖК"})
			return
		}
		if errors.Is(err, service.ErrLocked) {
			c.JSON(http.StatusConflict, gin.H{"error": "Нельзя менять параметры кладовки, пока она занята или забронирована"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Не удалось обновить кладовку"})
		return
	}

	c.JSON(http.StatusOK, storage)
}

func (h *Handler) DeleteStorage(c *gin.Context) {
	id := c.Param("id")
	if _, ok := h.storageInMyJK(c, id); !ok {
		return
	}

	if err := h.svc.DeleteStorage(c.Request.Context(), id); err != nil {
		if errors.Is(err, service.ErrNotFound) || errors.Is(err, service.ErrInvalid) {
			c.JSON(http.StatusNotFound, gin.H{"error": "Кладовка не найдена"})
			return
		}
		if errors.Is(err, service.ErrStorageInUse) {
			c.JSON(http.StatusConflict, gin.H{"error": err.Error()})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Не удалось удалить кладовку"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "Кладовка успешно удалена"})
}

type setStorageTransferRequest struct {
	IIN string `json:"iin" binding:"required"`
}

func (h *Handler) SetStorageTransfer(c *gin.Context) {
	var req setStorageTransferRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Укажи ИИН нового владельца"})
		return
	}
	if _, ok := h.storageInMyJK(c, c.Param("id")); !ok {
		return
	}

	userID := middleware.UserID(c)
	role := middleware.Role(c)

	if role != "admin" {
		rental, err := h.svc.GetActiveRentalByStorage(
			c.Request.Context(),
			c.Param("id"),
		)
		if err != nil {
			c.JSON(http.StatusConflict, gin.H{
				"error": "Не удалось проверить владельца кладовки",
			})
			return
		}

		if rental.UserID != userID {
			c.JSON(http.StatusForbidden, gin.H{
				"error": "Только текущий арендатор может назначить нового владельца",
			})
			return
		}
	}

	err := h.svc.SetStorageTransfer(
		c.Request.Context(),
		c.Param("id"),
		req.IIN,
	)
	if err != nil {
		if errors.Is(err, service.ErrRegistryUnavailable) {
			c.JSON(http.StatusServiceUnavailable, gin.H{"error": err.Error()})
			return
		}
		if errors.Is(err, service.ErrSelfTransfer) || errors.Is(err, service.ErrSuccessorNotOwner) {
			c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
			return
		}
		if errors.Is(err, service.ErrInvalid) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Некорректный ИИН или статус кладовки"})
			return
		}
		if errors.Is(err, service.ErrNotFound) {
			c.JSON(http.StatusNotFound, gin.H{"error": "Кладовка не найдена"})
			return
		}
		log.Printf("SetStorageTransfer error: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Не удалось назначить нового владельца"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "Передача кладовки назначена на 14 дней"})
}

// storageInMyJK loads a storage and writes 404 when it does not exist or
// belongs to a JK other than the caller's (no information leak across JKs).
func (h *Handler) storageInMyJK(c *gin.Context, id string) (*models.Storage, bool) {
	storage, err := h.svc.GetStorageByID(c.Request.Context(), id)
	if err != nil || !middleware.SameJK(c, storage.JKID) {
		if err != nil && !isNotFound(err) {
			log.Printf("storageInMyJK: %v", err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Не удалось получить кладовку"})
			return nil, false
		}
		c.JSON(http.StatusNotFound, gin.H{"error": "Кладовка не найдена"})
		return nil, false
	}
	return storage, true
}

func isNotFound(err error) bool {
	return errors.Is(err, service.ErrNotFound) ||
		errors.Is(err, service.ErrInvalid) ||
		errors.Is(err, repository.ErrNotFound)
}
