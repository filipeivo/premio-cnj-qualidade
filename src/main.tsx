import { render } from 'preact';
import './lib/estilos-px';
import { useEffect } from 'preact/hooks';
import { LocationProvider, Router, Route, lazy, ErrorBoundary, useLocation } from 'preact-iso';
import '@fontsource-variable/inter/wght.css';
import './styles/global.css';
import { AppProvider, useApp } from './lib/app';
import { configurado } from './lib/supabase';
import { Shell, TemaToggle } from './components/Shell';
import { Loading, Toasts } from './components/ui';
import { NovaVersao } from './lib/versao';
import { Marca } from './components/icons';
import { AvisoMfaAdmin, TelaCodigoMfa } from './components/Mfa';
import Dashboard from './pages/Dashboard';

const Landing = lazy(() => import('./pages/Landing'));
const Publico = lazy(() => import('./pages/Publico'));
const Confirmar = lazy(() => import('./pages/Confirmar'));
const Laboratorio = lazy(() => import('./pages/Laboratorio'));
const Criterios = lazy(() => import('./pages/Criterios'));
const CriterioDetalhe = lazy(() => import('./pages/CriterioDetalhe'));
const Unidades = lazy(() => import('./pages/Unidades'));
const Usuarios = lazy(() => import('./pages/Usuarios'));
const TribunalConfig = lazy(() => import('./pages/TribunalConfig'));
const Perfil = lazy(() => import('./pages/Perfil'));
const Medicao = lazy(() => import('./pages/Medicao'));
const Gestao = lazy(() => import('./pages/Gestao'));
const MedicaoCiclo = lazy(() => import('./pages/MedicaoCiclo'));
const PainelAdmin = lazy(() => import('./pages/PainelAdmin'));
const Ajuda = lazy(() => import('./pages/Ajuda'));
const AdminCertames = lazy(() => import('./pages/admin/Certames'));
const AdminCriterios = lazy(() => import('./pages/admin/Criterios'));
const AdminSubpremios = lazy(() => import('./pages/admin/Subpremios'));
const AdminTribunais = lazy(() => import('./pages/admin/Tribunais'));

function Redirecionar({ para }: { para: string }) {
  const { route } = useLocation();
  useEffect(() => route(para, true), [para]);
  return null;
}

// link aberto sem sessão (ex.: e-mail da medição do período): volta para ele depois de entrar
const VOLTAR = 'voltarPara';
function guardarDestino(path: string) {
  try { if (path !== '/' && path !== '/entrar') sessionStorage.setItem(VOLTAR, path + location.search); } catch { /* */ }
}
function destinoGuardado(): string {
  try { const v = sessionStorage.getItem(VOLTAR); sessionStorage.removeItem(VOLTAR); return v && v.startsWith('/') && !v.startsWith('//') ? v : '/'; } catch { return '/'; }
}

function NaoEncontrado() {
  return <div class="empty"><h2>Página não encontrada</h2><p style={{ marginTop: 8 }}><a href="/">Voltar ao painel</a></p></div>;
}

function TelaStatus({ titulo, texto }: { titulo: string; texto: string }) {
  const { sair, recarregarPerfil } = useApp();
  return (
    <div class="center-screen">
      <div class="center-card card" style={{ padding: 32 }}>
        <Marca size={44} />
        <h1>{titulo}</h1>
        <p class="muted">{texto}</p>
        <div class="row" style={{ marginTop: 8 }}>
          <button class="btn" onClick={() => recarregarPerfil()}>Verificar novamente</button>
          <button class="btn ghost" onClick={sair}>Sair</button>
          <TemaToggle />
        </div>
      </div>
    </div>
  );
}

