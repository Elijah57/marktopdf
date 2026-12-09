(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const editor = $("editor");
  const STORE_KEY = "marktopdf:v3";

  pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

  // ---------- Fonts (embedded in the PDF) ----------
  const FS = "https://cdn.jsdelivr.net/npm/@fontsource/";
  function fontFiles(pkg, ver, noItalic) {
    const f = (w, s) => `${FS}${pkg}@${ver}/files/${pkg}-latin-${w}-${s}.woff`;
    return {
      normal: f(400, "normal"),
      bold: f(700, "normal"),
      italics: f(400, noItalic ? "normal" : "italic"),
      bolditalics: f(700, noItalic ? "normal" : "italic"),
    };
  }
  const FONTS = [
    { id: "source-serif", name: "Source Serif", css: '"Source Serif 4", Georgia, serif', files: fontFiles("source-serif-4", "5.0.19") },
    { id: "inter", name: "Inter", css: "Inter, Arial, sans-serif", files: fontFiles("inter", "5.0.18", true) },
    { id: "merriweather", name: "Merriweather", css: "Merriweather, Georgia, serif", files: fontFiles("merriweather", "5.0.13") },
    { id: "lora", name: "Lora", css: "Lora, Georgia, serif", files: fontFiles("lora", "5.0.16") },
    { id: "roboto", name: "Roboto", css: "Roboto, Arial, sans-serif", files: fontFiles("roboto", "5.0.13") },
    { id: "lato", name: "Lato", css: "Lato, Arial, sans-serif", files: fontFiles("lato", "5.0.20") },
    { id: "plex", name: "IBM Plex Sans", css: '"IBM Plex Sans", Arial, sans-serif', files: fontFiles("ibm-plex-sans", "5.0.20") },
    { id: "poppins", name: "Poppins", css: "Poppins, Arial, sans-serif", files: fontFiles("poppins", "5.0.14") },
    { id: "playfair", name: "Playfair", css: '"Playfair Display", Georgia, serif', files: fontFiles("playfair-display", "5.0.25") },
    { id: "mono", name: "Mono", css: '"Roboto Mono", ui-monospace, monospace', files: fontFiles("roboto-mono", "5.0.18") },
  ];
  const MONO_FILES = fontFiles("roboto-mono", "5.0.18");

  const SAMPLE = `# Project Report

Paste your own Markdown here. The PDF on the right updates as you type, and **Download PDF** saves it.

## Highlights

- **Bold**, *italic*, ~~strikethrough~~ and \`inline code\`
- [Links](https://example.com) stay clickable in the PDF
- Tables, task lists and code blocks

### Tasks

- [x] Draft the report
- [x] Pick a typeface
- [ ] Download the PDF

### Quarterly numbers

| Quarter | Revenue | Growth |
|---------|--------:|-------:|
| Q1      | $12,400 |    4%  |
| Q2      | $15,900 |   28%  |
| Q3      | $18,200 |   14%  |

### Code

\`\`\`python
def summarize(rows):
    total = sum(r["revenue"] for r in rows)
    return f"Total revenue: \${total:,}"
\`\`\`

> Good writing is clear thinking made visible.

1. Use the toolbar for quick formatting
2. Drop a \`.md\` file onto the editor
3. Add \`---pagebreak---\` to start a new page

---pagebreak---

## Appendix

This section starts on a new page.
`;

  // ---------- Font chips ----------
  let currentFont = FONTS[0].id;
  FONTS.forEach((f) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "font-chip";
    b.dataset.font = f.id;
    b.innerHTML = `<span class="aa" style='font-family:${f.css}'>Aa</span><span class="nm">${f.name}</span>`;
    b.addEventListener("click", () => { currentFont = f.id; markFont(); save(); schedule(0); });
    $("fonts").appendChild(b);
  });
  function markFont() {
    document.querySelectorAll(".font-chip").forEach((c) => c.setAttribute("aria-pressed", String(c.dataset.font === currentFont)));
  }

  // ---------- Persistence ----------
  const SETTINGS = ["page-size", "margin", "text-size", "c-text", "c-heading", "c-link", "filename"];
  function save() {
    try {
      const s = { md: editor.value, font: currentFont };
      SETTINGS.forEach((id) => (s[id] = $(id).value));
      localStorage.setItem(STORE_KEY, JSON.stringify(s));
    } catch (e) {}
  }
  function load() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(STORE_KEY) || "null"); } catch (e) {}
    editor.value = s && typeof s.md === "string" ? s.md : SAMPLE;
    if (s) {
      if (FONTS.some((f) => f.id === s.font)) currentFont = s.font;
      SETTINGS.forEach((id) => { if (s[id]) $(id).value = s[id]; });
    }
  }

  function updateStats() {
    const words = editor.value.trim() ? editor.value.trim().split(/\s+/).length : 0;
    $("stats").textContent = words.toLocaleString() + (words === 1 ? " word" : " words");
  }

  // ---------- Images: fetch and convert to PNG data URLs ----------
  const imageCache = new Map();
  async function loadImage(url) {
    if (imageCache.has(url)) return imageCache.get(url);
    const p = (async () => {
      try {
        if (/^data:image\/(png|jpe?g);/i.test(url)) return url;
        const res = await fetch(url, { mode: "cors" });
        if (!res.ok) return null;
        const bmp = await createImageBitmap(await res.blob());
        const c = document.createElement("canvas");
        c.width = bmp.width; c.height = bmp.height;
        c.getContext("2d").drawImage(bmp, 0, 0);
        return c.toDataURL("image/png");
      } catch (e) { return null; }
    })();
    imageCache.set(url, p);
    return p;
  }
  async function collectImages(md) {
    const out = {};
    await Promise.all(MD2PDF.imageUrls(md).map(async (u) => { const d = await loadImage(u); if (d) out[u] = d; }));
    return out;
  }

  // ---------- Build PDF ----------
  function fileName() {
    return (($("filename").value || "document").trim().replace(/[\\/:*?"<>|]+/g, "-") || "document") + ".pdf";
  }
  async function buildPdf() {
    const md = editor.value;
    const font = FONTS.find((f) => f.id === currentFont) || FONTS[0];
    const dd = MD2PDF.build(md, {
      pageSize: $("page-size").value.toUpperCase(),
      marginMm: Number($("margin").value),
      fontSize: Number($("text-size").value),
      textColor: $("c-text").value,
      headingColor: $("c-heading").value,
      linkColor: $("c-link").value,
      images: await collectImages(md),
      title: fileName().replace(/\.pdf$/, ""),
    });
    const fonts = { Body: font.files, Mono: MONO_FILES };
    return new Promise((resolve, reject) => {
      try {
        pdfMake.createPdf(dd, null, fonts).getBuffer((buf) => resolve(new Uint8Array(buf)));
      } catch (e) { reject(e); }
    });
  }

  // ---------- Live preview with pdf.js ----------
  let latestBytes = null;
  let latestUrl = null;
  let runId = 0;
  let timer = null;
  let inflight = null;

  function setStatus(kind, text) {
    $("status").className = "status" + (kind ? " " + kind : "");
    $("status-text").textContent = text;
  }

  async function renderPreview() {
    const id = ++runId;
    if (!editor.value.trim()) {
      latestBytes = null;
      $("pages").innerHTML = '<div class="empty">Paste some Markdown on the left to see your PDF here.</div>';
      setStatus("", "Empty");
      $("pdf-meta").textContent = "The preview on the right is the real PDF, so what you see is what you download.";
      return;
    }
    setStatus("busy", "Updating…");
    try {
      const bytes = await buildPdf();
      if (id !== runId) return;
      latestBytes = bytes;
      if (latestUrl) { URL.revokeObjectURL(latestUrl); latestUrl = null; }

      const pdf = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
      if (id !== runId) return;

      const container = $("pages");
      const width = Math.min(container.clientWidth || 600, 640);
      const ratio = Math.min(window.devicePixelRatio || 1, 2.5);
      const canvases = [];
      for (let n = 1; n <= pdf.numPages; n++) {
        const page = await pdf.getPage(n);
        const base = page.getViewport({ scale: 1 });
        const vp = page.getViewport({ scale: (width / base.width) * ratio });
        const c = document.createElement("canvas");
        c.width = Math.floor(vp.width);
        c.height = Math.floor(vp.height);
        c.setAttribute("aria-label", "PDF page " + n);
        await page.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
        if (id !== runId) return;
        canvases.push(c);
      }
      // swap in all pages at once so the preview doesn't flicker or jump
      const scroll = container.parentElement.scrollTop;
      container.replaceChildren(...canvases);
      container.parentElement.scrollTop = scroll;

      const kb = Math.max(1, Math.round(bytes.length / 1024));
      $("pdf-meta").textContent = `${fileName()} · ${pdf.numPages} page${pdf.numPages === 1 ? "" : "s"} · ${kb} KB`;
      setStatus("", pdf.numPages + (pdf.numPages === 1 ? " page" : " pages"));
      pdf.destroy();
    } catch (err) {
      if (id !== runId) return;
      console.error(err);
      setStatus("err", "Couldn't build PDF");
      $("pdf-meta").textContent = "Something went wrong building the PDF: " + (err && err.message ? err.message : err);
    }
  }

  function schedule(delay) {
    clearTimeout(timer);
    timer = setTimeout(() => { timer = null; inflight = renderPreview(); }, delay == null ? 450 : delay);
  }

  // ---------- Download / open ----------
  async function ensureBytes() {
    if (timer) { clearTimeout(timer); timer = null; inflight = renderPreview(); }
    if (inflight) await inflight;
    if (!latestBytes && editor.value.trim()) { inflight = renderPreview(); await inflight; }
    return latestBytes;
  }
  function pdfUrl() {
    if (!latestUrl) latestUrl = URL.createObjectURL(new Blob([latestBytes], { type: "application/pdf" }));
    return latestUrl;
  }
  $("download-pdf").addEventListener("click", async () => {
    const btn = $("download-pdf");
    btn.disabled = true; btn.classList.add("busy");
    try {
      if (!(await ensureBytes())) { editor.focus(); return; }
      const a = document.createElement("a");
      a.href = pdfUrl();
      a.download = fileName();
      document.body.appendChild(a); a.click(); a.remove();
    } finally { btn.disabled = false; btn.classList.remove("busy"); }
  });
  $("open-pdf").addEventListener("click", async () => {
    const w = window.open("", "_blank");
    if (!(await ensureBytes())) { if (w) w.close(); return; }
    if (w) w.location.href = pdfUrl(); else window.location.href = pdfUrl();
  });

  // ---------- Toolbar ----------
  function changed() { editor.dispatchEvent(new Event("input")); }
  function wrapSel(before, after, placeholder) {
    const { selectionStart: a, selectionEnd: b, value } = editor;
    const sel = value.slice(a, b) || placeholder;
    editor.focus();
    editor.setRangeText(before + sel + after, a, b, "end");
    editor.setSelectionRange(a + before.length, a + before.length + sel.length);
    changed();
  }
  function prefixLines(fn) {
    const { value } = editor;
    const a = value.lastIndexOf("\n", editor.selectionStart - 1) + 1;
    let b = value.indexOf("\n", editor.selectionEnd);
    if (b === -1) b = value.length;
    editor.focus();
    editor.setRangeText(value.slice(a, b).split("\n").map(fn).join("\n"), a, b, "end");
    changed();
  }
  function insertBlock(text) {
    const a = editor.selectionStart;
    const pre = a > 0 && editor.value[a - 1] !== "\n" ? "\n\n" : "";
    editor.focus();
    editor.setRangeText(pre + text + "\n", a, editor.selectionEnd, "end");
    changed();
  }
  const ACTIONS = {
    h1: () => prefixLines((l) => "# " + l.replace(/^#+\s*/, "")),
    h2: () => prefixLines((l) => "## " + l.replace(/^#+\s*/, "")),
    h3: () => prefixLines((l) => "### " + l.replace(/^#+\s*/, "")),
    bold: () => wrapSel("**", "**", "bold text"),
    italic: () => wrapSel("*", "*", "italic text"),
    strike: () => wrapSel("~~", "~~", "struck text"),
    code: () => wrapSel("`", "`", "code"),
    link: () => wrapSel("[", "](https://)", "link text"),
    ul: () => prefixLines((l) => "- " + l),
    ol: () => { let n = 0; prefixLines((l) => ++n + ". " + l); },
    quote: () => prefixLines((l) => "> " + l),
    table: () => insertBlock("| Column 1 | Column 2 |\n|----------|----------|\n| Cell     | Cell     |"),
    pagebreak: () => insertBlock("---pagebreak---"),
  };
  document.querySelectorAll("[data-md]").forEach((b) => b.addEventListener("click", () => ACTIONS[b.dataset.md]()));

  editor.addEventListener("keydown", (e) => {
    if (e.key === "Tab" && !e.shiftKey) { e.preventDefault(); editor.setRangeText("  ", editor.selectionStart, editor.selectionEnd, "end"); changed(); }
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "b") { e.preventDefault(); ACTIONS.bold(); }
    if (mod && e.key.toLowerCase() === "i") { e.preventDefault(); ACTIONS.italic(); }
  });

  $("clear-btn").addEventListener("click", () => { editor.value = ""; changed(); editor.focus(); });
  $("sample-btn").addEventListener("click", () => { editor.value = SAMPLE; changed(); });

  // ---------- File open / drop ----------
  function readFile(file) {
    if (!file) return;
    const r = new FileReader();
    r.onload = () => {
      editor.value = r.result;
      $("filename").value = file.name.replace(/\.(md|markdown|txt)$/i, "") || "document";
      changed();
    };
    r.readAsText(file);
  }
  $("open-btn").addEventListener("click", () => $("file-input").click());
  $("file-input").addEventListener("change", (e) => { readFile(e.target.files[0]); e.target.value = ""; });
  const pane = $("editor-pane");
  ["dragenter", "dragover"].forEach((t) => pane.addEventListener(t, (e) => { e.preventDefault(); pane.classList.add("dragging"); }));
  ["dragleave", "drop"].forEach((t) => pane.addEventListener(t, (e) => { e.preventDefault(); pane.classList.remove("dragging"); }));
  pane.addEventListener("drop", (e) => readFile(e.dataTransfer.files[0]));

  // ---------- Mobile tabs ----------
  document.querySelectorAll(".mobile-tabs button").forEach((btn) => btn.addEventListener("click", () => {
    $("panes").dataset.view = btn.dataset.view;
    document.querySelectorAll(".mobile-tabs button").forEach((b) => b.setAttribute("aria-selected", String(b === btn)));
    if (btn.dataset.view === "preview") schedule(0); // re-render at the now-visible width
  }));

  // ---------- Wire up ----------
  editor.addEventListener("input", () => { updateStats(); save(); schedule(); });
  ["page-size", "margin", "text-size"].forEach((id) => $(id).addEventListener("change", () => { save(); schedule(0); }));
  ["c-text", "c-heading", "c-link"].forEach((id) => $(id).addEventListener("change", () => { save(); schedule(0); }));
  $("filename").addEventListener("input", () => { save(); if (latestUrl) { URL.revokeObjectURL(latestUrl); latestUrl = null; } });
  let lastW = 0;
  window.addEventListener("resize", () => {
    const w = $("pages").clientWidth;
    if (Math.abs(w - lastW) > 40) { lastW = w; schedule(250); }
  });

  load();
  markFont();
  updateStats();
  lastW = $("pages").clientWidth;
  schedule(0);
})();
