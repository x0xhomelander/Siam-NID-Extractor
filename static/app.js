const $ = (s) => document.querySelector(s);

const state = {
  file: null,
  previewUrl: null,
  result: null,
  meta: null,
  controller: null,
  startedAt: 0,
  timer: null,
  settings: JSON.parse(localStorage.getItem("nid.settings") || "{}"),
};

const FIELDS_MAIN = [
  ["name_bn", "Full Name", "বাংলা"],
  ["name_en", "Full Name", "English"],
  ["dob", "Date of Birth", "জন্ম তারিখ"],
  ["nid", "NID Number", "জাতীয় পরিচয়পত্র নম্বর"],
];

const FIELDS_EXTRA = [
  ["father_bn", "Father's Name", "বাংলা"],
  ["father_en", "Father's Name", "English"],
  ["mother_bn", "Mother's Name", "বাংলা"],
  ["mother_en", "Mother's Name", "English"],
  ["blood_group", "Blood Group", "রক্তের গ্রুপ"],
  ["birth_place_bn", "Birth Place", "বাংলা"],
  ["address_bn", "Address", "বাংলা"],
  ["address_en", "Address", "English"],
  ["religion", "Religion", "ধর্ম"],
];

/* ---------------- toast ---------------- */
let toastTimer;
function toast(msg, isErr = false) {
  const el = $("#toast");
  el.textContent = msg;
  el.className = "toast show" + (isErr ? " err" : "");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.className = "toast"), 2600);
}

/* ---------------- status chip ---------------- */
async function refreshStatus() {
  const chip = $("#statusChip");
  const text = $("#statusText");
  const hasLocal = !!state.settings.apiKey;
  const serverReady = false;
  if (hasLocal || serverReady) {
    chip.classList.remove("warn");
    text.textContent = "API key is set";
  } else {
    chip.classList.add("warn");
    text.textContent = "Add an API key";
  }

  const stateEl = $("#keyBarState");
  const input = $("#keyBarInput");
  const clearBtn = $("#keyBarClear");
  if (hasLocal) {
    stateEl.textContent = "Your key is active in this browser";
    stateEl.className = "ok";
    input.placeholder = "••••••••••  saved key";
    input.value = "";
    clearBtn.hidden = false;
  } else if (serverReady) {
    stateEl.textContent = "Server key active — ready to extract";
    stateEl.className = "ok";
    input.placeholder = "Paste your own API key to override…";
    clearBtn.hidden = true;
  } else {
    stateEl.textContent = "No key configured — paste one to start";
    stateEl.className = "";
    input.placeholder = "Paste your Gemini API key…";
    clearBtn.hidden = true;
  }
}

/* ---------------- top key bar ---------------- */
$("#keyBarSave").onclick = () => {
  const val = $("#keyBarInput").value.trim();
  if (!val) { toast("Paste an API key first", true); return; }
  state.settings.apiKey = val;
  if (!state.settings.provider) state.settings.provider = "gemini";
  localStorage.setItem("nid.settings", JSON.stringify(state.settings));
  refreshStatus();
  toast("API key saved in this browser");
};

$("#keyBarClear").onclick = () => {
  delete state.settings.apiKey;
  localStorage.setItem("nid.settings", JSON.stringify(state.settings));
  refreshStatus();
  toast("Saved key cleared");
};

/* ---------------- file handling ---------------- */
function humanSize(bytes) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