function Rotas() {
  const { pronto, session, perfil, isAdmin, isGestor, papelAtivo, aal } = useApp();
  const { path } = useLocation();

  // laboratório de efeitos WebGL: público, sem banco (dados ilustrativos)
  if (path === '/laboratorio') return <Router>{[<Route path="/laboratorio" component={Laboratorio} />]}</Router>;
  if (!configurado) return <TelaStatus titulo="Configuração pendente" texto="Defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY para conectar a plataforma ao banco de dados." />;
  if (path === '/publico') return <Router>{[<Route path="/publico" component={Publico} />]}</Router>;
  // links dos e-mails: funciona com ou sem sessão; valida o link só quando a pessoa clica
  if (path === '/confirmar') return <Router>{[<Route path="/confirmar" component={Confirmar} />]}</Router>;
  if (!pronto) return <Loading texto="Carregando plataforma…" />;
  if (!session) {
    if (path === '/entrar') return <Router>{[<Route path="/entrar" component={Landing} />]}</Router>;
    guardarDestino(path);
    return <Redirecionar para="/entrar" />;
  }
  // conta com autenticador cadastrado: depois da senha, o código do aplicativo (sessão aal2)
  if (aal && aal.proximo === 'aal2' && aal.atual !== 'aal2') return <TelaCodigoMfa />;
  if (path === '/entrar') return <Redirecionar para={destinoGuardado()} />;
  if (!perfil) return <Loading texto="Carregando perfil…" />;
  if (perfil.status === 'pendente') {
    return <TelaStatus titulo="Cadastro em análise"
      texto={perfil.papel === 'gestor'
        ? 'Seu cadastro como gestor do Prêmio foi recebido e aguarda aprovação da administração do sistema.'
        : 'Seu cadastro foi recebido e aguarda a aprovação do gestor do Prêmio do seu tribunal, que também vinculará sua unidade.'} />;
  }
  if (perfil.status === 'inativo') return <TelaStatus titulo="Acesso inativo" texto="Seu acesso foi desativado. Procure o gestor do Prêmio do seu tribunal." />;

  // administrador: o painel é o do sistema; o painel de um tribunal fica na "Visão dos Tribunais"
  const rotas = [
    <Route path="/" component={isAdmin ? PainelAdmin : Dashboard} />,
    <Route path="/visao-tribunais" component={Dashboard} />,
    <Route path="/criterios" component={Criterios} />,
    <Route path="/criterios/:id" component={CriterioDetalhe} />,
    <Route path="/medicao" component={Medicao} />,
    <Route path="/medicao/:id" component={MedicaoCiclo} />,
    // não há importação por planilha: a medição é manual (tela do período), pela view do tribunal ou pelo DataJud
    <Route path="/importar" component={() => <Redirecionar para="/medicao" />} />,
    <Route path="/unidades" component={Unidades} />,
    <Route path="/usuarios" component={Usuarios} />,
    <Route path="/tribunal" component={TribunalConfig} />,
    <Route path="/perfil" component={Perfil} />,
    <Route path="/ajuda" component={Ajuda} />,
  ];
  // Gestão do Prêmio: só o gestor do Prêmio (e o administrador); o Ponto Focal não tem a rota
  if (isGestor) rotas.push(<Route path="/gestao" component={Gestao} />);
  if (isAdmin) {
    rotas.push(
      <Route path="/admin/certames" component={AdminCertames} />,
      <Route path="/admin/criterios" component={AdminCriterios} />,
      <Route path="/admin/subpremios" component={AdminSubpremios} />,
      <Route path="/admin/tribunais" component={AdminTribunais} />,
      <Route path="/admin/usuarios" component={Usuarios} />,
    );
  }
  rotas.push(<Route default component={NaoEncontrado} />);
  return <Shell key={papelAtivo ?? ''}><AvisoMfaAdmin /><Router>{rotas}</Router></Shell>;
}

function App() {
  return (
    <LocationProvider>
      <ErrorBoundary>
        <AppProvider>
          <Rotas />
          <Toasts />
          <NovaVersao />
        </AppProvider>
      </ErrorBoundary>
    </LocationProvider>
  );
}

render(<App />, document.getElementById('app')!);
