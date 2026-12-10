"""Testes do coletor da API Pública do DataJud (sem rede): python3 -m unittest discover -s scripts/tests"""
import importlib.util
import unittest
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('coletar', RAIZ / 'scripts/coletar-datajud.py')
col = importlib.util.module_from_spec(spec)
spec.loader.exec_module(col)
TPU = col.Tpu.carregar()


def mov(cod, orgao=1, compl=None):
    m = {'codigo': cod, 'dataHora': '2026-10-01T10:00:00.000Z', 'orgaoJulgador': {'codigoOrgao': orgao} if orgao else {}}
    if compl is not None:
        m['complementosTabelados'] = compl
    return m


# Processos no formato do glossário da API Pública (datajud-wiki.cnj.jus.br/api-publica/glossario)
VALOR_REMESSA = sorted(TPU.valores[18])[0]
VALOR_JURI = sorted(TPU.valores[15])[0]
P_OK = {'classe': {'codigo': 7}, 'assuntos': [{'codigo': 10431 if TPU.assunto_valido(10431) else 7619}],
        'formato': {'codigo': 1, 'nome': 'Eletrônico'}, 'orgaoJulgador': {'codigo': 100},
        'movimentos': [mov(26, compl=[{'codigo': 2, 'valor': sorted(TPU.valores.get(2, {1}))[0], 'descricao': 'tipo_de_distribuicao_redistribuicao'}]),
                       mov(123, compl=[{'codigo': 18, 'valor': VALOR_REMESSA, 'descricao': 'motivo_da_remessa'}]),
                       mov(313, compl=[{'codigo': 15, 'valor': VALOR_JURI, 'descricao': 'situacao_da_audiencia'}])]}
P_RUIM = {'classe': {'codigo': 2}, 'assuntos': [{'codigo': 999999}], 'formato': {'codigo': 1, 'nome': 'Eletrônico'},
          'orgaoJulgador': {'codigo': 100},
          'movimentos': [mov(193), mov(123, orgao=None, compl=[]), mov(313, compl=[{'codigo': 15, 'valor': -1}])]}
P_FISICO = {'classe': {'codigo': 2}, 'assuntos': [], 'formato': {'codigo': 2, 'nome': 'Físico'}, 'orgaoJulgador': {'codigo': 200}, 'movimentos': []}


class TestTpu(unittest.TestCase):
    def test_regras(self):
        self.assertTrue(TPU.movimento_valido(123))       # remessa: folha
        self.assertFalse(TPU.movimento_valido(193))      # julgamento: tem filhos
        self.assertFalse(TPU.classe_valida(999999))
        self.assertEqual(TPU.compl_mov[123], [18])       # só o tabelado motivo_da_remessa (destino é identificador)
        self.assertTrue(TPU.complemento_valido(mov(123, compl=[{'descricao': 'motivo_da_remessa', 'valor': VALOR_REMESSA}]), 18))


class TestIndicadores(unittest.TestCase):
    def setUp(self):
        self.lidos, rs = col.calcular([P_OK, P_RUIM, P_FISICO], TPU)
        self.r = {x['item']: x for x in rs}

    def test_processos(self):
        self.assertEqual(self.lidos, 3)
        self.assertEqual((self.r['DAT.12.I.a1']['numerador'], self.r['DAT.12.I.a1']['denominador']), (1, 3))
        self.assertEqual((self.r['DAT.12.I.a2']['numerador'], self.r['DAT.12.I.a2']['denominador']), (1, 2))  # sem movimentos não conta
        self.assertEqual((self.r['DAT.12.I.c5']['numerador'], self.r['DAT.12.I.c5']['denominador']), (1, 2))

    def test_movimentos(self):
        self.assertEqual((self.r['DAT.12.I.c1']['numerador'], self.r['DAT.12.I.c1']['denominador']), (1, 2))
        self.assertEqual((self.r['DAT.12.I.d2']['numerador'], self.r['DAT.12.I.d2']['denominador']), (5, 6))
        self.assertEqual(self.r['DAT.12.I.c1']['valor'], 50.0)

    def test_unidades(self):
        # unidade 100: 1 de 2 processos eletrônicos com classe válida -> não atinge 100%; unidade 200 é só físico
        self.assertEqual((self.r['DAT.12.III.a']['numerador'], self.r['DAT.12.III.a']['denominador']), (0, 1))
        self.assertEqual((self.r['DAT.12.III.b']['numerador'], self.r['DAT.12.III.b']['denominador']), (0, 1))

    def test_sem_base(self):
        _, rs = col.calcular([], TPU)
        self.assertTrue(all(x['valor'] is None for x in rs))


