#!/usr/bin/env python3
"""Diagrama ER do banco (Graphviz): docs/esquema-banco.dot, .png e .svg.

Estado retratado: depois da migração 043. A lista de tabelas e relacionamentos é mantida à mão (colunas principais, sem as de
auditoria); ao criar tabela ou chave estrangeira, acrescente aqui. Conferência: com --conferir <arquivo> (saída de
`select conrelid::regclass, string_agg(coluna), confrelid::regclass` das FKs), o script lista as FKs do banco que faltam no desenho.
Uso: python3 scripts/gerar-diagrama-er.py   (precisa do Graphviz para gerar .png/.svg)
"""
import shutil
import subprocess
import sys
from pathlib import Path

SAIDA = Path(__file__).resolve().parent.parent / 'docs'
FONTE = 'DejaVu Sans'

# cor do cabeçalho de cada grupo
REGRAS, PESSOAS, ACOMP, OFIC, CICLO, AUDIT, EXT, JN = '#1a56b8', '#1e7b3a', '#a86400', '#a0306e', '#3949ab', '#455a64', '#616161', '#00796b'
GRUPOS = [
    (REGRAS, 'Regras do certame · leitura pública, escrita do administrador'),
    (PESSOAS, 'Pessoas e unidades do tribunal'),
    (ACOMP, 'Acompanhamento e medições (RLS por tribunal / unidade)'),
    (OFIC, 'Resultado oficial, porte, selos e página pública'),
    (CICLO, 'Medição do período e e-mails'),
    (AUDIT, 'Auditoria'),
    (JN, 'Justiça em Números (CNJ): retrato datado · leitura por tribunal'),
    (EXT, 'Supabase Auth'),
]

