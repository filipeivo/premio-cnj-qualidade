#!/usr/bin/env python3
"""Coleta automática dos indicadores do Prêmio pela API Pública do DataJud (CNJ).

Pronta para uso quando a API voltar a aceitar a chave pública (em 10/12/2026 a chave publicada na wiki do
CNJ respondia 401 "api key has been invalidated"). Só usa a biblioteca padrão do Python (3.10+).

Comandos
  verificar  testa a chave na API do tribunal                       (sai com código 3 se a chave não vale)
  coletar    lê os processos do tribunal, calcula os indicadores e grava um relatório JSON
  itens      lista os itens coletados e os que a API Pública não permite medir

Exemplos
  python3 scripts/coletar-datajud.py verificar --tribunal TJSC
  python3 scripts/coletar-datajud.py coletar --tribunal TJSC --certame 2027 --amostra 100000 --saida rel.json
  python3 scripts/coletar-datajud.py coletar --tribunal TJSC --certame 2027 --gravar   # grava no Supabase

Chave da API: --chave, variável DATAJUD_API_KEY, config_sistema.datajud_api_key (com --gravar) ou a chave da wiki.
Gravação (--gravar): variáveis SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY. Registra a execução em datajud_coletas e,
nos critérios cuja fonte no tribunal é "DataJud" (Medição do período › Fonte dos critérios), grava o valor do
indicador na medição do período aberto; a pontuação sai das faixas do item (trigger do banco). Critérios com
fonte "Manual" não são alterados: o valor coletado fica só como referência no relatório.

Limites da API Pública (Portaria CNJ 160/2020): sem processos sigilosos, sem partes, documentos, CPF do
magistrado, prioridade, classe do movimento e complementos não tabelados. Os valores são aproximações.
"""
import argparse
import json
import os
import random
import sys
import time
import urllib.error
import urllib.request
from datetime import date, datetime, timezone
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
API = 'https://api-publica.datajud.cnj.jus.br'
CHAVE_WIKI = 'cDZHYzlZa0JadVREZDJCendQbXY6SkJlTzNjLV9TRENyQk1RdnFKZGRQdw=='  # datajud-wiki.cnj.jus.br/api-publica/acesso
CAMPOS = ['numeroProcesso', 'classe', 'assuntos', 'grau', 'dataAjuizamento', 'formato', 'orgaoJulgador', 'movimentos', 'nivelSigilo']
AVISO = 'Aproximação pela API Pública do DataJud: sem processos sigilosos e com os campos públicos.'


class ChaveInvalida(Exception):
    pass


class ApiIndisponivel(Exception):
    pass


# ---------------------------------------------------------------- API Pública ----------------------------------------------------------------
def indice(tribunal):
    """TJSC -> api_publica_tjsc · TRE-SC -> api_publica_tre-sc (aliases da wiki do DataJud)."""
    return 'api_publica_' + tribunal.strip().lower()


