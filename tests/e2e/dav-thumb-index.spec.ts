import { test, expect } from '@playwright/test';
import type { FileStat } from 'webdav';
import {
  DAV_READ_MAX_ACTIVE,
  DAV_READ_MAX_WAITING,
  DavReadQueueFullError,
  type DavDirectoryReader,
  lookupDavThumbInDir,
  recordDavThumbWritten,
  resetDavThumbIndexForTests,
  withDavReadSlot,
} from '../../src/lib/davThumbIndex';

// #224 (server slice of #223): opening a 590-photo album used to launch hundreds
// of blind GET /.thumbs-v2/... calls that timed out after 10 s against WebDAV
// before ever reaching sharpQueue. These tests exercise the coalesced directory
// index and bounded read semaphore directly.
test.describe('WebDAV co-located thumbnail index and read semaphore (#224)', () => {
  test.beforeEach(() => {
    resetDavThumbIndexForTests();
  });

  test('200 concurrent lookups against a missing .thumbs-v2 dir issue one PROPFIND and return miss immediately', async () => {
    let propfindCount = 0;
    const fakeClient: DavDirectoryReader = {
      async getDirectoryContents() {
        propfindCount += 1;
        await new Promise((r) => setTimeout(r, 25));
        const err = new Error('Not Found') as Error & { status?: number };
        err.status = 404;
        throw err;
      },
    };

    const dir = '/Gallery/BigAlbum/.thumbs-v2/thumbnail';
    const results = await Promise.all(
      Array.from({ length: 200 }, (_, i) =>
        lookupDavThumbInDir(fakeClient, dir, `DSC${i}.m1700000000000.webp`),
      ),
    );

    expect(propfindCount).toBe(1);
    expect(results.every((r) => r === 'miss')).toBe(true);

    // Subsequent lookups inside TTL hit the cached empty set with zero WebDAV calls.
    const next = await lookupDavThumbInDir(fakeClient, dir, 'DSC999.m1700000000000.webp');
    expect(next).toBe('miss');
    expect(propfindCount).toBe(1);

    // Writing a thumbnail updates the cached index so the next read sees hit.
    recordDavThumbWritten(dir, 'DSC999.m1700000000000.webp');
    const afterWrite = await lookupDavThumbInDir(fakeClient, dir, 'DSC999.m1700000000000.webp');
    expect(afterWrite).toBe('hit');
    expect(propfindCount).toBe(1);
  });

  test('distinguishes existing and missing files from one coalesced PROPFIND', async () => {
    let propfindCount = 0;
    const fakeClient: DavDirectoryReader = {
      async getDirectoryContents() {
        propfindCount += 1;
        return [
          {
            filename: '/Gallery/Album/.thumbs-v2/thumbnail/DSC001.m123.webp',
            basename: 'DSC001.m123.webp',
            lastmod: '',
            size: 1234,
            type: 'file',
          } as FileStat,
        ];
      },
    };

    const dir = '/Gallery/Album/.thumbs-v2/thumbnail';
    const [present, absent] = await Promise.all([
      lookupDavThumbInDir(fakeClient, dir, 'DSC001.m123.webp'),
      lookupDavThumbInDir(fakeClient, dir, 'DSC002.m123.webp'),
    ]);

    expect(propfindCount).toBe(1);
    expect(present).toBe('hit');
    expect(absent).toBe('miss');
  });

  test('transient non-404 error backs off and returns error across concurrent callers with one PROPFIND', async () => {
    let propfindCount = 0;
    const fakeClient: DavDirectoryReader = {
      async getDirectoryContents() {
        propfindCount += 1;
        await new Promise((r) => setTimeout(r, 20));
        const err = new Error('Upstream 502') as Error & { status?: number };
        err.status = 502;
        throw err;
      },
    };

    const dir = '/Gallery/FlakyAlbum/.thumbs-v2/thumbnail';
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        lookupDavThumbInDir(fakeClient, dir, `DSC${i}.m123.webp`),
      ),
    );

    expect(propfindCount).toBe(1);
    expect(results.every((r) => r === 'error')).toBe(true);

    // Subsequent call within backoff window returns error without hitting WebDAV.
    const next = await lookupDavThumbInDir(fakeClient, dir, 'DSC99.m123.webp');
    expect(next).toBe('error');
    expect(propfindCount).toBe(1);
  });

  test('withDavReadSlot caps active concurrency and rejects overflow fast with DavReadQueueFullError', async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    let completed = 0;
    let rejected = 0;

    const total = DAV_READ_MAX_ACTIVE + DAV_READ_MAX_WAITING + 10;
    await Promise.all(
      Array.from({ length: total }, () =>
        withDavReadSlot(async () => {
          inFlight += 1;
          maxInFlight = Math.max(maxInFlight, inFlight);
          await new Promise((r) => setTimeout(r, 15));
          inFlight -= 1;
          completed += 1;
        }).catch((err) => {
          if (err instanceof DavReadQueueFullError) {
            rejected += 1;
            return;
          }
          throw err;
        }),
      ),
    );

    expect(maxInFlight).toBe(DAV_READ_MAX_ACTIVE);
    expect(completed).toBe(DAV_READ_MAX_ACTIVE + DAV_READ_MAX_WAITING);
    expect(rejected).toBe(10);
  });
});
