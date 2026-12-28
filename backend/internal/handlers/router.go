package handlers

import (
	"github.com/gin-gonic/gin"

	"github.com/kaekkr/kladovki/internal/middleware"
	"github.com/kaekkr/kladovki/internal/ratelimit"
)

// Access rules:
//   - admin  = OSI administrator, may manage only their own JK (token jk_id).
//   - resident may read their own JK's storages and only their own rentals/payments.
//   - superadmin = platform operator, no JK; only /platform routes (not ОСИ routes).
//
// JK ownership of path/body IDs is checked inside the handlers.
func (h *Handler) Register(r *gin.Engine) {
	// No global Optional(): it would cost a DB lookup on every static file,
	// and no public route needs the user.
	r.Use(middleware.BodyLimit(middleware.MaxBodyBytes), middleware.ParamGuard())

	auth := h.mw.Require()
	admin := middleware.RequireAdmin()

	api := r.Group(h.cfg.APIPrefix)
	{
		api.POST("/lead", ratelimit.PerIP(h.limits.lead), h.CreateLead)

		// User agreements (texts are public; consent is recorded per user).
		api.GET("/legal/status", auth, h.AgreementStatus)
		api.POST("/legal/accept", auth, h.AcceptAgreement)
		api.GET("/legal/:doc", h.GetAgreement)
		api.GET("/jks/:id", auth, h.GetJKByID)
		api.PUT("/jks/:id", auth, admin, h.UpdateMyJK)
		api.GET("/jks/:id/tariff", auth, h.GetTariff)
		api.PUT("/jks/:id/tariff", auth, admin, h.SetTariff)
		api.GET("/jks/:id/tariff/preview", auth, admin, h.GetTariffPreview)
		api.GET("/jks/:id/tariff/history", auth, admin, h.GetTariffHistory)
		api.GET("/jks/:id/rental-settings", auth, h.GetRentalSettings)
		api.PUT("/jks/:id/rental-settings", auth, admin, h.SetRentalSettings)

		authGroup := api.Group("/auth")
		{
			perIP := ratelimit.PerIP(h.limits.auth)
			authGroup.POST("/register", perIP, h.RegisterResident)
			authGroup.POST("/login", perIP, h.Login)
			authGroup.POST("/iin-status", perIP, h.IINStatus)
			authGroup.POST("/logout", h.Logout)
			authGroup.GET("/me", auth, h.Me)
		}

		api.GET("/charges/jk/:jk_id", auth, admin, h.ListCharges)

		// Excel-friendly CSV reports for the ОСИ (regulation п. 5.1).
		reports := api.Group("/reports/jk/:jk_id", auth, admin)
		{
			reports.GET("/payments.csv", h.PaymentsReport)
			reports.GET("/storages.csv", h.StoragesReport)
			reports.GET("/charges.csv", h.ChargesReport)
		}

		dashboard := api.Group("/dashboard", auth, admin)
		{
			dashboard.GET("/stats", h.GetDashboardStats)
			dashboard.GET("/revenue", h.GetDashboardRevenue)
			dashboard.GET("/attention", h.GetDashboardAttention)
			dashboard.GET("/activity", h.GetDashboardActivity)
			dashboard.GET("/occupancy", h.GetDashboardOccupancy)
		}

		storages := api.Group("/storages", auth)
		{
			storages.GET("/jk/:jk_id", h.ListStoragesByJK)
			storages.GET("/:id", h.GetStorageByID)
			storages.POST("", admin, h.CreateStorage)
			storages.PUT("/:id", admin, h.UpdateStorage)
			storages.DELETE("/:id", admin, h.DeleteStorage)
			storages.PATCH("/:id/transfer", h.SetStorageTransfer)
			storages.GET("/:id/history", admin, h.ListStorageHistory)
			storages.GET("/:id/photo", h.GetStoragePhoto)
			storages.PUT("/:id/photo", admin, h.SetStoragePhoto)
			storages.DELETE("/:id/photo", admin, h.DeleteStoragePhoto)
		}

		rentals := api.Group("/rentals", auth)
		{
			rentals.GET("/my", h.ListMyRentals)
			rentals.GET("/jk/:jk_id", admin, h.ListRentalsByJK)
			rentals.GET("/storage/:storage_id", admin, h.GetActiveRentalByStorage)

			rentals.POST("/lock", ratelimit.PerIP(h.limits.lock), h.LockStorage)
			// Activates a rental without payment — local development only.
			if h.cfg.Env == "development" {
				rentals.POST("/confirm-payment", h.ConfirmPayment)
			}

			rentals.PATCH("/:id/cancel", admin, h.CancelRental)
			rentals.PATCH("/:id/force-release", admin, h.ForceReleaseLocked)
			rentals.PATCH("/:id/release-overdue", admin, h.ReleaseOverdueRental)

			rentals.POST("/:id/terminate", h.RequestEarlyTermination)
			rentals.POST("/:id/renew", h.RenewRental)
			rentals.GET("/:id", h.GetRentalByID)
		}

		requests := api.Group("/requests", auth)
		{
			requests.GET("/my", h.ListMyRequests)
			requests.POST("/:id/choice", h.ChooseTariffOption)
			requests.GET("/jk/:jk_id", admin, h.ListRequestsByJK)
			requests.GET("/open-count", admin, h.CountOpenRequests)
			requests.PATCH("/:id/resolve", admin, h.ResolveRequest)
		}

		notifications := api.Group("/notifications", auth)
		{
			notifications.GET("", h.ListNotifications)
			notifications.GET("/unread-count", h.UnreadNotifications)
			notifications.POST("/read-all", h.MarkAllNotificationsRead)
			notifications.POST("/:id/read", h.MarkNotificationRead)
		}

		residents := api.Group("/residents", auth, admin)
		{
			residents.GET("/jk/:jk_id", h.ListResidents)
			residents.GET("/pending-count", h.CountPendingResidents)
			residents.GET("/egov-test", h.OwnershipSimulation)
			residents.PUT("/:id/egov-test", h.SimulateOwnership)
			residents.PATCH("/:id/:action", h.ReviewResident)
			residents.POST("/:id/reset-password", h.ResetResidentPassword)
		}

		me := api.Group("/me", auth)
		{
			me.PUT("/verification", h.ResubmitVerification)
			me.PUT("/password", h.ChangePassword)
			// Checks the password: same per-IP budget as /auth.
			me.PUT("/phone", ratelimit.PerIP(h.limits.auth), h.UpdatePhone)
			me.GET("/channels", h.MyChannels)
			me.POST("/telegram/link", h.TelegramLink)
			me.DELETE("/telegram", h.TelegramUnlink)
		}

		// Platform operator (superadmin, no ЖК): creates ЖК and their ОСИ accounts.
		platform := api.Group("/platform", auth, middleware.RequireSuperadmin())
		{
			platform.GET("/jks", h.PlatformListJKs)
			platform.POST("/jks", h.PlatformCreateJK)
			platform.GET("/jks/:id", h.PlatformGetJK)
			platform.PUT("/jks/:id", h.PlatformUpdateJK)
			platform.GET("/jks/:id/admins", h.PlatformListAdmins)
			platform.POST("/jks/:id/admins", h.PlatformAddAdmin)
			platform.POST("/admins/:id/reset-password", h.PlatformResetAdminPassword)
		}

		// Telegram bot updates; authenticated by the secret-token header.
		api.POST("/telegram/webhook", h.TelegramWebhook)

		payments := api.Group("/payments")
		{
			// Called by ApiPay; authenticated by HMAC signature, not by user token.
			payments.POST("/webhook", h.PaymentWebhook)
			payments.POST("", auth, h.CreatePayment)
			payments.GET("/my", auth, h.ListMyPayments)
			payments.GET("/jk/:jk_id", auth, admin, h.ListPaymentsByJK)
		}
	}
}
