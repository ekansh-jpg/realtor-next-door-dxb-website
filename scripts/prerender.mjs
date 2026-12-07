// Post-build SEO prerender.
// The site is a client-rendered React app, so without this step every URL is served the
// same empty index.html (homepage title, no H1, no text). This script writes one HTML file
// per route with that route's own <title>, description, canonical, social tags, JSON-LD and
// a plain-HTML copy of its main content inside #root. React replaces that content on load,
// so visitors see the normal site; crawlers that don't run JavaScript see the real page.
// It also writes 404.html, sitemap.xml (with lastmod) and Netlify _redirects.
// Content comes from src/data and src/lib/seo.ts, so pages stay in sync with the app.
import fs from "node:fs";
import path from "node:path";
import { createServer } from "vite";

const root = process.cwd();
const dist = path.join(root, "dist");

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "error" });
let insightArticles, properties, propertyFaqs, SITE_URL, pageMetadata, propertyMetadata, articleParagraphs;
try {
  ({ articleParagraphs } = await vite.ssrLoadModule("/src/lib/articleText.ts"));
  ({ insightArticles } = await vite.ssrLoadModule("/src/data/insights.ts"));
  ({ properties } = await vite.ssrLoadModule("/src/data/properties.ts"));
  ({ propertyFaqs } = await vite.ssrLoadModule("/src/data/faqs.ts"));
  ({ SITE_URL, pageMetadata, propertyMetadata } = await vite.ssrLoadModule("/src/lib/seo.ts"));
} finally {
  await vite.close();
}

const template = fs.readFileSync(path.join(dist, "index.html"), "utf8");
const builtAssets = fs.readdirSync(path.join(dist, "assets"));
const DEFAULT_IMAGE = `${SITE_URL}/og-image.jpg?v=4`;

const esc = (s = "") => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const jsonLd = (obj) => `<script type="application/ld+json" data-rh="true">${JSON.stringify(obj).replace(/</g, "\\u003c")}</script>`;

// Map a source asset import (e.g. /src/assets/insight-1.webp) to its hashed build file.
const builtImage = (src) => {
  if (!src) return DEFAULT_IMAGE;
  if (/^https?:/.test(src)) return src;
  const { name, ext } = path.parse(src.split("?")[0]);
  const hit = builtAssets.find((f) => f.startsWith(`${name}-`) && f.endsWith(ext));
  return hit ? `${SITE_URL}/assets/${hit}` : DEFAULT_IMAGE;
};

const breadcrumbSchema = (crumbs) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [{ name: "Home", path: "/" }, ...crumbs].map((c, i) => ({
    "@type": "ListItem", position: i + 1, name: c.name, item: `${SITE_URL}${c.path}`,
  })),
});

const faqSchema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: propertyFaqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
};

const nav = `<nav aria-label="Main"><a href="/">Home</a> · <a href="/properties">Properties</a> · <a href="/dubai-insights">Dubai Insights</a> · <a href="/services">Services</a> · <a href="/transactions">Transactions</a> · <a href="/contact">Contact</a></nav>`;
const footer = `<footer><p>Ekansh Kinger · Real Estate Investment Advisor · RERA BRN 84711 · English &amp; Hindi</p><p>Phone / WhatsApp: <a href="tel:+971544590555">+971 54 459 0555</a></p></footer>`;
const wrap = (inner) =>
  `<div data-prerender style="max-width:860px;margin:0 auto;padding:96px 20px 48px;color:#e5e5e5;font-family:system-ui,sans-serif;line-height:1.6">${nav}<main>${inner}</main>${footer}</div>`;

const articleList = (items) =>
  `<ul>${items.map((a) => `<li><a href="/dubai-insights/${a.slug}">${esc(a.title)}</a> — ${esc(a.excerpt)}</li>`).join("")}</ul>`;
const propertyList = (items) =>
  `<ul>${items.map((p) => `<li><a href="/properties/${p.slug}">${esc(p.name)}</a> — ${esc(p.location)}, ${esc(p.type)}, from ${esc(p.priceFrom)} (${esc(p.status)}, handover ${esc(p.handover)})</li>`).join("")}</ul>`;
const faqHtml = `<h2>Dubai Property FAQs</h2>${propertyFaqs.map((f) => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`).join("")}`;

const articleHtml = (text) =>
  articleParagraphs(text).map((para) => `<p>${para.map((seg) => !seg.href ? esc(seg.text)
    : `<a href="${esc(seg.href)}"${seg.href.startsWith("/") ? "" : ' rel="noopener noreferrer"'}>${esc(seg.text)}</a>`).join("")}</p>`).join("");

const pages = [];
const add = (p) => pages.push(p);

add({
  route: "/", ...pageMetadata.home, schemas: [faqSchema],
  body: `<h1>Ekansh Kinger — Dubai Real Estate Investment Advisor</h1><p>${esc(pageMetadata.home.description)}</p>