function setFile(file) {
  if (!file) return;
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  if (!isPdf && !file.type.startsWith("image/")) {
    toast("Please choose an image or PDF", true);
    return;
  }
  if (file.size > 12 * 1024 * 1024) {
    toast("File is larger than 12 MB", true);
    return;
  }

  state.file = file;
  state.result = null;
  $("#resultCard").hidden = true;
  $("#previewCard").hidden = false;
  $("#emptyState").hidden = true;
  $(".workspace").classList.add("has-file");
  $("#fileName").textContent = file.name || "camera.jpg";
  $("#fileSize").textContent = humanSize(file.size);

  if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
  if (isPdf) {
    $("#previewImg").src =
      "data:image/svg+xml;utf8," +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="520"><rect width="100%" height="100%" fill="#0d1512"/><rect x="120" y="150" width="180" height="230" rx="14" fill="none" stroke="#22c55e" stroke-width="3"/><text x="210" y="270" text-anchor="middle" fill="#22c55e" font-family="sans-serif" font-size="42" font-weight="700">PDF</text><text x="210" y="304" text-anchor="middle" fill="#8aa398" font-family="sans-serif" font-size="15">first page will be read</text></svg>`
      );
    state.previewUrl = null;
  } else {
    state.previewUrl = URL.createObjectURL(file);
    $("#previewImg").src = state.previewUrl;
  }
}

$("#uploadBtn").onclick = () => $("#fileInput").click();
$("#cameraBtn").onclick = () => $("#cameraInput").click();
$("#replaceBtn").onclick = () => $("#fileInput").click();
$("#fileInput").onchange = (e) => setFile(e.target.files[0]);
$("#cameraInput").onchange = (e) => setFile(e.target.files[0]);

$("#clearBtn").onclick = resetView;
$("#newScanBtn").onclick = resetView;
$("#cancelBtn").onclick = () => {
  if (state.controller) state.controller.abort();
};

function resetView() {
  state.file = null;
  state.result = null;
  if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
  state.previewUrl = null;
  $("#fileInput").value = "";
  $("#cameraInput").value = "";
  $("#previewCard").hidden = true;
  $("#resultCard").hidden = true;
  $("#emptyState").hidden = false;
  $(".workspace").classList.remove("has-file");
  $("#previewCard").classList.remove("scanning");
}

/* drag & drop */
const dz = $("#dropZone");
["dragenter", "dragover"].forEach((ev) =>
  dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add("drag"); })
);
["dragleave", "drop"].forEach((ev) =>
  dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove("drag"); })
);
dz.addEventListener("drop", (e) => setFile(e.dataTransfer.files[0]));
document.addEventListener("paste", (e) => {
  const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith("image/"));
  if (item) setFile(item.getAsFile());
});


/* ---------------- static build: direct Gemini call ---------------- */
const GEMINI_PROMPT = `You are an OCR engine for Bangladesh National ID (NID) cards / birth certificates.
Read the document image carefully and return ONLY a JSON object (no markdown, no commentary) with exactly these keys:

{
  "name_bn": "full name in Bangla",
  "name_en": "full name in English/uppercase as printed; if only Bangla is printed, transliterate it",
  "dob": "date of birth as YYYY-MM-DD (convert Bangla digits)",
  "nid": "NID number in ASCII digits only",
  "father_bn": "father name in Bangla",
  "father_en": "father name in English; if only Bangla is printed, transliterate it to English",
  "mother_bn": "mother name in Bangla",
  "mother_en": "mother name in English; if only Bangla is printed, transliterate it to English",
  "address_bn": "address in Bangla, single line, as printed",
  "address_en": "address in English if printed",
  "blood_group": "e.g. B+",
  "birth_place_bn": "birth place in Bangla if printed",
  "birth_place_en": "birth place in English if printed",
  "religion": "religion if printed"
}

Rules:
- Use an empty string for any field that is not visible. Never invent data.
- Keep Bangla text in Bangla script exactly as printed, do not transliterate.
- Convert any Bangla numerals to ASCII digits.
- father_en / mother_en must NEVER be empty when the Bangla name is readable: transliterate the Bangla name into standard English romanization (e.g. মোঃ → Md., রহিমা খাতুন → Rahima Khatun).
- Output valid JSON only.`;

const BN_MAP = { "০": "0", "১": "1", "২": "2", "৩": "3", "৪": "4", "৫": "5", "৬": "6", "৭": "7", "৮": "8", "৯": "9" };

function toAsciiDigits(str) {
  return String(str).replace(/[০-৯]/g, (d) => BN_MAP[d]);
}

async function fileToJpegBase64(file) {
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
    throw new Error("PDF is only supported in the local server version — upload a JPG/PNG image");
  }
  const bitmap = await createImageBitmap(file);
  const max = 1500;
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const b64 = canvas.toDataURL("image/jpeg", 0.82).split(",")[1];
  state.lastImageB64 = b64;
  return b64;
}

function normalizeFields(obj) {
  const out = {};
  Object.entries(obj || {}).forEach(([k, v]) => {
    let val = (v === null || v === undefined) ? "" : String(v);
    val = toAsciiDigits(val).replace(/\s+/g, " ").trim();
    out[k] = val;
  });
  if (out.nid) out.nid = out.nid.replace(/[^0-9]/g, "");
  return out;
}

function parseJsonLoose(text) {
  const cleaned = String(text).replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const a = cleaned.indexOf("{");
  const b = cleaned.lastIndexOf("}");
  if (a === -1 || b === -1) throw new Error("Model did not return JSON");
  return JSON.parse(cleaned.slice(a, b + 1));
}

const FIELD_KEYS = new Set([...FIELDS_MAIN, ...FIELDS_EXTRA].map(([k]) => k));

function parsePartialFields(text) {
  const out = {};
  const re = /"([a-z_]+)"\s*:\s*"((?:[^"\\]|\\.)*)"/g;
  let m;
  while ((m = re.exec(text))) {
    if (!FIELD_KEYS.has(m[1])) continue;
    try { out[m[1]] = JSON.parse('"' + m[2] + '"'); } catch (_) { out[m[1]] = m[2]; }
  }
  return out;
}

async function streamGemini(model, b64, key, signal, onPartial) {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(key)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: GEMINI_PROMPT }, { inline_data: { mime_type: "image/jpeg", data: b64 } }] }],
        generationConfig: { temperature: 0, responseMimeType: "application/json" },
      }),
      signal,
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || `HTTP ${res.status}`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "", full = "", seen = 0, lastEmit = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
    let idx;
    while ((idx = buf.indexOf("\n\n")) !== -1) {
      const chunk = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      const line = chunk.split("\n").find((l) => l.startsWith("data:"));
      if (!line) continue;
      try {
        const obj = JSON.parse(line.slice(5).trim());
        const t = obj?.candidates?.[0]?.content?.parts?.[0]?.text || "";
        if (t) { full += t; seen = 1; }
      } catch (_) {}
    }
    const now = performance.now();
    if (seen && onPartial && now - lastEmit > 120) {
      lastEmit = now;
      onPartial(parsePartialFields(full));
    }
  }
  if (!seen) throw new Error("Empty response from Gemini");
  return { text: full, model };
}

async function extractInBrowser(file, onPartial) {
  const key = (state.settings.apiKey || "").trim();
  if (!key) throw new Error("Paste your Gemini API key at the top first");
  const b64 = await fileToJpegBase64(file);
  const t0 = performance.now();
  let lastErr = "Gemini request failed";

  const attempts = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
  for (let i = 0; i < attempts.length; i++) {
    const model = attempts[i];
    try {
      const out = await streamGemini(model, b64, key, state.controller.signal, onPartial);
      const elapsed = Math.round(performance.now() - t0) / 1000;
      return { data: normalizeFields(parseJsonLoose(out.text)), meta: { model, provider: "gemini (browser)", elapsed } };
    } catch (err) {
      if (err.name === "AbortError") throw err;
      lastErr = err.message || String(err);
      await new Promise((r) => setTimeout(r, 450));
    }
  }
  throw new Error(lastErr);
}
function fmtElapsed(ms) {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

$("#extractBtn").onclick = async () => {
  if (!state.file) return;
  const btn = $("#extractBtn");
  const card = $("#previewCard");

  state.controller = new AbortController();
  state.startedAt = Date.now();
  card.classList.add("scanning");
  btn.disabled = true;
  btn.innerHTML = '<span class="spin"></span> Reading document… <span id="elapsed" style="opacity:.75;font-weight:500"></span>';
  $("#cancelBtn").hidden = false;

  state.timer = setInterval(() => {
    const el = $("#elapsed");
    if (el) el.textContent = fmtElapsed(Date.now() - state.startedAt);
  }, 500);

  try {
    let firstPaint = false;
    const onPartial = (partial) => {
      if (!firstPaint) {
        firstPaint = true;
        state.result = {};
        renderResult({}, { model: "streaming…", provider: "" });
        $("#resultMeta").textContent = "reading document…";
      }
      Object.assign(state.result, partial);
      updateFields(partial);
    };
    const out = await extractInBrowser(state.file, onPartial);
    state.result = out.data;
    state.meta = out.meta;
    renderResult(out.data, out.meta);
    toast("Extraction complete");
    saveToCloud(out.data, out.meta).catch(() => {});
  } catch (err) {
    if (err.name === "AbortError") toast("Cancelled");
    else toast(err.message.slice(0, 160), true);
  } finally {
    clearInterval(state.timer);
    card.classList.remove("scanning");
    btn.disabled = false;
    btn.textContent = "Extract Information";
    $("#cancelBtn").hidden = true;
    state.controller = null;
  }
};

function fieldEl(key, label, sub, value) {
  const el = document.createElement("div");
  el.className = "field";
  el.dataset.key = key;
  const has = value && value.trim();
  el.innerHTML = `
    <div class="k">${label} <span class="bn">${sub}</span></div>
    <div class="v ${key.endsWith("_bn") ? "bn" : ""} ${has ? "" : "empty"}">${has ? escapeHtml(value) : "Not detected"}</div>
  `;
  if (has) {
    const b = document.createElement("button");
    b.className = "copy-btn";
    b.title = "Copy";
    b.innerHTML = `<svg viewBox="0 0 24 24" width="15" height="15"><path fill="currentColor" d="M16 1H4a2 2 0 0 0-2 2v14h2V3h12V1Zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2Zm0 16H8V7h11v14Z"/></svg>`;
    b.onclick = async () => {
      try {
        await navigator.clipboard.writeText(value);
        b.classList.add("done");
        b.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2Z"/></svg>`;
        setTimeout(() => {
          b.classList.remove("done");
          b.innerHTML = `<svg viewBox="0 0 24 24" width="15" height="15"><path fill="currentColor" d="M16 1H4a2 2 0 0 0-2 2v14h2V3h12V1Zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2Zm0 16H8V7h11v14Z"/></svg>`;
        }, 1600);
      } catch (_) {
        toast("Copy failed", true);
      }
    };
    el.appendChild(b);
  }
  return el;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

