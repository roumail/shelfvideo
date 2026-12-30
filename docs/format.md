# The container format

One prepared video is one file: a plain, uncompressed ustar archive of

1. the header, a small JSON file, always first:
   `{"format":2,"title":"Robot Picnic 2","source":"sha256:…"}`. `source` is the
   original's fingerprint, set by `prepare`; files packed by hand have none.
2. `<Title>.mpd`, the DASH manifest;
3. `poster.jpg`, `audio.mp4` and `video.mp4`.

Players read the parts straight out of the archive. A file without a header is
from older tools and is refused; prepare it again.

## format.json

[`web/format.json`](../web/format.json) is the only place that names the format.
The Go tool embeds it, and the browser reader (`web/shelfvideo.js`) fetches it.

- `format`: the number in the header that readers accept.
- `extensions`: file extensions that count as a container.
- `headers`: names the header may have.

The first extension and the first header are what `prepare` and `pack` write.
The others are only read: `.kidsvideo` files with a `kidsvideo.json` header,
from before the rename, keep working without being prepared again. Dropping
them is a change to this file alone.
