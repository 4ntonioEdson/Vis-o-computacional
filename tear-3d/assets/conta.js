/* Conta do jogador e ranking (Supabase).
   O site só chama funções do banco (cadastrar_jogador, buscar_jogador, registrar_partida, ranking);
   as tabelas ficam fechadas para leitura e escrita direta. */
(function () {
  const SUPABASE_URL = 'https://roealtvtbenxgbalbzgq.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_Jq1TZg-eETcLpU6WOzUikw_-euSUV6i';   // chave pública (publishable), segura no navegador
  const KEY = 'tear.jogador';

  async function rpc(fn, args) {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(args || {})
    });
    let data = null;
    try { data = await r.json(); } catch (_) {}
    if (!r.ok) {
      const msg = (data && (data.message || data.hint)) || ('Erro ' + r.status);
      throw new Error(msg);
    }
    return data;
  }

  const store = {
    get() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (_) { return null; } },
    set(j) { try { localStorage.setItem(KEY, JSON.stringify(j)); } catch (_) {} },
    clear() { try { localStorage.removeItem(KEY); } catch (_) {} }
  };

  window.Conta = {
    atual: () => store.get(),
    sair: () => store.clear(),
    async cadastrar(nome, unidade, curso) {
      const rows = await rpc('cadastrar_jogador', { p_nome: nome, p_unidade: unidade, p_curso: curso });
      const j = rows && rows[0];
      if (!j) throw new Error('Não foi possível criar o cadastro.');
      store.set(j);
      return j;
    },
    async entrar(id) {
      const limpo = String(id || '').trim().toUpperCase().replace(/^(\d+)$/, n => 'TEAR-' + n.padStart(4, '0'));
      const rows = await rpc('buscar_jogador', { p_id: limpo });
      const j = rows && rows[0];
      if (!j) throw new Error('ID não encontrado. Confira o código ou faça o cadastro.');
      store.set({ id: j.id, nome: j.nome, unidade: j.unidade, curso: j.curso });
      return j;
    },
    async registrar(passadas, erros, duracao, modo) {
      const j = store.get(); if (!j) throw new Error('Entre com seu ID antes de jogar.');
      const rows = await rpc('registrar_partida', { p_jogador: j.id, p_passadas: passadas, p_erros: erros, p_duracao: duracao, p_modo: modo });
      return rows && rows[0];
    },
    ranking(unidade, limite) { return rpc('ranking', { p_unidade: unidade || null, p_limite: limite || 50 }); }
  };
})();
