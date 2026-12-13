// When Stock should ask the Scraper add-on again whether it is ready.
// Scraper answers "not configured" (or nginx answers 502) while it is still
// starting, so a page opened early keeps probing until Scraper is there.

export const SCRAPER_PROBE_INTERVAL_MS = 30_000;

// Milliseconds until the next probe, or null when no further probe is needed.
export function scraperProbeDelay(available) {
  return available ? null : SCRAPER_PROBE_INTERVAL_MS;
}
