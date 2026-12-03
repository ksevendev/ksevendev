// ==UserScript==
// @name         WAMS Menu Flutuante (MuAuto + Auto-Space)
// @namespace    k7.wams.helper
// @version      2.1
// @description  Menu flutuante retrátil para MuAuto e Auto-Space iniciando desligado com atalhos de teclado
// @match        https://muonline.digitalsplace.com/client/*
// @updateURL    https://raw.githubusercontent.com/ksevendev/ksevendev/master/wams-helper.user.js
// @downloadURL  https://raw.githubusercontent.com/ksevendev/ksevendev/master/wams-helper.user.js
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(() => {
  if (window.__k7WamsCtrl) {
    window.__k7WamsCtrl.destroy();
  }

  const CONFIG = {
    spaceIntervalMs: 180,
    spaceHoldMs: 45,
    startCollapsed: false // mude para true se quiser que já abra recolhido na lateral
  };

  const frame = document.getElementById('muGame');
  const stage = document.getElementById('muStage') || document.body;

  let muAutoOn = false;
  let spaceOn = false;
  let collapsed = CONFIG.startCollapsed;
  let timerId = null;

  // --- Lógica de comunicação e teclas ---
  const sendMuAuto = (on) => {
    const val = on ? 1 : 0;
    const win = frame && frame.contentWindow ? frame.contentWindow : window;
    win.postMessage({ type: 'mu-auto', on: val }, location.origin);
  };

  const pressSpaceOnce = () => {
    const target =
      (frame && frame.contentDocument && (frame.contentDocument.querySelector('canvas') || frame.contentDocument.body)) ||
      document.querySelector('canvas') ||
      document.body;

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
  };

  // --- Construção do Menu Flutuante Retrátil ---
  const root = document.createElement('div');
  root.id = 'k7WamsDock';
  Object.assign(root.style, {
    position: 'fixed',
    top: '160px',
    right: '0',
    zIndex: '2147483647',
    display: 'flex',
    alignItems: 'stretch',
    fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
    transition: 'transform 0.24s cubic-bezier(0.22, 1, 0.36, 1)',
    userSelect: 'none'
  });

  // Aba lateral (Hide / Show)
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

  // Painel principal
  const panel = document.createElement('div');
  Object.assign(panel.style, {
    width: '220px',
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
  header.textContent = 'WAMS CONTROL';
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

  // Controle de intervalo do Space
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
  intervalWrap.appendChild(intervalInput);

  const hint = document.createElement('div');
  hint.textContent = 'Ocultar/Mostrar: Alt+Shift+H';
  Object.assign(hint.style, {
    fontSize: '10px',
    color: '#6e7681',
    textAlign: 'center',
    marginTop: '2px'
  });

  panel.append(header, bothRow.btn, autoRow.btn, spaceRow.btn, intervalWrap, hint);
  root.append(tabBtn, panel);
  stage.appendChild(root);

  // --- Atualização de Estado e UI ---
  const styleBtnState = (el, isOn, activeBg, activeBorder) => {
    el.style.background = isOn ? activeBg : '#21262d';
    el.style.borderColor = isOn ? activeBorder : 'rgba(255,255,255,0.14)';
    el.setAttribute('aria-pressed', isOn ? 'true' : 'false');
  };

  const syncUi = () => {
    const anyOn = muAutoOn || spaceOn;
    const bothOn = muAutoOn && spaceOn;

    bothRow.left.textContent = bothOn ? 'TUDO: ON' : 'TUDO: OFF';
    autoRow.left.textContent = muAutoOn ? 'MuAuto: ON' : 'MuAuto: OFF';
    spaceRow.left.textContent = spaceOn ? 'Auto-Space: ON' : 'Auto-Space: OFF';

    styleBtnState(bothRow.btn, bothOn, '#0e7490', '#22d3ee');
    styleBtnState(autoRow.btn, muAutoOn, '#1d4ed8', '#60a5fa');
    styleBtnState(spaceRow.btn, spaceOn, '#047857', '#34d399');

    tabDot.style.background = anyOn ? '#22d3ee' : '#6e7681';
    tabArrow.textContent = collapsed ? '◀' : '▶';
    root.style.transform = collapsed ? 'translateX(243px)' : 'translateX(0)';
  };

  const setMuAuto = (on) => {
    muAutoOn = !!on;
    sendMuAuto(muAutoOn);
    syncUi();
  };

  const setAutoSpace = (on) => {
    spaceOn = !!on;
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
    if (spaceOn) {
      pressSpaceOnce();
      timerId = setInterval(pressSpaceOnce, CONFIG.spaceIntervalMs);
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

  // --- Eventos ---
  tabBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setCollapsed(!collapsed);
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

  intervalInput.addEventListener('change', () => {
    const val = Math.max(30, Number(intervalInput.value) || 180);
    CONFIG.spaceIntervalMs = val;
    intervalInput.value = String(val);
    if (spaceOn) setAutoSpace(true);
  });

  // Evita que digitar no input dispare teclas no jogo
  intervalInput.addEventListener('keydown', (e) => e.stopPropagation());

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
    }
  };

  window.addEventListener('keydown', onKeyDown, true);

  // API no console caso precise
  window.__k7WamsCtrl = {
    both: setBoth,
    muAuto: setMuAuto,
    space: setAutoSpace,
    hide: () => setCollapsed(true),
    show: () => setCollapsed(false),
    toggleMenu: () => setCollapsed(!collapsed),
    destroy: () => {
      setBoth(false);
      window.removeEventListener('keydown', onKeyDown, true);
      if (root.parentNode) root.parentNode.removeChild(root);
      delete window.__k7WamsCtrl;
    }
  };
  window.wamsBot = window.__k7WamsCtrl;

  // Garante estado inicial DESLIGADO sem disparar comandos precoces
  syncUi();
})();
