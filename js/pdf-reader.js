/**
 * Converto - PDF Reader & Renderer
 * Converts PDF files to PNG, JPG, WEBP, or TXT.
 */
(function (global) {
  const Converto = (global.Converto = global.Converto || {});

  const PDFJS_CDN_SOURCES = [
    {
      lib: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs',
      worker: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs',
    },
    {
      lib: 'https://unpkg.com/pdfjs-dist@4.10.38/build/pdf.min.mjs',
      worker: 'https://unpkg.com/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs',
    },
  ];

  let cachedPdfJs = null;

  async function loadPdfJs() {
    if (cachedPdfJs) return cachedPdfJs;

    for (const src of PDFJS_CDN_SOURCES) {
      try {
        const mod = await import(src.lib);
        if (mod && mod.getDocument) {
          mod.GlobalWorkerOptions.workerSrc = src.worker;
          cachedPdfJs = mod;
          return cachedPdfJs;
        }
      } catch {
        // Try next source
      }
    }
    throw new Error(
      'Could not load the PDF engine. Please check your internet connection so Converto can load PDF support.'
    );
  }

  function fallbackExtractPdfText(bytes) {
    const raw = new TextDecoder('latin1').decode(bytes);
    const blocks = raw.match(/BT[\s\S]*?ET/g);
    if (!blocks || blocks.length === 0) return '';

    const out = [];
    for (const block of blocks) {
      const matches = block.matchAll(/\(([^()]*)\)\s*Tj|\[([^\]]*)\]\s*TJ/g);
      let line = '';
      for (const m of matches) {
        if (m[1]) {
          line += m[1].replace(/\\([()\\])/g, '$1');
        } else if (m[2]) {
          const inner = m[2].matchAll(/\(([^()]*)\)/g);
          for (const p of inner) {
            line += p[1].replace(/\\([()\\])/g, '$1');
          }
        }
      }
      if (line.trim()) out.push(line.trim());
    }
    return out.join('\n');
  }

  async function convertPdf(file, targetExt, baseName, onProgress = () => {}) {
    const buffer = await file.arrayBuffer();
    const data = new Uint8Array(buffer);

    if (targetExt === 'txt') {
      onProgress('Reading PDF text...');
      try {
        const pdfjs = await loadPdfJs();
        const doc = await pdfjs.getDocument({ data }).promise;
        const pagesText = [];
        for (let p = 1; p <= doc.numPages; p++) {
          onProgress(`Extracting page ${p} of ${doc.numPages}...`);
          const page = await doc.getPage(p);
          const content = await page.getTextContent();
          let lastY = null;
          const pageLines = [];
          let currentLine = '';
          for (const item of content.items) {
            const y = item.transform ? Math.round(item.transform[5]) : null;
            if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
              pageLines.push(currentLine.trimEnd());
              currentLine = '';
            }
            currentLine += item.str + (item.hasEOL ? '\n' : ' ');
            lastY = y;
          }
          if (currentLine.trim()) pageLines.push(currentLine.trimEnd());
          pagesText.push(`--- Page ${p} ---\n${pageLines.join('\n')}`);
        }
        const text = pagesText.join('\n\n') || '(No selectable text found in this PDF.)';
        return {
          blob: new Blob([text], { type: 'text/plain;charset=utf-8' }),
          filename: `${baseName}.txt`,
          note: `Extracted text from ${doc.numPages} page${doc.numPages > 1 ? 's' : ''}`,
        };
      } catch (err) {
        const fallbackText = fallbackExtractPdfText(data);
        if (fallbackText.trim()) {
          return {
            blob: new Blob([fallbackText], { type: 'text/plain;charset=utf-8' }),
            filename: `${baseName}.txt`,
            note: 'Extracted plain text offline',
          };
        }
        throw err;
      }
    }

    onProgress('Loading PDF engine...');
    const pdfjs = await loadPdfJs();
    onProgress('Opening PDF...');
    const doc = await pdfjs.getDocument({ data }).promise;

    const mimeMap = {
      png: 'image/png',
      jpg: 'image/jpeg',
      webp: 'image/webp',
    };
    const mime = mimeMap[targetExt] || 'image/png';
    const quality = targetExt === 'png' ? undefined : 0.92;
    const rendered = [];

    for (let p = 1; p <= doc.numPages; p++) {
      onProgress(`Rendering page ${p} of ${doc.numPages}...`);
      const page = await doc.getPage(p);
      const baseVp = page.getViewport({ scale: 1 });
      const maxDim = Math.max(baseVp.width, baseVp.height);
      const scale = Math.min(2.0, maxDim > 0 ? 1800 / maxDim : 1.5);
      const viewport = page.getViewport({ scale: Math.max(1.0, scale) });

      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport }).promise;

      const blob = await new Promise((resolve, reject) => {
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to render PDF page.'))), mime, quality);
      });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      rendered.push({
        blob,
        bytes,
        name: `${baseName}-page-${String(p).padStart(2, '0')}.${targetExt}`,
      });
    }

    if (rendered.length === 1) {
      return {
        blob: rendered[0].blob,
        filename: `${baseName}.${targetExt}`,
        note: 'Converted 1 page',
      };
    }

    onProgress('Packaging pages...');
    const zipBlob = Converto.createZipBlob(rendered.map(r => ({ name: r.name, bytes: r.bytes })));
    return {
      blob: zipBlob,
      filename: `${baseName}-${targetExt}-pages.zip`,
      note: `Converted ${rendered.length} pages into a ZIP archive`,
    };
  }

  Converto.convertPdf = convertPdf;
})(window);
