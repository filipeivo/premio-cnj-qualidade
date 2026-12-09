-- =====================================================================
-- Dados base: ramos da Justiça e os 27 Tribunais de Justiça
-- =====================================================================
insert into ramos (codigo, nome, ordem) values
  ('estadual',   'Justiça Estadual',      1),
  ('federal',    'Justiça Federal',       2),
  ('trabalho',   'Justiça do Trabalho',   3),
  ('eleitoral',  'Justiça Eleitoral',     4),
  ('militar',    'Justiça Militar',       5),
  ('superiores', 'Tribunais Superiores',  6)
on conflict (codigo) do update set nome = excluded.nome, ordem = excluded.ordem;

insert into tribunais (sigla, nome, ramo, uf) values
  ('TJAC',  'Tribunal de Justiça do Estado do Acre',                    'estadual', 'AC'),
  ('TJAL',  'Tribunal de Justiça do Estado de Alagoas',                 'estadual', 'AL'),
  ('TJAP',  'Tribunal de Justiça do Estado do Amapá',                   'estadual', 'AP'),
  ('TJAM',  'Tribunal de Justiça do Estado do Amazonas',                'estadual', 'AM'),
  ('TJBA',  'Tribunal de Justiça do Estado da Bahia',                   'estadual', 'BA'),
  ('TJCE',  'Tribunal de Justiça do Estado do Ceará',                   'estadual', 'CE'),
  ('TJDFT', 'Tribunal de Justiça do Distrito Federal e dos Territórios','estadual', 'DF'),
  ('TJES',  'Tribunal de Justiça do Estado do Espírito Santo',          'estadual', 'ES'),
  ('TJGO',  'Tribunal de Justiça do Estado de Goiás',                   'estadual', 'GO'),
  ('TJMA',  'Tribunal de Justiça do Estado do Maranhão',                'estadual', 'MA'),
  ('TJMT',  'Tribunal de Justiça do Estado de Mato Grosso',             'estadual', 'MT'),
  ('TJMS',  'Tribunal de Justiça do Estado de Mato Grosso do Sul',      'estadual', 'MS'),
  ('TJMG',  'Tribunal de Justiça do Estado de Minas Gerais',            'estadual', 'MG'),
  ('TJPA',  'Tribunal de Justiça do Estado do Pará',                    'estadual', 'PA'),
  ('TJPB',  'Tribunal de Justiça do Estado da Paraíba',                 'estadual', 'PB'),
  ('TJPR',  'Tribunal de Justiça do Estado do Paraná',                  'estadual', 'PR'),
  ('TJPE',  'Tribunal de Justiça do Estado de Pernambuco',              'estadual', 'PE'),
  ('TJPI',  'Tribunal de Justiça do Estado do Piauí',                   'estadual', 'PI'),
  ('TJRJ',  'Tribunal de Justiça do Estado do Rio de Janeiro',          'estadual', 'RJ'),
  ('TJRN',  'Tribunal de Justiça do Estado do Rio Grande do Norte',     'estadual', 'RN'),
  ('TJRS',  'Tribunal de Justiça do Estado do Rio Grande do Sul',       'estadual', 'RS'),
  ('TJRO',  'Tribunal de Justiça do Estado de Rondônia',                'estadual', 'RO'),
  ('TJRR',  'Tribunal de Justiça do Estado de Roraima',                 'estadual', 'RR'),
  ('TJSC',  'Tribunal de Justiça do Estado de Santa Catarina',          'estadual', 'SC'),
  ('TJSP',  'Tribunal de Justiça do Estado de São Paulo',               'estadual', 'SP'),
  ('TJSE',  'Tribunal de Justiça do Estado de Sergipe',                 'estadual', 'SE'),
  ('TJTO',  'Tribunal de Justiça do Estado do Tocantins',               'estadual', 'TO')
on conflict (sigla) do update set nome = excluded.nome, ramo = excluded.ramo, uf = excluded.uf;
