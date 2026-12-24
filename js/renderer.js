(() => {
  const LABEL_SIZE_MULT = { xs: 0.56, sm: 0.78, md: 1.0, lg: 1.38 };
  const THICKNESS_MULT = { xs: 0.5, sm: 0.75, md: 1.0, lg: 1.52 };

  function getScaleFactor(imgW, imgH, sizeKey = 'md', map = LABEL_SIZE_MULT) {
    const diag = Math.hypot(imgW, imgH);
    const base = Math.max(0.72, Math.min(2.8, diag / 1400));
    return base * (map[sizeKey] || 1);
  }

  function getTextBoxMetrics(imgW, imgH, labelSize = 'md') {
    const scale = getScaleFactor(imgW, imgH, labelSize, LABEL_SIZE_MULT);
    const fontSize = Math.max(10, Math.round(18 * scale));
    const lineHeight = Math.round(fontSize * 1.3);
    const padX = Math.max(6, Math.round(9 * scale));
    const padY = Math.max(5, Math.round(7 * scale));
    return { scale, fontSize, lineHeight, padX, padY };
  }

  function wrapTextLines(ctx, text, maxWidth) {
    const rawLines = String(text || '').split(/\r?\n/);
    const out = [];
    const safeMax = Math.max(20, maxWidth);

    rawLines.forEach((paragraph) => {
      if (paragraph === '') {
        out.push('');
        return;
      }
      const words = paragraph.split(/(\s+)/);
      let current = '';
      for (let i = 0; i < words.length; i++) {
        const token = words[i];
        const test = current + token;
        if (ctx.measureText(test).width <= safeMax || current === '') {
          if (ctx.measureText(test).width > safeMax && current === '') {
            // Break long single word character-by-character
            let chunk = '';
            for (const ch of token) {
              if (ctx.measureText(chunk + ch).width > safeMax && chunk !== '') {
                out.push(chunk);
                chunk = ch;
              } else {
                chunk += ch;
              }
            }
            current = chunk;
          } else {
            current = test;
          }
        } else {
          out.push(current.replace(/\s+$/, ''));
          current = token.replace(/^\s+/, '');
        }
      }
      if (current !== '' || paragraph === '') {
        out.push(current.replace(/\s+$/, ''));
      }
    });
    return out;
  }

  function applyLineDash(ctx, lineStyle, lineW) {
    if (lineStyle === 'dashed') {
      ctx.setLineDash([lineW * 4.2, lineW * 2.6]);
    } else if (lineStyle === 'dotted') {
      ctx.setLineDash([lineW * 1.1, lineW * 2.4]);
    } else {
      ctx.setLineDash([]);
    }
  }

  function getSplineSegments(points) {
    if (!Array.isArray(points) || points.length < 2) return [];
    const n = points.length;
    const segs = [];
    for (let i = 0; i < n - 1; i++) {
      const p0 = points[i];
      const p1 = points[i + 1];
      const pPrev = i > 0 ? points[i - 1] : { x: 2 * points[0].x - points[1].x, y: 2 * points[0].y - points[1].y };
      const pNext = i + 2 < n ? points[i + 2] : { x: 2 * points[n - 1].x - points[n - 2].x, y: 2 * points[n - 1].y - points[n - 2].y };
      segs.push({
        p0,
        cp1: { x: p0.x + (p1.x - pPrev.x) / 6, y: p0.y + (p1.y - pPrev.y) / 6 },
        cp2: { x: p1.x - (pNext.x - p0.x) / 6, y: p1.y - (pNext.y - p0.y) / 6 },
        p1,
      });
    }
    return segs;
  }

  function sampleSplinePoints(points, stepsPerSeg = 14) {
    const segs = getSplineSegments(points);
    if (segs.length === 0) return points ? [...points] : [];
    const out = [{ x: segs[0].p0.x, y: segs[0].p0.y }];
    for (const s of segs) {
      for (let step = 1; step <= stepsPerSeg; step++) {
        const t = step / stepsPerSeg;
        const omt = 1 - t;
        const omt2 = omt * omt;
        const t2 = t * t;
        out.push({
          x: omt2 * omt * s.p0.x + 3 * omt2 * t * s.cp1.x + 3 * omt * t2 * s.cp2.x + t2 * t * s.p1.x,
          y: omt2 * omt * s.p0.y + 3 * omt2 * t * s.cp1.y + 3 * omt * t2 * s.cp2.y + t2 * t * s.p1.y,
        });
      }
    }
    return out;
  }

  function getSplineMidpoint(points) {
    const sampled = sampleSplinePoints(points, 12);
    if (sampled.length === 0) return { x: 0, y: 0 };
    if (sampled.length === 1) return { x: sampled[0].x, y: sampled[0].y };
    let total = 0;
    const lengths = [];
    for (let i = 1; i < sampled.length; i++) {
      const len = Math.hypot(sampled[i].x - sampled[i - 1].x, sampled[i].y - sampled[i - 1].y);
      lengths.push(len);
      total += len;
    }
    if (total < 1e-3) return { x: sampled[0].x, y: sampled[0].y };
    const half = total / 2;
    let acc = 0;
    for (let i = 0; i < lengths.length; i++) {
      if (acc + lengths[i] >= half) {
        const ratio = lengths[i] > 0 ? (half - acc) / lengths[i] : 0;
        const a = sampled[i];
        const b = sampled[i + 1];
        return { x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio };
      }
      acc += lengths[i];
    }
    return { x: sampled[sampled.length - 1].x, y: sampled[sampled.length - 1].y };
  }

  function getCurveMidpoint(mark) {
    const cx = typeof mark.cx === 'number' ? mark.cx : (mark.x1 + mark.x2) / 2;
    const cy = typeof mark.cy === 'number' ? mark.cy : (mark.y1 + mark.y2) / 2;
    return {
      x: 0.25 * mark.x1 + 0.5 * cx + 0.25 * mark.x2,
      y: 0.25 * mark.y1 + 0.5 * cy + 0.25 * mark.y2,
    };
  }

  function getLabelCenter(mark) {
    const ox = mark.labelOffset ? mark.labelOffset.dx : 0;
    const oy = mark.labelOffset ? mark.labelOffset.dy : 0;
    if (mark.type === 'rect') {
      return {
        x: Math.min(mark.x1, mark.x2) + Math.abs(mark.x2 - mark.x1) / 2 + ox,
        y: Math.min(mark.y1, mark.y2) + oy,
      };
    }
    if (mark.type === 'text') {
      return { x: mark.x1 + ox, y: mark.y1 + oy };
    }
    if (mark.type === 'curved') {
      const mid = getCurveMidpoint(mark);
      return { x: mid.x + ox, y: mid.y + oy };
    }
    if (mark.type === 'spline') {
      const mid = getSplineMidpoint(mark.points || []);
      return { x: mid.x + ox, y: mid.y + oy };
    }
    return {
      x: (mark.x1 + mark.x2) / 2 + ox,
      y: (mark.y1 + mark.y2) / 2 + oy,
    };
  }

  function drawArrowHead(ctx, tipX, tipY, fromX, fromY, headLen, color, lineW) {
    const angle = Math.atan2(tipY - fromY, tipX - fromX);
    const spread = Math.PI / 6.5;
    const xA = tipX - headLen * Math.cos(angle - spread);
    const yA = tipY - headLen * Math.sin(angle - spread);
    const xB = tipX - headLen * Math.cos(angle + spread);
    const yB = tipY - headLen * Math.sin(angle + spread);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Dark outline
    ctx.strokeStyle = 'rgba(0,0,0,0.8)';
    ctx.lineWidth = lineW + 2.5;
    ctx.beginPath();
    ctx.moveTo(xA, yA);
    ctx.lineTo(tipX, tipY);
    ctx.lineTo(xB, yB);
    ctx.stroke();

    // Colored stroke
    ctx.strokeStyle = color;
    ctx.lineWidth = lineW;
    ctx.beginPath();
    ctx.moveTo(xA, yA);
    ctx.lineTo(tipX, tipY);
    ctx.lineTo(xB, yB);
    ctx.stroke();
    ctx.restore();
  }

  function drawTickEnd(ctx, tipX, tipY, fromX, fromY, tickLen, color, lineW) {
    const angle = Math.atan2(tipY - fromY, tipX - fromX) + Math.PI / 2;
    const dx = (tickLen / 2) * Math.cos(angle);
    const dy = (tickLen / 2) * Math.sin(angle);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.8)';
    ctx.lineWidth = lineW + 2.5;
    ctx.beginPath();
    ctx.moveTo(tipX - dx, tipY - dy);
    ctx.lineTo(tipX + dx, tipY + dy);
    ctx.stroke();

    ctx.strokeStyle = color;
    ctx.lineWidth = lineW;
    ctx.beginPath();
    ctx.moveTo(tipX - dx, tipY - dy);
    ctx.lineTo(tipX + dx, tipY + dy);
    ctx.stroke();
    ctx.restore();
  }

  function drawDotEnd(ctx, x, y, radius, color) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, radius + 1.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.82)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  }

  function drawBadge(ctx, cx, cy, text, note, color, scale, isSelected) {
    if (!text) return null;
    const display = note
      ? (/\r?\n/.test(note) ? `${text}\n(${note})` : `${text} (${note})`)
      : text;
    const lines = String(display).split(/\r?\n/);
    const fontSize = Math.round(16 * scale);
    const lineHeight = Math.round(fontSize * 1.25);
    ctx.save();
    ctx.font = `700 ${fontSize}px Segoe UI, -apple-system, sans-serif`;
    let maxW = 0;
    for (const ln of lines) {
      const w = ctx.measureText(ln || ' ').width;
      if (w > maxW) maxW = w;
    }
    const padX = Math.round(9 * scale);
    const padY = Math.round(5 * scale);
    const boxW = maxW + padX * 2;
    const totalTextH = lines.length * lineHeight - (lineHeight - fontSize);
    const boxH = totalTextH + padY * 2;
    const rx = cx - boxW / 2;
    const ry = cy - boxH / 2;
    const radius = Math.round(6 * scale);

    // Shadow
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 6 * scale;
    ctx.shadowOffsetY = 2 * scale;

    // Pill background
    ctx.beginPath();
    ctx.roundRect(rx, ry, boxW, boxH, radius);
    ctx.fillStyle = 'rgba(13, 16, 23, 0.92)';
    ctx.fill();

    ctx.shadowColor = 'transparent';
    ctx.lineWidth = Math.max(1.5, (isSelected ? 2.8 : 1.8) * scale);
    ctx.strokeStyle = isSelected ? '#60a5fa' : color;
    ctx.stroke();

    // Label text (single or multi-line)
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const startY = ry + padY + fontSize / 2 + 0.5 * scale;
    lines.forEach((ln, i) => {
      ctx.fillText(ln, cx, startY + i * lineHeight);
    });
    ctx.restore();

    return { x: rx, y: ry, w: boxW, h: boxH };
  }

  function drawMark(ctx, mark, imgW, imgH, isSelected, zoomForHandles = 1, isEditingThis = false) {
    const labelScale = getScaleFactor(imgW, imgH, mark.labelSize || mark.size || 'md', LABEL_SIZE_MULT);
    const lineScale = getScaleFactor(imgW, imgH, mark.lineThickness || mark.size || 'md', THICKNESS_MULT);
    const lineW = Math.max(1.4, 3.2 * lineScale);
    const headLen = Math.max(8, 12.5 * Math.max(0.82, lineScale));
    const color = mark.color || '#facc15';
    const lineStyle = mark.lineStyle || (mark.type === 'reference' ? 'dashed' : 'solid');

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (mark.type === 'dimension' || mark.type === 'arrow' || mark.type === 'reference') {
      ctx.save();
      applyLineDash(ctx, lineStyle, lineW);

      // Halo behind line
      ctx.strokeStyle = 'rgba(0,0,0,0.78)';
      ctx.lineWidth = lineW + 2.4;
      ctx.beginPath();
      ctx.moveTo(mark.x1, mark.y1);
      ctx.lineTo(mark.x2, mark.y2);
      ctx.stroke();

      // Main line
      ctx.strokeStyle = color;
      ctx.lineWidth = lineW;
      ctx.beginPath();
      ctx.moveTo(mark.x1, mark.y1);
      ctx.lineTo(mark.x2, mark.y2);
      ctx.stroke();
      ctx.restore();

      if (mark.type === 'dimension' || mark.type === 'arrow') {
        const endStyle = mark.type === 'arrow' ? 'arrow' : (mark.endStyle || 'arrow');
        if (endStyle === 'arrow') {
          drawArrowHead(ctx, mark.x2, mark.y2, mark.x1, mark.y1, headLen, color, lineW);
          if (mark.type === 'dimension') {
            drawArrowHead(ctx, mark.x1, mark.y1, mark.x2, mark.y2, headLen, color, lineW);
          }
        } else if (endStyle === 'tick') {
          drawTickEnd(ctx, mark.x1, mark.y1, mark.x2, mark.y2, headLen * 1.15, color, lineW);
          drawTickEnd(ctx, mark.x2, mark.y2, mark.x1, mark.y1, headLen * 1.15, color, lineW);
        } else if (endStyle === 'dot') {
          drawDotEnd(ctx, mark.x1, mark.y1, lineW * 1.4, color);
          drawDotEnd(ctx, mark.x2, mark.y2, lineW * 1.4, color);
        }
      } else if (mark.type === 'reference') {
        drawDotEnd(ctx, mark.x1, mark.y1, Math.max(2, lineW * 1.1), color);
        drawDotEnd(ctx, mark.x2, mark.y2, Math.max(2, lineW * 1.1), color);
      }

      if (mark.label || mark.note) {
        const lc = getLabelCenter(mark);
        if (mark.labelOffset && (Math.abs(mark.labelOffset.dx) > 4 || Math.abs(mark.labelOffset.dy) > 4)) {
          const mx = (mark.x1 + mark.x2) / 2;
          const my = (mark.y1 + mark.y2) / 2;
          ctx.save();
          ctx.setLineDash([4 * labelScale, 4 * labelScale]);
          ctx.strokeStyle = color;
          ctx.lineWidth = Math.max(1, 1.4 * labelScale);
          ctx.beginPath();
          ctx.moveTo(mx, my);
          ctx.lineTo(lc.x, lc.y);
          ctx.stroke();
          ctx.restore();
        }

        drawBadge(ctx, lc.x, lc.y, mark.label || mark.note, mark.label ? mark.note : '', color, labelScale, isSelected);
      }
    } else if (mark.type === 'curved') {
      const cx = typeof mark.cx === 'number' ? mark.cx : (mark.x1 + mark.x2) / 2;
      const cy = typeof mark.cy === 'number' ? mark.cy : (mark.y1 + mark.y2) / 2;

      ctx.save();
      applyLineDash(ctx, lineStyle, lineW);

      // Halo behind curve
      ctx.strokeStyle = 'rgba(0,0,0,0.78)';
      ctx.lineWidth = lineW + 2.4;
      ctx.beginPath();
      ctx.moveTo(mark.x1, mark.y1);
      ctx.quadraticCurveTo(cx, cy, mark.x2, mark.y2);
      ctx.stroke();

      // Main curved stroke
      ctx.strokeStyle = color;
      ctx.lineWidth = lineW;
      ctx.beginPath();
      ctx.moveTo(mark.x1, mark.y1);
      ctx.quadraticCurveTo(cx, cy, mark.x2, mark.y2);
      ctx.stroke();
      ctx.restore();

      const from1X = Math.hypot(cx - mark.x1, cy - mark.y1) > 1 ? cx : mark.x2;
      const from1Y = Math.hypot(cx - mark.x1, cy - mark.y1) > 1 ? cy : mark.y2;
      const from2X = Math.hypot(cx - mark.x2, cy - mark.y2) > 1 ? cx : mark.x1;
      const from2Y = Math.hypot(cx - mark.x2, cy - mark.y2) > 1 ? cy : mark.y1;

      const endStyle = mark.endStyle || 'arrow';
      if (endStyle === 'arrow') {
        drawArrowHead(ctx, mark.x1, mark.y1, from1X, from1Y, headLen, color, lineW);
        drawArrowHead(ctx, mark.x2, mark.y2, from2X, from2Y, headLen, color, lineW);
      } else if (endStyle === 'tick') {
        drawTickEnd(ctx, mark.x1, mark.y1, from1X, from1Y, headLen * 1.15, color, lineW);
        drawTickEnd(ctx, mark.x2, mark.y2, from2X, from2Y, headLen * 1.15, color, lineW);
      } else if (endStyle === 'dot') {
        drawDotEnd(ctx, mark.x1, mark.y1, lineW * 1.4, color);
        drawDotEnd(ctx, mark.x2, mark.y2, lineW * 1.4, color);
      }

      if (mark.label || mark.note) {
        const lc = getLabelCenter(mark);
        const mid = getCurveMidpoint(mark);
        if (mark.labelOffset && (Math.abs(mark.labelOffset.dx) > 4 || Math.abs(mark.labelOffset.dy) > 4)) {
          ctx.save();
          ctx.setLineDash([4 * labelScale, 4 * labelScale]);
          ctx.strokeStyle = color;
          ctx.lineWidth = Math.max(1, 1.4 * labelScale);
          ctx.beginPath();
          ctx.moveTo(mid.x, mid.y);
          ctx.lineTo(lc.x, lc.y);
          ctx.stroke();
          ctx.restore();
        }
        drawBadge(ctx, lc.x, lc.y, mark.label || mark.note, mark.label ? mark.note : '', color, labelScale, isSelected);
      }
    } else if (mark.type === 'spline') {
      const pts = mark.points || [];
      if (pts.length === 1) {
        drawDotEnd(ctx, pts[0].x, pts[0].y, Math.max(3, lineW * 1.3), color);
      } else if (pts.length >= 2) {
        const segs = getSplineSegments(pts);

        ctx.save();
        applyLineDash(ctx, lineStyle, lineW);

        // Halo
        ctx.strokeStyle = 'rgba(0,0,0,0.78)';
        ctx.lineWidth = lineW + 2.4;
        ctx.beginPath();
        ctx.moveTo(segs[0].p0.x, segs[0].p0.y);
        segs.forEach((s) => ctx.bezierCurveTo(s.cp1.x, s.cp1.y, s.cp2.x, s.cp2.y, s.p1.x, s.p1.y));
        ctx.stroke();

        // Main spline
        ctx.strokeStyle = color;
        ctx.lineWidth = lineW;
        ctx.beginPath();
        ctx.moveTo(segs[0].p0.x, segs[0].p0.y);
        segs.forEach((s) => ctx.bezierCurveTo(s.cp1.x, s.cp1.y, s.cp2.x, s.cp2.y, s.p1.x, s.p1.y));
        ctx.stroke();
        ctx.restore();

        const first = segs[0];
        const last = segs[segs.length - 1];
        const from1X = Math.hypot(first.cp1.x - first.p0.x, first.cp1.y - first.p0.y) > 0.5 ? first.cp1.x : first.p1.x;
        const from1Y = Math.hypot(first.cp1.x - first.p0.x, first.cp1.y - first.p0.y) > 0.5 ? first.cp1.y : first.p1.y;
        const from2X = Math.hypot(last.p1.x - last.cp2.x, last.p1.y - last.cp2.y) > 0.5 ? last.cp2.x : last.p0.x;
        const from2Y = Math.hypot(last.p1.x - last.cp2.x, last.p1.y - last.cp2.y) > 0.5 ? last.cp2.y : last.p0.y;

        const endStyle = mark.endStyle || 'arrow';
        if (endStyle === 'arrow') {
          drawArrowHead(ctx, first.p0.x, first.p0.y, from1X, from1Y, headLen, color, lineW);
          drawArrowHead(ctx, last.p1.x, last.p1.y, from2X, from2Y, headLen, color, lineW);
        } else if (endStyle === 'tick') {
          drawTickEnd(ctx, first.p0.x, first.p0.y, from1X, from1Y, headLen * 1.15, color, lineW);
          drawTickEnd(ctx, last.p1.x, last.p1.y, from2X, from2Y, headLen * 1.15, color, lineW);
        } else if (endStyle === 'dot') {
          drawDotEnd(ctx, first.p0.x, first.p0.y, lineW * 1.4, color);
          drawDotEnd(ctx, last.p1.x, last.p1.y, lineW * 1.4, color);
        }

        if (mark.label || mark.note) {
          const lc = getLabelCenter(mark);
          const mid = getSplineMidpoint(pts);
          if (mark.labelOffset && (Math.abs(mark.labelOffset.dx) > 4 || Math.abs(mark.labelOffset.dy) > 4)) {
            ctx.save();
            ctx.setLineDash([4 * labelScale, 4 * labelScale]);
            ctx.strokeStyle = color;
            ctx.lineWidth = Math.max(1, 1.4 * labelScale);
            ctx.beginPath();
            ctx.moveTo(mid.x, mid.y);
            ctx.lineTo(lc.x, lc.y);
            ctx.stroke();
            ctx.restore();
          }
          drawBadge(ctx, lc.x, lc.y, mark.label || mark.note, mark.label ? mark.note : '', color, labelScale, isSelected);
        }
      }
    } else if (mark.type === 'rect') {
      const rx = Math.min(mark.x1, mark.x2);
      const ry = Math.min(mark.y1, mark.y2);
      const rw = Math.abs(mark.x2 - mark.x1);
      const rh = Math.abs(mark.y2 - mark.y1);

      ctx.save();
      applyLineDash(ctx, lineStyle, lineW);
      ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      ctx.lineWidth = lineW + 2.4;
      ctx.strokeRect(rx, ry, rw, rh);

      ctx.strokeStyle = color;
      ctx.lineWidth = lineW;
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.restore();

      if (mark.label) {
        const lc = getLabelCenter(mark);
        drawBadge(ctx, lc.x, lc.y, mark.label, mark.note, color, labelScale, isSelected);
      }
    } else if (mark.type === 'text') {
      if (typeof mark.x2 !== 'number' || typeof mark.y2 !== 'number') {
        const lc = getLabelCenter(mark);
        drawBadge(ctx, lc.x, lc.y, mark.label || 'Note', mark.note, color, labelScale, isSelected);
      } else {
        const rx = Math.min(mark.x1, mark.x2);
        const ry = Math.min(mark.y1, mark.y2);
        const rw = Math.max(24, Math.abs(mark.x2 - mark.x1));
        const rh = Math.max(20, Math.abs(mark.y2 - mark.y1));
        const tm = getTextBoxMetrics(imgW, imgH, mark.labelSize || mark.size || 'md');
        const radius = Math.round(5 * Math.max(0.8, lineScale));

        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = 8 * labelScale;
        ctx.shadowOffsetY = 2 * labelScale;

        ctx.beginPath();
        ctx.roundRect(rx, ry, rw, rh, radius);
        ctx.fillStyle = 'rgba(13, 16, 23, 0.88)';
        ctx.fill();

        ctx.shadowColor = 'transparent';
        applyLineDash(ctx, lineStyle, lineW);
        ctx.lineWidth = isSelected ? Math.max(2, lineW) : lineW;
        ctx.strokeStyle = isSelected ? '#60a5fa' : color;
        ctx.stroke();
        ctx.restore();

        if (!isEditingThis) {
          // Clipped wrapped text inside box
          const rawText = (mark.label || '').trim();
          const textToRender = rawText || 'Text Box';
          ctx.save();
          ctx.beginPath();
          ctx.rect(rx + tm.padX * 0.5, ry + tm.padY * 0.5, Math.max(4, rw - tm.padX), Math.max(4, rh - tm.padY));
          ctx.clip();

          ctx.font = `600 ${tm.fontSize}px Segoe UI, -apple-system, sans-serif`;
          ctx.fillStyle = rawText ? color : 'rgba(148, 163, 184, 0.7)';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';

          const lines = wrapTextLines(ctx, textToRender, rw - tm.padX * 2);
          let ty = ry + tm.padY;
          for (const line of lines) {
            if (ty > ry + rh - tm.padY * 0.3) break;
            ctx.fillText(line, rx + tm.padX, ty);
            ty += tm.lineHeight;
          }
          ctx.restore();
        }
      }
    }

    // Draw selection handles in screen-consistent size
    if (isSelected && !isEditingThis) {
      const invZ = 1 / Math.max(0.25, zoomForHandles);
      if (mark.type === 'text' && typeof mark.x2 === 'number' && typeof mark.y2 === 'number') {
        const rx = Math.min(mark.x1, mark.x2);
        const ry = Math.min(mark.y1, mark.y2);
        const rw = Math.abs(mark.x2 - mark.x1);
        const rh = Math.abs(mark.y2 - mark.y1);
        const hs = 8 * invZ;
        const pts = [
          [rx, ry],
          [rx + rw / 2, ry],
          [rx + rw, ry],
          [rx + rw, ry + rh / 2],
          [rx + rw, ry + rh],
          [rx + rw / 2, ry + rh],
          [rx, ry + rh],
          [rx, ry + rh / 2],
        ];
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#3b82f6';
        ctx.lineWidth = 1.8 * invZ;
        pts.forEach(([hx, hy]) => {
          ctx.fillRect(hx - hs / 2, hy - hs / 2, hs, hs);
          ctx.strokeRect(hx - hs / 2, hy - hs / 2, hs, hs);
        });
      } else if (mark.type === 'spline') {
        const hr = 6 * invZ;
        const pts = mark.points || [];
        pts.forEach((p, idx) => {
          ctx.beginPath();
          ctx.arc(p.x, p.y, hr, 0, Math.PI * 2);
          ctx.fillStyle = idx === 0 || idx === pts.length - 1 ? '#ffffff' : '#22d3ee';
          ctx.fill();
          ctx.lineWidth = 2 * invZ;
          ctx.strokeStyle = '#3b82f6';
          ctx.stroke();
        });
      } else {
        const hr = 6 * invZ;
        const pts = mark.type === 'text'
          ? [{ x: mark.x1, y: mark.y1 }]
          : [{ x: mark.x1, y: mark.y1 }, { x: mark.x2, y: mark.y2 }];

        pts.forEach((p) => {
          ctx.beginPath();
          ctx.arc(p.x, p.y, hr, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.lineWidth = 2 * invZ;
          ctx.strokeStyle = '#3b82f6';
          ctx.stroke();
        });

        // Curve bend control handle (diamond) + subtle tether
        if (mark.type === 'curved' && typeof mark.cx === 'number' && typeof mark.cy === 'number') {
          const mid = getCurveMidpoint(mark);
          ctx.save();
          ctx.setLineDash([4 * invZ, 4 * invZ]);
          ctx.strokeStyle = 'rgba(59, 130, 246, 0.75)';
          ctx.lineWidth = 1.4 * invZ;
          ctx.beginPath();
          ctx.moveTo(mid.x, mid.y);
          ctx.lineTo(mark.cx, mark.cy);
          ctx.stroke();
          ctx.restore();

          const ds = 7.5 * invZ;
          ctx.beginPath();
          ctx.moveTo(mark.cx, mark.cy - ds);
          ctx.lineTo(mark.cx + ds, mark.cy);
          ctx.lineTo(mark.cx, mark.cy + ds);
          ctx.lineTo(mark.cx - ds, mark.cy);
          ctx.closePath();
          ctx.fillStyle = '#22d3ee';
          ctx.fill();
          ctx.lineWidth = 2 * invZ;
          ctx.strokeStyle = '#0f172a';
          ctx.stroke();
        }
      }
    }

    ctx.restore();
  }

  function drawCropOverlay(ctx, imgW, imgH, cropRect, zoom) {
    if (!cropRect) return;
    const { x, y, w, h } = cropRect;

    ctx.save();
    // Dim outside crop area
    ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
    ctx.beginPath();
    ctx.rect(0, 0, imgW, imgH);
    ctx.rect(x, y, w, h);
    ctx.fill('evenodd');

    // Crop border
    const invZ = 1 / Math.max(0.25, zoom);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2 * invZ;
    ctx.strokeRect(x, y, w, h);

    // Rule of thirds grid
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1 * invZ;
    ctx.beginPath();
    ctx.moveTo(x + w / 3, y);
    ctx.lineTo(x + w / 3, y + h);
    ctx.moveTo(x + (2 * w) / 3, y);
    ctx.lineTo(x + (2 * w) / 3, y + h);
    ctx.moveTo(x, y + h / 3);
    ctx.lineTo(x + w, y + h / 3);
    ctx.moveTo(x, y + (2 * h) / 3);
    ctx.lineTo(x + w, y + (2 * h) / 3);
    ctx.stroke();

    // 8 resize handles
    const handleSize = 9 * invZ;
    const handles = [
      [x, y],
      [x + w / 2, y],
      [x + w, y],
      [x + w, y + h / 2],
      [x + w, y + h],
      [x + w / 2, y + h],
      [x, y + h],
      [x, y + h / 2],
    ];
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#0d0f13';
    ctx.lineWidth = 1.5 * invZ;
    handles.forEach(([hx, hy]) => {
      ctx.fillRect(hx - handleSize / 2, hy - handleSize / 2, handleSize, handleSize);
      ctx.strokeRect(hx - handleSize / 2, hy - handleSize / 2, handleSize, handleSize);
    });
    ctx.restore();
  }

  function renderViewport(canvas, doc, state, draftMark, snapGuide) {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const targetW = Math.max(1, Math.round(rect.width * dpr));
    const targetH = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);

    if (!doc) return;

    const { zoom, panX, panY } = doc.view;
    const imgW = doc.baseCanvas.width;
    const imgH = doc.baseCanvas.height;

    ctx.save();
    ctx.translate(panX, panY);
    ctx.scale(zoom, zoom);

    // Subtle shadow around image frame
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.22)';
    ctx.shadowBlur = 28 / zoom;
    ctx.shadowOffsetY = 6 / zoom;
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(0, 0, imgW, imgH);
    ctx.restore();

    // Photo + markings clipped to image bounds so display matches export 1:1
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, imgW, imgH);
    ctx.clip();

    // Photo layer
    window.ImageOps.drawFilteredPhoto(ctx, doc.baseCanvas, doc.adjustments);

    // Existing marks
    doc.marks.forEach((mark) => {
      const isSelected = state.selectedMarkId === mark.id;
      const isEditingThis = state.editingTextBoxId === mark.id;
      drawMark(ctx, mark, imgW, imgH, isSelected, zoom, isEditingThis);
    });

    // Draft mark currently being drawn
    if (draftMark) {
      drawMark(ctx, draftMark, imgW, imgH, draftMark.type === 'spline', zoom);
    }

    // Subtle snap angle guide
    if (snapGuide) {
      ctx.save();
      ctx.setLineDash([5 / zoom, 5 / zoom]);
      ctx.strokeStyle = 'rgba(96, 165, 250, 0.7)';
      ctx.lineWidth = 1.2 / zoom;
      ctx.beginPath();
      ctx.moveTo(snapGuide.x1, snapGuide.y1);
      ctx.lineTo(snapGuide.x2, snapGuide.y2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();

    // Crop overlay
    if (state.tool === 'crop' && state.cropRect) {
      drawCropOverlay(ctx, imgW, imgH, state.cropRect, zoom);
    }

    ctx.restore();
  }

  function exportDocToCanvas(doc) {
    const imgW = doc.baseCanvas.width;
    const imgH = doc.baseCanvas.height;
    const out = window.ImageOps.createCanvas(imgW, imgH);
    const ctx = out.getContext('2d');
    window.ImageOps.drawFilteredPhoto(ctx, doc.baseCanvas, doc.adjustments);
    doc.marks.forEach((mark) => {
      drawMark(ctx, mark, imgW, imgH, false, 1);
    });
    return out;
  }

  window.Renderer = {
    getScaleFactor,
    getTextBoxMetrics,
    getLabelCenter,
    sampleSplinePoints,
    renderViewport,
    exportDocToCanvas,
  };
})();
