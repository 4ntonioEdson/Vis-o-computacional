/* Organização da página: tela inicial, abas (História, Produção, Circuito, Mais),
   linha do tempo e lugar do controle dos pedais. */
(function () {
  const $ = s => document.querySelector(s);
  const body = document.body;
  const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const setPanel = open => window.loomUI && window.loomUI.setPanel(open);
  const TITULOS = { historia: 'História', producao: 'Produção', circuito: 'Circuito dos pedais', mais: 'Mais opções' };

  /* ---------- tela inicial ---------- */
  function mostrarInicio() {
    if (window.loomAPI) window.loomAPI.select(null);
    setPanel(false);
    body.classList.add('home-on');
    const iso = document.querySelector('[data-view="iso"]'); if (iso) iso.click();
    setTimeout(() => { const b = $('#go-explorar'); if (b) b.focus(); }, 50);
  }
  function explorar() { body.classList.remove('home-on'); }
  $('#go-explorar').addEventListener('click', explorar);
  $('#go-jogar').addEventListener('click', () => window.Jogo && window.Jogo.iniciar());
  $('#home-btn').addEventListener('click', mostrarInicio);
  window.UI = { mostrarInicio, explorar, abrirAba };

  /* ---------- abas ---------- */
  const tabBtns = [...document.querySelectorAll('.tabs [data-tab]')];
  let abaAtual = null;
  function abrirAba(nome) {
    if (abaAtual === nome && body.classList.contains('panel-open')) { setPanel(false); return; }
    abaAtual = nome;
    document.querySelectorAll('#panel .tab').forEach(t => { t.hidden = t.dataset.tab !== nome; });
    $('#panel-title').textContent = TITULOS[nome] || '';
    $('#panel').scrollTop = 0;
    setPanel(true);
    marcarAbas();
  }
  function marcarAbas() {
    const aberto = body.classList.contains('panel-open');
    tabBtns.forEach(b => b.setAttribute('aria-pressed', String(aberto && b.dataset.tab === abaAtual)));
  }
  tabBtns.forEach(b => b.addEventListener('click', () => abrirAba(b.dataset.tab)));
  new MutationObserver(marcarAbas).observe(body, { attributes: true, attributeFilter: ['class'] });
  document.querySelectorAll('#panel .tab').forEach(t => { t.hidden = true; });

  // atalhos: H história, P produção
  window.addEventListener('keydown', e => {
    if (body.classList.contains('hero-on') || body.classList.contains('home-on')) return;
    if (e.target.closest && e.target.closest('input, textarea, select')) return;
    if (!$('#jogo').hidden) return;
    if (e.key === 'p' || e.key === 'P') abrirAba('producao');
    else if (e.key === 'h' || e.key === 'H') abrirAba('historia');
  });

  /* ---------- peças uma a uma ---------- */
  $('#tour-btn').addEventListener('click', () => {
    const T = window.TEAR; if (!T) return;
    T.setSel(T.selected || T.TOUR[0]);
  });

  /* ---------- linha do tempo ---------- */
  const hist = $('#hist');
  if (hist && window.HISTORIA) {
    hist.innerHTML = window.HISTORIA.map((h, i) => `
      <li>
        <span class="hist-when">${esc(h.quando)}</span>
        <h3>${esc(h.titulo)}</h3>
        <p>${esc(h.texto)}</p>
        <div class="hist-foot">
          <a href="${esc(h.url)}" target="_blank" rel="noopener">Fonte: ${esc(h.fonte)}</a>
          ${h.peca ? `<button class="btn ghost small" data-peca="${esc(h.peca)}">Ver no tear</button>` : ''}
        </div>
      </li>`).join('');
    hist.addEventListener('click', e => {
      const b = e.target.closest('[data-peca]'); if (!b) return;
      if (window.innerWidth < 900) setPanel(false);
      window.TEAR.setSel(b.dataset.peca);
    });
  }

  /* ---------- controle dos pedais: na aba Circuito; no jogo, flutuando no canto ---------- */
  const slot = $('#hw-slot');
  function posicionarPedais() {
    const hud = document.getElementById('hw-status-badge');
    if (!hud || !slot) return;
    const noJogo = body.classList.contains('hero-on');
    if (noJogo && hud.parentElement !== body) body.appendChild(hud);
    else if (!noJogo && hud.parentElement !== slot) slot.appendChild(hud);
    if (!noJogo && hud.classList.contains('min')) { const m = document.getElementById('hw-min'); if (m) m.click(); }
  }
  new MutationObserver(posicionarPedais).observe(body, { attributes: true, attributeFilter: ['class'], childList: true });
  posicionarPedais();

  /* ---------- início ---------- */
  const params = new URLSearchParams(location.search);
  if (params.has('explorar')) explorar();
  if (params.has('jogar')) {
    const abrirJogo = () => window.Jogo && window.Jogo.iniciar();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', abrirJogo); else setTimeout(abrirJogo, 0);
  }
  if (params.has('explorar') || params.has('jogar')) history.replaceState(null, '', location.pathname);
})();
