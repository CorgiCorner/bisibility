/**
 * Shared column geometry for observed and pending audit pages. URL and HTTP bases fit the
 * narrowest card (about 270px) without a swipe; wider tables grow URL first, then Issues.
 */
export const siteAuditTableLayout = {
  url: { size: 184, minSize: 160, meta: { flex: 4 } },
  status: { size: 85, minSize: 80 },
  indexable: { size: 110, minSize: 100 },
  links: { size: 160, minSize: 150 },
  issues: { size: 350, minSize: 250, meta: { flex: 1 } },
};