class ApiDatajud:
    def __init__(self, chave, tribunal, base=API, tentativas=4, transporte=None):
        self.chave, self.url = chave, f'{base.rstrip("/")}/{indice(tribunal)}/_search'
        self.tentativas = tentativas
        self.transporte = transporte or self._http

    def _http(self, corpo):
        req = urllib.request.Request(self.url, data=json.dumps(corpo).encode(), method='POST',
                                     headers={'Authorization': f'APIKey {self.chave}', 'Content-Type': 'application/json'})
        try:
            with urllib.request.urlopen(req, timeout=180) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            try:
                return e.code, json.loads(e.read() or b'{}')
            except ValueError:
                return e.code, {}

    def buscar(self, corpo):
        espera = 2
        for n in range(self.tentativas):
            try:
                status, resp = self.transporte(corpo)
            except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
                status, resp = 0, {'error': str(e)}
            if status == 200:
                return resp
            if status in (401, 403):
                raise ChaveInvalida(motivo(resp) or f'HTTP {status}')
            if n == self.tentativas - 1 or status not in (0, 429, 500, 502, 503, 504):
                raise ApiIndisponivel(motivo(resp) or f'HTTP {status}')
            time.sleep(espera)
            espera *= 2
        raise ApiIndisponivel('sem resposta')

    def verificar(self):
        """{'status': 'ok'|'chave_invalida'|'indisponivel', 'documentos': int|None, 'mensagem': str}"""
        try:
            r = self.buscar({'size': 0, 'track_total_hits': True, 'query': {'match_all': {}}})
            total = (r.get('hits') or {}).get('total') or {}
            return {'status': 'ok', 'documentos': total.get('value') if isinstance(total, dict) else total, 'mensagem': 'Chave aceita.'}
        except ChaveInvalida as e:
            return {'status': 'chave_invalida', 'documentos': None, 'mensagem': str(e)}
        except ApiIndisponivel as e:
            return {'status': 'indisponivel', 'documentos': None, 'mensagem': str(e)}

    def percorrer(self, filtro, lote=1000, limite=None):
        """Todos os processos do filtro, em ordem de @timestamp, paginando com search_after (wiki, exemplo 3)."""
        depois, lidos = None, 0
        while True:
            corpo = {'size': lote, 'query': filtro, '_source': CAMPOS, 'sort': [{'@timestamp': {'order': 'asc'}}]}
            if depois is not None:
                corpo['search_after'] = depois
            hits = (self.buscar(corpo).get('hits') or {}).get('hits') or []
            for h in hits:
                yield h.get('_id'), h.get('_source') or {}
                lidos += 1
                if limite and lidos >= limite:
                    return
            if len(hits) < lote:
                return
            depois = hits[-1].get('sort')

    def amostrar(self, filtro, n, lote=10000, semente=None):
        """Amostra aleatória de até n processos (random_score com sementes diferentes, sem repetir processo).
        Se a API recusar o random_score, lê os n primeiros processos por @timestamp (self.modo = 'sequencial')."""
        rnd, vistos, sem_novos = random.Random(semente), set(), 0
        self.modo = 'amostra'
        while len(vistos) < n and sem_novos < 3:
            corpo = {'size': min(lote, n - len(vistos)), '_source': CAMPOS,
                     'query': {'function_score': {'query': filtro, 'random_score': {'seed': rnd.randint(1, 2**31), 'field': '_seq_no'}}}}
            try:
                resp = self.buscar(corpo)
            except ApiIndisponivel:
                if vistos:
                    raise
                self.modo = 'sequencial'
                yield from self.percorrer(filtro, limite=n)
                return
            novos = 0
            for h in (resp.get('hits') or {}).get('hits') or []:
                if h.get('_id') not in vistos:
                    vistos.add(h.get('_id')); novos += 1
                    yield h.get('_id'), h.get('_source') or {}
            sem_novos = 0 if novos else sem_novos + 1


def motivo(resp):
    err = (resp or {}).get('error')
    if isinstance(err, dict):
        causa = (err.get('root_cause') or [{}])[0]
        return causa.get('additional_unsuccessful_credentials') or causa.get('reason') or err.get('reason')
    return err


# ---------------------------------------------------------------- TPU ----------------------------------------------------------------
class Tpu:
    """Tabelas Processuais Unificadas (supabase/data/tpu/tpu.json, gerado por scripts/gerar-tpu.py)."""

    def __init__(self, dados):
        self.classes, self.assuntos, self.movimentos = dados['classes'], dados['assuntos'], dados['movimentos']
        comp = dados['complementos']
        self.nome_compl = {int(k): v[1] for k, v in comp.items()}
        self.tabelados = {int(k) for k, v in comp.items() if v[0] == 'tabelado'}
        self.compl_mov = {int(k): [c for c in v if c in self.tabelados] for k, v in dados['complementos_movimento'].items()}
        self.valores = {int(k): set(v) for k, v in dados['valores_tabelados'].items()}

    @classmethod
    def carregar(cls, caminho=None):
        return cls(json.loads(Path(caminho or RAIZ / 'supabase/data/tpu/tpu.json').read_text()))

    def classe_valida(self, cod):
        x = self.classes.get(str(cod))
        return bool(x and x[2])                       # existe e é de último nível

    def assunto_valido(self, cod):
        x = self.assuntos.get(str(cod))
        return bool(x and (x[2] or x[1] >= 3))        # folha ou nível 3+

    def movimento_valido(self, cod):
        x = self.movimentos.get(str(cod))
        return bool(x and x[2])                       # existe e é de último nível

    def complemento_valido(self, mov, seq):
        """O movimento tem o complemento tabelado `seq` com valor da tabela (casa por código ou pelo nome da variável)."""
        nome = self.nome_compl.get(seq)
        for c in mov.get('complementosTabelados') or []:
            if c.get('codigo') == seq or (nome and c.get('descricao') == nome):
                if c.get('valor') in self.valores.get(seq, ()):
                    return True
        return False


def codigo(x):
    try:
        return int((x or {}).get('codigo'))
    except (TypeError, ValueError):
        return None


