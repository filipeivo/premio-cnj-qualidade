import { AjudaPagina, BotaoAjuda } from '../components/Ajuda';
import { useState } from 'preact/hooks';
import { useApp } from '../lib/app';
import { sb, msgErro } from '../lib/supabase';
import { PAPEL } from '../lib/format';
import { Btn, Field, toast } from '../components/ui';
import { TrocaPerfil } from '../components/Shell';
import { SecaoMfa } from '../components/Mfa';
import { ArteCabecalho } from '../components/ArteCabecalho';

export default function Perfil() {
  const { perfil, tribunal, tribunais, recarregarPerfil, papelAtivo, podeAlternar, podeUsuario, modoGestor, modoUsuario } = useApp();
  const [nome, setNome] = useState(perfil?.nome ?? '');
  const [s1, setS1] = useState('');
  const [s2, setS2] = useState('');
  const [salvando, setSalvando] = useState<'' | 'nome' | 'senha'>('');
  if (!perfil) return null;

  const salvarNome = async (e: Event) => {
    e.preventDefault();
    if (!nome.trim()) return;
    setSalvando('nome');
    const { error } = await sb.from('perfis').update({ nome: nome.trim() }).eq('id', perfil.id);
    setSalvando('');
    if (error) toast(msgErro(error), 'error'); else { toast('Nome atualizado.'); recarregarPerfil(); }
  };
  const salvarSenha = async (e: Event) => {
    e.preventDefault();
    if (s1.length < 8) { toast('A senha deve ter ao menos 8 caracteres.', 'error'); return; }
    if (s1 !== s2) { toast('As senhas não conferem.', 'error'); return; }
    setSalvando('senha');
    const { error } = await sb.auth.updateUser({ password: s1 });
    setSalvando('');
    if (error) toast(msgErro(error), 'error'); else { toast('Senha alterada.'); setS1(''); setS2(''); }
  };

  return (
    <>
      <div class="page-head com-arte"><ArteCabecalho nome="perfil" /><div><h1>Meu perfil</h1><p>{perfil.email} · {PAPEL[papelAtivo ?? perfil.papel]}{tribunal && papelAtivo !== 'admin' ? ` · ${tribunal.sigla}` : ''}</p><AjudaPagina id="pagina.perfil" /></div></div>
      {perfil.papel === 'admin' && perfil.status === 'ativo' && (
        <div class="card stack" style={{ maxWidth: 900, marginBottom: 16 }}>
          <h3>Perfil de acesso</h3>
          {podeAlternar ? (
            <>
              <p class="small muted">
                Você é administrador do sistema e também gestor do Prêmio do {tribunais.find((t) => t.id === perfil.tribunal_id)?.sigla}
                {podeUsuario ? `, com acesso de visualização como Ponto Focal da unidade ${perfil.unidade?.sigla ?? ''}` : ''}.
                {modoGestor ? ' Neste momento está vendo o sistema exatamente como um gestor vê: só os dados do seu tribunal, sem a área de administração.'
                  : modoUsuario ? ' Neste momento está vendo o sistema exatamente como o Ponto Focal dessa unidade vê: só os critérios em que ela é responsável.'
                  : ' Escolha abaixo com que perfil quer ver e usar o sistema.'}
              </p>
              <TrocaPerfil compacto />
              {!podeUsuario && <p class="small muted">Para também ver como Ponto Focal de uma unidade, vincule seu usuário a ela em Administração › Todos os usuários (campo “Unidade”).</p>}
            </>
          ) : (
            <p class="small muted">Para também atuar como gestor de um tribunal, vincule seu usuário a ele em Administração › Todos os usuários (campo “Tribunal”). Depois disso aparece a opção “Ver como”.</p>
          )}
        </div>
      )}
      <div class="grid g2" style={{ maxWidth: 900 }}>
        <form class="card stack" onSubmit={salvarNome}>
          <h3>Dados pessoais<BotaoAjuda id="perfil.dados" /></h3>
          <Field label="Nome"><input class="input" value={nome} onInput={(e) => setNome((e.target as HTMLInputElement).value)} /></Field>
          <div><Btn class="btn primary" carregando={salvando === 'nome'} type="submit">Salvar nome</Btn></div>
        </form>
        <form class="card stack" onSubmit={salvarSenha}>
          <h3>Alterar senha<BotaoAjuda id="perfil.senha" /></h3>
          <Field label="Nova senha"><input class="input" type="password" autocomplete="new-password" value={s1} onInput={(e) => setS1((e.target as HTMLInputElement).value)} /></Field>
          <Field label="Confirme a nova senha"><input class="input" type="password" autocomplete="new-password" value={s2} onInput={(e) => setS2((e.target as HTMLInputElement).value)} /></Field>
          <div><Btn class="btn primary" carregando={salvando === 'senha'} type="submit">Alterar senha</Btn></div>
        </form>
      </div>
      <SecaoMfa />
    </>
  );
}
