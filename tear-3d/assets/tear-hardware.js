/**
 * PROJETO TEAR – RAÍZES DO TEAR
 * Integração de Hardware e Simulação Virtual:
 *   1. Web Serial API (USB direto no navegador via HTTPS/Netlify ou localhost — sem Python)
 *   2. Modo Virtual (botões interativos na tela + atalhos 1/A, 2/S, 3/D)
 *   3. WebSocket local (fallback opcional para bridge_serial_ws.py em localhost)
 *
 * Eventos suportados:
 * - pedal_esq (press/release) -> Quadro 1 / Abertura da cala + naveta
 * - batente   (press/release) -> Batida do pente / Compactação da trama + 1 passada
 * - pedal_dir (press/release) -> Quadro 2 / Troca da cala + retorno da naveta
 */

(function () {
  const isHttps = typeof window !== 'undefined' && window.location && window.location.protocol === 'https:';
  const WS_HOST = (typeof window !== 'undefined' && window.location && window.location.hostname) ? window.location.hostname : 'localhost';
  const isLocalHost = WS_HOST === 'localhost' || WS_HOST === '127.0.0.1' || WS_HOST === '';
  const WS_URL = 'ws://' + (WS_HOST || 'localhost') + ':8765';
  const supportsWebSerial = typeof navigator !== 'undefined' && 'serial' in navigator;

  let ws = null;
  let reconnectInterval = 4000;
  let reconnectTimer = null;

  // Estado da conexão Web Serial
  let serialPort = null;
  let serialReader = null;
  let serialReadableClosed = null;
  let serialStopping = false;

  // Estado do hardware / simulação
  const hwState = {
    mode: 'virtual', // 'virtual' | 'serial' | 'ws'
    connected: false,
    pedal_esq: false,
    pedal_dir: false,
    batente: false,
    expectedAction: 'pedal_esq'
  };

  // Interceptor opcional (usado pelo modo TearHero para consumir eventos de sensores sem duplicar conexões)
  let inputInterceptor = null;
  let savedGuide = { text: 'Clique nos botões ou use 1, 2, 3 para simular', color: '#f39c12' };

  // Criação do painel HUD no canto inferior direito
  function createHardwareHUD() {
    if (document.getElementById('hw-status-badge')) return;

    const badge = document.createElement('div');
    badge.id = 'hw-status-badge';
    badge.innerHTML = `
      <div style="
        position: fixed;
        bottom: 20px;
        right: 20px;
        background: rgba(22, 28, 36, 0.92);
        -webkit-backdrop-filter: blur(12px);
        backdrop-filter: blur(12px);
        color: #f0f3f6;
        padding: 12px 14px;
        border-radius: 12px;
        box-shadow: 0 8px 24px rgba(0,0,0,0.4);
        font-family: 'Archivo', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        font-size: 13px;
        z-index: 9999;
        display: flex;
        flex-direction: column;
        gap: 8px;
        border: 1px solid rgba(255,255,255,0.14);
        min-width: 268px;
        max-width: 310px;
        pointer-events: auto;
      ">
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px;">
          <span style="font-weight: 600; display: flex; align-items: center; gap: 7px; font-size: 13px;">
            <span id="hw-dot" style="width: 9px; height: 9px; border-radius: 50%; background: #f39c12; display: inline-block; flex-shrink: 0;"></span>
            Controle do Tear
          </span>
          <span id="hw-status-text" style="font-size: 11px; opacity: 0.85; white-space: nowrap;">Modo Virtual</span>
        </div>

        <div style="display: flex; gap: 6px; align-items: center;">
          ${supportsWebSerial
            ? `<button id="hw-serial-btn" type="button" style="
                flex: 1;
                border: 1px solid rgba(52, 152, 219, 0.55);
                background: rgba(52, 152, 219, 0.18);
                color: #eaf6ff;
                padding: 5px 8px;
                border-radius: 7px;
                font-size: 11.5px;
                font-weight: 600;
                cursor: pointer;
                transition: background 0.18s, border-color 0.18s;
              " title="Conectar ESP32/Arduino direto pela porta USB (Chrome/Edge)">🔌 Conectar USB</button>`
            : `<span style="flex: 1; font-size: 10.5px; color: #9eaeae;" title="Use Chrome ou Edge no computador para conectar o Arduino via USB">USB direto: use Chrome/Edge</span>`
          }
          <button id="hw-auto-btn" type="button" style="
            display: none;
            border: 1px solid rgba(46, 204, 113, 0.5);
            background: rgba(46, 204, 113, 0.16);
            color: #d4fbe3;
            padding: 5px 8px;
            border-radius: 7px;
            font-size: 11.5px;
            font-weight: 600;
            cursor: pointer;
            white-space: nowrap;
          " title="Retomar tecelagem automática contínua">▶ Auto</button>
        </div>

        <div id="hw-sensors-indicators" style="display: flex; gap: 6px; font-size: 11px;">
          <button id="hw-led-pedal-esq" type="button" data-sensor="pedal_esq" style="
            flex: 1; text-align: center; padding: 6px 4px; border-radius: 6px;
            border: 1px solid rgba(255,255,255,0.12);
            background: rgba(255,255,255,0.08); color: #f0f3f6;
            cursor: pointer; transition: all 0.15s; line-height: 1.25;
          " title="Acionar Pedal Esquerdo (Tecla 1 ou A)">
            <div style="font-weight: 600;">Pedal Esq</div>
            <div style="font-size: 9.5px; opacity: 0.7;">[1 / A]</div>
          </button>
          <button id="hw-led-batente" type="button" data-sensor="batente" style="
            flex: 1; text-align: center; padding: 6px 4px; border-radius: 6px;
            border: 1px solid rgba(255,255,255,0.12);
            background: rgba(255,255,255,0.08); color: #f0f3f6;
            cursor: pointer; transition: all 0.15s; line-height: 1.25;
          " title="Acionar Batente (Tecla 2 ou S)">
            <div style="font-weight: 600;">Batente</div>
            <div style="font-size: 9.5px; opacity: 0.7;">[2 / S]</div>
          </button>
          <button id="hw-led-pedal-dir" type="button" data-sensor="pedal_dir" style="
            flex: 1; text-align: center; padding: 6px 4px; border-radius: 6px;
            border: 1px solid rgba(255,255,255,0.12);
            background: rgba(255,255,255,0.08); color: #f0f3f6;
            cursor: pointer; transition: all 0.15s; line-height: 1.25;
          " title="Acionar Pedal Direito (Tecla 3 ou D)">
            <div style="font-weight: 600;">Pedal Dir</div>
            <div style="font-size: 9.5px; opacity: 0.7;">[3 / D]</div>
          </button>
        </div>

        <div id="hw-guide" style="font-size: 11px; color: #f39c12; text-align: center; min-height: 15px;">
          Clique nos botões ou use 1, 2, 3 para simular
        </div>
      </div>
    `;
    document.body.appendChild(badge);

    // Eventos do botão Web Serial
    const serialBtn = document.getElementById('hw-serial-btn');
    if (serialBtn) {
      serialBtn.addEventListener('click', () => {
        if (serialPort) {
          disconnectWebSerial();
        } else {
          connectWebSerial();
        }
      });
    }

    // Botão para voltar ao modo automático
    const autoBtn = document.getElementById('hw-auto-btn');
    if (autoBtn) {
      autoBtn.addEventListener('click', () => {
        if (window.loomHardware) {
          window.loomHardware.hardwareActive = false;
          window.loomHardware.playing = true;
        }
        setGuideText('Modo automático retomado', '#2ecc71');
        updateHUD();
      });
    }

    // Eventos de clique/toque nos botões virtuais (Modo Virtual)
    const sensorButtons = badge.querySelectorAll('button[data-sensor]');
    sensorButtons.forEach((btn) => {
      const sensor = btn.getAttribute('data-sensor');
      let releaseTimer = null;

      const triggerPress = (e) => {
        e.preventDefault();
        if (releaseTimer) clearTimeout(releaseTimer);
        handleHardwareEvent({ sensor, action: 'press' });
      };

      const triggerRelease = () => {
        if (releaseTimer) clearTimeout(releaseTimer);
        releaseTimer = setTimeout(() => {
          handleHardwareEvent({ sensor, action: 'release' });
        }, 140);
      };

      btn.addEventListener('pointerdown', triggerPress);
      btn.addEventListener('pointerup', triggerRelease);
      btn.addEventListener('pointerleave', () => {
        if (hwState[sensor]) triggerRelease();
      });
      // Suporte via teclado / acessibilidade (Enter / Space focado no botão)
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleHardwareEvent({ sensor, action: 'press' });
          setTimeout(() => handleHardwareEvent({ sensor, action: 'release' }), 180);
        }
      });
    });
  }

  function updateHUD() {
    const dot = document.getElementById('hw-dot');
    const text = document.getElementById('hw-status-text');
    const serialBtn = document.getElementById('hw-serial-btn');
    const autoBtn = document.getElementById('hw-auto-btn');
    if (!dot || !text) return;

    if (hwState.mode === 'serial' && hwState.connected) {
      dot.style.background = '#2ecc71';
      text.textContent = 'USB Direto (ESP32)';
      if (serialBtn) {
        serialBtn.textContent = '🔌 Desconectar USB';
        serialBtn.style.background = 'rgba(231, 76, 60, 0.2)';
        serialBtn.style.borderColor = 'rgba(231, 76, 60, 0.55)';
      }
    } else if (hwState.mode === 'ws' && hwState.connected) {
      dot.style.background = '#2ecc71';
      text.textContent = 'Bridge Python (USB)';
      if (serialBtn) {
        serialBtn.textContent = '🔌 Conectar USB';
        serialBtn.style.background = 'rgba(52, 152, 219, 0.18)';
        serialBtn.style.borderColor = 'rgba(52, 152, 219, 0.55)';
      }
    } else {
      dot.style.background = '#f39c12';
      text.textContent = 'Modo Virtual';
      if (serialBtn) {
        serialBtn.textContent = '🔌 Conectar USB';
        serialBtn.style.background = 'rgba(52, 152, 219, 0.18)';
        serialBtn.style.borderColor = 'rgba(52, 152, 219, 0.55)';
      }
    }

    if (autoBtn) {
      const isManual = Boolean(window.loomHardware && window.loomHardware.hardwareActive) && !inputInterceptor;
      autoBtn.style.display = isManual ? 'inline-block' : 'none';
    }

    const heroColors = {
      pedal_esq: { bg: '#3498db', border: '#74c0fc' },
      batente:   { bg: '#2ecc71', border: '#69f0ae' },
      pedal_dir: { bg: '#f39c12', border: '#ffd166' }
    };

    const setLed = (id, active, isExpected, sensorKey) => {
      const el = document.getElementById(id);
      if (!el) return;
      if (active) {
        const col = inputInterceptor && heroColors[sensorKey] ? heroColors[sensorKey] : { bg: '#3498db', border: '#5dade2' };
        el.style.background = col.bg;
        el.style.borderColor = col.border;
        el.style.color = '#ffffff';
        el.style.transform = 'translateY(1px)';
      } else if (inputInterceptor && heroColors[sensorKey]) {
        el.style.background = 'rgba(255,255,255,0.08)';
        el.style.borderColor = heroColors[sensorKey].bg + '88';
        el.style.color = '#f0f3f6';
        el.style.transform = 'none';
      } else {
        el.style.background = isExpected ? 'rgba(243, 156, 18, 0.16)' : 'rgba(255,255,255,0.08)';
        el.style.borderColor = isExpected ? 'rgba(243, 156, 18, 0.65)' : 'rgba(255,255,255,0.12)';
        el.style.color = '#f0f3f6';
        el.style.transform = 'none';
      }
    };

    const exp = hwState.expectedAction;
    setLed('hw-led-pedal-esq', hwState.pedal_esq, exp === 'pedal_esq', 'pedal_esq');
    setLed('hw-led-batente', hwState.batente, exp === 'batente_1' || exp === 'batente_2', 'batente');
    setLed('hw-led-pedal-dir', hwState.pedal_dir, exp === 'pedal_dir', 'pedal_dir');
  }

  function setGuideText(msg, color = '#f39c12') {
    const guide = document.getElementById('hw-guide');
    if (guide) {
      guide.textContent = msg;
      guide.dataset.actionSet = 'true';
      guide.style.color = color;
    }
  }

  // Interpolação suave para transicionar o progresso T da animação
  let animFrameId = null;

  function smoothTransitionToT(goalT, durationMs = 300) {
    return new Promise((resolve) => {
      if (!window.loomHardware) { resolve(); return; }

      const startT = window.loomHardware.T;
      const startTime = performance.now();

      if (animFrameId) cancelAnimationFrame(animFrameId);

      function stepAnim(now) {
        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / durationMs);
        const ease = progress < 0.5 ? 2 * progress * progress : -1 + (4 - 2 * progress) * progress;

        window.loomHardware.T = startT + (goalT - startT) * ease;

        if (progress < 1) {
          animFrameId = requestAnimationFrame(stepAnim);
        } else {
          window.loomHardware.T = goalT;
          animFrameId = null;
          resolve();
        }
      }

      animFrameId = requestAnimationFrame(stepAnim);
    });
  }

  // Tratador unificado de eventos (USB Serial, WebSocket ou Modo Virtual)
  async function handleHardwareEvent(data) {
    const { sensor, action } = data;
    const isPressed = action === 'press';

    if (sensor === 'pedal_esq') hwState.pedal_esq = isPressed;
    if (sensor === 'pedal_dir') hwState.pedal_dir = isPressed;
    if (sensor === 'batente')   hwState.batente = isPressed;
    updateHUD();

    // Se houver um interceptor ativo (ex.: TearHero), encaminha o evento sem alterar a máquina de estados manual
    if (typeof inputInterceptor === 'function') {
      if (animFrameId) {
        cancelAnimationFrame(animFrameId);
        animFrameId = null;
      }
      try {
        inputInterceptor({
          sensor,
          action,
          timestamp: performance.now(),
          state: { ...hwState }
        });
      } catch (err) {
        console.error('[TEAR HARDWARE INTERCEPTOR]', err);
      }
      return;
    }

    if (!isPressed) return; // Apenas atua no acionamento (press)

    // Ativa o modo manual no tear e para a animação contínua automática
    if (window.loomHardware) {
      window.loomHardware.hardwareActive = true;
      if (window.loomHardware.playing) {
        window.loomHardware.playing = false;
      }
    }
    updateHUD();

    const currentT = window.loomHardware ? window.loomHardware.T : 0;
    let basePick = Math.floor(currentT);
    const frac = currentT - basePick;

    if (sensor === 'pedal_esq') {
      // Pedal Esquerdo: associado à cala par (Quadro 1 desce, Quadro 2 sobe)
      let targetPick = (basePick % 2 === 0) ? basePick : basePick + 1;
      if (targetPick === basePick && frac > 0.5) {
        targetPick += 2;
      }

      if (window.loomHardware && window.loomHardware.flashPedal) {
        window.loomHardware.flashPedal(0);
      }

      setGuideText('Pedal Esq: Abrindo cala...');
      await smoothTransitionToT(targetPick + 0.22, 220);

      hwState.expectedAction = 'batente_1';
      updateHUD();
      setGuideText('Naveta passou! Agora acione o Batente');
      await smoothTransitionToT(targetPick + 0.50, 280);
    }
    else if (sensor === 'batente') {
      // Batente: compacta a trama e avança o tecido
      let targetPick = basePick;
      if (frac > 0.85) {
        targetPick += 1;
      }

      if (window.loomHardware && window.loomHardware.flashBeater) {
        window.loomHardware.flashBeater();
      }

      setGuideText('Batente: Compactando a trama...');
      await smoothTransitionToT(targetPick + 0.75, 180);

      await smoothTransitionToT(targetPick + 1.00, 200);

      const nextPick = targetPick + 1;
      if (nextPick % 2 === 0) {
        hwState.expectedAction = 'pedal_esq';
        setGuideText('Passada registrada! Próximo: Pedal Esq', '#2ecc71');
      } else {
        hwState.expectedAction = 'pedal_dir';
        setGuideText('Passada registrada! Próximo: Pedal Dir', '#2ecc71');
      }
      updateHUD();
    }
    else if (sensor === 'pedal_dir') {
      // Pedal Direito: associado à cala ímpar (Quadro 2 desce, Quadro 1 sobe)
      let targetPick = (basePick % 2 !== 0) ? basePick : basePick + 1;
      if (targetPick === basePick && frac > 0.5) {
        targetPick += 2;
      }

      if (window.loomHardware && window.loomHardware.flashPedal) {
        window.loomHardware.flashPedal(1);
      }

      setGuideText('Pedal Dir: Trocando a cala...');
      await smoothTransitionToT(targetPick + 0.22, 220);

      hwState.expectedAction = 'batente_2';
      updateHUD();
      setGuideText('Naveta retornou! Agora acione o Batente');
      await smoothTransitionToT(targetPick + 0.50, 280);
    }
  }

  // ==========================================================
  // 1. WEB SERIAL API (USB direto no navegador, sem Python)
  // ==========================================================
  function processIncomingLine(rawLine) {
    const line = rawLine.trim();
    if (!line) return;
    try {
      const payload = JSON.parse(line);
      if (payload.sensor && payload.action) {
        handleHardwareEvent(payload);
      } else if (payload.event) {
        console.log('[USB SERIAL INFO]', payload.message || payload.event);
      }
    } catch (e) {
      // Ignora linhas de boot do ESP32 ou logs não-JSON
    }
  }

  async function connectWebSerial() {
    if (!supportsWebSerial) return;

    try {
      const port = await navigator.serial.requestPort();
      await port.open({ baudRate: 115200 });

      serialPort = port;
      serialStopping = false;

      // Encerra eventual WebSocket local se estiver usando USB direto
      if (ws) {
        try { ws.close(); } catch (_) {}
      }

      hwState.mode = 'serial';
      hwState.connected = true;
      updateHUD();
      setGuideText('ESP32 conectado! Pise no Pedal Esquerdo', '#2ecc71');

      const textDecoder = new TextDecoderStream();
      serialReadableClosed = port.readable.pipeTo(textDecoder.writable);
      serialReader = textDecoder.readable.getReader();

      let buffer = '';
      while (!serialStopping) {
        const { value, done } = await serialReader.read();
        if (done) break;
        if (value) {
          buffer += value;
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop(); // Mantém trecho incompleto para o próximo chunk
          for (const line of lines) {
            processIncomingLine(line);
          }
        }
      }
    } catch (err) {
      if (err && err.name === 'NotFoundError') {
        // Usuário cancelou a seleção da porta serial
        return;
      }
      console.error('[WEB SERIAL]', err);
      const busy = err && (err.name === 'NetworkError' || err.name === 'InvalidStateError');
      setGuideText(
        busy ? 'Porta USB ocupada (feche IDE/Python)' : 'Erro ao conectar na porta USB',
        '#e74c3c'
      );
      await disconnectWebSerial(true);
    }
  }

  async function disconnectWebSerial(keepGuide = false) {
    serialStopping = true;
    try {
      if (serialReader) {
        await serialReader.cancel();
        serialReader.releaseLock();
        serialReader = null;
      }
    } catch (_) {}

    try {
      if (serialReadableClosed) {
        await serialReadableClosed.catch(() => {});
        serialReadableClosed = null;
      }
    } catch (_) {}

    try {
      if (serialPort) {
        await serialPort.close();
        serialPort = null;
      }
    } catch (_) {
      serialPort = null;
    }

    hwState.mode = 'virtual';
    hwState.connected = false;
    updateHUD();
    if (!keepGuide) {
      setGuideText('USB desconectado. Modo Virtual ativo.');
    }
  }

  if (supportsWebSerial) {
    navigator.serial.addEventListener('disconnect', (event) => {
      if (serialPort && event.target === serialPort) {
        disconnectWebSerial();
      }
    });
  }

  // ==========================================================
  // 2. WEBSOCKET LOCAL (Fallback opcional para localhost)
  // ==========================================================
  function connectWebSocket() {
    // Em HTTPS (ex.: Netlify), navegadores bloqueiam ws:// inseguro (Mixed Content).
    // Nesses ambientes usamos Web Serial API e o Modo Virtual.
    if (isHttps || !isLocalHost || serialPort) return;

    try {
      ws = new WebSocket(WS_URL);

      ws.onopen = function () {
        if (serialPort) { ws.close(); return; }
        hwState.mode = 'ws';
        hwState.connected = true;
        updateHUD();
        setGuideText('Bridge Python conectado! Pise no Pedal Esq', '#2ecc71');
        if (reconnectTimer) {
          clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
      };

      ws.onmessage = function (event) {
        processIncomingLine(event.data);
      };

      ws.onclose = function () {
        if (hwState.mode === 'ws') {
          hwState.mode = 'virtual';
          hwState.connected = false;
          updateHUD();
        }
        scheduleReconnect();
      };

      ws.onerror = function () {
        if (ws && ws.readyState !== WebSocket.CLOSED) {
          ws.close();
        }
      };
    } catch (_) {
      scheduleReconnect();
    }
  }

  function scheduleReconnect() {
    if (isHttps || !isLocalHost || serialPort) return;
    if (!reconnectTimer) {
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connectWebSocket();
      }, reconnectInterval);
    }
  }

  // ==========================================================
  // 3. ATALHOS DE TECLADO PARA O MODO VIRTUAL
  // ==========================================================
  const KEY_TO_SENSOR = {
    '1': 'pedal_esq',
    'a': 'pedal_esq',
    '2': 'batente',
    's': 'batente',
    '3': 'pedal_dir',
    'd': 'pedal_dir'
  };

  function setupKeyboardControls() {
    window.addEventListener('keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target && e.target.closest && e.target.closest('input, textarea, select')) return;

      const sensor = KEY_TO_SENSOR[e.key.toLowerCase()];
      if (!sensor) return;

      e.preventDefault();
      handleHardwareEvent({ sensor, action: 'press' });
    });

    window.addEventListener('keyup', (e) => {
      const sensor = KEY_TO_SENSOR[e.key.toLowerCase()];
      if (!sensor) return;
      handleHardwareEvent({ sensor, action: 'release' });
    });
  }

  // API pública do barramento de entrada (usada pelo TearHero e extensões futuras)
  window.loomHardwareInput = {
    setInterceptor(fn) {
      const guide = document.getElementById('hw-guide');
      if (typeof fn === 'function') {
        if (!inputInterceptor && guide) {
          savedGuide = { text: guide.textContent, color: guide.style.color || '#f39c12' };
        }
        inputInterceptor = fn;
        if (animFrameId) {
          cancelAnimationFrame(animFrameId);
          animFrameId = null;
        }
      } else {
        inputInterceptor = null;
        if (guide && savedGuide) {
          guide.textContent = savedGuide.text;
          guide.style.color = savedGuide.color;
        }
      }
      updateHUD();
    },
    getInterceptor() {
      return inputInterceptor;
    },
    getState() {
      return { ...hwState };
    },
    setGuide(msg, color = '#74c0fc') {
      setGuideText(msg, color);
    },
    emit(sensor, action) {
      handleHardwareEvent({ sensor, action });
    }
  };

  function init() {
    createHardwareHUD();
    updateHUD();
    setupKeyboardControls();
    connectWebSocket();
  }

  let hwInitialized = false;
  function safeInit() {
    if (hwInitialized || !document.body) return;
    hwInitialized = true;
    init();
  }

  if (document.body) {
    safeInit();
  } else if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', safeInit);
  } else {
    safeInit();
  }
})();
