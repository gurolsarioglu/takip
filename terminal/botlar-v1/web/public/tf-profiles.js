'use strict';
// Botlar Terminal — Zaman dilimi (1dk, 5dk, 15dk, 1s, 4s, 1g, 1h, 1ay) bazlı
// bağımsız Katmanlar (tc) ve Göstergeler (panes) profil yöneticisi.
// Her zaman dilimi kendi profilini localStorage'da ayrı saklar; istenildiğinde
// tek tıkla bir zaman diliminin katman/gösterge seti diğer tüm dilimlere uygulanabilir.
(function (root) {
  const DEFAULT_TFS = ['1m', '5m', '15m', '1h', '4h', '1d', '1w', '1M'];
  const GLOBAL_PANE_KEYS = new Set(['oip']);
  const DERIVATIVE_KEYS = ['me', 'fr', 'oi', 'tp'];

  function cloneBoolMap(base, patch) {
    const out = {};
    if (base && typeof base === 'object') {
      for (const k of Object.keys(base)) out[k] = !!base[k];
    }
    if (patch && typeof patch === 'object') {
      for (const k of Object.keys(patch)) {
        if (typeof patch[k] === 'boolean') out[k] = patch[k];
      }
    }
    return out;
  }

  function createManager({
    tfs = DEFAULT_TFS,
    defaultTc = {},
    defaultPanes = {},
    legacyTc = null,
    legacyPanes = null,
    store = null,
    storageKey = 'tfProfiles',
  } = {}) {
    const tfList = Array.isArray(tfs) && tfs.length ? tfs.slice() : DEFAULT_TFS.slice();
    const tfSet = new Set(tfList);

    const seedTc = cloneBoolMap(defaultTc, legacyTc);
    const seedPanesFull = cloneBoolMap(defaultPanes, legacyPanes);
    const globalPanes = {};
    for (const gk of GLOBAL_PANE_KEYS) {
      globalPanes[gk] = seedPanesFull[gk] !== false;
      delete seedPanesFull[gk];
    }

    const raw = store && typeof store.get === 'function' ? store.get(storageKey, null) : null;
    const savedMap = raw && typeof raw === 'object' && raw.byTf && typeof raw.byTf === 'object' ? raw.byTf : null;
    if (raw && typeof raw === 'object' && raw.global && typeof raw.global === 'object') {
      for (const gk of GLOBAL_PANE_KEYS) {
        if (typeof raw.global[gk] === 'boolean') globalPanes[gk] = raw.global[gk];
      }
    }

    const byTf = {};
    for (const tf of tfList) {
      const saved = savedMap && savedMap[tf] && typeof savedMap[tf] === 'object' ? savedMap[tf] : null;
      const tc = cloneBoolMap(seedTc, saved && saved.tc);
      const panes = cloneBoolMap(seedPanesFull, saved && saved.panes);
      for (const gk of GLOBAL_PANE_KEYS) delete panes[gk];
      byTf[tf] = { tc, panes };
    }

    function save() {
      if (!store || typeof store.set !== 'function') return;
      const payload = { version: 1, global: { ...globalPanes }, byTf: {} };
      for (const tf of tfList) {
        payload.byTf[tf] = { tc: { ...byTf[tf].tc }, panes: { ...byTf[tf].panes } };
      }
      store.set(storageKey, payload);
    }

    function resolveTf(tf) {
      return tfSet.has(tf) ? tf : tfList[0];
    }

    function getProfile(tf) {
      return byTf[resolveTf(tf)];
    }

    function getTc(tf) {
      return getProfile(tf).tc;
    }

    function getPanes(tf) {
      return getProfile(tf).panes;
    }

    function getGlobalPane(k) {
      return globalPanes[k] !== false;
    }

    function setGlobalPane(k, val) {
      if (!GLOBAL_PANE_KEYS.has(k)) return false;
      globalPanes[k] = !!val;
      save();
      return true;
    }

    function targetsFor(scope) {
      if (!scope || scope === 'all') return tfList;
      return tfSet.has(scope) ? [scope] : [];
    }

    function setLayer(scope, key, val) {
      const list = targetsFor(scope);
      if (!list.length || !key) return false;
      const b = !!val;
      for (const tf of list) byTf[tf].tc[key] = b;
      save();
      return true;
    }

    function setAllLayers(scope, on, keys, skipOnTrue = ['ha']) {
      const list = targetsFor(scope);
      if (!list.length || !Array.isArray(keys)) return false;
      const b = !!on;
      const skip = new Set(b ? (skipOnTrue || []) : []);
      for (const tf of list) {
        for (const k of keys) {
          if (skip.has(k)) continue;
          byTf[tf].tc[k] = b;
        }
      }
      save();
      return true;
    }

    function setPane(scope, key, val) {
      if (!key) return false;
      if (GLOBAL_PANE_KEYS.has(key)) return setGlobalPane(key, val);
      const list = targetsFor(scope);
      if (!list.length) return false;
      const b = !!val;
      for (const tf of list) byTf[tf].panes[key] = b;
      save();
      return true;
    }

    function setAllPanes(scope, on, keys) {
      const list = targetsFor(scope);
      if (!list.length || !Array.isArray(keys)) return false;
      const b = !!on;
      for (const k of keys) {
        if (GLOBAL_PANE_KEYS.has(k)) {
          globalPanes[k] = b;
          continue;
        }
        for (const tf of list) byTf[tf].panes[k] = b;
      }
      save();
      return true;
    }

    function applyLayersToAll(sourceTf) {
      if (!tfSet.has(sourceTf)) return false;
      const src = byTf[sourceTf].tc;
      for (const tf of tfList) {
        if (tf === sourceTf) continue;
        Object.assign(byTf[tf].tc, src);
      }
      save();
      return true;
    }

    function applyPanesToAll(sourceTf) {
      if (!tfSet.has(sourceTf)) return false;
      const src = byTf[sourceTf].panes;
      for (const tf of tfList) {
        if (tf === sourceTf) continue;
        Object.assign(byTf[tf].panes, src);
      }
      save();
      return true;
    }

    function applyBothToAll(sourceTf) {
      if (!tfSet.has(sourceTf)) return false;
      const srcTc = byTf[sourceTf].tc;
      const srcPn = byTf[sourceTf].panes;
      for (const tf of tfList) {
        if (tf === sourceTf) continue;
        Object.assign(byTf[tf].tc, srcTc);
        Object.assign(byTf[tf].panes, srcPn);
      }
      save();
      return true;
    }

    // 'all' görünümünde kutucuk durumu: 'all' | 'none' | 'mixed'
    function getKeyState(scope, kind, key) {
      if (kind === 'panes' && GLOBAL_PANE_KEYS.has(key)) {
        return globalPanes[key] ? 'all' : 'none';
      }
      const list = targetsFor(scope);
      if (!list.length) return 'none';
      let onCnt = 0;
      for (const tf of list) {
        const bag = kind === 'tc' ? byTf[tf].tc : byTf[tf].panes;
        if (bag && bag[key]) onCnt++;
      }
      if (onCnt === 0) return 'none';
      if (onCnt === list.length) return 'all';
      return 'mixed';
    }

    function countLayers(tf, keys) {
      const tc = getTc(tf);
      let c = 0;
      for (const k of keys) if (tc[k]) c++;
      return c;
    }

    function countPanes(tf, keys) {
      const pn = getPanes(tf);
      let c = 0;
      for (const k of keys) {
        if (GLOBAL_PANE_KEYS.has(k)) { if (globalPanes[k]) c++; }
        else if (pn[k]) c++;
      }
      return c;
    }

    function hasDerivative(tf) {
      const pn = getPanes(tf);
      return DERIVATIVE_KEYS.some(k => !!pn[k]);
    }

    function anyLayerEnabled(tfsToCheck, key) {
      const list = Array.isArray(tfsToCheck) && tfsToCheck.length ? tfsToCheck : tfList;
      return list.some(tf => !!getTc(tf)[key]);
    }

    function areSameLayers(tfsToCheck, keys) {
      const list = Array.isArray(tfsToCheck) && tfsToCheck.length ? tfsToCheck : tfList;
      if (list.length <= 1) return true;
      const first = getTc(list[0]);
      for (let i = 1; i < list.length; i++) {
        const cur = getTc(list[i]);
        for (const k of keys) if (!!first[k] !== !!cur[k]) return false;
      }
      return true;
    }

    return {
      tfs: tfList,
      GLOBAL_PANE_KEYS,
      getProfile,
      getTc,
      getPanes,
      getGlobalPane,
      setGlobalPane,
      setLayer,
      setAllLayers,
      setPane,
      setAllPanes,
      applyLayersToAll,
      applyPanesToAll,
      applyBothToAll,
      getKeyState,
      countLayers,
      countPanes,
      hasDerivative,
      anyLayerEnabled,
      areSameLayers,
    };
  }

  const exported = { DEFAULT_TFS, GLOBAL_PANE_KEYS, createManager };
  if (typeof module === 'object' && module.exports) module.exports = exported;
  if (root) root.TerminalTfProfiles = exported;
})(typeof globalThis !== 'undefined' ? globalThis : this);