# ---------------------------------------------------------------- Indicadores ----------------------------------------------------------------
class Razao:
    """Indicador = numerador ÷ denominador × 100."""
    item = nome = base = ''
    regra = ''

    def __init__(self, tpu):
        self.tpu, self.num, self.den = tpu, 0, 0

    def processar(self, p):
        raise NotImplementedError

    def resultado(self):
        valor = round(100 * self.num / self.den, 4) if self.den else None
        return {'item': self.item, 'nome': self.nome, 'valor': valor, 'numerador': self.num, 'denominador': self.den,
                'base': self.base, 'regra': self.regra}


class AssuntosValidos(Razao):
    item, nome, base = 'DAT.12.I.a1', 'Processos com assuntos válidos', 'processos'
    regra = 'Processo com ao menos um assunto e todos existentes na TPU, de último nível ou nível 3+.'

    def processar(self, p):
        cods = [codigo(a) for a in p.get('assuntos') or []]
        self.den += 1
        self.num += bool(cods) and all(c is not None and self.tpu.assunto_valido(c) for c in cods)


class MovimentosValidos(Razao):
    item, nome, base = 'DAT.12.I.a2', 'Processos com movimentos válidos e de último nível', 'processos'
    regra = 'Todos os movimentos existem na TPU e são de último nível (as exceções da parametrização do CNJ não são aplicadas).'

    def processar(self, p):
        movs = p.get('movimentos') or []
        if not movs:
            return
        self.den += 1
        self.num += all(self.tpu.movimento_valido(codigo(m)) for m in movs)


class ComplementosValidos(Razao):
    item, nome, base = 'DAT.12.I.a3', 'Movimentos com complementos tabelados válidos', 'movimentos'
    regra = 'Movimentos que exigem complemento tabelado e trazem ao menos um complemento com valor da TPU.'

    def processar(self, p):
        for m in p.get('movimentos') or []:
            exigidos = self.tpu.compl_mov.get(codigo(m)) or []
            if exigidos:
                self.den += 1
                self.num += any(self.tpu.complemento_valido(m, s) for s in exigidos)


class RemessaComplemento(Razao):
    item, nome, base = 'DAT.12.I.c1', 'Remessas com complemento válido', 'movimentos'
    regra = 'Movimentos 123 e 982 com o complemento motivo_da_remessa válido.'
    MOVS, SEQ = {123, 982}, 18

    def processar(self, p):
        for m in p.get('movimentos') or []:
            if codigo(m) in self.MOVS:
                self.den += 1
                self.num += self.tpu.complemento_valido(m, self.SEQ)


class JuriComplemento(Razao):
    item, nome, base = 'DAT.12.I.c5', 'Processos com sessão do júri com complemento válido', 'processos'
    regra = 'Processos com movimento 313 em que todas as sessões trazem situacao_da_audiencia válida.'
    MOV, SEQ = 313, 15

    def processar(self, p):
        sessoes = [m for m in p.get('movimentos') or [] if codigo(m) == self.MOV]
        if sessoes:
            self.den += 1
            self.num += all(self.tpu.complemento_valido(m, self.SEQ) for m in sessoes)


class OrgaoMovimento(Razao):
    item, nome, base = 'DAT.12.I.d2', 'Movimentos com órgão julgador', 'movimentos'
    regra = 'Movimentos com orgaoJulgador.codigoOrgao preenchido (a validade no MPM não é verificável pela API Pública).'

    def processar(self, p):
        for m in p.get('movimentos') or []:
            self.den += 1
            self.num += bool((m.get('orgaoJulgador') or {}).get('codigoOrgao'))


class PorUnidade(Razao):
    """% das unidades (órgão julgador do processo) que atingem o mínimo; só processos eletrônicos."""
    base, minimo = 'unidades', 100.0

    def __init__(self, tpu):
        super().__init__(tpu)
        self.unid = {}

    def ok(self, p):
        raise NotImplementedError

    def processar(self, p):
        if 'eletr' not in str((p.get('formato') or {}).get('nome', '')).lower():
            return
        u = (p.get('orgaoJulgador') or {}).get('codigo')
        if u is None:
            return
        t = self.unid.setdefault(u, [0, 0])
        t[0] += self.ok(p)
        t[1] += 1

    def resultado(self):
        self.den = len(self.unid)
        self.num = sum(1 for a, n in self.unid.values() if n and 100 * a / n >= self.minimo)
        return super().resultado()