# marcas: pk | fk | pkfk | uk | der (mantida pelo banco) | warn (ponto de atenção) | '' (comum)
T = {
    'ramos': (REGRAS, [('codigo', 'text', 'pk'), ('nome', 'text', ''), ('ordem', 'int', '')]),
    'tribunais': (REGRAS, [('id', 'uuid', 'pk'), ('sigla', 'text', 'uk'), ('nome', 'text', ''), ('ramo', 'text', 'fk'), ('uf', 'char(2)', ''),
                           ('porte', 'text · da edição mais recente', 'der'), ('pagina_publica', 'bool', ''), ('ativo', 'bool', '')]),
    'certames': (REGRAS, [('id', 'uuid', 'pk'), ('ano', 'int', 'uk'), ('nome', 'text', ''), ('data_inicio / data_fim', 'date', ''),
                          ('ativo', 'bool · um só', ''), ('selos_lista_fonte', 'text', '')]),
    'eixos': (REGRAS, [('id', 'uuid', 'pk'), ('certame_id', 'uuid', 'fk'), ('nome', 'text', ''), ('ordem', 'int', '')]),
    'selos': (REGRAS, [('id', 'uuid', 'pk'), ('certame_id', 'uuid', 'fk'), ('nome', 'text', ''), ('percentual_minimo', 'numeric · limiar geral', ''), ('ordem', 'int', '')]),
    'selo_faixas': (REGRAS, [('id', 'uuid', 'pk'), ('selo_id', 'uuid', 'fk'), ('ramo', 'text', 'fk'), ('porte', 'text', ''),
                             ('acima_de / piso', 'numeric', ''), ('colocacao', 'int', ''), ('escopo', 'text', '')]),
    'subpremios': (REGRAS, [('id', 'uuid', 'pk'), ('certame_id', 'uuid', 'fk'), ('criterio_id', 'uuid', 'fk'), ('requisito_id', 'uuid', 'fk'),
                            ('nome', 'text', ''), ('sigla', 'text · chave entre edições', '')]),
    'subpremio_edicoes': (OFIC, [('id', 'uuid', 'pk'), ('(sigla, ano)', 'text / int', 'uk'), ('edicao / indicador', 'text', ''), ('fonte / publicado_em', 'text / date', ''), ('norma_ato · url · resumo', 'text', '')]),
    'subpremio_resultados': (OFIC, [('edicao_id', 'uuid', 'pkfk'), ('tribunal_id', 'uuid', 'pkfk'), ('resultado / classificacao', 'numeric / text', ''),
                                    ('posicao / premiado', 'int / text', ''), ('detalhes', 'jsonb', '')]),
    'relatorios_premio': (OFIC, [('certame_id', 'uuid', 'pkfk'), ('tribunal_id', 'uuid', 'pkfk'), ('arquivo_pdf / _html', 'text · Storage', ''), ('gerado_em', 'timestamptz', '')]),
    'requisitos': (REGRAS, [('id', 'uuid', 'pk'), ('certame_id', 'uuid', 'fk'), ('eixo_id', 'uuid', 'fk'), ('codigo', 'text', 'uk'),
                            ('teto', 'numeric', ''), ('requisito_anterior_id', 'uuid', 'fk'), ('serie', 'text', '')]),
    'criterios': (REGRAS, [('id', 'uuid', 'pk'), ('certame_id', 'uuid', 'fk'), ('requisito_id', 'uuid', 'fk'), ('eixo_id', 'uuid · do requisito', 'der'),
                           ('subpremio_id', 'uuid', 'fk'), ('codigo / apelido', 'text', ''), ('criterio_anterior_id', 'uuid', 'fk'),
                           ('serie', 'text', ''), ('fonte', 'fonte_medicao_t', ''), ('ativo', 'bool', '')]),
    'criterio_ramos': (REGRAS, [('criterio_id', 'uuid', 'pkfk'), ('ramo', 'text', 'pkfk'), ('pontuacao_maxima', 'numeric', ''), ('parametros', 'text', '')]),
    'criterio_tribunais': (REGRAS, [('criterio_id', 'uuid', 'pkfk'), ('tribunal_id', 'uuid', 'pkfk'), ('pontuacao_maxima', 'numeric · vazio = não se aplica', ''), ('motivo', 'text', '')]),
    'criterio_indicadores': (REGRAS, [('criterio_id', 'uuid · 1:1', 'pkfk'), ('nome / unidade', 'text', ''), ('tipo / sentido', 'text', ''), ('casas_decimais', 'smallint', '')]),
    'criterio_faixas': (REGRAS, [('id', 'uuid', 'pk'), ('criterio_id', 'uuid', 'fk'), ('ramo', 'text', 'fk'), ('minimo / maximo', 'numeric', ''), ('pontos', 'numeric', '')]),

    'auth.users': (EXT, [('id', 'uuid', 'pk'), ('email', 'text', ''), ('invited_at / email_confirmed_at', 'timestamptz', '')]),
    'perfis': (PESSOAS, [('id', 'uuid', 'pkfk'), ('nome', 'text', ''), ('email', 'text · do Auth', 'der'), ('papel / perfil_ativo', 'papel_t', ''),
                         ('status', 'status_usuario_t', ''), ('tribunal_id', 'uuid', 'fk'), ('unidade_id', 'uuid', 'fk'), ('aprovado_por', 'uuid', 'fk')]),
    'unidades': (PESSOAS, [('id', 'uuid', 'pk'), ('tribunal_id', 'uuid', 'fk'), ('(id, tribunal_id)', 'alvo das FKs compostas', 'uk'), ('sigla', 'text', 'uk'),
                           ('nome', 'text', ''), ('responsavel / email_resp.', 'text · do vigente', 'der')]),
    'unidade_responsaveis': (PESSOAS, [('id', 'uuid', 'pk'), ('unidade_id', 'uuid', 'fk'), ('nome / email', 'text', ''), ('inicio / fim', 'date · sem sobreposição', '')]),
    'convites': (PESSOAS, [('id', 'uuid', 'pk'), ('email', 'text', 'uk'), ('papel', 'papel_t', ''), ('tribunal_id', 'uuid', 'fk'),
                           ('unidade_id', 'uuid', 'fk'), ('criado_por', 'uuid', 'fk'), ('usado_em', 'timestamptz', '')]),

    'acompanhamentos': (ACOMP, [('id', 'uuid', 'pk'), ('tribunal_id', 'uuid', 'fk'), ('criterio_id', 'uuid', 'fk'),
                                ('unidade_criterio_id', 'uuid', 'fk'), ('unidade_informacao_id', 'uuid', 'fk'),
                                ('meta_pontuacao', 'numeric', ''), ('diagnostico / plano_acao', 'text', ''), ('situacao', 'situacao_t', ''),
                                ('fonte', 'fonte_medicao_t', ''), ('validado_em / _por', 'ts / uuid', ''), ('updated_at', 'timestamptz · versão', '')]),
    'acompanhamento_stakeholders': (ACOMP, [('tribunal_id', 'uuid', 'pkfk'), ('criterio_id', 'uuid', 'pkfk'), ('unidade_id', 'uuid', 'pkfk')]),
    'medicoes': (ACOMP, [('id', 'uuid', 'pk'), ('tribunal_id', 'uuid', 'fk'), ('criterio_id', 'uuid', 'fk'), ('competencia', 'date (mês)', 'uk'),
                         ('pontuacao / expectativa', 'numeric', ''), ('valor_indicador / esperado', 'numeric', ''), ('ajuste_manual', 'bool', ''),
                         ('feedback', 'text', '')]),
    'medicoes_quinzenais': (ACOMP, [('id', 'uuid', 'pk'), ('tribunal_id', 'uuid', 'fk'), ('criterio_id', 'uuid', 'fk'), ('data', 'date', 'uk'),
                                    ('ciclo_id', 'uuid', 'fk'), ('pontuacao / expectativa', 'numeric', ''), ('valor_indicador / esperado', 'numeric', ''),
                                    ('feedback', 'text', '')]),

    'resultados_oficiais': (OFIC, [('id', 'uuid', 'pk'), ('certame_id', 'uuid', 'fk'), ('tribunal_id', 'uuid', 'fk'), ('requisito_id', 'uuid', 'fk'),
                                   ('inciso / alinea', 'text', 'uk'), ('tipo', 'text', ''), ('pontuacao / maxima', 'numeric', '')]),
    'resultados_oficiais_cobertura': (OFIC, [('resultado_id', 'uuid', 'pkfk'), ('criterio_id', 'uuid', 'pkfk')]),
    'resultados_oficiais_itens': (OFIC, [('resultado_id', 'uuid', 'pkfk'), ('criterio_id', 'uuid', 'pkfk'), ('pontuacao / maxima', 'numeric', ''), ('origem', 'text', '')]),
    'resultados_indicadores': (OFIC, [('id', 'uuid', 'pk'), ('resultado_id', 'uuid', 'fk'), ('criterio_id', 'uuid', 'fk'), ('tribunal_id', 'uuid', 'fk'), ('certame_id', 'uuid', 'fk'), ('valor', 'numeric', ''), ('unidade · trecho', 'text', ''), ('metodo · fase', 'text', ''), ('coerente', 'boolean', '')]),
    'tribunal_portes': (OFIC, [('certame_id', 'uuid', 'pkfk'), ('tribunal_id', 'uuid', 'pkfk'), ('porte', 'text', ''), ('fonte', 'text', '')]),
    'selos_lista_cnj': (OFIC, [('certame_id', 'uuid', 'pkfk'), ('tribunal_id', 'uuid', 'pkfk'), ('selo_id', 'uuid', 'fk'), ('observacao', 'text', '')]),
    'selos_concedidos': (OFIC, [('certame_id', 'uuid', 'pkfk'), ('tribunal_id', 'uuid', 'pkfk'), ('selo_id', 'uuid', 'fk'), ('selo_apurado_id', 'uuid', 'fk'),
                                ('percentual / colocacao', 'numeric / int', ''), ('origem', 'text', '')]),
    'resultados_publicos_cache': (OFIC, [('certame_id', 'uuid', 'pkfk'), ('dados', 'jsonb', ''), ('gerado_em', 'timestamptz · 10 min', '')]),

    'medicao_config': (CICLO, [('certame_id', 'uuid', 'pkfk'), ('tribunal_id', 'uuid', 'pkfk'), ('periodicidade', 'text', ''), ('prazo_dias', 'int', ''),
                               ('inicio', 'date', ''), ('atualizado_por', 'uuid', 'fk')]),
    'ciclos_medicao': (CICLO, [('id', 'uuid', 'pk'), ('certame_id', 'uuid', 'fk'), ('tribunal_id', 'uuid', 'fk'), ('data_referencia', 'date', 'uk'),
                               ('abre_em / fecha_em', 'date', ''), ('aviso/lembrete/resumo_em', 'timestamptz', '')]),
    'ciclo_envios': (CICLO, [('ciclo_id', 'uuid', 'pkfk'), ('tribunal_id', 'uuid', 'pkfk'), ('unidade_id', 'uuid', 'pkfk'), ('enviado_em / _por', 'ts / uuid', '')]),
    'ciclo_reaberturas': (CICLO, [('ciclo_id', 'uuid', 'pkfk'), ('tribunal_id', 'uuid', 'pkfk'), ('unidade_id', 'uuid', 'pkfk'), ('ate', 'date', '')]),
    'emails_fila': (CICLO, [('id', 'uuid', 'pk'), ('chave', 'text', 'uk'), ('tipo', 'text', ''), ('para / nome', 'text', ''),
                            ('ciclo_id', 'uuid', 'fk'), ('tribunal_id', 'uuid', 'fk'), ('enviado_em / tentativas', 'ts / int · 180 dias', '')]),
    'integracoes_tribunal': (CICLO, [('id', 'uuid', 'pk'), ('tribunal_id', 'uuid', 'fk'), ('url / formato', 'text', ''), ('mapeamento', 'jsonb', ''),
                                     ('coleta_ativa', 'bool', ''), ('envio_token_hash', 'text', 'uk')]),
    'integracao_segredos': (CICLO, [('integracao_id', 'uuid · 1:1', 'pkfk'), ('valor', 'text · nunca vai ao navegador', '')]),
    'integracao_execucoes': (CICLO, [('id', 'uuid', 'pk'), ('integracao_id', 'uuid', 'fk'), ('tribunal_id', 'uuid', 'fk'), ('origem / status', 'text', ''),
                                     ('lidas / gravadas / rejeitadas', 'int', '')]),
    'jn_bases': (JN, [('id', 'text', 'pk'), ('fonte', 'text', ''), ('data_base', 'date', ''), ('arquivo / sha256', 'text', '')]),
    'jn_indicadores': (JN, [('codigo', 'text', 'pk'), ('grupo / nome', 'text', ''), ('variavel', 'text · do JN ou fórmula', ''), ('unidade / casas', 'text / smallint', ''),
                            ('mede_igual / compara_faixas', 'bool', ''), ('ressalva', 'text', '')]),
    'criterio_jn': (JN, [('serie', 'text · = criterios.serie', 'pk'), ('indicador', 'text', 'pkfk'), ('faixas_em', 'text[] · itens da série', ''), ('ordem', 'int', '')]),
    'jn_series': (JN, [('base_id', 'text', 'pkfk'), ('indicador', 'text', 'pkfk'), ('tribunal_id', 'uuid', 'pkfk'), ('ano', 'smallint · ano-base', 'pk'), ('valor', 'numeric', '')]),
    'config_sistema': (CICLO, [('chave', 'text', 'pk'), ('valor', 'text', '')]),

    'auditoria': (AUDIT, [('id', 'bigint', 'pk'), ('em', 'timestamptz', ''), ('usuario_id', 'uuid', ''), ('tabela / operacao', 'text', ''),
                          ('registro', 'text', ''), ('tribunal_id / criterio_id', 'uuid · sem FK', ''), ('antes / depois', 'jsonb', ''),
                          ('(trigger em 16 tabelas)', 'só ações do app', '')]),
}

