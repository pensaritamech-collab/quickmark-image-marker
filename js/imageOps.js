(() => {
  const MAX_DIM = 4096;

  function createCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }

  function makeThumbUrl(canvas) {
    const maxW = 160;
    const scale = Math.min(1, maxW / canvas.width);
    const t = createCanvas(canvas.width * scale, canvas.height * scale);
    const ctx = t.getContext('2d');
    ctx.drawImage(canvas, 0, 0, t.width, t.height);
    return t.toDataURL('image/jpeg', 0.75);
  }

  function imageElementToCanvas(img) {
    let w = img.naturalWidth || img.width;
    let h = img.naturalHeight || img.height;
    if (w > MAX_DIM || h > MAX_DIM) {
      const scale = Math.min(MAX_DIM / w, MAX_DIM / h);
      w = Math.round(w * scale);
      h = Math.round(h * scale);
    }
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    return canvas;
  }

  function loadBlobToCanvas(blob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = imageElementToCanvas(img);
          const thumbUrl = makeThumbUrl(canvas);
          URL.revokeObjectURL(url);
          resolve({ canvas, thumbUrl });
        } catch (err) {
          URL.revokeObjectURL(url);
          reject(err);
        }
      };
      img.onerror = (err) => {
        URL.revokeObjectURL(url);
        reject(err);
      };
      img.src = url;
    });
  }

  function transformPoint(x, y, w, h, op) {
    switch (op) {
      case 'rot90':
        return { x: h - y, y: x };
      case 'rot-90':
        return { x: y, y: w - x };
      case 'flipH':
        return { x: w - x, y };
      case 'flipV':
        return { x: x, y: h - y };
      default:
        return { x, y };
    }
  }

  function transformMarks(marks, w, h, op) {
    return marks.map((m) => {
      const p1 = transformPoint(m.x1, m.y1, w, h, op);
      const next = { ...m, x1: p1.x, y1: p1.y };
      if (typeof m.x2 === 'number' && typeof m.y2 === 'number') {
        const p2 = transformPoint(m.x2, m.y2, w, h, op);
        next.x2 = p2.x;
        next.y2 = p2.y;
      }
      if (typeof m.cx === 'number' && typeof m.cy === 'number') {
        const cp = transformPoint(m.cx, m.cy, w, h, op);
        next.cx = cp.x;
        next.cy = cp.y;
      }
      if (Array.isArray(m.points)) {
        next.points = m.points.map((pt) => transformPoint(pt.x, pt.y, w, h, op));
      }
      if (m.labelOffset) {
        if (op === 'rot90') next.labelOffset = { dx: -m.labelOffset.dy, dy: m.labelOffset.dx };
        else if (op === 'rot-90') next.labelOffset = { dx: m.labelOffset.dy, dy: -m.labelOffset.dx };
        else if (op === 'flipH') next.labelOffset = { dx: -m.labelOffset.dx, dy: m.labelOffset.dy };
        else if (op === 'flipV') next.labelOffset = { dx: m.labelOffset.dx, dy: -m.labelOffset.dy };
      }
      return next;
    });
  }

  function applyGeometryOp(doc, op) {
    const src = doc.baseCanvas;
    const w = src.width;
    const h = src.height;
    const isSwap = op === 'rot90' || op === 'rot-90';
    const dst = createCanvas(isSwap ? h : w, isSwap ? w : h);
    const ctx = dst.getContext('2d');

    ctx.save();
    if (op === 'rot90') {
      ctx.translate(h, 0);
      ctx.rotate(Math.PI / 2);
    } else if (op === 'rot-90') {
      ctx.translate(0, w);
      ctx.rotate(-Math.PI / 2);
    } else if (op === 'flipH') {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    } else if (op === 'flipV') {
      ctx.translate(0, h);
      ctx.scale(1, -1);
    }
    ctx.drawImage(src, 0, 0);
    ctx.restore();

    doc.baseCanvas = dst;
    doc.marks = transformMarks(doc.marks, w, h, op);
    doc.thumbUrl = makeThumbUrl(dst);
  }

  function bakeAdjustmentsIntoCanvas(doc) {
    const src = doc.baseCanvas;
    const { fineRotate, brightness, contrast } = doc.adjustments;
    const dst = createCanvas(src.width, src.height);
    const ctx = dst.getContext('2d');
    drawFilteredPhoto(ctx, src, doc.adjustments);
    return dst;
  }

  function drawFilteredPhoto(ctx, baseCanvas, adjustments) {
    const w = baseCanvas.width;
    const h = baseCanvas.height;
    const { fineRotate, brightness, contrast } = adjustments;

    ctx.save();
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(0, 0, w, h);

    if (brightness !== 100 || contrast !== 100) {
      ctx.filter = `brightness(${brightness}%) contrast(${contrast}%)`;
    }

    if (fineRotate !== 0) {
      const rad = (fineRotate * Math.PI) / 180;
      // Zoom slightly so corners stay filled when straightening small angles
      const absSin = Math.abs(Math.sin(rad));
      const absCos = Math.abs(Math.cos(rad));
      const scale = Math.max(
        (w * absCos + h * absSin) / w,
        (w * absSin + h * absCos) / h
      );
      ctx.translate(w / 2, h / 2);
      ctx.rotate(rad);
      ctx.scale(scale, scale);
      ctx.drawImage(baseCanvas, -w / 2, -h / 2);
    } else {
      ctx.drawImage(baseCanvas, 0, 0);
    }
    ctx.restore();
  }

  function applyCrop(doc, rect) {
    const rx = Math.max(0, Math.round(rect.x));
    const ry = Math.max(0, Math.round(rect.y));
    const rw = Math.max(10, Math.min(doc.baseCanvas.width - rx, Math.round(rect.w)));
    const rh = Math.max(10, Math.min(doc.baseCanvas.height - ry, Math.round(rect.h)));

    // Bake fine rotation/brightness if fineRotate is active so crop matches what user sees
    const source =
      doc.adjustments.fineRotate !== 0 ? bakeAdjustmentsIntoCanvas(doc) : doc.baseCanvas;

    const dst = createCanvas(rw, rh);
    const ctx = dst.getContext('2d');
    ctx.drawImage(source, rx, ry, rw, rh, 0, 0, rw, rh);

    if (doc.adjustments.fineRotate !== 0) {
      doc.adjustments = { fineRotate: 0, brightness: 100, contrast: 100 };
    }

    doc.baseCanvas = dst;
    doc.marks = doc.marks
      .map((m) => {
        const next = { ...m, x1: m.x1 - rx, y1: m.y1 - ry };
        if (typeof m.x2 === 'number' && typeof m.y2 === 'number') {
          next.x2 = m.x2 - rx;
          next.y2 = m.y2 - ry;
        }
        if (typeof m.cx === 'number' && typeof m.cy === 'number') {
          next.cx = m.cx - rx;
          next.cy = m.cy - ry;
        }
        if (Array.isArray(m.points)) {
          next.points = m.points.map((pt) => ({ x: pt.x - rx, y: pt.y - ry }));
        }
        return next;
      })
      .filter((m) => {
        const xs = [m.x1];
        const ys = [m.y1];
        if (typeof m.x2 === 'number') { xs.push(m.x2); ys.push(m.y2); }
        if (typeof m.cx === 'number') { xs.push(m.cx); ys.push(m.cy); }
        if (Array.isArray(m.points)) {
          m.points.forEach((pt) => { xs.push(pt.x); ys.push(pt.y); });
        }
        const minX = Math.min(...xs);
        const maxX = Math.max(...xs);
        const minY = Math.min(...ys);
        const maxY = Math.max(...ys);
        return maxX >= 0 && minX <= rw && maxY >= 0 && minY <= rh;
      });
    doc.thumbUrl = makeThumbUrl(dst);
  }

  function createDemoSiteCanvas() {
    const w = 1400;
    const h = 920;
    const c = createCanvas(w, h);
    const ctx = c.getContext('2d');

    // Sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, 420);
    sky.addColorStop(0, '#4d7ea8');
    sky.addColorStop(1, '#a9c8df');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, 460);

    // Sidewalk / ground
    ctx.fillStyle = '#474c54';
    ctx.fillRect(0, 740, w, 180);
    ctx.fillStyle = '#626872';
    ctx.fillRect(0, 740, w, 14);

    // Building facade
    ctx.fillStyle = '#d7d3cb';
    ctx.fillRect(140, 140, 1120, 600);

    // Roof parapet trim
    ctx.fillStyle = '#9aa0a8';
    ctx.fillRect(130, 125, 1140, 28);

    // Fascia Signboard Area
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(210, 210, 980, 145);
    ctx.strokeStyle = '#374151';
    ctx.lineWidth = 4;
    ctx.strokeRect(210, 210, 980, 145);

    ctx.fillStyle = '#9ca3af';
    ctx.font = '600 26px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('STOREFRONT FASCIA SIGN BOARD AREA', 700, 282);

    // Left glass window
    ctx.fillStyle = '#25394d';
    ctx.fillRect(230, 415, 360, 240);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 6;
    ctx.strokeRect(230, 415, 360, 240);

    // Center entrance glass door
    ctx.fillStyle = '#1e2f40';
    ctx.fillRect(635, 415, 190, 325);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 6;
    ctx.strokeRect(635, 415, 190, 325);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(798, 560, 10, 45);

    // Right pillar + display panel
    ctx.fillStyle = '#c4bfb5';
    ctx.fillRect(865, 390, 110, 350);
    ctx.fillStyle = '#25394d';
    ctx.fillRect(1010, 415, 170, 240);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 6;
    ctx.strokeRect(1010, 415, 170, 240);

    // Subtle watermark caption
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '500 16px Segoe UI, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Sample Storefront Photo — Draw lines to mark dimensions A?, B?, C?...', 24, 885);

    return { canvas: c, thumbUrl: makeThumbUrl(c) };
  }

  window.ImageOps = {
    createCanvas,
    makeThumbUrl,
    loadBlobToCanvas,
    applyGeometryOp,
    applyCrop,
    drawFilteredPhoto,
    createDemoSiteCanvas,
  };
})();
