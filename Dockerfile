# Prepare videos on any machine with Docker: see README.md.
FROM mwader/static-ffmpeg:9.1-1@sha256:52d9dd0ea1d6521e6205634f27bb187860b1c5a4bb8f7f1279aded27184ae138 AS ffmpeg

FROM alpine:3.25@sha256:deacde40308b959536d03736c06b3d40e090189155a25fe244ec5c606cf9dc2e AS packager
RUN apk add --no-cache bash curl
COPY tools/get-packager.sh /tools/
RUN /tools/get-packager.sh

FROM golang:1.27.5-alpine@sha256:8a75a689dd0c842764e6df05ff6d8a06fd2c2824f3668352f747bef28e6b39fa AS shelfvideo
COPY go.mod main.go prepare.go shelf.go /src/
COPY web/format.json /src/web/
RUN cd /src && CGO_ENABLED=0 go build -trimpath -ldflags='-s -w' -o /shelfvideo .

FROM alpine:3.25@sha256:deacde40308b959536d03736c06b3d40e090189155a25fe244ec5c606cf9dc2e
RUN apk upgrade --no-cache && apk add --no-cache bash perl tar
COPY --from=ffmpeg /ffmpeg /ffprobe /usr/local/bin/
COPY tools/run_prepare.sh tools/get-packager.sh /tools/
COPY --from=packager /tools/bin/packager /tools/bin/packager
COPY --from=shelfvideo /shelfvideo /tools/bin/shelfvideo
ENV SHELF=/out
ENTRYPOINT ["/tools/run_prepare.sh"]
