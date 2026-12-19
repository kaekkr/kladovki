package handlers

import (
	"errors"
	"log"
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"

	"github.com/kaekkr/kladovki/internal/middleware"
	"github.com/kaekkr/kladovki/internal/models"
	"github.com/kaekkr/kladovki/internal/service"
)

const tariffBoundsMsg = "Тариф: целое число от 1 до 1 000 000 ₸ за м² в месяц"

type SetTariffRequest struct {
	Amount int64 `json:"amount"`
}

func (h *Handler) GetTariff(c *gin.Context) {
	jkID := c.Param("id")
	if !middleware.SameJK(c, jkID) {
		middleware.Forbidden(c)
		return
	}

	amount, err := h.svc.GetTariff(c.Request.Context(), jkID)
	if err != nil {
		log.Printf("GetTariff: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Не удалось получить тариф"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"amount": amount})
}

func (h *Handler) GetTariffPreview(c *gin.Context) {
	jkID := c.Param("id")
	if !middleware.SameJK(c, jkID) {
		middleware.Forbidden(c)
		return
	}

	amount, err := strconv.ParseInt(c.Query("amount"), 10, 64)
	if err != nil || !service.ValidTariff(amount) {
		c.JSON(http.StatusBadRequest, gin.H{"error": tariffBoundsMsg})
		return
	}

	preview, err := h.svc.GetTariffPreview(c.Request.Context(), jkID, amount)
	if err != nil {
		log.Printf("GetTariffPreview: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Не удалось рассчитать перерасчёт"})
		return
	}
	c.JSON(http.StatusOK, preview)
}

// GetTariffHistory: the log of tariff changes, newest first.
func (h *Handler) GetTariffHistory(c *gin.Context) {
	jkID := c.Param("id")
	if !middleware.SameJK(c, jkID) {
		middleware.Forbidden(c)
		return
	}
	list, err := h.svc.TariffHistory(c.Request.Context(), jkID)
	if err != nil {
		log.Printf("GetTariffHistory: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Не удалось загрузить историю тарифа"})
		return
	}
	c.JSON(http.StatusOK, list)
}

func (h *Handler) SetTariff(c *gin.Context) {
	jkID := c.Param("id")
	if !middleware.SameJK(c, jkID) {
		middleware.Forbidden(c)
		return
	}

	var req SetTariffRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Неверные данные"})
		return
	}

	affected, err := h.svc.SetTariff(c.Request.Context(), service.SetTariffInput{JKID: jkID, Amount: req.Amount})
	if err != nil {
		if errors.Is(err, service.ErrInvalid) {
			c.JSON(http.StatusBadRequest, gin.H{"error": tariffBoundsMsg})
			return
		}
		log.Printf("SetTariff: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Не удалось сохранить тариф"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"message": "tariff updated", "amount": req.Amount, "recalc_requests": affected})
}

func (h *Handler) GetRentalSettings(c *gin.Context) {
	jkID := c.Param("id")
	if !middleware.SameJK(c, jkID) {
		middleware.Forbidden(c)
		return
	}
	settings, err := h.svc.GetRentalSettings(c.Request.Context(), jkID)
	if err != nil {
		log.Printf("GetRentalSettings: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Не удалось загрузить настройки аренды"})
		return
	}
	c.JSON(http.StatusOK, settings)
}

func (h *Handler) SetRentalSettings(c *gin.Context) {
	jkID := c.Param("id")
	if !middleware.SameJK(c, jkID) {
		middleware.Forbidden(c)
		return
	}
	var req models.RentalSettings
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Некорректные данные"})
		return
	}
	if err := h.svc.SetRentalSettings(c.Request.Context(), jkID, req); err != nil {
		if errors.Is(err, service.ErrInvalid) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Время брони: от 1 до 60 минут"})
			return
		}
		log.Printf("SetRentalSettings: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Не удалось сохранить настройки аренды"})
		return
	}
	c.JSON(http.StatusOK, req)
}
