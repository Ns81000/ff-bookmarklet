(() => {
  const g = window;
  const HOST_ID = "ff-bm-host";
  const isPreview = Boolean(g.__FF_BM_PREVIEW);
  const onTarget =
    isPreview ||
    location.hostname === "fuckingfast.co" ||
    location.hostname.endsWith(".fuckingfast.co");

  const existing = document.getElementById(HOST_ID);
  if (existing) {
    existing.style.display = "flex";
    const ta = existing.shadowRoot && existing.shadowRoot.querySelector("textarea");
    if (ta) ta.focus();
    return;
  }

  const SKIP_IDS = new Set([
    "dl",
    "static",
    "speedtest",
    "privacy",
    "contact",
    "terms",
    "login",
    "register",
    "upload",
    "favicon",
    "about",
    "help"
  ]);

  function parseLinks(raw) {
    const entries = [];
    const seen = new Set();
    let totalMatches = 0;
    const re =
      /(?:https?:\/\/)?(?:www\.)?fuckingfast\.co\/(?!dl\/|static\/)(?:f\/)?([a-zA-Z0-9]{6,})(?:#([^\s"'<>]+))?(?=[?#\s"'<>]|\/go\b|$)/gi;
    let m;
    while ((m = re.exec(raw)) !== null) {
      const id = m[1];
      if (SKIP_IDS.has(id.toLowerCase())) continue;
      totalMatches++;
      if (seen.has(id)) continue;
      seen.add(id);
      const label = m[2] ? decodeSafe(m[2]) : id;
      entries.push({ id, label, idx: entries.length });
    }
    return { entries, duplicates: Math.max(0, totalMatches - entries.length) };
  }

  function decodeSafe(s) {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  }

  function downloadTxt(lines) {
    const content = lines.join("\n") + "\n";
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "Direct_Links.txt";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  async function resolveEntry(entry) {
    if (isPreview) {
      await sleep(35 + Math.random() * 65);
      return {
        ok: true,
        url: `https://fuckingfast.co/dl/demo_${entry.id}/${encodeURIComponent(entry.label)}`
      };
    }

    const pageUrl = `https://fuckingfast.co/${entry.id}`;
    const postUrl = `/f/${entry.id}/go`;

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(postUrl, {
          method: "POST",
          credentials: "same-origin",
          redirect: "manual",
          headers: {
            "HX-Request": "true",
            "HX-Trigger": "a",
            "HX-Target": "a",
            "HX-Current-URL": pageUrl
          }
        });

        const direct = res.headers.get("HX-Redirect");
        if (res.status === 200 && direct) {
          return { ok: true, url: direct };
        }

        if (res.status === 403 || res.headers.get("Cf-Mitigated")) {
          return {
            ok: false,
            cf: true,
            reason: "403 Cloudflare challenge (reload tab & retry)"
          };
        }

        if (res.status === 429 || res.status >= 500) {
          if (attempt < 2) {
            const ra = Number(res.headers.get("Retry-After"));
            const waitMs =
              Number.isFinite(ra) && ra > 0 && ra <= 5
                ? ra * 1000
                : (attempt === 0 ? 450 : 1200) + Math.random() * 200;
            await sleep(waitMs);
            continue;
          }
          return { ok: false, reason: `HTTP ${res.status}` };
        }

        if (res.status === 200) {
          const text = await res.text();
          if (/Just a moment|cf-turnstile/i.test(text)) {
            return {
              ok: false,
              cf: true,
              reason: "Cloudflare challenge (reload tab & retry)"
            };
          }
          return { ok: false, reason: "Missing HX-Redirect header" };
        }

        return { ok: false, reason: `HTTP ${res.status}` };
      } catch (err) {
        if (attempt < 2) {
          await sleep((attempt === 0 ? 450 : 1200) + Math.random() * 200);
          continue;
        }
        return { ok: false, reason: err && err.message ? err.message : "Network error" };
      }
    }
    return { ok: false, reason: "Failed after retries" };
  }

  const host = document.createElement("div");
  host.id = HOST_ID;
  host.style.cssText =
    "position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:rgba(8,10,14,0.74);backdrop-filter:blur(4px);padding:12px;";
  const root = host.attachShadow({ mode: "open" });

  root.innerHTML = `
    <style>
      *,*::before,*::after{box-sizing:border-box}
      .card{
        width:min(560px,100%);
        max-height:calc(100vh - 24px);
        overflow:auto;
        background:#111419;
        color:#f2f0e8;
        border:1px solid #262c36;
        border-radius:14px;
        box-shadow:0 24px 60px rgba(0,0,0,0.55);
        font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;
        padding:18px;
        opacity:0;
        transform:scale(0.96) translateY(6px);
        transition:opacity 180ms cubic-bezier(0.23,1,0.32,1),transform 180ms cubic-bezier(0.23,1,0.32,1);
      }
      .card.open{opacity:1;transform:scale(1) translateY(0)}
      .card.drag{border-color:#cbff2e;box-shadow:0 0 0 2px rgba(203,255,46,0.25),0 24px 60px rgba(0,0,0,0.55)}
      .top{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px}
      .title-wrap{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
      .title{font-size:15px;font-weight:700;letter-spacing:-0.01em;margin:0}
      .badge{
        font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
        font-size:11px;
        padding:3px 8px;
        border-radius:999px;
        border:1px solid #2a313d;
        background:#181c23;
        color:#9ba6b5;
      }
      .badge.live{border-color:rgba(203,255,46,0.35);color:#cbff2e;background:rgba(203,255,46,0.08)}
      .badge.warn{border-color:rgba(255,176,32,0.4);color:#ffb020;background:rgba(255,176,32,0.08)}
      .close{
        background:#181c23;border:1px solid #2a313d;color:#aeb7c4;
        width:30px;height:30px;border-radius:8px;cursor:pointer;
        font-size:18px;line-height:1;display:inline-flex;align-items:center;justify-content:center;
        transition:transform 140ms ease-out,background-color 140ms ease,color 140ms ease;
      }
      .close:hover{background:#232933;color:#fff}
      .close:active{transform:scale(0.95)}
      .banner{
        display:none;margin-bottom:12px;padding:10px 12px;border-radius:10px;
        background:rgba(255,176,32,0.1);border:1px solid rgba(255,176,32,0.35);
        font-size:12.5px;line-height:1.45;color:#ffd27d;
        justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;
      }
      .banner.show{display:flex}
      .banner a{
        color:#0b0d10;background:#ffb020;text-decoration:none;font-weight:700;
        padding:5px 10px;border-radius:6px;font-size:12px;white-space:nowrap;
      }
      .drop{
        display:flex;align-items:center;justify-content:space-between;gap:10px;
        padding:10px 12px;margin-bottom:10px;border-radius:10px;
        border:1px dashed #333b48;background:#151920;cursor:pointer;
        font-size:12.5px;color:#b8c1ce;
        transition:border-color 150ms ease,background-color 150ms ease;
      }
      .drop:hover{border-color:#536073;background:#191e27}
      .drop strong{color:#f2f0e8}
      .drop span.hint{font-family:ui-monospace,monospace;font-size:11px;color:#7e8999}
      textarea{
        width:100%;min-height:132px;max-height:240px;resize:vertical;
        background:#0b0d10;color:#f2f0e8;border:1px solid #262c36;border-radius:10px;
        padding:10px 12px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
        font-size:12px;line-height:1.45;outline:none;
        transition:border-color 150ms ease;
      }
      textarea:focus{border-color:#cbff2e}
      .meta{
        display:flex;justify-content:space-between;align-items:center;gap:8px;
        margin:8px 0 12px;font-size:12px;color:#8e99a8;flex-wrap:wrap;
        font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
      }
      .progress-wrap{display:none;margin-bottom:12px}
      .progress-wrap.show{display:block}
      .track{height:5px;border-radius:999px;background:#1d222b;overflow:hidden;margin-bottom:6px}
      .fill{
        height:100%;width:100%;background:#cbff2e;
        transform-origin:left center;transform:scaleX(0);
        transition:transform 120ms linear;
      }
      .prog-row{
        display:flex;justify-content:space-between;font-size:11.5px;color:#aeb7c4;
        font-family:ui-monospace,monospace;
      }
      .actions{display:flex;gap:8px;flex-wrap:wrap}
      button.btn{
        border:1px solid #2b323f;background:#181c23;color:#f2f0e8;
        padding:9px 14px;border-radius:9px;font-size:13px;font-weight:600;cursor:pointer;
        transition:transform 140ms ease-out,background-color 140ms ease,opacity 140ms ease;
      }
      button.btn:active:not(:disabled){transform:scale(0.97)}
      button.btn:disabled{opacity:0.45;cursor:not-allowed}
      button.primary{
        background:#cbff2e;color:#0b0d10;border-color:#cbff2e;font-weight:700;flex:1 1 180px;
      }
      button.primary:hover:not(:disabled){background:#d9ff5c}
      button.secondary:hover:not(:disabled){background:#222833}
      button.retry{border-color:rgba(255,176,32,0.45);color:#ffb020;display:none}
      button.retry.show{display:inline-flex}
      button.retry:hover:not(:disabled){background:rgba(255,176,32,0.12)}
      .status{margin-top:10px;font-size:12.5px;min-height:18px;color:#cbd5e1}
      .status.ok{color:#cbff2e}
      .status.err{color:#ff6b57}
      .fails{
        display:none;margin-top:10px;padding:8px 10px;border-radius:9px;
        background:#161214;border:1px solid rgba(255,93,71,0.35);
        max-height:112px;overflow:auto;font-family:ui-monospace,monospace;font-size:11.5px;color:#ffb4a9;
      }
      .fails.show{display:block}
      .fails div{padding:2px 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      @media (prefers-reduced-motion:reduce){
        .card,.fill,button.btn,.close{transition:none}
      }
    </style>
    <div class="card" role="dialog" aria-modal="true" aria-label="FF Direct Link Extractor">
      <div class="top">
        <div class="title-wrap">
          <h2 class="title">FF Direct Extractor</h2>
          <span class="badge ${isPreview ? "live" : onTarget ? "live" : "warn"}">${
    isPreview ? "Preview Mode" : onTarget ? "Ready · Same-Origin" : "Open fuckingfast.co"
  }</span>
        </div>
        <button class="close" type="button" aria-label="Close">×</button>
      </div>
      <div class="banner ${onTarget ? "" : "show"}">
        <span>Open any <strong>fuckingfast.co</strong> page first, then run this bookmark so requests stay same-origin.</span>
        <a href="https://fuckingfast.co/" target="_blank" rel="noopener">Open fuckingfast.co ↗</a>
      </div>
      <label class="drop" tabindex="0">
        <span><strong>Upload .txt</strong> or drop file anywhere here</span>
        <span class="hint">Auto-runs on drop</span>
        <input type="file" accept=".txt,.text,.md,.log,text/plain" hidden>
      </label>
      <textarea placeholder="Paste fuckingfast.co links or messy page text...&#10;Ctrl+Enter to extract"></textarea>
      <div class="meta">
        <span class="count">0 links detected</span>
        <span class="clear-btn" style="cursor:pointer;text-decoration:underline;display:none">Clear</span>
      </div>
      <div class="progress-wrap">
        <div class="track"><div class="fill"></div></div>
        <div class="prog-row"><span class="prog-count">0 / 0</span><span class="prog-time">0.0s</span></div>
      </div>
      <div class="actions">
        <button class="btn primary" type="button" disabled>Extract & Download .txt</button>
        <button class="btn secondary dl-btn" type="button" style="display:none">Download .txt</button>
        <button class="btn secondary copy-btn" type="button" style="display:none">Copy All</button>
        <button class="btn retry" type="button">Retry Failed (0)</button>
      </div>
      <div class="status"></div>
      <div class="fails"></div>
    </div>
  `;

  document.body.appendChild(host);
  const card = root.querySelector(".card");
  requestAnimationFrame(() => card.classList.add("open"));

  const ta = root.querySelector("textarea");
  const fileIn = root.querySelector('input[type="file"]');
  const dropZone = root.querySelector(".drop");
  const countEl = root.querySelector(".count");
  const clearBtn = root.querySelector(".clear-btn");
  const extractBtn = root.querySelector(".primary");
  const dlBtn = root.querySelector(".dl-btn");
  const copyBtn = root.querySelector(".copy-btn");
  const retryBtn = root.querySelector(".retry");
  const progWrap = root.querySelector(".progress-wrap");
  const fillEl = root.querySelector(".fill");
  const progCount = root.querySelector(".prog-count");
  const progTime = root.querySelector(".prog-time");
  const statusEl = root.querySelector(".status");
  const failsEl = root.querySelector(".fails");
  const closeBtn = root.querySelector(".close");

  let parsed = { entries: [], duplicates: 0 };
  let resultsByIdx = [];
  let failedEntries = [];
  let running = false;

  function closeModal() {
    g.__FF_BM_PREVIEW = false;
    host.remove();
    document.removeEventListener("keydown", onKey);
  }

  function onKey(e) {
    if (e.key === "Escape") closeModal();
  }

  closeBtn.addEventListener("click", closeModal);
  host.addEventListener("click", (e) => {
    if (e.composedPath()[0] === host) closeModal();
  });
  document.addEventListener("keydown", onKey);

  function syncParsed() {
    parsed = parseLinks(ta.value);
    const n = parsed.entries.length;
    const dupNote = parsed.duplicates ? ` · ${parsed.duplicates} dupes skipped` : "";
    countEl.textContent = `${n} valid link${n === 1 ? "" : "s"} detected${dupNote}`;
    clearBtn.style.display = ta.value.trim() ? "inline" : "none";
    extractBtn.disabled = running || n === 0;
  }

  ta.addEventListener("input", syncParsed);
  ta.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !extractBtn.disabled) {
      e.preventDefault();
      runBatch(parsed.entries, false);
    }
  });

  clearBtn.addEventListener("click", () => {
    if (running) return;
    ta.value = "";
    resultsByIdx = [];
    failedEntries = [];
    progWrap.classList.remove("show");
    dlBtn.style.display = "none";
    copyBtn.style.display = "none";
    retryBtn.classList.remove("show");
    failsEl.classList.remove("show");
    statusEl.textContent = "";
    statusEl.className = "status";
    syncParsed();
    ta.focus();
  });

  dropZone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fileIn.click();
    }
  });

  async function handleFile(file) {
    if (!file || running) return;
    const text = await file.text();
    ta.value = text;
    syncParsed();
    if (parsed.entries.length > 0 && onTarget) {
      runBatch(parsed.entries, false);
    }
  }

  fileIn.addEventListener("change", () => {
    if (fileIn.files && fileIn.files[0]) handleFile(fileIn.files[0]);
    fileIn.value = "";
  });

  card.addEventListener("dragover", (e) => {
    e.preventDefault();
    card.classList.add("drag");
  });
  card.addEventListener("dragleave", (e) => {
    if (!card.contains(e.relatedTarget)) card.classList.remove("drag");
  });
  card.addEventListener("drop", (e) => {
    e.preventDefault();
    card.classList.remove("drag");
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) handleFile(file);
  });

  function getDirectUrls() {
    return resultsByIdx.filter((r) => r && r.ok).map((r) => r.url);
  }

  function renderResults(elapsedSec, autoDl) {
    const urls = getDirectUrls();
    const total = parsed.entries.length;
    failedEntries = parsed.entries.filter((_, idx) => !resultsByIdx[idx] || !resultsByIdx[idx].ok);

    if (urls.length > 0) {
      dlBtn.style.display = "inline-flex";
      copyBtn.style.display = "inline-flex";
      if (autoDl) downloadTxt(urls);
    }

    if (failedEntries.length > 0) {
      retryBtn.textContent = `Retry Failed (${failedEntries.length})`;
      retryBtn.classList.add("show");
      failsEl.innerHTML = failedEntries
        .map((e) => {
          const r = resultsByIdx[e.idx];
          const msg = r ? r.reason : "Failed";
          return `<div>✗ ${esc(e.label)} — ${esc(msg)}</div>`;
        })
        .join("");
      failsEl.classList.add("show");
    } else {
      retryBtn.classList.remove("show");
      failsEl.classList.remove("show");
    }

    if (urls.length === total && total > 0) {
      statusEl.textContent = `✓ Extracted ${urls.length}/${total} direct links in ${elapsedSec}s — Direct_Links.txt downloaded.`;
      statusEl.className = "status ok";
    } else if (urls.length > 0) {
      statusEl.textContent = `Extracted ${urls.length}/${total} links in ${elapsedSec}s (${failedEntries.length} failed — use Retry Failed).`;
      statusEl.className = "status err";
    } else {
      const cfHit = resultsByIdx.some((r) => r && r.cf);
      statusEl.textContent = cfHit
        ? "Cloudflare challenge blocked requests — reload this fuckingfast.co tab, then click Retry Failed."
        : "No direct links could be extracted.";
      statusEl.className = "status err";
    }
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  async function runBatch(queue, isRetry) {
    if (running || queue.length === 0) return;
    if (!onTarget) {
      statusEl.textContent = "Please open fuckingfast.co first and click this bookmark there.";
      statusEl.className = "status err";
      return;
    }

    running = true;
    extractBtn.disabled = true;
    retryBtn.disabled = true;
    if (!isRetry) {
      resultsByIdx = new Array(parsed.entries.length);
      dlBtn.style.display = "none";
      copyBtn.style.display = "none";
      retryBtn.classList.remove("show");
      failsEl.classList.remove("show");
    }

    progWrap.classList.add("show");
    statusEl.textContent = isRetry ? `Retrying ${queue.length} failed links...` : "Extracting direct links...";
    statusEl.className = "status";

    const t0 = performance.now();
    let done = 0;
    let cursor = 0;
    let cfStop = false;
    const totalQ = queue.length;
    const concurrency = Math.min(6, totalQ);

    function updateProg() {
      const ratio = totalQ ? done / totalQ : 1;
      fillEl.style.transform = `scaleX(${ratio})`;
      progCount.textContent = `${done} / ${totalQ}`;
      progTime.textContent = `${((performance.now() - t0) / 1000).toFixed(1)}s`;
    }

    updateProg();

    async function worker() {
      while (cursor < totalQ) {
        if (cfStop) break;
        const item = queue[cursor++];
        const res = await resolveEntry(item);
        resultsByIdx[item.idx] = res;
        if (res.cf) cfStop = true;
        done++;
        updateProg();
      }
    }

    await Promise.all(Array.from({ length: concurrency }, worker));

    if (cfStop) {
      for (const item of queue) {
        if (!resultsByIdx[item.idx]) {
          resultsByIdx[item.idx] = {
            ok: false,
            cf: true,
            reason: "Paused after Cloudflare challenge"
          };
        }
      }
      fillEl.style.transform = "scaleX(1)";
      progCount.textContent = `${done} / ${totalQ}`;
    }

    const elapsedSec = ((performance.now() - t0) / 1000).toFixed(2);
    running = false;
    extractBtn.disabled = parsed.entries.length === 0;
    retryBtn.disabled = false;
    renderResults(elapsedSec, true);
  }

  extractBtn.addEventListener("click", () => runBatch(parsed.entries, false));
  retryBtn.addEventListener("click", () => runBatch(failedEntries, true));
  dlBtn.addEventListener("click", () => {
    const urls = getDirectUrls();
    if (urls.length) downloadTxt(urls);
  });
  copyBtn.addEventListener("click", async () => {
    const urls = getDirectUrls();
    if (!urls.length) return;
    const text = urls.join("\n");
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const tmp = document.createElement("textarea");
      tmp.value = text;
      root.appendChild(tmp);
      tmp.select();
      document.execCommand("copy");
      tmp.remove();
    }
    const prev = copyBtn.textContent;
    copyBtn.textContent = "Copied!";
    setTimeout(() => {
      copyBtn.textContent = prev;
    }, 1400);
  });

  ta.focus();
})();