# (filha, coluna de saída, mãe, tipo, ao excluir)  tipo: n1 | 11 | self | comp (FK composta com o tribunal) | sigla | trig
# ao excluir: c = cascade, r = restrict (dado de negócio protegido), n = set null, a = no action
E = [
    ('tribunais', 'ramo', 'ramos', 'n1', 'a'),
    ('eixos', 'certame_id', 'certames', 'n1', 'c'), ('selos', 'certame_id', 'certames', 'n1', 'c'),
    ('selo_faixas', 'selo_id', 'selos', 'n1', 'c'), ('selo_faixas', 'ramo', 'ramos', 'n1', 'a'),
    ('subpremios', 'certame_id', 'certames', 'n1', 'c'), ('subpremios', 'criterio_id', 'criterios', 'n1', 'n'),
    ('requisitos', 'certame_id', 'certames', 'n1', 'c'), ('requisitos', 'eixo_id', 'eixos', 'n1', 'n'), ('requisitos', 'requisito_anterior_id', 'requisitos', 'self', 'n'),
    ('criterios', 'certame_id', 'certames', 'n1', 'c'), ('criterios', 'requisito_id', 'requisitos', 'n1', 'n'), ('criterios', 'eixo_id', 'eixos', 'n1', 'n'),
    ('criterios', 'subpremio_id', 'subpremios', 'n1', 'c'), ('criterios', 'criterio_anterior_id', 'criterios', 'self', 'n'),
    ('criterio_ramos', 'criterio_id', 'criterios', 'n1', 'c'), ('criterio_ramos', 'ramo', 'ramos', 'n1', 'a'),
    ('criterio_tribunais', 'criterio_id', 'criterios', 'n1', 'c'), ('criterio_tribunais', 'tribunal_id', 'tribunais', 'n1', 'c'),
    ('criterio_indicadores', 'criterio_id', 'criterios', '11', 'c'),
    ('criterio_faixas', 'criterio_id', 'criterios', 'n1', 'c'), ('criterio_faixas', 'ramo', 'ramos', 'n1', 'c'),

    ('perfis', 'id', 'auth.users', '11', 'c'), ('perfis', 'tribunal_id', 'tribunais', 'n1', 'n'), ('perfis', 'unidade_id', 'unidades', 'comp', 'n'),
    ('unidades', 'tribunal_id', 'tribunais', 'n1', 'c'), ('unidade_responsaveis', 'unidade_id', 'unidades', 'n1', 'c'),
    ('convites', 'tribunal_id', 'tribunais', 'n1', 'c'), ('convites', 'unidade_id', 'unidades', 'comp', 'c'),

    ('acompanhamentos', 'tribunal_id', 'tribunais', 'n1', 'r'), ('acompanhamentos', 'criterio_id', 'criterios', 'n1', 'r'),
    ('acompanhamentos', 'unidade_criterio_id', 'unidades', 'comp', 'n'), ('acompanhamentos', 'unidade_informacao_id', 'unidades', 'comp', 'n'),
    ('acompanhamento_stakeholders', 'criterio_id', 'acompanhamentos', 'n1', 'c'), ('acompanhamento_stakeholders', 'unidade_id', 'unidades', 'comp', 'c'),
    ('medicoes', 'tribunal_id', 'tribunais', 'n1', 'r'), ('medicoes', 'criterio_id', 'criterios', 'n1', 'r'),
    ('medicoes_quinzenais', 'tribunal_id', 'tribunais', 'n1', 'r'), ('medicoes_quinzenais', 'criterio_id', 'criterios', 'n1', 'r'),
    ('medicoes_quinzenais', 'ciclo_id', 'ciclos_medicao', 'n1', 'n'),
    ('medicoes_quinzenais', 'feedback', 'medicoes', 'trig', ''),

    ('resultados_oficiais', 'certame_id', 'certames', 'n1', 'r'), ('resultados_oficiais', 'tribunal_id', 'tribunais', 'n1', 'r'),
    ('resultados_oficiais', 'requisito_id', 'requisitos', 'n1', 'n'),
    ('resultados_oficiais_cobertura', 'resultado_id', 'resultados_oficiais', 'n1', 'c'), ('resultados_oficiais_cobertura', 'criterio_id', 'criterios', 'n1', 'r'),
    ('resultados_oficiais_itens', 'resultado_id', 'resultados_oficiais', 'n1', 'c'), ('resultados_oficiais_itens', 'criterio_id', 'criterios', 'n1', 'r'),
    ('resultados_indicadores', 'resultado_id', 'resultados_oficiais', 'n1', 'c'), ('resultados_indicadores', 'criterio_id', 'criterios', 'n1', 'r'),
    ('resultados_indicadores', 'tribunal_id', 'tribunais', 'n1', 'c'), ('resultados_indicadores', 'certame_id', 'certames', 'n1', 'c'),
    ('tribunal_portes', 'certame_id', 'certames', 'n1', 'c'), ('tribunal_portes', 'tribunal_id', 'tribunais', 'n1', 'c'),
    ('selos_lista_cnj', 'certame_id', 'certames', 'n1', 'c'), ('selos_lista_cnj', 'tribunal_id', 'tribunais', 'n1', 'c'), ('selos_lista_cnj', 'selo_id', 'selos', 'n1', 'c'),
    ('selos_concedidos', 'certame_id', 'certames', 'n1', 'c'), ('selos_concedidos', 'tribunal_id', 'tribunais', 'n1', 'r'),
    ('selos_concedidos', 'selo_id', 'selos', 'n1', 'n'), ('selos_concedidos', 'selo_apurado_id', 'selos', 'n1', 'n'),
    ('resultados_publicos_cache', 'certame_id', 'certames', '11', 'c'),

    ('medicao_config', 'certame_id', 'certames', 'n1', 'c'), ('medicao_config', 'tribunal_id', 'tribunais', 'n1', 'c'),
    ('ciclos_medicao', 'certame_id', 'certames', 'n1', 'c'), ('ciclos_medicao', 'tribunal_id', 'tribunais', 'n1', 'c'),
    ('ciclo_envios', 'ciclo_id', 'ciclos_medicao', 'n1', 'c'), ('ciclo_envios', 'tribunal_id', 'tribunais', 'n1', 'r'), ('ciclo_envios', 'unidade_id', 'unidades', 'comp', 'c'),
    ('ciclo_reaberturas', 'ciclo_id', 'ciclos_medicao', 'n1', 'c'), ('ciclo_reaberturas', 'tribunal_id', 'tribunais', 'n1', 'r'), ('ciclo_reaberturas', 'unidade_id', 'unidades', 'comp', 'c'),
    ('emails_fila', 'ciclo_id', 'ciclos_medicao', 'n1', 'c'), ('emails_fila', 'tribunal_id', 'tribunais', 'n1', 'c'),
    ('subpremios', 'requisito_id', 'requisitos', 'n1', 'n'),
    ('subpremio_resultados', 'edicao_id', 'subpremio_edicoes', 'n1', 'c'), ('subpremio_resultados', 'tribunal_id', 'tribunais', 'n1', 'c'),
    ('relatorios_premio', 'certame_id', 'certames', 'n1', 'c'), ('relatorios_premio', 'tribunal_id', 'tribunais', 'n1', 'c'),
    ('integracoes_tribunal', 'tribunal_id', 'tribunais', '11', 'c'), ('integracao_segredos', 'integracao_id', 'integracoes_tribunal', '11', 'c'),
    ('integracao_execucoes', 'integracao_id', 'integracoes_tribunal', 'n1', 'c'), ('integracao_execucoes', 'tribunal_id', 'tribunais', 'n1', 'c'),
    ('criterio_jn', 'indicador', 'jn_indicadores', 'n1', 'c'),
    ('jn_series', 'base_id', 'jn_bases', 'n1', 'c'), ('jn_series', 'indicador', 'jn_indicadores', 'n1', 'c'), ('jn_series', 'tribunal_id', 'tribunais', 'n1', 'c'),
]

