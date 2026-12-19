package config

import "testing"

// The stub confirms anyone as an owner: it must never decide real access.
func TestEgovRegistry(t *testing.T) {
	cases := []struct {
		value, env string
		fake       bool
		want       string
		wantErr    bool
	}{
		{"", EnvDevelopment, false, "stub", false},
		{"", EnvProduction, true, "stub", false}, // stage
		{"", EnvProduction, false, "none", false},
		{" STUB ", EnvProduction, true, "stub", false},
		{"stub", EnvProduction, false, "", true},
		{"none", EnvProduction, true, "none", false},
		{"smartbridge", EnvProduction, false, "smartbridge", false},
	}
	for _, c := range cases {
		got, err := egovRegistry(c.value, c.env, c.fake)
		if got != c.want || (err != nil) != c.wantErr {
			t.Errorf("egovRegistry(%q, %s, fake=%v) = %q, %v; want %q, err=%v", c.value, c.env, c.fake, got, err, c.want, c.wantErr)
		}
	}
}
