import fs from "node:fs/promises";
import path from "node:path";

const startUrl = process.argv[2];
const outputRoot = process.argv[3];

if (!startUrl || !outputRoot) {
  console.error("Usage: node scripts/mirror-site.mjs <url> <output-dir>");
  process.exit(1);
}

const rootUrl = new URL(startUrl);
const visitedPages = new Set();
const downloadedAssets = new Set();
const pageQueue = [rootUrl.href];
const assetQueue = [];

function stripHash(url) {
  const next = new URL(url);
  next.hash = "";
  return next.href;
}

function sameOrigin(url) {
  return url.origin === rootUrl.origin;
}

function shouldSkipUrl(url) {
  return (
    url.pathname.startsWith("/wp-json/") ||
    url.pathname.startsWith("/xmlrpc.php") ||
    url.pathname.startsWith("/wp-admin/") ||
    url.pathname.startsWith("/cdn-cgi/") ||
    url.pathname === "/sitemap" ||
    url.searchParams.has("p") ||
    url.searchParams.has("page_id")
  );
}

function looksLikeHtml(url, contentType) {
  if (contentType?.includes("text/html")) {
    return true;
  }

  const ext = path.extname(url.pathname).toLowerCase();
  return ext === "" || ext === ".html" || ext === ".htm";
}

function toLocalPath(url, isHtml) {
  const cleanPath = decodeURIComponent(url.pathname);
  let outputPath = path.join(outputRoot, cleanPath);

  if (cleanPath.endsWith("/")) {
    outputPath = path.join(outputRoot, cleanPath, "index.html");
  } else if (!path.extname(cleanPath)) {
    outputPath = isHtml
      ? path.join(outputRoot, cleanPath, "index.html")
      : path.join(outputRoot, cleanPath);
  }

  return outputPath;
}

function toLocalWebPath(url, isHtml) {
  const localPath = toLocalPath(url, isHtml)
    .replace(outputRoot, "")
    .replace(/\\/g, "/");

  return localPath.startsWith("/") ? localPath : `/${localPath}`;
}

function normalizeAssetUrl(baseUrl, rawValue) {
  try {
    const trimmed = rawValue.trim();
    if (trimmed === "a" || trimmed === "url") {
      return null;
    }
    const next = new URL(rawValue, baseUrl);
    next.hash = "";
    if (shouldSkipUrl(next)) {
      return null;
    }
    return next;
  } catch {
    return null;
  }
}

function rewriteHtml(html, pageUrl) {
  return html.replace(
    /(?<attr>\b(?:href|src|poster)\s*=\s*)(?<quote>["'])(?<value>.*?)(\k<quote>)/gis,
    (_match, attr, quote, value) => {
      if (!value || value.startsWith("data:") || value.startsWith("mailto:") || value.startsWith("tel:") || value.startsWith("javascript:")) {
        return `${attr}${quote}${value}${quote}`;
      }

      const targetUrl = normalizeAssetUrl(pageUrl, value);
      if (!targetUrl || !sameOrigin(targetUrl)) {
        return `${attr}${quote}${value}${quote}`;
      }

      const ext = path.extname(targetUrl.pathname).toLowerCase();
      const targetIsHtml = !ext || ext === ".html" || ext === ".htm" || targetUrl.pathname.endsWith("/");
      return `${attr}${quote}${toLocalWebPath(targetUrl, targetIsHtml)}${quote}`;
    }
  );
}

function collectUrls(html, pageUrl) {
  const discovered = new Set();
  const patterns = [
    /\bhref\s*=\s*["']([^"'#]+)["']/gi,
    /\bsrc\s*=\s*["']([^"']+)["']/gi,
    /\bposter\s*=\s*["']([^"']+)["']/gi,
    /url\(([^)]+)\)/gi,
  ];

  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(html)) !== null) {
      const rawValue = match[1].trim().replace(/^["']|["']$/g, "");
      if (!rawValue || rawValue.startsWith("data:") || rawValue.startsWith("mailto:") || rawValue.startsWith("tel:") || rawValue.startsWith("javascript:")) {
        continue;
      }

      const nextUrl = normalizeAssetUrl(pageUrl, rawValue);
      if (!nextUrl || !sameOrigin(nextUrl)) {
        continue;
      }

      discovered.add(nextUrl.href);
    }
  }

  return discovered;
}