class Transporte:
    """API falsa: devolve respostas em sequência e guarda os corpos enviados."""
    def __init__(self, respostas):
        self.respostas, self.corpos = list(respostas), []

    def __call__(self, corpo):
        self.corpos.append(corpo)
        return self.respostas.pop(0)


def hits(*ids):
    return {'hits': {'total': {'value': 99}, 'hits': [{'_id': i, '_source': {'id': i}, 'sort': [n]} for n, i in enumerate(ids)]}}


class TestApi(unittest.TestCase):
    def test_chave_invalida(self):
        t = Transporte([(401, {'error': {'root_cause': [{'additional_unsuccessful_credentials': 'API key: api key [x] has been invalidated'}]}})])
        v = col.ApiDatajud('k', 'TJSC', transporte=t).verificar()
        self.assertEqual(v['status'], 'chave_invalida')
        self.assertIn('invalidated', v['mensagem'])

    def test_indice(self):
        self.assertEqual(col.indice('TRE-SC'), 'api_publica_tre-sc')
        self.assertTrue(col.ApiDatajud('k', 'TJSC').url.endswith('/api_publica_tjsc/_search'))

    def test_paginacao_search_after(self):
        t = Transporte([(200, hits('a', 'b')), (200, hits('c'))])
        ids = [i for i, _ in col.ApiDatajud('k', 'TJSC', transporte=t).percorrer({'match_all': {}}, lote=2)]
        self.assertEqual(ids, ['a', 'b', 'c'])
        self.assertNotIn('search_after', t.corpos[0])
        self.assertEqual(t.corpos[1]['search_after'], [1])
        self.assertEqual(t.corpos[0]['sort'], [{'@timestamp': {'order': 'asc'}}])

    def test_amostra_recua_para_sequencial(self):
        t = Transporte([(400, {'error': {'reason': 'random_score not allowed'}}), (200, hits('a', 'b'))])
        api = col.ApiDatajud('k', 'TJSC', transporte=t, tentativas=1)
        ids = [i for i, _ in api.amostrar({'match_all': {}}, 2)]
        self.assertEqual((ids, api.modo), (['a', 'b'], 'sequencial'))

    def test_amostra_sem_repetir(self):
        t = Transporte([(200, hits('a', 'b')), (200, hits('b', 'c')), (200, hits('c')), (200, hits('c')), (200, hits('c'))])
        ids = [i for i, _ in col.ApiDatajud('k', 'TJSC', transporte=t).amostrar({'match_all': {}}, 5, lote=2)]
        self.assertEqual(ids, ['a', 'b', 'c'])


class SupabaseFalso:
    def __init__(self, fonte):
        self.fonte, self.chamadas = fonte, []

    def um(self, caminho):
        return {'id': 'k1'} if caminho.startswith('criterios') else None

    def req(self, metodo, caminho, corpo=None, prefer=None):
        self.chamadas.append((metodo, caminho, corpo))
        return self.fonte if caminho == 'rpc/fonte_efetiva' else None


class TestGravacao(unittest.TestCase):
    def resultados(self):
        return [{'item': 'DAT.12.I.a1', 'valor': 99.5}, {'item': 'DAT.12.I.c5', 'valor': None}]

    def test_so_grava_fonte_datajud(self):
        sb = SupabaseFalso('manual')
        rs = col.gravar_medicoes(sb, 't1', 'c1', 2027, self.resultados(), {'id': 'ciclo', 'data_referencia': '2026-12-15'})
        self.assertFalse(any(r['gravado'] for r in rs))
        self.assertFalse(any(m == 'POST' and c.startswith('medicoes_quinzenais') for m, c, _ in sb.chamadas))

    def test_grava_valor_no_periodo(self):
        sb = SupabaseFalso('datajud')
        rs = col.gravar_medicoes(sb, 't1', 'c1', 2027, self.resultados(), {'id': 'ciclo', 'data_referencia': '2026-12-15'})
        self.assertTrue(rs[0]['gravado'])
        post = [c for m, cam, c in sb.chamadas if cam.startswith('medicoes_quinzenais')][0]
        self.assertEqual((post['valor_indicador'], post['data'], post['ciclo_id']), (99.5, '2026-12-15', 'ciclo'))
        self.assertNotIn('pontuacao', post)   # a pontuação sai das faixas no banco
        self.assertNotIn('feedback', post)    # não sobrescreve o feedback da unidade


if __name__ == '__main__':
    unittest.main()
