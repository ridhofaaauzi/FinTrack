package httpx

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
)

var ErrTrailingJSON = errors.New("request body must contain a single JSON object")

// DecodeStrictJSON decodes a single JSON object while rejecting unknown fields and trailing data.
func DecodeStrictJSON(r *http.Request, dst any) error {
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		return err
	}
	if err := dec.Decode(&struct{}{}); !errors.Is(err, io.EOF) {
		return ErrTrailingJSON
	}
	return nil
}