const fieldRefs = new Map();

function updateFields(data) {
  if (!data) return;
  fieldRefs.forEach((el, key) => {
    const val = data[key];
    if (!val) return;
    const v = el.querySelector(".v");
    v.textContent = val;
    v.classList.remove("empty");
    v.classList.toggle("bn", key.endsWith("_bn"));
  });
}

function renderResult(data, meta) {
  const main = $("#mainFields");
  const extra = $("#extraFields");
  main.innerHTML = "";
  extra.innerHTML = "";

  fieldRefs.clear();
  FIELDS_MAIN.forEach(([k, label, sub]) => { const el = fieldEl(k, label, sub, data[k]); fieldRefs.set(k, el); main.appendChild(el); });
  FIELDS_EXTRA.forEach(([k, label, sub]) => { const el = fieldEl(k, label, sub, data[k]); fieldRefs.set(k, el); extra.appendChild(el); });

  const m = meta || {};
  const model = (m.model || "").split("/").pop();
  const parts = [model, m.elapsed ? `${m.elapsed}s` : "", m.provider || ""].filter(Boolean);
  $("#resultMeta").textContent = parts.join(" · ");

  $("#resultCard").hidden = false;
  if (window.innerWidth > 880) {
    $("#resultCard").scrollIntoView({ behavior: "smooth", block: "start" });
  }
}


