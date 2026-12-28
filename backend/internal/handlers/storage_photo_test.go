package handlers

import (
	"bytes"
	"image"
	"image/jpeg"
	"image/png"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
)

func jpegOf(t *testing.T, w, h int) []byte {
	t.Helper()
	var b bytes.Buffer
	if err := jpeg.Encode(&b, image.NewRGBA(image.Rect(0, 0, w, h)), nil); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

// raw sends body bytes as they are; header pairs are added to the request.
func (e *testEnv) raw(method, path, userID string, body io.Reader, headers ...string) resp {
	e.t.Helper()
	req := httptest.NewRequest(method, "/api/v1"+path, body)
	req.Header.Set("Authorization", "Bearer "+e.token(userID))
	for i := 0; i < len(headers); i += 2 {
		req.Header.Set(headers[i], headers[i+1])
	}
	w := httptest.NewRecorder()
	e.router.ServeHTTP(w, req)
	return resp{Code: w.Code, Body: w.Body.Bytes(), Header: w.Header()}
}

// photoVersion reads it from the unit and checks that the list says the same.
func (e *testEnv) photoVersion(userID, storageID string) string {
	e.t.Helper()
	type unit struct {
		ID string `json:"id"`
		V  string `json:"photo_version"`
	}
	var one unit
	e.do(http.MethodGet, "/storages/"+storageID, userID, nil).json(e.t, &one)
	var list []unit
	e.do(http.MethodGet, "/storages/jk/"+e.jkA, userID, nil).json(e.t, &list)
	for _, s := range list {
		if s.ID == storageID && s.V != one.V {
			e.t.Fatalf("photo_version: list %q, unit %q", s.V, one.V)
		}
	}
	return one.V
}

func TestStoragePhotoLifecycle(t *testing.T) {
	e := newTestEnv(t)
	path := "/storages/" + e.storageA + "/photo"
	if r := e.do(http.MethodGet, path, e.adminA, nil); r.Code != http.StatusNotFound || e.photoVersion(e.adminA, e.storageA) != "" {
		t.Fatalf("no photo yet: %d", r.Code)
	}

	// Also while the unit is rented: a photo is not a frozen parameter.
	e.activeRental(e.resident, e.storageA)
	if r := e.raw(http.MethodPut, path, e.adminA, bytes.NewReader(jpegOf(t, 40, 30))); r.Code != http.StatusOK {
		t.Fatalf("put: %d %s", r.Code, r.Body)
	}
	v1 := e.photoVersion(e.other, e.storageA)

	r := e.do(http.MethodGet, path, e.other, nil)
	size, err := jpeg.DecodeConfig(bytes.NewReader(r.Body))
	if r.Code != http.StatusOK || err != nil || size.Width != 40 || size.Height != 30 {
		t.Fatalf("get: %d, %v %+v", r.Code, err, size)
	}
	for k, want := range map[string]string{
		"Content-Type": "image/jpeg", "X-Content-Type-Options": "nosniff",
		"Cache-Control": "private, no-cache", "ETag": `"` + v1 + `"`,
	} {
		if got := r.Header.Get(k); got != want {
			t.Errorf("%s = %q, want %q", k, got, want)
		}
	}
	if r := e.raw(http.MethodGet, path, e.other, nil, "If-None-Match", `"`+v1+`"`); r.Code != http.StatusNotModified || len(r.Body) != 0 {
		t.Fatalf("unchanged photo: %d, %d bytes", r.Code, len(r.Body))
	}

	// Replace: one photo per unit, a new version.
	e.raw(http.MethodPut, path, e.adminA, bytes.NewReader(jpegOf(t, 30, 40)))
	if v2 := e.photoVersion(e.other, e.storageA); v2 == "" || v2 == v1 {
		t.Fatalf("version after a replace: %q, was %q", v2, v1)
	}
	if n := e.count(`SELECT count(*) FROM storage_photos WHERE storage_id = $1`, e.storageA); n != 1 {
		t.Fatalf("%d photos of one unit", n)
	}

	if r := e.do(http.MethodDelete, path, e.adminA, nil); r.Code != http.StatusOK {
		t.Fatalf("delete: %d %s", r.Code, r.Body)
	}
	if r := e.do(http.MethodGet, path, e.adminA, nil); r.Code != http.StatusNotFound || e.photoVersion(e.adminA, e.storageA) != "" {
		t.Fatalf("after delete: %d", r.Code)
	}
}

// Editing a free unit keeps its photo in the answer; deleting the unit works with a photo.
func TestStoragePhotoWhenTheUnitChanges(t *testing.T) {
	e := newTestEnv(t)
	path := "/storages/" + e.storage2
	e.raw(http.MethodPut, path+"/photo", e.adminA, bytes.NewReader(jpegOf(t, 5, 5)))
	var edited struct {
		V string `json:"photo_version"`
	}
	e.do(http.MethodPut, path, e.adminA, map[string]any{"number": "22", "area": 5, "floor": 1, "entrance": 1}).json(t, &edited)
	if edited.V == "" || edited.V != e.photoVersion(e.adminA, e.storage2) {
		t.Fatalf("photo_version after an edit = %q", edited.V)
	}
	if r := e.do(http.MethodDelete, path, e.adminA, nil); r.Code != http.StatusOK {
		t.Fatalf("delete unit with a photo: %d %s", r.Code, r.Body)
	}
	if n := e.count(`SELECT count(*) FROM storage_photos`); n != 0 {
		t.Fatalf("%d photos left without a unit", n)
	}
}

func TestStoragePhotoPermissions(t *testing.T) {
	e := newTestEnv(t)
	path := "/storages/" + e.storageA + "/photo"
	photo := jpegOf(t, 10, 10)
	e.raw(http.MethodPut, path, e.adminA, bytes.NewReader(photo))
	v := e.photoVersion(e.adminA, e.storageA)
	super := e.mkSuperadmin()

	for _, c := range []struct {
		name, method, user string
		want               int
	}{
		{"resident puts", http.MethodPut, e.resident, http.StatusForbidden},
		{"resident deletes", http.MethodDelete, e.resident, http.StatusForbidden},
		{"other ОСИ puts", http.MethodPut, e.adminB, http.StatusNotFound},
		{"other ОСИ deletes", http.MethodDelete, e.adminB, http.StatusNotFound},
		{"other ОСИ gets", http.MethodGet, e.adminB, http.StatusNotFound},
		{"superadmin gets", http.MethodGet, super, http.StatusNotFound},
	} {
		// Knowing the version must not open the photo to anyone either.
		if r := e.raw(c.method, path, c.user, bytes.NewReader(photo), "If-None-Match", `"`+v+`"`); r.Code != c.want {
			t.Errorf("%s: %d, want %d", c.name, r.Code, c.want)
		}
	}
	if r := e.do(http.MethodGet, path, "", nil); r.Code != http.StatusUnauthorized {
		t.Errorf("signed out: %d", r.Code)
	}
	if e.photoVersion(e.adminA, e.storageA) != v {
		t.Error("a refused request changed the photo")
	}
}

func TestStoragePhotoValidation(t *testing.T) {
	e := newTestEnv(t)
	path := "/storages/" + e.storageA + "/photo"
	whole := jpegOf(t, 200, 200)
	var pngFile bytes.Buffer
	_ = png.Encode(&pngFile, image.NewRGBA(image.Rect(0, 0, 10, 10)))

	for name, c := range map[string]struct {
		body io.Reader
		want int
	}{
		"empty":              {bytes.NewReader(nil), http.StatusBadRequest},
		"html":               {bytes.NewReader([]byte("<script>alert(1)</script>")), http.StatusBadRequest},
		"png":                {&pngFile, http.StatusBadRequest},
		"cut off":            {bytes.NewReader(whole[:len(whole)/2]), http.StatusBadRequest},
		"too wide":           {bytes.NewReader(jpegOf(t, 1601, 10)), http.StatusBadRequest},
		"too tall":           {bytes.NewReader(jpegOf(t, 10, 1601)), http.StatusBadRequest},
		"over 1 MB":          {bytes.NewReader(make([]byte, 1<<20+1)), http.StatusRequestEntityTooLarge},
		"over 1 MB, chunked": {io.MultiReader(bytes.NewReader(make([]byte, 1<<20+1))), http.StatusRequestEntityTooLarge},
	} {
		// The declared type is not trusted.
		if r := e.raw(http.MethodPut, path, e.adminA, c.body, "Content-Type", "image/jpeg"); r.Code != c.want {
			t.Errorf("%s: %d %s, want %d", name, r.Code, r.Body, c.want)
		}
	}
	if e.photoVersion(e.adminA, e.storageA) != "" {
		t.Fatal("a refused file was saved")
	}
	if r := e.raw(http.MethodPut, path, e.adminA, bytes.NewReader(jpegOf(t, 1600, 1200))); r.Code != http.StatusOK {
		t.Fatalf("1600×1200: %d %s", r.Code, r.Body)
	}
}

// Whatever a client sends, location data and trailing bytes are not stored.
func TestStoragePhotoDropsMetadata(t *testing.T) {
	e := newTestEnv(t)
	plain := jpegOf(t, 20, 20)
	exif := []byte("Exif\x00\x00GPS 51.1605 71.4704")
	withExif := append([]byte{0xFF, 0xD8, 0xFF, 0xE1, 0, byte(len(exif) + 2)}, exif...)
	withExif = append(append(withExif, plain[2:]...), "<html>tail"...)

	path := "/storages/" + e.storageA + "/photo"
	if r := e.raw(http.MethodPut, path, e.adminA, bytes.NewReader(withExif)); r.Code != http.StatusOK {
		t.Fatalf("put: %d %s", r.Code, r.Body)
	}
	got := e.do(http.MethodGet, path, e.resident, nil).Body
	for _, bad := range []string{"Exif", "GPS", "<html>"} {
		if bytes.Contains(got, []byte(bad)) {
			t.Errorf("%q survived the upload", bad)
		}
	}
}
