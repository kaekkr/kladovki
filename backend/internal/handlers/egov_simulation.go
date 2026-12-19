package handlers

import (
	"errors"
	"log"
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/kaekkr/kladovki/internal/middleware"
	"github.com/kaekkr/kladovki/internal/service"
)

// OwnershipSimulation: GET /residents/egov-test — is the egov stub in use, and
// whom does it call a former owner.
func (h *Handler) OwnershipSimulation(c *gin.Context) {
	out, err := h.svc.OwnershipSimulation(c.Request.Context(), middleware.JKID(c))
	if err != nil {
		log.Printf("OwnershipSimulation: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Не удалось загрузить имитацию egov"})
		return
	}
	c.JSON(http.StatusOK, out)
}

type simulateOwnershipRequest struct {
	Owns *bool `json:"owns" binding:"required"`
}

// SimulateOwnership: PUT /residents/:id/egov-test {owns} — test deployments only.
func (h *Handler) SimulateOwnership(c *gin.Context) {
	var req simulateOwnershipRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Некорректные данные"})
		return
	}
	err := h.svc.SimulateOwnership(c.Request.Context(), middleware.JKID(c), c.Param("id"), *req.Owns)
	switch {
	case err == nil:
		c.JSON(http.StatusOK, gin.H{"message": "Сохранено"})
	case errors.Is(err, service.ErrNoSimulation):
		c.JSON(http.StatusForbidden, gin.H{"error": err.Error()})
	case errors.Is(err, service.ErrNotFound):
		c.JSON(http.StatusNotFound, gin.H{"error": "Житель не найден"})
	case errors.Is(err, service.ErrInvalidIIN):
		c.JSON(http.StatusBadRequest, gin.H{"error": "У жителя не указан ИИН или БИН"})
	default:
		log.Printf("SimulateOwnership: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Не удалось сохранить"})
	}
}
