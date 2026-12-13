/**
 * Converto - Pure JS PDF 1.4 Generator
 * Builds valid multi-page PDFs completely offline using /DCTDecode JPEG streams.
 */
(function (global) {
  const Converto = (global.Converto = global.Converto || {});
  const encoder = new TextEncoder();

  function strBytes(str) {
    return encoder.encode(str);
  }

  function concatUint8Arrays(chunks) {
    let total = 0;
    for (const c of chunks) total += c.length;
    const out = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      out.set(c, offset);
      offset += c.length;
    }
    return out;
  }

  function createPdfFromJpegPages(pages) {
    if (!pages || pages.length === 0) {
      throw new Error('No pages provided to PDF generator.');
    }

    const pageCount = pages.length;
    const objects = [];
    const pageKidsRefs = [];
    for (let i = 0; i < pageCount; i++) {
      pageKidsRefs.push(`${3 + i * 3} 0 R`);
    }

    objects.push(strBytes('<< /Type /Catalog /Pages 2 0 R >>'));
    objects.push(strBytes(`<< /Type /Pages /Kids [ ${pageKidsRefs.join(' ')} ] /Count ${pageCount} >>`));

    for (let i = 0; i < pageCount; i++) {
      const { jpegBytes, widthPx, heightPx } = pages[i];
      const contentObjId = 4 + i * 3;
      const imageObjId = 5 + i * 3;

      const maxPt = 842;
      let ptW = widthPx * 0.75;
      let ptH = heightPx * 0.75;
      if (ptW > maxPt || ptH > maxPt) {
        const ratio = Math.min(maxPt / ptW, maxPt / ptH);
        ptW = ptW * ratio;
        ptH = ptH * ratio;
      }
      ptW = Math.max(72, Math.round(ptW * 100) / 100);
      ptH = Math.max(72, Math.round(ptH * 100) / 100);

      const contentStream = `q\n${ptW} 0 0 ${ptH} 0 0 cm\n/Im${i} Do\nQ\n`;
      const contentBytes = strBytes(contentStream);

      const pageDict =
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptW} ${ptH}] ` +
        `/Resources << /XObject << /Im${i} ${imageObjId} 0 R >> >> ` +
        `/Contents ${contentObjId} 0 R >>`;

      const contentObj = concatUint8Arrays([
        strBytes(`<< /Length ${contentBytes.length} >>\nstream\n`),
        contentBytes,
        strBytes('\nendstream'),
      ]);

      const imgHeader =
        `<< /Type /XObject /Subtype /Image /Width ${widthPx} /Height ${heightPx} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`;

      const imageObj = concatUint8Arrays([
        strBytes(imgHeader),
        jpegBytes,
        strBytes('\nendstream'),
      ]);

      objects.push(strBytes(pageDict));
      objects.push(contentObj);
      objects.push(imageObj);
    }

    const chunks = [];
    chunks.push(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2D, 0x31, 0x2E, 0x34, 0x0A, 0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));
    let offset = chunks[0].length;
    const offsets = [0];

    for (let i = 0; i < objects.length; i++) {
      offsets.push(offset);
      const header = strBytes(`${i + 1} 0 obj\n`);
      const footer = strBytes('\nendobj\n');
      chunks.push(header, objects[i], footer);
      offset += header.length + objects[i].length + footer.length;
    }

    const xrefStart = offset;
    let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= objects.length; i++) {
      xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    const trailer =
      `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n` +
      `startxref\n${xrefStart}\n%%EOF\n`;

    chunks.push(strBytes(xref + trailer));
    const pdfBytes = concatUint8Arrays(chunks);
    return new Blob([pdfBytes], { type: 'application/pdf' });
  }

  async function canvasToJpegBytes(canvas, quality = 0.92) {
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to encode canvas as JPEG.'))), 'image/jpeg', quality);
    });
    return new Uint8Array(await blob.arrayBuffer());
  }

  async function renderLinesToPdf(lines, title = '') {
    const pageW = 1240;
    const pageH = 1754;
    const marginX = 92;
    const marginTop = 96;
    const marginBottom = 96;
    const maxWidth = pageW - marginX * 2;
    const lineHeight = 34;
    const font = '22px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    const titleFont = 'bold 30px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

    const measureCanvas = document.createElement('canvas');
    const mctx = measureCanvas.getContext('2d');
    mctx.font = font;

    const wrappedLines = [];
    for (const raw of lines) {
      const line = String(raw ?? '').replace(/\t/g, '  ');
      if (!line.trim()) {
        wrappedLines.push('');
        continue;
      }
      const words = line.split(/(\s+)/);
      let current = '';
      for (const part of words) {
        const test = current + part;
        if (mctx.measureText(test).width > maxWidth && current.trim()) {
          wrappedLines.push(current.trimEnd());
          current = part.trimStart();
        } else {
          current = test;
        }
      }
      if (current) wrappedLines.push(current.trimEnd());
    }

    if (wrappedLines.length === 0) wrappedLines.push('');

    const pages = [];
    let lineIndex = 0;
    let pageNum = 0;

    while (lineIndex < wrappedLines.length || pageNum === 0) {
      const canvas = document.createElement('canvas');
      canvas.width = pageW;
      canvas.height = pageH;
      const ctx = canvas.getContext('2d');

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, pageW, pageH);

      let y = marginTop;
      if (pageNum === 0 && title) {
        ctx.fillStyle = '#111827';
        ctx.font = titleFont;
        ctx.fillText(title, marginX, y);
        y += 48;
        ctx.strokeStyle = '#E5E7EB';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(marginX, y - 16);
        ctx.lineTo(pageW - marginX, y - 16);
        ctx.stroke();
        y += 16;
      }

      ctx.fillStyle = '#1F2937';
      ctx.font = font;

      while (lineIndex < wrappedLines.length && y + lineHeight <= pageH - marginBottom) {
        const textLine = wrappedLines[lineIndex++];
        if (textLine) {
          ctx.fillText(textLine, marginX, y);
        }
        y += lineHeight;
      }

      ctx.fillStyle = '#9CA3AF';
      ctx.font = '18px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText(`Page ${pageNum + 1}`, pageW - marginX - 70, pageH - 46);

      const jpegBytes = await canvasToJpegBytes(canvas, 0.9);
      pages.push({ jpegBytes, widthPx: pageW, heightPx: pageH });
      pageNum++;
    }

    return createPdfFromJpegPages(pages);
  }

  Converto.createPdfFromJpegPages = createPdfFromJpegPages;
  Converto.canvasToJpegBytes = canvasToJpegBytes;
  Converto.renderLinesToPdf = renderLinesToPdf;
})(window);
