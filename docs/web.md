# The browser reader

`web/` is what an app vendors: copy it, exactly as it is at a release tag, to
`app/vendor/shelfvideo-<version>/`, and import `shelfvideo.js` from there. The
reader loads the Shaka Player next to it and `format.json` itself; the app never
uses Shaka. It works on any browser the apps support: nothing in it needs a
newer iOS than they do.

```js
import * as shelf from './vendor/shelfvideo-1.1.0/shelfvideo.js';
```

A **source** is `{ name, size, read(start, end) }`, where `read` resolves to an
`ArrayBuffer` of the bytes from `start` up to, not including, `end`.
`fileSource` makes one from a picked `File`; an app makes its own for anywhere
else (for example ranges of a file in Google Drive).

| Export | What it does |
|---|---|
| `isContainer(name)` | Whether a file name is a container (`format.json`'s extensions, any case). |
| `titleOf(name)` | The name without its container extension. |
| `requireContainer(name)` | Throws `<name> isn't a .shelfvideo file` unless `isContainer(name)`. |
| `fileSource(file)` | A source for a picked `File`, after `requireContainer`. |
| `readHeader(source)` | `{ title, original }` from the header alone (`original`: the original's fingerprint, absent in files packed by hand). |
| `readPoster(source)` | The poster as a `data:` URL. Checks the parts are all there; reads their headers and the poster, never the audio or video. |
| `store(source, appMetadata, onProgress)` | Stores the video on this device for playing offline, reporting progress from 0 to 1. Resolves to `{ offlineUri, size, appMetadata }`; leaves nothing behind when it fails. |
| `listStored()` | The stored videos that can be played, as `store` returned them. |
| `removeStored(offlineUri)` | Deletes a stored video. |
| `attach(video)` | A player on that `<video>`: `{ load(what), unload() }`. `load` takes an `offlineUri` (stored) or a source (streamed, read as it plays) and leaves the video paused at 0:00. It never starts playing: the app calls `video.play()`. `unload` stops and empties it. |

## What it refuses

The messages name the extension that `prepare` writes (`.shelfvideo`):

| When | Message |
|---|---|
| a name without a container extension | `<name> isn't a .shelfvideo file` |
| a file that isn't an archive | `<name> isn't a readable .shelfvideo file` |
| a file from older tools, without a header | `<name> was made by an older version of the tools: prepare it again` |
| not exactly one manifest | `expected exactly one .mpd file, got <n>` |
| a part missing | `missing: <parts>`, for example `missing: audio.mp4` |
| nothing playable could be stored | `"<title>" can't be played on this device (no playable tracks).` |
