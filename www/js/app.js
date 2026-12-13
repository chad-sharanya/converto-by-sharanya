(function (global) {
  const { detectFileFormat, formatFileSize, convertFile } = global.Converto;

  const els = {
    fileInput: document.getElementById('fileInput'),
    pickView: document.getElementById('pickView'),
    convertView: document.getElementById('convertView'),
    doneView: document.getElementById('doneView'),

    fileBadge: document.getElementById('fileBadge'),
    fileName: document.getElementById('fileName'),
    fileDetails: document.getElementById('fileDetails'),
    changeFileBtn: document.getElementById('changeFileBtn'),

    supportedControls: document.getElementById('supportedControls'),
    targetSelect: document.getElementById('targetSelect'),
    convertBtn: document.getElementById('convertBtn'),
    convertBtnText: document.getElementById('convertBtnText'),

    unsupportedBox: document.getElementById('unsupportedBox'),
    unsupportedText: document.getElementById('unsupportedText'),
    unsupportedResetBtn: document.getElementById('unsupportedResetBtn'),

    errorBox: document.getElementById('errorBox'),
    errorText: document.getElementById('errorText'),

    doneMeta: document.getElementById('doneMeta'),
    downloadBtn: document.getElementById('downloadBtn'),
    shareBtn: document.getElementById('shareBtn'),
    anotherBtn: document.getElementById('anotherBtn'),
  };

  let currentFile = null;
  let currentDetected = null;
  let currentResult = null;
  let currentDownloadUrl = null;

  function revokeDownloadUrl() {
    if (currentDownloadUrl) {
      URL.revokeObjectURL(currentDownloadUrl);
      currentDownloadUrl = null;
    }
  }

  function showView(view) {
    els.pickView.hidden = view !== 'pick';
    els.convertView.hidden = view !== 'convert';
    els.doneView.hidden = view !== 'done';
  }

  function resetApp() {
    revokeDownloadUrl();
    currentFile = null;
    currentDetected = null;
    currentResult = null;
    els.fileInput.value = '';
    els.errorBox.hidden = true;
    els.convertBtn.disabled = false;
    els.convertBtnText.textContent = 'Convert File';
    showView('pick');
  }

  async function handleSelectedFile(file) {
    if (!file) return;
    revokeDownloadUrl();
    currentFile = file;
    currentResult = null;
    els.errorBox.hidden = true;

    try {
      const detected = await detectFileFormat(file);
      currentDetected = detected;

      els.fileBadge.textContent = detected.short;
      els.fileName.textContent = file.name;

      const sizeText = formatFileSize(file.size);
      const mismatchNote = detected.extensionMismatch ? ' (auto-detected)' : '';
      els.fileDetails.textContent = `Detected: ${detected.label}${mismatchNote} • ${sizeText}`;

      if (detected.targets.length === 0) {
        els.supportedControls.hidden = true;
        els.unsupportedBox.hidden = false;
        if (detected.id === 'heic') {
          els.unsupportedText.textContent =
            'Detected a HEIC photo. Most web browsers cannot decode HEIC directly yet — on iPhone, try sharing as JPG or PNG first.';
        } else {
          els.unsupportedText.textContent =
            `Detected ${detected.label}. Local on-device conversion isn't supported for this format yet.`;
        }
      } else {
        els.unsupportedBox.hidden = true;
        els.supportedControls.hidden = false;
        els.targetSelect.innerHTML = '';

        for (const target of detected.targets) {
          const option = document.createElement('option');
          option.value = target.ext;
          option.textContent = `${target.label} (.${target.ext})`;
          els.targetSelect.appendChild(option);
        }
      }

      showView('convert');
    } catch (err) {
      els.errorText.textContent = err?.message || 'Could not read that file.';
      els.errorBox.hidden = false;
      showView('convert');
    }
  }

  async function handleConvert() {
    if (!currentFile || !currentDetected) return;
    const targetExt = els.targetSelect.value;
    if (!targetExt) return;

    els.errorBox.hidden = true;
    els.convertBtn.disabled = true;
    els.convertBtnText.textContent = 'Converting...';

    try {
      const result = await convertFile(currentFile, currentDetected, targetExt, (status) => {
        els.convertBtnText.textContent = status;
      });
      currentResult = result;
      revokeDownloadUrl();
      currentDownloadUrl = URL.createObjectURL(result.blob);

      const outSize = formatFileSize(result.blob.size);
      els.doneMeta.textContent = `${result.filename} • ${outSize}${result.note ? ` • ${result.note}` : ''}`;

      let canShareFiles = false;
      try {
        const shareFile = new File([result.blob], result.filename, { type: result.blob.type });
        canShareFiles = Boolean(navigator.canShare && navigator.canShare({ files: [shareFile] }));
      } catch {
        canShareFiles = false;
      }
      els.shareBtn.hidden = !canShareFiles;

      showView('done');
    } catch (err) {
      els.errorText.textContent = err?.message || 'Something went wrong while converting this file.';
      els.errorBox.hidden = false;
    } finally {
      els.convertBtn.disabled = false;
      els.convertBtnText.textContent = 'Convert File';
    }
  }

  function triggerDownload() {
    if (!currentDownloadUrl || !currentResult) return;
    const a = document.createElement('a');
    a.href = currentDownloadUrl;
    a.download = currentResult.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function triggerShare() {
    if (!currentResult || !navigator.share) return;
    const shareFile = new File([currentResult.blob], currentResult.filename, { type: currentResult.blob.type });
    try {
      await navigator.share({
        title: currentResult.filename,
        files: [shareFile],
      });
    } catch (err) {
      if (err?.name !== 'AbortError') {
        triggerDownload();
      }
    }
  }

  els.pickView.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      els.fileInput.click();
    }
  });

  els.fileInput.addEventListener('change', () => {
    const file = els.fileInput.files && els.fileInput.files[0];
    if (file) {
      handleSelectedFile(file);
    }
  });

  els.pickView.addEventListener('dragover', (e) => {
    e.preventDefault();
    els.pickView.classList.add('dragover');
  });
  els.pickView.addEventListener('dragleave', () => {
    els.pickView.classList.remove('dragover');
  });
  els.pickView.addEventListener('drop', (e) => {
    e.preventDefault();
    els.pickView.classList.remove('dragover');
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) handleSelectedFile(file);
  });

  els.changeFileBtn.addEventListener('click', resetApp);
  els.unsupportedResetBtn.addEventListener('click', resetApp);
  els.anotherBtn.addEventListener('click', resetApp);
  els.convertBtn.addEventListener('click', handleConvert);
  els.downloadBtn.addEventListener('click', triggerDownload);
  els.shareBtn.addEventListener('click', triggerShare);

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
})(window);