MARCA = {'pk': ('PK', '#b8860b'), 'fk': ('FK', '#5b6270'), 'pkfk': ('PK FK', '#b8860b'), 'uk': ('UK', '#2e7d32'),
         'der': ('≡', '#1565c0'), 'warn': ('!', '#c62828'), '': ('', '#000000')}


def esc(s):
    return s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')


def porta(c):
    return c.split(' ')[0].replace('/', '').replace('.', '_').replace('(', '').replace(',', '')


def no(nome):
    cor, cols = T[nome]
    linhas = [f'<TR><TD COLSPAN="3" BGCOLOR="{cor}" ALIGN="LEFT"><FONT COLOR="white" POINT-SIZE="12"><B> {esc(nome)} </B></FONT></TD></TR>']
    for c, tipo, m in cols:
        tag, corm = MARCA[m]
        nomec = f'<B>{esc(c)}</B>' if m in ('pk', 'pkfk') else esc(c)
        corc = {'warn': '#c62828', 'der': '#1565c0'}.get(m, '#1f2328')
        inicio = (f'<TR><TD ALIGN="LEFT" WIDTH="34"><FONT POINT-SIZE="8" COLOR="{corm}"><B>{tag}</B></FONT></TD>' if tag else '<TR><TD WIDTH="34"> </TD>')
        linhas.append(inicio + f'<TD ALIGN="LEFT"><FONT POINT-SIZE="10" COLOR="{corc}">{nomec}</FONT></TD>'
                      f'<TD ALIGN="LEFT" PORT="{porta(c)}"><FONT POINT-SIZE="8.5" COLOR="#6b7280">{esc(tipo)}</FONT></TD></TR>')
    return (f'"{nome}" [label=<<TABLE BORDER="1" COLOR="{cor}" CELLBORDER="0" CELLSPACING="0" CELLPADDING="3" BGCOLOR="white">'
            + ''.join(linhas) + '</TABLE>>];')


