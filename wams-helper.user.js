// ==UserScript==
// @name         7WAMS Menu Flutuante (MuAuto + Auto-Space)
// @namespace    k7.wams.helper
// @version      1.5
// @description  Menu flutuante retrátil para MuAuto e Auto-Space com captura rápida, reload sem F5 e auto-remontagem
// @match        https://muonline.digitalsplace.com/client/*
// @updateURL    https://raw.githubusercontent.com/ksevendev/ksevendev/master/wams-helper.user.js
// @downloadURL  https://raw.githubusercontent.com/ksevendev/ksevendev/master/wams-helper.user.js
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(() => {
  const DEFAULT_CONFIG = {
    spaceIntervalMs: 180,
    spaceHoldMs: 45,
    pointerPulseMs: 250,
    startCollapsed: true,
    startLogEnabled: false,
    startExtrasOpen: false,
    pointerMode: 'OFF', // 'OFF' | 'KEEP' | 'FIXED'
    fixedX: 640,
    fixedY: 360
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
            startCollapsed: preservedState.collapsed,
            startLogEnabled: preservedState.logEnabled,
            startExtrasOpen: preservedState.extrasOpen,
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
    let collapsed = CONFIG.startCollapsed;
    let logEnabled = CONFIG.startLogEnabled;
    let extrasOpen = CONFIG.startExtrasOpen;

    let pointerMode = CONFIG.pointerMode; // 'OFF' | 'KEEP' | 'FIXED'
    let fixedX = CONFIG.fixedX;
    let fixedY = CONFIG.fixedY;
    let anchoredX = null;
    let anchoredY = null;
    let lastPointerX = preservedState?.lastPointerX ?? null;
    let lastPointerY = preservedState?.lastPointerY ?? null;
    let liveLabelEl = null;
    let gapReportEl = null;

    let spaceTimerId = null;
    let pointerTimerId = null;
    let remountTimerId = null;
    let isDestroying = false;

    let spaceCount = preservedState?.spaceCount ?? 0;
    let muAutoCount = preservedState?.muAutoCount ?? 0;
    let ptrCount = preservedState?.ptrCount ?? 0;
    let extraCallCount = preservedState?.extraCallCount ?? 0;
    let untrustedCount = 0;
    let lastUntrustedLogAt = 0;
    let lastExtraLogAt = 0;

    const logDbg = (msg, { force = false } = {}) => {
      if (!logEnabled) return;
      const now = performance.now();
      if (!force && now - lastExtraLogAt < 120) return;
      lastExtraLogAt = now;
      console.log(`[WAMS v1.5] ${msg}`);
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
      const now = performance.now();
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

    // --- Wrapper genérico para qualquer função exportada do Module ---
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

    // Helper seguro para passar string C em HEAP quando há _malloc disponível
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

    const readMuIdentSafe = () => {
      const mod = getModule();
      const gw = getGameWindow();
      const heapU8 = (gw && gw.HEAPU8) || (typeof HEAPU8 !== 'undefined' ? HEAPU8 : (mod && mod.HEAPU8));
      if (!mod || typeof mod._mu_ident !== 'function' || !heapU8) return null;
      try {
        const ptr = mod._mu_ident();
        if (!ptr) return '';
        let s = '';
        for (let i = ptr; i < ptr + 79 && heapU8[i]; i++) {
          s += String.fromCharCode(heapU8[i]);
        }
        return s;
      } catch (e) {
        return null;
      }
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

    const inspectGapsAndState = () => {
      const gw = getGameWindow();
      const mod = getModule();
      const canvas = getGameTarget();
      const rect = canvas && canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : null;

      const autoWasm = mod && typeof mod._mu_auto_attack_get === 'function' ? mod._mu_auto_attack_get() : 'N/A';
      const sceneFlag = mod && typeof mod._mu_scene_flag === 'function' ? mod._mu_scene_flag() : 'N/A';
      const identRaw = readMuIdentSafe();
      const hasMiniaudio = !!gw.miniaudio;
      const hasCred = !!gw.muCred;
      const runtimeFlag = gw.muRuntime ? 1 : 0;

      const brObj = gw.Browser || (typeof Browser !== 'undefined' ? Browser : null);
      const brMouse = brObj ? `${Math.round(brObj.mouseX || 0)},${Math.round(brObj.mouseY || 0)}` : 'n/a';
      const ptrLock = brObj ? !!brObj.pointerLock : false;

      const mlObj = gw.MainLoop || (typeof MainLoop !== 'undefined' ? MainLoop : null);
      const mlInfo = mlObj ? `mode:${mlObj.timingMode} frame:${mlObj.currentFrameNumber}` : 'n/a';

      const summary = [
        `rt:${runtimeFlag} autoWasm:${autoWasm} scene:${sceneFlag} ident:"${identRaw ?? 'n/a'}"`,
        `brMouse:${brMouse} lock:${ptrLock} | ${mlInfo}`,
        `canvas:${rect ? `${Math.round(rect.width)}x${Math.round(rect.height)}` : 'n/a'} (base 640x480)`,
        `lacunas: msgSemSourceCheck | isTrustedLivre(${untrustedCount}) | audio5Hz:${hasMiniaudio ? 'on' : 'off'} | credGlobal:${hasCred ? 'sim' : 'nao'}`
      ].join('\n');

      if (gapReportEl) {
        gapReportEl.textContent = summary;
      }
      logDbg(`Inspect:\n${summary}`, { force: true });
      return { runtimeFlag, autoWasm, sceneFlag, identRaw, brMouse, ptrLock, hasMiniaudio, hasCred, untrustedCount };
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

    // --- Construção do Menu Flutuante Retrátil ---
    const root = document.createElement('div');
    root.id = 'k7WamsDock';
    Object.assign(root.style, {
      position: 'fixed',
      top: '16px',
      right: '0',
      zIndex: '2147483647',
      display: 'flex',
      alignItems: 'stretch',
      fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
      transition: 'transform 0.24s cubic-bezier(0.22, 1, 0.36, 1)',
      userSelect: 'none'
    });

    const tabBtn = document.createElement('button');
    tabBtn.type = 'button';
    tabBtn.title = 'Mostrar/Ocultar Menu (Alt + Shift + H)';
    Object.assign(tabBtn.style, {
      width: '28px',
      minHeight: '42px',
      border: '1px solid rgba(255,255,255,0.18)',
      borderRight: 'none',
      borderRadius: '10px 0 0 10px',
      background: '#161b22',
      color: '#e6edf3',
      cursor: 'pointer',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '4px',
      padding: '6px 0',
      fontSize: '12px',
      fontWeight: '700',
      boxShadow: '-4px 4px 14px rgba(0,0,0,0.45)'
    });

    const tabArrow = document.createElement('span');
    const tabDot = document.createElement('span');
    Object.assign(tabDot.style, {
      width: '7px',
      height: '7px',
      borderRadius: '50%',
      background: '#6e7681',
      transition: 'background 0.2s'
    });
    tabBtn.append(tabArrow, tabDot);

    const panel = document.createElement('div');
    Object.assign(panel.style, {
      width: '264px',
      maxHeight: '90vh',
      overflowY: 'auto',
      background: 'rgba(22, 27, 34, 0.96)',
      backdropFilter: 'blur(8px)',
      border: '1px solid rgba(255,255,255,0.18)',
      borderRight: 'none',
      padding: '12px',
      color: '#e6edf3',
      display: 'flex',
      flexDirection: 'column',
      gap: '8px',
      boxShadow: '-6px 8px 22px rgba(0,0,0,0.55)'
    });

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
    headerTitle.textContent = 'WAMS CONTROL v1.5';

    const reloadBtn = document.createElement('button');
    reloadBtn.type = 'button';
    reloadBtn.textContent = 'RELOAD';
    reloadBtn.title = 'Atualizar menu na hora sem F5 (Alt + Shift + R)';
    Object.assign(reloadBtn.style, {
      padding: '2px 6px',
      borderRadius: '4px',
      border: '1px solid rgba(34, 211, 238, 0.35)',
      background: '#083344',
      color: '#67e8f9',
      fontSize: '9px',
      fontWeight: '700',
      cursor: 'pointer',
      letterSpacing: '0.4px'
    });

    header.append(headerTitle, reloadBtn);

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
        width: '72px',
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
      width: '72px',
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

    // --- Seção completa: TODAS as funções + Lacunas ---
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

    // 1. Entrada & Mira (_mu_lbutton, _mu_rbutton, _mu_cursor, _mu_stick, _mu_key)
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
    const sxInput = makeParamInput('stickX (-100..100)', '0', '54px');
    const syInput = makeParamInput('stickY (-100..100)', '0', '54px');
    const vkInput = makeParamInput('vk (ex: 32)', '32', '42px');
    const chInput = makeParamInput('ch (ex: 32)', '32', '42px');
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
    const identBtn = makeSmallBtn('Ident', '_mu_ident() + heap');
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

    // 5. postMessage & Fatal Test
    const secMsg = makeSecTitle('5. POSTMESSAGE & FATAL OVERLAY');
    const gMsg = makeGrid(2);
    const msgAuto1Btn = makeSmallBtn('Msg mu-auto:1', 'postMessage mu-auto on=1');
    const msgAuto0Btn = makeSmallBtn('Msg mu-auto:0', 'postMessage mu-auto on=0');
    const fatalCodeInput = makeParamInput('código (crash/network/oom/webgl)', 'crash');
    const fatalTestBtn = makeSmallBtn('FatalTest', 'postMessage mu-fatal-test', '#3b1818');
    gMsg.append(msgAuto1Btn, msgAuto0Btn, fatalCodeInput, fatalTestBtn);

    // 6. Observador de Estado & Lacunas
    const secGap = makeSecTitle('6. OBSERVADOR DE ESTADO & LACUNAS');
    const inspectBtn = makeSmallBtn('Atualizar Diagnóstico & Lacunas', 'Lê Module, Browser, MainLoop e lacunas do shell', '#1e3a5f');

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
    gapReportEl.textContent = 'Abra ou clique em "Atualizar Diagnóstico & Lacunas".';

    extrasBox.append(
      secInput, gInput, stickRow,
      secGame, gGame,
      secSrvChat, srvChatRow, chatRow,
      secSys, gSys,
      secMsg, gMsg,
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
      fontSize: '9.5px',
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
    hint.textContent = 'Pegar: Alt+Shift+P • Reload: Alt+Shift+R';
    Object.assign(hint.style, {
      fontSize: '10px',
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
    root.append(tabBtn, panel);
    stage.appendChild(root);

    // --- Atualização de Estado e UI ---
    const styleBtnState = (el, isOn, activeBg, activeBorder) => {
      el.style.background = isOn ? activeBg : '#21262d';
      el.style.borderColor = isOn ? activeBorder : 'rgba(255,255,255,0.14)';
      el.setAttribute('aria-pressed', isOn ? 'true' : 'false');
    };

    const syncStatsUi = () => {
      statsText.textContent = `SP:${spaceCount} AU:${muAutoCount} PT:${ptrCount} EX:${extraCallCount} UT:${untrustedCount}`;
      logBtn.textContent = logEnabled ? 'LOG:ON' : 'LOG:OFF';
      logBtn.style.background = logEnabled ? '#0e7490' : '#21262d';
      logBtn.style.borderColor = logEnabled ? '#22d3ee' : 'rgba(255,255,255,0.16)';
    };

    const syncUi = () => {
      const anyOn = muAutoOn || spaceOn;
      const bothOn = muAutoOn && spaceOn;

      bothRow.left.textContent = bothOn ? 'TUDO: ON' : 'TUDO: OFF';
      autoRow.left.textContent = muAutoOn ? 'MuAuto: ON' : 'MuAuto: OFF';
      spaceRow.left.textContent = spaceOn ? 'Auto-Space: ON' : 'Auto-Space: OFF';
      extrasToggleBtn.left.textContent = extrasOpen ? 'Todas Funções & Lacunas: ON' : 'Todas Funções & Lacunas: OFF';
      extrasBox.style.display = extrasOpen ? 'flex' : 'none';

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

      tabDot.style.background = anyOn ? '#22d3ee' : '#6e7681';
      tabArrow.textContent = collapsed ? '◀' : '▶';
      root.style.transform = collapsed ? 'translateX(264px)' : 'translateX(0)';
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
      pointerMode,
      fixedX,
      fixedY,
      lastPointerX,
      lastPointerY,
      spaceCount,
      muAutoCount,
      ptrCount,
      extraCallCount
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

    // --- Eventos principais ---
    tabBtn.addEventListener('click', (e) => { e.stopPropagation(); setCollapsed(!collapsed); });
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
      const raw = readMuIdentSafe();
      extraCallCount++;
      logDbg(`_mu_ident -> "${raw}"`, { force: true });
      if (gapReportEl) gapReportEl.textContent = `ident: "${raw ?? 'n/a'}"`;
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

    msgAuto1Btn.addEventListener('click', (e) => { e.stopPropagation(); postToGame({ type: 'mu-auto', on: 1 }); });
    msgAuto0Btn.addEventListener('click', (e) => { e.stopPropagation(); postToGame({ type: 'mu-auto', on: 0 }); });
    fatalTestBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      postToGame({ type: 'mu-fatal-test', code: String(fatalCodeInput.value || 'crash').trim() });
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
      untrustedCount = 0;
      syncStatsUi();
    });

    intervalInput.addEventListener('change', () => {
      const val = Math.max(30, Number(intervalInput.value) || 180);
      CONFIG.spaceIntervalMs = val;
      intervalInput.value = String(val);
      if (spaceOn) setAutoSpace(true);
    });

    const onKeyDown = (e) => {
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
      }
    };

    window.addEventListener('keydown', onKeyDown, true);

    window.__k7WamsCtrl = {
      both: setBoth,
      muAuto: setMuAuto,
      space: setAutoSpace,
      setPointerMode,
      grabCoords: grabCurrentPointer,
      setCoords: (x, y) => {
        xInput.value = String(x);
        yInput.value = String(y);
        onCoordChange();
      },
      callWasm: callWasmFn,
      callWasmStr: callWasmWithCString,
      postToGame,
      ident: readMuIdentSafe,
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
        untrustedCount = 0;
        syncStatsUi();
      },
      destroy: () => {
        isDestroying = true;
        setBoth(false);
        stopPointerLoop();
        if (remountTimerId) {
          clearTimeout(remountTimerId);
          remountTimerId = null;
        }
        domObserver.disconnect();
        if (frame) {
          frame.removeEventListener('load', onFrameLoad);
        }
        window.removeEventListener('keydown', onKeyDown, true);
        window.removeEventListener('pointermove', onTrackPointer, true);
        window.removeEventListener('mousemove', onTrackPointer, true);
        ['keydown', 'keyup', 'pointerdown', 'mousedown', 'click'].forEach((evName) => {
          window.removeEventListener(evName, onUntrustedProbe, true);
        });
        if (root.parentNode) root.parentNode.removeChild(root);
        delete window.__k7WamsCtrl;
      }
    };
    window.wamsBot = window.__k7WamsCtrl;

    syncUi();
  };

  mountMenu(null);
})();
