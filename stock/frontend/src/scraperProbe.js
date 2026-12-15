// When Stock should ask the Scraper add-on again whether it is ready.
// Scraper answers "not configured" (or nginx answers 502) while it is still
// starting, so a page opened early keeps probing until Scraper is there.
// The wait doubles after each failed probe, up to 10 minutes.

export const SCRAPER_PROBE_INTERVAL_MS = 30_000;
export const SCRAPER_PROBE_MAX_MS = 600_000;

// Milliseconds until the next probe, or null when no further probe is needed.
export function scraperProbeDelay(available, attempt = 0) {
  return available
    ? null
    : Math.min(SCRAPER_PROBE_INTERVAL_MS * 2 ** attempt, SCRAPER_PROBE_MAX_MS);
}