def dot():
    leg = ''.join(f'<TR><TD BGCOLOR="{cor}" WIDTH="18"> </TD><TD ALIGN="LEFT"><FONT POINT-SIZE="12">{esc(rot)}</FONT></TD></TR>' for cor, rot in GRUPOS)
    leg += ('<TR><TD COLSPAN="2" ALIGN="LEFT"><FONT POINT-SIZE="11" COLOR="#5b6270">Linha cinza: N:1 (pé de galinha = lado N) · azul: 1:1 · '
            '<B>preta grossa: exclusão protegida (RESTRICT)</B><BR ALIGN="LEFT"/>verde: FK composta (unidade, tribunal) · '
            '<FONT COLOR="#a86400">pontilhada: cópia por trigger</FONT>'
            + (' · <FONT COLOR="#c62828">vermelha: FK pela sigla</FONT>' if any(e[3] == 'sigla' for e in E) else '') + '<BR ALIGN="LEFT"/>'
            '<FONT COLOR="#1565c0">≡ coluna derivada, mantida pelo banco</FONT>'
            + (' · <FONT COLOR="#c62828">! ponto de atenção</FONT>' if any(m == 'warn' for _, cols in T.values() for *_, m in cols) else '')
            + '</FONT></TD></TR>')
    out = ['digraph ER {',
           f'  graph [rankdir=LR, fontname="{FONTE}", fontsize=22, labelloc=t, nodesep=0.35, ranksep=1.1, pad=0.4, splines=true, newrank=true,',
           '         label=<<B>Prêmio CNJ de Qualidade · esquema do banco (Supabase/Postgres) após a migração 043</B><BR/>'
           f'<FONT POINT-SIZE="13" COLOR="#5b6270">{len(T) - 1} tabelas (+ auth.users) · {sum(1 for e in E if e[3] != "trig")} relacionamentos · '
           'PK = chave primária · FK = chave estrangeira · UK = chave única · colunas de controle (created_at, updated_by…) omitidas</FONT>>];',
           f'  node [shape=plaintext, fontname="{FONTE}"];',
           f'  edge [fontname="{FONTE}", fontsize=9, color="#8a909a", penwidth=1.1, arrowsize=0.8];',
           f'  legenda [label=<<TABLE BORDER="1" COLOR="#c9ccd1" CELLBORDER="0" CELLSPACING="4" CELLPADDING="4" BGCOLOR="white">'
           f'<TR><TD COLSPAN="2" ALIGN="LEFT"><B>Grupos e legenda</B></TD></TR>{leg}</TABLE>>];']
    out += ['  ' + no(n) for n in T]
    for filho, col, pai, tipo, exc in E:
        a, b = f'"{filho}":"{porta(col)}"', f'"{pai}"'
        cor, peso = ('#1f2328', 2.2) if exc == 'r' else ('#8a909a', 1.1)
        if tipo == 'n1':
            out.append(f'  {a} -> {b} [dir=both, arrowtail=crow, arrowhead=tee, color="{cor}", penwidth={peso}];')
        elif tipo == '11':
            out.append(f'  {a} -> {b} [dir=both, arrowtail=tee, arrowhead=tee, color="#3949ab"];')
        elif tipo == 'self':
            out.append(f'  {a} -> {b} [dir=both, arrowtail=crow, arrowhead=odot, style=dashed, color="#6b7280", label="edição anterior"];')
        elif tipo == 'comp':
            out.append(f'  {a} -> {b} [dir=both, arrowtail=crow, arrowhead=tee, color="#2e7d32", penwidth=1.5];')
        elif tipo == 'sigla':
            out.append(f'  {a} -> {b} [dir=both, arrowtail=crow, arrowhead=tee, color="#c62828", fontcolor="#c62828", penwidth=1.4, label="FK pela sigla"];')
        elif tipo == 'trig':
            out.append(f'  {a} -> {b} [style=dotted, color="#a86400", fontcolor="#a86400", penwidth=1.6, arrowhead=vee, '
                       f'label="trigger: última do mês vira a mensal"];')
    out.append('}')
    return '\n'.join(out) + '\n'


