
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function safeURL(value) {
  try {
    const url = new URL(String(value || "").trim());

    if (url.protocol === "https:" || url.protocol === "http:") {
      return url.href;
    }
  } catch {
    // Invalid URL.
  }

  return "";
}

function parseFeatures(value) {
  if (Array.isArray(value)) return value;

  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function replaceMeta(html, regex, replacement) {
  return html.replace(regex, replacement);
}

function buildDetails(tool) {
  const features = parseFeatures(tool.features)
    .filter(item => typeof item === "string" || typeof item === "number")
    .map(item => String(item).slice(0, 500));

  const featuresHTML = features.length
    ? features.map(feature =>
        `<li>${escapeHTML(feature)}</li>`
      ).join("")
    : `<li>Explore the official website for more information.</li>`;

  const website = safeURL(tool.url);

  const websiteHTML = website
    ? `<a class="btn btn-primary"
         href="${escapeHTML(website)}"
         target="_blank"
         rel="noopener noreferrer">
         Visit Official Website ↗
       </a>`
    : `<span class="btn btn-secondary" aria-disabled="true">
         Official website unavailable
       </span>`;

  return `
    <section class="detail-wrap">
      <div class="container">
        <a class="back-link" href="./">
          ← Back to All AI Tools
        </a>

        <article class="detail-card">
          <div class="detail-icon">
            ${escapeHTML(tool.letter || tool.name.charAt(0))}
          </div>

          <div class="detail-category">
            ${escapeHTML(tool.category)}
          </div>

          <h1>${escapeHTML(tool.name)}</h1>

          <p class="detail-description">
            ${escapeHTML(tool.description)}
          </p>

          <h2>About ${escapeHTML(tool.name)}</h2>
          <p>${escapeHTML(tool.about || tool.description)}</p>

          <h2>Key Features</h2>
          <ul class="feature-list">
            ${featuresHTML}
          </ul>

          <div class="detail-actions">
            ${websiteHTML}

            <a class="btn btn-secondary" href="./">
              Explore More Tools
            </a>
          </div>
        </article>
      </div>
    </section>
  `;
}

export async function onRequest(context) {
  const request = context.request;
  const url = new URL(request.url);

  if (request.method !== "GET" && request.method !== "HEAD") {
    return context.next();
  }

  const slug = url.searchParams.get("tool");

  if (!slug || !/^[a-z0-9-]{1,80}$/i.test(slug)) {
    return context.next();
  }

  try {
    if (!context.env.DB) {
      return context.next();
    }

    const tool = await context.env.DB.prepare(`
      SELECT
        name,
        category,
        website_url AS url,
        description,
        slug,
        letter,
        about,
        features
      FROM tools
      WHERE slug = ?
        AND status = 'active'
      LIMIT 1
    `).bind(slug).first();

    if (!tool) {
      return context.next();
    }

    const assetResponse = await context.next();

    if (!assetResponse.ok) {
      return assetResponse;
    }

    const contentType = assetResponse.headers.get("Content-Type") || "";

    if (!contentType.includes("text/html")) {
      return assetResponse;
    }

    let html = await assetResponse.text();

    const title = `${tool.name} | AI ONE — AI Tool Details`;

    const description = String(
      tool.description ||
      tool.about ||
      `Discover ${tool.name}, an AI tool listed in AI ONE.`
    ).replace(/\s+/g, " ").trim().slice(0, 155);

    const canonical =
      `${url.origin}${url.pathname}?tool=${encodeURIComponent(tool.slug)}`;

    html = replaceMeta(
      html,
      /<title>[\s\S]*?<\/title>/i,
      `<title>${escapeHTML(title)}</title>`
    );

    html = replaceMeta(
      html,
      /<link\s+rel=["']canonical["'][^>]*>/i,
      `<link rel="canonical" href="${escapeHTML(canonical)}">`
    );

    html = replaceMeta(
      html,
      /<meta\s+name=["']description["'][^>]*>/i,
      `<meta name="description" content="${escapeHTML(description)}">`
    );

    html = replaceMeta(
      html,
      /<meta\s+property=["']og:title["'][^>]*>/i,
      `<meta property="og:title" content="${escapeHTML(title)}">`
    );

    html = replaceMeta(
      html,
      /<meta\s+property=["']og:description["'][^>]*>/i,
      `<meta property="og:description" content="${escapeHTML(description)}">`
    );

    html = replaceMeta(
      html,
      /<meta\s+property=["']og:url["'][^>]*>/i,
      `<meta property="og:url" content="${escapeHTML(canonical)}">`
    );

    html = replaceMeta(
      html,
      /<meta\s+name=["']twitter:title["'][^>]*>/i,
      `<meta name="twitter:title" content="${escapeHTML(title)}">`
    );

    html = replaceMeta(
      html,
      /<meta\s+name=["']twitter:description["'][^>]*>/i,
      `<meta name="twitter:description" content="${escapeHTML(description)}">`
    );

    html = html.replace(
      /(<main\b[^>]*id=["']mainContent["'][^>]*>)[\s\S]*?(<\/main>)/i,
      (match, opening, closing) =>
        opening + buildDetails(tool) + closing
    );

    const headers = new Headers(assetResponse.headers);
    headers.set("Content-Type", "text/html; charset=utf-8");
    headers.set("Cache-Control", "no-store");

    return new Response(
      request.method === "HEAD" ? null : html,
      {
        status: assetResponse.status,
        statusText: assetResponse.statusText,
        headers
      }
    );

  } catch (error) {
    return context.next();
  }
}
