// The browser reader's public API (docs/web.md), used the way an app uses it.
import {
  test, expect, clip, offer, tar, beforeTheRename, expectPlaying, countReads,
} from './support.js';

const READER = '/web/shelfvideo.js';
// The message a call throws: shelf.fileSource(file), or shelf[method](shelf.fileSource(file)).
const refusal = (page, method, name) => page.evaluate(async ([reader, m, n]) => {
  const shelf = await import(reader);
  try {
    const source = shelf.fileSource(await fileAt(n));
    if (m !== 'fileSource') await shelf[m](source);
    return 'no error';
  } catch (e) {
    return e.message;
  }
}, [READER, method, name]);

test.describe('Loading the reader', () => {
  test('Scenario: the reader asks for format.json and the Shaka Player at the same time', async ({ page }) => {
    let answerFormat;
    await page.route('**/web/format.json', (route) => { answerFormat = () => route.continue(); });
    const shaka = page.waitForRequest('**/web/shaka-player-*.js');
    const loading = page.evaluate((reader) => import(reader).then(() => 'loaded'), READER);
    await test.step('When the reader is imported and format.json has not come yet', async () => {
      await expect.poll(() => typeof answerFormat).toBe('function');
    });
    await test.step('Then the Shaka Player is already asked for, and the reader loads once format.json comes', async () => {
      await shaka;
      answerFormat();
      expect(await loading).toBe('loaded');
    });
  });
});

test.describe('Names', () => {
  test('Scenario: both extensions count, in any case; nothing else does', async ({ page }) => {
    const answers = await page.evaluate(async (reader) => {
      const shelf = await import(reader);
      return ['A.shelfvideo', 'B.KIDSVIDEO', 'C.kidsvideo', 'c.mp4', 'shelfvideo'].map(shelf.isContainer);
    }, READER);
    expect(answers).toEqual([true, true, true, false, false]);
  });

  test('Scenario: the title is the name without its extension', async ({ page }) => {
    const titles = await page.evaluate(async (reader) => {
      const shelf = await import(reader);
      return ['Show - S01E03.shelfvideo', 'Old.KidsVideo'].map(shelf.titleOf);
    }, READER);
    expect(titles).toEqual(['Show - S01E03', 'Old']);
  });

  test('Scenario: a picked file with another name is refused by its name', async ({ page }) => {
    await offer(page, 'video.mp4', Buffer.from('mp4'));
    expect(await refusal(page, 'fileSource', 'video.mp4'))
      .toBe("video.mp4 isn't a .shelfvideo file");
  });
});