function idbOpen() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("nid-records", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("pending", { keyPath: "id", autoIncrement: true });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbAdd(rec) {
  return idbOpen().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction("pending", "readwrite");
    tx.objectStore("pending").add(rec);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  }));
}

function idbAll() {
  return idbOpen().then((db) => new Promise((resolve, reject) => {
    const out = [];
    const req = db.transaction("pending", "readonly").objectStore("pending").openCursor();
    req.onsuccess = () => {
      const cur = req.result;
      if (cur) { out.push({ id: cur.value.id, ...cur.value }); cur.continue(); } else resolve(out);
    };
    req.onerror = () => reject(req.error);
  }));
}

function idbDelete(id) {
  return idbOpen().then((db) => new Promise((resolve) => {
    const tx = db.transaction("pending", "readwrite");
    tx.objectStore("pending").delete(id);
    tx.oncomplete = () => resolve(true);
  }));
}

function markSaved(label, pending) {
  const m = $("#resultMeta");
  if (!m) return;
  m.textContent = m.textContent.replace(/ · (saved|saved locally|queued).*$/, "");
  m.textContent += ` · ${label}`;
  if (pending) m.title = "Will sync to GitHub when the server is reachable";
}

async function pushRecord(rec) {
  const res = await fetch("/api/save", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ image: rec.image, fields: rec.fields, meta: rec.meta }),
  });
  if (!res.ok) throw new Error("no backend");
  const body = await res.json();
  if (!body.ok) throw new Error(body.error || "save failed");
  return body;
}

