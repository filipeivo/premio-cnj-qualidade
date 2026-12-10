import { useState } from 'preact/hooks';
import { useLocation } from 'preact-iso';
import type { EmailOtpType } from '@supabase/supabase-js';
import { sb, msgErro } from '../lib/supabase';
import { Btn, Field, toast } from '../components/ui';
import { Marca } from '../components/icons';
import { TemaToggle } from '../components/Shell';

const TIPOS: EmailOtpType[] = ['recovery', 'email', 'signup', 'invite', 'magiclink', 'email_change'];

/**
 * Destino dos links enviados por e-mail (convite, confirmação de cadastro e redefinição de senha).
 * Convite: a conta nasce sem senha; a pessoa informa o nome e escolhe a senha aqui, e o banco ativa o perfil (028).
 *
 * O link NÃO é validado ao abrir a página: os sistemas de segurança de e-mail dos
 * tribunais abrem os links das mensagens para verificá-los e, se a validação fosse
 * automática, gastariam o link de uso único antes da pessoa. A validação (verifyOtp)
 * só acontece quando a pessoa clica no botão ou envia o formulário.
 */
export default function Confirmar() {
  const { query, route } = useLocation();
  const tokenHash = query.token_hash ?? '';
  const tipo = (TIPOS as string[]).includes(query.type ?? '') ? (query.type as EmailOtpType) : null;
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [verificado, setVerificado] = useState(false);
  const [nome, setNome] = useState('');
  const [s1, setS1] = useState('');
  const [s2, setS2] = useState('');

  const verificar = async (t: EmailOtpType) => {
    if (verificado) return true;
    const { error } = await sb.auth.verifyOtp({ token_hash: tokenHash, type: t });
    if (error) { setErro(msgErro(error)); return false; }
    setVerificado(true);
    return true;
  };

  const redefinir = async (e: Event) => {
    e.preventDefault(); setErro('');
    if (s1.length < 8) return setErro('A senha deve ter ao menos 8 caracteres.');
    if (s1 !== s2) return setErro('As senhas não conferem.');
    setCarregando(true);
    if (!(await verificar('recovery'))) { setCarregando(false); return; }
    const { error } = await sb.auth.updateUser({ password: s1 });
    setCarregando(false);
    if (error) return setErro(msgErro(error));   // o link já foi usado, mas a pessoa está conectada e pode tentar de novo
    toast('Senha alterada. Você já está conectado.');
    route('/', true);
  };

  const aceitarConvite = async (e: Event) => {
    e.preventDefault(); setErro('');
    if (nome.trim().length < 3) return setErro('Informe seu nome completo.');
    if (s1.length < 8) return setErro('A senha deve ter ao menos 8 caracteres.');
    if (s1 !== s2) return setErro('As senhas não conferem.');
    setCarregando(true);
    if (!(await verificar('invite'))) { setCarregando(false); return; }
    const { data, error } = await sb.auth.updateUser({ password: s1, data: { nome: nome.trim() } });
    if (!error && data.user) await sb.from('perfis').update({ nome: nome.trim() }).eq('id', data.user.id);
    setCarregando(false);
    if (error) return setErro(msgErro(error));   // o link já foi usado, mas a pessoa está conectada: pode definir a senha em Meu perfil
    toast('Convite aceito. Você já está conectado.');
    route('/', true);
  };

  const confirmar = async () => {
    if (!tipo) return;
    setErro(''); setCarregando(true);
    const ok = await verificar(tipo);
    setCarregando(false);
    if (!ok) return;
    toast(tipo === 'magiclink' ? 'Acesso liberado.' : 'E-mail confirmado.');
    route('/', true);
  };

  const titulo = !tokenHash || !tipo ? 'Link inválido'
    : tipo === 'recovery' ? 'Redefinir senha'
    : tipo === 'invite' ? 'Aceitar convite'
    : tipo === 'email_change' ? 'Confirmar novo e-mail'
    : tipo === 'magiclink' ? 'Entrar na plataforma'
    : 'Confirmar e-mail';

  return (
    <div class="center-screen">
      <div class="center-card card confirmar" style={{ padding: 32 }}>
        <Marca size={44} />
        <h1>{titulo}</h1>
        {!tokenHash || !tipo ? (
          <p class="muted">Este link está incompleto. Abra novamente o link do e-mail ou peça um novo na página de acesso.</p>
        ) : tipo === 'invite' ? (
          <form class="stack confirmar-form" onSubmit={aceitarConvite}>
            <p class="muted">Você foi convidado para a plataforma do Prêmio CNJ de Qualidade. Informe seu nome e escolha a senha de acesso.</p>
            <Field label="Nome completo"><input class="input" autocomplete="name" required value={nome} onInput={(e) => setNome((e.target as HTMLInputElement).value)} /></Field>
            <Field label="Senha"><input class="input" type="password" autocomplete="new-password" required minLength={8} value={s1} onInput={(e) => setS1((e.target as HTMLInputElement).value)} /></Field>
            <Field label="Confirme a senha"><input class="input" type="password" autocomplete="new-password" required value={s2} onInput={(e) => setS2((e.target as HTMLInputElement).value)} /></Field>
            {erro && <div class="alert error" role="alert">{erro}</div>}
            <Btn class="btn primary" type="submit" carregando={carregando}>Aceitar convite e entrar</Btn>
          </form>
        ) : tipo === 'recovery' ? (
          <form class="stack confirmar-form" onSubmit={redefinir}>
            <p class="muted">Escolha a nova senha de acesso à plataforma do Prêmio CNJ de Qualidade.</p>
            <Field label="Nova senha"><input class="input" type="password" autocomplete="new-password" required minLength={8} value={s1} onInput={(e) => setS1((e.target as HTMLInputElement).value)} /></Field>
            <Field label="Confirme a nova senha"><input class="input" type="password" autocomplete="new-password" required value={s2} onInput={(e) => setS2((e.target as HTMLInputElement).value)} /></Field>
            {erro && <div class="alert error" role="alert">{erro}</div>}
            <Btn class="btn primary" type="submit" carregando={carregando}>Salvar nova senha</Btn>
          </form>
        ) : (
          <div class="stack confirmar-form">
            <p class="muted">{tipo === 'magiclink' ? 'Clique no botão abaixo para entrar.' : 'Clique no botão abaixo para concluir a confirmação do seu e-mail.'}</p>
            {erro && <div class="alert error" role="alert">{erro}</div>}
            <Btn class="btn primary" type="button" carregando={carregando} onClick={confirmar}>{tipo === 'magiclink' ? 'Entrar' : 'Confirmar meu e-mail'}</Btn>
          </div>
        )}
        <div class="row" style={{ marginTop: 4 }}>
          <a class="btn ghost sm" href="/entrar">Ir para a página de acesso</a>
          <TemaToggle />
        </div>
      </div>
    </div>
  );
}
