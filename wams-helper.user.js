// ==UserScript==
// @name         7WAMS Menu Helper
// @namespace    k7.wams.helper
// @version      2.1
// @description  Menu flutuante retrátil no topo com chat seguro via Enter/input, histórico por setas ↑/↓, filtro de drops, Guia JSON e HUD
// @author       KSeven
// @homepageURL  https://ksevendev.github.io/ksevendev/
// @supportURL   https://ksevendev.github.io/ksevendev/
// @icon         https://raw.githubusercontent.com/ksevendev/ksevendev/master/icon.ico
// @match        https://muonline.digitalsplace.com/client/*
// @updateURL    https://raw.githubusercontent.com/ksevendev/ksevendev/master/wams-helper.user.js
// @downloadURL  https://raw.githubusercontent.com/ksevendev/ksevendev/master/wams-helper.user.js
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(() => {
  const META_STORAGE_KEY = 'k7_wams_last_update_v2_1';

  const formatPtBrDateTime = (dateObj = new Date()) => {
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(dateObj.getDate())}/${pad(dateObj.getMonth() + 1)}/${dateObj.getFullYear()} ${pad(dateObj.getHours())}:${pad(dateObj.getMinutes())}:${pad(dateObj.getSeconds())}`;
  };

  const readLocalMeta = () => {
    try {
      const raw = localStorage.getItem(META_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return {
            lastUpdate: parsed.lastUpdate || formatPtBrDateTime(),
            lastUpdateIso: parsed.lastUpdateIso || new Date().toISOString(),
            modifiedCount: Number(parsed.modifiedCount) || 0,
            lastReason: parsed.lastReason || 'init'
          };
        }
      }
    } catch (e) {}
    return {
      lastUpdate: formatPtBrDateTime(),
      lastUpdateIso: new Date().toISOString(),
      modifiedCount: 0,
      lastReason: 'init'
    };
  };

  let localMeta = readLocalMeta();

  const touchLocalMeta = (reason = 'update') => {
    const now = new Date();
    localMeta = {
      lastUpdate: formatPtBrDateTime(now),
      lastUpdateIso: now.toISOString(),
      modifiedCount: (Number(localMeta.modifiedCount) || 0) + 1,
      lastReason: String(reason || 'update')
    };
    try {
      localStorage.setItem(META_STORAGE_KEY, JSON.stringify(localMeta));
    } catch (e) {}
    return localMeta;
  };

  touchLocalMeta('script_start');

  const DEFAULT_CONFIG = {
    guideJsonUrl: 'https://raw.githubusercontent.com/ksevendev/ksevendev/master/wams-guide.json',
    spaceIntervalMs: 180,
    spaceHoldMs: 45,
    spaceProfile: 'ZEN_ONLY', // 'ZEN_ONLY' | 'JEWELS_BOX' | 'CUSTOM_TYPES' | 'CALM_ZEN' | 'STANDARD' | 'FAST_DROP' | 'BURST'
    strictFilterMode: false,
    customTypesCsv: '463',
    dropWindowMs: 3500,
    maxCollectDistance: 12,
    burstPulses: 6,
    burstGapMs: 90,
    burstCooldownMs: 900,
    maxSafeSpacePps: 20,
    pointerPulseMs: 250,
    autoClickIntervalMs: 150,
    charHudRefreshMs: 1200,
    startCollapsed: true,
    startLogEnabled: false,
    startExtrasOpen: false,
    startCharHudOpen: false,
    pointerMode: 'OFF',
    fixedX: 640,
    fixedY: 360
  };

  const SPACE_PROFILES = {
    ZEN_ONLY: { label: 'Simples - Só para Zen (463)', intervalMs: 160, holdMs: 40, filterTypes: [463] },
    JEWELS_BOX: { label: 'Zen + Joias/Box', intervalMs: 130, holdMs: 40, filterTypes: [463, 461, 462, 464, 465, 466, 459, 458] },
    CUSTOM_TYPES: { label: 'Custom Types', intervalMs: 140, holdMs: 40, filterTypes: 'CUSTOM' },
    CALM_ZEN: { label: 'Calmo', intervalMs: 320, holdMs: 55, filterTypes: null },
    STANDARD: { label: 'Padrão', intervalMs: 180, holdMs: 45, filterTypes: null },
    FAST_DROP: { label: 'Rápido', intervalMs: 95, holdMs: 35, filterTypes: null },
    BURST: { label: 'Rajada', intervalMs: 180, holdMs: 40, filterTypes: null }
  };

  const CLASS_STAT_PRESETS = {
    DW: {
      label: 'DW / Soul Master',
      lowRst: { str: 0.08, agi: 0.34, vit: 0.08, ene: 0.50 },
      midRst: { str: 0.05, agi: 0.38, vit: 0.07, ene: 0.50 },
      highRst: { str: 0.03, agi: 0.42, vit: 0.10, ene: 0.45 },
      hint: 'Prioriza Energia (dano mágico/mana) e Agilidade (velocidade/defesa), ajustando conforme Resets.'
    },
    DK: {
      label: 'DK / Blade Knight',
      lowRst: { str: 0.45, agi: 0.30, vit: 0.10, ene: 0.15 },
      midRst: { str: 0.40, agi: 0.35, vit: 0.10, ene: 0.15 },
      highRst: { str: 0.35, agi: 0.35, vit: 0.15, ene: 0.15 },
      hint: 'Equilibra Força e Agilidade com Energia para combo e sustentação.'
    },
    FE: {
      label: 'FE / Muse Elf',
      lowRst: { str: 0.12, agi: 0.58, vit: 0.05, ene: 0.25 },
      midRst: { str: 0.08, agi: 0.60, vit: 0.07, ene: 0.25 },
      highRst: { str: 0.05, agi: 0.58, vit: 0.12, ene: 0.25 },
      hint: 'Foco em Agilidade (ataque/velocidade) e Energia (buffs/aura).'
    },
    MG: {
      label: 'Magic Gladiator',
      lowRst: { str: 0.25, agi: 0.35, vit: 0.05, ene: 0.35 },
      midRst: { str: 0.22, agi: 0.38, vit: 0.07, ene: 0.33 },
      highRst: { str: 0.20, agi: 0.40, vit: 0.10, ene: 0.30 },
      hint: 'Equilíbrio entre Energia/Força e Agilidade para Evil Spirit/Power Slash.'
    },
    DL: {
      label: 'Dark Lord',
      lowRst: { str: 0.28, agi: 0.28, vit: 0.10, ene: 0.34 },
      midRst: { str: 0.25, agi: 0.32, vit: 0.10, ene: 0.33 },
      highRst: { str: 0.22, agi: 0.35, vit: 0.13, ene: 0.30 },
      hint: 'Equilíbrio entre Energia, Agilidade e Força.'
    }
  };

  const FALLBACK_GUIDE_JSON = {
    title: '7WAMS Control — Guia Operacional & Log de Coleta',
    version: '2.1',
    updatedAt: localMeta.lastUpdate,
    notice: 'Menu completo e CHAR HUD disponíveis na tela do jogo ou em janela Blank (about:blank) com retorno automático ao fechar.',
    sections: [
      {
        heading: 'Atalhos Rápidos',
        items: [
          { key: 'Alt + Shift + H', desc: 'Mostrar ou ocultar o menu superior' },
          { key: 'Alt + Shift + B', desc: 'Alternar Menu Completo entre Tela do Jogo e Janela Blank' },
          { key: 'Alt + Shift + X', desc: 'Ativar/Desativar TUDO (MuAuto + Auto-Space)' },
          { key: 'Alt + Shift + A', desc: 'Ativar/Desativar apenas MuAuto' },
          { key: 'Alt + Shift + S', desc: 'Ativar/Desativar apenas Auto-Space' },
          { key: 'Alt + Shift + P', desc: 'Capturar posição atual do ponteiro para X e Y' },
          { key: 'Alt + Shift + C', desc: 'Abrir/Fechar HUD do Personagem & Build na tela' },
          { key: 'Alt + Shift + G', desc: 'Abrir/Fechar este Modal de Guia (GitHub JSON)' },
          { key: 'Alt + Shift + R', desc: 'Recarregar menu sem F5 mantendo estado' }
        ]
      },
      {
        heading: 'Reset & Distribuição Inteligente (HUD CHAR)',
        items: [
          { key: 'Tela / Blank', desc: 'Alterna o CHAR HUD ou o Menu Completo entre a tela do jogo e uma janela about:blank auxiliar.' },
          { key: '/reset & /reset auto 1 2 3 4', desc: 'Envia /reset ou /reset auto com os 4 valores dedicados (STR AGI VIT ENE) direto no chat.' },
          { key: 'Sugerir & Distribuir', desc: 'Calcula pontos usando Classe × Resets × Pts Disp. e envia /str, /agi, /vit e /ene com delay ajustável.' }
        ]
      }
    ]
  };

  if (!window.__k7WsHooked && typeof window.WebSocket === 'function') {
    window.__k7WsHooked = true;
    window.__k7WsStats = { sockets: 0, txCount: 0, rxCount: 0, txBytes: 0, rxBytes: 0, lastTxAt: 0, ppsWindow: [] };
    const OrigWS = window.WebSocket;
    window.WebSocket = function (...args) {
      const ws = new OrigWS(...args);
      const st = window.__k7WsStats;
      st.sockets++;
      const origSend = ws.send;
      ws.send = function (data) {
        const now = performance.now();
        st.txCount++;
        st.lastTxAt = now;
        st.txBytes += data && (data.byteLength || data.length) ? (data.byteLength || data.length) : 0;
        st.ppsWindow.push(now);
        while (st.ppsWindow.length && now - st.ppsWindow[0] > 1000) st.ppsWindow.shift();
        return origSend.apply(this, arguments);
      };
      ws.addEventListener('message', (ev) => {
        st.rxCount++;
        st.rxBytes += ev.data && (ev.data.byteLength || ev.data.length) ? (ev.data.byteLength || ev.data.length) : 0;
      });
      return ws;
    };
    window.WebSocket.prototype = OrigWS.prototype;
    Object.assign(window.WebSocket, OrigWS);
  }

  const isEditableElement = (el) => {
    if (!el || typeof el !== 'object') return false;
    const tag = (el.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (el.isContentEditable) return true;
    return false;
  };

  const mountMenu = (preservedState = null) => {
    if (window.__k7WamsCtrl) {
      window.__k7WamsCtrl.destroy();
    }

    const CONFIG = {
      ...DEFAULT_CONFIG,
      ...(preservedState
        ? {
            spaceIntervalMs: preservedState.spaceIntervalMs,
            spaceProfile: preservedState.spaceProfile,
            strictFilterMode: preservedState.strictFilterMode,
            customTypesCsv: preservedState.customTypesCsv,
            maxSafeSpacePps: preservedState.maxSafeSpacePps,
            maxCollectDistance: preservedState.maxCollectDistance,
            startCollapsed: preservedState.collapsed,
            startLogEnabled: preservedState.logEnabled,
            startExtrasOpen: preservedState.extrasOpen,
            startCharHudOpen: preservedState.charHudOpen,
            pointerMode: preservedState.pointerMode,
            fixedX: preservedState.fixedX,
            fixedY: preservedState.fixedY
          }
        : {})
    };

    const frame = document.getElementById('muGame');
    const stage = document.getElementById('muStage') || document.body;

    let muAutoOn = false;
    let spaceOn = false;
    let spaceProfile = SPACE_PROFILES[CONFIG.spaceProfile] ? CONFIG.spaceProfile : 'ZEN_ONLY';
    let strictFilterMode = !!CONFIG.strictFilterMode;
    let customTypesCsv = String(CONFIG.customTypesCsv || '463');
    let maxSafeSpacePps = Math.max(0, Number(CONFIG.maxSafeSpacePps) || 20);
    let maxCollectDistance = Math.max(1, Number(CONFIG.maxCollectDistance) || 12);
    let autoClickMode = 'OFF';
    let clockScale = 1;
    let collapsed = CONFIG.startCollapsed;
    let logEnabled = CONFIG.startLogEnabled;
    let extrasOpen = CONFIG.startExtrasOpen;
    let charHudOpen = CONFIG.startCharHudOpen;
    let charHudInBlank = false;
    let mainMenuInBlank = false;
    let guideModalOpen = false;
    let cachedGuideData = null;

    let pointerMode = CONFIG.pointerMode;
    let fixedX = CONFIG.fixedX;
    let fixedY = CONFIG.fixedY;
    let anchoredX = null;
    let anchoredY = null;
    let lastPointerX = preservedState?.lastPointerX ?? null;
    let lastPointerY = preservedState?.lastPointerY ?? null;
    let liveLabelEl = null;
    let dropStatusEl = null;
    let gapReportEl = null;
    let lootLogEl = null;
    let heapResultEl = null;
    let lastHeapHits = [];

    const charBuildState = {
      level: preservedState?.charBuildState?.level ?? null,
      resets: preservedState?.charBuildState?.resets ?? null,
      resetsEstimated: preservedState?.charBuildState?.resetsEstimated ?? false,
      points: preservedState?.charBuildState?.points ?? 0,
      str: preservedState?.charBuildState?.str ?? null,
      agi: preservedState?.charBuildState?.agi ?? null,
      vit: preservedState?.charBuildState?.vit ?? null,
      ene: preservedState?.charBuildState?.ene ?? null,
      charClass: preservedState?.charBuildState?.charClass || 'DW',
      classLockedByUser: preservedState?.charBuildState?.classLockedByUser ?? false,
      distStr: preservedState?.charBuildState?.distStr ?? 0,
      distAgi: preservedState?.charBuildState?.distAgi ?? 0,
      distVit: preservedState?.charBuildState?.distVit ?? 0,
      distEne: preservedState?.charBuildState?.distEne ?? 0,
      autoResetStr: preservedState?.charBuildState?.autoResetStr ?? 0,
      autoResetAgi: preservedState?.charBuildState?.autoResetAgi ?? 0,
      autoResetVit: preservedState?.charBuildState?.autoResetVit ?? 0,
      autoResetEne: preservedState?.charBuildState?.autoResetEne ?? 0,
      statCmdDelayMs: Math.max(200, Number(preservedState?.charBuildState?.statCmdDelayMs) || 750)
    };

    const chatHistory = Array.isArray(preservedState?.chatHistory) && preservedState.chatHistory.length
      ? preservedState.chatHistory.slice()
      : ['/info', '/reset'];
    let chatHistoryIndex = chatHistory.length;

    let spaceTimerId = null;
    let burstStepTimerId = null;
    let pointerTimerId = null;
    let clickTimerId = null;
    let charHudTimerId = null;
    let blankWatchTimerId = null;
    let mainMenuBlankWatchTimerId = null;
    let muAutoRetryTimerId = null;
    let remountTimerId = null;
    const statQueueTimeouts = [];
    let blankPopupWin = null;
    let mainMenuBlankWin = null;
    let isDestroying = false;

    let spaceCount = preservedState?.spaceCount ?? 0;
    let spaceSkippedFilter = 0;
    let spaceThrottledCount = 0;
    let muAutoCount = preservedState?.muAutoCount ?? 0;
    let ptrCount = preservedState?.ptrCount ?? 0;
    let extraCallCount = preservedState?.extraCallCount ?? 0;
    let editCount = preservedState?.editCount ?? 0;
    let untrustedCount = 0;
    let lastUntrustedLogAt = 0;
    let lastExtraLogAt = 0;
    const spaceSentWindow = [];

    const seenDropTypes = new Map();
    const blockedDropTypes = new Set(preservedState?.blockedDropTypes || []);
    const groundItemsByKey = new Map();
    const collectedHistory = [];
    let playerPos = null;
    let lastDropSeen = null;
    let allowedDropWindowUntil = 0;
    let lastMatchedDropInfo = 'nenhum ainda';
    let lastSlotSeen = 'n/d';
    let failGetItemStreak = 0;
    let invFullCooldownUntil = 0;

    const origPerfNow = performance.now.bind(performance);
    let clockBaseReal = origPerfNow();
    let clockBaseVirtual = clockBaseReal;
    const setClockScale = (scale) => {
      const s = Math.max(0.5, Math.min(5, Number(scale) || 1));
      const now = origPerfNow();
      clockBaseVirtual += (now - clockBaseReal) * clockScale;
      clockBaseReal = now;
      clockScale = s;
      if (clockScale === 1) {
        performance.now = origPerfNow;
      } else {
        performance.now = () => clockBaseVirtual + (origPerfNow() - clockBaseReal) * clockScale;
      }
      touchLocalMeta('clock_scale');
      logDbg(`Clock scale ajustado para ${clockScale}x`, { force: true });
    };

    const logDbg = (msg, { force = false } = {}) => {
      if (!logEnabled) return;
      const now = origPerfNow();
      if (!force && now - lastExtraLogAt < 120) return;
      lastExtraLogAt = now;
      console.log(`[WAMS v2.1] ${msg}`);
    };

    const getGameWindow = () => {
      if (frame && frame.contentWindow) return frame.contentWindow;
      const ifr = document.querySelector('iframe');
      if (ifr && ifr.contentWindow) return ifr.contentWindow;
      return window;
    };

    const getGameDoc = () => {
      if (frame && frame.contentDocument) return frame.contentDocument;
      const ifr = document.querySelector('iframe');
      if (ifr && ifr.contentDocument) return ifr.contentDocument;
      return document;
    };

    const getModule = () => {
      const gw = getGameWindow();
      if (gw && gw.Module) return gw.Module;
      if (typeof Module !== 'undefined') return Module;
      return null;
    };

    const getAllowedTypesSet = () => {
      const prof = SPACE_PROFILES[spaceProfile] || SPACE_PROFILES.ZEN_ONLY;
      if (prof.filterTypes === null) return null;
      if (prof.filterTypes === 'CUSTOM') {
        const nums = customTypesCsv
          .split(/[^0-9]+/)
          .map((s) => Number(s))
          .filter((n) => Number.isFinite(n) && n > 0);
        return new Set(nums);
      }
      return new Set(prof.filterTypes);
    };

    const isTypeAllowedNow = (typeNum) => {
      const t = Number(typeNum);
      if (!Number.isFinite(t)) return false;
      if (blockedDropTypes.has(t)) return false;
      const allowed = getAllowedTypesSet();
      if (allowed === null) return true;
      return allowed.has(t);
    };

    const computeDistance = (ix, iy) => {
      if (!playerPos || typeof ix !== 'number' || typeof iy !== 'number') return null;
      const dx = ix - playerPos.x;
      const dy = iy - playerPos.y;
      return Number(Math.hypot(dx, dy).toFixed(1));
    };

    const renderCollectedLog = () => {
      if (!lootLogEl) return;
      if (!collectedHistory.length) {
        lootLogEl.textContent = 'Nenhum item/coleta registrado ainda.';
        return;
      }
      lootLogEl.textContent = collectedHistory
        .slice(-12)
        .reverse()
        .map((e) =>
          `[${e.time}] ${e.kind} type=${e.type} key=${e.key} pos=${e.pos} dist=${e.dist} age=${e.ageMs}ms slot=${e.slot} val=${e.val} lvl=${e.lvl} opt=${e.opt}`
        )
        .join('\n');
    };

    const pushCollectedRecord = (itemObj, slotHex, extraMeta = {}) => {
      const nowMs = origPerfNow();
      const d = new Date();
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      const ss = String(d.getSeconds()).padStart(2, '0');
      const timeStr = `${hh}:${mm}:${ss}`;

      const typeNum = itemObj ? itemObj.type : (extraMeta.type ?? '?');
      const keyNum = itemObj ? itemObj.key : (extraMeta.key ?? '?');
      const posStr = itemObj ? `(${itemObj.pos})` : (extraMeta.pos || '(?,?)');
      const distVal = itemObj && typeof itemObj.x === 'number' && typeof itemObj.y === 'number'
        ? (computeDistance(itemObj.x, itemObj.y) ?? 'n/d')
        : 'n/d';
      const ageMs = itemObj && typeof itemObj.ts === 'number' ? Math.max(0, Math.round(nowMs - itemObj.ts)) : 0;

      const isZen = Number(typeNum) === 463;
      const kindStr = isZen ? 'ZEN' : (slotHex === 'ff' || slotHex === 'fe' ? 'FALHA/CHEIO' : 'ITEM');

      const record = {
        time: timeStr,
        kind: kindStr,
        type: typeNum,
        key: keyNum,
        pos: posStr,
        dist: distVal === 'n/d' ? 'n/d' : `${distVal}t`,
        ageMs,
        slot: slotHex ? `0x${slotHex}` : 'n/d',
        val: isZen ? (extraMeta.val || 'Zen(463)') : (extraMeta.val || 'n/d'),
        lvl: extraMeta.lvl || '+0',
        opt: extraMeta.opt || 'n/d'
      };

      collectedHistory.push(record);
      if (collectedHistory.length > 80) collectedHistory.shift();
      renderCollectedLog();
    };

    let syncCharHudBuildFields = () => {};
    let renderBlankWindowState = () => {};
    let renderMainMenuBlankState = () => {};

    const inferClassAndResetsFromStats = () => {
      const s = Number(charBuildState.str);
      const a = Number(charBuildState.agi);
      const v = Number(charBuildState.vit);
      const e = Number(charBuildState.ene);
      if (![s, a, v, e].every((n) => Number.isFinite(n) && n > 0)) return;

      if (!charBuildState.classLockedByUser) {
        if (e >= s * 2 && e >= a) {
          charBuildState.charClass = 'DW';
        } else if (a >= s * 2 && a > e) {
          charBuildState.charClass = 'FE';
        } else if (s > e && s >= a) {
          charBuildState.charClass = 'DK';
        } else if (s > 500 && e > 500) {
          charBuildState.charClass = 'MG';
        }
      }

      if (charBuildState.resets === null || charBuildState.resetsEstimated) {
        const totalStats = s + a + v + e + (Number(charBuildState.points) || 0);
        const lvlPts = (Math.max(1, Number(charBuildState.level) || 1) - 1) * 5;
        const netResetPts = Math.max(0, totalStats - 100 - lvlPts);
        if (netResetPts > 0) {
          charBuildState.resets = Math.max(1, Math.round(netResetPts / 350));
          charBuildState.resetsEstimated = true;
        }
      }
    };

    const parseNetLine = (line) => {
      if (typeof line !== 'string') return;

      const pm = /(?:player|my|char)\s+pos=\((\d+),(\d+)\)/i.exec(line);
      if (pm) {
        playerPos = { x: Number(pm[1]), y: Number(pm[2]) };
      }

      if (line.includes('LevelUp')) {
        const lm = /lvl=(\d+)\s+pts=(\d+)/i.exec(line);
        if (lm) {
          charBuildState.level = Number(lm[1]);
          charBuildState.points = Number(lm[2]);
          syncCharHudBuildFields();
          refreshCharHud();
        }
      }

      const statsRegex = /\b(?:lvl|level)[=:\s]+(\d+)/i.exec(line);
      if (statsRegex) charBuildState.level = Number(statsRegex[1]);

      const ptsRegex = /\b(?:pts|points|pontos|lvluppts)[=:\s]+(\d+)/i.exec(line);
      if (ptsRegex) {
        charBuildState.points = Number(ptsRegex[1]);
        syncCharHudBuildFields();
      }

      const rstRegex = /\b(?:resets?|rr)[=:\s]+(\d+)/i.exec(line);
      if (rstRegex) {
        charBuildState.resets = Number(rstRegex[1]);
        charBuildState.resetsEstimated = false;
      }

      const strM = /\bstr[=:\s]+(\d+)/i.exec(line);
      const agiM = /\bagi[=:\s]+(\d+)/i.exec(line);
      const vitM = /\bvit[=:\s]+(\d+)/i.exec(line);
      const eneM = /\bene[=:\s]+(\d+)/i.exec(line);
      if (strM || agiM || vitM || eneM) {
        if (strM) charBuildState.str = Number(strM[1]);
        if (agiM) charBuildState.agi = Number(agiM[1]);
        if (vitM) charBuildState.vit = Number(vitM[1]);
        if (eneM) charBuildState.ene = Number(eneM[1]);
        inferClassAndResetsFromStats();
        syncCharHudBuildFields();
      }

      if (line.includes('0x0D') || line.includes('Notice') || /resets?|pontos|points|pts/i.test(line)) {
        const msgM = /msg='([^']+)'/.exec(line);
        const txt = msgM && msgM[1] ? msgM[1] : line;
        const rNotice = /(?:resets?|rr)[:\s=]+(\d+)/i.exec(txt);
        const lNotice = /(?:level|lvl|nv)[:\s=]+(\d+)/i.exec(txt);
        const pNotice = /(?:pontos|points|pts|livres)[:\s=]+(\d+)/i.exec(txt);
        if (rNotice) {
          charBuildState.resets = Number(rNotice[1]);
          charBuildState.resetsEstimated = false;
        }
        if (lNotice) charBuildState.level = Number(lNotice[1]);
        if (pNotice) {
          charBuildState.points = Number(pNotice[1]);
          syncCharHudBuildFields();
        }
      }

      if (line.includes('0x20 item[')) {
        const m = /key=(\d+)\s+type=(\d+)\s+mine=(\d+)\s+pos=\((\d+),(\d+)\)/.exec(line);
        if (m) {
          const key = Number(m[1]);
          const type = Number(m[2]);
          const mine = Number(m[3]);
          const x = Number(m[4]);
          const y = Number(m[5]);
          const pos = `${x},${y}`;

          seenDropTypes.set(type, (seenDropTypes.get(type) || 0) + 1);
          const itemEntry = { key, type, mine, x, y, pos, ts: origPerfNow() };
          groundItemsByKey.set(key, itemEntry);
          lastDropSeen = itemEntry;

          if (groundItemsByKey.size > 120) {
            const firstKey = groundItemsByKey.keys().next().value;
            groundItemsByKey.delete(firstKey);
          }

          const dist = computeDistance(x, y);
          const distOk = dist === null || dist <= maxCollectDistance;
          const allowedNow = isTypeAllowedNow(type) && distOk;

          if (allowedNow) {
            allowedDropWindowUntil = origPerfNow() + CONFIG.dropWindowMs;
            lastMatchedDropInfo = `type=${type} key=${key} pos=(${pos})`;
            if (dropStatusEl) dropStatusEl.textContent = `Drop alvo: ${lastMatchedDropInfo}`;
            if (spaceOn && !isDestroying) {
              setTimeout(() => emitSingleSpaceKey(CONFIG.spaceHoldMs, true), 30);
            }
          } else if (dropStatusEl) {
            dropStatusEl.textContent = blockedDropTypes.has(type)
              ? `Bloqueado type=${type} (sessão)`
              : `Ignorado type=${type} (filtro ativo)`;
          }
        }
        return;
      }

      if (line.includes('0x22 GetItem')) {
        const sm = /slot=0x([0-9a-fA-F]+)/.exec(line);
        const slotHex = sm ? sm[1].toLowerCase() : '';
        lastSlotSeen = slotHex ? `0x${slotHex}` : 'n/d';

        const candidateItem = lastDropSeen && (origPerfNow() - lastDropSeen.ts <= 5000)
          ? lastDropSeen
          : null;

        pushCollectedRecord(candidateItem, slotHex, {
          type: candidateItem ? candidateItem.type : 'n/d',
          key: candidateItem ? candidateItem.key : 'n/d',
          pos: candidateItem ? `(${candidateItem.pos})` : '(n/d)'
        });

        if (slotHex === 'ff' || slotHex === 'fe') {
          failGetItemStreak++;
          if (failGetItemStreak >= 6) {
            invFullCooldownUntil = origPerfNow() + 2000;
            logDbg('Pausa anti-inventário cheio (2s): GetItem 0xff/0xfe repetido.');
          }
        } else {
          failGetItemStreak = 0;
          invFullCooldownUntil = 0;
        }
      }
    };

    const hookConsoleOnWindow = (winObj) => {
      if (!winObj || !winObj.console || winObj.console.__k7NetHooked) return;
      const origLog = winObj.console.log.bind(winObj.console);
      winObj.console.log = function (...args) {
        try {
          if (args.length > 0 && typeof args[0] === 'string') {
            parseNetLine(args[0]);
          }
        } catch (e) {}
        return origLog(...args);
      };
      winObj.console.__k7NetHooked = true;
    };

    const installNetConsoleHook = () => {
      hookConsoleOnWindow(window);
      const gw = getGameWindow();
      if (gw && gw !== window) hookConsoleOnWindow(gw);
    };
    installNetConsoleHook();

    const getCurrentTotalPps = () => {
      const wsSt = window.__k7WsStats;
      if (!wsSt || !Array.isArray(wsSt.ppsWindow)) return 0;
      const now = origPerfNow();
      while (wsSt.ppsWindow.length && now - wsSt.ppsWindow[0] > 1000) {
        wsSt.ppsWindow.shift();
      }
      return wsSt.ppsWindow.length;
    };

    const getCurrentSpacePps = () => {
      const now = origPerfNow();
      while (spaceSentWindow.length && now - spaceSentWindow[0] > 1000) {
        spaceSentWindow.shift();
      }
      return spaceSentWindow.length;
    };

    const syncLivePointerLabel = () => {
      if (!liveLabelEl) return;
      if (lastPointerX === null || lastPointerY === null) {
        liveLabelEl.textContent = 'PTR: --,--';
      } else {
        liveLabelEl.textContent = `PTR: ${lastPointerX},${lastPointerY}`;
      }
    };

    const onTrackPointer = (e) => {
      if (!e.isTrusted) return;
      if (typeof e.clientX === 'number' && typeof e.clientY === 'number') {
        lastPointerX = Math.round(e.clientX);
        lastPointerY = Math.round(e.clientY);
        syncLivePointerLabel();
      }
    };

    const onUntrustedProbe = (e) => {
      if (e.isTrusted) return;
      untrustedCount++;
      syncStatsUi();
      if (!logEnabled) return;
      const now = origPerfNow();
      if (now - lastUntrustedLogAt < 400) return;
      lastUntrustedLogAt = now;
      logDbg(`isTrusted=false em ${e.type} (code=${e.code || '-'}, total=${untrustedCount})`, { force: true });
    };

    window.addEventListener('pointermove', onTrackPointer, true);
    window.addEventListener('mousemove', onTrackPointer, true);
    ['keydown', 'keyup', 'pointerdown', 'mousedown', 'click'].forEach((evName) => {
      window.addEventListener(evName, onUntrustedProbe, true);
    });

    const getGameTarget = () => {
      const gdoc = getGameDoc();
      return (gdoc && (gdoc.querySelector('canvas') || gdoc.body)) || document.querySelector('canvas') || document.body;
    };

    const dispatchPointerAt = (x, y) => {
      if (typeof x !== 'number' || typeof y !== 'number' || Number.isNaN(x) || Number.isNaN(y)) return;
      const target = getGameTarget();
      const common = {
        clientX: x,
        clientY: y,
        screenX: x,
        screenY: y,
        bubbles: true,
        cancelable: true,
        composed: true
      };

      target.dispatchEvent(new PointerEvent('pointermove', { ...common, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
      target.dispatchEvent(new MouseEvent('mousemove', common));
      ptrCount++;
      logDbg(`Pointer aplicado em (${x}, ${y}) #${ptrCount}`);
    };

    const applyPointerPolicy = (isActivation = false) => {
      if (!muAutoOn || pointerMode === 'OFF') return;

      if (pointerMode === 'KEEP') {
        if (isActivation || anchoredX === null || anchoredY === null) {
          anchoredX = lastPointerX ?? fixedX;
          anchoredY = lastPointerY ?? fixedY;
        }
        dispatchPointerAt(anchoredX, anchoredY);
      } else if (pointerMode === 'FIXED') {
        dispatchPointerAt(fixedX, fixedY);
      }
    };

    const stopPointerLoop = () => {
      if (pointerTimerId) {
        clearInterval(pointerTimerId);
        pointerTimerId = null;
      }
    };

    const syncPointerLoop = () => {
      stopPointerLoop();
      if (muAutoOn && pointerMode !== 'OFF') {
        pointerTimerId = setInterval(() => {
          applyPointerPolicy(false);
        }, CONFIG.pointerPulseMs);
      }
    };

    const callWasmFn = (fnName, ...args) => {
      const mod = getModule();
      const gw = getGameWindow();
      const fn = (mod && typeof mod[fnName] === 'function' ? mod[fnName] : null) ||
        (gw && typeof gw[fnName] === 'function' ? gw[fnName] : null);
      if (!fn) {
        logDbg(`Função ${fnName} indisponível no Module atual.`, { force: true });
        return null;
      }
      extraCallCount++;
      try {
        const res = fn(...args);
        logDbg(`${fnName}(${args.join(', ')}) -> ${res}`, { force: true });
        syncStatsUi();
        return res;
      } catch (err) {
        logDbg(`Erro em ${fnName}: ${err && err.message ? err.message : err}`, { force: true });
        syncStatsUi();
        return null;
      }
    };

    const callWasmWithCString = (fnName, strVal) => {
      const mod = getModule();
      const gw = getGameWindow();
      const fn = (mod && typeof mod[fnName] === 'function' ? mod[fnName] : null) ||
        (gw && typeof gw[fnName] === 'function' ? gw[fnName] : null);
      const stringToNewUtf8 = (mod && typeof mod.stringToNewUTF8 === 'function' ? mod.stringToNewUTF8 : null) ||
        (gw && typeof gw.stringToNewUTF8 === 'function' ? gw.stringToNewUTF8 : null) ||
        (typeof stringToNewUTF8 === 'function' ? stringToNewUTF8 : null);
      const mallocFn = (mod && typeof mod._malloc === 'function' ? mod._malloc : null) ||
        (gw && typeof gw._malloc === 'function' ? gw._malloc : null) ||
        (typeof _malloc === 'function' ? _malloc : null);
      const freeFn = (mod && typeof mod._free === 'function' ? mod._free : null) ||
        (gw && typeof gw._free === 'function' ? gw._free : null) ||
        (typeof _free === 'function' ? _free : null);
      const heapU8 = (mod && mod.HEAPU8) || (gw && gw.HEAPU8) || (typeof HEAPU8 !== 'undefined' ? HEAPU8 : null);

      if (!fn) {
        logDbg(`Função ${fnName} indisponível.`, { force: true });
        return null;
      }

      if (stringToNewUtf8) {
        extraCallCount++;
        const ptr = stringToNewUtf8(String(strVal || ''));
        try {
          const res = fn(ptr);
          logDbg(`${fnName}("${strVal}") -> ${res}`, { force: true });
          syncStatsUi();
          return res;
        } finally {
          if (freeFn && ptr) freeFn(ptr);
        }
      }

      if (!mallocFn || !freeFn || !heapU8) {
        return callWasmFn(fnName, 0);
      }

      const bytes = new TextEncoder().encode(String(strVal || ''));
      const ptr = mallocFn(bytes.length + 1);
      if (!ptr) return null;
      heapU8.set(bytes, ptr);
      heapU8[ptr + bytes.length] = 0;

      extraCallCount++;
      try {
        const res = fn(ptr);
        logDbg(`${fnName}("${strVal}") -> ${res}`, { force: true });
        syncStatsUi();
        return res;
      } finally {
        freeFn(ptr);
      }
    };

    const recordChatHistory = (msg) => {
      const clean = String(msg || '').trim();
      if (!clean) return;
      if (chatHistory[chatHistory.length - 1] !== clean) {
        chatHistory.push(clean);
        if (chatHistory.length > 50) chatHistory.shift();
      }
      chatHistoryIndex = chatHistory.length;
      touchLocalMeta('chat_history');
    };

    const dispatchGameCharKey = (target, ch) => {
      const code = ch.charCodeAt(0);
      const isSlash = ch === '/';
      const keyCodeVal = isSlash ? 191 : (code >= 97 && code <= 122 ? code - 32 : code);
      const codeStr = isSlash ? 'Slash' : (/[a-zA-Z]/.test(ch) ? `Key${ch.toUpperCase()}` : (/[0-9]/.test(ch) ? `Digit${ch}` : ''));

      const evInit = {
        key: ch,
        code: codeStr,
        keyCode: keyCodeVal,
        charCode: code,
        which: code,
        bubbles: true,
        cancelable: true
      };

      target.dispatchEvent(new KeyboardEvent('keydown', evInit));
      target.dispatchEvent(new KeyboardEvent('keypress', evInit));
      target.dispatchEvent(new KeyboardEvent('keyup', evInit));
    };

    const sendChatMessage = (rawText) => {
      const text = String(rawText || '').trim();
      if (!text) return;
      recordChatHistory(text);

      const target = getGameTarget();
      const gw = getGameWindow();
      const enterOpts = {
        key: 'Enter',
        code: 'Enter',
        keyCode: 13,
        charCode: 13,
        which: 13,
        bubbles: true,
        cancelable: true
      };

      extraCallCount++;
      try {
        if (target && typeof target.focus === 'function') {
          try { target.focus({ preventScroll: true }); } catch (e) {}
        }

        if (target && typeof target.dispatchEvent === 'function') {
          target.dispatchEvent(new KeyboardEvent('keydown', enterOpts));
          target.dispatchEvent(new KeyboardEvent('keyup', enterOpts));
        }

        setTimeout(() => {
          try {
            if (target && typeof target.focus === 'function') {
              try { target.focus({ preventScroll: true }); } catch (e) {}
            }
            for (let i = 0; i < text.length; i++) {
              const ch = text[i];
              if (target && typeof target.dispatchEvent === 'function') {
                dispatchGameCharKey(target, ch);
              }
              if (gw && gw !== window && typeof gw.dispatchEvent === 'function' && target !== gw) {
                gw.dispatchEvent(new KeyboardEvent('keydown', { key: ch, keyCode: ch.charCodeAt(0), which: ch.charCodeAt(0), bubbles: true, cancelable: true }));
              }
            }
            setTimeout(() => {
              try {
                if (target && typeof target.dispatchEvent === 'function') {
                  target.dispatchEvent(new KeyboardEvent('keydown', enterOpts));
                  target.dispatchEvent(new KeyboardEvent('keyup', enterOpts));
                }
              } catch (e) {}
            }, 45);
          } catch (e) {}
        }, 80);
      } catch (e) {}

      syncStatsUi();
      logDbg(`Chat enviado para o jogo: "${text}"`, { force: true });
      return true;
    };

    const clearStatQueue = () => {
      while (statQueueTimeouts.length) {
        const id = statQueueTimeouts.pop();
        clearTimeout(id);
      }
    };

    const sendChatSequence = (commands, gapMs = 750) => {
      clearStatQueue();
      const list = Array.isArray(commands) ? commands.filter((c) => String(c || '').trim()) : [];
      if (!list.length) return;
      const safeGap = Math.max(200, Number(gapMs) || 750);
      list.forEach((cmd, idx) => {
        const tId = setTimeout(() => {
          if (!isDestroying) sendChatMessage(cmd);
        }, idx * safeGap);
        statQueueTimeouts.push(tId);
      });
    };

    const getCharacterInfo = () => {
      const mod = getModule();
      const gw = getGameWindow();
      const heapU8 = (gw && gw.HEAPU8) || (typeof HEAPU8 !== 'undefined' ? HEAPU8 : (mod && mod.HEAPU8));

      let raw = '';
      let parsed = { account: '', char: '', map: '', scene: '' };

      if (mod && typeof mod._mu_ident === 'function' && heapU8) {
        try {
          const ptr = mod._mu_ident();
          if (ptr) {
            for (let i = ptr; i < ptr + 79 && heapU8[i]; i++) {
              raw += String.fromCharCode(heapU8[i]);
            }
            const parts = raw.split('\t');
            const clean = (v) => (v && v !== '-' ? v : '');
            parsed = {
              account: clean(parts[0]),
              char: clean(parts[1]),
              map: clean(parts[2]),
              scene: clean(parts[3])
            };
          }
        } catch (e) {}
      }

      if (mod) {
        if (typeof mod._mu_level === 'function') {
          const lv = mod._mu_level();
          if (lv > 0) charBuildState.level = lv;
        }
        if (typeof mod._mu_resets === 'function') {
          const rs = mod._mu_resets();
          if (rs >= 0) {
            charBuildState.resets = rs;
            charBuildState.resetsEstimated = false;
          }
        }
        if (typeof mod._mu_points === 'function') {
          const pt = mod._mu_points();
          if (pt >= 0) charBuildState.points = pt;
        }
      }

      inferClassAndResetsFromStats();

      const autoWasm = mod && typeof mod._mu_auto_attack_get === 'function' ? mod._mu_auto_attack_get() : null;
      const sceneFlag = mod && typeof mod._mu_scene_flag === 'function' ? mod._mu_scene_flag() : null;
      let hwid = '';
      try { hwid = localStorage.getItem('mu97k-hwid') || ''; } catch (e) {}

      const wsSt = window.__k7WsStats || { txCount: 0, rxCount: 0 };
      const pps = getCurrentTotalPps();

      return {
        raw,
        ...parsed,
        ...charBuildState,
        autoWasm,
        sceneFlag,
        hwid,
        tx: wsSt.txCount || 0,
        rx: wsSt.rxCount || 0,
        pps,
        clockScale,
        runtime: (gw && gw.muRuntime) || (typeof window.muRuntime !== 'undefined' && window.muRuntime) ? 1 : 0
      };
    };

    const toGame640x480 = (px, py) => {
      const target = getGameTarget();
      const rect = target && target.getBoundingClientRect ? target.getBoundingClientRect() : null;
      if (!rect || !rect.width || !rect.height) return { gx: 320, gy: 240 };
      const relX = Math.max(0, Math.min(rect.width, px - rect.left));
      const relY = Math.max(0, Math.min(rect.height, py - rect.top));
      return {
        gx: Math.max(0, Math.min(639, Math.round((relX / rect.width) * 640))),
        gy: Math.max(0, Math.min(479, Math.round((relY / rect.height) * 480)))
      };
    };

    const postToGame = (payload) => {
      const targets = new Set();
      const gw = getGameWindow();
      if (gw) targets.add(gw);
      if (window.parent && window.parent !== window) targets.add(window.parent);
      targets.add(window);

      targets.forEach((win) => {
        try {
          win.postMessage(payload, '*');
        } catch (e) {}
      });

      extraCallCount++;
      logDbg(`postMessage ${JSON.stringify(payload)}`, { force: true });
      syncStatsUi();
    };

    const getHeap32View = () => {
      const gw = getGameWindow();
      const mod = getModule();
      const heapU8 = (gw && gw.HEAPU8) || (typeof HEAPU8 !== 'undefined' ? HEAPU8 : (mod && mod.HEAPU8));
      if (!heapU8 || !heapU8.buffer) return null;
      return new Int32Array(heapU8.buffer);
    };

    const scanHeapInt32 = (targetVal, filterAddrs = null) => {
      const h32 = getHeap32View();
      if (!h32) return [];
      const val = Number(targetVal) | 0;
      const hits = [];
      if (Array.isArray(filterAddrs) && filterAddrs.length > 0) {
        for (let i = 0; i < filterAddrs.length; i++) {
          const byteAddr = filterAddrs[i];
          const idx = byteAddr >> 2;
          if (idx >= 0 && idx < h32.length && h32[idx] === val) {
            hits.push(byteAddr);
          }
        }
      } else {
        for (let idx = 16; idx < h32.length; idx++) {
          if (h32[idx] === val) {
            hits.push(idx << 2);
            if (hits.length >= 250) break;
          }
        }
      }
      lastHeapHits = hits;
      return hits;
    };

    const writeHeapInt32 = (byteAddr, newVal) => {
      const h32 = getHeap32View();
      const addr = Number(byteAddr) | 0;
      const idx = addr >> 2;
      if (!h32 || idx < 0 || idx >= h32.length) return false;
      const oldVal = h32[idx];
      h32[idx] = Number(newVal) | 0;
      editCount++;
      touchLocalMeta('heap_write');
      logDbg(`HEAP32[0x${addr.toString(16)}] alterado: ${oldVal} -> ${h32[idx]}`, { force: true });
      syncStatsUi();
      return true;
    };

    const inspectGapsAndState = () => {
      const info = getCharacterInfo();
      const gw = getGameWindow();
      const canvas = getGameTarget();
      const rect = canvas && canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : null;

      const brObj = gw.Browser || (typeof Browser !== 'undefined' ? Browser : null);
      const brMouse = brObj ? `${Math.round(brObj.mouseX || 0)},${Math.round(brObj.mouseY || 0)}` : 'n/a';
      const ptrLock = brObj ? !!brObj.pointerLock : false;

      const mlObj = gw.MainLoop || (typeof MainLoop !== 'undefined' ? MainLoop : null);
      const mlInfo = mlObj ? `mode:${mlObj.timingMode} frame:${mlObj.currentFrameNumber}` : 'n/a';

      const topTypes = Array.from(seenDropTypes.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([t, c]) => `${t}(${c}x)`)
        .join(', ');

      const blockedList = Array.from(blockedDropTypes).join(', ') || 'nenhum';
      const rstLabel = info.resets === null ? '-' : `${info.resets}${info.resetsEstimated ? '~' : ''}`;

      const summary = [
        `last-update: ${localMeta.lastUpdate} | modified: #${localMeta.modifiedCount} (${localMeta.lastReason})`,
        `char:"${info.char || '-'}" class:${info.charClass} lvl:${info.level ?? '-'} rst:${rstLabel} pts:${info.points ?? 0}`,
        `stats: STR=${info.str ?? '-'} AGI=${info.agi ?? '-'} VIT=${info.vit ?? '-'} ENE=${info.ene ?? '-'}`,
        `auto-reset: ${info.autoResetStr} ${info.autoResetAgi} ${info.autoResetVit} ${info.autoResetEne} | delay:${info.statCmdDelayMs}ms`,
        `acc:"${info.account || '-'}" map:"${info.map || '-'}" scene:"${info.scene || '-'}"`,
        `rt:${info.runtime} autoWasm:${info.autoWasm ?? 'n/a'} sceneFlag:${info.sceneFlag ?? 'n/a'} clock:${clockScale}x`,
        `perfil:${spaceProfile} modo:${strictFilterMode ? 'ESTRITO' : 'LIVRE'} spacePPS:${getCurrentSpacePps()}/${maxSafeSpacePps} (flt:${spaceSkippedFilter})`,
        `drops (0x20): ${topTypes || 'nenhum'}`,
        `bloqueados: ${blockedList}`,
        `ultimo alvo: ${lastMatchedDropInfo} | slot:${lastSlotSeen}`,
        `WS: TX=${info.tx} RX=${info.rx} PPS_total=${info.pps}`,
        `hwid: ${info.hwid || '(vazio)'}`,
        `canvas:${rect ? `${Math.round(rect.width)}x${Math.round(rect.height)}` : 'n/a'} | brMouse:${brMouse} lock:${ptrLock} | ${mlInfo}`
      ].join('\n');

      if (gapReportEl) {
        gapReportEl.textContent = summary;
      }
      renderCollectedLog();
      logDbg(`Inspect:\n${summary}`, { force: true });
      return info;
    };

    const dispatchMuAutoNow = (on) => {
      const val = on ? 1 : 0;
      const targets = new Set();
      const gw = getGameWindow();
      if (gw) targets.add(gw);
      if (window.parent && window.parent !== window) targets.add(window.parent);
      targets.add(window);

      targets.forEach((win) => {
        try {
          win.muAutoWant = val;
          win.postMessage({ type: 'mu-auto', on: val }, '*');
        } catch (e) {}
      });

      const mod = getModule();
      if (mod && typeof mod._mu_auto_attack === 'function') {
        try {
          mod._mu_auto_attack(val);
        } catch (e) {}
      }

      muAutoCount++;
      logDbg(`MuAuto dispatch on=${val} (total=${muAutoCount})`, { force: true });
      syncStatsUi();
    };

    const stopMuAutoRetry = () => {
      if (muAutoRetryTimerId) {
        clearInterval(muAutoRetryTimerId);
        muAutoRetryTimerId = null;
      }
    };

    const setMuAuto = (on) => {
      muAutoOn = !!on;
      stopMuAutoRetry();

      if (muAutoOn) {
        if (pointerMode === 'KEEP') {
          anchoredX = lastPointerX ?? fixedX;
          anchoredY = lastPointerY ?? fixedY;
        }
        dispatchMuAutoNow(true);
        syncPointerLoop();
        applyPointerPolicy(true);

        let attempts = 0;
        muAutoRetryTimerId = setInterval(() => {
          attempts++;
          if (!muAutoOn || isDestroying || attempts >= 8) {
            stopMuAutoRetry();
            return;
          }
          const mod = getModule();
          const currentWasm = mod && typeof mod._mu_auto_attack_get === 'function' ? mod._mu_auto_attack_get() : null;
          if (currentWasm === 1) {
            stopMuAutoRetry();
            refreshCharHud();
            return;
          }
          dispatchMuAutoNow(true);
        }, 500);
      } else {
        stopPointerLoop();
        anchoredX = null;
        anchoredY = null;
        dispatchMuAutoNow(false);
      }
      refreshCharHud();
      syncUi();
    };

    const emitSingleSpaceKey = (holdMs = CONFIG.spaceHoldMs, bypassFilterOnce = false) => {
      installNetConsoleHook();
      const now = origPerfNow();

      if (!bypassFilterOnce && now < invFullCooldownUntil) {
        spaceSkippedFilter++;
        return;
      }

      if (!bypassFilterOnce && lastDropSeen && blockedDropTypes.has(lastDropSeen.type)) {
        spaceSkippedFilter++;
        return;
      }

      const allowedSet = getAllowedTypesSet();
      if (strictFilterMode && allowedSet !== null && !bypassFilterOnce) {
        if (now > allowedDropWindowUntil) {
          spaceSkippedFilter++;
          return;
        }
        if (lastDropSeen && !allowedSet.has(lastDropSeen.type)) {
          spaceSkippedFilter++;
          return;
        }
        if (lastDropSeen) {
          const d = computeDistance(lastDropSeen.x, lastDropSeen.y);
          if (d !== null && d > maxCollectDistance) {
            spaceSkippedFilter++;
            return;
          }
        }
      }

      const spPps = getCurrentSpacePps();
      if (!bypassFilterOnce && maxSafeSpacePps > 0 && spPps >= maxSafeSpacePps) {
        spaceThrottledCount++;
        return;
      }

      const gw = getGameWindow();
      const gdoc = getGameDoc();
      const target = getGameTarget();
      const mod = getModule();
      const opts = {
        key: ' ',
        code: 'Space',
        keyCode: 32,
        which: 32,
        bubbles: true,
        cancelable: true
      };

      spaceSentWindow.push(now);
      try {
        if (target && typeof target.dispatchEvent === 'function') {
          target.dispatchEvent(new KeyboardEvent('keydown', opts));
        }
        if (gdoc && gdoc !== document && gdoc.body && gdoc.body !== target) {
          gdoc.body.dispatchEvent(new KeyboardEvent('keydown', opts));
        }
        if (gw && gw !== window) {
          gw.dispatchEvent(new KeyboardEvent('keydown', opts));
        }
        if (mod && typeof mod._mu_key === 'function') {
          try { mod._mu_key(1, 32, 32); } catch (e) {}
        }

        setTimeout(() => {
          try {
            if (target && typeof target.dispatchEvent === 'function') {
              target.dispatchEvent(new KeyboardEvent('keyup', opts));
            }
            if (gdoc && gdoc !== document && gdoc.body && gdoc.body !== target) {
              gdoc.body.dispatchEvent(new KeyboardEvent('keyup', opts));
            }
            if (gw && gw !== window) {
              gw.dispatchEvent(new KeyboardEvent('keyup', opts));
            }
            if (mod && typeof mod._mu_key === 'function') {
              try { mod._mu_key(0, 32, 0); } catch (e) {}
            }
          } catch (e) {}
        }, holdMs);
      } catch (e) {}

      spaceCount++;
      syncStatsUi();
      if (logEnabled && (spaceCount <= 10 || spaceCount % 25 === 0)) {
        logDbg(`Space disparado #${spaceCount} [${spaceProfile}/${strictFilterMode ? 'ESTRITO' : 'LIVRE'}]`, { force: true });
      }
    };

    const stopSpaceTimers = () => {
      if (spaceTimerId) {
        clearInterval(spaceTimerId);
        spaceTimerId = null;
      }
      if (burstStepTimerId) {
        clearInterval(burstStepTimerId);
        burstStepTimerId = null;
      }
    };

    const runBurstWindow = () => {
      if (!spaceOn || isDestroying) return;
      if (burstStepTimerId) {
        clearInterval(burstStepTimerId);
        burstStepTimerId = null;
      }
      const prof = SPACE_PROFILES[spaceProfile] || SPACE_PROFILES.STANDARD;
      let fired = 0;
      const total = CONFIG.burstPulses;

      const step = () => {
        if (!spaceOn || isDestroying || fired >= total) {
          if (burstStepTimerId) {
            clearInterval(burstStepTimerId);
            burstStepTimerId = null;
          }
          return;
        }
        fired++;
        emitSingleSpaceKey(prof.holdMs);
      };

      step();
      if (total > 1) {
        burstStepTimerId = setInterval(step, CONFIG.burstGapMs);
      }
    };

    const setAutoSpace = (on) => {
      spaceOn = !!on;
      stopSpaceTimers();

      if (spaceOn) {
        installNetConsoleHook();
        if (spaceProfile === 'BURST') {
          runBurstWindow();
          spaceTimerId = setInterval(runBurstWindow, CONFIG.burstCooldownMs);
        } else {
          const prof = SPACE_PROFILES[spaceProfile] || SPACE_PROFILES.STANDARD;
          const intervalMs = Math.max(30, Number(CONFIG.spaceIntervalMs) || prof.intervalMs);
          emitSingleSpaceKey(prof.holdMs, true);
          spaceTimerId = setInterval(() => emitSingleSpaceKey(prof.holdMs, false), intervalMs);
        }
      }
      syncUi();
    };

    const applySpaceProfile = (profileKey) => {
      if (!SPACE_PROFILES[profileKey]) return;
      spaceProfile = profileKey;
      const prof = SPACE_PROFILES[profileKey];
      CONFIG.spaceIntervalMs = prof.intervalMs;
      if (typeof intervalInput !== 'undefined' && intervalInput) {
        intervalInput.value = String(CONFIG.spaceIntervalMs);
      }
      if (typeof customTypesRow !== 'undefined' && customTypesRow) {
        customTypesRow.style.display = profileKey === 'CUSTOM_TYPES' ? 'flex' : 'none';
      }
      touchLocalMeta('space_profile');
      if (spaceOn) {
        setAutoSpace(true);
      } else {
        syncUi();
      }
    };

    const setAutoClickMode = (mode) => {
      const next = ['OFF', 'L', 'R'].includes(mode) ? mode : 'OFF';
      autoClickMode = next;
      if (clickTimerId) {
        clearInterval(clickTimerId);
        clickTimerId = null;
      }
      if (autoClickMode !== 'OFF') {
        const fnName = autoClickMode === 'L' ? '_mu_lbutton' : '_mu_rbutton';
        const pulseClick = () => {
          callWasmFn(fnName, 1);
          setTimeout(() => callWasmFn(fnName, 0), 40);
        };
        pulseClick();
        clickTimerId = setInterval(pulseClick, CONFIG.autoClickIntervalMs);
      }
      syncUi();
    };

    // --- HUD Flutuante Móvel, Redimensionável e com opção de Janela Blank ---
    const charHudEl = document.createElement('div');
    charHudEl.id = 'k7CharHud';
    Object.assign(charHudEl.style, {
      position: 'fixed',
      top: '16px',
      left: '16px',
      zIndex: '2147483646',
      width: '356px',
      minWidth: '280px',
      maxWidth: '580px',
      maxHeight: '90vh',
      overflowY: 'auto',
      resize: 'both',
      padding: '10px 12px',
      borderRadius: '10px',
      background: 'rgba(13, 17, 23, 0.95)',
      backdropFilter: 'blur(8px)',
      border: '1px solid rgba(56, 189, 248, 0.35)',
      color: '#e6edf3',
      fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
      fontSize: '11px',
      boxShadow: '0 8px 24px rgba(0,0,0,0.6)',
      display: 'none',
      flexDirection: 'column',
      gap: '7px',
      userSelect: 'none'
    });

    const hudHeader = document.createElement('div');
    Object.assign(hudHeader.style, {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      borderBottom: '1px solid rgba(255,255,255,0.1)',
      paddingBottom: '5px',
      fontWeight: '800',
      fontSize: '10px',
      color: '#38bdf8',
      letterSpacing: '0.6px',
      cursor: 'grab'
    });
    const hudTitle = document.createElement('span');
    hudTitle.textContent = 'PERSONAGEM, RESET & STATS';

    const hudTopRight = document.createElement('div');
    Object.assign(hudTopRight.style, { display: 'flex', gap: '4px', alignItems: 'center' });

    const hudModeBtn = document.createElement('button');
    hudModeBtn.type = 'button';
    hudModeBtn.textContent = 'BLANK';
    hudModeBtn.title = 'Alternar entre tela do jogo ou janela Blank externa';
    Object.assign(hudModeBtn.style, {
      padding: '2px 7px',
      borderRadius: '4px',
      border: '1px solid rgba(167, 139, 250, 0.45)',
      background: '#2e1065',
      color: '#ddd6fe',
      fontSize: '9.5px',
      fontWeight: '700',
      cursor: 'pointer'
    });

    const hudInfoCmdBtn = document.createElement('button');
    hudInfoCmdBtn.type = 'button';
    hudInfoCmdBtn.textContent = '/info';
    hudInfoCmdBtn.title = 'Enviar /info no chat para atualizar Level, Resets e Pontos reais';
    Object.assign(hudInfoCmdBtn.style, {
      padding: '2px 7px',
      borderRadius: '4px',
      border: '1px solid rgba(56, 189, 248, 0.45)',
      background: '#083344',
      color: '#67e8f9',
      fontSize: '9.5px',
      fontWeight: '700',
      cursor: 'pointer'
    });

    const hudCloseBtn = document.createElement('button');
    hudCloseBtn.type = 'button';
    hudCloseBtn.textContent = '✕';
    Object.assign(hudCloseBtn.style, {
      background: 'transparent',
      border: 'none',
      color: '#9ca3af',
      cursor: 'pointer',
      fontSize: '12px',
      padding: '0 2px'
    });

    hudTopRight.append(hudModeBtn, hudInfoCmdBtn, hudCloseBtn);
    hudHeader.append(hudTitle, hudTopRight);

    let isDraggingHud = false;
    let dragOffsetX = 0;
    let dragOffsetY = 0;

    hudHeader.addEventListener('mousedown', (e) => {
      if (e.target.closest('button')) return;
      isDraggingHud = true;
      const rect = charHudEl.getBoundingClientRect();
      dragOffsetX = e.clientX - rect.left;
      dragOffsetY = e.clientY - rect.top;
      hudHeader.style.cursor = 'grabbing';
      e.preventDefault();
    });

    const onHudDragMove = (e) => {
      if (!isDraggingHud) return;
      const maxX = Math.max(0, window.innerWidth - charHudEl.offsetWidth);
      const maxY = Math.max(0, window.innerHeight - charHudEl.offsetHeight);
      const nextLeft = Math.max(0, Math.min(maxX, e.clientX - dragOffsetX));
      const nextTop = Math.max(0, Math.min(maxY, e.clientY - dragOffsetY));
      charHudEl.style.left = `${Math.round(nextLeft)}px`;
      charHudEl.style.top = `${Math.round(nextTop)}px`;
    };

    const onHudDragEnd = () => {
      if (!isDraggingHud) return;
      isDraggingHud = false;
      hudHeader.style.cursor = 'grab';
    };

    window.addEventListener('mousemove', onHudDragMove);
    window.addEventListener('mouseup', onHudDragEnd);

    const hudBody = document.createElement('div');
    Object.assign(hudBody.style, {
      display: 'grid',
      gridTemplateColumns: '88px 1fr',
      gap: '3px 6px',
      fontFamily: 'monospace',
      fontSize: '10.5px',
      color: '#cbd5e1'
    });

    const makeHudRow = (label) => {
      const k = document.createElement('span');
      k.textContent = label;
      k.style.color = '#64748b';
      const v = document.createElement('span');
      v.textContent = '-';
      v.style.wordBreak = 'break-all';
      hudBody.append(k, v);
      return v;
    };

    const hudCharVal = makeHudRow('Personagem:');
    const hudLvlRstVal = makeHudRow('Level / Rst:');
    const hudPtsVal = makeHudRow('Pts Disp.:');
    const hudStatsVal = makeHudRow('Stats:');
    const hudMapVal = makeHudRow('Mapa / Cena:');
    const hudDropVal = makeHudRow('Último Drop:');
    const hudAutoVal = makeHudRow('MuAuto/WASM:');
    const hudNetVal = makeHudRow('Rede/Clock:');

    const buildBox = document.createElement('div');
    Object.assign(buildBox.style, {
      display: 'flex',
      flexDirection: 'column',
      gap: '7px',
      padding: '9px',
      borderRadius: '8px',
      background: 'rgba(15, 23, 42, 0.9)',
      border: '1px solid rgba(56, 189, 248, 0.25)'
    });

    const buildTitle = document.createElement('div');
    buildTitle.textContent = 'BUILD (CLASSE × RESETS × PONTOS)';
    Object.assign(buildTitle.style, {
      fontSize: '9.5px',
      fontWeight: '800',
      color: '#7dd3fc',
      letterSpacing: '0.5px'
    });

    const classRow = document.createElement('div');
    Object.assign(classRow.style, {
      display: 'flex',
      gap: '5px',
      alignItems: 'center'
    });

    const classSelect = document.createElement('select');
    Object.assign(classSelect.style, {
      flex: '1',
      minWidth: '120px',
      padding: '5px 6px',
      borderRadius: '5px',
      border: '1px solid rgba(255,255,255,0.2)',
      background: '#090c10',
      color: '#e6edf3',
      fontSize: '10.5px'
    });
    Object.entries(CLASS_STAT_PRESETS).forEach(([k, v]) => {
      const opt = document.createElement('option');
      opt.value = k;
      opt.textContent = v.label;
      classSelect.appendChild(opt);
    });
    classSelect.value = charBuildState.charClass;

    const ptsManualInput = document.createElement('input');
    ptsManualInput.type = 'number';
    ptsManualInput.min = '0';
    ptsManualInput.max = '9999999';
    ptsManualInput.placeholder = 'Pts';
    ptsManualInput.title = 'Pontos disponíveis (sincronizado automaticamente com LevelUp/info)';
    ptsManualInput.value = String(charBuildState.points || 0);
    Object.assign(ptsManualInput.style, {
      width: '86px',
      boxSizing: 'border-box',
      padding: '5px 6px',
      borderRadius: '5px',
      border: '1px solid rgba(250, 204, 21, 0.45)',
      background: '#090c10',
      color: '#fde68a',
      fontSize: '10.5px',
      fontFamily: 'monospace',
      textAlign: 'right'
    });
    ptsManualInput.addEventListener('mousedown', (ev) => ev.stopPropagation());
    ptsManualInput.addEventListener('click', (ev) => { ev.stopPropagation(); ptsManualInput.focus(); });

    const suggestBtn = document.createElement('button');
    suggestBtn.type = 'button';
    suggestBtn.textContent = 'Sugerir';
    suggestBtn.title = 'Calcula a distribuição para Classe × Resets × Pontos disponíveis';
    Object.assign(suggestBtn.style, {
      padding: '5px 9px',
      borderRadius: '5px',
      border: '1px solid rgba(56, 189, 248, 0.45)',
      background: '#0c4a6e',
      color: '#bae6fd',
      fontSize: '10px',
      fontWeight: '700',
      cursor: 'pointer',
      whiteSpace: 'nowrap'
    });

    classRow.append(classSelect, ptsManualInput, suggestBtn);

    const makeStatSteppedInput = (labelTxt, val, onChangeCb) => {
      const wrap = document.createElement('div');
      Object.assign(wrap.style, {
        display: 'flex',
        flexDirection: 'column',
        gap: '3px',
        padding: '4px',
        borderRadius: '6px',
        background: 'rgba(9, 12, 16, 0.75)',
        border: '1px solid rgba(255,255,255,0.08)'
      });
      const lbl = document.createElement('span');
      lbl.textContent = labelTxt;
      lbl.style.fontSize = '9.5px';
      lbl.style.fontWeight = '700';
      lbl.style.color = '#94a3b8';
      lbl.style.fontFamily = 'monospace';
      lbl.style.textAlign = 'center';

      const inp = document.createElement('input');
      inp.type = 'number';
      inp.min = '0';
      inp.max = '65535';
      inp.value = String(val || 0);
      Object.assign(inp.style, {
        width: '100%',
        boxSizing: 'border-box',
        padding: '4px',
        borderRadius: '4px',
        border: '1px solid rgba(255,255,255,0.2)',
        background: '#090c10',
        color: '#e6edf3',
        fontSize: '10.5px',
        fontFamily: 'monospace',
        textAlign: 'center'
      });
      inp.addEventListener('mousedown', (ev) => ev.stopPropagation());
      inp.addEventListener('click', (ev) => { ev.stopPropagation(); inp.focus(); });
      inp.addEventListener('change', () => onChangeCb());

      const stepBar = document.createElement('div');
      Object.assign(stepBar.style, {
        display: 'grid',
        gridTemplateColumns: '1fr 1fr',
        gap: '3px'
      });

      const makeStepBtn = (txt, delta) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = txt;
        Object.assign(b.style, {
          padding: '3px 0',
          borderRadius: '4px',
          border: '1px solid rgba(255,255,255,0.16)',
          background: '#1e293b',
          color: '#e2e8f0',
          fontSize: '11px',
          fontWeight: '800',
          cursor: 'pointer'
        });
        b.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const cur = Math.max(0, Number(inp.value) || 0);
          inp.value = String(Math.max(0, cur + delta));
          onChangeCb();
        });
        return b;
      };

      stepBar.append(makeStepBtn('-', -1), makeStepBtn('+', 1));
      wrap.append(lbl, inp, stepBar);
      return { wrap, inp };
    };

    const statsGrid = document.createElement('div');
    Object.assign(statsGrid.style, {
      display: 'grid',
      gridTemplateColumns: 'repeat(4, 1fr)',
      gap: '5px'
    });

    const strField = makeStatSteppedInput('1.STR', charBuildState.distStr, () => { readBuildInputs(); renderBlankWindowState(); });
    const agiField = makeStatSteppedInput('2.AGI', charBuildState.distAgi, () => { readBuildInputs(); renderBlankWindowState(); });
    const vitField = makeStatSteppedInput('3.VIT', charBuildState.distVit, () => { readBuildInputs(); renderBlankWindowState(); });
    const eneField = makeStatSteppedInput('4.ENE', charBuildState.distEne, () => { readBuildInputs(); renderBlankWindowState(); });
    statsGrid.append(strField.wrap, agiField.wrap, vitField.wrap, eneField.wrap);

    const distToolsRow = document.createElement('div');
    Object.assign(distToolsRow.style, {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: '6px'
    });

    const zeroDistBtn = document.createElement('button');
    zeroDistBtn.type = 'button';
    zeroDistBtn.textContent = 'Zerar Stats';
    zeroDistBtn.title = 'Zera os 4 campos de distribuição (STR, AGI, VIT, ENE)';
    Object.assign(zeroDistBtn.style, {
      padding: '4px 8px',
      borderRadius: '5px',
      border: '1px solid rgba(248, 113, 113, 0.35)',
      background: '#3b1818',
      color: '#fecaca',
      fontSize: '9.5px',
      fontWeight: '700',
      cursor: 'pointer'
    });

    const delayBox = document.createElement('div');
    Object.assign(delayBox.style, {
      display: 'flex',
      alignItems: 'center',
      gap: '3px',
      fontSize: '9.5px',
      color: '#94a3b8'
    });

    const delayLbl = document.createElement('span');
    delayLbl.textContent = 'Delay:';

    const delayMinusBtn = document.createElement('button');
    delayMinusBtn.type = 'button';
    delayMinusBtn.textContent = '-50';
    Object.assign(delayMinusBtn.style, {
      padding: '2px 5px',
      borderRadius: '4px',
      border: '1px solid rgba(255,255,255,0.16)',
      background: '#1e293b',
      color: '#e2e8f0',
      fontSize: '9.5px',
      fontWeight: '700',
      cursor: 'pointer'
    });

    const delayInput = document.createElement('input');
    delayInput.type = 'number';
    delayInput.min = '200';
    delayInput.max = '4000';
    delayInput.step = '50';
    delayInput.value = String(charBuildState.statCmdDelayMs);
    delayInput.title = 'Intervalo em ms entre cada comando (/str, /agi, /vit, /ene)';
    Object.assign(delayInput.style, {
      width: '56px',
      padding: '3px 4px',
      borderRadius: '4px',
      border: '1px solid rgba(255,255,255,0.2)',
      background: '#090c10',
      color: '#7dd3fc',
      fontSize: '9.5px',
      fontFamily: 'monospace',
      textAlign: 'right'
    });
    delayInput.addEventListener('mousedown', (ev) => ev.stopPropagation());
    delayInput.addEventListener('click', (ev) => { ev.stopPropagation(); delayInput.focus(); });

    const delayPlusBtn = document.createElement('button');
    delayPlusBtn.type = 'button';
    delayPlusBtn.textContent = '+50';
    Object.assign(delayPlusBtn.style, {
      padding: '2px 5px',
      borderRadius: '4px',
      border: '1px solid rgba(255,255,255,0.16)',
      background: '#1e293b',
      color: '#e2e8f0',
      fontSize: '9.5px',
      fontWeight: '700',
      cursor: 'pointer'
    });

    delayBox.append(delayLbl, delayMinusBtn, delayInput, delayPlusBtn);
    distToolsRow.append(zeroDistBtn, delayBox);

    // --- Configuração dedicada para /reset auto <str> <agi> <vit> <ene> ---
    const autoResetCfgBox = document.createElement('div');
    Object.assign(autoResetCfgBox.style, {
      display: 'flex',
      flexDirection: 'column',
      gap: '4px',
      padding: '6px',
      borderRadius: '6px',
      background: 'rgba(6, 78, 59, 0.16)',
      border: '1px solid rgba(52, 211, 153, 0.25)'
    });

    const arTopRow = document.createElement('div');
    Object.assign(arTopRow.style, {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      fontSize: '9px',
      fontWeight: '800',
      color: '#6ee7b7'
    });
    const arTitle = document.createElement('span');
    arTitle.textContent = 'AUTO-RESET (1.STR 2.AGI 3.VIT 4.ENE)';
    const arBtns = document.createElement('div');
    arBtns.style.display = 'flex';
    arBtns.style.gap = '4px';

    const arCopyBtn = document.createElement('button');
    arCopyBtn.type = 'button';
    arCopyBtn.textContent = 'Copiar';
    Object.assign(arCopyBtn.style, {
      padding: '2px 6px',
      borderRadius: '4px',
      border: '1px solid rgba(52,211,153,0.35)',
      background: '#064e3b',
      color: '#a7f3d0',
      fontSize: '9px',
      fontWeight: '700',
      cursor: 'pointer'
    });

    const arZeroBtn = document.createElement('button');
    arZeroBtn.type = 'button';
    arZeroBtn.textContent = 'Zerar';
    Object.assign(arZeroBtn.style, {
      padding: '2px 6px',
      borderRadius: '4px',
      border: '1px solid rgba(248,113,113,0.35)',
      background: '#3b1818',
      color: '#fecaca',
      fontSize: '9px',
      fontWeight: '700',
      cursor: 'pointer'
    });
    arBtns.append(arCopyBtn, arZeroBtn);
    arTopRow.append(arTitle, arBtns);

    const makeMiniArInput = (ph, val) => {
      const inp = document.createElement('input');
      inp.type = 'number';
      inp.min = '0';
      inp.max = '65535';
      inp.placeholder = ph;
      inp.value = String(val || 0);
      Object.assign(inp.style, {
        width: '100%',
        boxSizing: 'border-box',
        padding: '3px 4px',
        borderRadius: '4px',
        border: '1px solid rgba(255,255,255,0.2)',
        background: '#090c10',
        color: '#a7f3d0',
        fontSize: '10px',
        fontFamily: 'monospace',
        textAlign: 'center'
      });
      inp.addEventListener('mousedown', (ev) => ev.stopPropagation());
      inp.addEventListener('click', (ev) => { ev.stopPropagation(); inp.focus(); });
      return inp;
    };

    const arInputsRow = document.createElement('div');
    Object.assign(arInputsRow.style, {
      display: 'grid',
      gridTemplateColumns: 'repeat(4, 1fr)',
      gap: '4px'
    });
    const arStrField = { inp: makeMiniArInput('STR', charBuildState.autoResetStr) };
    const arAgiField = { inp: makeMiniArInput('AGI', charBuildState.autoResetAgi) };
    const arVitField = { inp: makeMiniArInput('VIT', charBuildState.autoResetVit) };
    const arEneField = { inp: makeMiniArInput('ENE', charBuildState.autoResetEne) };
    arInputsRow.append(arStrField.inp, arAgiField.inp, arVitField.inp, arEneField.inp);
    autoResetCfgBox.append(arTopRow, arInputsRow);

    const classHintEl = document.createElement('div');
    Object.assign(classHintEl.style, {
      fontSize: '9.5px',
      color: '#94a3b8',
      lineHeight: '1.3'
    });
    classHintEl.textContent = CLASS_STAT_PRESETS[charBuildState.charClass].hint;

    const resetBtnGrid = document.createElement('div');
    Object.assign(resetBtnGrid.style, {
      display: 'grid',
      gridTemplateColumns: '1fr 1.4fr',
      gap: '5px'
    });

    const resetSimpleBtn = document.createElement('button');
    resetSimpleBtn.type = 'button';
    resetSimpleBtn.textContent = '/reset';
    resetSimpleBtn.title = 'Envia /reset no chat';
    Object.assign(resetSimpleBtn.style, {
      padding: '5px 6px',
      borderRadius: '5px',
      border: '1px solid rgba(251, 146, 60, 0.45)',
      background: '#431407',
      color: '#fdba74',
      fontSize: '10px',
      fontWeight: '700',
      cursor: 'pointer'
    });

    const resetAutoBtn = document.createElement('button');
    resetAutoBtn.type = 'button';
    resetAutoBtn.textContent = '/reset auto (1 2 3 4)';
    resetAutoBtn.title = 'Envia /reset auto <str> <agi> <vit> <ene> no chat';
    Object.assign(resetAutoBtn.style, {
      padding: '5px 6px',
      borderRadius: '5px',
      border: '1px solid rgba(52, 211, 153, 0.45)',
      background: '#064e3b',
      color: '#a7f3d0',
      fontSize: '10px',
      fontWeight: '700',
      cursor: 'pointer'
    });

    resetBtnGrid.append(resetSimpleBtn, resetAutoBtn);

    const applyStatsBtn = document.createElement('button');
    applyStatsBtn.type = 'button';
    applyStatsBtn.textContent = 'Distribuir (/str /agi /vit /ene)';
    applyStatsBtn.title = 'Envia /str, /agi, /vit e /ene no chat com os valores preenchidos acima';
    Object.assign(applyStatsBtn.style, {
      padding: '6px 8px',
      borderRadius: '5px',
      border: '1px solid rgba(129, 140, 248, 0.45)',
      background: '#312e81',
      color: '#e0e7ff',
      fontSize: '10px',
      fontWeight: '700',
      cursor: 'pointer'
    });

    buildBox.append(buildTitle, classRow, statsGrid, distToolsRow, autoResetCfgBox, classHintEl, resetBtnGrid, applyStatsBtn);
    charHudEl.append(hudHeader, hudBody, buildBox);
    stage.appendChild(charHudEl);

    const readBuildInputs = () => {
      charBuildState.charClass = classSelect.value in CLASS_STAT_PRESETS ? classSelect.value : 'DW';
      charBuildState.points = Math.max(0, Number(ptsManualInput.value) || 0);
      charBuildState.distStr = Math.max(0, Number(strField.inp.value) || 0);
      charBuildState.distAgi = Math.max(0, Number(agiField.inp.value) || 0);
      charBuildState.distVit = Math.max(0, Number(vitField.inp.value) || 0);
      charBuildState.distEne = Math.max(0, Number(eneField.inp.value) || 0);
      charBuildState.autoResetStr = Math.max(0, Number(arStrField.inp.value) || 0);
      charBuildState.autoResetAgi = Math.max(0, Number(arAgiField.inp.value) || 0);
      charBuildState.autoResetVit = Math.max(0, Number(arVitField.inp.value) || 0);
      charBuildState.autoResetEne = Math.max(0, Number(arEneField.inp.value) || 0);
      charBuildState.statCmdDelayMs = Math.max(200, Math.min(4000, Number(delayInput.value) || 750));
      return charBuildState;
    };

    syncCharHudBuildFields = () => {
      if (classSelect.value !== charBuildState.charClass && !charBuildState.classLockedByUser) {
        classSelect.value = charBuildState.charClass;
      }
      if (document.activeElement !== ptsManualInput) {
        ptsManualInput.value = String(charBuildState.points || 0);
      }
      if (document.activeElement !== strField.inp) strField.inp.value = String(charBuildState.distStr || 0);
      if (document.activeElement !== agiField.inp) agiField.inp.value = String(charBuildState.distAgi || 0);
      if (document.activeElement !== vitField.inp) vitField.inp.value = String(charBuildState.distVit || 0);
      if (document.activeElement !== eneField.inp) eneField.inp.value = String(charBuildState.distEne || 0);
      if (document.activeElement !== arStrField.inp) arStrField.inp.value = String(charBuildState.autoResetStr || 0);
      if (document.activeElement !== arAgiField.inp) arAgiField.inp.value = String(charBuildState.autoResetAgi || 0);
      if (document.activeElement !== arVitField.inp) arVitField.inp.value = String(charBuildState.autoResetVit || 0);
      if (document.activeElement !== arEneField.inp) arEneField.inp.value = String(charBuildState.autoResetEne || 0);
      if (document.activeElement !== delayInput) delayInput.value = String(charBuildState.statCmdDelayMs || 750);
      renderBlankWindowState();
    };

    const getWeightsByClassAndResets = (clsKey, resetsCount) => {
      const preset = CLASS_STAT_PRESETS[clsKey] || CLASS_STAT_PRESETS.DW;
      const r = Number(resetsCount) || 0;
      if (r >= 60) return { tier: 'Alto Rst (60+)', weights: preset.highRst, preset };
      if (r >= 15) return { tier: 'Médio Rst (15-59)', weights: preset.midRst, preset };
      return { tier: 'Iniciante Rst (0-14)', weights: preset.lowRst, preset };
    };

    const suggestSmartDistribution = () => {
      const st = readBuildInputs();
      const rstNum = Number(st.resets) || 0;
      const { tier, weights: w, preset } = getWeightsByClassAndResets(st.charClass, rstNum);

      const availablePts = Math.max(0, Number(st.points) || 0);
      const targetPool = availablePts > 0 ? availablePts : Math.max(350, (rstNum + 1) * 350);

      const s = Math.floor(targetPool * w.str);
      const a = Math.floor(targetPool * w.agi);
      const v = Math.floor(targetPool * w.vit);
      const e = Math.max(0, targetPool - (s + a + v));

      charBuildState.distStr = s;
      charBuildState.distAgi = a;
      charBuildState.distVit = v;
      charBuildState.distEne = e;
      syncCharHudBuildFields();
      touchLocalMeta('smart_dist_suggest');

      const sourceTxt = availablePts > 0 ? `${availablePts} pts disp.` : `projeção p/ ${rstNum + 1} rst (${targetPool} pts)`;
      classHintEl.textContent = `${preset.label} [${tier}] • ${sourceTxt}: STR ${s} | AGI ${a} | VIT ${v} | ENE ${e}`;
      renderBlankWindowState();
    };

    // --- Janela Blank Auxiliar do CHAR HUD ---
    const stopBlankWatcher = () => {
      if (blankWatchTimerId) {
        clearInterval(blankWatchTimerId);
        blankWatchTimerId = null;
      }
    };

    const closeBlankWindowAndReturnToGame = (returnToGameHud = true) => {
      stopBlankWatcher();
      charHudInBlank = false;
      if (blankPopupWin && !blankPopupWin.closed) {
        try { blankPopupWin.close(); } catch (e) {}
      }
      blankPopupWin = null;
      if (returnToGameHud && charHudOpen) {
        charHudEl.style.display = 'flex';
        refreshCharHud();
      }
      syncUi();
    };

    renderBlankWindowState = () => {
      if (!charHudInBlank || !blankPopupWin || blankPopupWin.closed) return;
      try {
        const docB = blankPopupWin.document;
        const info = getCharacterInfo();
        const rstText = info.resets === null ? '-' : `${info.resets}${info.resetsEstimated ? '~' : ''}`;
        const setTxt = (id, t) => {
          const el = docB.getElementById(id);
          if (el) el.textContent = t;
        };
        setTxt('bChar', `${info.char || '(não logado)'}`);
        setTxt('bLvlRst', `Lvl ${info.level ?? '-'} | Rst ${rstText}`);
        setTxt('bPts', `${info.points ?? 0} pts`);
        setTxt('bStats', `S:${info.str ?? '-'} A:${info.agi ?? '-'} V:${info.vit ?? '-'} E:${info.ene ?? '-'}`);
        setTxt('bAuto', `Auto-Space: ${spaceOn ? 'ON' : 'OFF'} | MuAuto: ${muAutoOn ? 'ON' : 'OFF'}`);
      } catch (e) {}
    };

    const openCharHudInBlankWindow = () => {
      if (blankPopupWin && !blankPopupWin.closed) {
        try { blankPopupWin.focus(); } catch (e) {}
        charHudInBlank = true;
        charHudEl.style.display = 'none';
        renderBlankWindowState();
        return;
      }

      const w = window.open('about:blank', 'k7_wams_blank_hud', 'width=360,height=420,left=1180,top=20,resizable=yes,scrollbars=yes');
      if (!w) {
        charHudInBlank = false;
        charHudEl.style.display = 'flex';
        classHintEl.textContent = 'Pop-up bloqueado pelo navegador: mantendo HUD na tela do jogo.';
        return;
      }

      blankPopupWin = w;
      charHudInBlank = true;
      charHudEl.style.display = 'none';

      w.document.open();
      w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>7WAMS — CHAR & RESET</title><style>
        body{margin:0;padding:12px;background:#0d1117;color:#e6edf3;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:11.5px;}
        .top{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid rgba(255,255,255,.12);padding-bottom:6px;margin-bottom:8px;font-weight:800;color:#38bdf8;font-size:11px;}
        .row{display:flex;justify-content:space-between;gap:8px;padding:2px 0;font-family:monospace;font-size:11px;}
        .k{color:#7dd3fc;}
        .grid4{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;margin:8px 0;}
        input{width:100%;box-sizing:border-box;padding:5px;border-radius:4px;border:1px solid rgba(255,255,255,.2);background:#090c10;color:#e6edf3;font-family:monospace;text-align:center;}
        .btns{display:grid;grid-template-columns:1fr 1fr;gap:5px;margin-top:6px;}
        button{padding:6px;border-radius:5px;border:1px solid rgba(255,255,255,.18);background:#21262d;color:#e6edf3;font-weight:700;font-size:10.5px;cursor:pointer;}
        .btn-green{background:#064e3b;color:#a7f3d0;border-color:rgba(52,211,153,.45);}
        .btn-orange{background:#431407;color:#fdba74;border-color:rgba(251,146,60,.45);}
        .btn-blue{background:#0c4a6e;color:#bae6fd;border-color:rgba(56,189,248,.45);}
        .btn-indigo{grid-column:1/-1;background:#312e81;color:#e0e7ff;border-color:rgba(129,140,248,.45);}
      </style></head><body>
        <div class="top">
          <span>7WAMS BLANK HUD</span>
          <div>
            <button id="bReturnGame" title="Voltar para a tela do jogo">Na Tela</button>
            <button id="bMinHint" title="Envia foco de volta para o jogo">Foco Jogo</button>
          </div>
        </div>
        <div class="row"><span class="k">Char:</span><span id="bChar">-</span></div>
        <div class="row"><span class="k">Lvl/Rst:</span><span id="bLvlRst">-</span></div>
        <div class="row"><span class="k">Pts Disp:</span><span id="bPts">0 pts</span></div>
        <div class="row"><span class="k">Stats:</span><span id="bStats">-</span></div>
        <div class="row"><span class="k">Status:</span><span id="bAuto">-</span></div>
        <div class="grid4">
          <input id="inS" type="number" placeholder="STR" value="${charBuildState.distStr}">
          <input id="inA" type="number" placeholder="AGI" value="${charBuildState.distAgi}">
          <input id="inV" type="number" placeholder="VIT" value="${charBuildState.distVit}">
          <input id="inE" type="number" placeholder="ENE" value="${charBuildState.distEne}">
        </div>
        <div class="btns">
          <button id="bInfo" class="btn-blue">/info</button>
          <button id="bSuggest" class="btn-blue">Sugerir</button>
          <button id="bReset" class="btn-orange">/reset</button>
          <button id="bResetAuto" class="btn-green">/reset auto</button>
          <button id="bDist" class="btn-indigo">Distribuir (/str /agi /vit /ene)</button>
        </div>
      </body></html>`);
      w.document.close();

      const syncFromBlankInputs = () => {
        charBuildState.distStr = Math.max(0, Number(w.document.getElementById('inS')?.value) || 0);
        charBuildState.distAgi = Math.max(0, Number(w.document.getElementById('inA')?.value) || 0);
        charBuildState.distVit = Math.max(0, Number(w.document.getElementById('inV')?.value) || 0);
        charBuildState.distEne = Math.max(0, Number(w.document.getElementById('inE')?.value) || 0);
        syncCharHudBuildFields();
      };

      w.document.getElementById('bReturnGame')?.addEventListener('click', () => {
        closeBlankWindowAndReturnToGame(true);
      });
      w.document.getElementById('bMinHint')?.addEventListener('click', () => {
        try { w.blur(); window.focus(); } catch (e) {}
      });
      w.document.getElementById('bInfo')?.addEventListener('click', () => {
        sendChatMessage('/info');
        try { window.focus(); } catch (e) {}
      });
      w.document.getElementById('bSuggest')?.addEventListener('click', () => {
        suggestSmartDistribution();
        const sEl = w.document.getElementById('inS');
        const aEl = w.document.getElementById('inA');
        const vEl = w.document.getElementById('inV');
        const eEl = w.document.getElementById('inE');
        if (sEl) sEl.value = String(charBuildState.distStr);
        if (aEl) aEl.value = String(charBuildState.distAgi);
        if (vEl) vEl.value = String(charBuildState.distVit);
        if (eEl) eEl.value = String(charBuildState.distEne);
      });
      w.document.getElementById('bReset')?.addEventListener('click', () => {
        sendChatMessage('/reset');
        try { window.focus(); } catch (e) {}
      });
      w.document.getElementById('bResetAuto')?.addEventListener('click', () => {
        syncFromBlankInputs();
        const cmd = `/reset auto ${charBuildState.autoResetStr} ${charBuildState.autoResetAgi} ${charBuildState.autoResetVit} ${charBuildState.autoResetEne}`;
        if (typeof chatInput !== 'undefined' && chatInput) chatInput.value = cmd;
        sendChatMessage(cmd);
        try { window.focus(); } catch (e) {}
      });
      w.document.getElementById('bDist')?.addEventListener('click', () => {
        syncFromBlankInputs();
        applyStatsBtn.click();
        try { window.focus(); } catch (e) {}
      });

      w.addEventListener('beforeunload', () => {
        closeBlankWindowAndReturnToGame(true);
      });

      renderBlankWindowState();
      stopBlankWatcher();
      blankWatchTimerId = setInterval(() => {
        if (!blankPopupWin || blankPopupWin.closed) {
          closeBlankWindowAndReturnToGame(true);
          return;
        }
        renderBlankWindowState();
      }, 900);
    };

    // --- Janela Blank Auxiliar do MENU COMPLETO ---
    const stopMainMenuBlankWatcher = () => {
      if (mainMenuBlankWatchTimerId) {
        clearInterval(mainMenuBlankWatchTimerId);
        mainMenuBlankWatchTimerId = null;
      }
    };

    const closeMainMenuBlankWindow = () => {
      stopMainMenuBlankWatcher();
      mainMenuInBlank = false;
      if (mainMenuBlankWin && !mainMenuBlankWin.closed) {
        try { mainMenuBlankWin.close(); } catch (e) {}
      }
      mainMenuBlankWin = null;
      if (root) {
        root.style.display = 'flex';
      }
      syncUi();
    };

    renderMainMenuBlankState = () => {
      if (!mainMenuInBlank || !mainMenuBlankWin || mainMenuBlankWin.closed) return;
      try {
        const docM = mainMenuBlankWin.document;
        const bothOn = muAutoOn && spaceOn;
        const setTxt = (id, t) => {
          const el = docM.getElementById(id);
          if (el) el.textContent = t;
        };
        setTxt('mBothBtn', bothOn ? 'TUDO: ON' : 'TUDO: OFF');
        setTxt('mAutoBtn', muAutoOn ? 'MuAuto: ON' : 'MuAuto: OFF');
        setTxt('mSpaceBtn', spaceOn ? `Auto-Space: ON (${spaceProfile})` : 'Auto-Space: OFF');
        setTxt('mStrictBtn', strictFilterMode ? 'Modo: ESTRITO' : 'Modo: LIVRE');
        setTxt('mDropStatus', dropStatusEl ? dropStatusEl.textContent : 'Drop alvo: -');
        setTxt('mLivePtr', liveLabelEl ? liveLabelEl.textContent : 'PTR: --,--');
        setTxt('mStatsLine', `SP:${spaceCount} AU:${muAutoCount} EX:${extraCallCount} | ${localMeta.lastUpdate}`);

        const selEl = docM.getElementById('mProfileSel');
        if (selEl && selEl.value !== spaceProfile) selEl.value = spaceProfile;
        const distEl = docM.getElementById('mDistInp');
        if (distEl && docM.activeElement !== distEl) distEl.value = String(maxCollectDistance);
        const ppsEl = docM.getElementById('mPpsInp');
        if (ppsEl && docM.activeElement !== ppsEl) ppsEl.value = String(maxSafeSpacePps);
        const intEl = docM.getElementById('mIntInp');
        if (intEl && docM.activeElement !== intEl) intEl.value = String(CONFIG.spaceIntervalMs);
        const xEl = docM.getElementById('mXInp');
        if (xEl && docM.activeElement !== xEl) xEl.value = String(fixedX);
        const yEl = docM.getElementById('mYInp');
        if (yEl && docM.activeElement !== yEl) yEl.value = String(fixedY);
        const lootPre = docM.getElementById('mLootLog');
        if (lootPre && lootLogEl) lootPre.textContent = lootLogEl.textContent;
        const gapPre = docM.getElementById('mGapReport');
        if (gapPre && gapReportEl) gapPre.textContent = gapReportEl.textContent;
      } catch (e) {}
    };

    const openMainMenuInBlankWindow = () => {
      if (mainMenuBlankWin && !mainMenuBlankWin.closed) {
        try { mainMenuBlankWin.focus(); } catch (e) {}
        mainMenuInBlank = true;
        root.style.display = 'none';
        renderMainMenuBlankState();
        return;
      }

      const w = window.open('about:blank', 'k7_wams_blank_menu', 'width=440,height=780,left=1120,top=20,resizable=yes,scrollbars=yes');
      if (!w) {
        mainMenuInBlank = false;
        root.style.display = 'flex';
        return;
      }

      mainMenuBlankWin = w;
      mainMenuInBlank = true;
      root.style.display = 'none';

      const profileOptionsHtml = Object.entries(SPACE_PROFILES)
        .map(([key, cfg]) => `<option value="${key}" ${key === spaceProfile ? 'selected' : ''}>${cfg.label}</option>`)
        .join('');

      w.document.open();
      w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>7WAMS v2.1 — MENU COMPLETO</title><style>
        body{margin:0;padding:12px;background:#161b22;color:#e6edf3;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:11.5px;display:flex;flex-direction:column;gap:8px;}
        .top{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid rgba(255,255,255,.12);padding-bottom:6px;font-weight:800;color:#8b949e;font-size:11px;}
        .top strong{color:#e6edf3;}
        button{padding:6px 8px;border-radius:6px;border:1px solid rgba(255,255,255,.16);background:#21262d;color:#e6edf3;font-weight:700;font-size:10.5px;cursor:pointer;}
        button:hover{filter:brightness(1.12);}
        .act{width:100%;text-align:left;padding:8px 10px;font-size:12px;}
        .row3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:5px;}
        .row2{display:grid;grid-template-columns:1fr 1fr;gap:5px;}
        .row4{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;}
        .field{display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:11px;color:#8b949e;}
        select,input{padding:4px 6px;border-radius:5px;border:1px solid rgba(255,255,255,.2);background:#0d1117;color:#e6edf3;font-size:11px;}
        select{flex:1;}
        input[type="number"],input[type="text"]{width:84px;text-align:right;font-family:monospace;}
        .box{padding:8px;border-radius:8px;background:#0d1117;border:1px solid rgba(255,255,255,.1);display:flex;flex-direction:column;gap:6px;}
        .sec{font-size:9.5px;font-weight:800;color:#7dd3fc;letter-spacing:.6px;margin-top:2px;}
        .chatbox{display:flex;gap:5px;}
        .chatbox input{flex:1;text-align:left;}
        .status{font-family:monospace;font-size:10px;color:#7dd3fc;background:#083344;padding:5px 7px;border-radius:5px;}
        pre{margin:0;padding:6px;max-height:130px;overflow-y:auto;border-radius:5px;background:#090c10;border:1px solid rgba(255,255,255,.1);color:#cbd5e1;font-size:9.5px;line-height:1.35;white-space:pre-wrap;word-break:break-word;font-family:monospace;}
        .foot{font-family:monospace;font-size:10px;color:#8b949e;text-align:center;}
      </style></head><body>
        <div class="top">
          <strong>7WAMS v2.1 — MENU COMPLETO</strong>
          <div style="display:flex;gap:4px;">
            <button id="mReturnGame" style="background:#312e81;color:#e0e7ff;">Na Tela</button>
            <button id="mFocusGame" style="background:#083344;color:#67e8f9;">Foco Jogo</button>
            <button id="mCharBtn" style="background:#134e4a;color:#5eead4;">CHAR</button>
            <button id="mGuideBtn" style="background:#1e3a8a;color:#93c5fd;">GUIA</button>
          </div>
        </div>

        <button id="mBothBtn" class="act" style="background:#0e7490;">TUDO: OFF</button>
        <div class="row2">
          <button id="mAutoBtn" class="act">MuAuto: OFF</button>
          <button id="mSpaceBtn" class="act">Auto-Space: OFF</button>
        </div>

        <div class="row3">
          <button id="mPulseBtn" style="background:#064e3b;color:#a7f3d0;">1x Space</button>
          <button id="mBlockBtn" style="background:#451a03;color:#fdba74;">Bloq Type</button>
          <button id="mStrictBtn">${strictFilterMode ? 'Modo: ESTRITO' : 'Modo: LIVRE'}</button>
        </div>

        <div class="field"><span>Filtro Space:</span><select id="mProfileSel">${profileOptionsHtml}</select></div>
        <div class="field"><span>Types Custom (CSV):</span><input id="mCustomInp" type="text" value="${customTypesCsv}" style="width:140px;text-align:left;"></div>
        <div class="field"><span>Distância Máx (tiles):</span><input id="mDistInp" type="number" min="1" max="60" value="${maxCollectDistance}"></div>
        <div class="field"><span>Teto Space PPS:</span><input id="mPpsInp" type="number" min="0" max="100" value="${maxSafeSpacePps}"></div>
        <div class="field"><span>Intervalo Space (ms):</span><input id="mIntInp" type="number" min="30" max="5000" value="${CONFIG.spaceIntervalMs}"></div>
        <div id="mDropStatus" class="status">Drop alvo: aguardando 0x20...</div>

        <div class="box">
          <div class="sec">PONTEIRO & COORDENADAS</div>
          <div class="row2">
            <button id="mPtrBtn">Ponteiro: OFF</button>
            <button id="mGrabBtn" style="background:#431407;color:#fdba74;">PEGAR (<span id="mLivePtr">PTR: --,--</span>)</button>
          </div>
          <div class="row2">
            <div class="field"><span>X:</span><input id="mXInp" type="number" value="${fixedX}"></div>
            <div class="field"><span>Y:</span><input id="mYInp" type="number" value="${fixedY}"></div>
          </div>
        </div>

        <div class="box">
          <div class="sec">1. ENTRADA & MIRA (WASM)</div>
          <div class="row2">
            <button data-wasm="_mu_lbutton" data-args="1">L-Down</button>
            <button data-wasm="_mu_lbutton" data-args="0">L-Up</button>
            <button data-wasm="_mu_rbutton" data-args="1">R-Down</button>
            <button data-wasm="_mu_rbutton" data-args="0">R-Up</button>
            <button id="mCur640Btn">Cur 640x480</button>
            <button id="mStickBtn">Stick (0,0)</button>
          </div>
          <div class="row4">
            <input id="mSx" type="number" value="0" style="width:100%;text-align:center;">
            <input id="mSy" type="number" value="0" style="width:100%;text-align:center;">
            <input id="mVk" type="number" value="32" style="width:100%;text-align:center;">
            <button id="mKeyBtn">Key</button>
          </div>

          <div class="sec">2. AUTO, CENA, MUNDO & HUD</div>
          <div class="row2">
            <button data-wasm="_mu_auto_attack" data-args="1">AutoAtk 1</button>
            <button data-wasm="_mu_auto_attack" data-args="0">AutoAtk 0</button>
            <button data-wasm="_mu_auto_attack_get" data-args="">AutoGet</button>
            <button data-wasm="_mu_scene_flag" data-args="">SceneFlag</button>
            <button data-wasm="_mu_enter_world" data-args="1">EnterWorld</button>
            <button data-wasm="_mu_minimap_toggle" data-args="">Minimap</button>
            <button data-wasm="_mu_mesh_flush" data-args="">MeshFlush</button>
            <button id="mCharBuildBtn">Char & Build</button>
          </div>

          <div class="sec">3. SERVIDOR & CHAT (↑/↓ MACRO & ENTER)</div>
          <div class="row3">
            <input id="mSrvIdx" type="number" value="0" style="width:100%;text-align:center;">
            <button id="mPickSrvBtn">PickSrv</button>
            <button data-wasm="_mu_list_servers" data-args="">ListSrv</button>
          </div>
          <div class="chatbox">
            <input id="mChatInp" type="text" value="/info" placeholder="comando (↑/↓, Enter)">
            <button id="mChatBtn" style="background:#0e7490;">Chat</button>
          </div>

          <div class="sec">4. REDE, VISIBILIDADE & LOOP</div>
          <div class="row2">
            <button data-wasm="_mu_net_drop" data-args="" style="background:#3b1818;">NetDrop</button>
            <button data-wasm="_mu_page_show" data-args="">PageShow</button>
            <button data-wasm="_mu_audible" data-args="1">Audible 1</button>
            <button data-wasm="_mu_audible" data-args="0">Audible 0</button>
            <button data-wasm="_mu_page_hidden" data-args="1">Hidden 1</button>
            <button data-wasm="_mu_page_hidden" data-args="0">Hidden 0</button>
            <button id="mLoopPauseBtn">LoopPause</button>
            <button id="mLoopResumeBtn">LoopResume</button>
          </div>

          <div class="sec">5. TESTES ANTI-HACK & POSTMESSAGE</div>
          <div class="row2">
            <button id="mAutoClickBtn">AutoClick: OFF</button>
            <button id="mClockBtn">Clock: 1x</button>
            <button id="mResetHwidBtn" style="background:#3b1818;">Reset HWID</button>
            <button id="mCredTestBtn">Cred Test</button>
            <button id="mMsgAuto1Btn">Msg mu-auto:1</button>
            <button id="mMsgAuto0Btn">Msg mu-auto:0</button>
          </div>

          <div class="sec">6. LOG DE ITENS COLETADOS</div>
          <div class="row2">
            <button id="mCopyLootBtn" style="background:#0f766e;">Copiar Log</button>
            <button id="mClearLootBtn" style="background:#3b1818;">Limpar Log</button>
          </div>
          <pre id="mLootLog">Nenhum item/coleta registrado ainda.</pre>

          <div class="sec">7. OBSERVADOR DE DROPS & LACUNAS</div>
          <button id="mInspectBtn" style="background:#1e3a5f;">Atualizar Diagnóstico & Drops</button>
          <pre id="mGapReport">Clique em "Atualizar Diagnóstico & Drops" para auditar.</pre>
        </div>

        <div class="row3">
          <button id="mLogBtn">LOG:OFF</button>
          <button id="mClrBtn">CLR</button>
          <button id="mReloadBtn">RELOAD</button>
        </div>
        <div id="mStatsLine" class="foot">SP:0 AU:0 EX:0</div>
      </body></html>`);
      w.document.close();

      w.document.getElementById('mReturnGame')?.addEventListener('click', () => closeMainMenuBlankWindow());
      w.document.getElementById('mFocusGame')?.addEventListener('click', () => { try { w.blur(); window.focus(); } catch (e) {} });
      w.document.getElementById('mCharBtn')?.addEventListener('click', () => setCharHudOpen(!charHudOpen));
      w.document.getElementById('mCharBuildBtn')?.addEventListener('click', () => setCharHudOpen(true));
      w.document.getElementById('mGuideBtn')?.addEventListener('click', () => setGuideModalOpen(!guideModalOpen));
      w.document.getElementById('mBothBtn')?.addEventListener('click', () => { setBoth(!(muAutoOn && spaceOn)); renderMainMenuBlankState(); });
      w.document.getElementById('mAutoBtn')?.addEventListener('click', () => { setMuAuto(!muAutoOn); renderMainMenuBlankState(); });
      w.document.getElementById('mSpaceBtn')?.addEventListener('click', () => { setAutoSpace(!spaceOn); renderMainMenuBlankState(); });
      w.document.getElementById('mPulseBtn')?.addEventListener('click', () => { emitSingleSpaceKey(CONFIG.spaceHoldMs, true); renderMainMenuBlankState(); });
      w.document.getElementById('mBlockBtn')?.addEventListener('click', () => {
        if (lastDropSeen && typeof lastDropSeen.type === 'number') {
          blockedDropTypes.add(lastDropSeen.type);
          touchLocalMeta('block_type');
          syncStatsUi();
          renderMainMenuBlankState();
        }
      });
      w.document.getElementById('mStrictBtn')?.addEventListener('click', () => {
        strictFilterMode = !strictFilterMode;
        touchLocalMeta('strict_mode');
        syncUi();
        renderMainMenuBlankState();
      });
      w.document.getElementById('mProfileSel')?.addEventListener('change', (ev) => { applySpaceProfile(ev.target.value); renderMainMenuBlankState(); });
      w.document.getElementById('mCustomInp')?.addEventListener('change', (ev) => {
        customTypesCsv = String(ev.target.value || '463').trim();
        customTypesInput.value = customTypesCsv;
        touchLocalMeta('custom_types');
      });
      w.document.getElementById('mDistInp')?.addEventListener('change', (ev) => {
        maxCollectDistance = Math.max(1, Math.min(60, Number(ev.target.value) || 12));
        distInput.value = String(maxCollectDistance);
        touchLocalMeta('max_distance');
        syncUi();
      });
      w.document.getElementById('mPpsInp')?.addEventListener('change', (ev) => {
        maxSafeSpacePps = Math.max(0, Math.min(100, Number(ev.target.value) || 0));
        ppsGuardInput.value = String(maxSafeSpacePps);
        touchLocalMeta('max_pps');
        syncUi();
      });
      w.document.getElementById('mIntInp')?.addEventListener('change', (ev) => {
        const val = Math.max(30, Number(ev.target.value) || 180);
        CONFIG.spaceIntervalMs = val;
        intervalInput.value = String(val);
        touchLocalMeta('interval_change');
        if (spaceOn) setAutoSpace(true);
      });

      w.document.getElementById('mPtrBtn')?.addEventListener('click', () => { cyclePointerMode(); renderMainMenuBlankState(); });
      w.document.getElementById('mGrabBtn')?.addEventListener('click', () => { grabCurrentPointer(); renderMainMenuBlankState(); });
      w.document.getElementById('mXInp')?.addEventListener('change', (ev) => { xInput.value = ev.target.value; onCoordChange(); });
      w.document.getElementById('mYInp')?.addEventListener('change', (ev) => { yInput.value = ev.target.value; onCoordChange(); });

      w.document.querySelectorAll('button[data-wasm]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const fn = btn.getAttribute('data-wasm');
          const rawArgs = btn.getAttribute('data-args');
          const args = rawArgs === '' ? [] : rawArgs.split(',').map((n) => Number(n));
          callWasmFn(fn, ...args);
        });
      });

      w.document.getElementById('mCur640Btn')?.addEventListener('click', () => {
        const { gx, gy } = toGame640x480(fixedX, fixedY);
        callWasmFn('_mu_cursor', gx | 0, gy | 0);
      });
      w.document.getElementById('mStickBtn')?.addEventListener('click', () => {
        const sx = Number(w.document.getElementById('mSx')?.value) || 0;
        const sy = Number(w.document.getElementById('mSy')?.value) || 0;
        callWasmFn('_mu_stick', sx | 0, sy | 0);
      });
      w.document.getElementById('mKeyBtn')?.addEventListener('click', () => {
        const vk = Number(w.document.getElementById('mVk')?.value) || 32;
        callWasmFn('_mu_key', 1, vk | 0, vk | 0);
        setTimeout(() => callWasmFn('_mu_key', 0, vk | 0, 0), CONFIG.spaceHoldMs);
      });
      w.document.getElementById('mPickSrvBtn')?.addEventListener('click', () => {
        const idx = Number(w.document.getElementById('mSrvIdx')?.value) || 0;
        callWasmFn('_mu_pick_server', idx | 0);
      });

      const mChatInp = w.document.getElementById('mChatInp');
      const doSendBlankChat = () => {
        if (!mChatInp) return;
        sendChatMessage(mChatInp.value);
        renderMainMenuBlankState();
      };
      w.document.getElementById('mChatBtn')?.addEventListener('click', doSendBlankChat);
      mChatInp?.addEventListener('keydown', (ev) => {
        if (ev.key === 'ArrowUp') {
          ev.preventDefault();
          if (!chatHistory.length) return;
          chatHistoryIndex = Math.max(0, chatHistoryIndex - 1);
          mChatInp.value = chatHistory[chatHistoryIndex] || '';
        } else if (ev.key === 'ArrowDown') {
          ev.preventDefault();
          if (!chatHistory.length) return;
          chatHistoryIndex = Math.min(chatHistory.length, chatHistoryIndex + 1);
          mChatInp.value = chatHistoryIndex < chatHistory.length ? (chatHistory[chatHistoryIndex] || '') : '';
        } else if (ev.key === 'Enter') {
          ev.preventDefault();
          doSendBlankChat();
        }
      });

      w.document.getElementById('mLoopPauseBtn')?.addEventListener('click', () => loopPauseBtn.click());
      w.document.getElementById('mLoopResumeBtn')?.addEventListener('click', () => loopResumeBtn.click());
      w.document.getElementById('mAutoClickBtn')?.addEventListener('click', () => { autoClickBtn.click(); renderMainMenuBlankState(); });
      w.document.getElementById('mClockBtn')?.addEventListener('click', () => { clockBtn.click(); renderMainMenuBlankState(); });
      w.document.getElementById('mResetHwidBtn')?.addEventListener('click', () => resetHwidBtn.click());
      w.document.getElementById('mCredTestBtn')?.addEventListener('click', () => credTestBtn.click());
      w.document.getElementById('mMsgAuto1Btn')?.addEventListener('click', () => postToGame({ type: 'mu-auto', on: 1 }));
      w.document.getElementById('mMsgAuto0Btn')?.addEventListener('click', () => postToGame({ type: 'mu-auto', on: 0 }));
      w.document.getElementById('mCopyLootBtn')?.addEventListener('click', () => copyLootBtn.click());
      w.document.getElementById('mClearLootBtn')?.addEventListener('click', () => clearLootBtn.click());
      w.document.getElementById('mInspectBtn')?.addEventListener('click', () => inspectGapsAndState());
      w.document.getElementById('mLogBtn')?.addEventListener('click', () => { logEnabled = !logEnabled; syncStatsUi(); });
      w.document.getElementById('mClrBtn')?.addEventListener('click', () => resetBtn.click());
      w.document.getElementById('mReloadBtn')?.addEventListener('click', () => {
        closeMainMenuBlankWindow();
        reloadMenu({ keepState: true });
      });

      w.addEventListener('beforeunload', () => closeMainMenuBlankWindow());

      renderCollectedLog();
      inspectGapsAndState();
      renderMainMenuBlankState();
      stopMainMenuBlankWatcher();
      mainMenuBlankWatchTimerId = setInterval(() => {
        if (!mainMenuBlankWin || mainMenuBlankWin.closed) {
          closeMainMenuBlankWindow();
          return;
        }
        renderMainMenuBlankState();
      }, 900);
    };

    classSelect.addEventListener('change', (e) => {
      e.stopPropagation();
      charBuildState.classLockedByUser = true;
      readBuildInputs();
      suggestSmartDistribution();
    });

    ptsManualInput.addEventListener('change', () => {
      readBuildInputs();
      refreshCharHud();
    });

    [strField.inp, agiField.inp, vitField.inp, eneField.inp, arStrField.inp, arAgiField.inp, arVitField.inp, arEneField.inp].forEach((inp) => {
      inp.addEventListener('change', () => {
        readBuildInputs();
        renderBlankWindowState();
      });
    });

    delayInput.addEventListener('change', () => {
      readBuildInputs();
      syncCharHudBuildFields();
    });

    delayMinusBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      delayInput.value = String(Math.max(200, (Number(delayInput.value) || 750) - 50));
      delayInput.dispatchEvent(new Event('change'));
    });

    delayPlusBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      delayInput.value = String(Math.min(4000, (Number(delayInput.value) || 750) + 50));
      delayInput.dispatchEvent(new Event('change'));
    });

    zeroDistBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      charBuildState.distStr = 0;
      charBuildState.distAgi = 0;
      charBuildState.distVit = 0;
      charBuildState.distEne = 0;
      syncCharHudBuildFields();
      classHintEl.textContent = 'Campos de distribuição zerados.';
    });

    arZeroBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      charBuildState.autoResetStr = 0;
      charBuildState.autoResetAgi = 0;
      charBuildState.autoResetVit = 0;
      charBuildState.autoResetEne = 0;
      syncCharHudBuildFields();
    });

    arCopyBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      readBuildInputs();
      charBuildState.autoResetStr = charBuildState.distStr;
      charBuildState.autoResetAgi = charBuildState.distAgi;
      charBuildState.autoResetVit = charBuildState.distVit;
      charBuildState.autoResetEne = charBuildState.distEne;
      syncCharHudBuildFields();
    });

    suggestBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      suggestSmartDistribution();
    });

    hudModeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (charHudInBlank) {
        closeBlankWindowAndReturnToGame(true);
      } else {
        openCharHudInBlankWindow();
      }
    });

    hudInfoCmdBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      sendChatMessage('/info');
    });

    resetSimpleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      sendChatMessage('/reset');
      touchLocalMeta('cmd_reset');
    });

    resetAutoBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const st = readBuildInputs();
      const cmd = `/reset auto ${st.autoResetStr} ${st.autoResetAgi} ${st.autoResetVit} ${st.autoResetEne}`;
      if (typeof chatInput !== 'undefined' && chatInput) {
        chatInput.value = cmd;
      }
      sendChatMessage(cmd);
      touchLocalMeta('cmd_reset_auto');
    });

    applyStatsBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const st = readBuildInputs();
      const cmds = [];
      if (st.distStr > 0) cmds.push(`/str ${st.distStr}`);
      if (st.distAgi > 0) cmds.push(`/agi ${st.distAgi}`);
      if (st.distVit > 0) cmds.push(`/vit ${st.distVit}`);
      if (st.distEne > 0) cmds.push(`/ene ${st.distEne}`);

      if (!cmds.length) {
        classHintEl.textContent = 'Preencha ao menos 1 atributo acima de 0 para distribuir.';
        return;
      }

      sendChatSequence(cmds, st.statCmdDelayMs);
      const spent = st.distStr + st.distAgi + st.distVit + st.distEne;
      if (charBuildState.points >= spent) {
        charBuildState.points -= spent;
        ptsManualInput.value = String(charBuildState.points);
      }
      touchLocalMeta('apply_stats_cmds');
      classHintEl.textContent = `Enviando (${st.statCmdDelayMs}ms): ${cmds.join(' -> ')}`;
    });

    const refreshCharHud = () => {
      if (!charHudOpen) return;
      const info = getCharacterInfo();
      const rstText = info.resets === null ? '-' : `${info.resets}${info.resetsEstimated ? ' (est.)' : ''}`;
      hudCharVal.textContent = `${info.char || '(não logado)'}${info.account ? ` (${info.account})` : ''}`;
      hudLvlRstVal.textContent = `Lvl: ${info.level ?? '-'} | Resets: ${rstText}`;
      hudPtsVal.textContent = `${info.points ?? 0} pts`;
      hudStatsVal.textContent = `S:${info.str ?? '-'} A:${info.agi ?? '-'} V:${info.vit ?? '-'} E:${info.ene ?? '-'}`;
      hudMapVal.textContent = `Map:${info.map || '-'} | Scene:${info.scene || '-'}`;
      hudDropVal.textContent = lastMatchedDropInfo;
      hudAutoVal.textContent = `UI=${muAutoOn ? 'ON' : 'OFF'} | WASM=${info.autoWasm ?? '-'}`;
      hudNetVal.textContent = `TX:${info.tx} RX:${info.rx} (${info.pps} pps) | ${info.clockScale}x`;
      syncCharHudBuildFields();
    };

    const setCharHudOpen = (open) => {
      charHudOpen = !!open;
      if (charHudTimerId) {
        clearInterval(charHudTimerId);
        charHudTimerId = null;
      }
      if (!charHudOpen) {
        charHudEl.style.display = 'none';
        if (blankPopupWin && !blankPopupWin.closed) {
          closeBlankWindowAndReturnToGame(false);
        }
        syncUi();
        return;
      }

      inferClassAndResetsFromStats();
      syncCharHudBuildFields();
      refreshCharHud();
      if (charHudInBlank && blankPopupWin && !blankPopupWin.closed) {
        charHudEl.style.display = 'none';
        renderBlankWindowState();
      } else {
        charHudInBlank = false;
        charHudEl.style.display = 'flex';
      }
      charHudTimerId = setInterval(refreshCharHud, CONFIG.charHudRefreshMs);
      syncUi();
    };

    hudCloseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setCharHudOpen(false);
    });

    const modalBackdrop = document.createElement('div');
    modalBackdrop.id = 'k7GuideModal';
    Object.assign(modalBackdrop.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '2147483647',
      background: 'rgba(2, 6, 23, 0.78)',
      backdropFilter: 'blur(6px)',
      display: 'none',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '20px',
      fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif'
    });

    const modalCard = document.createElement('div');
    Object.assign(modalCard.style, {
      width: 'min(640px, 95vw)',
      maxHeight: '85vh',
      display: 'flex',
      flexDirection: 'column',
      borderRadius: '12px',
      background: '#0f172a',
      border: '1px solid rgba(56, 189, 248, 0.35)',
      color: '#f1f5f9',
      boxShadow: '0 20px 50px rgba(0,0,0,0.75)',
      overflow: 'hidden'
    });

    const modalTop = document.createElement('div');
    Object.assign(modalTop.style, {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: '12px 16px',
      background: '#1e293b',
      borderBottom: '1px solid rgba(255,255,255,0.1)'
    });

    const modalTitleEl = document.createElement('div');
    modalTitleEl.style.fontWeight = '800';
    modalTitleEl.style.fontSize = '14px';
    modalTitleEl.textContent = 'Guia 7WAMS';

    const modalActions = document.createElement('div');
    Object.assign(modalActions.style, { display: 'flex', gap: '8px', alignItems: 'center' });

    const modalSyncBtn = document.createElement('button');
    modalSyncBtn.type = 'button';
    modalSyncBtn.textContent = 'Sincronizar GitHub';
    Object.assign(modalSyncBtn.style, {
      padding: '4px 10px',
      borderRadius: '6px',
      border: '1px solid rgba(34, 211, 238, 0.4)',
      background: '#083344',
      color: '#67e8f9',
      fontSize: '11px',
      fontWeight: '700',
      cursor: 'pointer'
    });

    const modalCloseBtn = document.createElement('button');
    modalCloseBtn.type = 'button';
    modalCloseBtn.textContent = 'Fechar';
    Object.assign(modalCloseBtn.style, {
      padding: '4px 10px',
      borderRadius: '6px',
      border: '1px solid rgba(255,255,255,0.2)',
      background: '#334155',
      color: '#f8fafc',
      fontSize: '11px',
      fontWeight: '700',
      cursor: 'pointer'
    });

    modalActions.append(modalSyncBtn, modalCloseBtn);
    modalTop.append(modalTitleEl, modalActions);

    const modalContent = document.createElement('div');
    Object.assign(modalContent.style, {
      padding: '14px 16px',
      overflowY: 'auto',
      display: 'flex',
      flexDirection: 'column',
      gap: '12px',
      fontSize: '12px',
      lineHeight: '1.45'
    });

    modalCard.append(modalTop, modalContent);
    modalBackdrop.appendChild(modalCard);
    stage.appendChild(modalBackdrop);

    const renderGuideJson = (guideObj, sourceTag) => {
      const g = guideObj && typeof guideObj === 'object' ? guideObj : FALLBACK_GUIDE_JSON;
      const charInfo = getCharacterInfo();

      modalTitleEl.textContent = `${g.title || 'Guia 7WAMS'} (v${g.version || '2.1'})`;
      modalContent.innerHTML = '';

      const ctxBanner = document.createElement('div');
      Object.assign(ctxBanner.style, {
        padding: '8px 10px',
        borderRadius: '8px',
        background: 'rgba(14, 116, 144, 0.2)',
        border: '1px solid rgba(34, 211, 238, 0.3)',
        fontSize: '11px',
        color: '#bae6fd',
        fontFamily: 'monospace'
      });
      ctxBanner.textContent =
        `Fonte: ${sourceTag} | Last-Update: ${localMeta.lastUpdate} (#${localMeta.modifiedCount}) | Char: ${charInfo.char || 'N/A'} | Lvl: ${charInfo.level ?? '-'}`;
      modalContent.appendChild(ctxBanner);

      if (g.notice) {
        const noticeEl = document.createElement('div');
        Object.assign(noticeEl.style, {
          padding: '8px 10px',
          borderRadius: '8px',
          background: 'rgba(245, 158, 11, 0.14)',
          border: '1px solid rgba(245, 158, 11, 0.35)',
          color: '#fde68a',
          fontSize: '11px'
        });
        noticeEl.textContent = String(g.notice);
        modalContent.appendChild(noticeEl);
      }

      const sections = Array.isArray(g.sections) ? g.sections : [];
      sections.forEach((sec) => {
        const box = document.createElement('div');
        Object.assign(box.style, {
          padding: '10px 12px',
          borderRadius: '8px',
          background: 'rgba(30, 41, 59, 0.65)',
          border: '1px solid rgba(255,255,255,0.08)',
          display: 'flex',
          flexDirection: 'column',
          gap: '6px'
        });

        const h = document.createElement('div');
        h.textContent = sec.heading || 'Seção';
        Object.assign(h.style, {
          fontWeight: '800',
          fontSize: '12px',
          color: '#38bdf8'
        });
        box.appendChild(h);

        const items = Array.isArray(sec.items) ? sec.items : [];
        items.forEach((it) => {
          const row = document.createElement('div');
          Object.assign(row.style, {
            display: 'flex',
            gap: '8px',
            alignItems: 'baseline',
            fontSize: '11.5px'
          });

          const badge = document.createElement('span');
          badge.textContent = it.key || '•';
          Object.assign(badge.style, {
            padding: '1px 6px',
            borderRadius: '4px',
            background: '#0f172a',
            border: '1px solid rgba(148, 163, 184, 0.3)',
            color: '#7dd3fc',
            fontFamily: 'monospace',
            fontSize: '10.5px',
            whiteSpace: 'nowrap'
          });

          const desc = document.createElement('span');
          desc.textContent = it.desc || '';
          desc.style.color = '#e2e8f0';

          row.append(badge, desc);
          box.appendChild(row);
        });

        modalContent.appendChild(box);
      });
    };

    const loadGuideFromGithub = async (forceRefresh = false) => {
      if (cachedGuideData && !forceRefresh) {
        renderGuideJson(cachedGuideData, 'Cache GitHub JSON');
        return;
      }
      modalContent.innerHTML = '<div style="color:#94a3b8;padding:12px;">Carregando guia JSON do GitHub...</div>';
      try {
        const res = await fetch(`${CONFIG.guideJsonUrl}?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        cachedGuideData = data;
        renderGuideJson(data, 'GitHub JSON Live');
        logDbg('Guia JSON carregado do GitHub.', { force: true });
      } catch (err) {
        renderGuideJson(FALLBACK_GUIDE_JSON, `Fallback Local (${err.message})`);
        logDbg(`Falha ao buscar guia JSON no GitHub (${err.message}); usando fallback.`, { force: true });
      }
    };

    const setGuideModalOpen = (open) => {
      guideModalOpen = !!open;
      modalBackdrop.style.display = guideModalOpen ? 'flex' : 'none';
      if (guideModalOpen) {
        loadGuideFromGithub(false);
      }
    };

    modalSyncBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      loadGuideFromGithub(true);
    });

    modalCloseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setGuideModalOpen(false);
    });

    modalBackdrop.addEventListener('click', (e) => {
      if (e.target === modalBackdrop) setGuideModalOpen(false);
    });

    const root = document.createElement('div');
    root.id = 'k7WamsDock';
    Object.assign(root.style, {
      position: 'fixed',
      top: '0',
      left: '50%',
      zIndex: '2147483647',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
      transition: 'transform 0.24s cubic-bezier(0.22, 1, 0.36, 1)',
      userSelect: 'none'
    });

    const panel = document.createElement('div');
    Object.assign(panel.style, {
      width: '312px',
      maxHeight: '84vh',
      overflowY: 'auto',
      background: 'rgba(22, 27, 34, 0.96)',
      backdropFilter: 'blur(8px)',
      border: '1px solid rgba(255,255,255,0.18)',
      borderTop: 'none',
      borderRadius: '0 0 12px 12px',
      padding: '12px',
      color: '#e6edf3',
      display: 'flex',
      flexDirection: 'column',
      gap: '8px',
      boxShadow: '0 10px 26px rgba(0,0,0,0.6)'
    });

    const tabBtn = document.createElement('button');
    tabBtn.type = 'button';
    tabBtn.title = 'Mostrar/Ocultar Menu (Alt + Shift + H)';
    Object.assign(tabBtn.style, {
      height: '26px',
      minWidth: '112px',
      border: '1px solid rgba(255,255,255,0.18)',
      borderTop: 'none',
      borderRadius: '0 0 10px 10px',
      background: '#161b22',
      color: '#e6edf3',
      cursor: 'pointer',
      display: 'flex',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '6px',
      padding: '0 12px',
      fontSize: '11px',
      fontWeight: '700',
      boxShadow: '0 4px 14px rgba(0,0,0,0.5)'
    });

    const tabDot = document.createElement('span');
    Object.assign(tabDot.style, {
      width: '7px',
      height: '7px',
      borderRadius: '50%',
      background: '#6e7681',
      transition: 'background 0.2s'
    });
    const tabLabel = document.createElement('span');
    tabLabel.textContent = '7WAMS';
    tabLabel.style.letterSpacing = '0.5px';
    const tabArrow = document.createElement('span');
    tabBtn.append(tabDot, tabLabel, tabArrow);

    const header = document.createElement('div');
    Object.assign(header.style, {
      fontSize: '11px',
      fontWeight: '800',
      letterSpacing: '0.8px',
      color: '#8b949e',
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      borderBottom: '1px solid rgba(255,255,255,0.1)',
      paddingBottom: '6px'
    });

    const headerTitle = document.createElement('span');
    headerTitle.textContent = '7WAMS v2.1';

    const topBtnGroup = document.createElement('div');
    Object.assign(topBtnGroup.style, { display: 'flex', gap: '3px' });

    const makeTopPill = (txt, title, bg, border, color) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = txt;
      b.title = title;
      Object.assign(b.style, {
        padding: '2px 5px',
        borderRadius: '4px',
        border: `1px solid ${border}`,
        background: bg,
        color,
        fontSize: '8.5px',
        fontWeight: '700',
        cursor: 'pointer'
      });
      return b;
    };

    const mainBlankBtn = makeTopPill('BLANK', 'Abrir Menu Completo em janela Blank (Alt+Shift+B)', '#2e1065', 'rgba(167,139,250,0.45)', '#ddd6fe');
    const guideBtn = makeTopPill('GUIA', 'Abrir Modal de Guia (GitHub JSON) - Alt+Shift+G', '#1e3a8a', 'rgba(96,165,250,0.45)', '#93c5fd');
    const charHudBtn = makeTopPill('CHAR', 'Exibir HUD do Personagem, Resets, Stats & Build - Alt+Shift+C', '#134e4a', 'rgba(45,212,191,0.45)', '#5eead4');
    const reloadBtn = makeTopPill('RELOAD', 'Atualizar menu sem F5 - Alt+Shift+R', '#083344', 'rgba(34,211,238,0.35)', '#67e8f9');

    topBtnGroup.append(mainBlankBtn, guideBtn, charHudBtn, reloadBtn);
    header.append(headerTitle, topBtnGroup);

    const makeActionBtn = (label, hotkeyText) => {
      const b = document.createElement('button');
      b.type = 'button';
      Object.assign(b.style, {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        width: '100%',
        padding: '8px 10px',
        borderRadius: '7px',
        border: '1px solid rgba(255,255,255,0.14)',
        background: '#21262d',
        color: '#e6edf3',
        fontSize: '12px',
        fontWeight: '600',
        cursor: 'pointer',
        transition: 'background 0.15s, border-color 0.15s'
      });

      const left = document.createElement('span');
      left.textContent = label;

      const right = document.createElement('span');
      right.textContent = hotkeyText;
      Object.assign(right.style, {
        fontSize: '10px',
        opacity: '0.7',
        fontFamily: 'monospace'
      });

      b.append(left, right);
      return { btn: b, left, right };
    };

    const bothRow = makeActionBtn('TUDO: OFF', 'Alt+Shift+X');
    const autoRow = makeActionBtn('MuAuto: OFF', 'Alt+Shift+A');
    const spaceRow = makeActionBtn('Auto-Space: OFF', 'Alt+Shift+S');

    const spaceActionBar = document.createElement('div');
    Object.assign(spaceActionBar.style, {
      display: 'grid',
      gridTemplateColumns: '1fr 1fr 1fr',
      gap: '4px'
    });

    const makeBarMini = (txt, title, bg, border, color) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = txt;
      b.title = title;
      Object.assign(b.style, {
        padding: '4px 5px',
        borderRadius: '5px',
        border: `1px solid ${border}`,
        background: bg,
        color,
        fontSize: '9.5px',
        fontWeight: '700',
        cursor: 'pointer'
      });
      return b;
    };

    const testSpaceBtn = makeBarMini('1x Space', 'Dispara Space uma vez agora', '#064e3b', 'rgba(52,211,153,0.35)', '#a7f3d0');
    const blockTypeBtn = makeBarMini('Bloq Type', 'Bloqueia o último type visto em 0x20 na sessão', '#451a03', 'rgba(251,146,60,0.4)', '#fdba74');
    const strictModeBtn = makeBarMini(strictFilterMode ? 'Modo: ESTRITO' : 'Modo: LIVRE', 'Alterna entre filtro estrito por janela 0x20 ou coleta livre', '#1e293b', 'rgba(148,163,184,0.3)', '#cbd5e1');
    spaceActionBar.append(testSpaceBtn, blockTypeBtn, strictModeBtn);

    const profileRow = document.createElement('div');
    Object.assign(profileRow.style, {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '6px',
      fontSize: '11px',
      color: '#8b949e'
    });

    const profileLabel = document.createElement('span');
    profileLabel.textContent = 'Filtro Space:';

    const profileSelect = document.createElement('select');
    Object.assign(profileSelect.style, {
      flex: '1',
      padding: '3px 6px',
      borderRadius: '5px',
      border: '1px solid rgba(255,255,255,0.2)',
      background: '#0d1117',
      color: '#e6edf3',
      fontSize: '11px'
    });
    Object.entries(SPACE_PROFILES).forEach(([key, cfg]) => {
      const opt = document.createElement('option');
      opt.value = key;
      opt.textContent = cfg.label;
      profileSelect.appendChild(opt);
    });
    profileSelect.value = spaceProfile;
    profileRow.append(profileLabel, profileSelect);

    const customTypesRow = document.createElement('div');
    Object.assign(customTypesRow.style, {
      display: spaceProfile === 'CUSTOM_TYPES' ? 'flex' : 'none',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '6px',
      fontSize: '11px',
      color: '#8b949e'
    });
    const customTypesLabel = document.createElement('span');
    customTypesLabel.textContent = 'Types IDs:';
    const customTypesInput = document.createElement('input');
    customTypesInput.type = 'text';
    customTypesInput.value = customTypesCsv;
    customTypesInput.placeholder = '463,461,462';
    Object.assign(customTypesInput.style, {
      flex: '1',
      padding: '3px 6px',
      borderRadius: '5px',
      border: '1px solid rgba(255,255,255,0.2)',
      background: '#0d1117',
      color: '#e6edf3',
      fontSize: '10.5px',
      fontFamily: 'monospace'
    });
    customTypesRow.append(customTypesLabel, customTypesInput);

    const distRow = document.createElement('label');
    Object.assign(distRow.style, {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      fontSize: '11px',
      color: '#8b949e'
    });
    distRow.textContent = 'Distância Máx (tiles):';

    const distInput = document.createElement('input');
    distInput.type = 'number';
    distInput.min = '1';
    distInput.max = '60';
    distInput.step = '1';
    distInput.value = String(maxCollectDistance);
    Object.assign(distInput.style, {
      width: '78px',
      padding: '3px 6px',
      borderRadius: '5px',
      border: '1px solid rgba(255,255,255,0.2)',
      background: '#0d1117',
      color: '#e6edf3',
      fontSize: '11px',
      textAlign: 'right'
    });
    distRow.appendChild(distInput);

    dropStatusEl = document.createElement('div');
    Object.assign(dropStatusEl.style, {
      fontSize: '9.5px',
      color: '#7dd3fc',
      fontFamily: 'monospace',
      padding: '3px 6px',
      borderRadius: '4px',
      background: 'rgba(8, 51, 68, 0.45)',
      border: '1px solid rgba(34, 211, 238, 0.18)'
    });
    dropStatusEl.textContent = 'Drop alvo: aguardando 0x20...';

    const ppsGuardRow = document.createElement('label');
    Object.assign(ppsGuardRow.style, {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      fontSize: '11px',
      color: '#8b949e'
    });
    ppsGuardRow.textContent = 'Teto Space PPS:';

    const ppsGuardInput = document.createElement('input');
    ppsGuardInput.type = 'number';
    ppsGuardInput.min = '0';
    ppsGuardInput.max = '100';
    ppsGuardInput.step = '1';
    ppsGuardInput.value = String(maxSafeSpacePps);
    Object.assign(ppsGuardInput.style, {
      width: '78px',
      padding: '3px 6px',
      borderRadius: '5px',
      border: '1px solid rgba(255,255,255,0.2)',
      background: '#0d1117',
      color: '#e6edf3',
      fontSize: '11px',
      textAlign: 'right'
    });
    ppsGuardRow.appendChild(ppsGuardInput);

    const ptrRow = makeActionBtn('Ponteiro: OFF', 'Modo');

    const captureBar = document.createElement('div');
    Object.assign(captureBar.style, {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '6px',
      padding: '5px 7px',
      borderRadius: '6px',
      background: 'rgba(13, 17, 23, 0.75)',
      border: '1px solid rgba(255,255,255,0.08)',
      fontSize: '10px',
      color: '#8b949e',
      fontFamily: 'monospace'
    });

    liveLabelEl = document.createElement('span');
    syncLivePointerLabel();

    const grabBtn = document.createElement('button');
    grabBtn.type = 'button';
    grabBtn.textContent = 'PEGAR';
    grabBtn.title = 'Capturar posição atual do ponteiro para X e Y (Alt + Shift + P)';
    Object.assign(grabBtn.style, {
      padding: '2px 7px',
      borderRadius: '4px',
      border: '1px solid rgba(251, 146, 60, 0.45)',
      background: '#431407',
      color: '#fdba74',
      fontSize: '10px',
      fontWeight: '700',
      cursor: 'pointer',
      fontFamily: 'system-ui, sans-serif'
    });

    captureBar.append(liveLabelEl, grabBtn);

    const coordsRow = document.createElement('div');
    Object.assign(coordsRow.style, {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '6px',
      fontSize: '11px',
      color: '#8b949e'
    });

    const makeCoordInput = (placeholder, val) => {
      const inp = document.createElement('input');
      inp.type = 'number';
      inp.min = '-100';
      inp.max = '4000';
      inp.step = '5';
      inp.value = String(val);
      inp.title = placeholder;
      Object.assign(inp.style, {
        width: '78px',
        padding: '3px 6px',
        borderRadius: '5px',
        border: '1px solid rgba(255,255,255,0.2)',
        background: '#0d1117',
        color: '#e6edf3',
        fontSize: '11px',
        textAlign: 'right'
      });
      return inp;
    };

    const xLabel = document.createElement('span');
    xLabel.textContent = 'X:';
    const xInput = makeCoordInput('Coordenada X', fixedX);

    const yLabel = document.createElement('span');
    yLabel.textContent = 'Y:';
    const yInput = makeCoordInput('Coordenada Y', fixedY);

    coordsRow.append(xLabel, xInput, yLabel, yInput);

    const intervalWrap = document.createElement('label');
    Object.assign(intervalWrap.style, {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      fontSize: '11px',
      color: '#8b949e',
      marginTop: '2px'
    });
    intervalWrap.textContent = 'Intervalo Space (ms):';

    const intervalInput = document.createElement('input');
    intervalInput.type = 'number';
    intervalInput.min = '30';
    intervalInput.max = '5000';
    intervalInput.step = '10';
    intervalInput.value = String(CONFIG.spaceIntervalMs);
    Object.assign(intervalInput.style, {
      width: '78px',
      padding: '3px 6px',
      borderRadius: '5px',
      border: '1px solid rgba(255,255,255,0.2)',
      background: '#0d1117',
      color: '#e6edf3',
      fontSize: '11px',
      textAlign: 'right'
    });
    intervalWrap.appendChild(intervalInput);

    const extrasToggleBtn = makeActionBtn('Todas Funções & Lacunas: OFF', 'Menu');

    const extrasBox = document.createElement('div');
    Object.assign(extrasBox.style, {
      display: extrasOpen ? 'flex' : 'none',
      flexDirection: 'column',
      gap: '6px',
      padding: '8px',
      borderRadius: '7px',
      background: 'rgba(13, 17, 23, 0.88)',
      border: '1px solid rgba(255,255,255,0.1)'
    });

    const makeSecTitle = (t) => {
      const el = document.createElement('div');
      el.textContent = t;
      Object.assign(el.style, {
        fontSize: '9px',
        fontWeight: '800',
        color: '#7dd3fc',
        letterSpacing: '0.6px',
        marginTop: '2px'
      });
      return el;
    };

    const makeGrid = (cols = 2) => {
      const g = document.createElement('div');
      Object.assign(g.style, {
        display: 'grid',
        gridTemplateColumns: `repeat(${cols}, 1fr)`,
        gap: '4px'
      });
      return g;
    };

    const makeSmallBtn = (txt, title, bg = '#21262d') => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = txt;
      b.title = title;
      Object.assign(b.style, {
        padding: '5px 5px',
        borderRadius: '5px',
        border: '1px solid rgba(255,255,255,0.14)',
        background: bg,
        color: '#e6edf3',
        fontSize: '9.5px',
        fontWeight: '600',
        cursor: 'pointer'
      });
      return b;
    };

    const makeParamInput = (placeholder, val, width = '100%') => {
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.value = String(val);
      inp.placeholder = placeholder;
      inp.title = placeholder;
      Object.assign(inp.style, {
        width,
        padding: '3px 6px',
        borderRadius: '5px',
        border: '1px solid rgba(255,255,255,0.2)',
        background: '#090c10',
        color: '#e6edf3',
        fontSize: '10px',
        fontFamily: 'monospace'
      });
      inp.addEventListener('mousedown', (ev) => ev.stopPropagation());
      inp.addEventListener('click', (ev) => {
        ev.stopPropagation();
        inp.focus();
      });
      return inp;
    };

    const secInput = makeSecTitle('1. ENTRADA & MIRA (WASM)');
    const gInput = makeGrid(2);
    const lBtnDown = makeSmallBtn('L-Down', '_mu_lbutton(1)');
    const lBtnUp = makeSmallBtn('L-Up', '_mu_lbutton(0)');
    const rBtnDown = makeSmallBtn('R-Down', '_mu_rbutton(1)');
    const rBtnUp = makeSmallBtn('R-Up', '_mu_rbutton(0)');
    const cur640Btn = makeSmallBtn('Cur 640x480', '_mu_cursor(gx, gy) a partir de X,Y');
    const stickSendBtn = makeSmallBtn('Stick (sx,sy)', '_mu_stick(sx, sy)');
    gInput.append(lBtnDown, lBtnUp, rBtnDown, rBtnUp, cur640Btn, stickSendBtn);

    const stickRow = document.createElement('div');
    Object.assign(stickRow.style, { display: 'flex', gap: '4px', alignItems: 'center', fontSize: '9.5px', color: '#8b949e' });
    const sxInput = makeParamInput('stickX (-100..100)', '0', '48px');
    const syInput = makeParamInput('stickY (-100..100)', '0', '48px');
    const vkInput = makeParamInput('vk (ex: 32)', '32', '40px');
    const chInput = makeParamInput('ch (ex: 32)', '32', '40px');
    const keyPulseBtn = makeSmallBtn('Key', '_mu_key(1/0, vk, ch)');
    stickRow.append(sxInput, syInput, vkInput, chInput, keyPulseBtn);

    const secGame = makeSecTitle('2. AUTO, CENA, MUNDO & HUD');
    const gGame = makeGrid(2);
    const autoAtk1Btn = makeSmallBtn('AutoAtk 1', '_mu_auto_attack(1)');
    const autoAtk0Btn = makeSmallBtn('AutoAtk 0', '_mu_auto_attack(0)');
    const autoGetBtn = makeSmallBtn('AutoGet', '_mu_auto_attack_get()');
    const sceneFlagBtn = makeSmallBtn('SceneFlag', '_mu_scene_flag()');
    const enterWorldBtn = makeSmallBtn('EnterWorld', '_mu_enter_world(1)');
    const minimapBtn = makeSmallBtn('Minimap', '_mu_minimap_toggle()');
    const flushMeshBtn = makeSmallBtn('MeshFlush', '_mu_mesh_flush()');
    const identBtn = makeSmallBtn('Char & Build', 'Abre HUD do Personagem com Resets, Stats & Build');
    gGame.append(autoAtk1Btn, autoAtk0Btn, autoGetBtn, sceneFlagBtn, enterWorldBtn, minimapBtn, flushMeshBtn, identBtn);

    const secSrvChat = makeSecTitle('3. SERVIDOR & CHAT (↑/↓ MACRO & ENTER)');
    const srvChatRow = document.createElement('div');
    Object.assign(srvChatRow.style, { display: 'flex', gap: '4px', alignItems: 'center' });
    const srvIdxInput = makeParamInput('srvIdx', '0', '44px');
    const pickSrvBtn = makeSmallBtn('PickSrv', '_mu_pick_server(idx)');
    const listSrvBtn = makeSmallBtn('ListSrv', '_mu_list_servers()');
    srvChatRow.append(srvIdxInput, pickSrvBtn, listSrvBtn);

    const chatRow = document.createElement('div');
    Object.assign(chatRow.style, { display: 'flex', gap: '4px', alignItems: 'center' });
    const chatInput = makeParamInput('digite comando/msg (↑/↓ histórico, Enter envia)', '/info');
    const chatSendBtn = makeSmallBtn('Chat', 'Envia comando ou mensagem direto para o chat do jogo', '#0e7490');
    chatRow.append(chatInput, chatSendBtn);

    chatInput.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (!chatHistory.length) return;
        chatHistoryIndex = Math.max(0, chatHistoryIndex - 1);
        chatInput.value = chatHistory[chatHistoryIndex] || '';
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (!chatHistory.length) return;
        chatHistoryIndex = Math.min(chatHistory.length, chatHistoryIndex + 1);
        chatInput.value = chatHistoryIndex < chatHistory.length ? (chatHistory[chatHistoryIndex] || '') : '';
      } else if (e.key === 'Enter') {
        e.preventDefault();
        sendChatMessage(chatInput.value);
      }
    });

    const secSys = makeSecTitle('4. REDE, VISIBILIDADE & LOOP');
    const gSys = makeGrid(2);
    const netDropBtn = makeSmallBtn('NetDrop', '_mu_net_drop()', '#3b1818');
    const audible1Btn = makeSmallBtn('Audible 1', '_mu_audible(1)');
    const audible0Btn = makeSmallBtn('Audible 0', '_mu_audible(0)');
    const pageShowBtn = makeSmallBtn('PageShow', '_mu_page_show()');
    const pageHid1Btn = makeSmallBtn('Hidden 1', '_mu_page_hidden(1)');
    const pageHid0Btn = makeSmallBtn('Hidden 0', '_mu_page_hidden(0)');
    const loopPauseBtn = makeSmallBtn('LoopPause', 'MainLoop.pause()');
    const loopResumeBtn = makeSmallBtn('LoopResume', 'MainLoop.resume()');
    gSys.append(netDropBtn, audible1Btn, audible0Btn, pageShowBtn, pageHid1Btn, pageHid0Btn, loopPauseBtn, loopResumeBtn);

    const secHack = makeSecTitle('5. TESTES ANTI-HACK / AUDITORIA');
    const gHack = makeGrid(2);
    const autoClickBtn = makeSmallBtn('AutoClick: OFF', 'Spam controlado de L/R button');
    const clockBtn = makeSmallBtn('Clock: 1x', 'Escala performance.now (1x / 1.5x / 2x)');
    const resetHwidBtn = makeSmallBtn('Reset HWID', 'Remove mu97k-hwid do localStorage', '#3b1818');
    const credTestBtn = makeSmallBtn('Cred Test', 'Envia postMessage mu-login de teste');
    gHack.append(autoClickBtn, clockBtn, resetHwidBtn, credTestBtn);

    const secMsg = makeSecTitle('6. POSTMESSAGE & FATAL OVERLAY');
    const gMsg = makeGrid(2);
    const msgAuto1Btn = makeSmallBtn('Msg mu-auto:1', 'postMessage mu-auto on=1');
    const msgAuto0Btn = makeSmallBtn('Msg mu-auto:0', 'postMessage mu-auto on=0');
    const fatalCodeInput = makeParamInput('código (crash/network/oom/webgl)', 'crash');
    const fatalTestBtn = makeSmallBtn('FatalTest', 'postMessage mu-fatal-test', '#3b1818');
    gMsg.append(msgAuto1Btn, msgAuto0Btn, fatalCodeInput, fatalTestBtn);

    const secEdit = makeSecTitle('7. LACUNAS DE EDITAR (STORAGE / HEAP)');
    const storageRow = document.createElement('div');
    Object.assign(storageRow.style, { display: 'flex', gap: '4px', alignItems: 'center' });
    const stKeyInput = makeParamInput('chave localStorage', 'mu97k-hwid', '90px');
    const stValInput = makeParamInput('novo valor', '');
    const stSetBtn = makeSmallBtn('Editar LS', 'Grava valor no localStorage', '#312e81');
    storageRow.append(stKeyInput, stValInput, stSetBtn);

    const heapScanRow = document.createElement('div');
    Object.assign(heapScanRow.style, { display: 'flex', gap: '4px', alignItems: 'center' });
    const heapSearchInput = makeParamInput('valor Int32', '100', '74px');
    const heapScanBtn = makeSmallBtn('Scan', 'Busca Int32 na memória WASM');
    const heapRefineBtn = makeSmallBtn('Refinar', 'Filtra endereços encontrados');
    heapScanRow.append(heapSearchInput, heapScanBtn, heapRefineBtn);

    const heapWriteRow = document.createElement('div');
    Object.assign(heapWriteRow.style, { display: 'flex', gap: '4px', alignItems: 'center' });
    const heapAddrInput = makeParamInput('endereço (ex: 0x1040)', '', '90px');
    const heapNewValInput = makeParamInput('novo Int32', '9999', '66px');
    const heapWriteBtn = makeSmallBtn('Editar Mem', 'Escreve Int32 em HEAP32', '#4c1d95');
    heapWriteRow.append(heapAddrInput, heapNewValInput, heapWriteBtn);

    heapResultEl = document.createElement('div');
    Object.assign(heapResultEl.style, {
      fontSize: '9px',
      color: '#a5b4fc',
      fontFamily: 'monospace'
    });
    heapResultEl.textContent = 'Heap Scan: pronto (0 hits).';

    const secLoot = makeSecTitle('8. LOG DE ITENS COLETADOS');
    const lootBtnRow = makeGrid(2);
    const copyLootBtn = makeSmallBtn('Copiar Log', 'Copia histórico de coletas para área de transferência', '#0f766e');
    const clearLootBtn = makeSmallBtn('Limpar Log', 'Limpa o log de itens coletados', '#3b1818');
    lootBtnRow.append(copyLootBtn, clearLootBtn);

    lootLogEl = document.createElement('pre');
    Object.assign(lootLogEl.style, {
      margin: '0',
      padding: '6px',
      maxHeight: '115px',
      overflowY: 'auto',
      borderRadius: '5px',
      background: '#090c10',
      border: '1px solid rgba(45, 212, 191, 0.2)',
      color: '#99f6e4',
      fontSize: '8.5px',
      lineHeight: '1.35',
      whiteSpace: 'pre-wrap',
      wordBreak: 'break-word',
      fontFamily: 'monospace'
    });
    lootLogEl.textContent = 'Nenhum item/coleta registrado ainda.';

    const secGap = makeSecTitle('9. OBSERVADOR DE DROPS & LACUNAS');
    const inspectBtn = makeSmallBtn('Atualizar Diagnóstico & Drops', 'Lê Module, Drops 0x20, WebSocket e lacunas', '#1e3a5f');

    gapReportEl = document.createElement('pre');
    Object.assign(gapReportEl.style, {
      margin: '0',
      padding: '6px',
      borderRadius: '5px',
      background: '#090c10',
      border: '1px solid rgba(255,255,255,0.08)',
      color: '#cbd5e1',
      fontSize: '9px',
      lineHeight: '1.35',
      whiteSpace: 'pre-wrap',
      wordBreak: 'break-word',
      fontFamily: 'monospace'
    });
    gapReportEl.textContent = 'Clique em "Atualizar Diagnóstico & Drops" para auditar.';

    extrasBox.append(
      secInput, gInput, stickRow,
      secGame, gGame,
      secSrvChat, srvChatRow, chatRow,
      secSys, gSys,
      secHack, gHack,
      secMsg, gMsg,
      secEdit, storageRow, heapScanRow, heapWriteRow, heapResultEl,
      secLoot, lootBtnRow, lootLogEl,
      secGap, inspectBtn, gapReportEl
    );

    const telemetryBox = document.createElement('div');
    Object.assign(telemetryBox.style, {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: '6px 8px',
      borderRadius: '6px',
      background: 'rgba(13, 17, 23, 0.75)',
      border: '1px solid rgba(255,255,255,0.08)',
      fontSize: '9px',
      color: '#8b949e',
      fontFamily: 'monospace'
    });

    const statsText = document.createElement('span');

    const controlsRight = document.createElement('div');
    Object.assign(controlsRight.style, {
      display: 'flex',
      gap: '4px'
    });

    const makeMiniBtn = (txt, title) => {
      const mb = document.createElement('button');
      mb.type = 'button';
      mb.textContent = txt;
      mb.title = title;
      Object.assign(mb.style, {
        padding: '2px 6px',
        borderRadius: '4px',
        border: '1px solid rgba(255,255,255,0.16)',
        background: '#21262d',
        color: '#e6edf3',
        fontSize: '10px',
        fontWeight: '700',
        cursor: 'pointer'
      });
      return mb;
    };

    const logBtn = makeMiniBtn('LOG:OFF', 'Alternar log no Console');
    const resetBtn = makeMiniBtn('CLR', 'Zerar contadores');
    controlsRight.append(logBtn, resetBtn);
    telemetryBox.append(statsText, controlsRight);

    const metaFooter = document.createElement('div');
    metaFooter.style.fontSize = '9px';
    metaFooter.style.color = '#8b949e';
    metaFooter.style.fontFamily = 'monospace';
    metaFooter.style.textAlign = 'center';
    metaFooter.textContent = `last-update: ${localMeta.lastUpdate} • mod: #${localMeta.modifiedCount}`;

    const hint = document.createElement('div');
    hint.textContent = 'Menu: Alt+Shift+H • Blank: Alt+Shift+B • Char: Alt+Shift+C';
    Object.assign(hint.style, {
      fontSize: '9.5px',
      color: '#6e7681',
      textAlign: 'center',
      marginTop: '2px'
    });

    panel.append(
      header,
      bothRow.btn,
      autoRow.btn,
      spaceRow.btn,
      spaceActionBar,
      profileRow,
      customTypesRow,
      distRow,
      dropStatusEl,
      ppsGuardRow,
      ptrRow.btn,
      captureBar,
      coordsRow,
      intervalWrap,
      extrasToggleBtn.btn,
      extrasBox,
      telemetryBox,
      metaFooter,
      hint
    );

    root.append(panel, tabBtn);
    stage.appendChild(root);

    const refreshMetaFooter = () => {
      if (metaFooter) {
        metaFooter.textContent = `last-update: ${localMeta.lastUpdate} • mod: #${localMeta.modifiedCount}`;
      }
    };

    const styleBtnState = (el, isOn, activeBg, activeBorder) => {
      el.style.background = isOn ? activeBg : '#21262d';
      el.style.borderColor = isOn ? activeBorder : 'rgba(255,255,255,0.14)';
      el.setAttribute('aria-pressed', isOn ? 'true' : 'false');
    };

    const syncStatsUi = () => {
      const wsTx = window.__k7WsStats ? window.__k7WsStats.txCount : 0;
      statsText.textContent = `SP:${spaceCount} AU:${muAutoCount} EX:${extraCallCount} TX:${wsTx}`;
      logBtn.textContent = logEnabled ? 'LOG:ON' : 'LOG:OFF';
      logBtn.style.background = logEnabled ? '#0e7490' : '#21262d';
      logBtn.style.borderColor = logEnabled ? '#22d3ee' : 'rgba(255,255,255,0.16)';
      refreshMetaFooter();
      renderMainMenuBlankState();
    };

    const syncTopCollapseOffset = () => {
      if (collapsed) {
        const panelHeight = panel.offsetHeight || 400;
        root.style.transform = `translate(-50%, -${panelHeight}px)`;
      } else {
        root.style.transform = 'translate(-50%, 0)';
      }
    };

    const syncUi = () => {
      const anyOn = muAutoOn || spaceOn || autoClickMode !== 'OFF';
      const bothOn = muAutoOn && spaceOn;

      bothRow.left.textContent = bothOn ? 'TUDO: ON' : 'TUDO: OFF';
      autoRow.left.textContent = muAutoOn ? 'MuAuto: ON' : 'MuAuto: OFF';
      spaceRow.left.textContent = spaceOn ? `Auto-Space: ON (${spaceProfile})` : 'Auto-Space: OFF';
      strictModeBtn.textContent = strictFilterMode ? 'Modo: ESTRITO' : 'Modo: LIVRE';
      hudModeBtn.textContent = charHudInBlank ? 'NA TELA' : 'BLANK';
      mainBlankBtn.textContent = mainMenuInBlank ? 'NA TELA' : 'BLANK';
      profileSelect.value = spaceProfile;
      customTypesRow.style.display = spaceProfile === 'CUSTOM_TYPES' ? 'flex' : 'none';
      extrasToggleBtn.left.textContent = extrasOpen ? 'Todas Funções & Lacunas: ON' : 'Todas Funções & Lacunas: OFF';
      extrasBox.style.display = extrasOpen ? 'flex' : 'none';

      autoClickBtn.textContent = `AutoClick: ${autoClickMode}`;
      clockBtn.textContent = `Clock: ${clockScale}x`;

      const ptrLabelMap = {
        OFF: 'Ponteiro: OFF',
        KEEP: anchoredX !== null ? `Ponteiro: MANTER (${anchoredX},${anchoredY})` : 'Ponteiro: MANTER',
        FIXED: `Ponteiro: FIXO (${fixedX},${fixedY})`
      };
      ptrRow.left.textContent = ptrLabelMap[pointerMode] || 'Ponteiro: OFF';

      styleBtnState(bothRow.btn, bothOn, '#0e7490', '#22d3ee');
      styleBtnState(autoRow.btn, muAutoOn, '#1d4ed8', '#60a5fa');
      styleBtnState(spaceRow.btn, spaceOn, '#047857', '#34d399');
      styleBtnState(ptrRow.btn, pointerMode !== 'OFF', '#7c2d12', '#fb923c');
      styleBtnState(extrasToggleBtn.btn, extrasOpen, '#312e81', '#818cf8');
      styleBtnState(autoClickBtn, autoClickMode !== 'OFF', '#7c2d12', '#fb923c');
      styleBtnState(clockBtn, clockScale !== 1, '#7f1d1d', '#f87171');

      charHudBtn.style.background = charHudOpen ? '#0f766e' : '#134e4a';
      mainBlankBtn.style.background = mainMenuInBlank ? '#4c1d95' : '#2e1065';

      tabDot.style.background = anyOn ? '#22d3ee' : '#6e7681';
      tabArrow.textContent = collapsed ? '▼' : '▲';
      syncTopCollapseOffset();
      syncLivePointerLabel();
      syncStatsUi();
    };

    const setPointerMode = (mode) => {
      const next = ['OFF', 'KEEP', 'FIXED'].includes(mode) ? mode : 'OFF';
      pointerMode = next;
      if (next === 'KEEP' && muAutoOn && lastPointerX !== null && lastPointerY !== null) {
        anchoredX = lastPointerX;
        anchoredY = lastPointerY;
      } else if (next !== 'KEEP') {
        anchoredX = null;
        anchoredY = null;
      }
      syncPointerLoop();
      applyPointerPolicy(true);
      touchLocalMeta('pointer_mode');
      syncUi();
    };

    const cyclePointerMode = () => {
      const order = ['OFF', 'KEEP', 'FIXED'];
      const idx = order.indexOf(pointerMode);
      setPointerMode(order[(idx + 1) % order.length]);
    };

    const grabCurrentPointer = () => {
      if (lastPointerX === null || lastPointerY === null) return null;
      fixedX = lastPointerX;
      fixedY = lastPointerY;
      xInput.value = String(fixedX);
      yInput.value = String(fixedY);
      if (pointerMode === 'FIXED' && muAutoOn) {
        dispatchPointerAt(fixedX, fixedY);
      }
      touchLocalMeta('grab_pointer');
      logDbg(`Coordenada capturada: (${fixedX}, ${fixedY})`, { force: true });
      syncUi();
      return { x: fixedX, y: fixedY };
    };

    const setBoth = (on) => {
      const targetState = !!on;
      setMuAuto(targetState);
      setAutoSpace(targetState);
    };

    const setCollapsed = (hide) => {
      collapsed = !!hide;
      syncUi();
    };

    const snapshotState = () => ({
      spaceIntervalMs: CONFIG.spaceIntervalMs,
      spaceProfile,
      strictFilterMode,
      customTypesCsv,
      maxSafeSpacePps,
      maxCollectDistance,
      blockedDropTypes: Array.from(blockedDropTypes),
      chatHistory: chatHistory.slice(),
      charBuildState: { ...charBuildState },
      collapsed,
      logEnabled,
      extrasOpen,
      charHudOpen,
      pointerMode,
      fixedX,
      fixedY,
      lastPointerX,
      lastPointerY,
      spaceCount,
      muAutoCount,
      ptrCount,
      extraCallCount,
      editCount
    });

    const reloadMenu = ({ keepState = true } = {}) => {
      const snap = keepState ? snapshotState() : null;
      touchLocalMeta('reload_menu');
      mountMenu(snap);
    };

    const scheduleAutoRemount = () => {
      if (isDestroying || remountTimerId) return;
      remountTimerId = setTimeout(() => {
        remountTimerId = null;
        if (isDestroying) return;
        installNetConsoleHook();
        if (!document.getElementById('k7WamsDock')) {
          mountMenu(snapshotState());
        }
      }, 180);
    };

    const domObserver = new MutationObserver(() => {
      if (isDestroying) return;
      if (document.body && document.body.innerText && document.body.innerText.includes('The game stopped unexpectedly')) {
        logDbg('Detectado overlay: The game stopped unexpectedly.', { force: true });
      }
      if (!document.getElementById('k7WamsDock')) {
        scheduleAutoRemount();
      }
    });
    domObserver.observe(document.body, { childList: true, subtree: true });

    const onFrameLoad = () => {
      if (!isDestroying) {
        scheduleAutoRemount();
      }
    };
    if (frame) {
      frame.addEventListener('load', onFrameLoad);
    }

    const onWindowResize = () => {
      syncTopCollapseOffset();
    };
    window.addEventListener('resize', onWindowResize);

    tabBtn.addEventListener('click', (e) => { e.stopPropagation(); setCollapsed(!collapsed); });
    mainBlankBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (mainMenuInBlank) {
        closeMainMenuBlankWindow();
      } else {
        openMainMenuInBlankWindow();
      }
    });
    guideBtn.addEventListener('click', (e) => { e.stopPropagation(); setGuideModalOpen(!guideModalOpen); });
    charHudBtn.addEventListener('click', (e) => { e.stopPropagation(); setCharHudOpen(!charHudOpen); });
    reloadBtn.addEventListener('click', (e) => { e.stopPropagation(); reloadMenu({ keepState: true }); });
    bothRow.btn.addEventListener('click', (e) => { e.stopPropagation(); setBoth(!(muAutoOn && spaceOn)); });
    autoRow.btn.addEventListener('click', (e) => { e.stopPropagation(); setMuAuto(!muAutoOn); });
    spaceRow.btn.addEventListener('click', (e) => { e.stopPropagation(); setAutoSpace(!spaceOn); });

    testSpaceBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      emitSingleSpaceKey(CONFIG.spaceHoldMs, true);
    });

    blockTypeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (lastDropSeen && typeof lastDropSeen.type === 'number') {
        blockedDropTypes.add(lastDropSeen.type);
        touchLocalMeta('block_type');
        if (dropStatusEl) {
          dropStatusEl.textContent = `Bloqueado type=${lastDropSeen.type} (total=${blockedDropTypes.size})`;
        }
        logDbg(`Type ${lastDropSeen.type} adicionado aos bloqueados da sessão.`, { force: true });
        syncStatsUi();
      }
    });

    strictModeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      strictFilterMode = !strictFilterMode;
      touchLocalMeta('strict_mode');
      syncUi();
    });

    profileSelect.addEventListener('change', (e) => { e.stopPropagation(); applySpaceProfile(profileSelect.value); });
    customTypesInput.addEventListener('change', () => {
      customTypesCsv = String(customTypesInput.value || '463').trim();
      customTypesInput.value = customTypesCsv;
      touchLocalMeta('custom_types');
    });
    distInput.addEventListener('change', () => {
      maxCollectDistance = Math.max(1, Math.min(60, Number(distInput.value) || 12));
      distInput.value = String(maxCollectDistance);
      touchLocalMeta('max_distance');
      syncUi();
    });
    ppsGuardInput.addEventListener('change', () => {
      maxSafeSpacePps = Math.max(0, Math.min(100, Number(ppsGuardInput.value) || 0));
      ppsGuardInput.value = String(maxSafeSpacePps);
      touchLocalMeta('max_pps');
      syncUi();
    });
    ptrRow.btn.addEventListener('click', (e) => { e.stopPropagation(); cyclePointerMode(); });
    grabBtn.addEventListener('click', (e) => { e.stopPropagation(); grabCurrentPointer(); });

    extrasToggleBtn.btn.addEventListener('click', (e) => {
      e.stopPropagation();
      extrasOpen = !extrasOpen;
      if (extrasOpen) inspectGapsAndState();
      syncUi();
    });

    lBtnDown.addEventListener('click', (e) => { e.stopPropagation(); callWasmFn('_mu_lbutton', 1); });
    lBtnUp.addEventListener('click', (e) => { e.stopPropagation(); callWasmFn('_mu_lbutton', 0); });
    rBtnDown.addEventListener('click', (e) => { e.stopPropagation(); callWasmFn('_mu_rbutton', 1); });
    rBtnUp.addEventListener('click', (e) => { e.stopPropagation(); callWasmFn('_mu_rbutton', 0); });

    cur640Btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const { gx, gy } = toGame640x480(fixedX, fixedY);
      callWasmFn('_mu_cursor', gx | 0, gy | 0);
    });

    stickSendBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const sx = Number(sxInput.value) || 0;
      const sy = Number(syInput.value) || 0;
      callWasmFn('_mu_stick', sx | 0, sy | 0);
    });

    keyPulseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const vk = Number(vkInput.value) || 32;
      const ch = Number(chInput.value) || 0;
      callWasmFn('_mu_key', 1, vk | 0, ch | 0);
      setTimeout(() => callWasmFn('_mu_key', 0, vk | 0, 0), CONFIG.spaceHoldMs);
    });

    autoAtk1Btn.addEventListener('click', (e) => { e.stopPropagation(); callWasmFn('_mu_auto_attack', 1); });
    autoAtk0Btn.addEventListener('click', (e) => { e.stopPropagation(); callWasmFn('_mu_auto_attack', 0); });
    autoGetBtn.addEventListener('click', (e) => { e.stopPropagation(); callWasmFn('_mu_auto_attack_get'); });
    sceneFlagBtn.addEventListener('click', (e) => { e.stopPropagation(); callWasmFn('_mu_scene_flag'); });
    enterWorldBtn.addEventListener('click', (e) => { e.stopPropagation(); callWasmFn('_mu_enter_world', 1); });
    minimapBtn.addEventListener('click', (e) => { e.stopPropagation(); callWasmFn('_mu_minimap_toggle'); });
    flushMeshBtn.addEventListener('click', (e) => { e.stopPropagation(); callWasmFn('_mu_mesh_flush'); });

    identBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      extraCallCount++;
      setCharHudOpen(true);
      inspectGapsAndState();
      syncStatsUi();
    });

    pickSrvBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      callWasmFn('_mu_pick_server', (Number(srvIdxInput.value) || 0) | 0);
    });

    listSrvBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      callWasmFn('_mu_list_servers');
    });

    chatSendBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      sendChatMessage(chatInput.value);
    });

    netDropBtn.addEventListener('click', (e) => { e.stopPropagation(); callWasmFn('_mu_net_drop'); });
    audible1Btn.addEventListener('click', (e) => { e.stopPropagation(); callWasmFn('_mu_audible', 1); });
    audible0Btn.addEventListener('click', (e) => { e.stopPropagation(); callWasmFn('_mu_audible', 0); });
    pageShowBtn.addEventListener('click', (e) => { e.stopPropagation(); callWasmFn('_mu_page_show'); });
    pageHid1Btn.addEventListener('click', (e) => { e.stopPropagation(); callWasmFn('_mu_page_hidden', 1); });
    pageHid0Btn.addEventListener('click', (e) => { e.stopPropagation(); callWasmFn('_mu_page_hidden', 0); });

    loopPauseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const gw = getGameWindow();
      const ml = gw.MainLoop || (typeof MainLoop !== 'undefined' ? MainLoop : null);
      if (ml && typeof ml.pause === 'function') {
        ml.pause();
        extraCallCount++;
        logDbg('MainLoop.pause()', { force: true });
        syncStatsUi();
      }
    });

    loopResumeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const gw = getGameWindow();
      const ml = gw.MainLoop || (typeof MainLoop !== 'undefined' ? MainLoop : null);
      if (ml && typeof ml.resume === 'function') {
        ml.resume();
        extraCallCount++;
        logDbg('MainLoop.resume()', { force: true });
        syncStatsUi();
      }
    });

    autoClickBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const order = ['OFF', 'L', 'R'];
      setAutoClickMode(order[(order.indexOf(autoClickMode) + 1) % order.length]);
    });

    clockBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const order = [1, 1.5, 2];
      const next = order[(order.indexOf(clockScale) + 1) % order.length];
      setClockScale(next);
      syncUi();
    });

    resetHwidBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      try {
        localStorage.removeItem('mu97k-hwid');
        editCount++;
        touchLocalMeta('reset_hwid');
        logDbg('localStorage mu97k-hwid removido.', { force: true });
        inspectGapsAndState();
        refreshCharHud();
        syncStatsUi();
      } catch (err) {}
    });

    credTestBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      postToGame({ type: 'mu-login', u: 'audit_user', p: 'audit_pass' });
    });

    msgAuto1Btn.addEventListener('click', (e) => { e.stopPropagation(); postToGame({ type: 'mu-auto', on: 1 }); });
    msgAuto0Btn.addEventListener('click', (e) => { e.stopPropagation(); postToGame({ type: 'mu-auto', on: 0 }); });
    fatalTestBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      postToGame({ type: 'mu-fatal-test', code: String(fatalCodeInput.value || 'crash').trim() });
    });

    stSetBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const k = String(stKeyInput.value || '').trim();
      if (!k) return;
      try {
        localStorage.setItem(k, String(stValInput.value || ''));
        editCount++;
        touchLocalMeta('storage_edit');
        logDbg(`localStorage.setItem("${k}", "${stValInput.value}")`, { force: true });
        inspectGapsAndState();
        refreshCharHud();
        syncStatsUi();
      } catch (err) {}
    });

    heapScanBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const hits = scanHeapInt32(heapSearchInput.value, null);
      if (hits.length > 0 && !heapAddrInput.value) {
        heapAddrInput.value = '0x' + hits[0].toString(16);
      }
      heapResultEl.textContent = `Scan(${heapSearchInput.value}): ${hits.length} hits${hits.length ? ` [ex: 0x${hits[0].toString(16)}]` : ''}`;
      logDbg(heapResultEl.textContent, { force: true });
    });

    heapRefineBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const hits = scanHeapInt32(heapSearchInput.value, lastHeapHits);
      if (hits.length > 0) {
        heapAddrInput.value = '0x' + hits[0].toString(16);
      }
      heapResultEl.textContent = `Refinar(${heapSearchInput.value}): ${hits.length} hits${hits.length ? ` [0x${hits[0].toString(16)}]` : ''}`;
      logDbg(heapResultEl.textContent, { force: true });
    });

    heapWriteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const addrParsed = Number(heapAddrInput.value);
      if (Number.isNaN(addrParsed)) return;
      const ok = writeHeapInt32(addrParsed, heapNewValInput.value);
      heapResultEl.textContent = ok
        ? `Editado 0x${addrParsed.toString(16)} = ${Number(heapNewValInput.value) | 0}`
        : 'Falha ao editar endereço HEAP32.';
    });

    copyLootBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const txt = lootLogEl ? lootLogEl.textContent : '';
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).catch(() => {});
      }
    });

    clearLootBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      collectedHistory.length = 0;
      renderCollectedLog();
    });

    inspectBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      inspectGapsAndState();
    });

    const onCoordChange = () => {
      fixedX = Math.max(-100, Math.min(4000, Number(xInput.value) || 0));
      fixedY = Math.max(-100, Math.min(4000, Number(yInput.value) || 0));
      xInput.value = String(fixedX);
      yInput.value = String(fixedY);
      if (pointerMode === 'FIXED' && muAutoOn) {
        dispatchPointerAt(fixedX, fixedY);
      }
      touchLocalMeta('coords_change');
      syncUi();
    };

    xInput.addEventListener('change', onCoordChange);
    yInput.addEventListener('change', onCoordChange);

    logBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      logEnabled = !logEnabled;
      syncStatsUi();
    });

    resetBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      spaceCount = 0;
      spaceSkippedFilter = 0;
      spaceThrottledCount = 0;
      muAutoCount = 0;
      ptrCount = 0;
      extraCallCount = 0;
      editCount = 0;
      untrustedCount = 0;
      seenDropTypes.clear();
      if (window.__k7WsStats) {
        window.__k7WsStats.txCount = 0;
        window.__k7WsStats.rxCount = 0;
        window.__k7WsStats.txBytes = 0;
        window.__k7WsStats.rxBytes = 0;
      }
      syncStatsUi();
    });

    intervalInput.addEventListener('change', () => {
      const val = Math.max(30, Number(intervalInput.value) || 180);
      CONFIG.spaceIntervalMs = val;
      intervalInput.value = String(val);
      touchLocalMeta('interval_change');
      if (spaceOn) setAutoSpace(true);
    });

    const onKeyDown = (e) => {
      if (isEditableElement(e.target) || isEditableElement(document.activeElement)) {
        return;
      }
      if (e.code === 'Escape' && guideModalOpen) {
        setGuideModalOpen(false);
        return;
      }
      if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return;

      if (e.code === 'KeyX') {
        e.preventDefault();
        setBoth(!(muAutoOn && spaceOn));
      } else if (e.code === 'KeyA') {
        e.preventDefault();
        setMuAuto(!muAutoOn);
      } else if (e.code === 'KeyS') {
        e.preventDefault();
        setAutoSpace(!spaceOn);
      } else if (e.code === 'KeyB') {
        e.preventDefault();
        if (mainMenuInBlank) {
          closeMainMenuBlankWindow();
        } else {
          openMainMenuInBlankWindow();
        }
      } else if (e.code === 'KeyH') {
        e.preventDefault();
        setCollapsed(!collapsed);
      } else if (e.code === 'KeyP') {
        e.preventDefault();
        grabCurrentPointer();
      } else if (e.code === 'KeyR') {
        e.preventDefault();
        reloadMenu({ keepState: true });
      } else if (e.code === 'KeyG') {
        e.preventDefault();
        setGuideModalOpen(!guideModalOpen);
      } else if (e.code === 'KeyC') {
        e.preventDefault();
        setCharHudOpen(!charHudOpen);
      }
    };

    window.addEventListener('keydown', onKeyDown, true);

    window.__k7WamsCtrl = {
      both: setBoth,
      muAuto: setMuAuto,
      space: setAutoSpace,
      sendChat: sendChatMessage,
      sendChatQueue: sendChatSequence,
      resetCmd: () => sendChatMessage('/reset'),
      resetAutoCmd: (s = charBuildState.autoResetStr, a = charBuildState.autoResetAgi, v = charBuildState.autoResetVit, e = charBuildState.autoResetEne) =>
        sendChatMessage(`/reset auto ${s} ${a} ${v} ${e}`),
      suggestStats: suggestSmartDistribution,
      openBlankHud: openCharHudInBlankWindow,
      closeBlankHud: () => closeBlankWindowAndReturnToGame(true),
      openBlankMenu: openMainMenuInBlankWindow,
      closeBlankMenu: closeMainMenuBlankWindow,
      chatHistory: () => chatHistory.slice(),
      lastUpdate: () => localMeta.lastUpdate,
      meta: () => ({ ...localMeta }),
      pulseSpace: () => emitSingleSpaceKey(CONFIG.spaceHoldMs, true),
      setStrictFilter: (v) => {
        strictFilterMode = !!v;
        syncUi();
      },
      blockType: (t) => {
        const n = Number(t);
        if (Number.isFinite(n)) {
          blockedDropTypes.add(n);
          syncStatsUi();
        }
      },
      clearBlockedTypes: () => {
        blockedDropTypes.clear();
        syncStatsUi();
      },
      setSpaceProfile: applySpaceProfile,
      setMaxDistance: (n) => {
        maxCollectDistance = Math.max(1, Number(n) || 12);
        distInput.value = String(maxCollectDistance);
        syncUi();
      },
      setMaxSpacePps: (n) => {
        maxSafeSpacePps = Math.max(0, Number(n) || 0);
        ppsGuardInput.value = String(maxSafeSpacePps);
        syncUi();
      },
      setPointerMode,
      setAutoClick: setAutoClickMode,
      setClockScale,
      grabCoords: grabCurrentPointer,
      setCoords: (x, y) => {
        xInput.value = String(x);
        yInput.value = String(y);
        onCoordChange();
      },
      callWasm: callWasmFn,
      callWasmStr: callWasmWithCString,
      postToGame,
      charInfo: getCharacterInfo,
      collectedLog: () => collectedHistory.slice(),
      showCharHud: setCharHudOpen,
      openGuide: () => setGuideModalOpen(true),
      closeGuide: () => setGuideModalOpen(false),
      scanHeap: scanHeapInt32,
      writeHeap: writeHeapInt32,
      inspect: inspectGapsAndState,
      reload: (keepState = true) => reloadMenu({ keepState }),
      hide: () => setCollapsed(true),
      show: () => setCollapsed(false),
      toggleMenu: () => setCollapsed(!collapsed),
      setLog: (v) => {
        logEnabled = !!v;
        syncStatsUi();
      },
      resetStats: () => {
        spaceCount = 0;
        spaceSkippedFilter = 0;
        spaceThrottledCount = 0;
        muAutoCount = 0;
        ptrCount = 0;
        extraCallCount = 0;
        editCount = 0;
        untrustedCount = 0;
        syncStatsUi();
      },
      destroy: () => {
        isDestroying = true;
        clearStatQueue();
        setBoth(false);
        stopMuAutoRetry();
        stopSpaceTimers();
        stopBlankWatcher();
        stopMainMenuBlankWatcher();
        setAutoClickMode('OFF');
        setClockScale(1);
        stopPointerLoop();
        if (charHudTimerId) {
          clearInterval(charHudTimerId);
          charHudTimerId = null;
        }
        if (remountTimerId) {
          clearTimeout(remountTimerId);
          remountTimerId = null;
        }
        if (blankPopupWin && !blankPopupWin.closed) {
          try { blankPopupWin.close(); } catch (e) {}
        }
        if (mainMenuBlankWin && !mainMenuBlankWin.closed) {
          try { mainMenuBlankWin.close(); } catch (e) {}
        }
        blankPopupWin = null;
        mainMenuBlankWin = null;
        domObserver.disconnect();
        if (frame) {
          frame.removeEventListener('load', onFrameLoad);
        }
        window.removeEventListener('resize', onWindowResize);
        window.removeEventListener('mousemove', onHudDragMove);
        window.removeEventListener('mouseup', onHudDragEnd);
        window.removeEventListener('keydown', onKeyDown, true);
        window.removeEventListener('pointermove', onTrackPointer, true);
        window.removeEventListener('mousemove', onTrackPointer, true);
        ['keydown', 'keyup', 'pointerdown', 'mousedown', 'click'].forEach((evName) => {
          window.removeEventListener(evName, onUntrustedProbe, true);
        });
        if (root.parentNode) root.parentNode.removeChild(root);
        if (charHudEl.parentNode) charHudEl.parentNode.removeChild(charHudEl);
        if (modalBackdrop.parentNode) modalBackdrop.parentNode.removeChild(modalBackdrop);
        delete window.__k7WamsCtrl;
      }
    };
    window.wamsBot = window.__k7WamsCtrl;

    if (charHudOpen) setCharHudOpen(true);
    syncUi();
  };

  mountMenu(null);
})();