class UnidadesClasses(PorUnidade):
    item, nome, minimo = 'DAT.12.III.a', 'Unidades com 100% de classes válidas', 100.0
    regra = 'Unidades em que todos os processos eletrônicos têm classe da TPU de último nível.'

    def ok(self, p):
        return self.tpu.classe_valida(codigo(p.get('classe')))


class UnidadesAssuntos(PorUnidade):
    item, nome, minimo = 'DAT.12.III.b', 'Unidades com 99% de assuntos válidos', 99.0
    regra = 'Unidades com 99% ou mais dos processos eletrônicos com assuntos válidos (mesma regra do item I, a.1).'

    def ok(self, p):
        cods = [codigo(a) for a in p.get('assuntos') or []]
        return bool(cods) and all(c is not None and self.tpu.assunto_valido(c) for c in cods)


COLETAVEIS = [AssuntosValidos, MovimentosValidos, ComplementosValidos, RemessaComplemento, JuriComplemento,
              OrgaoMovimento, UnidadesClasses, UnidadesAssuntos]

# Itens do DataJud que a API Pública não mede (ver docs/datajud-medicao-mensal.md)
NAO_COLETAVEIS = {
    'DAT.12.I.b1': 'partes não constam da API Pública', 'DAT.12.I.b2': 'partes não constam da API Pública',
    'DAT.12.I.b3': 'partes não constam da API Pública', 'DAT.12.I.b4': 'partes não constam da API Pública',
    'DAT.12.I.b5': 'partes não constam da API Pública',
    'DAT.12.I.c2': 'classe_anterior e classe_nova são complementos identificadores, fora da API Pública',
    'DAT.12.I.c3': 'o tema da suspensão é complemento identificador, fora da API Pública',
    'DAT.12.I.c4': 'medidas protetivas tramitam em sigilo, fora da API Pública',
    'DAT.12.I.c6': 'CPF do magistrado não consta da API Pública', 'DAT.12.I.c7': 'documentos (KML) não constam da API Pública',
    'DAT.12.I.d1': 'classe do movimento não consta da API Pública', 'DAT.12.I.d3': 'prioridade não consta da API Pública',
    'DAT.12.III.c1': 'partes não constam da API Pública', 'DAT.12.III.c2': 'partes não constam da API Pública',
    'DAT.12.IV': 'depende da parametrização de pendentes do CNJ (a implementar e conferir com o Painel de Estatísticas)',
    'PRO.10.II': 'depende da parametrização de pendentes líquidos do CNJ', 'PRO.10.V': 'depende da parametrização de pendentes líquidos do CNJ',
    'PRO.10.III': 'depende da metodologia do Prêmio Conciliar é Legal', 'PRO.10.IV': 'Metas Nacionais: glossário próprio de cada meta',
    'PRO.10.VI': 'violência doméstica tramita em sigilo', 'PRO.10.VII': 'depende da parametrização do Painel da Saúde',
    'PRO.10.IX': 'depende da parametrização de pendentes líquidos do CNJ', 'PRO.10.XI': 'depende da parametrização do IAD por unidade',
    'PRO.10.XII': 'depende da parametrização do tema Ambiental', 'PRO.10.XIV.b': 'ECA tramita em sigilo; denominador vem do CNIUPS',
    'PRO.10.XV': 'ECA tramita em sigilo',
}


def calcular(processos, tpu):
    """Aplica todos os indicadores aos processos (iterável de dicts do _source). Devolve (lidos, resultados)."""
    calcs = [c(tpu) for c in COLETAVEIS]
    lidos = 0
    for p in processos:
        lidos += 1
        for c in calcs:
            c.processar(p)
    return lidos, [c.resultado() for c in calcs]


# ---------------------------------------------------------------- Supabase ----------------------------------------------------------------
class Supabase:
    def __init__(self, url, chave):
        self.url, self.chave = url.rstrip('/'), chave

    def req(self, metodo, caminho, corpo=None, prefer=None):
        h = {'apikey': self.chave, 'Authorization': f'Bearer {self.chave}', 'Content-Type': 'application/json'}
        if prefer:
            h['Prefer'] = prefer
        r = urllib.request.Request(self.url + '/rest/v1/' + caminho, method=metodo, headers=h,
                                   data=None if corpo is None else json.dumps(corpo).encode())
        with urllib.request.urlopen(r, timeout=60) as resp:
            txt = resp.read()
            return json.loads(txt) if txt else None

    def um(self, caminho):
        r = self.req('GET', caminho)
        return r[0] if r else None


