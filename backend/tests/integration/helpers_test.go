package integration

import (
	"encoding/json"
	"testing"
)

// jsonField reads a nested string field (e.g. jsonField(t, body, "period", "id")) from a JSON body.
func jsonField(t *testing.T, body []byte, path ...string) string {
	t.Helper()
	var cur any
	if err := json.Unmarshal(body, &cur); err != nil {
		t.Fatalf("decode json: %v", err)
	}
	for _, key := range path {
		m, ok := cur.(map[string]any)
		if !ok {
			t.Fatalf("path %v: expected object before %q", path, key)
		}
		cur = m[key]
	}
	s, ok := cur.(string)
	if !ok {
		t.Fatalf("path %v: expected string, got %T", path, cur)
	}
	return s
}
