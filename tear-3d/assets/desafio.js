/* Tela inicial (conta do jogador) e desafio de 60 segundos com ranking.
   Pontuação: cada passada certa vale 10 pontos; cada acionamento fora da sequência tira 3.
   Sequência do tear (tafetá): pedal esquerdo → batente → pedal direito → batente → … */
(function () {
  const DUR = 60;                 // segundos de desafio
  const MIN_GAP = 170;            // ms entre acionamentos contados (evita repique da chave e teclado travado)
  const $ = s => document.querySelector(s);
  const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const primeiroNome = n => String(n || '').trim().split(/\s+/)[0];
  const pts = (p, e) => Math.max(0, p * 10 - e * 3);

  const start = $('#start'), card = $('#start-card');
  const acct = $('#acct'), hud = $('#dz-hud'), count = $('#dz-count');
  const res = $('#dz-res'), resCard = $('#res-card');
  const elT = $('#dz-t'), elP = $('#dz-p'), elE = $('#dz-e'), elS = $('#dz-s');
  const playBtn = $('#play');

  const REGRAS = `<div class="rules"><b>Desafio do tear · ${DUR} segundos.</b> Teça o máximo de passadas seguindo o ciclo:
    <b>pedal esquerdo → batente → pedal direito → batente</b>. Cada passada vale <b>10 pontos</b>; cada acionamento fora da ordem tira <b>3</b>.
    Use os pedais do ESP32 ou os botões e as teclas <b>1 · 2 · 3</b> (ou A · S · D).</div>`;

  /* ---------- conta na barra superior ---------- */
  function renderAcct() {
    const j = Conta.atual();
    acct.innerHTML = j
      ? `<span class="acct-id">${esc(j.id)}</span><span class="acct-nome">${esc(primeiroNome(j.nome))}</span>
         <button class="btn" id="acct-go">Desafio</button><a class="btn ghost" href="ranking.html">Ranking</a>`
      : `<button class="btn" id="acct-go">Entrar e jogar</button><a class="btn ghost" href="ranking.html">Ranking</a>`;
    $('#acct-go').addEventListener('click', () => openStart());
  }

  /* ---------- tela inicial ---------- */
  function openStart(msg) {
    const j = Conta.atual();
    if (j) {
      card.innerHTML = `
        <h2 id="start-h">Olá, ${esc(primeiroNome(j.nome))}!</h2>
        <div class="me"><span class="acct-id">${esc(j.id)}</span><b>${esc(j.nome)}</b><span>${esc(j.unidade)}</span><span>${esc(j.curso)}</span></div>
        ${REGRAS}
        <div class="ov-row"><button class="btn" id="st-go">Iniciar desafio</button></div>
        <div class="ov-row"><a class="btn ghost" href="ranking.html">Ver ranking</a><button class="btn ghost" id="st-skip">Só explorar o tear</button></div>
        <button class="ov-link" id="st-out">Não é você? Trocar de conta</button>`;
      $('#st-go').addEventListener('click', () => { closeStart(); countdown(); });
      $('#st-out').addEventListener('click', () => { Conta.sair(); renderAcct(); openStart(); });
    } else {
      card.innerHTML = `
        <h2 id="start-h">Raízes do Tear</h2>
        <p>Entre com seu ID para jogar o desafio e aparecer no ranking. Se ainda não tem, o cadastro leva 30 segundos.</p>
        ${REGRAS}
        <form id="st-form" autocomplete="off">
          <label class="fld" style="margin-top:0"><span>Já tenho ID</span>
            <input class="in id" id="st-id" placeholder="TEAR-0001" inputmode="text" aria-describedby="st-err"></label>
          <div class="ov-err" id="st-err">${esc(msg || '')}</div>
          <div class="ov-row"><button class="btn" type="submit" id="st-enter">Entrar</button></div>
        </form>
        <div class="ov-sep">ou</div>
        <div class="ov-row"><a class="btn ghost" href="cadastro.html?volta=desafio">Criar cadastro e gerar meu ID</a></div>
        <div class="ov-row"><button class="btn ghost" id="st-skip">Só explorar o tear</button></div>`;
      $('#st-form').addEventListener('submit', async e => {
        e.preventDefault();
        const b = $('#st-enter'), err = $('#st-err'), v = $('#st-id').value;
        if (!v.trim()) { err.textContent = 'Digite seu ID.'; return; }
        b.disabled = true; b.textContent = 'Entrando…'; err.textContent = '';
        try { await Conta.entrar(v); renderAcct(); openStart(); }
        catch (x) { err.textContent = x.message; b.disabled = false; b.textContent = 'Entrar'; }
      });
      setTimeout(() => { const i = $('#st-id'); if (i) i.focus(); }, 50);
    }
    $('#st-skip').addEventListener('click', () => { try { sessionStorage.setItem('tear.explorar', '1'); } catch (_) {} closeStart(); });
    start.hidden = false;
  }
  function closeStart() { start.hidden = true; }
  start.addEventListener('click', e => { if (e.target === start) closeStart(); });

  /* ---------- desafio ---------- */
  const G = { on: false, armed: false, p: 0, e: 0, t0: 0, last: 0, raf: 0 };

  function paint(left) {
    elT.textContent = Math.ceil(left);
    elT.classList.toggle('low', left <= 10);
    elP.textContent = G.p; elE.textContent = G.e; elS.textContent = pts(G.p, G.e);
  }

  function prepareLoom() {
    if (window.loomHardware) { window.loomHardware.hardwareActive = true; window.loomHardware.playing = false; }
    if (window.tearHW) { window.tearHW.expand && window.tearHW.expand(); window.tearHW.reset && window.tearHW.reset(); }
    if (playBtn) playBtn.disabled = true;
  }

  function countdown() {
    if (!Conta.atual()) { openStart(); return; }
    if (document.body.classList.contains('panel-open')) { const b = $('#panel-close'); if (b) b.click(); }
    document.body.classList.add('desafio-on');
    prepareLoom();
    G.on = false; G.armed = false; G.p = 0; G.e = 0;
    hud.hidden = false; paint(DUR);
    let n = 3; count.hidden = false; count.textContent = n;
    const iv = setInterval(() => {
      n--;
      if (n > 0) { count.textContent = n; return; }
      clearInterval(iv);
      count.textContent = 'Já!';
      setTimeout(() => { count.hidden = true; }, 600);
      begin();
    }, 800);
    G.iv = iv;
  }

  function begin() {
    G.on = true; G.t0 = performance.now(); G.last = 0;
    if (window.tearHW && window.tearHW.reset) window.tearHW.reset();
    if (window.tearHW && window.tearHW.guide) window.tearHW.guide('Valendo! Pedal esquerdo primeiro', '#2ecc71');
    const tick = now => {
      if (!G.on) return;
      const left = Math.max(0, DUR - (now - G.t0) / 1000);
      paint(left);
      if (left <= 0) { finish(); return; }
      G.raf = requestAnimationFrame(tick);
    };
    G.raf = requestAnimationFrame(tick);
  }

  window.addEventListener('tear:acao', ev => {
    if (!G.on) return;
    const now = performance.now();
    if (now - G.last < MIN_GAP) return;
    G.last = now;
    const d = ev.detail || {};
    if (d.ok) { if (d.passada) G.p++; }
    else { G.e++; hud.classList.remove('erro'); void hud.offsetWidth; hud.classList.add('erro'); }
    paint(Math.max(0, DUR - (now - G.t0) / 1000));
  });

  function cleanup() {
    G.on = false; cancelAnimationFrame(G.raf); clearInterval(G.iv);
    hud.hidden = true; count.hidden = true;
    document.body.classList.remove('desafio-on');
    if (playBtn) playBtn.disabled = false;
    if (window.tearHW && window.tearHW.refresh) window.tearHW.refresh();
  }

  function cancel() {
    if (!document.body.classList.contains('desafio-on')) return;
    cleanup();
    if (window.tearHW && window.tearHW.guide) window.tearHW.guide('Desafio cancelado');
  }
  $('#dz-cancel').addEventListener('click', cancel);
  window.addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('desafio-on')) cancel(); });

  function modoAtual() {
    const m = window.tearHW && window.tearHW.mode ? window.tearHW.mode() : 'virtual';
    return m === 'serial' ? 'usb' : m === 'ws' ? 'bridge' : 'virtual';
  }

  async function finish() {
    const p = G.p, e = G.e, modo = modoAtual();
    cleanup();
    showResult(p, e, null, 'Salvando no ranking…');
    try {
      const r = await Conta.registrar(p, e, DUR, modo);
      showResult(p, e, r);
    } catch (x) {
      showResult(p, e, null, 'Não foi possível salvar: ' + x.message, () => retry(p, e, modo));
    }
  }
  async function retry(p, e, modo) {
    showResult(p, e, null, 'Salvando no ranking…');
    try { showResult(p, e, await Conta.registrar(p, e, DUR, modo)); }
    catch (x) { showResult(p, e, null, 'Não foi possível salvar: ' + x.message, () => retry(p, e, modo)); }
  }

  function showResult(p, e, r, msg, onRetry) {
    const j = Conta.atual() || {};
    const recorde = r && r.melhor === r.pontos && r.pontos > 0;
    resCard.innerHTML = `
      <h2 id="res-h">${r ? (recorde ? 'Novo recorde pessoal!' : 'Fim do desafio') : 'Fim do desafio'}</h2>
      <p>${esc(primeiroNome(j.nome))} · ${esc(j.id || '')}</p>
      <div class="res-pts">${pts(p, e)} <span style="font-size:20px">pontos</span></div>
      <div class="res-grid">
        <div><small>Passadas</small><b>${p}</b></div>
        <div><small>Erros</small><b>${e}</b></div>
        <div><small>Posição</small><b>${r ? r.posicao + 'º de ' + r.total : '–'}</b></div>
      </div>
      ${r ? `<p>Seu melhor resultado: <b>${r.melhor} pontos</b>. ${p ? `Isso dá cerca de ${(p / 2).toLocaleString('pt-BR')} cm de tapete (2 passadas por cm).` : ''}</p>` : ''}
      ${msg ? `<p class="ov-err" style="margin:0 0 8px">${esc(msg)}</p>` : ''}
      <div class="ov-row">${onRetry ? '<button class="btn" id="res-retry">Tentar salvar de novo</button>' : '<button class="btn" id="res-again">Jogar de novo</button>'}</div>
      <div class="ov-row"><a class="btn ghost" href="ranking.html">Ver ranking</a><button class="btn ghost" id="res-close">Fechar</button></div>`;
    res.hidden = false;
    const a = $('#res-again'); if (a) a.addEventListener('click', () => { res.hidden = true; countdown(); });
    const rt = $('#res-retry'); if (rt) rt.addEventListener('click', onRetry);
    $('#res-close').addEventListener('click', () => { res.hidden = true; });
  }

  /* ---------- início ---------- */
  const mb = $('#menu-desafio');
  if (mb) mb.addEventListener('click', () => { const b = $('#panel-close'); if (b) b.click(); openStart(); });
  renderAcct();
  const params = new URLSearchParams(location.search);
  let explorar = false; try { explorar = sessionStorage.getItem('tear.explorar') === '1'; } catch (_) {}
  if (params.has('desafio') || !explorar) openStart();
  if (params.has('desafio')) history.replaceState(null, '', location.pathname);
})();