<h2>Latest Dubai property insights</h2>${articleList(insightArticles.slice(0, 6))}
<h2>Featured Dubai projects</h2>${propertyList(properties)}${faqHtml}
<p><a href="/contact">Book a meeting</a> to discuss your Dubai property goals.</p>`,
});
add({
  route: "/properties", ...pageMetadata.properties, crumbs: [{ name: "Properties", path: "/properties" }],
  body: `<h1>Dubai Properties for Sale</h1><p>${esc(pageMetadata.properties.description)}</p>${propertyList(properties)}`,
});
for (const p of properties) {
  const meta = propertyMetadata(p);
  const route = `/properties/${p.slug}`;
  add({
    route, ...meta, image: p.cover, crumbs: [{ name: "Properties", path: "/properties" }, { name: p.name, path: route }],
    body: `<h1>${esc(p.name)}</h1><p>${esc(p.tagline)}</p>
<ul><li>Developer: ${esc(p.developer)}</li><li>Location: ${esc(p.location)}</li><li>Price from: ${esc(p.priceFrom)}</li><li>Status: ${esc(p.status)}</li><li>Handover: ${esc(p.handover)}</li><li>Bedrooms: ${esc(p.bedrooms)}</li><li>Type: ${esc(p.type)}</li><li>Payment plan: ${esc(p.paymentPlan)}</li></ul>
<h2>About ${esc(p.name)}</h2><p>${esc(p.description)}</p>
<h2>Highlights</h2><ul>${p.highlights.map((h) => `<li>${esc(h)}</li>`).join("")}</ul>
<h2>Amenities</h2><ul>${p.amenities.map((h) => `<li>${esc(h)}</li>`).join("")}</ul>
<p>Prices, availability and payment plans can change. <a href="/contact">Request the latest brochure and payment plan</a>.</p>
<h2>More Dubai projects</h2>${propertyList(properties.filter((x) => x.slug !== p.slug).slice(0, 4))}`,
  });
}
add({
  route: "/dubai-insights", ...pageMetadata.insights, crumbs: [{ name: "Dubai Insights", path: "/dubai-insights" }],
  lastmod: insightArticles.map((a) => a.updated || a.date).filter(Boolean).sort().pop(),
  body: `<h1>Dubai Property Insights</h1><p>${esc(pageMetadata.insights.description)}</p>${articleList(insightArticles)}`,
});
for (const a of insightArticles) {
  const route = `/dubai-insights/${a.slug}`;
  const image = builtImage(a.image);
  add({
    route, title: a.seoTitle, description: a.excerpt, image, type: "article", lastmod: a.updated || a.date,
    crumbs: [{ name: "Dubai Insights", path: "/dubai-insights" }, { name: a.title, path: route }],
    schemas: [{
      "@context": "https://schema.org", "@type": "Article", headline: a.title, description: a.excerpt, image,
      ...(a.date ? { datePublished: a.date, dateModified: a.updated || a.date } : {}),
      author: { "@type": "Person", "@id": `${SITE_URL}/#person`, name: "Ekansh Kinger", jobTitle: "Real Estate Investment Advisor", url: `${SITE_URL}/` },
      mainEntityOfPage: { "@type": "WebPage", "@id": `${SITE_URL}${route}` },
    }],
    body: `<article><p>${esc(a.category)}</p><h1>${esc(a.title)}</h1>${a.dateLabel ? `<p><time datetime="${a.date}">Published ${esc(a.dateLabel)}</time>${a.updatedLabel ? ` · Updated ${esc(a.updatedLabel)}` : ""} · Ekansh Kinger, RERA BRN 84711</p>` : ""}
<p>${esc(a.excerpt)}</p>${a.sections.map((s) => `<h2>${esc(s.heading)}</h2>${articleHtml(s.text)}`).join("")}
<p>General guidance, not financial, legal or tax advice. Verify current fees with DLD. Prices and availability can change; returns are not guaranteed.</p></article>
<h2>Related articles</h2>${articleList(insightArticles.filter((x) => x.slug !== a.slug).slice(0, 3))}`,
  });
}
for (const key of ["services", "transactions", "contact", "privacy"]) {
  const m = pageMetadata[key];
  const h1 = { services: "Dubai Property Advisory Services", transactions: "Dubai Property Transactions", contact: "Contact Ekansh Kinger", privacy: "Privacy Policy" }[key];
  add({
    route: `/${key}`, ...m, crumbs: [{ name: h1, path: `/${key}` }],
    body: `<h1>${h1}</h1><p>${esc(m.description)}</p>${key === "privacy" ? "" : `<h2>Dubai property guides</h2>${articleList(insightArticles.slice(0, 4))}`}`,
  });
}

