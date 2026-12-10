FROM golang:1.27-alpine AS builder

WORKDIR /app
COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -o /bin/fintrack-api ./cmd/api

FROM alpine:3.21
RUN apk --no-cache add ca-certificates tzdata \
    && addgroup -S fintrack \
    && adduser -S -G fintrack fintrack

WORKDIR /app
COPY --from=builder /bin/fintrack-api /app/fintrack-api

USER fintrack
EXPOSE 8080
ENTRYPOINT ["/app/fintrack-api"]
