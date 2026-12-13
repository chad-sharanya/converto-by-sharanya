/**
 * Converto - Automatic File Format Detector
 * Inspects binary magic bytes first, then text/structure heuristics,
 * falling back to MIME type and extension.
 */
(function (global) {
  const Converto = (global.Converto = global.Converto || {});

  const FORMAT_META = {
    pdf:  { id: 'pdf',  label: 'PDF Document',      short: 'PDF',  ext: 'pdf',  mime: 'application/pdf', category: 'document' },
    png:  { id: 'png',  label: 'PNG Image',         short: 'PNG',  ext: 'png',  mime: 'image/png',       category: 'image' },
    jpg:  { id: 'jpg',  label: 'JPG Image',         short: 'JPG',  ext: 'jpg',  mime: 'image/jpeg',      category: 'image' },
    webp: { id: 'webp', label: 'WebP Image',        short: 'WEBP', ext: 'webp', mime: 'image/webp',      category: 'image' },
    gif:  { id: 'gif',  label: 'GIF Image',         short: 'GIF',  ext: 'gif',  mime: 'image/gif',       category: 'image' },
    bmp:  { id: 'bmp',  label: 'BMP Image',         short: 'BMP',  ext: 'bmp',  mime: 'image/bmp',       category: 'image' },
    ico:  { id: 'ico',  label: 'ICO Icon',          short: 'ICO',  ext: 'ico',  mime: 'image/x-icon',    category: 'image' },
    svg:  { id: 'svg',  label: 'SVG Vector',        short: 'SVG',  ext: 'svg',  mime: 'image/svg+xml',   category: 'image' },
    heic: { id: 'heic', label: 'HEIC Image',        short: 'HEIC', ext: 'heic', mime: 'image/heic',      category: 'unsupported_image' },
    avif: { id: 'avif', label: 'AVIF Image',        short: 'AVIF', ext: 'avif', mime: 'image/avif',      category: 'image' },
    txt:  { id: 'txt',  label: 'Plain Text',        short: 'TXT',  ext: 'txt',  mime: 'text/plain',      category: 'text' },
    md:   { id: 'md',   label: 'Markdown',          short: 'MD',   ext: 'md',   mime: 'text/markdown',   category: 'text' },
    html: { id: 'html', label: 'HTML Webpage',      short: 'HTML', ext: 'html', mime: 'text/html',       category: 'text' },
    csv:  { id: 'csv',  label: 'CSV Spreadsheet',   short: 'CSV',  ext: 'csv',  mime: 'text/csv',        category: 'data' },
    json: { id: 'json', label: 'JSON Data',         short: 'JSON', ext: 'json', mime: 'application/json',category: 'data' },
    xml:  { id: 'xml',  label: 'XML Document',      short: 'XML',  ext: 'xml',  mime: 'application/xml', category: 'text' },
    docx: { id: 'docx', label: 'Word Document',     short: 'DOCX', ext: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', category: 'unsupported' },
    xlsx: { id: 'xlsx', label: 'Excel Spreadsheet', short: 'XLSX', ext: 'xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', category: 'unsupported' },
    zip:  { id: 'zip',  label: 'ZIP Archive',       short: 'ZIP',  ext: 'zip',  mime: 'application/zip', category: 'unsupported' },
    mp4:  { id: 'mp4',  label: 'MP4 Video',         short: 'MP4',  ext: 'mp4',  mime: 'video/mp4',       category: 'unsupported' },
    mp3:  { id: 'mp3',  label: 'MP3 Audio',         short: 'MP3',  ext: 'mp3',  mime: 'audio/mpeg',      category: 'unsupported' },
    wav:  { id: 'wav',  label: 'WAV Audio',         short: 'WAV',  ext: 'wav',  mime: 'audio/wav',       category: 'unsupported' },
  };

  const CONVERSION_MAP = {
    jpg:  ['pdf', 'png', 'webp', 'bmp', 'ico'],
    png:  ['pdf', 'jpg', 'webp', 'bmp', 'ico'],
    webp: ['pdf', 'png', 'jpg', 'bmp', 'ico'],
    gif:  ['pdf', 'png', 'jpg', 'webp', 'bmp'],
    bmp:  ['pdf', 'png', 'jpg', 'webp', 'ico'],
    ico:  ['png', 'jpg', 'webp', 'pdf'],
    svg:  ['png', 'jpg', 'webp', 'pdf'],
    avif: ['png', 'jpg', 'webp', 'pdf'],

    pdf:  ['png', 'jpg', 'webp', 'txt'],

    txt:  ['pdf', 'html', 'md', 'png'],
    md:   ['pdf', 'html', 'txt', 'png'],
    html: ['pdf', 'txt', 'md', 'png'],
    xml:  ['txt', 'pdf', 'html'],

    csv:  ['json', 'html', 'txt', 'pdf'],
    json: ['csv', 'html', 'txt', 'pdf'],
  };

  function bytesMatch(bytes, offset, signature) {
    if (bytes.length < offset + signature.length) return false;
    for (let i = 0; i < signature.length; i++) {
      if (bytes[offset + i] !== signature[i]) return false;
    }
    return true;
  }

  function asciiAt(bytes, offset, length) {
    if (bytes.length < offset + length) return '';
    let out = '';
    for (let i = 0; i < length; i++) {
      out += String.fromCharCode(bytes[offset + i]);
    }
    return out;
  }

  function getExtension(filename = '') {
    const parts = filename.toLowerCase().trim().split('.');
    if (parts.length < 2) return '';
    const ext = parts.pop();
    return ext === 'jpeg' ? 'jpg' : ext;
  }

  function isLikelyText(bytes) {
    if (bytes.length === 0) return true;
    if (bytesMatch(bytes, 0, [0xEF, 0xBB, 0xBF])) return true;
    let suspicious = 0;
    const limit = Math.min(bytes.length, 4096);
    for (let i = 0; i < limit; i++) {
      const b = bytes[i];
      if (b === 0) return false;
      if (b < 0x09 || (b > 0x0D && b < 0x20 && b !== 0x1B)) {
        suspicious++;
      }
    }
    return suspicious / limit < 0.05;
  }

  function detectCsv(text) {
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).slice(0, 8);
    if (lines.length < 2) return false;
    const countCommas = (line) => {
      let count = 0;
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        if (line[i] === '"') inQuotes = !inQuotes;
        else if (line[i] === ',' && !inQuotes) count++;
      }
      return count;
    };
    const first = countCommas(lines[0]);
    if (first < 1) return false;
    let matching = 0;
    for (let i = 1; i < lines.length; i++) {
      if (countCommas(lines[i]) === first) matching++;
    }
    return matching >= Math.max(1, lines.length - 2);
  }

  function detectMarkdown(text, ext) {
    if (ext === 'md' || ext === 'markdown') return true;
    const patterns = [
      /^#{1,6}\s+.+/m,
      /```[\s\S]*?```/,
      /\[.+?\]\(.+?\)/,
      /^\s*[-*+]\s+.+/m,
      /\*\*.+?\*\*/,
    ];
    let score = 0;
    for (const rx of patterns) {
      if (rx.test(text)) score++;
    }
    return score >= 2;
  }

  async function detectFileFormat(file) {
    const ext = getExtension(file.name);
    const slice = file.slice(0, 8192);
    const buffer = await slice.arrayBuffer();
    const bytes = new Uint8Array(buffer);

    let detectedId = null;
    let detectedBy = 'signature';

    if (bytesMatch(bytes, 0, [0x25, 0x50, 0x44, 0x46, 0x2D])) {
      detectedId = 'pdf';
    } else if (bytesMatch(bytes, 0, [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])) {
      detectedId = 'png';
    } else if (bytesMatch(bytes, 0, [0xFF, 0xD8, 0xFF])) {
      detectedId = 'jpg';
    } else if (asciiAt(bytes, 0, 4) === 'RIFF' && asciiAt(bytes, 8, 4) === 'WEBP') {
      detectedId = 'webp';
    } else if (asciiAt(bytes, 0, 6) === 'GIF87a' || asciiAt(bytes, 0, 6) === 'GIF89a') {
      detectedId = 'gif';
    } else if (bytesMatch(bytes, 0, [0x42, 0x4D])) {
      detectedId = 'bmp';
    } else if (bytesMatch(bytes, 0, [0x00, 0x00, 0x01, 0x00])) {
      detectedId = 'ico';
    } else if (asciiAt(bytes, 4, 4) === 'ftyp') {
      const brand = asciiAt(bytes, 8, 4).toLowerCase();
      if (brand.startsWith('hei') || brand === 'mif1' || brand === 'msf1') {
        detectedId = 'heic';
      } else if (brand === 'avif' || brand === 'avis') {
        detectedId = 'avif';
      } else if (brand.startsWith('mp4') || brand === 'isom' || brand === 'm4v ' || brand === 'qt  ') {
        detectedId = 'mp4';
      }
    } else if (bytesMatch(bytes, 0, [0x50, 0x4B, 0x03, 0x04])) {
      const headerStr = asciiAt(bytes, 0, Math.min(bytes.length, 2048));
      if (headerStr.includes('word/') || ext === 'docx') detectedId = 'docx';
      else if (headerStr.includes('xl/') || ext === 'xlsx') detectedId = 'xlsx';
      else detectedId = 'zip';
    } else if (asciiAt(bytes, 0, 3) === 'ID3' || (bytes.length > 2 && bytes[0] === 0xFF && (bytes[1] & 0xE0) === 0xE0)) {
      detectedId = 'mp3';
    } else if (asciiAt(bytes, 0, 4) === 'RIFF' && asciiAt(bytes, 8, 4) === 'WAVE') {
      detectedId = 'wav';
    }

    if (!detectedId && isLikelyText(bytes)) {
      detectedBy = 'content';
      const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes).trim();
      const lower = text.toLowerCase();

      if (lower.startsWith('<svg') || (lower.startsWith('<?xml') && lower.includes('<svg'))) {
        detectedId = 'svg';
      } else if (lower.startsWith('<!doctype html') || lower.startsWith('<html') || (lower.includes('<body') && lower.includes('</'))) {
        detectedId = 'html';
      } else if (lower.startsWith('<?xml')) {
        detectedId = 'xml';
      } else if (ext === 'json' || text.startsWith('{') || text.startsWith('[')) {
        try {
          if (file.size <= 2 * 1024 * 1024) {
            const fullText = await file.text();
            JSON.parse(fullText);
            detectedId = 'json';
          } else if (ext === 'json') {
            detectedId = 'json';
          }
        } catch {
          // Not valid JSON
        }
      }

      if (!detectedId) {
        if (ext === 'csv' || detectCsv(text)) {
          detectedId = 'csv';
        } else if (detectMarkdown(text, ext)) {
          detectedId = 'md';
        } else if (ext === 'html' || ext === 'htm') {
          detectedId = 'html';
        } else if (ext === 'svg') {
          detectedId = 'svg';
        } else {
          detectedId = 'txt';
        }
      }
    }

    if (!detectedId) {
      detectedBy = 'extension';
      if (ext && FORMAT_META[ext]) {
        detectedId = ext;
      } else if (file.type) {
        const match = Object.values(FORMAT_META).find(m => m.mime === file.type);
        if (match) detectedId = match.id;
      }
    }

    const meta = detectedId && FORMAT_META[detectedId]
      ? FORMAT_META[detectedId]
      : {
          id: ext || 'unknown',
          label: ext ? `${ext.toUpperCase()} File` : 'Unknown File',
          short: (ext || '?').toUpperCase(),
          ext: ext || 'bin',
          mime: file.type || 'application/octet-stream',
          category: 'unsupported',
        };

    const targetIds = CONVERSION_MAP[meta.id] || [];
    const targets = targetIds.map(id => FORMAT_META[id]).filter(Boolean);

    return {
      ...meta,
      detectedBy,
      originalExt: ext,
      extensionMismatch: Boolean(ext && meta.ext && ext !== meta.ext && !(ext === 'htm' && meta.ext === 'html') && !(ext === 'markdown' && meta.ext === 'md')),
      targets,
    };
  }

  function formatFileSize(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  Converto.FORMAT_META = FORMAT_META;
  Converto.detectFileFormat = detectFileFormat;
  Converto.formatFileSize = formatFileSize;
})(window);
