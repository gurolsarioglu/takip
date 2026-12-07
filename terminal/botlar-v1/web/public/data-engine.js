'use strict';
// Türev veri strateji kayıt motoru ve analiz oturumu (DOM / Canvas / ağ bağımsız).
// Tarayıcıda veri.html yükler (globalThis.TerminalDataEngine); Node testleri ve sunucu tarayıcıları require ile kullanır.
(function () {
  const DIRECTIONS = new Set(['SHORT', 'LONG', 'NEUTRAL']);
  const SERIES_KEYS = ['oi', 'topAcc', 'topPos', 'globAcc', 'taker', 'basis', 'fr', 'klines'];
  const ANNOTATION_CHARTS = ['oi', 'fr', 'topPos', 'topAcc', 'globAcc', 'basis', 'taker'];
  const LOOKBACK_BY_PERIOD = Object.freeze({
    '5m': 8,
    '15m': 24,
    '30m': 48,
    '1h': 72,
    '2h': 120,
    '4h': 168,
    '6h': 336,
    '12h': 336,
    '1d': 336,
  });

  function defaultLookback(period) {
    return LOOKBACK_BY_PERIOD[period] || 72;
  }

  function resolveLiveFundingTime(liveFr, lastFrT) {
    if (!liveFr || typeof liveFr !== 'object') return null;
    if (Number.isFinite(liveFr.t)) return liveFr.t;
    if (Number.isFinite(liveFr.nextFunding)) return liveFr.nextFunding;
    if (Number.isFinite(lastFrT)) {
      const iv = Number.isFinite(liveFr.intervalHours) && liveFr.intervalHours > 0 ? liveFr.intervalHours : 8;
      return lastFrT + iv * 3600e3;
    }
    return null;
  }

  function emptyAnnotations() {
    const out = {};
    for (const k of ANNOTATION_CHARTS) out[k] = Object.freeze([]);
    return Object.freeze(out);
  }

  function normalizeAnnotations(raw) {
    const out = {};
    for (const k of ANNOTATION_CHARTS) {
      const list = raw && Array.isArray(raw[k]) ? raw[k].map(a => Object.freeze({ ...a })) : [];
      out[k] = Object.freeze(list);
    }
    return Object.freeze(out);
  }

  function freezeRows(rows) {
    if (!Array.isArray(rows) || !rows.length) return Object.freeze([]);
    return Object.freeze(rows.map(r => Object.freeze(Array.isArray(r) ? r.slice() : [r])));
  }

  function freezeLiveFr(liveFr) {
    if (!liveFr || typeof liveFr !== 'object') return null;
    return Object.freeze({ ...liveFr });
  }

  function computeNowT(ds) {
    let maxT = -Infinity;
    for (const k of SERIES_KEYS) {
      const arr = ds[k];
      if (arr && arr.length) {
        const last = arr[arr.length - 1];
        if (Array.isArray(last) && Number.isFinite(last[0]) && last[0] > maxT) maxT = last[0];
      }
    }
    if (ds.liveFr) {
      const lastFrT = ds.fr.length ? ds.fr[ds.fr.length - 1][0] : null;
      const lt = resolveLiveFundingTime(ds.liveFr, lastFrT);
      if (Number.isFinite(lt) && lt > maxT) maxT = lt;
    }
    return Number.isFinite(maxT) ? maxT : Date.now();
  }

  function cloneProfiles(profiles) {
    if (!profiles || typeof profiles !== 'object') return Object.freeze({});
    const out = {};
    for (const [k, v] of Object.entries(profiles)) {
      if (v && typeof v === 'object') out[k] = Object.freeze({ ...v });
    }
    return Object.freeze(out);
  }

  function cleanParams(base, prof, overrides) {
    const merged = { ...(base || {}) };
    if (prof && typeof prof === 'object') {
      for (const [k, v] of Object.entries(prof)) if (v !== undefined) merged[k] = v;
    }
    if (overrides && typeof overrides === 'object') {
      for (const [k, v] of Object.entries(overrides)) if (v !== undefined) merged[k] = v;
    }
    return Object.freeze(merged);
  }

  class DataAnalysisSession {
    #definitions;
    #dataset;
    #cache = new Map();

    constructor(definitions) {
      this.#definitions = definitions;
      this.setDataset({});
    }

    setDataset(raw = {}) {
      const ds = {
        symbol: typeof raw.symbol === 'string' ? raw.symbol : '',
        period: typeof raw.period === 'string' && raw.period ? raw.period : '1h',
        liveFr: freezeLiveFr(raw.liveFr),
      };
      for (const k of SERIES_KEYS) ds[k] = freezeRows(raw[k]);
      this.#dataset = Object.freeze(ds);
      this.#cache.clear();
    }

    getDataset() {
      return this.#dataset;
    }

    evaluate(id, opts = {}) {
      const def = this.#definitions.get(id);
      if (!def) return null;
      const profileName = opts && typeof opts.profile === 'string' && def.profiles[opts.profile] ? opts.profile : null;
      const mergedParams = cleanParams(def.defaults, profileName ? def.profiles[profileName] : null, opts && opts.params);
      const cacheKey = JSON.stringify([id, profileName, mergedParams]);
      if (this.#cache.has(cacheKey)) return this.#cache.get(cacheKey);

      const lbOverride = mergedParams.lookbackHours;
      const lookbackHours = Number.isFinite(lbOverride) && lbOverride > 0 ? lbOverride : defaultLookback(this.#dataset.period);
      const context = Object.freeze({
        symbol: this.#dataset.symbol,
        period: this.#dataset.period,
        lookbackHours,
        nowT: computeNowT(this.#dataset),
      });

      let result;
      try {
        const raw = def.analyze(this.#dataset, mergedParams, context);
        if (!raw || typeof raw !== 'object') throw new Error('Strateji geçersiz sonuç döndürdü');
        const score = Number.isFinite(raw.score) ? Math.min(100, Math.max(0, Math.round(raw.score))) : 0;
        const conditions = Array.isArray(raw.conditions)
          ? Object.freeze(raw.conditions.map(c => Object.freeze({
              ...c,
              metrics: c && c.metrics && typeof c.metrics === 'object' ? Object.freeze({ ...c.metrics }) : Object.freeze({}),
            })))
          : Object.freeze([]);
        result = Object.freeze({
          strategyId: id,
          direction: raw.direction || def.direction,
          score,
          level: raw.level || 'none',
          label: typeof raw.label === 'string' ? raw.label : 'KOŞUL YOK',
          summary: typeof raw.summary === 'string' ? raw.summary : '',
          error: null,
          params: mergedParams,
          missing: Object.freeze(Array.isArray(raw.missing) ? raw.missing.slice() : []),
          conditions,
          annotations: normalizeAnnotations(raw.annotations),
        });
      } catch (e) {
        result = Object.freeze({
          strategyId: id,
          direction: def.direction,
          score: 0,
          level: 'none',
          label: 'ANALİZ HATASI',
          summary: '',
          error: String((e && e.message) || e),
          params: mergedParams,
          missing: Object.freeze([]),
          conditions: Object.freeze([]),
          annotations: emptyAnnotations(),
        });
      }
      this.#cache.set(cacheKey, result);
      return result;
    }
  }

  class DataStrategyRegistry {
    #definitions = new Map();

    register({ id, name, direction = 'NEUTRAL', description = '', defaults = {}, profiles = {}, analyze }) {
      if (typeof id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(id) ||
          typeof name !== 'string' || !name.trim() ||
          !DIRECTIONS.has(direction) || typeof analyze !== 'function') {
        throw new TypeError('Geçersiz strateji tanımı');
      }
      if (this.#definitions.has(id)) throw new Error('Strateji kimliği kullanımda: ' + id);
      const def = Object.freeze({
        id,
        name: name.trim(),
        direction,
        description: String(description || ''),
        defaults: Object.freeze({ ...(defaults || {}) }),
        profiles: cloneProfiles(profiles),
        analyze,
      });
      this.#definitions.set(id, def);
      return def;
    }

    list() {
      return [...this.#definitions.values()].map(d => Object.freeze({
        id: d.id,
        name: d.name,
        direction: d.direction,
        description: d.description,
        defaults: d.defaults,
        profiles: d.profiles,
      }));
    }

    get(id) {
      return this.#definitions.get(id) || null;
    }

    createSession() {
      return new DataAnalysisSession(this.#definitions);
    }
  }

  const api = {
    DataStrategyRegistry,
    DataAnalysisSession,
    defaultLookback,
    resolveLiveFundingTime,
    emptyAnnotations,
    LOOKBACK_BY_PERIOD,
    ANNOTATION_CHARTS,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.TerminalDataEngine = api;
})();