def supabase_do_ambiente():
    url, chave = os.environ.get('SUPABASE_URL'), os.environ.get('SUPABASE_SERVICE_ROLE_KEY')
    if not url or not chave:
        sys.exit('Para --gravar defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.')
    return Supabase(url, chave)


def chave_api(args, sb=None):
    if args.chave or os.environ.get('DATAJUD_API_KEY'):
        return args.chave or os.environ['DATAJUD_API_KEY']
    if sb:
        try:
            c = sb.um('config_sistema?chave=eq.datajud_api_key&select=valor')
            if c and c.get('valor'):
                return c['valor']
        except urllib.error.URLError:
            pass
    return CHAVE_WIKI


def ids(sb, tribunal, certame_ano):
    t = sb.um(f'tribunais?sigla=eq.{tribunal}&select=id')
    if not t:
        sys.exit(f'Tribunal {tribunal} não encontrado no banco.')
    c = sb.um(f'certames?ano=eq.{certame_ano}&select=id') if certame_ano else None
    return t['id'], c and c['id']


def registrar(sb, tribunal_id, certame_id, modo, status, mensagem, documentos=None, processos=None, itens=None, data_referencia=None):
    r = sb.req('POST', 'datajud_coletas', {
        'tribunal_id': tribunal_id, 'certame_id': certame_id, 'modo': modo, 'status': status, 'mensagem': mensagem,
        'documentos_indice': documentos, 'processos': processos, 'itens': itens or [], 'data_referencia': data_referencia},
        prefer='return=representation')
    return r[0]['id'] if r else None


def ciclo_aberto(sb, certame_id, hoje=None):
    """Período de medição aberto hoje (abre_em ≤ hoje ≤ fecha_em), o mais recente."""
    hoje = hoje or date.today().isoformat()
    return sb.um(f'ciclos_medicao?certame_id=eq.{certame_id}&abre_em=lte.{hoje}&fecha_em=gte.{hoje}'
                 '&select=id,data_referencia&order=data_referencia.desc&limit=1')


def gravar_medicoes(sb, tribunal_id, certame_id, ano, resultados, ciclo):
    """Grava o valor do indicador no período aberto, só nos critérios com fonte DataJud no tribunal."""
    for r in resultados:
        r['gravado'] = False
        if r['valor'] is None:
            r['motivo'] = 'sem processos na base do indicador'
            continue
        k = sb.um(f'criterios?certame_id=eq.{certame_id}&codigo=eq.{ano}.{r["item"]}&select=id')
        if not k:
            r['motivo'] = 'item não existe no certame'
            continue
        r['criterio_id'] = k['id']
        fonte = sb.req('POST', 'rpc/fonte_efetiva', {'p_tribunal': tribunal_id, 'p_criterio': k['id']})
        if fonte != 'datajud':
            r['motivo'] = 'fonte do critério no tribunal não é DataJud (valor só de referência)'
            continue
        sb.req('POST', 'medicoes_quinzenais?on_conflict=tribunal_id,criterio_id,data', {
            'tribunal_id': tribunal_id, 'criterio_id': k['id'], 'data': ciclo['data_referencia'], 'ciclo_id': ciclo['id'],
            'valor_indicador': round(r['valor'], 4), 'origem': 'importacao'}, prefer='resolution=merge-duplicates,return=minimal')
        r['gravado'], r['data'] = True, ciclo['data_referencia']
    return resultados


# ---------------------------------------------------------------- CLI ----------------------------------------------------------------
def cmd_verificar(a):
    sb = supabase_do_ambiente() if a.gravar else None
    api = ApiDatajud(chave_api(a, sb), a.tribunal)
    v = api.verificar()
    print(json.dumps({'tribunal': a.tribunal, **v}, ensure_ascii=False))
    if sb:
        registrar(sb, *ids(sb, a.tribunal, a.certame), 'verificacao', v['status'], v['mensagem'], documentos=v['documentos'])
    return 0 if v['status'] == 'ok' else 3


