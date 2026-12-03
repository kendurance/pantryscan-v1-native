/**
 * Where react-native-executorch 0.11 caches a downloaded file, relative to its
 * cache folder: `<djb2 hash of the URL>_<file name>`. Mirrors the library's
 * private `cachePathFor` (src/fetcher/fetcher.ts), because 0.11 has no public
 * way to ask whether a model is on disk. Re-check this against the library
 * whenever it is upgraded; the tests pin it to real file names.
 */
export function cachedFileName(url: string): string {
  const withoutQuery = url.split("?")[0];
  const basename = withoutQuery.split("/").pop() || "model";
  return `${djb2(withoutQuery)}_${basename}`;
}

/** The library's cheap string hash, as an unsigned 32-bit number. */
function djb2(text: string): number {
  let hash = 5381;
  for (let i = 0; i < text.length; i++) {
    hash = (((hash << 5) + hash) ^ text.charCodeAt(i)) >>> 0;
  }
  return hash;
}
