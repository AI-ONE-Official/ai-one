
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
  } catch {}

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

function replaceTitle(html, title) {
  const titleHTML = `<title>${escapeHTML(title)}</title>`;

  if (/<title\b[^>]*>[\s\S]*?<\/title>/i.test(html)) {
    return html.replace(
      /<title\b[^>]*>[\s\S]*?<\/title>/i,
      titleHTML
    );
  }

  return html.replace(/<\/head>/i, `${titleHTML}\n</head>`);
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function setMetaTag(html, attribute, name, content) {
  const escapedName = escapeRegExp(name);

  const tagRegex = new RegExp(
    `<meta\\b(?=[^>]*\\b${attribute}\\s*=\\s*["']${escapedName}["'])[^>]*>`,
    "i"
  );

  const safeContent = escapeHTML(content);

  if (tagRegex.test(html)) {
    return html.replace(tagRegex, tag => {
      const contentRegex = /\bcontent\s*=\s*(["'])[\s\S]*?\1/i;

      if (contentRegex.test(tag)) {
        return tag.replace(
          contentRegex,
          `content="${safeContent}"`
        );
      }

      return tag.replace(
        /\/?>$/,
        ` content="${safeContent}">`
      );
    });
  }

  const newTag =
    `<meta ${attribute}="${escapeHTML(name)}" content="${safeContent}">`;

  return html.replace(
    /<\/head>/i,
    `${newTag}\n</head>`
  );
}

function setCanonical(html, canonicalURL) {
  const canonicalRegex =
    /<link\b(?=[^>]*\brel\s*=\s*["']canonical["'])[^>]*>/i;

  const safeURLValue = escapeHTML(canonicalURL);

  if (canonicalRegex.test(html)) {
    return html.replace(canonicalRegex, tag => {
      const hrefRegex = /\bhref\s*=\s*(["'])[\s\S]*?\1/i;

      if (hrefRegex.test(tag)) {
        return tag.replace(
          hrefRegex,
          `href="${safeURLValue}"`
        );
      }

      return tag.replace(
        /\/?>$/,
        ` href="${safeURLValue}">`
      );
    });
  }

  return html.replace(
    /<\/head>/i,
    `<link rel="canonical" href="${safeURLValue}">\n</head>`
  );
}

function updateToolSEO(html, tool, requestURL) {
  const title = `${tool.name} | AI ONE — AI Tool Details`;

  const description = String(
    tool.description ||
    tool.about ||
    `Discover ${tool.name}, an AI tool listed in AI ONE.`
  )
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 155);

  const canonicalURL =
    `${requestURL.origin}${requestURL.pathname}?tool=${encodeURIComponent(tool.slug)}`;

  html = replaceTitle(html, title);

  html = setMetaTag(
    html,
    "name",
    "description",
    description
  );

  html = setMetaTag(
    html,
    "name",
    "robots",
    "index, follow"
  );

  html = setMetaTag(
    html,
    "property",
    "og:title",
    title
  );

  html = setMetaTag(
    html,
    "property",
    "og:description",
    description
  );

  html = setMetaTag(
    html,
    "property",
    "og:url",
    canonicalURL
  );

  html = setMetaTag(
    html,
    "name",
    "twitter:title",
    title
  );

  html = setMetaTag(
    html,
    "name",
    "twitter:description",
    description
  );

  html = setCanonical(html, canonicalURL);

  return html;
}

function buildDetails(tool) {
  const features = parseFeatures(tool.features)
    .filter(item =>
      typeof item === "string" ||
      typeof item === "number"
    )
    .map(item => String(item).slice(0, 500));

  const featuresHTML = features.length
    ? features.map(feature =>
        `<li>${escapeHTML(feature)}</li>`
      ).join("")
    : `<li>Explore the official website for more information.</li>`;

  const website = safeURL(tool.url);

  const websiteHTML = website
    ? `<a class="btn btn-primary" href="${escapeHTML(website)}" target="_blank" rel="noopener noreferrer">Visit Official Website ↗</a>`
    : `<span class="btn btn-secondary" aria-disabled="true">Official website unavailable</span>`;

  return `
    <section class="detail-wrap">
      <div class="container">
        <a class="back-link" href="./">← Back to All AI Tools</a>
        <article class="detail-card">
          <div class="detail-icon">${escapeHTML(tool.letter || tool.name.charAt(0))}</div>
          <div class="detail-category">${escapeHTML(tool.category)}</div>
          <h1>${escapeHTML(tool.name)}</h1>
          <p class="detail-description">${escapeHTML(tool.description)}</p>
          <h2>About ${escapeHTML(tool.name)}</h2>
          <p>${escapeHTML(tool.about || tool.description)}</p>
          <h2>Key Features</h2>
          <ul class="feature-list">${featuresHTML}</ul>
          <div class="detail-actions">
            ${websiteHTML}
            <a class="btn btn-secondary" href="./">Explore More Tools</a>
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
      WHERE slug = ? AND status = 'active'
      LIMIT 1
    `).bind(slug).first();

    if (!tool) {
      return context.next();
    }

    const assetResponse = await context.next();

    if (!assetResponse.ok) {
      return assetResponse;
    }

    const contentType =
      assetResponse.headers.get("Content-Type") || "";

    if (!contentType.toLowerCase().includes("text/html")) {
      return assetResponse;
    }

    if (request.method === "HEAD") {
      return assetResponse;
    }

    let html = await assetResponse.text();

    html = html.replace(
      /(<main\b[^>]*id=["']mainContent["'][^>]*>)[\s\S]*?(<\/main>)/i,
      (match, opening, closing) =>
        opening + buildDetails(tool) + closing
    );

    html = updateToolSEO(html, tool, url);

    const headers = new Headers(assetResponse.headers);

    headers.set(
      "Content-Type",
      "text/html; charset=utf-8"
    );

    headers.set("Cache-Control", "no-store");

    // The HTML body has changed, so remove headers
    // that may describe the original asset body.
    headers.delete("Content-Length");
    headers.delete("Content-Encoding");
    headers.delete("ETag");
    headers.delete("Content-MD5");

    return new Response(html, {
      status: assetResponse.status,
      statusText: assetResponse.statusText,
      headers
    });

  } catch (error) {
    console.error("AI ONE tool page rendering error:", error);
    return context.next();
  }
}
