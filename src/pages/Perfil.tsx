import { useState } from 'preact/hooks';
import { useApp } from '../lib/app';
import { sb, msgErro } from '../lib/supabase';
import { PAPEL } from '../lib/format';
import { Btn, Field, toast } from '../components/ui';

export default function Perfil() {
  const { perfil, tribunal, recarregarPerfil } = useApp();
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
      <div class="page-head"><div><h1>Meu perfil</h1><p>{perfil.email} · {PAPEL[perfil.papel]}{tribunal && perfil.papel !== 'admin' ? ` · ${tribunal.sigla}` : ''}</p></div></div>
      <div class="grid g2" style={{ maxWidth: 900 }}>
        <form class="card stack" onSubmit={salvarNome}>
          <h3>Dados pessoais</h3>
          <Field label="Nome"><input class="input" value={nome} onInput={(e) => setNome((e.target as HTMLInputElement).value)} /></Field>
          <div><Btn class="btn primary" carregando={salvando === 'nome'} type="submit">Salvar nome</Btn></div>
        </form>
        <form class="card stack" onSubmit={salvarSenha}>
          <h3>Alterar senha</h3>
          <Field label="Nova senha"><input class="input" type="password" autocomplete="new-password" value={s1} onInput={(e) => setS1((e.target as HTMLInputElement).value)} /></Field>
          <Field label="Confirme a nova senha"><input class="input" type="password" autocomplete="new-password" value={s2} onInput={(e) => setS2((e.target as HTMLInputElement).value)} /></Field>
          <div><Btn class="btn primary" carregando={salvando === 'senha'} type="submit">Alterar senha</Btn></div>
        </form>
      </div>
    </>
  );
}
