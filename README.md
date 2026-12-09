# MarkToPDF

**Turn Markdown into a polished PDF in seconds, right in your browser.**

Live site: [marktopdf.netlify.app](https://marktopdf.netlify.app/)

[![MarkToPDF demo: paste Markdown, watch the PDF preview update, and download the file](assets/demo.gif)](https://marktopdf.netlify.app/)

MarkToPDF is a free, single-page web app. Paste AI output, notes or a README, pick a typeface, and watch the real PDF update as you type. When it looks right, download it. There's no sign-up and no watermark, and nothing is uploaded.

## Features

- **Live PDF preview:** the right-hand pane shows the actual PDF pages, not an HTML approximation.
- **Real, selectable text:** fonts are embedded, so the PDF stays sharp at any zoom and links stay clickable.
- **GitHub-flavoured Markdown:** headings, bold, italic, strikethrough, links, lists, task lists, blockquotes, tables and horizontal rules.
- **Syntax-highlighted code blocks** for the common languages.
- **10 typefaces:** Source Serif, Inter, Merriweather, Lora, Roboto, Lato, IBM Plex Sans, Poppins, Playfair Display and a monospace option.
- **Page options:** A4, Letter or Legal, three margin widths, three text sizes, and custom text, heading and link colours.
- **Page breaks:** put `---pagebreak---` on its own line to start a new page.
- **Page numbers** in the footer of every page.
- **Formatting toolbar** with headings, bold, italic, code, links, lists, quotes, tables and page breaks.
- **Open or drag in** a `.md` file.
- **Autosave:** your draft and settings are kept in your browser between visits.
- **Works on phones**, with tabs to switch between the editor and the preview.
- **Light and dark mode** follow your system setting.

## How to use it

1. Open [marktopdf.netlify.app](https://marktopdf.netlify.app/).
2. Paste your Markdown into the left pane, or click **Open file**.
3. Choose a typeface, page size and margins under the editor.
4. Check the PDF preview on the right.
5. Set a file name and click **Download PDF**.

## How it works

Everything runs client-side. There's no server, so your text never leaves your device.

| Step | Library |
|------|---------|
| Parse Markdown into tokens | [marked](https://marked.js.org/) |
| Highlight code blocks | [highlight.js](https://highlightjs.org/) |
| Lay out and generate the PDF | [pdfmake](https://pdfmake.github.io/) |
| Render the PDF pages for the preview | [PDF.js](https://mozilla.github.io/pdf.js/) |
| Embedded fonts | [Fontsource](https://fontsource.org/) via jsDelivr |

`md2pdf.js` walks the Markdown tokens from marked and turns each one into a pdfmake layout block. pdfmake builds the PDF, and PDF.js draws its pages onto the preview canvases. The file you download is exactly what you see.

## Project structure

| File | Purpose |
|------|---------|
| `index.html` | Landing page, editor UI and styles |
| `app.js` | Editor, live preview, settings and download logic |
| `md2pdf.js` | Converts Markdown into a pdfmake document |
| `netlify.toml` | Netlify publish settings |
| `assets/demo.gif` | Demo recording used in this README |

There's no build step and no `package.json`. Libraries and fonts load from public CDNs.

## Run it locally

Any static file server works. For example:

```bash
git clone https://github.com/Elijah57/marktopdf.git
cd marktopdf
python3 -m http.server 8000
```

Then open <http://localhost:8000>. An internet connection is needed for the CDN libraries and fonts.

## Deploy

The site deploys to Netlify straight from GitHub:

1. In Netlify, choose **Add new project**, then **Import an existing project**, then **GitHub**, and pick this repo.
2. Leave the build command empty. The publish directory is `.`, which `netlify.toml` already sets.
3. Click **Deploy**. After that, every push to `main` redeploys the site automatically.

It also works on any static host, such as GitHub Pages, Cloudflare Pages or Vercel.

## Known limitations

- Fonts cover Latin scripts only. Other scripts and emoji won't appear in the PDF.
- Inter has no italic in the font set used, so italic text in Inter comes out upright.
- Images only load if their host allows cross-origin requests (CORS). Otherwise the image's alt text is shown instead.
- The first switch to a new typeface takes a few seconds while its font downloads.

## Credits

Made with love by [K5 Technologies](https://k5technologies.netlify.app/).
