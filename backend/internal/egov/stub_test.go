package egov

import (
	"context"
	"errors"
	"testing"
)

func TestStubOwnsOneFlatInTheTestJK(t *testing.T) {
	s := Stub{Complex: StaticComplex("21:319:021:848:8")}
	got, err := s.OwnedPremises(context.Background(), "900101300123")
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 1 || got[0].Cadastral != "21:319:021:848:8:124" {
		t.Fatalf("got %+v, want one flat 21:319:021:848:8:124", got)
	}
	again, _ := s.OwnedPremises(context.Background(), "900101300123")
	if again[0] != got[0] {
		t.Fatalf("stub is not deterministic: %v vs %v", again, got)
	}
}

func TestStubWithoutTestJKOwnsNothing(t *testing.T) {
	for _, s := range []Stub{{}, {Complex: StaticComplex("")}} {
		got, err := s.OwnedPremises(context.Background(), "900101300123")
		if err != nil || len(got) != 0 {
			t.Fatalf("got %v, %v; want nothing", got, err)
		}
	}
}

func TestStubComplexErrorIsUnavailable(t *testing.T) {
	s := Stub{Complex: func(context.Context) (string, error) { return "", errors.New("db down") }}
	if _, err := s.OwnedPremises(context.Background(), "900101300123"); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("err = %v, want ErrUnavailable", err)
	}
}

func TestStubFlatRange(t *testing.T) {
	for _, h := range []string{"000000000000", "999999999999", "12", "abc"} {
		if n := StubFlat(h); n < 1 || n > stubFlats {
			t.Fatalf("StubFlat(%q) = %d, out of 1..%d", h, n, stubFlats)
		}
	}
}

func TestStubLetsAnyoneRepresentACompany(t *testing.T) {
	ok, err := Stub{}.CanRepresent(context.Background(), "900101300123", "180940012345")
	if err != nil || !ok {
		t.Fatalf("got %v, %v; want true", ok, err)
	}
}

func TestStubNonOwner(t *testing.T) {
	s := Stub{Complex: StaticComplex("21:319:021:848:8")}
	if got, err := s.OwnedPremises(context.Background(), "990101300000"); err != nil || len(got) != 0 {
		t.Fatalf("…0000 must own nothing: %v %v", got, err)
	}
}

func TestStubCoversOnlyTheTestJK(t *testing.T) {
	s := Stub{Complex: StaticComplex("21:319:021:848:8")}
	for number, want := range map[string]bool{"21:319:021:848:8": true, "21:319:021:848:9": false, "": false} {
		if got, err := s.Covers(context.Background(), number); err != nil || got != want {
			t.Fatalf("Covers(%q) = %v %v, want %v", number, got, err, want)
		}
	}
	if got, _ := (Stub{}).Covers(context.Background(), "21:319:021:848:8"); got {
		t.Fatal("a stub without a test ЖК covers nothing")
	}
}

func TestNoneNeverConfirms(t *testing.T) {
	if _, err := (None{}).OwnedPremises(context.Background(), "990101300011"); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("OwnedPremises: %v", err)
	}
	if ok, err := (None{}).CanRepresent(context.Background(), "990101300011", "990940012345"); ok || !errors.Is(err, ErrUnavailable) {
		t.Fatalf("CanRepresent: %v %v", ok, err)
	}
}