test.describe('Header', () => {
  test('Scenario: the header gives the title and the original', async ({ page }) => {
    await offer(page, 'Test Clip.shelfvideo', await clip());
    const header = await page.evaluate(async (reader) => {
      const shelf = await import(reader);
      return shelf.readHeader(shelf.fileSource(await fileAt('Test Clip.shelfvideo')));
    }, READER);
    expect(header.title).toBe('Test Clip');
    expect(header.original).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  test('Scenario: a file made before the rename is read too', async ({ page }) => {
    await offer(page, 'Test Clip.kidsvideo', beforeTheRename(await clip()));
    const header = await page.evaluate(async (reader) => {
      const shelf = await import(reader);
      return shelf.readHeader(shelf.fileSource(await fileAt('Test Clip.kidsvideo')));
    }, READER);
    expect(header.title).toBe('Test Clip');
  });

  test('Scenario: the header read before loading the same source is not read again', async ({ page }) => {
    await offer(page, 'Test Clip.shelfvideo', await clip());
    await countReads(page);
    const headerReads = await page.evaluate(async (reader) => {
      const shelf = await import(reader);
      const source = counting(shelf.fileSource(await fileAt('Test Clip.shelfvideo')));
      await shelf.readHeader(source);
      await shelf.attach(document.getElementById('video')).load(source);
      return window.reads.filter(([start]) => start === 0).length;
    }, READER);
    expect(headerReads).toBe(1);
  });

  test('Scenario: the start of a file is read in one go: its header, manifest, poster and the first parts\' headers', async ({ page }) => {
    const header = '{"format":2,"title":"x"}';
    const big = 'a'.repeat(100_000); // the audio part ends past the first read
    await offer(page, 'x.shelfvideo', tar([['shelfvideo.json', header], ['x.mpd', '<MPD/>'], ['poster.jpg', 'p'], ['audio.mp4', big], ['video.mp4', 'v']]));
    await countReads(page);
    const reads = await page.evaluate(async (reader) => {
      const shelf = await import(reader);
      await shelf.readPoster(counting(shelf.fileSource(await fileAt('x.shelfvideo'))));
      return window.reads;
    }, READER);
    // One read for the start; past it, the video's header and the end of the archive.
    expect(reads[0]).toEqual([0, 65536]);
    expect(reads.filter(([start]) => start < 65536)).toHaveLength(1);
    expect(reads).toHaveLength(3);
  });

  test('Scenario: a file that is not an archive is refused', async ({ page }) => {
    await offer(page, 'photo.shelfvideo', Buffer.alloc(2048, 'x'));
    expect(await refusal(page, 'readHeader', 'photo.shelfvideo'))
      .toBe("photo.shelfvideo isn't a readable .shelfvideo file");
  });

  test('Scenario: a file from older tools, without a header, is refused', async ({ page }) => {
    await offer(page, 'x.shelfvideo', tar([['x.mpd', '<MPD/>'], ['poster.jpg', 'p'], ['audio.mp4', 'a'], ['video.mp4', 'v']]));
    expect(await refusal(page, 'readHeader', 'x.shelfvideo'))
      .toBe('x.shelfvideo was made by an older version of the tools: prepare it again');
  });
});

test.describe('Poster', () => {
  test('Scenario: the poster comes as a data: URL of the JPEG', async ({ page }) => {
    await offer(page, 'Test Clip.shelfvideo', await clip());
    const poster = await page.evaluate(async (reader) => {
      const shelf = await import(reader);
      return shelf.readPoster(shelf.fileSource(await fileAt('Test Clip.shelfvideo')));
    }, READER);
    expect(poster).toMatch(/^data:[^,]*;base64,\/9j\//);
  });

  test('Scenario: a file with a part missing is refused, naming it', async ({ page }) => {
    const header = '{"format":2,"title":"x"}';
    await offer(page, 'x.shelfvideo', tar([['shelfvideo.json', header], ['x.mpd', '<MPD/>'], ['poster.jpg', 'p'], ['video.mp4', 'v']]));
    expect(await refusal(page, 'readPoster', 'x.shelfvideo'))
      .toBe('missing: audio.mp4');
  });

  test('Scenario: a file without a manifest is refused', async ({ page }) => {
    const header = '{"format":2,"title":"x"}';
    await offer(page, 'x.shelfvideo', tar([['shelfvideo.json', header], ['poster.jpg', 'p'], ['audio.mp4', 'a'], ['video.mp4', 'v']]));
    expect(await refusal(page, 'readPoster', 'x.shelfvideo'))
      .toBe('expected exactly one .mpd file, got 0');
  });
});

test.describe('Stored on the device', () => {
  test('Scenario: on a P3 screen, a video is stored, listed, and reports its progress to 1', async ({ page }) => {
    await offer(page, 'Test Clip.shelfvideo', await clip());
    const { stored, listed, lastProgress } = await page.evaluate(async (reader) => {
      const shelf = await import(reader);
      let progress = 0;
      const entry = await shelf.store(shelf.fileSource(await fileAt('Test Clip.shelfvideo')), { title: 'Test Clip' }, (p) => { progress = p; });
      return { stored: entry, listed: await shelf.listStored(), lastProgress: progress };
    }, READER);
    expect(stored.appMetadata).toEqual({ title: 'Test Clip' });
    expect(stored.size).toBeGreaterThan(0);
    expect(listed.map((v) => v.offlineUri)).toEqual([stored.offlineUri]);
    expect(lastProgress).toBe(1);
  });

  test('Scenario: a removed video is no longer listed', async ({ page }) => {
    await offer(page, 'Test Clip.shelfvideo', await clip());
    const listed = await page.evaluate(async (reader) => {
      const shelf = await import(reader);
      const { offlineUri } = await shelf.store(shelf.fileSource(await fileAt('Test Clip.shelfvideo')), { title: 'Test Clip' });
      await shelf.removeStored(offlineUri);
      return shelf.listStored();
    }, READER);
    expect(listed).toEqual([]);
  });
});

test.describe('Playing', () => {
  test('Scenario: a stored video loads paused at 0:00, then plays', async ({ page }) => {
    await offer(page, 'Test Clip.shelfvideo', await clip());
    const loaded = await page.evaluate(async (reader) => {
      const shelf = await import(reader);
      const { offlineUri } = await shelf.store(shelf.fileSource(await fileAt('Test Clip.shelfvideo')), { title: 'Test Clip' });
      const video = document.getElementById('video');
      await shelf.attach(video).load(offlineUri);
      return { paused: video.paused, at: video.currentTime };
    }, READER);
    expect(loaded).toEqual({ paused: true, at: 0 });
    await page.evaluate(() => document.getElementById('video').play());
    await expectPlaying(page);
  });

  test('Scenario: a source plays without being stored', async ({ page }) => {
    await offer(page, 'Test Clip.shelfvideo', await clip());
    const loaded = await page.evaluate(async (reader) => {
      const shelf = await import(reader);
      const video = document.getElementById('video');
      await shelf.attach(video).load(shelf.fileSource(await fileAt('Test Clip.shelfvideo')));
      return { paused: video.paused, at: video.currentTime, stored: (await shelf.listStored()).length };
    }, READER);
    expect(loaded).toEqual({ paused: true, at: 0, stored: 0 });
    await page.evaluate(() => document.getElementById('video').play());
    await expectPlaying(page);
  });

  test('Scenario: unloading stops the video and empties it', async ({ page }) => {
    await offer(page, 'Test Clip.shelfvideo', await clip());
    await page.evaluate(async (reader) => {
      const shelf = await import(reader);
      const video = document.getElementById('video');
      window.player = shelf.attach(video);
      await window.player.load(shelf.fileSource(await fileAt('Test Clip.shelfvideo')));
      await video.play();
    }, READER);
    await expectPlaying(page);
    const after = await page.evaluate(async () => {
      await window.player.unload();
      const video = document.getElementById('video');
      return { paused: video.paused, readyState: video.readyState };
    });
    expect(after).toEqual({ paused: true, readyState: 0 });
  });
});

test.describe('Getting a video ready ahead of time', () => {
  test('Scenario: a prepared source loads paused at 0:00 without reading anything more, then plays', async ({ page }) => {
    await offer(page, 'Test Clip.shelfvideo', await clip());
    await countReads(page);
    const loaded = await page.evaluate(async (reader) => {
      const shelf = await import(reader);
      const video = document.getElementById('video');
      const player = shelf.attach(video);
      const next = player.prepare(counting(shelf.fileSource(await fileAt('Test Clip.shelfvideo'))));
      await next.ready;
      const prepared = window.reads.length;
      const untouched = video.readyState === 0 && !video.src;
      window.reads = [];
      await player.load(next);
      return {
        untouched, prepared, paused: video.paused, at: video.currentTime, readByLoad: window.reads,
      };
    }, READER);
    expect(loaded).toEqual({ untouched: true, prepared: expect.any(Number), paused: true, at: 0, readByLoad: [] });
    expect(loaded.prepared).toBeGreaterThan(0);
    await page.evaluate(() => document.getElementById('video').play());
    await expectPlaying(page);
  });

  test('Scenario: preparing the next video while one plays leaves it playing', async ({ page }) => {
    await offer(page, 'Test Clip.shelfvideo', await clip());
    await offer(page, 'Next Clip.shelfvideo', await clip());
    await test.step('Given a video is playing', async () => {
      await page.evaluate(async (reader) => {
        const shelf = await import(reader);
        const video = document.getElementById('video');
        window.player = shelf.attach(video);
        await window.player.load(shelf.fileSource(await fileAt('Test Clip.shelfvideo')));
        video.loop = true;
        await video.play();
      }, READER);
      await expectPlaying(page);
    });
    await test.step('When the next one is prepared', async () => {
      await page.evaluate(async (reader) => {
        const shelf = await import(reader);
        window.src = document.getElementById('video').src;
        window.next = window.player.prepare(shelf.fileSource(await fileAt('Next Clip.shelfvideo')));
        await window.next.ready;
      }, READER);
    });
    await test.step('Then the first keeps playing, and the next one loads paused at 0:00 and plays', async () => {
      await expectPlaying(page);
      expect(await page.evaluate(() => document.getElementById('video').src === window.src)).toBe(true);
      const loaded = await page.evaluate(async () => {
        const video = document.getElementById('video');
        await window.player.load(window.next);
        return { paused: video.paused, at: video.currentTime };
      });
      expect(loaded).toEqual({ paused: true, at: 0 });
      await page.evaluate(() => document.getElementById('video').play());
      await expectPlaying(page);
    });
  });

  test('Scenario: a stored video can be prepared too, and loads', async ({ page }) => {
    await offer(page, 'Test Clip.shelfvideo', await clip());
    const loaded = await page.evaluate(async (reader) => {
      const shelf = await import(reader);
      const { offlineUri } = await shelf.store(shelf.fileSource(await fileAt('Test Clip.shelfvideo')), { title: 'Test Clip' });
      const video = document.getElementById('video');
      const player = shelf.attach(video);
      const next = player.prepare(offlineUri);
      await next.ready;
      await player.load(next);
      return { paused: video.paused, at: video.currentTime };
    }, READER);
    expect(loaded).toEqual({ paused: true, at: 0 });
    await page.evaluate(() => document.getElementById('video').play());
    await expectPlaying(page);
  });

  test('Scenario: what goes wrong while preparing is thrown by load, not by prepare', async ({ page }) => {
    const header = '{"format":2,"title":"x"}';
    await offer(page, 'x.shelfvideo', tar([['shelfvideo.json', header], ['x.mpd', '<MPD/>'], ['poster.jpg', 'p'], ['video.mp4', 'v']]));
    const outcome = await page.evaluate(async (reader) => {
      const shelf = await import(reader);
      const player = shelf.attach(document.getElementById('video'));
      const next = player.prepare(shelf.fileSource(await fileAt('x.shelfvideo')));
      await next.ready;
      try {
        await player.load(next);
        return 'loaded';
      } catch (e) {
        return e.message;
      }
    }, READER);
    expect(outcome).toBe('missing: audio.mp4');
  });

  test('Scenario: preparing another video releases the first, which can no longer be loaded', async ({ page }) => {
    await offer(page, 'Test Clip.shelfvideo', await clip());
    await offer(page, 'Next Clip.shelfvideo', await clip());
    const outcome = await page.evaluate(async (reader) => {
      const shelf = await import(reader);
      const player = shelf.attach(document.getElementById('video'));
      const first = player.prepare(shelf.fileSource(await fileAt('Test Clip.shelfvideo')));
      player.prepare(shelf.fileSource(await fileAt('Next Clip.shelfvideo')));
      await first.ready;
      try {
        await player.load(first);
        return 'loaded';
      } catch (e) {
        return e.message;
      }
    }, READER);
    expect(outcome).toBe('Test Clip.shelfvideo was released: prepare it again');
  });

  test('Scenario: a prepared video that is released leaves nothing stored', async ({ page }) => {
    await offer(page, 'Test Clip.shelfvideo', await clip());
    const left = await page.evaluate(async (reader) => {
      const shelf = await import(reader);
      const player = shelf.attach(document.getElementById('video'));
      const next = player.prepare(shelf.fileSource(await fileAt('Test Clip.shelfvideo')));
      await next.ready;
      await next.release();
      return { caches: await caches.keys(), databases: (await indexedDB.databases()).map((d) => d.name) };
    }, READER);
    expect(left).toEqual({ caches: [], databases: [] });
  });
});
