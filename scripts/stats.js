const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function collectLocalPosts(posts) {
  return (posts || [])
    .filter(post => post && post.local && post.url)
    .map(post => ({
      id: String(post.id || ""),
      title: String(post.title || ""),
      url: String(post.url || ""),
      date: String(post.date || ""),
      units: Number(post.units) || 0
    }));
}

function serializePostsJson(localPosts) {
  return JSON.stringify(localPosts).replace(/</g, "\\u003c");
}

function buildStats(posts, home) {
  const template = fs.readFileSync(path.join(root, "templates/stats.html"), "utf8");
  const localPosts = collectLocalPosts(posts);
  const localPostCount = localPosts.length;
  const totalUnits = localPosts.reduce((sum, post) => sum + post.units, 0);
  const analyticsMatch = String(home || "").match(
    /<script\b[^>]*data-website-id="[^"]+"[^>]*><\/script>/
  );

  const data = {
    localPostCount: String(localPostCount),
    totalUnits: String(totalUnits),
    totalUnitsFormatted: totalUnits.toLocaleString("zh-CN"),
    postsJson: serializePostsJson(localPosts),
    analytics: analyticsMatch ? analyticsMatch[0] : ""
  };

  const html = template.replace(/\{\{(\w+)\}\}/g, (_, key) =>
    Object.prototype.hasOwnProperty.call(data, key) ? data[key] : ""
  );

  fs.mkdirSync(path.join(root, "stats"), { recursive: true });
  fs.writeFileSync(path.join(root, "stats/index.html"), html, "utf8");
}

module.exports = { buildStats, collectLocalPosts };
