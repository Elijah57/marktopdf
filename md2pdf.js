/*
 * md2pdf.js: converts Markdown into a pdfmake document definition.
 * Works in the browser (window.MD2PDF) and in Node (module.exports).
 * Needs `marked` (v12) and, optionally, `hljs` for code highlighting.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("marked"), require("highlight.js"));
  } else {
    root.MD2PDF = factory(root.marked, root.hljs);
  }
})(typeof self !== "undefined" ? self : this, function (markedLib, hljs) {
  "use strict";
  const marked = markedLib.marked || markedLib;

  const MM = 72 / 25.4; // millimetres -> points
  const PAGE_PT = { A4: [595.28, 841.89], LETTER: [612, 792], LEGAL: [612, 1008] };
  const PAGEBREAK_RE = /^[ \t]*---\s*pagebreak\s*---[ \t]*$/gim;

  // GitHub-like highlight colours
  const HL = {
    keyword: "#cf222e", built_in: "#8250df", type: "#953800", literal: "#0550ae",
    number: "#0550ae", string: "#0a3069", regexp: "#0a3069", symbol: "#0550ae",
    title: "#8250df", "title.class_": "#953800", "title.function_": "#8250df",
    params: "#24292f", comment: "#6e7781", doctag: "#cf222e", meta: "#0550ae",
    attr: "#0550ae", attribute: "#0550ae", name: "#116329", tag: "#116329",
    selector: "#116329", "selector-class": "#6639ba", "selector-id": "#0550ae",
    variable: "#953800", "template-variable": "#953800", property: "#0550ae",
    section: "#0550ae", bullet: "#953800", addition: "#116329", deletion: "#82071e",
    quote: "#116329", link: "#0a3069", operator: "#cf222e", punctuation: "#24292f",
  };

  const SPACES_RE = /[\u00a0\u2000-\u200a\u202f\u205f\u3000]/g;
  const ZW_RE = /[\u200b-\u200d\u2060\ufeff]/g;

  function decode(s) {
    return String(s)
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'").replace(/&#x27;/g, "'").replace(/&nbsp;/g, " ")
      .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
      .replace(/&amp;/g, "&")
      .replace(SPACES_RE, " ").replace(ZW_RE, "");
  }
  // Some web fonts ship broken glyphs for these, so normalise them
  function clean(s) { return String(s).replace(SPACES_RE, " ").replace(ZW_RE, ""); }

  // Turn highlight.js HTML (only <span class="hljs-*"> and text) into coloured runs
  function hljsRuns(html) {
    const runs = [];
    const stack = [];
    const re = /<span class="([^"]*)">|<\/span>|([^<]+)/g;
    let m;
    while ((m = re.exec(html))) {
      if (m[1] !== undefined) {
        const cls = m[1].split(/\s+/).map((c) => c.replace(/^hljs-/, "")).filter(Boolean);
        let colour = null;
        const joined = cls.join(".");
        if (HL[joined]) colour = HL[joined];
        else for (const c of cls) if (HL[c]) { colour = HL[c]; break; }
        stack.push(colour || (stack.length ? stack[stack.length - 1] : null));
      } else if (m[0] === "</span>") {
        stack.pop();
      } else {
        const colour = stack.length ? stack[stack.length - 1] : null;
        const run = { text: decode(m[2]) };
        if (colour) run.color = colour;
        runs.push(run);
      }
    }
    return runs;
  }

  function highlight(code, lang) {
    if (!hljs) return [{ text: code }];
    try {
      const out = lang && hljs.getLanguage(lang)
        ? hljs.highlight(code, { language: lang, ignoreIllegals: true })
        : null;
      return out ? hljsRuns(out.value) : [{ text: code }];
    } catch (e) {
      return [{ text: code }];
    }
  }

  function checkbox(checked, size, colour) {
    const s = size;
    const tick = checked
      ? `<path d="M${s * 0.22} ${s * 0.52} L${s * 0.42} ${s * 0.72} L${s * 0.78} ${s * 0.3}" stroke="#ffffff" stroke-width="${s * 0.14}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`
      : "";
    const fill = checked ? colour : "#ffffff";
    const stroke = checked ? colour : "#8c959f";
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}"><rect x="0.5" y="0.5" width="${s - 1}" height="${s - 1}" rx="${s * 0.2}" fill="${fill}" stroke="${stroke}" stroke-width="1"/>${tick}</svg>`,
      width: s,
      margin: [0, size * 0.18, 0, 0],
    };
  }

  function build(markdown, opts) {
    opts = Object.assign({
      pageSize: "A4", marginMm: 18, fontSize: 11,
      textColor: "#1f2328", headingColor: "#111111", linkColor: "#e5484d",
      images: {}, pageNumbers: true, title: "Document",
    }, opts || {});

    const base = opts.fontSize;
    const margin = opts.marginMm * MM;
    const [pageW, pageH] = PAGE_PT[opts.pageSize] || PAGE_PT.A4;
    const contentW = pageW - margin * 2;
    const gap = base * 0.75; // space after blocks

    // ---------- inline ----------
    function inline(tokens, style) {
      style = style || {};
      const out = [];
      for (const t of tokens || []) {
        switch (t.type) {
          case "strong": out.push(...inline(t.tokens, Object.assign({}, style, { bold: true }))); break;
          case "em": out.push(...inline(t.tokens, Object.assign({}, style, { italics: true }))); break;
          case "del": out.push(...inline(t.tokens, Object.assign({}, style, { decoration: "lineThrough" }))); break;
          case "link":
            out.push(...inline(t.tokens, Object.assign({}, style, { link: t.href, color: opts.linkColor })));
            break;
          case "codespan":
            out.push(Object.assign({}, style, { text: " " + decode(t.text) + " ", font: "Mono", fontSize: base * 0.86, background: "#eff1f3", color: style.color || "#1f2328" }));
            break;
          case "br": out.push({ text: "\n" }); break;
          case "image":
            out.push(Object.assign({}, style, { text: "[" + (t.text || "image") + "]", italics: true, color: "#6e7781" }));
            break;
          case "html": {
            const s = t.text.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "");
            if (s) out.push(Object.assign({}, style, { text: decode(s) }));
            break;
          }
          case "escape": out.push(Object.assign({}, style, { text: decode(t.text) })); break;
          case "text":
          default:
            if (t.tokens && t.tokens.length) out.push(...inline(t.tokens, style));
            else out.push(Object.assign({}, style, { text: decode(t.text != null ? t.text : t.raw || "") }));
        }
      }
      return out;
    }

    // A paragraph that is only an image becomes a block image
    function imageBlock(tok) {
      const toks = (tok.tokens || []).filter((x) => !(x.type === "text" && !x.text.trim()));
      if (toks.length !== 1 || toks[0].type !== "image") return null;
      const data = opts.images[toks[0].href];
      if (!data) return null;
      return { image: data, fit: [contentW, pageH * 0.6], alignment: "center", margin: [0, 0, 0, gap] };
    }

    // ---------- blocks ----------
    function blocks(tokens, ctx) {
      ctx = ctx || {};
      const out = [];
      for (const t of tokens || []) {
        const b = block(t, ctx);
        if (b) out.push(b);
      }
      return out;
    }

    function block(t, ctx) {
      switch (t.type) {
        case "space": return null;

        case "heading": {
          const sizes = [2, 1.55, 1.28, 1.12, 1, 0.92];
          const size = base * sizes[t.depth - 1];
          const node = {
            text: inline(t.tokens),
            fontSize: size, bold: true, color: opts.headingColor,
            lineHeight: 1.15,
            margin: [0, t.depth <= 2 ? size * 0.9 : size * 0.8, 0, t.depth <= 2 ? size * 0.35 : size * 0.3],
            headlineLevel: t.depth,
          };
          if (t.depth <= 2) {
            return {
              stack: [
                node,
                { canvas: [{ type: "line", x1: 0, y1: 0, x2: contentW - (ctx.indent || 0), y2: 0, lineWidth: t.depth === 1 ? 1.2 : 0.7, lineColor: "#d8dee4" }], margin: [0, 0, 0, gap * 0.9] },
              ],
              headlineLevel: t.depth,
              unbreakable: true,
            };
          }
          return node;
        }

        case "paragraph": {
          const img = imageBlock(t);
          if (img) return img;
          return { text: inline(t.tokens), margin: [0, 0, 0, gap] };
        }

        case "text":
          return { text: inline(t.tokens || [t]), margin: [0, 0, 0, ctx.tight ? 2 : gap] };

        case "code": {
          const runs = highlight(clean(t.text).replace(/\n$/, ""), (t.lang || "").split(/\s+/)[0]);
          return {
            table: {
              widths: ["*"],
              body: [[{ text: runs, font: "Mono", fontSize: base * 0.82, lineHeight: 1.3, color: "#24292f", preserveLeadingSpaces: true }]],
            },
            layout: {
              fillColor: () => "#f6f8fa",
              hLineColor: () => "#e1e4e8", vLineColor: () => "#e1e4e8",
              hLineWidth: () => 0.7, vLineWidth: () => 0.7,
              paddingLeft: () => 10, paddingRight: () => 10,
              paddingTop: () => 8, paddingBottom: () => 8,
            },
            margin: [0, 0, 0, gap],
          };
        }

        case "blockquote":
          return {
            table: { widths: ["*"], body: [[{ stack: blocks(t.tokens, ctx), color: "#57606a", italics: false }]] },
            layout: {
              hLineWidth: () => 0,
              vLineWidth: (i) => (i === 0 ? 3 : 0),
              vLineColor: () => opts.linkColor,
              fillColor: () => "#f9fafb",
              paddingLeft: () => 12, paddingRight: () => 10,
              paddingTop: () => 6, paddingBottom: () => 0,
            },
            margin: [0, 0, 0, gap],
          };

        case "list": {
          const items = t.items.map((it) => {
            const inner = blocks(it.tokens, { tight: !t.loose, indent: (ctx.indent || 0) + 18 });
            // trim the trailing gap of the last block inside an item
            if (inner.length) {
              const last = inner[inner.length - 1];
              if (last.margin) last.margin = [last.margin[0], last.margin[1], last.margin[2], t.loose ? gap * 0.6 : 2];
            }
            if (it.task) {
              return { columns: [checkbox(it.checked, base * 0.95, opts.linkColor), { stack: inner, width: "*" }], columnGap: 7 };
            }
            return { stack: inner };
          });
          const hasTasks = t.items.some((i) => i.task);
          const node = t.ordered ? { ol: items } : { ul: items };
          if (t.ordered && t.start && t.start !== 1) node.start = t.start;
          if (hasTasks) node.type = "none";
          node.margin = [ctx.indent ? 0 : 4, 0, 0, ctx.indent ? 0 : gap];
          node.markerColor = "#57606a";
          return node;
        }

        case "table": {
          const align = (i) => (t.align[i] === "center" ? "center" : t.align[i] === "right" ? "right" : "left");
          const header = t.header.map((c, i) => ({ text: inline(c.tokens), bold: true, alignment: align(i) }));
          const rows = t.rows.map((r) => r.map((c, i) => ({ text: inline(c.tokens), alignment: align(i) })));
          return {
            table: { headerRows: 1, widths: t.header.map(() => "*"), body: [header, ...rows], dontBreakRows: true },
            layout: {
              fillColor: (row) => (row === 0 ? "#f3f4f6" : row % 2 === 0 ? "#fafbfc" : null),
              hLineColor: () => "#d0d7de", vLineColor: () => "#d0d7de",
              hLineWidth: () => 0.7, vLineWidth: () => 0.7,
              paddingLeft: () => 7, paddingRight: () => 7,
              paddingTop: () => 4.5, paddingBottom: () => 4.5,
            },
            fontSize: base * 0.94,
            lineHeight: 1.2,
            margin: [0, 0, 0, gap],
          };
        }

        case "hr":
          return { canvas: [{ type: "line", x1: 0, y1: 0, x2: contentW - (ctx.indent || 0), y2: 0, lineWidth: 0.8, lineColor: "#d8dee4" }], margin: [0, gap * 0.6, 0, gap * 1.4] };

        case "html": {
          const s = decode(t.text.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")).trim();
          return s ? { text: s, margin: [0, 0, 0, gap] } : null;
        }

        default:
          if (t.tokens) return { text: inline(t.tokens), margin: [0, 0, 0, gap] };
          return t.text ? { text: decode(t.text), margin: [0, 0, 0, gap] } : null;
      }
    }

    // Split on ---pagebreak--- and convert each chunk
    const chunks = String(markdown || "").replace(/\r\n?/g, "\n").split(PAGEBREAK_RE);
    const content = [];
    chunks.forEach((chunk, i) => {
      const tokens = marked.lexer(chunk, { gfm: true });
      const nodes = blocks(tokens);
      if (i > 0) {
        if (nodes.length) nodes[0] = { stack: [nodes[0]], pageBreak: "before" };
        else nodes.push({ text: "", pageBreak: "before" });
      }
      content.push(...nodes);
    });
    // no extra top margin on the very first heading
    if (content[0]) {
      const first = content[0].stack ? content[0].stack[0] : content[0];
      if (first && first.margin) first.margin = [first.margin[0], 0, first.margin[2], first.margin[3]];
    }

    const dd = {
      pageSize: opts.pageSize,
      pageMargins: [margin, margin, margin, margin + (opts.pageNumbers ? 8 : 0)],
      info: { title: opts.title, creator: "MarkToPDF" },
      content,
      defaultStyle: { font: "Body", fontSize: base, lineHeight: 1.32, color: opts.textColor },
      pageBreakBefore: (node, nodesOnNextPage, nodesOnPage, previousOnPage) =>
        !!node.headlineLevel && node.startPosition && node.startPosition.top > (pageH - margin * 2) * 0.82,
    };
    if (opts.pageNumbers) {
      dd.footer = (page, pages) => ({
        text: page + " / " + pages, alignment: "center", fontSize: 8.5, color: "#8c959f",
        margin: [0, Math.max(8, margin / 2 - 4), 0, 0],
      });
    }
    return dd;
  }

  function imageUrls(markdown) {
    const urls = new Set();
    marked.lexer(String(markdown || "").replace(PAGEBREAK_RE, ""), { gfm: true });
    const walk = (tokens) => (tokens || []).forEach((t) => {
      if (t.type === "image") urls.add(t.href);
      if (t.tokens) walk(t.tokens);
      if (t.items) t.items.forEach((i) => walk(i.tokens));
    });
    walk(marked.lexer(String(markdown || ""), { gfm: true }));
    return [...urls];
  }

  return { build, imageUrls, PAGE_PT };
});
