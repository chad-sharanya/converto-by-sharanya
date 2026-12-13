/**
 * Converto - Client-Side File Conversion Engine
 * Handles Image, PDF, Text/Markup, and Structured Data conversions.
 */
(function (global) {
  const Converto = (global.Converto = global.Converto || {});

  function stripExtension(filename) {
    const idx = filename.lastIndexOf('.');
    return idx > 0 ? filename.slice(0, idx) : filename;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function encodeCanvasToBmp(canvas) {
    const w = canvas.width;
    const h = canvas.height;
    const ctx = canvas.getContext('2d');
    const { data } = ctx.getImageData(0, 0, w, h);

    const rowStride = Math.ceil((w * 3) / 4) * 4;
    const pixelArraySize = rowStride * h;
    const fileSize = 54 + pixelArraySize;
    const buf = new ArrayBuffer(fileSize);
    const view = new DataView(buf);
    const bytes = new Uint8Array(buf);

    view.setUint8(0, 0x42);
    view.setUint8(1, 0x4D);
    view.setUint32(2, fileSize, true);
    view.setUint32(10, 54, true);

    view.setUint32(14, 40, true);
    view.setInt32(18, w, true);
    view.setInt32(22, h, true);
    view.setUint16(26, 1, true);
    view.setUint16(28, 24, true);
    view.setUint32(34, pixelArraySize, true);

    for (let y = 0; y < h; y++) {
      const srcRow = (h - 1 - y) * w * 4;
      const dstRow = 54 + y * rowStride;
      for (let x = 0; x < w; x++) {
        const s = srcRow + x * 4;
        const d = dstRow + x * 3;
        const alpha = data[s + 3] / 255;
        bytes[d]     = Math.round(data[s + 2] * alpha + 255 * (1 - alpha));
        bytes[d + 1] = Math.round(data[s + 1] * alpha + 255 * (1 - alpha));
        bytes[d + 2] = Math.round(data[s]     * alpha + 255 * (1 - alpha));
      }
    }

    return new Blob([buf], { type: 'image/bmp' });
  }

  async function encodeCanvasToIco(sourceCanvas) {
    const maxSide = 256;
    const scale = Math.min(1, maxSide / Math.max(sourceCanvas.width, sourceCanvas.height));
    const w = Math.max(1, Math.round(sourceCanvas.width * scale));
    const h = Math.max(1, Math.round(sourceCanvas.height * scale));

    const iconCanvas = document.createElement('canvas');
    iconCanvas.width = w;
    iconCanvas.height = h;
    const ctx = iconCanvas.getContext('2d');
    ctx.drawImage(sourceCanvas, 0, 0, w, h);

    const pngBlob = await new Promise((resolve, reject) => {
      iconCanvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to encode ICO.'))), 'image/png');
    });
    const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());

    const headerSize = 22;
    const out = new Uint8Array(headerSize + pngBytes.length);
    const view = new DataView(out.buffer);

    view.setUint16(0, 0, true);
    view.setUint16(2, 1, true);
    view.setUint16(4, 1, true);

    view.setUint8(6, w >= 256 ? 0 : w);
    view.setUint8(7, h >= 256 ? 0 : h);
    view.setUint8(8, 0);
    view.setUint8(9, 0);
    view.setUint16(10, 1, true);
    view.setUint16(12, 32, true);
    view.setUint32(14, pngBytes.length, true);
    view.setUint32(18, headerSize, true);

    out.set(pngBytes, headerSize);
    return new Blob([out], { type: 'image/x-icon' });
  }

  async function loadImageToCanvas(file, detectedId, fillWhite) {
    let blobForImage = file;
    if (detectedId === 'svg') {
      let svgText = await file.text();
      if (!/width\s*=/.test(svgText) && /viewBox\s*=\s*["']([^"']+)["']/.test(svgText)) {
        const vb = svgText.match(/viewBox\s*=\s*["']([^"']+)["']/)[1].trim().split(/[\s,]+/);
        if (vb.length === 4) {
          svgText = svgText.replace('<svg', `<svg width="${vb[2]}" height="${vb[3]}"`);
        }
      }
      blobForImage = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    }

    const url = URL.createObjectURL(blobForImage);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('This image format cannot be decoded by your browser.'));
        el.src = url;
      });

      const w = img.naturalWidth || img.width || 800;
      const h = img.naturalHeight || img.height || 800;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (fillWhite) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
      }
      ctx.drawImage(img, 0, 0, w, h);
      return canvas;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function convertImage(file, detectedId, targetExt, baseName, onProgress) {
    onProgress('Processing image...');
    const needsOpaqueBg = targetExt === 'jpg' || targetExt === 'bmp' || targetExt === 'pdf';
    const canvas = await loadImageToCanvas(file, detectedId, needsOpaqueBg);

    if (targetExt === 'pdf') {
      onProgress('Building PDF...');
      const jpegBytes = await Converto.canvasToJpegBytes(canvas, 0.92);
      const pdfBlob = Converto.createPdfFromJpegPages([{ jpegBytes, widthPx: canvas.width, heightPx: canvas.height }]);
      return {
        blob: pdfBlob,
        filename: `${baseName}.pdf`,
        note: `${canvas.width} × ${canvas.height} px embedded in PDF`,
      };
    }

    if (targetExt === 'bmp') {
      return {
        blob: encodeCanvasToBmp(canvas),
        filename: `${baseName}.bmp`,
        note: `${canvas.width} × ${canvas.height} px BMP`,
      };
    }

    if (targetExt === 'ico') {
      return {
        blob: await encodeCanvasToIco(canvas),
        filename: `${baseName}.ico`,
        note: 'Icon packaged cleanly',
      };
    }

    const mimeMap = {
      png: 'image/png',
      jpg: 'image/jpeg',
      webp: 'image/webp',
    };
    const mime = mimeMap[targetExt];
    const quality = targetExt === 'png' ? undefined : 0.92;
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(`Browser could not export ${targetExt.toUpperCase()}.`))), mime, quality);
    });

    return {
      blob,
      filename: `${baseName}.${targetExt}`,
      note: `${canvas.width} × ${canvas.height} px`,
    };
  }

  function parseCsv(text) {
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const next = text[i + 1];

      if (inQuotes) {
        if (ch === '"' && next === '"') {
          field += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === ',') {
          row.push(field);
          field = '';
        } else if (ch === '\r' && next === '\n') {
          row.push(field);
          rows.push(row);
          row = [];
          field = '';
          i++;
        } else if (ch === '\n' || ch === '\r') {
          row.push(field);
          rows.push(row);
          row = [];
          field = '';
        } else {
          field += ch;
        }
      }
    }
    if (field.length > 0 || row.length > 0) {
      row.push(field);
      rows.push(row);
    }
    return rows.filter(r => r.some(cell => cell !== ''));
  }

  function csvToObjects(rows) {
    if (rows.length === 0) return [];
    if (rows.length === 1) return [rows[0]];
    const headers = rows[0].map((h, idx) => (h.trim() ? h.trim() : `column_${idx + 1}`));
    return rows.slice(1).map((r) => {
      const obj = {};
      headers.forEach((h, idx) => {
        obj[h] = r[idx] ?? '';
      });
      return obj;
    });
  }

  function toCsvCell(val) {
    const str = val === null || val === undefined
      ? ''
      : typeof val === 'object'
        ? JSON.stringify(val)
        : String(val);
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function jsonToRows(parsed) {
    if (Array.isArray(parsed)) {
      if (parsed.length === 0) return [['(empty)']];
      if (typeof parsed[0] === 'object' && parsed[0] !== null && !Array.isArray(parsed[0])) {
        const keys = [];
        for (const item of parsed) {
          if (item && typeof item === 'object') {
            for (const k of Object.keys(item)) {
              if (!keys.includes(k)) keys.push(k);
            }
          }
        }
        const rows = [keys];
        for (const item of parsed) {
          rows.push(keys.map(k => (item && typeof item === 'object' ? item[k] ?? '' : '')));
        }
        return rows;
      }
      return [['value'], ...parsed.map(v => [v])];
    }
    if (typeof parsed === 'object' && parsed !== null) {
      return [['key', 'value'], ...Object.entries(parsed).map(([k, v]) => [k, v])];
    }
    return [['value'], [parsed]];
  }

  function rowsToHtml(rows, title) {
    const head = rows[0] || [];
    const body = rows.slice(1);
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 24px; color: #111827; background: #f9fafb; }
  h1 { font-size: 20px; margin-bottom: 16px; }
  .wrap { overflow-x: auto; background: #fff; border-radius: 12px; border: 1px solid #e5e7eb; }
  table { border-collapse: collapse; width: 100%; font-size: 14px; }
  th, td { text-align: left; padding: 10px 14px; border-bottom: 1px solid #e5e7eb; }
  th { background: #f3f4f6; font-weight: 600; }
  tr:last-child td { border-bottom: none; }
</style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <div class="wrap">
    <table>
      <thead><tr>${head.map(c => `<th>${escapeHtml(c)}</th>`).join('')}</tr></thead>
      <tbody>${body.map(r => `<tr>${head.map((_, i) => `<td>${escapeHtml(r[i] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody>
    </table>
  </div>
</body>
</html>`;
  }

  function markdownToHtmlBody(md) {
    const lines = md.replace(/\r\n/g, '\n').split('\n');
    const html = [];
    let inCode = false;
    let inList = false;

    const inline = (s) => {
      return escapeHtml(s)
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.+?)\*/g, '<em>$1</em>')
        .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
    };

    for (const line of lines) {
      if (line.trim().startsWith('```')) {
        if (inList) { html.push('</ul>'); inList = false; }
        if (!inCode) { html.push('<pre><code>'); inCode = true; }
        else { html.push('</code></pre>'); inCode = false; }
        continue;
      }
      if (inCode) {
        html.push(escapeHtml(line));
        continue;
      }
      const heading = line.match(/^(#{1,6})\s+(.*)$/);
      if (heading) {
        if (inList) { html.push('</ul>'); inList = false; }
        const lvl = heading[1].length;
        html.push(`<h${lvl}>${inline(heading[2])}</h${lvl}>`);
        continue;
      }
      const listMatch = line.match(/^\s*[-*+]\s+(.*)$/);
      if (listMatch) {
        if (!inList) { html.push('<ul>'); inList = true; }
        html.push(`<li>${inline(listMatch[1])}</li>`);
        continue;
      }
      if (inList) { html.push('</ul>'); inList = false; }
      if (!line.trim()) {
        html.push('');
      } else if (line.trim().startsWith('> ')) {
        html.push(`<blockquote>${inline(line.trim().slice(2))}</blockquote>`);
      } else {
        html.push(`<p>${inline(line)}</p>`);
      }
    }
    if (inList) html.push('</ul>');
    if (inCode) html.push('</code></pre>');
    return html.join('\n');
  }

  function wrapStyledHtml(bodyHtml, title) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; max-width: 740px; margin: 32px auto; padding: 0 20px; line-height: 1.65; color: #111827; }
  pre, code { background: #f3f4f6; border-radius: 6px; font-family: ui-monospace, monospace; }
  code { padding: 2px 6px; font-size: 0.9em; }
  pre { padding: 14px; overflow-x: auto; }
  blockquote { border-left: 3px solid #2563eb; padding-left: 14px; color: #4b5563; margin-left: 0; }
</style>
</head>
<body>
${bodyHtml}
</body>
</html>`;
  }

  function htmlToPlainText(htmlStr) {
    const doc = new DOMParser().parseFromString(htmlStr, 'text/html');
    doc.querySelectorAll('script, style').forEach(el => el.remove());
    return (doc.body?.innerText || doc.body?.textContent || '').trim();
  }

  function htmlToMarkdown(htmlStr) {
    const doc = new DOMParser().parseFromString(htmlStr, 'text/html');
    doc.querySelectorAll('script, style').forEach(el => el.remove());

    function walk(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        return node.textContent;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return '';
      const tag = node.tagName.toLowerCase();
      const inner = Array.from(node.childNodes).map(walk).join('');
      switch (tag) {
        case 'h1': return `\n# ${inner.trim()}\n\n`;
        case 'h2': return `\n## ${inner.trim()}\n\n`;
        case 'h3': return `\n### ${inner.trim()}\n\n`;
        case 'h4': return `\n#### ${inner.trim()}\n\n`;
        case 'p':  return `${inner.trim()}\n\n`;
        case 'br': return `\n`;
        case 'strong':
        case 'b':  return `**${inner.trim()}**`;
        case 'em':
        case 'i':  return `*${inner.trim()}*`;
        case 'code': return node.parentElement?.tagName.toLowerCase() === 'pre' ? inner : `\`${inner}\``;
        case 'pre': return `\n\`\`\`\n${inner.trim()}\n\`\`\`\n\n`;
        case 'a': {
          const href = node.getAttribute('href') || '';
          return `[${inner.trim()}](${href})`;
        }
        case 'li': return `- ${inner.trim()}\n`;
        case 'ul':
        case 'ol': return `\n${inner}\n`;
        case 'blockquote': return `\n> ${inner.trim()}\n\n`;
        default: return inner;
      }
    }
    return walk(doc.body || doc.documentElement).replace(/\n{3,}/g, '\n\n').trim();
  }

  async function renderTextToPng(text, title) {
    const width = 1080;
    const padding = 72;
    const maxWidth = width - padding * 2;
    const lineHeight = 36;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    ctx.font = '24px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

    const wrapped = [];
    for (const raw of text.split(/\r?\n/)) {
      if (!raw.trim()) { wrapped.push(''); continue; }
      const words = raw.split(/(\s+)/);
      let current = '';
      for (const part of words) {
        const test = current + part;
        if (ctx.measureText(test).width > maxWidth && current.trim()) {
          wrapped.push(current.trimEnd());
          current = part.trimStart();
        } else {
          current = test;
        }
      }
      if (current) wrapped.push(current.trimEnd());
    }

    const maxLines = 120;
    const visible = wrapped.slice(0, maxLines);
    if (wrapped.length > maxLines) visible.push('... (truncated for PNG preview; use PDF for all pages)');

    const height = Math.max(480, padding * 2 + 64 + visible.length * lineHeight);
    canvas.width = width;
    canvas.height = height;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);

    let y = padding + 28;
    ctx.fillStyle = '#111827';
    ctx.font = 'bold 32px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText(title, padding, y);
    y += 28;

    ctx.strokeStyle = '#E5E7EB';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(padding, y);
    ctx.lineTo(width - padding, y);
    ctx.stroke();
    y += 42;

    ctx.fillStyle = '#1F2937';
    ctx.font = '24px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    for (const line of visible) {
      if (line) ctx.fillText(line, padding, y);
      y += lineHeight;
    }

    return await new Promise((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to export PNG.'))), 'image/png');
    });
  }

  async function convertFile(file, detected, targetExt, onProgress = () => {}) {
    const baseName = stripExtension(file.name) || 'converted';
    const sourceId = detected.id;

    if (sourceId === 'pdf') {
      return Converto.convertPdf(file, targetExt, baseName, onProgress);
    }

    if (detected.category === 'image') {
      return convertImage(file, sourceId, targetExt, baseName, onProgress);
    }

    if (sourceId === 'csv' || sourceId === 'json') {
      onProgress('Reading data...');
      const rawText = await file.text();
      let rows;
      if (sourceId === 'csv') {
        rows = parseCsv(rawText);
      } else {
        const parsed = JSON.parse(rawText);
        rows = jsonToRows(parsed);
      }

      if (targetExt === 'json') {
        const objs = csvToObjects(rows);
        const out = JSON.stringify(objs, null, 2);
        return {
          blob: new Blob([out], { type: 'application/json;charset=utf-8' }),
          filename: `${baseName}.json`,
          note: `${objs.length} record${objs.length === 1 ? '' : 's'} converted`,
        };
      }

      if (targetExt === 'csv') {
        const out = rows.map(r => r.map(toCsvCell).join(',')).join('\n');
        return {
          blob: new Blob([out], { type: 'text/csv;charset=utf-8' }),
          filename: `${baseName}.csv`,
          note: `${rows.length} row${rows.length === 1 ? '' : 's'} converted`,
        };
      }

      if (targetExt === 'html') {
        const out = rowsToHtml(rows, baseName);
        return {
          blob: new Blob([out], { type: 'text/html;charset=utf-8' }),
          filename: `${baseName}.html`,
          note: 'Formatted as HTML table',
        };
      }

      if (targetExt === 'txt') {
        const out = rows.map(r => r.join(' | ')).join('\n');
        return {
          blob: new Blob([out], { type: 'text/plain;charset=utf-8' }),
          filename: `${baseName}.txt`,
          note: 'Converted to plain text',
        };
      }

      if (targetExt === 'pdf') {
        onProgress('Generating PDF...');
        const lines = rows.map(r => r.join('  |  '));
        const pdfBlob = await Converto.renderLinesToPdf(lines, baseName);
        return {
          blob: pdfBlob,
          filename: `${baseName}.pdf`,
          note: 'Formatted into PDF document',
        };
      }
    }

    if (detected.category === 'text') {
      onProgress('Reading text...');
      const rawText = await file.text();

      let plainText = rawText;
      if (sourceId === 'html') {
        plainText = htmlToPlainText(rawText);
      }

      if (targetExt === 'txt') {
        return {
          blob: new Blob([plainText], { type: 'text/plain;charset=utf-8' }),
          filename: `${baseName}.txt`,
          note: 'Converted to plain text',
        };
      }

      if (targetExt === 'md') {
        const mdOut = sourceId === 'html' ? htmlToMarkdown(rawText) : rawText;
        return {
          blob: new Blob([mdOut], { type: 'text/markdown;charset=utf-8' }),
          filename: `${baseName}.md`,
          note: 'Converted to Markdown',
        };
      }

      if (targetExt === 'html') {
        let bodyHtml;
        if (sourceId === 'md') {
          bodyHtml = markdownToHtmlBody(rawText);
        } else {
          bodyHtml = rawText
            .split(/\r?\n\r?\n/)
            .map(p => `<p>${escapeHtml(p).replace(/\r?\n/g, '<br />')}</p>`)
            .join('\n');
        }
        const htmlOut = wrapStyledHtml(bodyHtml, baseName);
        return {
          blob: new Blob([htmlOut], { type: 'text/html;charset=utf-8' }),
          filename: `${baseName}.html`,
          note: 'Converted to clean HTML',
        };
      }

      if (targetExt === 'png') {
        onProgress('Rendering image...');
        const pngBlob = await renderTextToPng(plainText, baseName);
        return {
          blob: pngBlob,
          filename: `${baseName}.png`,
          note: 'Rendered text snapshot as PNG',
        };
      }

      if (targetExt === 'pdf') {
        onProgress('Generating PDF...');
        const pdfBlob = await Converto.renderLinesToPdf(plainText.split(/\r?\n/), baseName);
        return {
          blob: pdfBlob,
          filename: `${baseName}.pdf`,
          note: 'Generated PDF document',
        };
      }
    }

    throw new Error(`Converting ${detected.short} to ${targetExt.toUpperCase()} is not supported yet.`);
  }

  Converto.convertFile = convertFile;
  Converto.parseCsv = parseCsv;
})(window);
