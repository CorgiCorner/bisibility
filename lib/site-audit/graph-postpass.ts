import "server-only";

import type { Prisma } from "@/lib/generated/prisma/client";

const GRAPH_DERIVED_CODES = [
  "broken_internal_link",
  "orphan_page",
  "canonical_orphan",
  "redirected_orphan",
  "duplicate_title",
  "duplicate_description",
  "hreflang_incomplete",
] as const;

/**
 * Runs graph and duplicate SQL passes over persisted `site_audit_pages` inside
 * the `saveSiteAuditSummary` transaction ($0 external cost).
 */
export async function runSiteAuditGraphPostPass(
  tx: Prisma.TransactionClient,
  run: { id: string; target: string; pagesCrawled: number },
) {
  // 1. Broken internal links (across up to 100 internal links stored per page).
  await tx.$executeRaw`
    WITH latest AS MATERIALIZED (
      SELECT DISTINCT ON (observed.url) observed.url, (facts->>'status')::integer AS status
      FROM site_audit_pages
      CROSS JOIN LATERAL (VALUES (facts->>'url'), (facts->>'finalUrl')) AS observed(url)
      WHERE "runId" = ${run.id} AND facts->>'status' IS NOT NULL
      ORDER BY observed.url, ordinal DESC
    ), broken AS (
      SELECT p.id, COUNT(DISTINCT link.url)::integer AS count
      FROM site_audit_pages p
      CROSS JOIN LATERAL jsonb_array_elements_text(p.facts->'internalLinks') AS link(url)
      JOIN latest f ON f.url = link.url AND f.status >= 400 AND f.status <> 429
      WHERE p."runId" = ${run.id} GROUP BY p.id
    ), revised AS (
      SELECT p.id, COALESCE(broken.count, 0) AS count
      FROM site_audit_pages p LEFT JOIN broken ON p.id = broken.id
      WHERE p."runId" = ${run.id}
        AND (broken.id IS NOT NULL OR p.facts->'issues' @> '[{"code":"broken_internal_link"}]')
    )
    UPDATE site_audit_pages p SET facts = jsonb_set(p.facts, '{issues}',
      (SELECT COALESCE(jsonb_agg(issue), '[]'::jsonb) FROM (
        SELECT issue FROM jsonb_array_elements(p.facts->'issues') AS issue
        WHERE issue->>'code' <> 'broken_internal_link' LIMIT 28
      ) existing) || CASE WHEN revised.count = 0 THEN '[]'::jsonb ELSE jsonb_build_array(jsonb_build_object(
        'code', 'broken_internal_link', 'severity', 'warning',
        'message', revised.count || ' sampled internal links returned HTTP errors.')) END)
    FROM revised WHERE p.id = revised.id`;

  if (run.pagesCrawled < 2) return;

  // 2. Site-wide graph & uniqueness checks when >= 2 pages were crawled.
  await tx.$executeRaw`
    WITH pages AS MATERIALIZED (
      SELECT p.id, p.ordinal,
        p.facts->>'url' AS url,
        p.facts->>'finalUrl' AS final_url,
        (p.facts->>'status')::integer AS status,
        COALESCE((p.facts->>'redirectHops')::integer, 0) AS redirect_hops,
        NULLIF(BTRIM(LOWER(p.facts->>'title')), '') AS norm_title,
        NULLIF(BTRIM(LOWER(p.facts->>'description')), '') AS norm_desc,
        NULLIF(BTRIM(p.facts->>'canonical'), '') AS canonical_raw,
        (p.facts->>'indexable') = 'true' AS indexable,
        p.facts->'hreflangs' AS hreflangs
      FROM site_audit_pages p WHERE p."runId" = ${run.id}
    ), inbound AS MATERIALIZED (
      SELECT DISTINCT RTRIM(link.url, '/') AS norm_url
      FROM site_audit_pages src
      CROSS JOIN LATERAL jsonb_array_elements_text(src.facts->'internalLinks') AS link(url)
      WHERE src."runId" = ${run.id}
    ), all_crawled AS MATERIALIZED (
      SELECT DISTINCT RTRIM(u, '/') AS norm_url FROM pages
      CROSS JOIN LATERAL (VALUES (url), (final_url)) AS v(u) WHERE u IS NOT NULL
    ), dup_titles AS MATERIALIZED (
      SELECT norm_title FROM pages WHERE indexable AND norm_title IS NOT NULL GROUP BY norm_title HAVING COUNT(*) > 1
    ), dup_descs AS MATERIALIZED (
      SELECT norm_desc FROM pages WHERE indexable AND norm_desc IS NOT NULL GROUP BY norm_desc HAVING COUNT(*) > 1
    ), flags AS (
      SELECT p.id,
        (p.ordinal > 1 AND RTRIM(p.url, '/') <> RTRIM(${run.target}, '/')
          AND RTRIM(p.final_url, '/') <> RTRIM(${run.target}, '/')
          AND p.status BETWEEN 200 AND 299 AND p.redirect_hops = 0
          AND NOT EXISTS (SELECT 1 FROM inbound i WHERE i.norm_url IN (RTRIM(p.url, '/'), RTRIM(p.final_url, '/')))) AS is_orphan,
        (p.ordinal > 1 AND RTRIM(p.url, '/') <> RTRIM(${run.target}, '/')
          AND RTRIM(p.final_url, '/') <> RTRIM(${run.target}, '/')
          AND p.status BETWEEN 200 AND 299 AND p.canonical_raw IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM inbound i WHERE i.norm_url = RTRIM(p.canonical_raw, '/'))) AS is_canonical_orphan,
        (p.ordinal > 1 AND RTRIM(p.url, '/') <> RTRIM(${run.target}, '/')
          AND RTRIM(p.final_url, '/') <> RTRIM(${run.target}, '/')
          AND p.redirect_hops > 0
          AND NOT EXISTS (SELECT 1 FROM inbound i WHERE i.norm_url IN (RTRIM(p.url, '/'), RTRIM(p.final_url, '/')))) AS is_redirected_orphan,
        (p.norm_title IS NOT NULL AND EXISTS (SELECT 1 FROM dup_titles dt WHERE dt.norm_title = p.norm_title)) AS is_dup_title,
        (p.norm_desc IS NOT NULL AND EXISTS (SELECT 1 FROM dup_descs dd WHERE dd.norm_desc = p.norm_desc)) AS is_dup_desc,
        (p.hreflangs IS NOT NULL AND jsonb_array_length(p.hreflangs) > 0 AND EXISTS (
          SELECT 1 FROM jsonb_array_elements(p.hreflangs) hl
          WHERE split_part(hl->>'url', '/', 3) = split_part(${run.target}, '/', 3)
            AND NOT EXISTS (
              SELECT 1 FROM all_crawled ac WHERE ac.norm_url = RTRIM(hl->>'url', '/')
            )
        )) AS is_hreflang_incomplete
      FROM pages p
    )
    UPDATE site_audit_pages p SET facts = jsonb_set(p.facts, '{issues}',
      (SELECT COALESCE(jsonb_agg(issue), '[]'::jsonb) FROM (
        SELECT issue FROM jsonb_array_elements(p.facts->'issues') AS issue
        WHERE issue->>'code' <> ALL(${GRAPH_DERIVED_CODES.filter((c) => c !== "broken_internal_link")}::text[])
        LIMIT 23
      ) existing)
      || CASE WHEN f.is_orphan THEN jsonb_build_array(jsonb_build_object(
           'code', 'orphan_page', 'severity', 'warning', 'message', 'Page has no incoming internal links found in this crawl.')) ELSE '[]'::jsonb END
      || CASE WHEN f.is_canonical_orphan THEN jsonb_build_array(jsonb_build_object(
           'code', 'canonical_orphan', 'severity', 'error', 'message', 'Canonical URL has no incoming internal links found in this crawl.')) ELSE '[]'::jsonb END
      || CASE WHEN f.is_redirected_orphan THEN jsonb_build_array(jsonb_build_object(
           'code', 'redirected_orphan', 'severity', 'warning', 'message', 'Redirected page has no incoming internal links found in this crawl.')) ELSE '[]'::jsonb END
      || CASE WHEN f.is_dup_title THEN jsonb_build_array(jsonb_build_object(
           'code', 'duplicate_title', 'severity', 'warning', 'message', 'Multiple indexable pages share this title tag.')) ELSE '[]'::jsonb END
      || CASE WHEN f.is_dup_desc THEN jsonb_build_array(jsonb_build_object(
           'code', 'duplicate_description', 'severity', 'warning', 'message', 'Multiple indexable pages share this meta description.')) ELSE '[]'::jsonb END
      || CASE WHEN f.is_hreflang_incomplete THEN jsonb_build_array(jsonb_build_object(
           'code', 'hreflang_incomplete', 'severity', 'warning', 'message', 'Not all referenced same-origin hreflang URLs were crawled.')) ELSE '[]'::jsonb END
    )
    FROM flags f WHERE p.id = f.id
      AND (f.is_orphan OR f.is_canonical_orphan OR f.is_redirected_orphan OR f.is_dup_title OR f.is_dup_desc OR f.is_hreflang_incomplete)`;
}
