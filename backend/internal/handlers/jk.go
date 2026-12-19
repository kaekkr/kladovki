package handlers

import (
	"errors"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/kaekkr/kladovki/internal/middleware"
	"github.com/kaekkr/kladovki/internal/service"
)

func (h *Handler) GetJKByID(c *gin.Context) {
	id := c.Param("id")
	if !middleware.SameJK(c, id) {
		middleware.Forbidden(c)
		return
	}

	jk, err := h.svc.GetJKByID(c.Request.Context(), id)
	if err != nil {
		if errors.Is(err, service.ErrInvalid) || errors.Is(err, service.ErrNotFound) {
			c.JSON(http.StatusNotFound, gin.H{
				"error": "ЖК не найден",
			})
			return
		}

		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "Не удалось получить информацию о ЖК",
		})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"id":               jk.ID,
		"name":             jk.Name,
		"address":          jk.Address,
		"cadastral_number": jk.CadastralNumber,
		"created_at":       jk.CreatedAt,
	})
}

// UpdateMyJK: the ОСИ edits name, address and cadastral number of its own ЖК
// (the cadastral number — how egov-confirmed owners are matched to the ЖК —
// only while the ЖК has no residents).
func (h *Handler) UpdateMyJK(c *gin.Context) {
	id := c.Param("id")
	if !middleware.SameJK(c, id) {
		middleware.Forbidden(c)
		return
	}
	var req jkDetailsRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Некорректные данные"})
		return
	}
	jk, err := h.svc.UpdateJKByOSI(c.Request.Context(), id, req.details())
	if errors.Is(err, service.ErrCadastralLocked) {
		c.JSON(http.StatusConflict, gin.H{"error": err.Error()})
		return
	}
	if err != nil {
		platformError(c, "UpdateMyJK", err, "Не удалось сохранить данные ЖК")
		return
	}
	c.JSON(http.StatusOK, jk)
}
