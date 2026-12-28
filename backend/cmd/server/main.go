package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/kaekkr/kladovki/internal/cadastral"
	"github.com/kaekkr/kladovki/internal/config"
	"github.com/kaekkr/kladovki/internal/database"
	"github.com/kaekkr/kladovki/internal/egov"
	"github.com/kaekkr/kladovki/internal/handlers"
	"github.com/kaekkr/kladovki/internal/middleware"
	"github.com/kaekkr/kladovki/internal/notify"
	"github.com/kaekkr/kladovki/internal/repository"
	"github.com/kaekkr/kladovki/internal/service"
	"github.com/kaekkr/kladovki/internal/web"
)

func main() {
	cfg := config.Load()

	if cfg.Env == "production" {
		gin.SetMode(gin.ReleaseMode)
	}

	// 1. Database & Repositories
	db, err := database.Open(cfg.DBPath)
	if err != nil {
		log.Fatalf("failed to open database: %v", err)
	}
	defer db.Close()

	repo := repository.New(db)
	svc := service.New(repo)
	configureEgov(svc, repo, cfg)

	notifyCfg := notify.ConfigFromEnv()
	svc.SetNotifier(notifyCfg)
	for _, ch := range notifyCfg.Channels() {
		log.Printf("notifications: %s channel enabled", ch.Name())
	}

	// 2. Auth & Middleware
	tokens := service.NewTokenService(
		cfg.JWTSecret,
		cfg.JWTAccessTTL,
	)

	mw := middleware.NewAuth(tokens, cfg, svc)

	// 3. Router & Handlers
	r := gin.Default()
	// Who may set X-Forwarded-For (TRUSTED_PROXIES / TRUST_RENDER_PROXY); default nobody.
	if err := middleware.ConfigureClientIP(r, cfg); err != nil {
		log.Fatalf("CRITICAL: %v", err)
	}
	if len(cfg.TrustedProxies) == 0 && !cfg.OnFly && cfg.Env == "production" {
		log.Println("WARNING: no trusted proxies: behind Render every client shares the proxy IP for rate limits; set TRUST_RENDER_PROXY=true")
	}

	// Exact allow-list: APP_BASE_URL, Capacitor app, CORS_ORIGINS (+ ng serve in development).
	r.Use(middleware.CORS(cfg))

	h := handlers.New(svc, tokens, cfg, mw)
	h.Register(r)

	r.NoRoute(web.SPA("./frontend/dist/frontend/browser"))

	// 4. HTTP Server
	srv := &http.Server{
		Addr:    ":" + cfg.Port,
		Handler: r,
	}

	// 5. Background workers
	workerCtx, workerCancel := context.WithCancel(
		context.Background(),
	)
	defer workerCancel()

	go svc.StartRentalWorker(workerCtx)
	go svc.StartNotificationWorker(workerCtx)

	if notifyCfg.TelegramToken != "" && notifyCfg.AppBaseURL != "" && notifyCfg.TelegramWebhookSecret != "" {
		hook := notifyCfg.AppBaseURL + cfg.APIPrefix + "/telegram/webhook"
		if err := notify.NewTelegram(notifyCfg).SetWebhook(context.Background(), hook); err != nil {
			log.Printf("telegram webhook: %v", err)
		} else {
			log.Printf("telegram webhook registered: %s", hook)
		}
	}

	// 6. Routes
	for _, route := range r.Routes() {
		log.Printf(
			"%-6s %s",
			route.Method,
			route.Path,
		)
	}

	// 7. HTTP Server
	go func() {
		log.Printf(
			"Server listening on http://localhost:%s (%s mode)",
			cfg.Port,
			cfg.Env,
		)

		if err := srv.ListenAndServe(); err != nil &&
			err != http.ErrServerClosed {
			log.Fatalf(
				"listen error: %s\n",
				err,
			)
		}
	}()

	// 8. Graceful Shutdown
	quit := make(chan os.Signal, 1)

	signal.Notify(
		quit,
		syscall.SIGINT,
		syscall.SIGTERM,
	)

	<-quit

	log.Println("Shutting down server...")

	// Stop background workers.
	workerCancel()

	// Shutdown HTTP server.
	ctx, cancel := context.WithTimeout(
		context.Background(),
		5*time.Second,
	)
	defer cancel()

	if err := srv.Shutdown(ctx); err != nil {
		log.Fatal(
			"Server forced to shutdown:",
			err,
		)
	}

	log.Println("Server exiting")
}

// configureEgov picks the property register. Only the stub exists until the
// Smart Bridge access (service GbdrnRealtyInfoByPerson) is approved.
func configureEgov(svc *service.Service, repo *repository.Repo, cfg config.Config) {
	switch cfg.EgovRegistry {
	case "stub":
		complexNo := repo.TestJKCadastral
		if cfg.EgovStubJKCadastral != "" {
			complexNo = egov.StaticComplex(cadastral.Normalize(cfg.EgovStubJKCadastral))
		}
		svc.SetPropertyRegistry(egov.Stub{Complex: complexNo, Rights: repo.TestOwnership})
		log.Printf("WARNING: egov STUB registry — every ИИН owns a flat in the test ЖК. Testing only.")
	case "none":
		svc.SetPropertyRegistry(egov.None{})
		log.Printf("WARNING: no egov registry is connected — new residents can't register")
	default:
		log.Fatalf("CRITICAL: EGOV_REGISTRY=%q is not supported (\"stub\" for test deployments, \"none\")", cfg.EgovRegistry)
	}
}