def cmd_coletar(a):
    sb = supabase_do_ambiente() if a.gravar else None
    t_id = c_id = ciclo = None
    if sb:
        # uma coleta por período de medição aberto (o agendamento pode rodar todo dia)
        t_id, c_id = ids(sb, a.tribunal, a.certame)
        ciclo = ciclo_aberto(sb, c_id)
        if not ciclo and not a.forcar:
            print('nenhum período de medição aberto hoje: nada a coletar')
            return 0
        if ciclo and not a.forcar and sb.um(f'datajud_coletas?tribunal_id=eq.{t_id}&data_referencia=eq.{ciclo["data_referencia"]}'
                                           '&status=eq.ok&modo=neq.verificacao&select=id'):
            print(f'período de {ciclo["data_referencia"]} já coletado')
            return 0
    api = ApiDatajud(chave_api(a, sb), a.tribunal)
    v = api.verificar()
    if v['status'] != 'ok':
        print(json.dumps({'tribunal': a.tribunal, **v}, ensure_ascii=False))
        if sb:
            registrar(sb, t_id, c_id, 'verificacao', v['status'], v['mensagem'])
        return 3
    filtro = {'bool': {'filter': [{'range': {'dataAjuizamento': {'gte': a.desde}}}]}} if a.desde else {'match_all': {}}
    tpu = Tpu.carregar(a.tpu)
    fonte = api.percorrer(filtro, lote=a.lote) if a.completo else api.amostrar(filtro, a.amostra)
    inicio = time.time()
    try:
        lidos, resultados = calcular((p for _, p in fonte), tpu)
    except (ChaveInvalida, ApiIndisponivel) as e:
        print(f'coleta interrompida: {e}', file=sys.stderr)
        if sb:
            registrar(sb, t_id, c_id, 'completo' if a.completo else 'amostra', 'erro', str(e))
        return 4
    modo = 'completo' if a.completo else getattr(api, 'modo', 'amostra')
    msg = AVISO + (' Amostra sequencial: a API recusou a amostra aleatória.' if modo == 'sequencial' else '')
    rel = {'tribunal': a.tribunal, 'certame': a.certame, 'executada_em': datetime.now(timezone.utc).isoformat(timespec='seconds'),
           'modo': modo, 'desde': a.desde, 'processos': lidos, 'documentos_indice': v['documentos'],
           'segundos': round(time.time() - inicio), 'aviso': msg, 'itens': resultados, 'nao_coletaveis': NAO_COLETAVEIS}
    if sb:
        if ciclo:
            gravar_medicoes(sb, t_id, c_id, a.certame, resultados, ciclo)
        registrar(sb, t_id, c_id, 'completo' if modo == 'completo' else 'amostra', 'ok', msg, v['documentos'], lidos,
                  resultados, ciclo and ciclo['data_referencia'])
    texto = json.dumps(rel, ensure_ascii=False, indent=1)
    if a.saida:
        Path(a.saida).write_text(texto)
    print(texto if not a.saida else f'relatório em {a.saida}')
    return 0


def cmd_itens(_):
    for c in COLETAVEIS:
        print(f'coleta  {c.item:15} {c.nome} — {c.regra}')
    for k, v in NAO_COLETAVEIS.items():
        print(f'não     {k:15} {v}')
    return 0


def main(argv=None):
    ap = argparse.ArgumentParser(description='Coleta dos indicadores do Prêmio pela API Pública do DataJud.')
    sub = ap.add_subparsers(dest='cmd', required=True)
    for nome in ('verificar', 'coletar'):
        s = sub.add_parser(nome)
        s.add_argument('--tribunal', required=True, help='sigla do tribunal (ex.: TJSC, TRE-SC)')
        s.add_argument('--certame', type=int, default=None if nome == 'verificar' else date.today().year + (date.today().month > 6))
        s.add_argument('--chave', help='chave pública da API (padrão: DATAJUD_API_KEY ou a da wiki)')
        s.add_argument('--gravar', action='store_true', help='grava no Supabase (SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY)')
        if nome == 'coletar':
            s.add_argument('--amostra', type=int, default=100000, help='processos na amostra aleatória (padrão 100 mil)')
            s.add_argument('--completo', action='store_true', help='percorre todos os processos (lento em tribunal grande)')
            s.add_argument('--lote', type=int, default=1000, help='processos por página no modo completo (máx. 10 mil)')
            s.add_argument('--desde', default='2020-01-01', help='ajuizados a partir desta data (vazio = todos)')
            s.add_argument('--tpu', help='TPU em JSON (padrão: supabase/data/tpu/tpu.json)')
            s.add_argument('--saida', help='arquivo do relatório JSON')
            s.add_argument('--forcar', action='store_true', help='coleta mesmo sem período aberto ou já coletado (com --gravar)')
    sub.add_parser('itens')
    a = ap.parse_args(argv)
    return {'verificar': cmd_verificar, 'coletar': cmd_coletar, 'itens': cmd_itens}[a.cmd](a)


if __name__ == '__main__':
    sys.exit(main())
