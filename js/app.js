(() => {
  const S = window.AppState;
  const Ops = window.ImageOps;
  const R = window.Renderer;
  const Recent = window.RecentStore;

  const dom = {
    canvas: document.getElementById('mainCanvas'),
    viewport: document.getElementById('canvasViewport'),
    emptyState: document.getElementById('emptyState'),
    dropOverlay: document.getElementById('dropOverlay'),
    fileInput: document.getElementById('fileInput'),
    btnOpenFiles: document.getElementById('btnOpenFiles'),
    btnEmptyOpen: document.getElementById('btnEmptyOpen'),
    btnLoadDemo: document.getElementById('btnLoadDemo'),
    btnPaste: document.getElementById('btnPaste'),
    btnOpenRecent: document.getElementById('btnOpenRecent'),
    btnUndo: document.getElementById('btnUndo'),
    btnRedo: document.getElementById('btnRedo'),
    btnZoomOut: document.getElementById('btnZoomOut'),
    btnZoomIn: document.getElementById('btnZoomIn'),
    btnZoomFit: document.getElementById('btnZoomFit'),
    nextLabelBadge: document.getElementById('nextLabelBadge'),
    docDimsPill: document.getElementById('docDimsPill'),
    docDimsValue: document.getElementById('docDimsValue'),
    btnCopyImage: document.getElementById('btnCopyImage'),
    btnDownload: document.getElementById('btnDownload'),
    btnDownloadJpg: document.getElementById('btnDownloadJpg'),
    btnRotateLeft: document.getElementById('btnRotateLeft'),
    btnRotateRight: document.getElementById('btnRotateRight'),
    btnFlipH: document.getElementById('btnFlipH'),
    btnFlipV: document.getElementById('btnFlipV'),
    cropBar: document.getElementById('cropBar'),
    btnApplyCrop: document.getElementById('btnApplyCrop'),
    btnCancelCrop: document.getElementById('btnCancelCrop'),
    splineBar: document.getElementById('splineBar'),
    splineHintText: document.getElementById('splineHintText'),
    btnFinishSpline: document.getElementById('btnFinishSpline'),
    btnCancelSpline: document.getElementById('btnCancelSpline'),
    styleStrip: document.getElementById('styleStrip'),
    styleStripHandle: document.getElementById('styleStripHandle'),
    styleStripResize: document.getElementById('styleStripResize'),
    btnResetStylePanel: document.getElementById('btnResetStylePanel'),
    chkAutoSnap: document.getElementById('chkAutoSnap'),
    batchBar: document.getElementById('batchBar'),
    batchThumbList: document.getElementById('batchThumbList'),
    btnExportAll: document.getElementById('btnExportAll'),
    continueSeqWrap: document.getElementById('continueSeqWrap'),
    chkContinueSeq: document.getElementById('chkContinueSeq'),
    sequenceFormat: document.getElementById('sequenceFormat'),
    btnClearMarks: document.getElementById('btnClearMarks'),
    marksList: document.getElementById('marksList'),
    btnCopyPrompt: document.getElementById('btnCopyPrompt'),
    promptPreview: document.getElementById('promptPreview'),
    btnResetPhoto: document.getElementById('btnResetPhoto'),
    rangeRotateFine: document.getElementById('rangeRotateFine'),
    valRotateFine: document.getElementById('valRotateFine'),
    rangeBrightness: document.getElementById('rangeBrightness'),
    valBrightness: document.getElementById('valBrightness'),
    rangeContrast: document.getElementById('rangeContrast'),
    valContrast: document.getElementById('valContrast'),
    btnAutoEnhance: document.getElementById('btnAutoEnhance'),
    inlineEditor: document.getElementById('inlineEditor'),
    inlineLabelBadge: document.getElementById('inlineLabelBadge'),
    inlineLabelInput: document.getElementById('inlineLabelInput'),
    inlineNoteInput: document.getElementById('inlineNoteInput'),
    btnInlineSave: document.getElementById('btnInlineSave'),
    btnInlineDelete: document.getElementById('btnInlineDelete'),
    textBoxOverlay: document.getElementById('textBoxOverlay'),
    btnShortcuts: document.getElementById('btnShortcuts'),
    shortcutsModal: document.getElementById('shortcutsModal'),
    btnCloseShortcuts: document.getElementById('btnCloseShortcuts'),
    refreshModal: document.getElementById('refreshModal'),
    refreshModalTitle: document.getElementById('refreshModalTitle'),
    refreshModalMsg: document.getElementById('refreshModalMsg'),
    btnCloseRefreshModal: document.getElementById('btnCloseRefreshModal'),
    btnRefreshExportPng: document.getElementById('btnRefreshExportPng'),
    btnRefreshExportJpg: document.getElementById('btnRefreshExportJpg'),
    btnRefreshDiscard: document.getElementById('btnRefreshDiscard'),
    btnRefreshCancel: document.getElementById('btnRefreshCancel'),
    recentModal: document.getElementById('recentModal'),
    recentList: document.getElementById('recentList'),
    btnCloseRecentModal: document.getElementById('btnCloseRecentModal'),
    btnClearRecent: document.getElementById('btnClearRecent'),
    toast: document.getElementById('toast'),
  };

  let interaction = null;
  let draftMark = null;
  let splineDraft = null;
  let snapGuide = null;
  let spaceDown = false;
  let inlineEditingMarkId = null;
  let toastTimer = null;
  let adjustSnapshotPending = false;
  let bypassUnloadPrompt = false;
  let pendingModalAction = { mode: 'refresh', docId: null };
  const recentSaveTimers = new Map();

  function scheduleRecentSave(doc = S.activeDoc) {
    if (!Recent || !doc) return;
    const prevTimer = recentSaveTimers.get(doc.id);
    if (prevTimer) clearTimeout(prevTimer);
    recentSaveTimers.set(
      doc.id,
      setTimeout(() => {
        recentSaveTimers.delete(doc.id);
        Recent.saveDoc(doc);
      }, 350)
    );
  }

  const origCommitSnapshot = S.commitSnapshot.bind(S);
  S.commitSnapshot = (doc = S.activeDoc) => {
    origCommitSnapshot(doc);
    scheduleRecentSave(doc);
  };

  function showToast(msg) {
    dom.toast.textContent = msg;
    dom.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      dom.toast.classList.add('hidden');
    }, 2200);
  }

  function screenToImage(clientX, clientY) {
    const doc = S.activeDoc;
    const rect = dom.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    if (!doc) return { x: 0, y: 0, sx, sy };
    return {
      x: (sx - doc.view.panX) / doc.view.zoom,
      y: (sy - doc.view.panY) / doc.view.zoom,
      sx,
      sy,
    };
  }

  function imageToScreen(ix, iy) {
    const doc = S.activeDoc;
    const rect = dom.canvas.getBoundingClientRect();
    if (!doc) return { x: rect.left, y: rect.top };
    return {
      x: rect.left + ix * doc.view.zoom + doc.view.panX,
      y: rect.top + iy * doc.view.zoom + doc.view.panY,
    };
  }

  function fitImageToViewport(doc = S.activeDoc) {
    if (!doc) return;
    closeTextBoxEditor(true);
    const rect = dom.canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    const pad = 44;
    const availW = Math.max(40, rect.width - pad * 2);
    const availH = Math.max(40, rect.height - pad * 2);
    const zoom = Math.min(availW / doc.baseCanvas.width, availH / doc.baseCanvas.height, 2);
    doc.view.zoom = Math.max(0.05, zoom);
    doc.view.panX = (rect.width - doc.baseCanvas.width * doc.view.zoom) / 2;
    doc.view.panY = (rect.height - doc.baseCanvas.height * doc.view.zoom) / 2;
    doc.view.fitted = true;
    updateZoomReadout();
    requestRender();
  }

  function zoomAt(factor, clientX, clientY) {
    const doc = S.activeDoc;
    if (!doc) return;
    closeTextBoxEditor(true);
    const rect = dom.canvas.getBoundingClientRect();
    const cx = clientX != null ? clientX - rect.left : rect.width / 2;
    const cy = clientY != null ? clientY - rect.top : rect.height / 2;

    const oldZoom = doc.view.zoom;
    const newZoom = Math.max(0.08, Math.min(10, oldZoom * factor));
    const ratio = newZoom / oldZoom;

    doc.view.panX = cx - (cx - doc.view.panX) * ratio;
    doc.view.panY = cy - (cy - doc.view.panY) * ratio;
    doc.view.zoom = newZoom;
    doc.view.fitted = false;
    updateZoomReadout();
    requestRender();
  }

  function updateZoomReadout() {
    const doc = S.activeDoc;
    dom.btnZoomFit.textContent = doc ? `${Math.round(doc.view.zoom * 100)}%` : '100%';
  }

  function requestRender() {
    requestAnimationFrame(() => {
      R.renderViewport(dom.canvas, S.activeDoc, S, draftMark, snapGuide);
    });
  }

  function setTool(tool) {
    closeTextBoxEditor(true);
    if (splineDraft && tool !== 'spline') {
      finishSplineDraft(true);
    }
    const prevTool = S.tool;
    if (prevTool === 'crop' && tool !== 'crop') {
      S.cropRect = null;
    }
    if (tool === 'reference' && prevTool !== 'reference') {
      S.lineStyle = 'dashed';
    } else if (prevTool === 'reference' && (tool === 'dimension' || tool === 'arrow' || tool === 'rect')) {
      S.lineStyle = 'solid';
    }
    S.tool = tool;
    if (tool === 'crop' && S.activeDoc) {
      initCropRect();
    }
    updateUI();
    requestRender();
  }

  function initCropRect() {
    const doc = S.activeDoc;
    if (!doc) return;
    const w = doc.baseCanvas.width;
    const h = doc.baseCanvas.height;
    const marginX = Math.round(w * 0.08);
    const marginY = Math.round(h * 0.08);
    let cw = Math.max(20, w - marginX * 2);
    let ch = Math.max(20, h - marginY * 2);

    if (S.cropRatio !== 'free') {
      const r = Number(S.cropRatio);
      if (cw / ch > r) cw = ch * r;
      else ch = cw / r;
    }

    S.cropRect = {
      x: Math.round((w - cw) / 2),
      y: Math.round((h - ch) / 2),
      w: Math.round(cw),
      h: Math.round(ch),
    };
  }

  function snapEndpoint(x1, y1, x2, y2, forceShift) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy);
    if (dist < 4) return { x: x2, y: y2, snapped: false };

    const angle = Math.atan2(dy, dx);
    if (forceShift) {
      const step = Math.PI / 4; // 45 deg
      const snappedAngle = Math.round(angle / step) * step;
      return {
        x: x1 + dist * Math.cos(snappedAngle),
        y: y1 + dist * Math.sin(snappedAngle),
        snapped: true,
      };
    }

    if (S.autoSnap) {
      const tol = (4 * Math.PI) / 180; // 4 degrees
      const cardinals = [0, Math.PI / 2, Math.PI, -Math.PI, -Math.PI / 2];
      for (const c of cardinals) {
        if (Math.abs(angle - c) <= tol) {
          return {
            x: Math.abs(Math.cos(c)) < 0.01 ? x1 : x2,
            y: Math.abs(Math.sin(c)) < 0.01 ? y1 : y2,
            snapped: true,
          };
        }
      }
    }

    return { x: x2, y: y2, snapped: false };
  }

  function pointToSegmentDist(px, py, x1, y1, x2, y2) {
    const l2 = (x2 - x1) ** 2 + (y2 - y1) ** 2;
    if (l2 === 0) return Math.hypot(px - x1, py - y1);
    let t = ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (x1 + t * (x2 - x1)), py - (y1 + t * (y2 - y1)));
  }

  function pointToCurveDist(px, py, x1, y1, cx, cy, x2, y2) {
    const steps = 16;
    let minD = Infinity;
    let prevX = x1;
    let prevY = y1;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const omt = 1 - t;
      const qx = omt * omt * x1 + 2 * omt * t * cx + t * t * x2;
      const qy = omt * omt * y1 + 2 * omt * t * cy + t * t * y2;
      const d = pointToSegmentDist(px, py, prevX, prevY, qx, qy);
      if (d < minD) minD = d;
      prevX = qx;
      prevY = qy;
    }
    return minD;
  }

  function pointToSplineDist(px, py, points) {
    const sampled = R.sampleSplinePoints(points, 12);
    if (sampled.length < 2) return Infinity;
    let minD = Infinity;
    for (let i = 1; i < sampled.length; i++) {
      const d = pointToSegmentDist(px, py, sampled[i - 1].x, sampled[i - 1].y, sampled[i].x, sampled[i].y);
      if (d < minD) minD = d;
    }
    return minD;
  }

  function hitTestTextBoxHandle(m, ix, iy, tol) {
    const rx = Math.min(m.x1, m.x2);
    const ry = Math.min(m.y1, m.y2);
    const rw = Math.abs(m.x2 - m.x1);
    const rh = Math.abs(m.y2 - m.y1);
    const handles = [
      { id: 'nw', x: rx, y: ry },
      { id: 'n', x: rx + rw / 2, y: ry },
      { id: 'ne', x: rx + rw, y: ry },
      { id: 'e', x: rx + rw, y: ry + rh / 2 },
      { id: 'se', x: rx + rw, y: ry + rh },
      { id: 's', x: rx + rw / 2, y: ry + rh },
      { id: 'sw', x: rx, y: ry + rh },
      { id: 'w', x: rx, y: ry + rh / 2 },
    ];
    for (const h of handles) {
      if (Math.hypot(ix - h.x, iy - h.y) <= tol) return h.id;
    }
    if (ix >= rx && ix <= rx + rw && iy >= ry && iy <= ry + rh) {
      return 'body';
    }
    return null;
  }

  function hitTestMarks(ix, iy) {
    const doc = S.activeDoc;
    if (!doc) return null;
    const tol = 12 / doc.view.zoom;
    const labelTol = 26 / doc.view.zoom;

    for (let i = doc.marks.length - 1; i >= 0; i--) {
      const m = doc.marks[i];

      if (m.type === 'text') {
        if (typeof m.x2 === 'number' && typeof m.y2 === 'number') {
          const hitPart = hitTestTextBoxHandle(m, ix, iy, tol);
          if (hitPart) return { mark: m, part: hitPart };
        } else {
          const lc = R.getLabelCenter(m);
          if (Math.hypot(ix - lc.x, iy - lc.y) <= labelTol * 1.3) {
            return { mark: m, part: 'body' };
          }
        }
        continue;
      }

      // Check spline point handles before label pill
      if (m.type === 'spline' && Array.isArray(m.points)) {
        for (let idx = 0; idx < m.points.length; idx++) {
          if (Math.hypot(ix - m.points[idx].x, iy - m.points[idx].y) <= tol * 1.2) {
            return { mark: m, part: 'splinePt', ptIndex: idx };
          }
        }
      }

      // Check curve bend handle before label pill
      if (m.type === 'curved' && typeof m.cx === 'number' && typeof m.cy === 'number') {
        if (Math.hypot(ix - m.cx, iy - m.cy) <= tol * 1.25) {
          return { mark: m, part: 'cp' };
        }
      }

      // Check label pill first so user can drag labelOffset cleanly
      if (m.label) {
        const lc = R.getLabelCenter(m);
        if (Math.hypot(ix - lc.x, iy - lc.y) <= labelTol) {
          return { mark: m, part: 'label' };
        }
      }

      if (m.type !== 'spline') {
        if (Math.hypot(ix - m.x1, iy - m.y1) <= tol) {
          return { mark: m, part: 'p1' };
        }
        if (Math.hypot(ix - m.x2, iy - m.y2) <= tol) {
          return { mark: m, part: 'p2' };
        }
      }

      if (m.type === 'rect') {
        const rx1 = Math.min(m.x1, m.x2);
        const rx2 = Math.max(m.x1, m.x2);
        const ry1 = Math.min(m.y1, m.y2);
        const ry2 = Math.max(m.y1, m.y2);
        const nearH = (Math.abs(iy - ry1) <= tol || Math.abs(iy - ry2) <= tol) && ix >= rx1 - tol && ix <= rx2 + tol;
        const nearV = (Math.abs(ix - rx1) <= tol || Math.abs(ix - rx2) <= tol) && iy >= ry1 - tol && iy <= ry2 + tol;
        if (nearH || nearV) return { mark: m, part: 'body' };
      } else if (m.type === 'curved') {
        const cx = typeof m.cx === 'number' ? m.cx : (m.x1 + m.x2) / 2;
        const cy = typeof m.cy === 'number' ? m.cy : (m.y1 + m.y2) / 2;
        const d = pointToCurveDist(ix, iy, m.x1, m.y1, cx, cy, m.x2, m.y2);
        if (d <= tol) return { mark: m, part: 'body' };
      } else if (m.type === 'spline') {
        const d = pointToSplineDist(ix, iy, m.points || []);
        if (d <= tol) return { mark: m, part: 'body' };
      } else {
        const d = pointToSegmentDist(ix, iy, m.x1, m.y1, m.x2, m.y2);
        if (d <= tol) return { mark: m, part: 'body' };
      }
    }
    return null;
  }

  function hitTestCrop(ix, iy) {
    const r = S.cropRect;
    const doc = S.activeDoc;
    if (!r || !doc) return null;
    const tol = 14 / doc.view.zoom;
    const handles = [
      { id: 'nw', x: r.x, y: r.y },
      { id: 'n', x: r.x + r.w / 2, y: r.y },
      { id: 'ne', x: r.x + r.w, y: r.y },
      { id: 'e', x: r.x + r.w, y: r.y + r.h / 2 },
      { id: 'se', x: r.x + r.w, y: r.y + r.h },
      { id: 's', x: r.x + r.w / 2, y: r.y + r.h },
      { id: 'sw', x: r.x, y: r.y + r.h },
      { id: 'w', x: r.x, y: r.y + r.h / 2 },
    ];
    for (const h of handles) {
      if (Math.hypot(ix - h.x, iy - h.y) <= tol) return h.id;
    }
    if (ix >= r.x && ix <= r.x + r.w && iy >= r.y && iy <= r.y + r.h) {
      return 'move';
    }
    return 'new';
  }

  function openTextBoxEditor(mark) {
    const doc = S.activeDoc;
    if (!doc || !mark || mark.type !== 'text') return;
    if (typeof mark.x2 !== 'number' || typeof mark.y2 !== 'number') {
      openInlineEditor(mark, 200, 200);
      return;
    }

    closeInlineEditor();
    S.editingTextBoxId = mark.id;
    S.selectedMarkId = mark.id;

    const rx = Math.min(mark.x1, mark.x2);
    const ry = Math.min(mark.y1, mark.y2);
    const rw = Math.max(24, Math.abs(mark.x2 - mark.x1));
    const rh = Math.max(20, Math.abs(mark.y2 - mark.y1));

    const topLeft = imageToScreen(rx, ry);
    const zoom = doc.view.zoom;
    const tm = R.getTextBoxMetrics(
      doc.baseCanvas.width,
      doc.baseCanvas.height,
      mark.labelSize || mark.size || 'md'
    );

    const el = dom.textBoxOverlay;
    el.dataset.origText = mark.label || '';
    el.value = mark.label || '';
    el.style.left = `${topLeft.x}px`;
    el.style.top = `${topLeft.y}px`;
    el.style.width = `${Math.max(60, rw * zoom)}px`;
    el.style.height = `${Math.max(32, rh * zoom)}px`;
    el.style.fontSize = `${Math.max(10, tm.fontSize * zoom)}px`;
    el.style.padding = `${Math.max(3, tm.padY * zoom)}px ${Math.max(4, tm.padX * zoom)}px`;
    el.style.color = mark.color || '#facc15';
    el.style.borderColor = '#3b82f6';
    el.classList.remove('hidden');
    requestRender();
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }

  function closeTextBoxEditor(save = true, skipSidebarRebuild = false) {
    if (!S.editingTextBoxId) return;
    const doc = S.activeDoc;
    const markId = S.editingTextBoxId;
    S.editingTextBoxId = null;

    const el = dom.textBoxOverlay;
    const origText = el.dataset.origText || '';
    const nextText = el.value;
    el.classList.add('hidden');

    if (doc && save) {
      const m = doc.marks.find((x) => x.id === markId);
      if (m && nextText !== origText) {
        m.label = nextText;
        S.commitSnapshot(doc);
      }
    }
    if (!skipSidebarRebuild) {
      updateUI();
    } else {
      renderPromptPreview();
      renderBatchBar();
    }
    requestRender();
  }

  function autoSizeNote(el) {
    el.style.height = 'auto';
    const nextH = Math.max(24, el.scrollHeight + 2);
    el.style.height = `${Math.min(110, nextH)}px`;
    el.style.overflowY = nextH > 110 ? 'auto' : 'hidden';
  }

  function openInlineEditor(mark, screenX, screenY) {
    if (!mark) return;
    inlineEditingMarkId = mark.id;
    const isLockedLabel = Boolean(mark.autoGenerated);
    if (isLockedLabel) {
      dom.inlineLabelBadge.textContent = `Dimension ${mark.label || ''}`;
      dom.inlineLabelBadge.classList.remove('hidden');
      dom.inlineLabelInput.classList.add('hidden');
    } else {
      dom.inlineLabelBadge.classList.add('hidden');
      dom.inlineLabelInput.classList.remove('hidden');
      dom.inlineLabelInput.value = mark.label || '';
    }
    dom.inlineNoteInput.value = mark.note || '';
    dom.inlineEditor.classList.remove('hidden');

    const pad = 12;
    const left = Math.min(window.innerWidth - 256, Math.max(pad, screenX - 110));
    const top = Math.min(window.innerHeight - 160, Math.max(pad, screenY + 14));
    dom.inlineEditor.style.left = `${left}px`;
    dom.inlineEditor.style.top = `${top}px`;

    if (isLockedLabel) {
      dom.inlineNoteInput.focus();
      dom.inlineNoteInput.setSelectionRange(dom.inlineNoteInput.value.length, dom.inlineNoteInput.value.length);
    } else {
      dom.inlineLabelInput.focus();
      dom.inlineLabelInput.select();
    }
  }

  function closeInlineEditor() {
    inlineEditingMarkId = null;
    dom.inlineEditor.classList.add('hidden');
  }

  function saveInlineEditor() {
    const doc = S.activeDoc;
    if (!doc || !inlineEditingMarkId) {
      closeInlineEditor();
      return;
    }
    const m = doc.marks.find((item) => item.id === inlineEditingMarkId);
    if (m) {
      const nextLabel = m.autoGenerated ? m.label : dom.inlineLabelInput.value.trim();
      const nextNote = dom.inlineNoteInput.value;
      if (nextLabel !== (m.label || '') || nextNote !== (m.note || '')) {
        if (!m.autoGenerated) m.label = nextLabel || m.label;
        m.note = nextNote;
        S.commitSnapshot(doc);
      }
    }
    closeInlineEditor();
    updateUI();
    requestRender();
  }

  function updateUI() {
    const doc = S.activeDoc;
    const hasDoc = Boolean(doc);

    dom.emptyState.classList.toggle('hidden', hasDoc);
    dom.styleStrip.classList.toggle('hidden', !hasDoc || S.tool === 'crop');
    if (hasDoc && S.tool !== 'crop') clampStylePanel();
    dom.cropBar.classList.toggle('hidden', !hasDoc || S.tool !== 'crop');
    dom.splineBar.classList.toggle('hidden', !hasDoc || !splineDraft);
    if (splineDraft) {
      const n = splineDraft.points.length;
      dom.splineHintText.textContent = `${n} point${n === 1 ? '' : 's'} • Click more, or Double-click / Enter / Right-click to finish`;
    }

    dom.btnUndo.disabled = !S.canUndo(doc);
    dom.btnRedo.disabled = !S.canRedo(doc);
    dom.btnCopyImage.disabled = !hasDoc;
    dom.btnDownload.disabled = !hasDoc;
    dom.btnDownloadJpg.disabled = !hasDoc;
    dom.btnClearMarks.disabled = !hasDoc || doc.marks.length === 0;
    dom.btnCopyPrompt.disabled = !hasDoc || doc.marks.length === 0;
    dom.btnResetPhoto.disabled = !hasDoc;
    dom.btnAutoEnhance.disabled = !hasDoc;
    dom.btnFlipV.disabled = !hasDoc;
    dom.rangeRotateFine.disabled = !hasDoc;
    dom.rangeBrightness.disabled = !hasDoc;
    dom.rangeContrast.disabled = !hasDoc;

    // Tool buttons & style controls
    document.querySelectorAll('.tool-btn[data-tool]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tool === S.tool);
    });
    document.querySelectorAll('.seg-btn[data-labelsize]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.labelsize === S.labelSize);
    });
    document.querySelectorAll('.seg-btn[data-thickness]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.thickness === S.lineThickness);
    });
    document.querySelectorAll('.seg-btn[data-linestyle]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.linestyle === S.lineStyle);
    });
    document.querySelectorAll('.seg-btn[data-endstyle]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.endstyle === S.endStyle);
    });
    dom.chkAutoSnap.checked = S.autoSnap;

    // Cursor
    if (!hasDoc) dom.canvas.style.cursor = 'default';
    else if (spaceDown || S.tool === 'pan') dom.canvas.style.cursor = 'grab';
    else if (S.tool === 'select') dom.canvas.style.cursor = 'default';
    else if (S.tool === 'text') dom.canvas.style.cursor = 'text';
    else dom.canvas.style.cursor = 'crosshair';

    // Next label & image dimensions indicator
    dom.nextLabelBadge.textContent = S.getNextLabel();
    if (doc) {
      dom.docDimsPill.classList.remove('hidden');
      dom.docDimsValue.textContent = `${doc.baseCanvas.width}×${doc.baseCanvas.height}`;
    } else {
      dom.docDimsPill.classList.add('hidden');
    }

    // Adjustments sliders
    if (doc) {
      dom.rangeRotateFine.value = doc.adjustments.fineRotate;
      dom.valRotateFine.textContent = `${doc.adjustments.fineRotate}°`;
      dom.rangeBrightness.value = doc.adjustments.brightness;
      dom.valBrightness.textContent = `${doc.adjustments.brightness}%`;
      dom.rangeContrast.value = doc.adjustments.contrast;
      dom.valContrast.textContent = `${doc.adjustments.contrast}%`;
    } else {
      dom.valRotateFine.textContent = '0°';
      dom.valBrightness.textContent = '100%';
      dom.valContrast.textContent = '100%';
    }

    updateZoomReadout();
    renderMarksList();
    renderPromptPreview();
    renderBatchBar();
  }

  function renderMarksList() {
    const doc = S.activeDoc;
    dom.marksList.innerHTML = '';
    if (!doc || doc.marks.length === 0) {
      dom.marksList.innerHTML =
        '<div class="marks-empty">Click and drag on the photo to draw your first dimension line <strong>A?</strong></div>';
      return;
    }

    doc.marks.forEach((m) => {
      const row = document.createElement('div');
      row.className = 'mark-item' + (S.selectedMarkId === m.id ? ' selected' : '');
      row.addEventListener('click', (e) => {
        if (['INPUT', 'TEXTAREA', 'BUTTON'].includes(e.target.tagName)) return;
        S.selectedMarkId = m.id;
        updateUI();
        requestRender();
      });

      const dot = document.createElement('span');
      dot.className = 'mark-dot';
      dot.style.background = m.color || '#facc15';

      const delBtn = document.createElement('button');
      delBtn.className = 'mark-del-btn';
      delBtn.title = 'Delete mark';
      delBtn.textContent = '✕';
      delBtn.addEventListener('click', () => {
        deleteMarkById(m.id);
      });

      if (m.type === 'text') {
        const lblInput = document.createElement('textarea');
        lblInput.className = 'mark-label-input';
        lblInput.value = m.label || '';
        lblInput.placeholder = 'Text...';
        lblInput.style.flex = '1';
        lblInput.style.width = 'auto';
        lblInput.style.fontWeight = '500';
        lblInput.rows = Math.min(4, Math.max(1, (m.label || '').split(/\r?\n/).length));
        lblInput.addEventListener('input', () => {
          m.label = lblInput.value;
          autoSizeNote(lblInput);
          requestRender();
        });
        lblInput.addEventListener('change', () => {
          S.commitSnapshot(doc);
          requestRender();
        });
        row.append(dot, lblInput, delBtn);
      } else {
        let labelEl;
        if (m.autoGenerated) {
          labelEl = document.createElement('span');
          labelEl.className = 'mark-label-badge';
          labelEl.textContent = m.label || '';
          labelEl.title = 'Auto-numbered dimension label (locked)';
        } else {
          labelEl = document.createElement('input');
          labelEl.className = 'mark-label-input';
          labelEl.value = m.label || '';
          labelEl.placeholder = m.type === 'reference' ? 'Ref' : 'Label';
          labelEl.addEventListener('change', () => {
            m.label = m.type === 'reference' ? labelEl.value : (labelEl.value.trim() || m.label);
            S.commitSnapshot(doc);
            renderPromptPreview();
            requestRender();
          });
        }

        const noteInput = document.createElement('textarea');
        noteInput.className = 'mark-note-input';
        noteInput.value = m.note || '';
        noteInput.rows = 1;
        noteInput.placeholder = m.type === 'reference' ? 'Reference note...' : 'Add note (Enter = new line)';
        noteInput.addEventListener('input', () => {
          m.note = noteInput.value;
          autoSizeNote(noteInput);
          renderPromptPreview();
          requestRender();
        });
        noteInput.addEventListener('keydown', (e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault();
            noteInput.blur();
          }
        });
        noteInput.addEventListener('change', () => {
          S.commitSnapshot(doc);
        });
        row.append(dot, labelEl, noteInput, delBtn);
        requestAnimationFrame(() => autoSizeNote(noteInput));
      }
      dom.marksList.appendChild(row);
    });
  }

  function renderPromptPreview() {
    const doc = S.activeDoc;
    if (!doc || doc.marks.length === 0) {
      dom.promptPreview.value = '';
      return;
    }
    const labeled = doc.marks.filter((m) => m.type !== 'text' && (m.label || '').trim().length > 0);
    if (labeled.length === 0) {
      dom.promptPreview.value = '';
      return;
    }
    const lines = labeled.map((m) => {
      const cleanLbl = m.label.replace(/\r?\n/g, ' ').trim();
      const cleanNote = m.note ? m.note.replace(/\r?\n/g, ' ').trim() : '';
      return cleanNote ? `- ${cleanLbl}: ${cleanNote}` : `- ${cleanLbl}`;
    });
    dom.promptPreview.value = `Please share dimensions for:\n${lines.join('\n')}`;
  }

  function renderBatchBar() {
    if (S.docs.length === 0) {
      dom.batchBar.classList.add('hidden');
      return;
    }
    dom.batchBar.classList.remove('hidden');
    dom.btnExportAll.classList.toggle('hidden', S.docs.length <= 1);
    dom.continueSeqWrap.classList.toggle('hidden', S.docs.length <= 1);
    dom.chkContinueSeq.checked = S.continueSequence;
    dom.btnExportAll.textContent = `Export All (${S.docs.length})`;
    dom.batchThumbList.innerHTML = '';
    S.docs.forEach((doc, idx) => {
      const card = document.createElement('div');
      card.className = 'batch-thumb' + (idx === S.activeDocIndex ? ' active' : '');
      card.title = doc.name;
      card.addEventListener('click', () => {
        closeTextBoxEditor(true);
        closeInlineEditor();
        S.setActiveDoc(idx);
        updateUI();
        if (!doc.view.fitted) fitImageToViewport(doc);
        else requestRender();
      });

      const img = document.createElement('img');
      img.src = doc.thumbUrl;
      card.appendChild(img);

      const removeBtn = document.createElement('button');
      removeBtn.className = 'batch-remove-btn';
      removeBtn.title = `Remove ${doc.name}`;
      removeBtn.textContent = '✕';
      removeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        closeTextBoxEditor(true);
        closeInlineEditor();
        if (S.isDocDirty(doc)) {
          openCloseDocModal(doc);
        } else {
          performRemoveDoc(doc.id);
        }
      });
      card.appendChild(removeBtn);

      if (doc.marks.length > 0) {
        const badge = document.createElement('span');
        badge.className = 'batch-badge';
        badge.textContent = doc.marks.length;
        card.appendChild(badge);
      }
      dom.batchThumbList.appendChild(card);
    });
  }

  function resequenceAutoLabels(primaryDoc = S.activeDoc) {
    const targets = S.continueSequence && S.docs.length > 0 ? S.docs : (primaryDoc ? [primaryDoc] : []);
    let idx = 0;
    const changedDocs = new Set();

    targets.forEach((d) => {
      let changed = false;
      d.marks.forEach((m) => {
        if (m.autoGenerated) {
          const expected = S.formatSequenceLabel(idx++, S.sequenceFormat);
          if (m.label !== expected) {
            m.label = expected;
            changed = true;
          }
        }
      });
      if (d.nextSeqIndex !== idx) {
        d.nextSeqIndex = idx;
      }
      if (changed) changedDocs.add(d);
    });

    changedDocs.forEach((d) => {
      if (d !== primaryDoc) S.commitSnapshot(d);
    });
  }

  function deleteMarkById(markId) {
    const doc = S.activeDoc;
    if (!doc) return;
    doc.marks = doc.marks.filter((m) => m.id !== markId);
    if (S.selectedMarkId === markId) S.selectedMarkId = null;
    resequenceAutoLabels(doc);
    S.commitSnapshot(doc);
    updateUI();
    requestRender();
  }

  async function loadFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) {
      showToast('No valid image files found.');
      return;
    }
    let loaded = 0;
    for (const file of files) {
      try {
        const { canvas, thumbUrl } = await Ops.loadBlobToCanvas(file);
        const doc = S.addDoc(file.name, canvas, thumbUrl);
        scheduleRecentSave(doc);
        loaded++;
        if (loaded === files.length) {
          updateUI();
          fitImageToViewport(doc);
        }
      } catch (err) {
        console.error(err);
      }
    }
    if (loaded > 0) {
      showToast(loaded === 1 ? `Loaded ${files[0].name} — draw to mark A?` : `Loaded ${loaded} images`);
    }
  }

  // Pointer Events on Canvas
  dom.canvas.addEventListener('pointerdown', (e) => {
    const doc = S.activeDoc;
    if (!doc) return;
    closeInlineEditor();
    if (S.editingTextBoxId) {
      closeTextBoxEditor(true);
      return;
    }

    // Middle click or Space+Drag or Pan tool
    if (e.button === 1 || spaceDown || S.tool === 'pan') {
      dom.canvas.setPointerCapture(e.pointerId);
      interaction = {
        mode: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        origPanX: doc.view.panX,
        origPanY: doc.view.panY,
      };
      dom.canvas.style.cursor = 'grabbing';
      return;
    }

    if (e.button !== 0) return;
    const pt = screenToImage(e.clientX, e.clientY);

    // Crop mode
    if (S.tool === 'crop') {
      dom.canvas.setPointerCapture(e.pointerId);
      const hit = hitTestCrop(pt.x, pt.y);
      interaction = {
        mode: 'crop',
        handle: hit,
        startX: pt.x,
        startY: pt.y,
        origRect: S.cropRect ? { ...S.cropRect } : { x: pt.x, y: pt.y, w: 0, h: 0 },
      };
      return;
    }

    // Text Box tool: resize handles of selected text box, or drag to draw a new text box
    if (S.tool === 'text') {
      if (S.selectedMarkId) {
        const sel = doc.marks.find((m) => m.id === S.selectedMarkId);
        if (sel && sel.type === 'text' && typeof sel.x2 === 'number') {
          const tol = 12 / doc.view.zoom;
          const hitPart = hitTestTextBoxHandle(sel, pt.x, pt.y, tol);
          if (hitPart && hitPart !== 'body') {
            dom.canvas.setPointerCapture(e.pointerId);
            interaction = {
              mode: 'editMark',
              mark: sel,
              part: hitPart,
              startX: pt.x,
              startY: pt.y,
              origMark: {
                ...sel,
                x1: Math.min(sel.x1, sel.x2),
                y1: Math.min(sel.y1, sel.y2),
                x2: Math.max(sel.x1, sel.x2),
                y2: Math.max(sel.y1, sel.y2),
              },
              moved: false,
            };
            return;
          }
        }
      }

      dom.canvas.setPointerCapture(e.pointerId);
      draftMark = {
        id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: 'text',
        x1: pt.x,
        y1: pt.y,
        x2: pt.x,
        y2: pt.y,
        label: '',
        note: '',
        color: S.color,
        labelSize: S.labelSize,
        lineThickness: S.lineThickness,
        lineStyle: S.lineStyle,
      };
      interaction = {
        mode: 'draw',
        startScreenX: pt.sx,
        startScreenY: pt.sy,
        clickPt: pt,
      };
      requestRender();
      return;
    }

    // Select / Edit mode
    if (S.tool === 'select') {
      const hit = hitTestMarks(pt.x, pt.y);
      if (hit) {
        S.selectedMarkId = hit.mark.id;
        dom.canvas.setPointerCapture(e.pointerId);
        interaction = {
          mode: 'editMark',
          mark: hit.mark,
          part: hit.part,
          ptIndex: hit.ptIndex,
          startX: pt.x,
          startY: pt.y,
          origMark: {
            ...hit.mark,
            labelOffset: hit.mark.labelOffset ? { ...hit.mark.labelOffset } : { dx: 0, dy: 0 },
            points: Array.isArray(hit.mark.points) ? hit.mark.points.map((p) => ({ ...p })) : undefined,
          },
          moved: false,
        };
      } else {
        S.selectedMarkId = null;
      }
      updateUI();
      requestRender();
      return;
    }

    // Multi-Point Spline tool
    if (S.tool === 'spline') {
      if (!splineDraft && S.selectedMarkId) {
        const sel = doc.marks.find((m) => m.id === S.selectedMarkId);
        if (sel && sel.type === 'spline' && Array.isArray(sel.points)) {
          const tol = 14 / doc.view.zoom;
          const idx = sel.points.findIndex((p) => Math.hypot(pt.x - p.x, pt.y - p.y) <= tol);
          if (idx >= 0) {
            dom.canvas.setPointerCapture(e.pointerId);
            interaction = {
              mode: 'editMark',
              mark: sel,
              part: 'splinePt',
              ptIndex: idx,
              startX: pt.x,
              startY: pt.y,
              origMark: {
                ...sel,
                points: sel.points.map((p) => ({ ...p })),
              },
              moved: false,
            };
            return;
          }
        }
      }

      if (!splineDraft) {
        splineDraft = {
          mark: {
            id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            type: 'spline',
            label: S.getNextLabel(),
            note: '',
            color: S.color,
            labelSize: S.labelSize,
            lineThickness: S.lineThickness,
            lineStyle: S.lineStyle,
            endStyle: S.endStyle,
            autoGenerated: true,
          },
          points: [{ x: pt.x, y: pt.y }],
        };
        draftMark = { ...splineDraft.mark, points: [...splineDraft.points] };
      } else {
        const last = splineDraft.points[splineDraft.points.length - 1];
        const distFromLast = Math.hypot(pt.x - last.x, pt.y - last.y);
        if (distFromLast < 6 / doc.view.zoom && splineDraft.points.length >= 2) {
          finishSplineDraft(true);
          return;
        }
        splineDraft.points.push({ x: pt.x, y: pt.y });
        draftMark = { ...splineDraft.mark, points: [...splineDraft.points] };
      }
      updateUI();
      requestRender();
      return;
    }

    // Curved tool: allow grabbing bend/end handles of currently selected curve directly
    if (S.tool === 'curved' && S.selectedMarkId) {
      const sel = doc.marks.find((m) => m.id === S.selectedMarkId);
      if (sel && sel.type === 'curved') {
        const tol = 14 / doc.view.zoom;
        let hitPart = null;
        if (typeof sel.cx === 'number' && Math.hypot(pt.x - sel.cx, pt.y - sel.cy) <= tol) hitPart = 'cp';
        else if (Math.hypot(pt.x - sel.x1, pt.y - sel.y1) <= tol) hitPart = 'p1';
        else if (Math.hypot(pt.x - sel.x2, pt.y - sel.y2) <= tol) hitPart = 'p2';
        if (hitPart) {
          dom.canvas.setPointerCapture(e.pointerId);
          interaction = {
            mode: 'editMark',
            mark: sel,
            part: hitPart,
            startX: pt.x,
            startY: pt.y,
            origMark: {
              ...sel,
              labelOffset: sel.labelOffset ? { ...sel.labelOffset } : { dx: 0, dy: 0 },
            },
            moved: false,
          };
          return;
        }
      }
    }

    // Drawing modes: dimension | curved | reference | arrow | rect
    dom.canvas.setPointerCapture(e.pointerId);
    const previewLabel =
      S.tool === 'dimension' || S.tool === 'curved' || S.tool === 'arrow' ? S.getNextLabel() : '';
    draftMark = {
      id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: S.tool,
      x1: pt.x,
      y1: pt.y,
      x2: pt.x,
      y2: pt.y,
      cx: S.tool === 'curved' ? pt.x : undefined,
      cy: S.tool === 'curved' ? pt.y : undefined,
      label: previewLabel,
      note: '',
      color: S.color,
      labelSize: S.labelSize,
      lineThickness: S.lineThickness,
      lineStyle: S.lineStyle,
      endStyle: S.endStyle,
      autoGenerated: Boolean(previewLabel),
    };
    interaction = {
      mode: 'draw',
      startScreenX: pt.sx,
      startScreenY: pt.sy,
    };
    requestRender();
  });

  const HANDLE_CURSORS = {
    nw: 'nwse-resize',
    se: 'nwse-resize',
    ne: 'nesw-resize',
    sw: 'nesw-resize',
    n: 'ns-resize',
    s: 'ns-resize',
    e: 'ew-resize',
    w: 'ew-resize',
    body: 'move',
  };

  dom.canvas.addEventListener('pointermove', (e) => {
    const doc = S.activeDoc;
    if (!doc) return;

    if (!interaction) {
      if (splineDraft && S.tool === 'spline') {
        const ptHover = screenToImage(e.clientX, e.clientY);
        draftMark = {
          ...splineDraft.mark,
          points: [...splineDraft.points, { x: ptHover.x, y: ptHover.y }],
        };
        requestRender();
      }
      if (!spaceDown && (S.tool === 'select' || S.tool === 'text' || S.tool === 'curved' || S.tool === 'spline')) {
        const ptHover = screenToImage(e.clientX, e.clientY);
        if (S.tool === 'text' && S.selectedMarkId) {
          const sel = doc.marks.find((m) => m.id === S.selectedMarkId);
          if (sel && sel.type === 'text' && typeof sel.x2 === 'number') {
            const part = hitTestTextBoxHandle(sel, ptHover.x, ptHover.y, 12 / doc.view.zoom);
            if (part && part !== 'body') {
              dom.canvas.style.cursor = HANDLE_CURSORS[part];
              return;
            }
          }
        } else if (S.tool === 'curved' && S.selectedMarkId) {
          const sel = doc.marks.find((m) => m.id === S.selectedMarkId);
          if (sel && sel.type === 'curved') {
            const tol = 14 / doc.view.zoom;
            if (
              (typeof sel.cx === 'number' && Math.hypot(ptHover.x - sel.cx, ptHover.y - sel.cy) <= tol) ||
              Math.hypot(ptHover.x - sel.x1, ptHover.y - sel.y1) <= tol ||
              Math.hypot(ptHover.x - sel.x2, ptHover.y - sel.y2) <= tol
            ) {
              dom.canvas.style.cursor = 'grab';
              return;
            }
          }
        } else if (S.tool === 'spline' && !splineDraft && S.selectedMarkId) {
          const sel = doc.marks.find((m) => m.id === S.selectedMarkId);
          if (sel && sel.type === 'spline' && Array.isArray(sel.points)) {
            const tol = 14 / doc.view.zoom;
            if (sel.points.some((p) => Math.hypot(ptHover.x - p.x, ptHover.y - p.y) <= tol)) {
              dom.canvas.style.cursor = 'grab';
              return;
            }
          }
        } else if (S.tool === 'select') {
          const hit = hitTestMarks(ptHover.x, ptHover.y);
          if (hit) {
            dom.canvas.style.cursor = HANDLE_CURSORS[hit.part] || (hit.part === 'splinePt' ? 'grab' : 'pointer');
            return;
          }
        }
      }
      if (!spaceDown) {
        if (S.tool === 'pan') dom.canvas.style.cursor = 'grab';
        else if (S.tool === 'select') dom.canvas.style.cursor = 'default';
        else if (S.tool === 'text') dom.canvas.style.cursor = 'crosshair';
        else dom.canvas.style.cursor = 'crosshair';
      }
      return;
    }

    if (interaction.mode === 'pan') {
      doc.view.panX = interaction.origPanX + (e.clientX - interaction.startX);
      doc.view.panY = interaction.origPanY + (e.clientY - interaction.startY);
      requestRender();
      return;
    }

    const pt = screenToImage(e.clientX, e.clientY);

    if (interaction.mode === 'draw' && draftMark) {
      if (draftMark.type === 'dimension' || draftMark.type === 'arrow' || draftMark.type === 'reference' || draftMark.type === 'curved') {
        const snapped = snapEndpoint(draftMark.x1, draftMark.y1, pt.x, pt.y, e.shiftKey);
        draftMark.x2 = snapped.x;
        draftMark.y2 = snapped.y;
        if (draftMark.type === 'curved') {
          const dx = draftMark.x2 - draftMark.x1;
          const dy = draftMark.y2 - draftMark.y1;
          const len = Math.hypot(dx, dy);
          const nx = len > 1 ? -dy / len : 0;
          const ny = len > 1 ? dx / len : 0;
          const sign = ny <= 0.15 ? 1 : -1;
          const bow = len * 0.28 * sign;
          draftMark.cx = (draftMark.x1 + draftMark.x2) / 2 + nx * bow;
          draftMark.cy = (draftMark.y1 + draftMark.y2) / 2 + ny * bow;
        }
        snapGuide = snapped.snapped
          ? { x1: draftMark.x1, y1: draftMark.y1, x2: snapped.x, y2: snapped.y }
          : null;
      } else if (draftMark.type === 'rect' || draftMark.type === 'text') {
        if (e.shiftKey && draftMark.type === 'rect') {
          const side = Math.max(Math.abs(pt.x - draftMark.x1), Math.abs(pt.y - draftMark.y1));
          draftMark.x2 = draftMark.x1 + Math.sign(pt.x - draftMark.x1 || 1) * side;
          draftMark.y2 = draftMark.y1 + Math.sign(pt.y - draftMark.y1 || 1) * side;
        } else {
          draftMark.x2 = pt.x;
          draftMark.y2 = pt.y;
        }
      }
      requestRender();
      return;
    }

    if (interaction.mode === 'editMark') {
      const { mark, part, startX, startY, origMark } = interaction;
      const dx = pt.x - startX;
      const dy = pt.y - startY;
      if (Math.hypot(dx, dy) > 1) interaction.moved = true;

      if (part === 'label') {
        mark.labelOffset = {
          dx: origMark.labelOffset.dx + dx,
          dy: origMark.labelOffset.dy + dy,
        };
      } else if (part === 'cp') {
        mark.cx = pt.x;
        mark.cy = pt.y;
      } else if (part === 'splinePt' && Array.isArray(mark.points)) {
        mark.points[interaction.ptIndex] = { x: pt.x, y: pt.y };
        mark.x1 = mark.points[0].x;
        mark.y1 = mark.points[0].y;
        mark.x2 = mark.points[mark.points.length - 1].x;
        mark.y2 = mark.points[mark.points.length - 1].y;
      } else if (part === 'p1') {
        if (mark.type === 'dimension' || mark.type === 'arrow' || mark.type === 'reference' || mark.type === 'curved') {
          const sn = snapEndpoint(origMark.x2, origMark.y2, pt.x, pt.y, e.shiftKey);
          mark.x1 = sn.x;
          mark.y1 = sn.y;
        } else {
          mark.x1 = pt.x;
          mark.y1 = pt.y;
        }
      } else if (part === 'p2') {
        if (mark.type === 'dimension' || mark.type === 'arrow' || mark.type === 'reference' || mark.type === 'curved') {
          const sn = snapEndpoint(origMark.x1, origMark.y1, pt.x, pt.y, e.shiftKey);
          mark.x2 = sn.x;
          mark.y2 = sn.y;
        } else {
          mark.x2 = pt.x;
          mark.y2 = pt.y;
        }
      } else if (part === 'body') {
        mark.x1 = origMark.x1 + dx;
        mark.y1 = origMark.y1 + dy;
        if (typeof origMark.x2 === 'number') {
          mark.x2 = origMark.x2 + dx;
          mark.y2 = origMark.y2 + dy;
        }
        if (typeof origMark.cx === 'number') {
          mark.cx = origMark.cx + dx;
          mark.cy = origMark.cy + dy;
        }
        if (Array.isArray(origMark.points)) {
          mark.points = origMark.points.map((p) => ({ x: p.x + dx, y: p.y + dy }));
        }
      } else if (mark.type === 'text' && typeof origMark.x2 === 'number') {
        const minW = Math.max(36, 48 / doc.view.zoom);
        const minH = Math.max(24, 28 / doc.view.zoom);
        let left = Math.min(origMark.x1, origMark.x2);
        let top = Math.min(origMark.y1, origMark.y2);
        let right = Math.max(origMark.x1, origMark.x2);
        let bottom = Math.max(origMark.y1, origMark.y2);
        if (part.includes('w')) left = Math.min(right - minW, left + dx);
        if (part.includes('e')) right = Math.max(left + minW, right + dx);
        if (part.includes('n')) top = Math.min(bottom - minH, top + dy);
        if (part.includes('s')) bottom = Math.max(top + minH, bottom + dy);
        mark.x1 = left;
        mark.y1 = top;
        mark.x2 = right;
        mark.y2 = bottom;
      }
      requestRender();
      return;
    }

    if (interaction.mode === 'crop') {
      const imgW = doc.baseCanvas.width;
      const imgH = doc.baseCanvas.height;
      const dx = pt.x - interaction.startX;
      const dy = pt.y - interaction.startY;
      const o = interaction.origRect;
      const h = interaction.handle;

      if (h === 'new') {
        const x1 = Math.max(0, Math.min(imgW, interaction.startX));
        const y1 = Math.max(0, Math.min(imgH, interaction.startY));
        const x2 = Math.max(0, Math.min(imgW, pt.x));
        const y2 = Math.max(0, Math.min(imgH, pt.y));
        S.cropRect = {
          x: Math.min(x1, x2),
          y: Math.min(y1, y2),
          w: Math.max(10, Math.abs(x2 - x1)),
          h: Math.max(10, Math.abs(y2 - y1)),
        };
      } else if (h === 'move') {
        S.cropRect.x = Math.max(0, Math.min(imgW - o.w, o.x + dx));
        S.cropRect.y = Math.max(0, Math.min(imgH - o.h, o.y + dy));
      } else {
        let left = o.x;
        let top = o.y;
        let right = o.x + o.w;
        let bottom = o.y + o.h;
        if (h.includes('w')) left = Math.min(right - 20, Math.max(0, o.x + dx));
        if (h.includes('e')) right = Math.max(left + 20, Math.min(imgW, o.x + o.w + dx));
        if (h.includes('n')) top = Math.min(bottom - 20, Math.max(0, o.y + dy));
        if (h.includes('s')) bottom = Math.max(top + 20, Math.min(imgH, o.y + o.h + dy));
        S.cropRect = { x: left, y: top, w: right - left, h: bottom - top };
      }

      if (S.cropRatio !== 'free' && h !== 'move' && S.cropRect) {
        const r = Number(S.cropRatio);
        const cur = S.cropRect;
        let nh = cur.w / r;
        if (cur.y + nh > imgH) {
          nh = imgH - cur.y;
          cur.w = nh * r;
        }
        cur.h = nh;
      }
      requestRender();
    }
  });

  function finishPointer(e) {
    const doc = S.activeDoc;
    if (!interaction) return;

    if (interaction.mode === 'pan') {
      dom.canvas.style.cursor = spaceDown || S.tool === 'pan' ? 'grab' : 'crosshair';
    } else if (interaction.mode === 'draw' && draftMark && doc) {
      const pt = screenToImage(e.clientX, e.clientY);
      const screenDist = Math.hypot(pt.sx - interaction.startScreenX, pt.sy - interaction.startScreenY);
      if (draftMark.type === 'text') {
        if (screenDist < 10) {
          const hit = hitTestMarks(pt.x, pt.y);
          if (hit && hit.mark.type === 'text') {
            const wasSelected = S.selectedMarkId === hit.mark.id;
            S.selectedMarkId = hit.mark.id;
            draftMark = null;
            interaction = null;
            updateUI();
            requestRender();
            if (wasSelected) openTextBoxEditor(hit.mark);
            return;
          }
          const defW = Math.max(120, Math.round(220 / doc.view.zoom));
          const defH = Math.max(46, Math.round(74 / doc.view.zoom));
          draftMark.x1 = pt.x;
          draftMark.y1 = pt.y;
          draftMark.x2 = pt.x + defW;
          draftMark.y2 = pt.y + defH;
        } else {
          const nx1 = Math.min(draftMark.x1, draftMark.x2);
          const ny1 = Math.min(draftMark.y1, draftMark.y2);
          const nx2 = Math.max(draftMark.x1, draftMark.x2);
          const ny2 = Math.max(draftMark.y1, draftMark.y2);
          const minW = Math.max(60, 80 / doc.view.zoom);
          const minH = Math.max(30, 36 / doc.view.zoom);
          draftMark.x1 = nx1;
          draftMark.y1 = ny1;
          draftMark.x2 = Math.max(nx1 + minW, nx2);
          draftMark.y2 = Math.max(ny1 + minH, ny2);
        }
        const created = draftMark;
        doc.marks.push(created);
        S.selectedMarkId = created.id;
        S.commitSnapshot(doc);
        draftMark = null;
        snapGuide = null;
        interaction = null;
        updateUI();
        openTextBoxEditor(created);
        return;
      }

      if (screenDist >= 8) {
        doc.marks.push(draftMark);
        S.selectedMarkId = draftMark.id;
        if (draftMark.autoGenerated) {
          doc.nextSeqIndex = S.getNextSeqIndex(doc) + 1;
        }
        S.commitSnapshot(doc);
        updateUI();
      }
      draftMark = null;
      snapGuide = null;
      requestRender();
    } else if (interaction.mode === 'editMark' && doc) {
      if (interaction.moved) {
        S.commitSnapshot(doc);
      }
      updateUI();
      requestRender();
    }

    interaction = null;
  }

  dom.canvas.addEventListener('pointerup', finishPointer);
  dom.canvas.addEventListener('pointercancel', finishPointer);

  function finishSplineDraft(commit = true) {
    const doc = S.activeDoc;
    if (!splineDraft) return;
    if (commit && doc && splineDraft.points.length >= 2) {
      const pts = splineDraft.points;
      const finalMark = {
        ...splineDraft.mark,
        points: pts.map((p) => ({ ...p })),
        x1: pts[0].x,
        y1: pts[0].y,
        x2: pts[pts.length - 1].x,
        y2: pts[pts.length - 1].y,
      };
      doc.marks.push(finalMark);
      S.selectedMarkId = finalMark.id;
      doc.nextSeqIndex = S.getNextSeqIndex(doc) + 1;
      S.commitSnapshot(doc);
    }
    splineDraft = null;
    draftMark = null;
    updateUI();
    requestRender();
  }

  dom.btnFinishSpline.addEventListener('click', () => finishSplineDraft(true));
  dom.btnCancelSpline.addEventListener('click', () => finishSplineDraft(false));

  dom.canvas.addEventListener('contextmenu', (e) => {
    if (splineDraft) {
      e.preventDefault();
      finishSplineDraft(splineDraft.points.length >= 2);
    }
  });

  // Double-click any mark to edit label/note inline (or finish spline / edit text box)
  dom.canvas.addEventListener('dblclick', (e) => {
    const doc = S.activeDoc;
    if (!doc || S.tool === 'crop') return;
    if (splineDraft) {
      e.preventDefault();
      const pts = splineDraft.points;
      if (pts.length >= 3 && Math.hypot(pts[pts.length - 1].x - pts[pts.length - 2].x, pts[pts.length - 1].y - pts[pts.length - 2].y) < 10 / doc.view.zoom) {
        pts.pop();
      }
      finishSplineDraft(pts.length >= 2);
      return;
    }
    const pt = screenToImage(e.clientX, e.clientY);
    const hit = hitTestMarks(pt.x, pt.y);
    if (hit) {
      e.preventDefault();
      S.selectedMarkId = hit.mark.id;
      updateUI();
      requestRender();
      if (hit.mark.type === 'text' && typeof hit.mark.x2 === 'number') {
        openTextBoxEditor(hit.mark);
      } else {
        openInlineEditor(hit.mark, e.clientX, e.clientY);
      }
    } else {
      fitImageToViewport(doc);
    }
  });

  // In-place Text Box Overlay events
  dom.textBoxOverlay.addEventListener('input', () => {
    if (!S.editingTextBoxId || !S.activeDoc) return;
    const m = S.activeDoc.marks.find((x) => x.id === S.editingTextBoxId);
    if (m) m.label = dom.textBoxOverlay.value;
  });

  dom.textBoxOverlay.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeTextBoxEditor(true);
    } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      closeTextBoxEditor(true);
    }
  });

  dom.textBoxOverlay.addEventListener('blur', (e) => {
    const clickingMarksList = Boolean(e.relatedTarget && dom.marksList.contains(e.relatedTarget));
    closeTextBoxEditor(true, clickingMarksList);
  });

  // Wheel Zoom
  dom.canvas.addEventListener(
    'wheel',
    (e) => {
      if (!S.activeDoc) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      zoomAt(factor, e.clientX, e.clientY);
    },
    { passive: false }
  );

  // Toolbar & Style Strip bindings
  document.querySelectorAll('.tool-btn[data-tool]').forEach((btn) => {
    btn.addEventListener('click', () => setTool(btn.dataset.tool));
  });

  document.querySelectorAll('.swatch').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.swatch').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      S.color = btn.dataset.color;
      if (S.selectedMarkId && S.activeDoc) {
        const m = S.activeDoc.marks.find((x) => x.id === S.selectedMarkId);
        if (m) {
          m.color = S.color;
          S.commitSnapshot();
          updateUI();
          requestRender();
        }
      }
    });
  });

  document.querySelectorAll('.seg-btn[data-labelsize]').forEach((btn) => {
    btn.addEventListener('click', () => {
      S.labelSize = btn.dataset.labelsize;
      if (S.selectedMarkId && S.activeDoc) {
        const m = S.activeDoc.marks.find((x) => x.id === S.selectedMarkId);
        if (m) {
          m.labelSize = S.labelSize;
          S.commitSnapshot();
        }
      }
      updateUI();
      requestRender();
    });
  });

  document.querySelectorAll('.seg-btn[data-thickness]').forEach((btn) => {
    btn.addEventListener('click', () => {
      S.lineThickness = btn.dataset.thickness;
      if (S.selectedMarkId && S.activeDoc) {
        const m = S.activeDoc.marks.find((x) => x.id === S.selectedMarkId);
        if (m) {
          m.lineThickness = S.lineThickness;
          S.commitSnapshot();
        }
      }
      updateUI();
      requestRender();
    });
  });

  document.querySelectorAll('.seg-btn[data-linestyle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      S.lineStyle = btn.dataset.linestyle;
      if (S.selectedMarkId && S.activeDoc) {
        const m = S.activeDoc.marks.find((x) => x.id === S.selectedMarkId);
        if (m && m.type !== 'text') {
          m.lineStyle = S.lineStyle;
          S.commitSnapshot();
        }
      }
      updateUI();
      requestRender();
    });
  });

  document.querySelectorAll('.seg-btn[data-endstyle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.seg-btn[data-endstyle]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      S.endStyle = btn.dataset.endstyle;
      if (S.selectedMarkId && S.activeDoc) {
        const m = S.activeDoc.marks.find((x) => x.id === S.selectedMarkId);
        if (m && (m.type === 'dimension' || m.type === 'curved' || m.type === 'spline')) {
          m.endStyle = S.endStyle;
          S.commitSnapshot();
          requestRender();
        }
      }
    });
  });

  dom.chkAutoSnap.addEventListener('change', () => {
    S.autoSnap = dom.chkAutoSnap.checked;
  });

  dom.chkContinueSeq.addEventListener('change', () => {
    S.continueSequence = dom.chkContinueSeq.checked;
    updateUI();
    requestRender();
    showToast(
      S.continueSequence
        ? 'Sequence continues across all open images'
        : 'Each image now uses its own A?, B?, C?... sequence'
    );
  });

  dom.sequenceFormat.addEventListener('change', () => {
    S.sequenceFormat = dom.sequenceFormat.value;
    if (S.continueSequence && S.docs.length > 0) {
      let autoIdx = 0;
      S.docs.forEach((d) => {
        let changed = false;
        d.marks.forEach((m) => {
          if (m.autoGenerated) {
            m.label = S.formatSequenceLabel(autoIdx++, S.sequenceFormat);
            changed = true;
          }
        });
        d.nextSeqIndex = autoIdx;
        if (changed) S.commitSnapshot(d);
      });
    } else {
      const doc = S.activeDoc;
      if (doc) {
        let autoIdx = 0;
        let changed = false;
        doc.marks.forEach((m) => {
          if (m.autoGenerated) {
            m.label = S.formatSequenceLabel(autoIdx++, S.sequenceFormat);
            changed = true;
          }
        });
        if (changed) S.commitSnapshot(doc);
      }
    }
    updateUI();
    requestRender();
  });

  // File Open / Drag & Drop / Paste / Demo
  dom.btnOpenFiles.addEventListener('click', () => dom.fileInput.click());
  dom.btnEmptyOpen.addEventListener('click', () => dom.fileInput.click());
  dom.fileInput.addEventListener('change', () => {
    if (dom.fileInput.files.length) loadFiles(dom.fileInput.files);
    dom.fileInput.value = '';
  });

  dom.btnLoadDemo.addEventListener('click', () => {
    const { canvas, thumbUrl } = Ops.createDemoSiteCanvas();
    const doc = S.addDoc('sample-storefront.png', canvas, thumbUrl);
    scheduleRecentSave(doc);
    updateUI();
    fitImageToViewport(doc);
    showToast('Sample storefront loaded — click & drag to mark A?');
  });

  dom.btnPaste.addEventListener('click', async () => {
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith('image/'));
        if (imgType) {
          const blob = await item.getType(imgType);
          const { canvas, thumbUrl } = await Ops.loadBlobToCanvas(blob);
          const doc = S.addDoc(`pasted-${Date.now()}.png`, canvas, thumbUrl);
          scheduleRecentSave(doc);
          updateUI();
          fitImageToViewport(doc);
          showToast('Pasted image from clipboard');
          return;
        }
      }
      showToast('No image found in clipboard');
    } catch {
      showToast('Press Ctrl+V directly to paste an image');
    }
  });

  window.addEventListener('paste', async (e) => {
    if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
    const items = Array.from(e.clipboardData?.items || []);
    const imgItem = items.find((it) => it.type.startsWith('image/'));
    if (!imgItem) return;
    e.preventDefault();
    const blob = imgItem.getAsFile();
    if (!blob) return;
    const { canvas, thumbUrl } = await Ops.loadBlobToCanvas(blob);
    const doc = S.addDoc(`pasted-${Date.now()}.png`, canvas, thumbUrl);
    scheduleRecentSave(doc);
    updateUI();
    fitImageToViewport(doc);
    showToast('Pasted image — draw to mark A?');
  });

  // Open Recent Projects (latest 20 stored locally in IndexedDB)
  function formatRecentTime(ts) {
    if (!ts) return '';
    const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (diffSec < 45) return 'Just now';
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    return new Date(ts).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  async function renderRecentList() {
    if (!Recent) return;
    const items = await Recent.listRecent();
    dom.recentList.innerHTML = '';
    if (items.length === 0) {
      dom.recentList.innerHTML = '<div class="recent-empty">No recent works saved yet.</div>';
      return;
    }

    items.forEach((item) => {
      const row = document.createElement('div');
      row.className = 'recent-item';
      row.addEventListener('click', async (e) => {
        if (e.target.closest('button')) return;
        const existingIdx = S.docs.findIndex((d) => d.id === item.id);
        if (existingIdx >= 0) {
          S.setActiveDoc(existingIdx);
          closeRecentModal();
          updateUI();
          if (!S.activeDoc.view.fitted) fitImageToViewport(S.activeDoc);
          else requestRender();
          showToast(`Switched to ${item.name}`);
          return;
        }

        const full = await Recent.getProject(item.id);
        if (!full || !full.imageBlob) {
          showToast('Could not load saved project image');
          return;
        }
        const { canvas, thumbUrl } = await Ops.loadBlobToCanvas(full.imageBlob);
        const doc = S.addDoc(full.name, canvas, full.thumbUrl || thumbUrl, {
          id: full.id,
          marks: full.marks,
          nextSeqIndex: full.nextSeqIndex,
          adjustments: full.adjustments,
        });
        closeRecentModal();
        updateUI();
        fitImageToViewport(doc);
        showToast(`Opened ${full.name} (${doc.marks.length} marks)`);
      });

      const img = document.createElement('img');
      img.className = 'recent-thumb';
      img.src = item.thumbUrl || '';
      img.alt = item.name || 'Recent image';

      const meta = document.createElement('div');
      meta.className = 'recent-meta';

      const nameEl = document.createElement('div');
      nameEl.className = 'recent-name';
      nameEl.textContent = item.name || 'image.png';

      const infoEl = document.createElement('div');
      infoEl.className = 'recent-info';
      const marksTxt = item.markCount === 1 ? '1 mark' : `${item.markCount || 0} marks`;
      const dimTxt = item.width && item.height ? `${item.width}×${item.height}` : '';
      infoEl.textContent = [marksTxt, dimTxt, formatRecentTime(item.updatedAt)]
        .filter(Boolean)
        .join(' • ');

      meta.append(nameEl, infoEl);

      const delBtn = document.createElement('button');
      delBtn.className = 'recent-del-btn';
      delBtn.title = 'Remove from recent';
      delBtn.textContent = '✕';
      delBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await Recent.deleteProject(item.id);
        renderRecentList();
      });

      row.append(img, meta, delBtn);
      dom.recentList.appendChild(row);
    });
  }

  async function openRecentModal() {
    closeTextBoxEditor(true);
    closeInlineEditor();
    dom.recentModal.classList.remove('hidden');
    await renderRecentList();
  }

  function closeRecentModal() {
    dom.recentModal.classList.add('hidden');
  }

  dom.btnOpenRecent.addEventListener('click', openRecentModal);
  dom.btnCloseRecentModal.addEventListener('click', closeRecentModal);
  dom.recentModal.addEventListener('click', (e) => {
    if (e.target === dom.recentModal) closeRecentModal();
  });
  dom.btnClearRecent.addEventListener('click', async () => {
    if (!Recent) return;
    await Recent.clearAll();
    renderRecentList();
    showToast('Cleared recent projects');
  });

  // Drag and Drop
  let dragDepth = 0;
  window.addEventListener('dragenter', (e) => {
    e.preventDefault();
    dragDepth++;
    if (S.activeDoc) dom.dropOverlay.classList.remove('hidden');
  });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dom.dropOverlay.classList.add('hidden');
  });
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    dom.dropOverlay.classList.add('hidden');
    if (e.dataTransfer?.files?.length) {
      loadFiles(e.dataTransfer.files);
    }
  });

  // Photo Geometry & Adjustments
  function runGeoOp(op) {
    const doc = S.activeDoc;
    if (!doc) return;
    Ops.applyGeometryOp(doc, op);
    S.commitSnapshot(doc);
    updateUI();
    fitImageToViewport(doc);
  }

  dom.btnRotateLeft.addEventListener('click', () => runGeoOp('rot-90'));
  dom.btnRotateRight.addEventListener('click', () => runGeoOp('rot90'));
  dom.btnFlipH.addEventListener('click', () => runGeoOp('flipH'));
  dom.btnFlipV.addEventListener('click', () => runGeoOp('flipV'));

  // Crop controls
  document.querySelectorAll('.chip[data-ratio]').forEach((chip) => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.chip[data-ratio]').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      S.cropRatio = chip.dataset.ratio;
      if (S.activeDoc) {
        initCropRect();
        requestRender();
      }
    });
  });

  function applyCurrentCrop() {
    const doc = S.activeDoc;
    if (!doc || !S.cropRect) return;
    Ops.applyCrop(doc, S.cropRect);
    S.cropRect = null;
    S.tool = 'dimension';
    S.commitSnapshot(doc);
    updateUI();
    fitImageToViewport(doc);
    showToast('Crop applied');
  }

  dom.btnApplyCrop.addEventListener('click', applyCurrentCrop);
  dom.btnCancelCrop.addEventListener('click', () => {
    S.cropRect = null;
    setTool('dimension');
  });

  // Sliders (live preview + commit on release)
  function bindSlider(rangeEl, key) {
    rangeEl.addEventListener('input', () => {
      const doc = S.activeDoc;
      if (!doc) return;
      doc.adjustments[key] = Number(rangeEl.value);
      adjustSnapshotPending = true;
      updateUI();
      requestRender();
    });
    rangeEl.addEventListener('change', () => {
      if (adjustSnapshotPending && S.activeDoc) {
        S.commitSnapshot(S.activeDoc);
        adjustSnapshotPending = false;
        updateUI();
      }
    });
  }
  bindSlider(dom.rangeRotateFine, 'fineRotate');
  bindSlider(dom.rangeBrightness, 'brightness');
  bindSlider(dom.rangeContrast, 'contrast');

  dom.btnAutoEnhance.addEventListener('click', () => {
    const doc = S.activeDoc;
    if (!doc) return;
    doc.adjustments.brightness = 112;
    doc.adjustments.contrast = 118;
    S.commitSnapshot(doc);
    updateUI();
    requestRender();
    showToast('Applied Auto Enhance');
  });

  dom.btnResetPhoto.addEventListener('click', () => {
    const doc = S.activeDoc;
    if (!doc) return;
    doc.adjustments = { fineRotate: 0, brightness: 100, contrast: 100 };
    S.commitSnapshot(doc);
    updateUI();
    requestRender();
  });

  // Undo / Redo / Clear
  dom.btnUndo.addEventListener('click', () => {
    if (S.undo()) {
      updateUI();
      requestRender();
    }
  });
  dom.btnRedo.addEventListener('click', () => {
    if (S.redo()) {
      updateUI();
      requestRender();
    }
  });
  dom.btnClearMarks.addEventListener('click', () => {
    const doc = S.activeDoc;
    if (!doc || doc.marks.length === 0) return;
    doc.marks = [];
    doc.nextSeqIndex = 0;
    S.selectedMarkId = null;
    resequenceAutoLabels(doc);
    S.commitSnapshot(doc);
    updateUI();
    requestRender();
  });

  // Zoom controls
  dom.btnZoomIn.addEventListener('click', () => zoomAt(1.25));
  dom.btnZoomOut.addEventListener('click', () => zoomAt(1 / 1.25));
  dom.btnZoomFit.addEventListener('click', () => fitImageToViewport());

  // Copy Prompt Text
  dom.btnCopyPrompt.addEventListener('click', async () => {
    const text = dom.promptPreview.value;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      showToast('Copied dimension request message');
    } catch {
      dom.promptPreview.select();
      document.execCommand('copy');
      showToast('Copied dimension request message');
    }
  });

  // Export & Copy Image
  function triggerDownload(doc, mime = 'image/png', quality = 0.94) {
    return new Promise((resolve) => {
      const out = R.exportDocToCanvas(doc);
      const ext = mime === 'image/jpeg' ? 'jpg' : 'png';
      const baseName = doc.name.replace(/\.[^.]+$/, '');
      out.toBlob(
        (blob) => {
          if (!blob) {
            resolve(false);
            return;
          }
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${baseName}-marked.${ext}`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          S.markDocSaved(doc);
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          resolve(true);
        },
        mime,
        quality
      );
    });
  }

  dom.btnDownload.addEventListener('click', () => {
    if (!S.activeDoc) return;
    triggerDownload(S.activeDoc, 'image/png');
    showToast('Exported PNG');
  });

  dom.btnDownloadJpg.addEventListener('click', () => {
    if (!S.activeDoc) return;
    triggerDownload(S.activeDoc, 'image/jpeg', 0.92);
    showToast('Exported JPG');
  });

  dom.btnExportAll.addEventListener('click', () => {
    S.docs.forEach((doc, i) => {
      setTimeout(() => triggerDownload(doc, 'image/png'), i * 180);
    });
    showToast(`Exporting ${S.docs.length} marked images`);
  });

  async function copyMarkedImage() {
    const doc = S.activeDoc;
    if (!doc) return;
    const out = R.exportDocToCanvas(doc);
    try {
      const blob = await new Promise((res) => out.toBlob(res, 'image/png'));
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      S.markDocSaved(doc);
      showToast('Copied marked image! Paste straight into WhatsApp/Email');
    } catch (err) {
      console.error(err);
      showToast('Clipboard image copy blocked — use Export PNG instead');
    }
  }
  dom.btnCopyImage.addEventListener('click', copyMarkedImage);

  function performRemoveDoc(docId) {
    const idx = S.docs.findIndex((d) => d.id === docId);
    if (idx < 0) return;
    S.removeDoc(idx);
    updateUI();
    if (S.activeDoc) {
      if (!S.activeDoc.view.fitted) fitImageToViewport(S.activeDoc);
      else requestRender();
    } else {
      requestRender();
    }
  }

  // Refresh / Unload / Bottom Panel Close Protection
  function openRefreshModal() {
    closeTextBoxEditor(true);
    closeInlineEditor();
    pendingModalAction = { mode: 'refresh', docId: null };
    const dirtyDocs = S.docs.filter((d) => S.isDocDirty(d));
    const count = dirtyDocs.length || (S.activeDoc ? 1 : 0);
    dom.refreshModalTitle.textContent = 'Export Before Refreshing?';
    dom.refreshModalMsg.textContent =
      count > 1
        ? `You have unsaved marked work on ${count} images. Do you want to export them before refreshing?`
        : 'You have unsaved marked work on this image. Do you want to export it before refreshing?';
    dom.btnRefreshExportPng.textContent = count > 1 ? `Export All (${count}) as PNG & Refresh` : 'Export PNG & Refresh';
    dom.btnRefreshExportJpg.textContent = count > 1 ? `Export All (${count}) as JPG & Refresh` : 'Export JPG & Refresh';
    dom.btnRefreshDiscard.textContent = 'Refresh Without Exporting';
    dom.refreshModal.classList.remove('hidden');
  }

  function openCloseDocModal(doc) {
    pendingModalAction = { mode: 'closeDoc', docId: doc.id };
    dom.refreshModalTitle.textContent = 'Export Before Removing Image?';
    dom.refreshModalMsg.textContent =
      `"${doc.name}" has unsaved marked work. Do you want to export it before removing it from the bottom panel?`;
    dom.btnRefreshExportPng.textContent = 'Export PNG & Remove';
    dom.btnRefreshExportJpg.textContent = 'Export JPG & Remove';
    dom.btnRefreshDiscard.textContent = 'Remove Without Exporting';
    dom.refreshModal.classList.remove('hidden');
  }

  function closeRefreshModal() {
    dom.refreshModal.classList.add('hidden');
  }

  async function handleModalExport(mime, quality) {
    if (pendingModalAction.mode === 'closeDoc') {
      const target = S.docs.find((d) => d.id === pendingModalAction.docId);
      if (target) {
        if (Recent) await Recent.saveDoc(target);
        await triggerDownload(target, mime, quality);
        performRemoveDoc(target.id);
      }
      closeRefreshModal();
      showToast('Exported & removed image');
      return;
    }

    const dirtyDocs = S.docs.filter((d) => S.isDocDirty(d));
    const targets = dirtyDocs.length ? dirtyDocs : (S.activeDoc ? [S.activeDoc] : []);
    for (let i = 0; i < targets.length; i++) {
      if (Recent) await Recent.saveDoc(targets[i]);
      await triggerDownload(targets[i], mime, quality);
    }
    S.markAllSaved();
    closeRefreshModal();
    bypassUnloadPrompt = true;
    setTimeout(() => {
      window.location.reload();
    }, 350);
  }

  dom.btnCloseRefreshModal.addEventListener('click', closeRefreshModal);
  dom.btnRefreshCancel.addEventListener('click', closeRefreshModal);
  dom.refreshModal.addEventListener('click', (e) => {
    if (e.target === dom.refreshModal) closeRefreshModal();
  });
  dom.btnRefreshExportPng.addEventListener('click', () => handleModalExport('image/png', 0.94));
  dom.btnRefreshExportJpg.addEventListener('click', () => handleModalExport('image/jpeg', 0.92));
  dom.btnRefreshDiscard.addEventListener('click', () => {
    if (pendingModalAction.mode === 'closeDoc') {
      const docId = pendingModalAction.docId;
      closeRefreshModal();
      performRemoveDoc(docId);
      return;
    }
    bypassUnloadPrompt = true;
    closeRefreshModal();
    window.location.reload();
  });

  window.addEventListener('beforeunload', (e) => {
    if (!bypassUnloadPrompt && S.hasUnsavedWork()) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  // Inline Editor events
  dom.btnInlineSave.addEventListener('click', saveInlineEditor);
  dom.btnInlineDelete.addEventListener('click', () => {
    const id = inlineEditingMarkId;
    closeInlineEditor();
    if (id) deleteMarkById(id);
  });
  dom.inlineLabelInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveInlineEditor();
    } else if (e.key === 'Escape') {
      closeInlineEditor();
    }
  });
  dom.inlineNoteInput.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      saveInlineEditor();
    } else if (e.key === 'Escape') {
      closeInlineEditor();
    }
  });

  // Shortcuts Modal
  dom.btnShortcuts.addEventListener('click', () => dom.shortcutsModal.classList.remove('hidden'));
  dom.btnCloseShortcuts.addEventListener('click', () => dom.shortcutsModal.classList.add('hidden'));
  dom.shortcutsModal.addEventListener('click', (e) => {
    if (e.target === dom.shortcutsModal) dom.shortcutsModal.classList.add('hidden');
  });

  // Global Keyboard Shortcuts
  window.addEventListener('keydown', (e) => {
    const ctrl = e.ctrlKey || e.metaKey;
    const isRefreshKey = e.key === 'F5' || (ctrl && e.key.toLowerCase() === 'r');
    if (isRefreshKey && S.hasUnsavedWork()) {
      e.preventDefault();
      openRefreshModal();
      return;
    }

    const activeTag = document.activeElement?.tagName;
    const isTyping = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';

    if (e.code === 'Space' && !isTyping) {
      e.preventDefault();
      if (!spaceDown) {
        spaceDown = true;
        if (S.activeDoc) dom.canvas.style.cursor = 'grab';
      }
      return;
    }

    if (isTyping) {
      if (e.key === 'Escape') {
        document.activeElement.blur();
        closeInlineEditor();
      }
      return;
    }

    if (ctrl && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey ? S.redo() : S.undo()) {
        updateUI();
        requestRender();
      }
      return;
    }
    if (ctrl && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      if (S.redo()) {
        updateUI();
        requestRender();
      }
      return;
    }
    if (ctrl && e.key.toLowerCase() === 'o') {
      e.preventDefault();
      dom.fileInput.click();
      return;
    }
    if (ctrl && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (S.activeDoc) triggerDownload(S.activeDoc, 'image/png');
      return;
    }
    if (ctrl && e.shiftKey && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      copyMarkedImage();
      return;
    }

    if (e.key === '?' || (e.shiftKey && e.key === '/')) {
      dom.shortcutsModal.classList.toggle('hidden');
      return;
    }

    if (e.key === 'Escape') {
      dom.shortcutsModal.classList.add('hidden');
      closeRefreshModal();
      closeRecentModal();
      closeInlineEditor();
      if (splineDraft) {
        finishSplineDraft(false);
        return;
      }
      if (S.tool === 'crop') {
        S.cropRect = null;
        setTool('dimension');
      }
      return;
    }

    if (e.key === 'Enter' && splineDraft) {
      e.preventDefault();
      finishSplineDraft(true);
      return;
    }

    if (e.key === 'Enter' && S.tool === 'crop') {
      e.preventDefault();
      applyCurrentCrop();
      return;
    }

    if (e.key === 'Backspace' && splineDraft) {
      e.preventDefault();
      if (splineDraft.points.length > 1) {
        splineDraft.points.pop();
        draftMark = { ...splineDraft.mark, points: [...splineDraft.points] };
        updateUI();
        requestRender();
      } else {
        finishSplineDraft(false);
      }
      return;
    }

    if ((e.key === 'Delete' || e.key === 'Backspace') && S.selectedMarkId) {
      e.preventDefault();
      const selMark = S.activeDoc?.marks.find((m) => m.id === S.selectedMarkId);
      if (e.key === 'Backspace' && selMark && selMark.type === 'text' && typeof selMark.x2 === 'number') {
        openTextBoxEditor(selMark);
        return;
      }
      deleteMarkById(S.selectedMarkId);
      return;
    }

    const key = e.key.toLowerCase();
    if (key === 'd') setTool('dimension');
    else if (key === 'u') setTool('curved');
    else if (key === 's') setTool('spline');
    else if (key === 'l') setTool('reference');
    else if (key === 'a') setTool('arrow');
    else if (key === 'r') setTool('rect');
    else if (key === 't') setTool('text');
    else if (key === 'v') setTool('select');
    else if (key === 'c') setTool('crop');
    else if (key === 'h') setTool('pan');
    else if (key === '[') runGeoOp('rot-90');
    else if (key === ']') runGeoOp('rot90');
    else if (key === '0') fitImageToViewport();
    else if (key === '=' || key === '+') zoomAt(1.2);
    else if (key === '-') zoomAt(1 / 1.2);
  });

  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space' && spaceDown) {
      spaceDown = false;
      const activeTag = document.activeElement?.tagName;
      const isTyping = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';
      if (!isTyping) {
        updateUI();
      } else if (S.activeDoc) {
        dom.canvas.style.cursor = 'crosshair';
      }
    }
  });

  // Movable & Resizable Style Panel
  const STYLE_PANEL_KEY = 'quickmark_style_panel_v1';

  function clampStylePanel() {
    const panel = dom.styleStrip;
    const area = panel.parentElement;
    if (!panel || !area) return;
    const areaRect = area.getBoundingClientRect();
    if (areaRect.width < 10 || areaRect.height < 10) return;

    const maxW = Math.max(118, Math.min(520, areaRect.width - 16));
    const maxH = Math.max(92, areaRect.height - 16);

    const curW = Math.min(maxW, Math.max(124, panel.offsetWidth || 162));
    panel.style.width = `${Math.round(curW)}px`;

    if (panel.style.height) {
      const curH = Math.min(maxH, Math.max(92, parseFloat(panel.style.height) || panel.offsetHeight));
      panel.style.height = `${Math.round(curH)}px`;
    }

    const leftVal = parseFloat(panel.style.left);
    const topVal = parseFloat(panel.style.top);
    const curL = Number.isFinite(leftVal) ? leftVal : 12;
    const curT = Number.isFinite(topVal) ? topVal : 12;
    const pRect = panel.getBoundingClientRect();
    const maxL = Math.max(6, areaRect.width - pRect.width - 6);
    const maxT = Math.max(6, areaRect.height - pRect.height - 6);

    panel.style.left = `${Math.round(Math.max(6, Math.min(maxL, curL)))}px`;
    panel.style.top = `${Math.round(Math.max(6, Math.min(maxT, curT)))}px`;
  }

  function saveStylePanelLayout() {
    try {
      const panel = dom.styleStrip;
      localStorage.setItem(
        STYLE_PANEL_KEY,
        JSON.stringify({
          left: parseFloat(panel.style.left) || 12,
          top: parseFloat(panel.style.top) || 12,
          width: parseFloat(panel.style.width) || 162,
          height: panel.style.height ? parseFloat(panel.style.height) : null,
        })
      );
    } catch {
      // ignore storage errors
    }
  }

  function resetStylePanelLayout() {
    const panel = dom.styleStrip;
    panel.style.left = '12px';
    panel.style.top = '12px';
    panel.style.width = '162px';
    panel.style.height = '';
    try {
      localStorage.removeItem(STYLE_PANEL_KEY);
    } catch {
      // ignore
    }
    clampStylePanel();
  }

  function loadStylePanelLayout() {
    try {
      const raw = localStorage.getItem(STYLE_PANEL_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved && typeof saved === 'object') {
        if (Number.isFinite(saved.left)) dom.styleStrip.style.left = `${saved.left}px`;
        if (Number.isFinite(saved.top)) dom.styleStrip.style.top = `${saved.top}px`;
        if (Number.isFinite(saved.width)) dom.styleStrip.style.width = `${saved.width}px`;
        if (Number.isFinite(saved.height)) dom.styleStrip.style.height = `${saved.height}px`;
      }
    } catch {
      // ignore
    }
  }

  (function initStylePanelDragResize() {
    let panelDrag = null;

    dom.styleStripHandle.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      e.preventDefault();
      e.stopPropagation();
      dom.styleStripHandle.setPointerCapture(e.pointerId);
      panelDrag = {
        mode: 'move',
        startX: e.clientX,
        startY: e.clientY,
        origLeft: dom.styleStrip.offsetLeft,
        origTop: dom.styleStrip.offsetTop,
      };
    });

    dom.styleStripHandle.addEventListener('pointermove', (e) => {
      if (!panelDrag || panelDrag.mode !== 'move') return;
      const nextL = panelDrag.origLeft + (e.clientX - panelDrag.startX);
      const nextT = panelDrag.origTop + (e.clientY - panelDrag.startY);
      dom.styleStrip.style.left = `${nextL}px`;
      dom.styleStrip.style.top = `${nextT}px`;
      clampStylePanel();
    });

    const endMove = () => {
      if (!panelDrag || panelDrag.mode !== 'move') return;
      panelDrag = null;
      saveStylePanelLayout();
    };
    dom.styleStripHandle.addEventListener('pointerup', endMove);
    dom.styleStripHandle.addEventListener('pointercancel', endMove);

    dom.styleStripHandle.addEventListener('dblclick', resetStylePanelLayout);
    dom.btnResetStylePanel.addEventListener('click', (e) => {
      e.stopPropagation();
      resetStylePanelLayout();
    });

    dom.styleStripResize.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      dom.styleStripResize.setPointerCapture(e.pointerId);
      panelDrag = {
        mode: 'resize',
        startX: e.clientX,
        startY: e.clientY,
        origW: dom.styleStrip.offsetWidth,
        origH: dom.styleStrip.offsetHeight,
      };
    });

    dom.styleStripResize.addEventListener('pointermove', (e) => {
      if (!panelDrag || panelDrag.mode !== 'resize') return;
      const nextW = Math.max(118, panelDrag.origW + (e.clientX - panelDrag.startX));
      const nextH = Math.max(92, panelDrag.origH + (e.clientY - panelDrag.startY));
      dom.styleStrip.style.width = `${Math.round(nextW)}px`;
      dom.styleStrip.style.height = `${Math.round(nextH)}px`;
      clampStylePanel();
    });

    const endResize = () => {
      if (!panelDrag || panelDrag.mode !== 'resize') return;
      panelDrag = null;
      saveStylePanelLayout();
    };
    dom.styleStripResize.addEventListener('pointerup', endResize);
    dom.styleStripResize.addEventListener('pointercancel', endResize);

    loadStylePanelLayout();
  })();

  window.addEventListener('resize', () => {
    if (S.activeDoc?.view.fitted) fitImageToViewport();
    else requestRender();
    clampStylePanel();
  });

  // Initial UI sync
  updateUI();
})();
