import type { CompetitorContent } from "@/lib/content/competitor-types";
import { absoluteSiteUrl, citationJsonLd, createFaqPageJsonLd } from "@/lib/seo/jsonld";

export function buildAlternativeJsonLd(
  competitor: CompetitorContent,
  {
    pagePath = `/alternatives/${competitor.slug}`,
    homePath = "/",
    alternativesPath = "/alternatives",
    home = "Home",
    alternatives = "Alternatives",
  }: {
    pagePath?: string;
    homePath?: string;
    alternativesPath?: string;
    home?: string;
    alternatives?: string;
  } = {},
) {
  const faqJsonLd = createFaqPageJsonLd(competitor.faq);
  const pageUrl = absoluteSiteUrl(pagePath);
  const citation = citationJsonLd(competitor.sources);
  const softwareId = `${pageUrl}#software`;
  const entityJsonLd = competitor.entityFirst
    ? [
        {
          "@context": "https://schema.org",
          "@type": "SoftwareApplication",
          "@id": softwareId,
          name: competitor.name,
          alternateName: competitor.entityFirst.alternateNames,
          url: `https://${competitor.domain}`,
          sameAs: competitor.entityFirst.sameAs,
          applicationCategory: "SEO software",
          ...(competitor.licenseUrl ? { license: competitor.licenseUrl } : {}),
        },
        {
          "@context": "https://schema.org",
          "@type": "Article",
          headline: competitor.entityFirst.h1,
          datePublished: competitor.entityFirst.datePublished,
          dateModified: competitor.lastVerified,
          mainEntityOfPage: pageUrl,
          about: { "@id": softwareId },
          citation,
        },
      ]
    : [
        {
          "@context": "https://schema.org",
          "@type": "WebPage",
          name: competitor.headline,
          url: pageUrl,
          dateModified: competitor.lastVerified,
          citation,
        },
      ];
  return [
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: home,
          item: absoluteSiteUrl(homePath),
        },
        {
          "@type": "ListItem",
          position: 2,
          name: alternatives,
          item: absoluteSiteUrl(alternativesPath),
        },
        {
          "@type": "ListItem",
          position: 3,
          name: competitor.entityFirst ? competitor.name : `bisibility vs ${competitor.name}`,
          item: pageUrl,
        },
      ],
    },
    ...(faqJsonLd ? [{ "@context": "https://schema.org", ...faqJsonLd }] : []),
    ...entityJsonLd,
  ];
}
