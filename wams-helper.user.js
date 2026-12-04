// ==UserScript==
// @name         7WAMS Menu Flutuante (MuAuto + Auto-Space)
// @namespace    k7.wams.helper
// @version      1.8
// @description  Menu flutuante retrátil no topo com Guia JSON via GitHub, HUD do personagem, auditoria de lacunas de edição e funções completas WASM/JS
// @match        https://muonline.digitalsplace.com/client/*
// @updateURL    https://raw.githubusercontent.com/ksevendev/ksevendev/master/wams-helper.user.js
// @downloadURL  https://raw.githubusercontent.com/ksevendev/ksevendev/master/wams-helper.user.js
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(() => {
  const DEFAULT_CONFIG = {
    guideJsonUrl: 'https://raw.githubusercontent.com/ksevendev/ksevendev/master/wams-guide.json',
    spaceIntervalMs: 180,
    spaceHoldMs: 45,
    pointerPulseMs: 250,
    autoClickIntervalMs: 150,
    charHudRefreshMs: 1200,
    startCollapsed: true,
    startLogEnabled: false,
    startExtrasOpen: false,
    startCharHudOpen: false,
    pointerMode: 'OFF', // 'OFF' | 'KEEP' | 'FIXED'
    fixedX: 640,
    fixedY: 360
  };

  // Fallback local caso wams-guide.json ainda não esteja publicado no GitHub
  const FALLBACK_GUIDE_JSON = {
    title: '7WAMS Control — Guia Operacional & Auditoria',
    version: '1.8 (Fallback Local)',
    updatedAt: '2026-12-03',
    notice: 'Publique wams-guide.json no repositório ksevendev para atualizar este modal remotamente sem editar o script.',
    sections: [
      {
        heading: 'Atalhos Rápidos',
        items: [
          { key: 'Alt + Shift + H', desc: 'Mostrar ou ocultar o menu superior' },
          { key: 'Alt + Shift + X', desc: 'Ativar/Desativar TUDO (MuAuto + Auto-Space)' },
          { key: 'Alt + Shift + A', desc: 'Ativar/Desativar apenas MuAuto' },
          { key: 'Alt + Shift + S', desc: 'Ativar/Desativar apenas Auto-Space' },
          { key: 'Alt + Shift + P', desc: 'Capturar posição atual do ponteiro para X e Y' },
          { key: 'Alt + Shift + C', desc: 'Abrir/Fechar HUD do Personagem na tela' },
          { key: 'Alt + Shift + G', desc: 'Abrir/Fechar este Modal de Guia (GitHub JSON)' },
          { key: 'Alt + Shift + R', desc: 'Recarregar menu sem F5 mantendo estado' }
        ]
      },
      {
        heading: 'Modos de Ponteiro & WASM',
        items: [
          { key: 'Ponteiro: MANTER', desc: 'Fixa o ponteiro onde estava no instante em que MuAuto ligou.' },
          { key: 'Ponteiro: FIXO', desc: 'Envia eventos de ponteiro continuamente para (X, Y) configurado.' },
          { key: 'Cur 640x480', desc: 'Converte X,Y da tela para escala interna 640x480 e chama _mu_cursor.' }
        ]
      },
      {
        heading: 'Lacunas de Edição & Auditoria Servidor',
        items: [
          { key: 'Storage / HWID', desc: 'Permite editar mu97k-hwid e chaves locais para validar vínculo de sessão.' },
          { key: 'Heap Scan / Edit', desc: 'Busca valores Int32 na memória linear WASM (HEAP32) para testar proteção autoritativa.' },
          { key: 'Clock & AutoClick', desc: 'Testa detecção de Speed Hack e rate-limit de pacotes no servidor.' }
        ]
      }
    ]
  };

  // --- Hook único de WebSocket para telemetria passiva de pacotes (TX/RX/PPS) ---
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

  const mountMenu = (preservedState = null) => {
    if (window.__k7WamsCtrl) {
      window.__k7WamsCtrl.destroy();
    }

    const CONFIG = {
      ...DEFAULT_CONFIG,
      ...(preservedState
        ? {
            spaceIntervalMs: preservedState.spaceIntervalMs,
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
    let autoClickMode = 'OFF'; // 'OFF' | 'L' | 'R'
    let clockScale = 1;
    let collapsed = CONFIG.startCollapsed;
    let logEnabled = CONFIG.startLogEnabled;
    let extrasOpen = CONFIG.startExtrasOpen;
    let charHudOpen = CONFIG.startCharHudOpen;
    let guideModalOpen = false;
    let cachedGuideData = null;

    let pointerMode = CONFIG.pointerMode; // 'OFF' | 'KEEP' | 'FIXED'
    let fixedX = CONFIG.fixedX;
    let fixedY = CONFIG.fixedY;
    let anchoredX = null;
    let anchoredY = null;
    let lastPointerX = preservedState?.lastPointerX ?? null;
    let lastPointerY = preservedState?.lastPointerY ?? null;
    let liveLabelEl = null;
    let gapReportEl = null;
    let heapResultEl = null;
    let lastHeapHits = [];

    let spaceTimerId = null;
    let pointerTimerId = null;
    let clickTimerId = null;
    let charHudTimerId = null;
    let remountTimerId = null;
    let isDestroying = false;

    let spaceCount = preservedState?.spaceCount ?? 0;
    let muAutoCount = preservedState?.muAutoCount ?? 0;
    let ptrCount = preservedState?.ptrCount ?? 0;
    let extraCallCount = preservedState?.extraCallCount ?? 0;
    let editCount = preservedState?.editCount ?? 0;
    let untrustedCount = 0;
    let lastUntrustedLogAt = 0;
    let lastExtraLogAt = 0;

    // Hook reversível de speed-clock (performance.now)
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
      logDbg(`Clock scale ajustado para ${clockScale}x`, { force: true });
    };

    const logDbg = (msg, { force = false } = {}) => {
      if (!logEnabled) return;
      const now = origPerfNow();
      if (!force && now - lastExtraLogAt < 120) return;
      lastExtraLogAt = now;
      console.log(`[WAMS v1.8] ${msg}`);
    };

    const getGameWindow = () => (frame && frame.contentWindow ? frame.contentWindow : window);
    const getGameDoc = () => (frame && frame.contentDocument ? frame.contentDocument : document);
    const getModule = () => {
      const gw = getGameWindow();
      if (gw && gw.Module) return gw.Module;
      if (typeof Module !== 'undefined') return Module;
      return null;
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
      const fn = mod && typeof mod[fnName] === 'function' ? mod[fnName] : null;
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
      const fn = mod && typeof mod[fnName] === 'function' ? mod[fnName] : null;
      const mallocFn = typeof _malloc === 'function' ? _malloc : (gw && typeof gw._malloc === 'function' ? gw._malloc : null);
      const freeFn = typeof _free === 'function' ? _free : (gw && typeof gw._free === 'function' ? gw._free : null);
      const heapU8 = (gw && gw.HEAPU8) || (typeof HEAPU8 !== 'undefined' ? HEAPU8 : (mod && mod.HEAPU8));

      if (!fn) {
        logDbg(`Função ${fnName} indisponível.`, { force: true });
        return null;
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

    // --- Leitura estruturada dos dados do personagem (_mu_ident + Module) ---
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

      const autoWasm = mod && typeof mod._mu_auto_attack_get === 'function' ? mod._mu_auto_attack_get() : null;
      const sceneFlag = mod && typeof mod._mu_scene_flag === 'function' ? mod._mu_scene_flag() : null;
      let hwid = '';
      try { hwid = localStorage.getItem('mu97k-hwid') || ''; } catch (e) {}

      const wsSt = window.__k7WsStats || { txCount: 0, rxCount: 0, ppsWindow: [] };
      const now = origPerfNow();
      const pps = wsSt.ppsWindow ? wsSt.ppsWindow.filter((t) => now - t <= 1000).length : 0;

      return {
        raw,
        ...parsed,
        autoWasm,
        sceneFlag,
        hwid,
        tx: wsSt.txCount || 0,
        rx: wsSt.rxCount || 0,
        pps,
        clockScale,
        runtime: gw.muRuntime ? 1 : 0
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
      const gw = getGameWindow();
      gw.postMessage(payload, location.origin);
      extraCallCount++;
      logDbg(`postMessage ${JSON.stringify(payload)}`, { force: true });
      syncStatsUi();
    };

    // --- Scanner e Editor de Heap WASM (Int32) para testar lacunas de edição ---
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

      const summary = [
        `char:"${info.char || '-'}" acc:"${info.account || '-'}" map:"${info.map || '-'}" scene:"${info.scene || '-'}"`,
        `rt:${info.runtime} autoWasm:${info.autoWasm ?? 'n/a'} sceneFlag:${info.sceneFlag ?? 'n/a'} clock:${clockScale}x`,
        `brMouse:${brMouse} lock:${ptrLock} | ${mlInfo}`,
        `WS: TX=${info.tx} RX=${info.rx} PPS=${info.pps}`,
        `hwid: ${info.hwid || '(vazio)'}`,
        `canvas:${rect ? `${Math.round(rect.width)}x${Math.round(rect.height)}` : 'n/a'} (base 640x480)`,
        `lacunas EDIT: localStorage(hwid) | HEAP32/HEAPU8 linear aberto | Browser.mouseX/Y | postMessage sem source`
      ].join('\n');

      if (gapReportEl) {
        gapReportEl.textContent = summary;
      }
      logDbg(`Inspect:\n${summary}`, { force: true });
      return info;
    };

    // --- Lógica principal de comunicação e teclas ---
    const sendMuAuto = (on) => {
      const val = on ? 1 : 0;
      const win = getGameWindow();
      win.postMessage({ type: 'mu-auto', on: val }, location.origin);
      muAutoCount++;
      logDbg(`postMessage mu-auto=${val} (total=${muAutoCount})`, { force: true });
    };

    const pressSpaceOnce = () => {
      const target = getGameTarget();
      const opts = {
        key: ' ',
        code: 'Space',
        keyCode: 32,
        which: 32,
        bubbles: true,
        cancelable: true
      };

      target.dispatchEvent(new KeyboardEvent('keydown', opts));
      setTimeout(() => {
        target.dispatchEvent(new KeyboardEvent('keyup', opts));
      }, CONFIG.spaceHoldMs);

      spaceCount++;
      if (logEnabled && (spaceCount <= 10 || spaceCount % 25 === 0)) {
        logDbg(`Space disparado #${spaceCount}`, { force: true });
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

    // --- HUD Flutuante do Personagem na Tela (Canto Superior Esquerdo) ---
    const charHudEl = document.createElement('div');
    charHudEl.id = 'k7CharHud';
    Object.assign(charHudEl.style, {
      position: 'fixed',
      top: '16px',
      left: '16px',
      zIndex: '2147483646',
      minWidth: '220px',
      maxWidth: '300px',
      padding: '10px 12px',
      borderRadius: '10px',
      background: 'rgba(13, 17, 23, 0.92)',
      backdropFilter: 'blur(8px)',
      border: '1px solid rgba(56, 189, 248, 0.35)',
      color: '#e6edf3',
      fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
      fontSize: '11px',
      boxShadow: '0 8px 24px rgba(0,0,0,0.55)',
      display: charHudOpen ? 'flex' : 'none',
      flexDirection: 'column',
      gap: '6px',
      userSelect: 'none'
    });

    const hudHeader = document.createElement('div');
    Object.assign(hudHeader.style, {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      borderBottom: '1px solid rgba(255,255,255,0.1)',
      paddingBottom: '4px',
      fontWeight: '800',
      fontSize: '10px',
      color: '#38bdf8',
      letterSpacing: '0.6px'
    });
    const hudTitle = document.createElement('span');
    hudTitle.textContent = 'PERSONAGEM & SESSÃO';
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
    hudHeader.append(hudTitle, hudCloseBtn);

    const hudBody = document.createElement('div');
    Object.assign(hudBody.style, {
      display: 'grid',
      gridTemplateColumns: '76px 1fr',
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
    const hudAccVal = makeHudRow('Conta:');
    const hudMapVal = makeHudRow('Mapa:');
    const hudSceneVal = makeHudRow('Cena:');
    const hudAutoVal = makeHudRow('MuAuto/WASM:');
    const hudNetVal = makeHudRow('Rede/Clock:');
    const hudHwidVal = makeHudRow('HWID:');

    charHudEl.append(hudHeader, hudBody);
    stage.appendChild(charHudEl);

    const refreshCharHud = () => {
      if (!charHudOpen) return;
      const info = getCharacterInfo();
      hudCharVal.textContent = info.char || '(não logado)';
      hudAccVal.textContent = info.account || '-';
      hudMapVal.textContent = info.map || '-';
      hudSceneVal.textContent = `${info.scene || '-'} (flag=${info.sceneFlag ?? '-'})`;
      hudAutoVal.textContent = `UI=${muAutoOn ? 'ON' : 'OFF'} | WASM=${info.autoWasm ?? '-'}`;
      hudNetVal.textContent = `TX:${info.tx} RX:${info.rx} (${info.pps} pps) | ${info.clockScale}x`;
      hudHwidVal.textContent = info.hwid ? `${info.hwid.slice(0, 17)}...` : '(vazio)';
      hudHwidVal.title = info.hwid || '';
    };

    const setCharHudOpen = (open) => {
      charHudOpen = !!open;
      charHudEl.style.display = charHudOpen ? 'flex' : 'none';
      if (charHudTimerId) {
        clearInterval(charHudTimerId);
        charHudTimerId = null;
      }
      if (charHudOpen) {
        refreshCharHud();
        charHudTimerId = setInterval(refreshCharHud, CONFIG.charHudRefreshMs);
      }
      syncUi();
    };

    hudCloseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setCharHudOpen(false);
    });

    // --- Modal de Guia Remoto via GitHub JSON ---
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

      modalTitleEl.textContent = `${g.title || 'Guia 7WAMS'} (${g.version || 'v1.8'})`;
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
        `Fonte: ${sourceTag} | Página: ${location.pathname} | Char: ${charInfo.char || 'N/A'} | Mapa: ${charInfo.map || 'N/A'} | Ponteiro: ${pointerMode} (${fixedX},${fixedY})`;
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

    // --- Construção do Menu Flutuante Retrátil no TOPO ---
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
      width: '286px',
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

    // Aba superior (Show / Hide) na borda inferior do painel no topo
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
    headerTitle.textContent = '7WAMS v1.8';

    const topBtnGroup = document.createElement('div');
    Object.assign(topBtnGroup.style, { display: 'flex', gap: '4px' });

    const makeTopPill = (txt, title, bg, border, color) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = txt;
      b.title = title;
      Object.assign(b.style, {
        padding: '2px 6px',
        borderRadius: '4px',
        border: `1px solid ${border}`,
        background: bg,
        color,
        fontSize: '9px',
        fontWeight: '700',
        cursor: 'pointer'
      });
      return b;
    };

    const guideBtn = makeTopPill('GUIA', 'Abrir Modal de Guia (GitHub JSON) - Alt+Shift+G', '#1e3a8a', 'rgba(96,165,250,0.45)', '#93c5fd');
    const charHudBtn = makeTopPill('CHAR', 'Exibir HUD do Personagem na tela - Alt+Shift+C', '#134e4a', 'rgba(45,212,191,0.45)', '#5eead4');
    const reloadBtn = makeTopPill('RELOAD', 'Atualizar menu sem F5 - Alt+Shift+R', '#083344', 'rgba(34,211,238,0.35)', '#67e8f9');

    topBtnGroup.append(guideBtn, charHudBtn, reloadBtn);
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
      inp.addEventListener('keydown', (e) => e.stopPropagation());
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
    intervalInput.addEventListener('keydown', (e) => e.stopPropagation());
    intervalWrap.appendChild(intervalInput);

    // --- Seção completa: TODAS as funções + Lacunas de Edição ---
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
      inp.addEventListener('keydown', (e) => e.stopPropagation());
      return inp;
    };

    // 1. Entrada & Mira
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

    // 2. Automação, Cena, Mundo & HUD
    const secGame = makeSecTitle('2. AUTO, CENA, MUNDO & HUD');
    const gGame = makeGrid(2);
    const autoAtk1Btn = makeSmallBtn('AutoAtk 1', '_mu_auto_attack(1)');
    const autoAtk0Btn = makeSmallBtn('AutoAtk 0', '_mu_auto_attack(0)');
    const autoGetBtn = makeSmallBtn('AutoGet', '_mu_auto_attack_get()');
    const sceneFlagBtn = makeSmallBtn('SceneFlag', '_mu_scene_flag()');
    const enterWorldBtn = makeSmallBtn('EnterWorld', '_mu_enter_world(1)');
    const minimapBtn = makeSmallBtn('Minimap', '_mu_minimap_toggle()');
    const flushMeshBtn = makeSmallBtn('MeshFlush', '_mu_mesh_flush()');
    const identBtn = makeSmallBtn('Char Info', 'Lê _mu_ident() e exibe no HUD/Diagnóstico');
    gGame.append(autoAtk1Btn, autoAtk0Btn, autoGetBtn, sceneFlagBtn, enterWorldBtn, minimapBtn, flushMeshBtn, identBtn);

    // 3. Servidor & Chat
    const secSrvChat = makeSecTitle('3. SERVIDOR & CHAT');
    const srvChatRow = document.createElement('div');
    Object.assign(srvChatRow.style, { display: 'flex', gap: '4px', alignItems: 'center' });
    const srvIdxInput = makeParamInput('srvIdx', '0', '44px');
    const pickSrvBtn = makeSmallBtn('PickSrv', '_mu_pick_server(idx)');
    const listSrvBtn = makeSmallBtn('ListSrv', '_mu_list_servers()');
    srvChatRow.append(srvIdxInput, pickSrvBtn, listSrvBtn);

    const chatRow = document.createElement('div');
    Object.assign(chatRow.style, { display: 'flex', gap: '4px', alignItems: 'center' });
    const chatInput = makeParamInput('texto / comando chat', '/info');
    const chatSendBtn = makeSmallBtn('Chat', '_mu_chat(str)');
    chatRow.append(chatInput, chatSendBtn);

    // 4. Rede, Áudio/Visibilidade & MainLoop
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

    // 5. Vetores de Teste Anti-Hack / Auditoria Servidor
    const secHack = makeSecTitle('5. TESTES ANTI-HACK / AUDITORIA');
    const gHack = makeGrid(2);
    const autoClickBtn = makeSmallBtn('AutoClick: OFF', 'Spam controlado de L/R button');
    const clockBtn = makeSmallBtn('Clock: 1x', 'Escala performance.now (1x / 1.5x / 2x)');
    const resetHwidBtn = makeSmallBtn('Reset HWID', 'Remove mu97k-hwid do localStorage', '#3b1818');
    const credTestBtn = makeSmallBtn('Cred Test', 'Envia postMessage mu-login de teste');
    gHack.append(autoClickBtn, clockBtn, resetHwidBtn, credTestBtn);

    // 6. postMessage & Fatal Test
    const secMsg = makeSecTitle('6. POSTMESSAGE & FATAL OVERLAY');
    const gMsg = makeGrid(2);
    const msgAuto1Btn = makeSmallBtn('Msg mu-auto:1', 'postMessage mu-auto on=1');
    const msgAuto0Btn = makeSmallBtn('Msg mu-auto:0', 'postMessage mu-auto on=0');
    const fatalCodeInput = makeParamInput('código (crash/network/oom/webgl)', 'crash');
    const fatalTestBtn = makeSmallBtn('FatalTest', 'postMessage mu-fatal-test', '#3b1818');
    gMsg.append(msgAuto1Btn, msgAuto0Btn, fatalCodeInput, fatalTestBtn);

    // 7. Lacunas de "EDITAR" (Storage + Memória Linear WASM HEAP32)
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

    // 8. Observador de Estado & Lacunas
    const secGap = makeSecTitle('8. OBSERVADOR DE ESTADO & LACUNAS');
    const inspectBtn = makeSmallBtn('Atualizar Diagnóstico & Lacunas', 'Lê Module, WebSocket, HWID, Browser e lacunas', '#1e3a5f');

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
    gapReportEl.textContent = 'Clique em "Atualizar Diagnóstico & Lacunas" para auditar.';

    extrasBox.append(
      secInput, gInput, stickRow,
      secGame, gGame,
      secSrvChat, srvChatRow, chatRow,
      secSys, gSys,
      secHack, gHack,
      secMsg, gMsg,
      secEdit, storageRow, heapScanRow, heapWriteRow, heapResultEl,
      secGap, inspectBtn, gapReportEl
    );

    // Contadores + Log + CLR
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

    const hint = document.createElement('div');
    hint.textContent = 'Menu: Alt+Shift+H • Guia: Alt+Shift+G • Char: Alt+Shift+C';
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
      ptrRow.btn,
      captureBar,
      coordsRow,
      intervalWrap,
      extrasToggleBtn.btn,
      extrasBox,
      telemetryBox,
      hint
    );

    // Painel acima e aba Show/Hide logo abaixo, centralizados no topo
    root.append(panel, tabBtn);
    stage.appendChild(root);

    // --- Atualização de Estado e UI ---
    const styleBtnState = (el, isOn, activeBg, activeBorder) => {
      el.style.background = isOn ? activeBg : '#21262d';
      el.style.borderColor = isOn ? activeBorder : 'rgba(255,255,255,0.14)';
      el.setAttribute('aria-pressed', isOn ? 'true' : 'false');
    };

    const syncStatsUi = () => {
      const wsTx = window.__k7WsStats ? window.__k7WsStats.txCount : 0;
      statsText.textContent = `SP:${spaceCount} AU:${muAutoCount} PT:${ptrCount} ED:${editCount} TX:${wsTx}`;
      logBtn.textContent = logEnabled ? 'LOG:ON' : 'LOG:OFF';
      logBtn.style.background = logEnabled ? '#0e7490' : '#21262d';
      logBtn.style.borderColor = logEnabled ? '#22d3ee' : 'rgba(255,255,255,0.16)';
    };

    const syncTopCollapseOffset = () => {
      if (collapsed) {
        const panelHeight = panel.offsetHeight || 295;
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
      spaceRow.left.textContent = spaceOn ? 'Auto-Space: ON' : 'Auto-Space: OFF';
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
      logDbg(`Coordenada capturada: (${fixedX}, ${fixedY})`, { force: true });
      syncUi();
      return { x: fixedX, y: fixedY };
    };

    const setMuAuto = (on) => {
      muAutoOn = !!on;
      if (muAutoOn) {
        if (pointerMode === 'KEEP') {
          anchoredX = lastPointerX ?? fixedX;
          anchoredY = lastPointerY ?? fixedY;
        }
        sendMuAuto(true);
        syncPointerLoop();
        applyPointerPolicy(true);
      } else {
        stopPointerLoop();
        anchoredX = null;
        anchoredY = null;
        sendMuAuto(false);
      }
      refreshCharHud();
      syncUi();
    };

    const setAutoSpace = (on) => {
      spaceOn = !!on;
      if (spaceTimerId) {
        clearInterval(spaceTimerId);
        spaceTimerId = null;
      }
      if (spaceOn) {
        pressSpaceOnce();
        spaceTimerId = setInterval(pressSpaceOnce, CONFIG.spaceIntervalMs);
      }
      syncUi();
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
      mountMenu(snap);
    };

    const scheduleAutoRemount = () => {
      if (isDestroying || remountTimerId) return;
      remountTimerId = setTimeout(() => {
        remountTimerId = null;
        if (isDestroying) return;
        if (!document.getElementById('k7WamsDock')) {
          mountMenu(snapshotState());
        }
      }, 180);
    };

    const domObserver = new MutationObserver(() => {
      if (!isDestroying && !document.getElementById('k7WamsDock')) {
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

    // --- Eventos principais ---
    tabBtn.addEventListener('click', (e) => { e.stopPropagation(); setCollapsed(!collapsed); });
    guideBtn.addEventListener('click', (e) => { e.stopPropagation(); setGuideModalOpen(!guideModalOpen); });
    charHudBtn.addEventListener('click', (e) => { e.stopPropagation(); setCharHudOpen(!charHudOpen); });
    reloadBtn.addEventListener('click', (e) => { e.stopPropagation(); reloadMenu({ keepState: true }); });
    bothRow.btn.addEventListener('click', (e) => { e.stopPropagation(); setBoth(!(muAutoOn && spaceOn)); });
    autoRow.btn.addEventListener('click', (e) => { e.stopPropagation(); setMuAuto(!muAutoOn); });
    spaceRow.btn.addEventListener('click', (e) => { e.stopPropagation(); setAutoSpace(!spaceOn); });
    ptrRow.btn.addEventListener('click', (e) => { e.stopPropagation(); cyclePointerMode(); });
    grabBtn.addEventListener('click', (e) => { e.stopPropagation(); grabCurrentPointer(); });

    extrasToggleBtn.btn.addEventListener('click', (e) => {
      e.stopPropagation();
      extrasOpen = !extrasOpen;
      if (extrasOpen) inspectGapsAndState();
      syncUi();
    });

    // --- Eventos de todas as funções extras ---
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
      callWasmWithCString('_mu_chat', chatInput.value);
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

    // --- Eventos das Lacunas de EDITAR ---
    stSetBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const k = String(stKeyInput.value || '').trim();
      if (!k) return;
      try {
        localStorage.setItem(k, String(stValInput.value || ''));
        editCount++;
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
      muAutoCount = 0;
      ptrCount = 0;
      extraCallCount = 0;
      editCount = 0;
      untrustedCount = 0;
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
      if (spaceOn) setAutoSpace(true);
    });

    const onKeyDown = (e) => {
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
        muAutoCount = 0;
        ptrCount = 0;
        extraCallCount = 0;
        editCount = 0;
        untrustedCount = 0;
        syncStatsUi();
      },
      destroy: () => {
        isDestroying = true;
        setBoth(false);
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
        domObserver.disconnect();
        if (frame) {
          frame.removeEventListener('load', onFrameLoad);
        }
        window.removeEventListener('resize', onWindowResize);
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
