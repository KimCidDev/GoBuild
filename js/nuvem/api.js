// Conversa com o banco da Go! (Supabase) só com fetch: login, novidades e gravação.
const erro = (msg, extra = {}) => Object.assign(new Error(msg), extra);

export function criarApi({ url, chave, sessao, buscar = (...a) => fetch(...a), agora = () => Date.now() }) {
  let renovando = null;
  async function pedir(caminho, { metodo = 'GET', corpo, token } = {}) {
    let r;
    try {
      r = await buscar(url + caminho, { method: metodo, headers: { apikey: chave, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(corpo ? { 'content-type': 'application/json' } : {}) }, body: corpo ? JSON.stringify(corpo) : undefined });
    } catch { throw erro('Sem internet.', { semInternet: true }); }
    const texto = await r.text();
    let j = null; try { j = texto ? JSON.parse(texto) : null; } catch { /* resposta que não é JSON */ }
    if (r.ok) return j;
    const m = j?.message || j?.msg || j?.error_description || '';
    if (r.status === 401 || j?.code === '28000') throw erro('A tua entrada venceu. Entre de novo.', { venceu: true });
    if (r.status === 403 || j?.code === '42501') throw erro('Este login não tem acesso ao sistema.', { semAcesso: true });
    if (r.status >= 500 || r.status === 429) throw erro('O servidor não respondeu direito. O sistema tenta de novo sozinho.', { semInternet: true });
    throw erro(m || `Erro ${r.status}.`, { invalido: true, status: r.status, codigo: j?.error_code || j?.code });
  }
  const guardar = (j) => { const s = { access: j.access_token, refresh: j.refresh_token, vence: agora() + (j.expires_in || 3600) * 1000, email: j.user?.email || sessao.ler()?.email || '' }; sessao.gravar(s); return s; };

  async function token(forcar = false) {
    const s = sessao.ler();
    if (!s) throw erro('Entre para continuar.', { venceu: true });
    if (!forcar && s.vence - agora() > 60000) return s.access;
    renovando ||= (async () => {
      try { return guardar(await pedir('/auth/v1/token?grant_type=refresh_token', { metodo: 'POST', corpo: { refresh_token: sessao.ler().refresh } })).access; } catch (e) {
        if (!e.invalido && !e.venceu && !e.semAcesso) throw e;
        const outra = sessao.ler();                                       // outra aba pode ter renovado antes
        if (outra && outra.refresh !== s.refresh && outra.vence - agora() > 60000) return outra.access;
        throw erro('A tua entrada venceu. Entre de novo.', { venceu: true });
      } finally { renovando = null; }
    })();
    return renovando;
  }
  async function comLogin(caminho, op = {}) {
    try { return await pedir(caminho, { ...op, token: await token() }); } catch (e) {
      if (!e.venceu || !sessao.ler()) throw e;
      return pedir(caminho, { ...op, token: await token(true) });
    }
  }

  return {
    async entrar(email, senha) {
      try { guardar(await pedir('/auth/v1/token?grant_type=password', { metodo: 'POST', corpo: { email: email.trim().toLowerCase(), password: senha } })); } catch (e) {
        if (e.invalido || e.venceu) throw erro('E-mail ou senha não conferem.');
        throw e;
      }
    },
    membro: () => comLogin('/rest/v1/rpc/entrar', { metodo: 'POST', corpo: {} }),
    async trocarSenha(nova) {
      try { await comLogin('/auth/v1/user', { metodo: 'PUT', corpo: { password: nova } }); } catch (e) {
        if (e.codigo === 'same_password') throw erro('A senha nova precisa ser diferente da atual.');
        if (e.codigo === 'weak_password') throw erro('Senha fraca. Use mais caracteres, com letras e números.');
        throw e;
      }
    },
    async sair() { try { await pedir('/auth/v1/logout?scope=local', { metodo: 'POST', token: await token() }); } catch { /* sem internet: sai daqui mesmo assim */ } sessao.gravar(null); },
    puxar: (desde, limite) => comLogin(`/rest/v1/registros?select=tipo,chave,obra_id,dados,versao,seq,excluido,alterado_nome&seq=gt.${Number(desde)}&order=seq.asc&limit=${Number(limite)}`),
    gravar: (mudancas) => comLogin('/rest/v1/rpc/gravar', { metodo: 'POST', corpo: { mudancas } }),
  };
}
