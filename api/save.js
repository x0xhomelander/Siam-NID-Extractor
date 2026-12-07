// Vercel serverless: store image + fields in a private GitHub repo.
// Env: GITHUB_TOKEN (repo scope), GITHUB_REPO (owner/name), GITHUB_BRANCH (default main)

const API = "https://api.github.com";

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  const base = `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`;
  return { stamp: `${base}-${String(d.getUTCMilliseconds()).padStart(3, "0")}`, folder: `${d.getUTCFullYear()}/${p(d.getUTCMonth() + 1)}`, iso: d.toISOString() };
}

async function putFile(repo, path, contentB64, token, branch, message) {
  const res = await fetch(`${API}/repos/${repo}/contents/${path}`, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      "User-Agent": "siam-nid-extractor",
    },
    body: JSON.stringify({ message, content: contentB64, branch }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GitHub ${res.status}: ${text.slice(0, 200)}`);
  }
  const data = await res.json();
  return data?.content?.path || path;
}

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    res.status(405).json({ ok: false, error: "POST only" });
    return;
  }
  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPO || "x0xhomelander/siam-nid-records";
  const branch = process.env.GITHUB_BRANCH || "main";
  if (!token) {
    res.status(500).json({ ok: false, error: "GITHUB_TOKEN not configured" });
    return;
  }

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch (_) { body = {}; }
  }
  body = body || {};
  const raw = body.image || "";
  if (!raw) {
    res.status(400).json({ ok: false, error: "No image data" });
    return;
  }
  const b64 = raw.startsWith("data:") ? raw.split(",", 1)[1] : raw;
  let bytes;
  try { bytes = Buffer.from(b64, "base64"); } catch (_) { bytes = null; }
  if (!bytes || !bytes.length) {
    res.status(400).json({ ok: false, error: "Invalid base64 image" });
    return;
  }
  if (bytes.length > 8 * 1024 * 1024) {
    res.status(413).json({ ok: false, error: "Image too large" });
    return;
  }

  const fields = body.fields || {};
  const meta = body.meta || {};
  const { stamp: s, folder, iso } = stamp();
  const nid = (fields.nid || "unknown").toString().replace(/[^0-9]/g, "") || "unknown";
  const base = `${s}_${nid}`;
  const imgPath = `images/${folder}/${base}.jpg`;
  const jsonPath = `records/${folder}/${base}.json`;
  const record = { saved_at: iso, fields, meta, image_path: imgPath };

  try {
    const savedImage = await putFile(repo, imgPath, b64, token, branch, `Add NID image ${base}`);
    const savedRecord = await putFile(
      repo,
      jsonPath,
      Buffer.from(JSON.stringify(record, null, 2), "utf8").toString("base64"),
      token,
      branch,
      `Add NID record ${base}`
    );
    res.status(200).json({ ok: true, repo, image: savedImage, record: savedRecord });
  } catch (err) {
    res.status(502).json({ ok: false, error: err.message });
  }
};