// Strip the template's homepage-specific tags; each page gets its own set below.
const stripHead = (html) =>
  html
    .replace(/<title>[\s\S]*?<\/title>\s*/, "")
    .replace(/<meta\s+(name|property)="(description|robots|og:type|og:title|og:description|og:url|og:image|og:image:secure_url|og:image:alt|twitter:title|twitter:description|twitter:image|twitter:image:alt)"[^>]*>\s*/g, "")
    .replace(/<link rel="canonical"[^>]*>\s*/g, "");

const headFor = (p) => {
  const url = `${SITE_URL}${p.route}`;
  const img = p.image ? (p.image.startsWith("http") ? p.image : `${SITE_URL}${p.image}`) : DEFAULT_IMAGE;
  const robots = p.noindex ? "noindex, nofollow" : "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1";
  const schemas = [...(p.schemas || []), ...(p.crumbs ? [breadcrumbSchema(p.crumbs)] : [])];
  return [
    `<title data-rh="true">${esc(p.title)}</title>`,
    `<meta name="description" content="${esc(p.description)}" data-rh="true" />`,
    `<meta name="robots" content="${robots}" data-rh="true" />`,
    ...(p.noindex ? [] : [`<link rel="canonical" href="${url}" data-rh="true" />`]),
    `<meta property="og:type" content="${p.type || "website"}" data-rh="true" />`,
    `<meta property="og:title" content="${esc(p.title)}" data-rh="true" />`,
    `<meta property="og:description" content="${esc(p.description)}" data-rh="true" />`,
    `<meta property="og:url" content="${url}" data-rh="true" />`,
    `<meta property="og:image" content="${esc(img)}" data-rh="true" />`,
    `<meta property="og:image:alt" content="${esc(p.title)}" data-rh="true" />`,
    `<meta name="twitter:title" content="${esc(p.title)}" data-rh="true" />`,
    `<meta name="twitter:description" content="${esc(p.description)}" data-rh="true" />`,
    `<meta name="twitter:image" content="${esc(img)}" data-rh="true" />`,
    ...schemas.map(jsonLd),
  ].join("\n    ");
};

const render = (p) =>
  stripHead(template)
    .replace("</head>", `    ${headFor(p)}\n  </head>`)
    .replace('<div id="root"></div>', `<div id="root">${p.body ? wrap(p.body) : ""}</div>`);

const redirects = [];
for (const p of pages) {
  if (p.route === "/") {
    fs.writeFileSync(path.join(dist, "index.html"), render(p));
    continue;
  }
  const file = path.join("prerendered", `${p.route.slice(1)}.html`);
  fs.mkdirSync(path.dirname(path.join(dist, file)), { recursive: true });
  fs.writeFileSync(path.join(dist, file), render(p));
  redirects.push(`${p.route}  /${file.split(path.sep).join("/")}  200!`);
}

// Unknown URLs: real 404 status (the app still renders its friendly Not Found page).
fs.writeFileSync(path.join(dist, "404.html"), render({
  route: "/404", title: "Page Not Found | Ekansh Kinger", noindex: true,
  description: "The page you were looking for could not be found. Browse Dubai properties or get in touch with Ekansh Kinger.",
}));
fs.writeFileSync(path.join(dist, "_redirects"), [
  "# Generated by scripts/prerender.mjs: each route serves its own prerendered HTML.",
  ...redirects,
  "/*  /404.html  404",
  "",
].join("\n"));

const sitemapPages = [...pages, { route: "/privacy" }].filter((p, i, all) => all.findIndex((x) => x.route === p.route) === i);
const homeLastmod = insightArticles.map((a) => a.updated || a.date).filter(Boolean).sort().pop();
fs.writeFileSync(path.join(dist, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapPages.map((p) => {
  const lastmod = p.route === "/" ? homeLastmod : p.lastmod;
  return `  <url><loc>${SITE_URL}${p.route}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}</url>`;
}).join("\n")}
</urlset>
`);

console.log(`Prerendered ${pages.length} pages, 404.html, sitemap.xml and _redirects.`);
