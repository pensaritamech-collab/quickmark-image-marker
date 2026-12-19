(() => {
  const MAX_HISTORY = 60;

  function toAlpha(index) {
    let n = index;
    let out = '';
    do {
      out = String.fromCharCode(65 + (n % 26)) + out;
      n = Math.floor(n / 26) - 1;
    } while (n >= 0);
    return out;
  }

  function formatSequenceLabel(index, format) {
    switch (format) {
      case 'numQ':
        return `${index + 1}?`;
      case 'alpha':
        return toAlpha(index);
      case 'num':
        return `${index + 1}`;
      case 'alphaQ':
      default:
        return `${toAlpha(index)}?`;
    }
  }

  function cloneMarks(marks) {
    return marks.map((m) => ({
      ...m,
      labelOffset: m.labelOffset ? { ...m.labelOffset } : undefined,
      points: Array.isArray(m.points) ? m.points.map((p) => ({ ...p })) : undefined,
    }));
  }

  function createDoc(name, baseCanvas, thumbUrl, options = {}) {
    const marks = cloneMarks(options.marks || []);
    const nextSeqIndex = typeof options.nextSeqIndex === 'number' ? options.nextSeqIndex : 0;
    const adjustments = {
      fineRotate: 0,
      brightness: 100,
      contrast: 100,
      ...(options.adjustments || {}),
    };
    const initialSnapshot = {
      baseCanvas,
      marks: cloneMarks(marks),
      nextSeqIndex,
      adjustments: { ...adjustments },
    };

    return {
      id: options.id || `doc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: name || 'image.png',
      thumbUrl,
      baseCanvas,
      marks,
      nextSeqIndex,
      adjustments,
      history: [initialSnapshot],
      historyIndex: 0,
      lastSavedHistoryIndex: 0,
      view: { zoom: 1, panX: 0, panY: 0, fitted: false },
    };
  }

  const AppState = {
    docs: [],
    activeDocIndex: -1,
    tool: 'dimension', // dimension | reference | arrow | rect | text | select | crop | pan
    color: '#facc15',
    labelSize: 'md', // xs | sm | md | lg
    lineThickness: 'md', // xs | sm | md | lg
    lineStyle: 'solid', // solid | dashed | dotted
    endStyle: 'arrow', // arrow | tick | dot
    autoSnap: false,
    continueSequence: true,
    sequenceFormat: 'alphaQ',
    selectedMarkId: null,
    cropRect: null, // { x, y, w, h } in image coordinates
    cropRatio: 'free', // 'free' | number

    get activeDoc() {
      if (this.activeDocIndex < 0 || this.activeDocIndex >= this.docs.length) {
        return null;
      }
      return this.docs[this.activeDocIndex];
    },

    formatSequenceLabel,

    getNextSeqIndex(doc = this.activeDoc) {
      if (!doc) return 0;
      if (this.continueSequence) {
        return this.docs.reduce((max, d) => Math.max(max, d.nextSeqIndex || 0), 0);
      }
      return doc.nextSeqIndex || 0;
    },

    getNextLabel() {
      const idx = this.getNextSeqIndex(this.activeDoc);
      return formatSequenceLabel(idx, this.sequenceFormat);
    },

    addDoc(name, baseCanvas, thumbUrl, options = {}) {
      const doc = createDoc(name, baseCanvas, thumbUrl, options);
      this.docs.push(doc);
      this.activeDocIndex = this.docs.length - 1;
      this.selectedMarkId = null;
      this.editingTextBoxId = null;
      this.cropRect = null;
      return doc;
    },

    removeDoc(index) {
      if (index < 0 || index >= this.docs.length) return;
      this.docs.splice(index, 1);
      if (this.docs.length === 0) {
        this.activeDocIndex = -1;
      } else if (this.activeDocIndex >= this.docs.length) {
        this.activeDocIndex = this.docs.length - 1;
      } else if (index < this.activeDocIndex) {
        this.activeDocIndex -= 1;
      }
      this.selectedMarkId = null;
      this.editingTextBoxId = null;
      this.cropRect = null;
      if (this.tool === 'crop' && this.activeDocIndex === -1) {
        this.tool = 'dimension';
      }
    },

    setActiveDoc(index) {
      if (index < 0 || index >= this.docs.length) return;
      this.activeDocIndex = index;
      this.selectedMarkId = null;
      this.cropRect = null;
      if (this.tool === 'crop') {
        this.tool = 'dimension';
      }
    },

    commitSnapshot(doc = this.activeDoc) {
      if (!doc) return;
      const snap = {
        baseCanvas: doc.baseCanvas,
        marks: cloneMarks(doc.marks),
        nextSeqIndex: doc.nextSeqIndex,
        adjustments: { ...doc.adjustments },
      };
      doc.history = doc.history.slice(0, doc.historyIndex + 1);
      if (doc.lastSavedHistoryIndex > doc.historyIndex) {
        doc.lastSavedHistoryIndex = -1;
      }
      doc.history.push(snap);
      if (doc.history.length > MAX_HISTORY) {
        doc.history.shift();
        if (doc.lastSavedHistoryIndex >= 0) {
          doc.lastSavedHistoryIndex -= 1;
        }
      }
      doc.historyIndex = doc.history.length - 1;
    },

    isDocDirty(doc) {
      if (!doc) return false;
      return doc.historyIndex !== doc.lastSavedHistoryIndex;
    },

    hasUnsavedWork() {
      if (this.editingTextBoxId) return true;
      return this.docs.some((d) => this.isDocDirty(d));
    },

    markDocSaved(doc = this.activeDoc) {
      if (!doc) return;
      doc.lastSavedHistoryIndex = doc.historyIndex;
    },

    markAllSaved() {
      this.docs.forEach((d) => {
        d.lastSavedHistoryIndex = d.historyIndex;
      });
    },

    canUndo(doc = this.activeDoc) {
      return Boolean(doc && doc.historyIndex > 0);
    },

    canRedo(doc = this.activeDoc) {
      return Boolean(doc && doc.historyIndex < doc.history.length - 1);
    },

    undo(doc = this.activeDoc) {
      if (!this.canUndo(doc)) return false;
      doc.historyIndex -= 1;
      this._applySnapshot(doc, doc.history[doc.historyIndex]);
      return true;
    },

    redo(doc = this.activeDoc) {
      if (!this.canRedo(doc)) return false;
      doc.historyIndex += 1;
      this._applySnapshot(doc, doc.history[doc.historyIndex]);
      return true;
    },

    _applySnapshot(doc, snap) {
      doc.baseCanvas = snap.baseCanvas;
      doc.marks = cloneMarks(snap.marks);
      doc.nextSeqIndex = snap.nextSeqIndex;
      doc.adjustments = { ...snap.adjustments };
      this.selectedMarkId = null;
      this.cropRect = null;
    },
  };

  window.AppState = AppState;
})();