async function ensureParent(filePath) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
}

async function writeFileFromResponse(filePath, response, url) {
  const arrayBuffer = await response.arrayBuffer();
  await ensureParent(filePath);
  await fs.writeFile(filePath, Buffer.from(arrayBuffer));
  console.log(`asset ${url.href} -> ${path.relative(outputRoot, filePath)}`);
}

async function fetchUrl(url) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(30000),
    headers: {
      "user-agent": "Mozilla/5.0 (compatible; local-mirror-script/1.0)",
    },
    redirect: "follow",
  });

  return response;
}

while (pageQueue.length > 0) {
  const currentHref = stripHash(pageQueue.shift());
  if (visitedPages.has(currentHref)) {
    continue;
  }

  visitedPages.add(currentHref);
  const currentUrl = new URL(currentHref);
  let response;
  try {
    response = await fetchUrl(currentUrl.href);
  } catch (error) {
    console.warn(`skip page ${currentUrl.href}: ${error.message}`);
    continue;
  }
  if (!response.ok) {
    console.warn(`skip page ${currentUrl.href}: ${response.status} ${response.statusText}`);
    continue;
  }
  try {
    const contentType = response.headers.get("content-type") || "";
    const isHtml = looksLikeHtml(currentUrl, contentType);

    if (!isHtml) {
      const assetPath = toLocalPath(currentUrl, false);
      await writeFileFromResponse(assetPath, response, currentUrl);
      downloadedAssets.add(currentHref);
      continue;
    }

    const html = await response.text();
    const outputPath = toLocalPath(currentUrl, true);
    const discovered = collectUrls(html, currentUrl.href);

    for (const discoveredHref of discovered) {
      const discoveredUrl = new URL(discoveredHref);
      const ext = path.extname(discoveredUrl.pathname).toLowerCase();
      const treatAsPage = !ext || ext === ".html" || ext === ".htm" || discoveredUrl.pathname.endsWith("/");

      if (treatAsPage) {
        if (!visitedPages.has(discoveredUrl.href)) {
          pageQueue.push(discoveredUrl.href);
        }
        continue;
      }

      if (downloadedAssets.has(discoveredUrl.href)) {
        continue;
      }

      downloadedAssets.add(discoveredUrl.href);
      assetQueue.push(discoveredUrl.href);
    }

    const rewritten = rewriteHtml(html, currentUrl.href);
    await ensureParent(outputPath);
    await fs.writeFile(outputPath, rewritten, "utf8");
    console.log(`page  ${currentUrl.href} -> ${path.relative(outputRoot, outputPath)}`);
  } catch (error) {
    console.warn(`skip page ${currentUrl.href}: ${error.message}`);
  }
}

while (assetQueue.length > 0) {
  const assetHref = assetQueue.shift();
  const assetUrl = new URL(assetHref);

  try {
    const assetResponse = await fetchUrl(assetUrl.href);
    if (!assetResponse.ok) {
      console.warn(`skip asset ${assetUrl.href}: ${assetResponse.status} ${assetResponse.statusText}`);
      continue;
    }

    const assetPath = toLocalPath(assetUrl, false);
    await writeFileFromResponse(assetPath, assetResponse, assetUrl);
  } catch (error) {
    console.warn(`skip asset ${assetUrl.href}: ${error.message}`);
  }
}

const indexPath = toLocalPath(rootUrl, true);
console.log(`done ${indexPath}`);
