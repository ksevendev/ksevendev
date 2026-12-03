// ==UserScript==
// @name         7WAMS Menu Flutuante (MuAuto + Auto-Space)
// @namespace    k7.wams.helper
// @version      1.1
// @description  Menu flutuante retrátil para MuAuto e Auto-Space com captura rápida, reload sem F5 e auto-remontagem
// @match        https://muonline.digitalsplace.com/client/*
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
    pointerMode: 'OFF', // 'OFF' | 'KEEP' | 'FIXED'
    fixedX: 640,
    fixedY: 360
  };

  const mountMenu = (preservedState = null) => {
    if (window.__k7WamsCtrl) {
      window.__k7WamsCtrl.destroy({ keepWatcher: true });
    }

    const CONFIG = {
      ...DEFAULT_CONFIG,
      ...(preservedState
        ? {
            spaceIntervalMs: preservedState.spaceIntervalMs,
            startCollapsed: preservedState.collapsed,
            startLogEnabled: preservedState.logEnabled,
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

    let pointerMode = CONFIG.pointerMode; // 'OFF' | 'KEEP' | 'FIXED'
    let fixedX = CONFIG.fixedX;
    let fixedY = CONFIG.fixedY;
    let anchoredX = null;
    let anchoredY = null;
    let lastPointerX = preservedState?.lastPointerX ?? null;
    let lastPointerY = preservedState?.lastPointerY ?? null;
    let liveLabelEl = null;

    let spaceTimerId = null;
    let pointerTimerId = null;
    let remountTimerId = null;
    let isDestroying = false;

    let spaceCount = preservedState?.spaceCount ?? 0;
    let muAutoCount = preservedState?.muAutoCount ?? 0;
    let ptrCount = preservedState?.ptrCount ?? 0;

    const logDbg = (msg) => {
      if (!logEnabled) return;
      console.log(`[7WAMS v1.3] ${msg}`);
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
    window.addEventListener('pointermove', onTrackPointer, true);
    window.addEventListener('mousemove', onTrackPointer, true);

    const getGameTarget = () => {
      return (
        (frame && frame.contentDocument && (frame.contentDocument.querySelector('canvas') || frame.contentDocument.body)) ||
        document.querySelector('canvas') ||
        document.body
      );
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

    // --- Lógica de comunicação e teclas ---
    const sendMuAuto = (on) => {
      const val = on ? 1 : 0;
      const win = frame && frame.contentWindow ? frame.contentWindow : window;
      win.postMessage({ type: 'mu-auto', on: val }, location.origin);
      muAutoCount++;
      logDbg(`postMessage mu-auto=${val} (total=${muAutoCount})`);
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
        logDbg(`Space disparado #${spaceCount}`);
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
      width: '242px',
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
    headerTitle.textContent = '7WAMS CONTROL v1.3';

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
      inp.min = '0';
      inp.max = '4000';
      inp.step = '5';
      inp.value = String(val);
      inp.title = placeholder;
      Object.assign(inp.style, {
        width: '64px',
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
      width: '68px',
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

    const telemetryBox = document.createElement('div');
    Object.assign(telemetryBox.style, {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: '6px 8px',
      borderRadius: '6px',
      background: 'rgba(13, 17, 23, 0.75)',
      border: '1px solid rgba(255,255,255,0.08)',
      fontSize: '10px',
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
      statsText.textContent = `SP:${spaceCount} | AU:${muAutoCount} | PT:${ptrCount}`;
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

      tabDot.style.background = anyOn ? '#22d3ee' : '#6e7681';
      tabArrow.textContent = collapsed ? '◀' : '▶';
      root.style.transform = collapsed ? 'translateX(242px)' : 'translateX(0)';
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
      logDbg(`Coordenada capturada: (${fixedX}, ${fixedY})`);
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
      pointerMode,
      fixedX,
      fixedY,
      lastPointerX,
      lastPointerY,
      spaceCount,
      muAutoCount,
      ptrCount
    });

    const reloadMenu = ({ keepState = true } = {}) => {
      const snap = keepState ? snapshotState() : null;
      mountMenu(snap);
    };

    // --- Observador para remontar se o jogo recarregar/limpar o container ---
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

    // --- Eventos ---
    tabBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setCollapsed(!collapsed);
    });

    reloadBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      reloadMenu({ keepState: true });
    });

    bothRow.btn.addEventListener('click', (e) => {
      e.stopPropagation();
      setBoth(!(muAutoOn && spaceOn));
    });

    autoRow.btn.addEventListener('click', (e) => {
      e.stopPropagation();
      setMuAuto(!muAutoOn);
    });

    spaceRow.btn.addEventListener('click', (e) => {
      e.stopPropagation();
      setAutoSpace(!spaceOn);
    });

    ptrRow.btn.addEventListener('click', (e) => {
      e.stopPropagation();
      cyclePointerMode();
    });

    grabBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      grabCurrentPointer();
    });

    const onCoordChange = () => {
      fixedX = Math.max(0, Math.min(4000, Number(xInput.value) || 0));
      fixedY = Math.max(0, Math.min(4000, Number(yInput.value) || 0));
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
        syncStatsUi();
      },
      destroy: ({ keepWatcher = false } = {}) => {
        isDestroying = true;
        setBoth(false);
        stopPointerLoop();
        if (remountTimerId) {
          clearTimeout(remountTimerId);
          remountTimerId = null;
        }
        if (!keepWatcher) {
          domObserver.disconnect();
        } else {
          domObserver.disconnect();
        }
        if (frame) {
          frame.removeEventListener('load', onFrameLoad);
        }
        window.removeEventListener('keydown', onKeyDown, true);
        window.removeEventListener('pointermove', onTrackPointer, true);
        window.removeEventListener('mousemove', onTrackPointer, true);
        if (root.parentNode) root.parentNode.removeChild(root);
        delete window.__k7WamsCtrl;
      }
    };
    window.wamsBot = window.__k7WamsCtrl;

    syncUi();
  };

  mountMenu(null);
})();