async function syncPending() {
  // Push anything queued while offline / on static hosting.
  let items = [];
  try { items = await idbAll(); } catch (_) { return; }
  for (const rec of items) {
    try { await pushRecord(rec); await idbDelete(rec.id); } catch (_) { return; }
  }
}

async function saveToCloud(fields, meta) {
  if (!state.lastImageB64) return;
  const rec = { ts: new Date().toISOString(), fields, meta, image: state.lastImageB64 };
  try {
    await pushRecord(rec);
    markSaved("saved");
    return;
  } catch (_) {}
  try {
    await idbAdd(rec);
    markSaved("saved locally", true);
  } catch (_) {}
}

window.addEventListener("load", () => { setTimeout(syncPending, 1500); });

/* ---------------- export ---------------- */
function collectResultText() {
  const rows = [];
  document.querySelectorAll(".field").forEach((el) => {
    const label = (el.querySelector(".k")?.innerText || "").split("\n")[0].trim();
    const key = el.dataset.key || "";
    const suffix = key.endsWith("_en") ? " (English)" : key.endsWith("_bn") ? " (বাংলা)" : "";
    const val = (el.querySelector(".v")?.innerText || "").trim();
    if (!val || val === "Not detected" || val === "—") return;
    rows.push(`${label}${suffix}: ${val}`);
  });
  return rows.join("\n");
}

function legacyCopy(text) {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.top = "-2000px";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  ta.setSelectionRange(0, text.length);
  let ok = false;
  try { ok = document.execCommand("copy"); } catch (_) { ok = false; }
  ta.remove();
  return ok;
}

async function copyText(text) {
  // execCommand first: it is synchronous and works on mobile keyboards
  // (incl. clipboard history), while the async Clipboard API often needs
  // a fresh user gesture per call.
  if (legacyCopy(text)) return true;
  if (navigator.clipboard && window.isSecureContext) {
    try { await navigator.clipboard.writeText(text); return true; } catch (_) {}
  }
  return false;
}

function collectResultItems() {
  const items = [];
  document.querySelectorAll(".field").forEach((el) => {
    const val = (el.querySelector(".v")?.innerText || "").trim();
    if (!val || val === "Not detected" || val === "—") return;
    items.push(val);
  });
  return items;
}

$("#copyAllBtn").onclick = async () => {
  const items = collectResultItems();
  if (!items.length) { toast("Nothing to copy yet", true); return; }
  // Copy each field separately so the keyboard's clipboard history holds
  // one entry per field. Reverse order => first field ends up newest/top.
  const ordered = [...items].reverse();
  let okCount = 0;
  for (const text of ordered) {
    const ok = await copyText(text);
    if (ok) okCount += 1;
    await new Promise((r) => setTimeout(r, 60));
  }
  toast(okCount ? `Copied ${okCount} fields individually` : "Copy failed", !okCount);
};



$("#downloadBtn").onclick = () => {
  if (!state.result) return;
  const blob = new Blob([JSON.stringify({ data: state.result, meta: state.meta }, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `nid-${state.result.nid || Date.now()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
};

$("#printBtn").onclick = () => window.print();

/* ---------------- init ---------------- */
refreshStatus();