def conferir(arquivo):
    """Compara as FKs do banco (linhas 'filha | colunas | mãe | ...') com o desenho: quantidade por par de tabelas."""
    from collections import Counter
    desenho = Counter((f, p) for f, _, p, t, _ in E if t != 'trig' and p != 'auth.users')
    banco = Counter()
    for l in Path(arquivo).read_text().splitlines():
        partes = [x.strip() for x in l.split('|')]
        if len(partes) >= 3 and not l.startswith('==') and partes[2] != 'auth.users':
            banco[(partes[0], partes[2])] += 1
    dif = [f'{f} -> {p}: banco {banco[(f, p)]}, desenho {desenho[(f, p)]}' for f, p in sorted(set(banco) | set(desenho)) if banco[(f, p)] != desenho[(f, p)]]
    print('\n'.join(dif) if dif else f'ok: as {sum(banco.values())} FKs do banco estão no desenho')
    return not dif


if __name__ == '__main__':
    if len(sys.argv) > 2 and sys.argv[1] == '--conferir':
        sys.exit(0 if conferir(sys.argv[2]) else 1)
    SAIDA.mkdir(exist_ok=True)
    arq = SAIDA / 'esquema-banco.dot'
    arq.write_text(dot(), encoding='utf-8')
    if shutil.which('dot'):
        subprocess.run(['dot', '-Tpng', '-Gdpi=140', str(arq), '-o', str(SAIDA / 'esquema-banco.png')], check=True)
        subprocess.run(['dot', '-Tsvg', str(arq), '-o', str(SAIDA / 'esquema-banco.svg')], check=True)
        print('ok: docs/esquema-banco.png e .svg')
    else:
        print('Graphviz não encontrado: gerado só docs/esquema-banco.dot')
