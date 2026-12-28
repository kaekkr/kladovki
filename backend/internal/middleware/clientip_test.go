package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"

	"github.com/kaekkr/kladovki/internal/config"
)

func clientIP(t *testing.T, proxies []string, remote string, headers map[string]string) string {
	t.Helper()
	return clientIPWith(t, config.Config{TrustedProxies: proxies}, remote, headers)
}

func clientIPWith(t *testing.T, cfg config.Config, remote string, headers map[string]string) string {
	t.Helper()
	gin.SetMode(gin.TestMode)
	r := gin.New()
	if err := ConfigureClientIP(r, cfg); err != nil {
		t.Fatalf("configure: %v", err)
	}
	r.GET("/ip", func(c *gin.Context) { c.String(http.StatusOK, c.ClientIP()) })
	req := httptest.NewRequest(http.MethodGet, "/ip", nil)
	req.RemoteAddr = remote
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	return w.Body.String()
}

func TestClientIPIgnoresForwardedHeadersByDefault(t *testing.T) {
	got := clientIP(t, nil, "10.1.2.3:4000", map[string]string{"X-Forwarded-For": "1.2.3.4", "X-Real-IP": "5.6.7.8"})
	if got != "10.1.2.3" {
		t.Fatalf("ClientIP = %s, want the TCP peer 10.1.2.3", got)
	}
}

func TestClientIPBehindTrustedProxyTakesTheHopTheProxySaw(t *testing.T) {
	private := []string{"10.0.0.0/8"}
	// The client spoofs the left part; the proxy appends the address it saw.
	if got := clientIP(t, private, "10.1.2.3:4000", map[string]string{"X-Forwarded-For": "6.6.6.6, 203.0.113.9"}); got != "203.0.113.9" {
		t.Fatalf("ClientIP = %s, want 203.0.113.9", got)
	}
	// X-Real-IP is never believed (a proxy may pass the client's value through).
	if got := clientIP(t, private, "10.1.2.3:4000", map[string]string{"X-Real-IP": "6.6.6.6"}); got != "10.1.2.3" {
		t.Fatalf("X-Real-IP must be ignored: %s", got)
	}
	// A direct connection from outside the trusted range can't forge anything.
	if got := clientIP(t, private, "198.51.100.1:4000", map[string]string{"X-Forwarded-For": "6.6.6.6"}); got != "198.51.100.1" {
		t.Fatalf("untrusted peer: %s", got)
	}
}

func TestConfigureClientIPRejectsBadCIDR(t *testing.T) {
	if err := ConfigureClientIP(gin.New(), config.Config{TrustedProxies: []string{"not-a-cidr"}}); err == nil {
		t.Fatal("want an error for an invalid TRUSTED_PROXIES entry")
	}
}

func TestClientIPOnFly(t *testing.T) {
	headers := map[string]string{"Fly-Client-IP": "203.0.113.9", "X-Forwarded-For": "203.0.113.9, 66.241.124.1"}
	if got := clientIPWith(t, config.Config{OnFly: true}, "172.16.1.2:4000", headers); got != "203.0.113.9" {
		t.Fatalf("ClientIP = %s, want 203.0.113.9", got)
	}
	// Anywhere else a client could send the header itself.
	if got := clientIPWith(t, config.Config{}, "198.51.100.1:4000", headers); got != "198.51.100.1" {
		t.Fatalf("Fly-Client-IP must be ignored outside Fly: %s", got)
	}
}
