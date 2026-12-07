// The browser reader's public API (docs/web.md), used the way an app uses it.
import {
  test, expect, clip, offer, tar, beforeTheRename, expectPlaying,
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

test.describe('Names', () => {
  test.fixme('Scenario: both extensions count, in any case; nothing else does', async ({ page }) => {
    const answers = await page.evaluate(async (reader) => {
      const shelf = await import(reader);
      return ['A.shelfvideo', 'B.KIDSVIDEO', 'C.kidsvideo', 'c.mp4', 'shelfvideo'].map(shelf.isContainer);
    }, READER);
    expect(answers).toEqual([true, true, true, false, false]);
  });

  test.fixme('Scenario: the title is the name without its extension', async ({ page }) => {
    const titles = await page.evaluate(async (reader) => {
      const shelf = await import(reader);
      return ['Show - S01E03.shelfvideo', 'Old.KidsVideo'].map(shelf.titleOf);
    }, READER);
    expect(titles).toEqual(['Show - S01E03', 'Old']);
  });

  test.fixme('Scenario: a picked file with another name is refused by its name', async ({ page }) => {
    await offer(page, 'video.mp4', Buffer.from('mp4'));
    expect(await refusal(page, 'fileSource', 'video.mp4'))
      .toBe("video.mp4 isn't a .shelfvideo file");
  });
});

test.describe('Header', () => {
  test.fixme('Scenario: the header gives the title and the original', async ({ page }) => {
    await offer(page, 'Test Clip.shelfvideo', await clip());
    const header = await page.evaluate(async (reader) => {
      const shelf = await import(reader);
      return shelf.readHeader(shelf.fileSource(await fileAt('Test Clip.shelfvideo')));
    }, READER);
    expect(header.title).toBe('Test Clip');
    expect(header.original).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  test.fixme('Scenario: a file made before the rename is read too', async ({ page }) => {
    await offer(page, 'Test Clip.kidsvideo', beforeTheRename(await clip()));
    const header = await page.evaluate(async (reader) => {
      const shelf = await import(reader);
      return shelf.readHeader(shelf.fileSource(await fileAt('Test Clip.kidsvideo')));
    }, READER);
    expect(header.title).toBe('Test Clip');
  });

  test.fixme('Scenario: a file that is not an archive is refused', async ({ page }) => {
    await offer(page, 'photo.shelfvideo', Buffer.alloc(2048, 'x'));
    expect(await refusal(page, 'readHeader', 'photo.shelfvideo'))
      .toBe("photo.shelfvideo isn't a readable .shelfvideo file");
  });

  test.fixme('Scenario: a file from older tools, without a header, is refused', async ({ page }) => {
    await offer(page, 'x.shelfvideo', tar([['x.mpd', '<MPD/>'], ['poster.jpg', 'p'], ['audio.mp4', 'a'], ['video.mp4', 'v']]));
    expect(await refusal(page, 'readHeader', 'x.shelfvideo'))
      .toBe('x.shelfvideo was made by an older version of the tools: prepare it again');
  });
});

test.describe('Poster', () => {
  test.fixme('Scenario: the poster comes as a data: URL of the JPEG', async ({ page }) => {
    await offer(page, 'Test Clip.shelfvideo', await clip());
    const poster = await page.evaluate(async (reader) => {
      const shelf = await import(reader);
      return shelf.readPoster(shelf.fileSource(await fileAt('Test Clip.shelfvideo')));
    }, READER);
    expect(poster).toMatch(/^data:[^,]*;base64,\/9j\//);
  });

  test.fixme('Scenario: a file with a part missing is refused, naming it', async ({ page }) => {
    const header = '{"format":2,"title":"x"}';
    await offer(page, 'x.shelfvideo', tar([['shelfvideo.json', header], ['x.mpd', '<MPD/>'], ['poster.jpg', 'p'], ['video.mp4', 'v']]));
    expect(await refusal(page, 'readPoster', 'x.shelfvideo'))
      .toBe('missing: audio.mp4');
  });

  test.fixme('Scenario: a file without a manifest is refused', async ({ page }) => {
    const header = '{"format":2,"title":"x"}';
    await offer(page, 'x.shelfvideo', tar([['shelfvideo.json', header], ['poster.jpg', 'p'], ['audio.mp4', 'a'], ['video.mp4', 'v']]));
    expect(await refusal(page, 'readPoster', 'x.shelfvideo'))
      .toBe('expected exactly one .mpd file, got 0');
  });
});

test.describe('Stored on the device', () => {
  test.fixme('Scenario: on a P3 screen, a video is stored, listed, and reports its progress to 1', async ({ page }) => {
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

  test.fixme('Scenario: a removed video is no longer listed', async ({ page }) => {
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
  test.fixme('Scenario: a stored video loads paused at 0:00, then plays', async ({ page }) => {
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

  test.fixme('Scenario: a source plays without being stored', async ({ page }) => {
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

  test.fixme('Scenario: unloading stops the video and empties it', async ({ page }) => {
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
