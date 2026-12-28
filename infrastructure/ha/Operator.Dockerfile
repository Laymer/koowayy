# Linux amd64 only. Retire this local #97 backport once a fixed upstream
# release passes the operator and instance-manager scans and failover drills.
FROM golang:1.27.5-alpine@sha256:8a75a689dd0c842764e6df05ff6d8a06fd2c2824f3668352f747bef28e6b39fa AS build
ENV CGO_ENABLED=0 GOMAXPROCS=4 GOFLAGS=-p=4 GOTOOLCHAIN=local
WORKDIR /src
ADD --checksum=sha256:5fa239050608d264ebbb85f86ae2887523122a2b06b146d75fdf294b3cc2a09d https://codeload.github.com/cloudnative-pg/cloudnative-pg/tar.gz/refs/tags/v1.31.0 /tmp/source.tar.gz
RUN tar xzf /tmp/source.tar.gz --strip-components=1

# Backport x/net and only the transitive version bumps required by its
# module graph. Pin module and go.mod hashes from sum.golang.org.
RUN set -eu; \
    go mod edit -require=golang.org/x/net@v0.65.0 -require=golang.org/x/text@v0.45.0 \
        -require=golang.org/x/tools@v0.53.0 -require=golang.org/x/mod@v0.43.0; \
    sed -i \
        -e 's|^golang.org/x/net v0.63.0 h1:.*|golang.org/x/net v0.65.0 h1:NiZK95UyWpPSIeZVsl5H2z+a8qIkbdgqW0FklA2Bpmw=|' \
        -e 's|^golang.org/x/net v0.63.0/go.mod .*|golang.org/x/net v0.65.0/go.mod h1:ZX1VKpGHFtZWlJzoohc4zR6CQMLvEsAdDFWxAOLWRwQ=|' \
        -e 's|^golang.org/x/text v0.44.0 h1:.*|golang.org/x/text v0.45.0 h1:cld7bVBlRl50y3P0xk8sJHwwJGrV9w1Nl2dBJV9SHvs=|' \
        -e 's|^golang.org/x/text v0.44.0/go.mod .*|golang.org/x/text v0.45.0/go.mod h1:HyjXI45nxFL2/k49Jgo8aVuS9htpab6JRFtRaNntmaU=|' \
        -e 's|^golang.org/x/tools v0.52.0 h1:.*|golang.org/x/tools v0.53.0 h1:T3bIVp3zjHG9/aEiFk6BXxFh5/Vcbk7JA5hRq1cG8IU=|' \
        -e 's|^golang.org/x/tools v0.52.0/go.mod .*|golang.org/x/tools v0.53.0/go.mod h1:vg+Vrb7y5mTTtxZLTdbTK8G745wcaLcsCtgCWgQONCI=|' \
        -e 's|^golang.org/x/mod v0.42.0 h1:.*|golang.org/x/mod v0.43.0 h1:MFuq5J6s35W9D3IjkwyWc9vHh0nENOrt5K8Iof4ofmg=|' \
        -e 's|^golang.org/x/mod v0.42.0/go.mod .*|golang.org/x/mod v0.43.0/go.mod h1:4ec1JnuyBz5+FIVhg86UsA39YG8BpnrZdJYSNHmGzHY=|' go.sum; \
    sha256sum go.mod go.sum > /tmp/inputs; \
    go mod download; \
    go mod verify; \
    sha256sum -c /tmp/inputs

# Match the upstream manager entry point, layout and non-root runtime.
RUN --network=none set -eu; \
    test "$(go env GOOS)/$(go env GOARCH)" = linux/amd64; \
    pkg=github.com/cloudnative-pg/cloudnative-pg/pkg/versions; \
    go build -mod=readonly -trimpath -buildvcs=false \
        -ldflags "-s -w -X $pkg.buildVersion=1.31.0+koowayy.1 -X $pkg.buildCommit=54fbfc4b2140883a972342df6242966cdf62049e -X $pkg.buildDate=2026-12-10" \
        -o /stage/operator/manager_amd64 cmd/manager/main.go; \
    go version -m /stage/operator/manager_amd64 | grep -F 'golang.org/x/net' | grep -F 'v0.65.0'; \
    ln -s operator/manager_amd64 /stage/manager; \
    cp -R licenses /stage/licenses; \
    cp LICENSE /stage/licenses/; \
    echo 'Local CloudNativePG 1.31.0 rebuild with x/net 0.65.0, x/text 0.45.0, x/tools 0.53.0 and x/mod 0.43.0.' > /stage/licenses/KOOWAYY-CHANGES

# SOURCE_DATE_EPOCH covers image metadata. Pin the copied file and symlink
# timestamps as well, including on builders using the classic image store.
ARG SOURCE_DATE_EPOCH
RUN --network=none mv /stage /normalized && \
    find /normalized -exec touch -h -d "@$SOURCE_DATE_EPOCH" {} +

FROM gcr.io/distroless/static-debian13:nonroot@sha256:8ce6dd87e9823c5b48dcfb2c8604714ccb351ce59607327bcc4957448da279b5
LABEL org.opencontainers.image.source="https://github.com/cloudnative-pg/cloudnative-pg" \
      org.opencontainers.image.revision="54fbfc4b2140883a972342df6242966cdf62049e" \
      org.opencontainers.image.version="1.31.0+koowayy.1" \
      org.opencontainers.image.licenses="Apache-2.0"
WORKDIR /
COPY --from=build --chown=65532:65532 /normalized/ /
USER 65532:65532
ENTRYPOINT ["/manager"]
