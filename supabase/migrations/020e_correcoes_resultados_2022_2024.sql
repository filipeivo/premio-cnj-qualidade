-- Gerado por scripts/gerar-sync-itens.py a partir de supabase/data/premio_<ano>.json — NÃO EDITAR À MÃO
-- Correções de estrutura comprovadas pelas planilhas de resultado oficial (critério efetivamente aplicado pela Comissão).
do $$
declare v_k uuid;
begin
update requisitos r set teto = null, tribunais_texto = 'TJs, TRTs e TRFs. O indicador III não se aplica aos TRFs; os indicadores III, VI e VIII não se aplicam aos TRTs. No resultado oficial, o item (h) também foi aplicado aos TRTs.' from certames c where c.id = r.certame_id and c.ano = 2022 and r.codigo = '2022.PRO.06.IV';
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2022 and k.codigo = '2022.PRO.06.IV.h' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = true, nota = 'O texto traz também h.3 (Justiça do Trabalho a partir de 0,1%), mas a coluna “Tribunais” exclui o indicador VIII dos TRTs; adotada a exclusão (confere com o máximo de 425 pts da JT no eixo, divulgado pelo CNJ). Resultado oficial: aplicado também aos TRTs (limiar da Justiça do Trabalho no próprio item); a planilha de resultados traz o item para os 24 TRTs e os percentuais oficiais só fecham com ele.', titulo = 'Indicador VIII – execução fiscal' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'estadual', 10, 'a partir de 0,1%');
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'federal', 10, 'a partir de 0,1%');
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'trabalho', 10, null);
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TRF6', null, 'Não se aplica a este tribunal.');
end if;
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2022 and k.codigo = '2022.GOV.05.VI.a' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = true, nota = 'Resultado oficial: não aplicado aos TRFs (fichas: “a) Não se aplica”).', titulo = 'NatJus implantado' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'estadual', 10, null);
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TRF6', null, 'Não se aplica a este tribunal.');
end if;
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2022 and k.codigo = '2022.GOV.05.VII.d' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = true, nota = 'Impugnações (2022): o item (d) não é avaliado para tribunais sem servidores(as) do quadro efetivo na área de segurança; nesse caso não se exigem os cargos especializados na comissão do item (a). Resultado oficial: desconsiderado pela Comissão para a Justiça Estadual (comentário nas fichas dos 27 TJs).', titulo = 'Cargos renomeados para Polícia Judicial' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'federal', 5, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'trabalho', 5, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'eleitoral', 5, null);
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TRF6', null, 'Não se aplica a este tribunal.');
end if;
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2022 and k.codigo = '2022.DAT.08.I.c6' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = true, nota = 'Resultado oficial: não avaliado nos Tribunais Superiores (a planilha não traz a linha c.6 e os percentuais oficiais do STJ e do TST só fecham sem o item).', titulo = 'Movimento de mudança de classe registrado' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'estadual', 10, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'federal', 10, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'trabalho', 10, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'eleitoral', 10, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'militar', 10, null);
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TRF6', null, 'Não se aplica a este tribunal.');
end if;
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2023 and k.codigo = '2023.DAT.08.I.c6' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = false, nota = 'Resultado oficial: critério desconsiderado pela Comissão Avaliadora para todos os tribunais (fichas: “n/a – Critério Desconsiderado”).', titulo = 'Movimento de recebimento da denúncia nas ações penais' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'estadual', 5, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'federal', 5, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'eleitoral', 5, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'militar', 5, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'superiores', 5, null);
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TST', null, 'Não se aplica a este tribunal.');
end if;
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2023 and k.codigo = '2023.DAT.08.VI' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = true, nota = 'A Justiça Militar Estadual foi excluída pela Portaria 138/2023 (no original: todos, exceto Superiores e Justiça Eleitoral). O anexo cita “unidades de apoio direto (Resolução 298/2021)”; a norma correlata no cabeçalho é a Res. 398/2021. Resultado oficial: não aplicado aos TRTs (fichas: “Não se aplica”); motivo não publicado.', titulo = 'Núcleos de Justiça 4.0 em funcionamento' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'estadual', 50, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'federal', 50, null);
end if;
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2023 and k.codigo = '2023.GOV.05.I.a' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = true, nota = 'TRF6: critério desconsiderado pela Comissão (tribunal instalado em ago./2022, sem 12 meses de dados).', titulo = 'Distribuição dos(as) servidores(as) entre os graus de jurisdição' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'estadual', 10, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'federal', 10, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'trabalho', 10, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'militar', 10, null);
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TRF6', null, 'Não se aplica a este tribunal.');
end if;
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2023 and k.codigo = '2023.GOV.05.I.b' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = true, nota = 'TRF6: critério desconsiderado pela Comissão (tribunal instalado em ago./2022, sem 12 meses de dados).', titulo = 'Distribuição das funções comissionadas entre os graus de jurisdição' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'estadual', 10, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'federal', 10, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'trabalho', 10, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'militar', 10, null);
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TRF6', null, 'Não se aplica a este tribunal.');
end if;
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2023 and k.codigo = '2023.GOV.05.I.c' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = true, nota = 'TRF6: critério desconsiderado pela Comissão (tribunal instalado em ago./2022, sem 12 meses de dados).', titulo = 'Distribuição dos cargos em comissão entre os graus de jurisdição' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'estadual', 10, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'federal', 10, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'trabalho', 10, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'militar', 10, null);
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TRF6', null, 'Não se aplica a este tribunal.');
end if;
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2023 and k.codigo = '2023.GOV.05.I.d' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = true, nota = 'TRF6: critério desconsiderado pela Comissão (tribunal instalado em ago./2022, sem 12 meses de dados).', titulo = 'Limite de 30% de servidores(as) na área de apoio indireto' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'estadual', 5, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'federal', 5, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'trabalho', 5, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'militar', 5, null);
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TRF6', null, 'Não se aplica a este tribunal.');
end if;
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2023 and k.codigo = '2023.GOV.05.I.e' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = true, nota = 'TRF6: critério desconsiderado pela Comissão (tribunal instalado em ago./2022, sem 12 meses de dados).', titulo = 'Limite de 30% das funções comissionadas na área de apoio indireto' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'estadual', 5, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'federal', 5, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'trabalho', 5, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'militar', 5, null);
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TRF6', null, 'Não se aplica a este tribunal.');
end if;
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2023 and k.codigo = '2023.GOV.05.I.f' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = true, nota = 'TRF6: critério desconsiderado pela Comissão (tribunal instalado em ago./2022, sem 12 meses de dados).', titulo = 'Limite de 30% dos cargos em comissão na área de apoio indireto' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'estadual', 5, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'federal', 5, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'trabalho', 5, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'militar', 5, null);
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TRF6', null, 'Não se aplica a este tribunal.');
end if;
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2023 and k.codigo = '2023.GOV.05.I.g' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = true, nota = 'Alternativa da portaria para tribunais com acordo homologado: 8+8+8+4+4+4+9 = 45. Modelado com (a)–(f) na pontuação cheia, (g) = 9 e teto de 45 no requisito. TRF6: critério desconsiderado pela Comissão (tribunal instalado em ago./2022, sem 12 meses de dados).', titulo = 'Homologação de acordo no CNJ' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'estadual', 9, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'federal', 9, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'trabalho', 9, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'militar', 9, null);
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TRF6', null, 'Não se aplica a este tribunal.');
end if;
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2023 and k.codigo = '2023.GOV.05.III' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = true, nota = 'Em 2022 a pontuação era proporcional ao IDS (IDS × 25, com IDS ≥50%) e havia item próprio para o aumento do IDS (V.b). TRF6: critério desconsiderado pela Comissão (tribunal instalado em ago./2022, sem 12 meses de dados).', titulo = 'Índice de Desempenho de Sustentabilidade (IDS)' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'estadual', 25, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'federal', 25, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'trabalho', 25, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'eleitoral', 25, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'militar', 25, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'superiores', 25, null);
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TRF6', null, 'Não se aplica a este tribunal.');
end if;
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2023 and k.codigo = '2023.PRO.06.I' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = true, nota = 'TRF6: critério desconsiderado pela Comissão (tribunal instalado em ago./2022, sem 12 meses de dados).', titulo = 'IPC-Jus do tribunal no segmento' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'estadual', 90, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'federal', 90, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'trabalho', 90, null);
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TRF6', null, 'Não se aplica a este tribunal.');
end if;
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2023 and k.codigo = '2023.PRO.06.II' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = true, nota = 'As alternativas por nível da TCL e a regra da Justiça Eleitoral foram incluídas pela Portaria 138/2023; no texto original a alínea (d) não tinha pontuação. A coluna “Tribunais” fala em “comparação quadrienal” na JE, enquanto o período fala em biênio. TRF6: critério desconsiderado pela Comissão (tribunal instalado em ago./2022, sem 12 meses de dados).', titulo = 'Redução ou nível da TCL (sem execução)' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'estadual', 50, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'federal', 50, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'trabalho', 50, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'eleitoral', 50, 'Comparação no biênio (1º/8/2022–31/7/2023 menos 1º/8/2020–31/7/2021); como o DataJud só tem dados desde 2020, avalia-se na JE o valor da TCL indicado em cada item (43,01–45% = 35; 40,01–43% = 40; 38,01–40% = 45; ≤38% = 50).');
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'militar', 50, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'superiores', 50, 'Sem a alternativa do percentil 10 (item e).');
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TRF6', null, 'Não se aplica a este tribunal.');
end if;
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2023 and k.codigo = '2023.PRO.06.V.m1' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = true, nota = 'Composição por segmento conforme as Metas Nacionais 2022 aprovadas no 15º ENPJ (2 e 3/12/2021); confere com os máximos do art. 6º, V. TRF6: critério desconsiderado pela Comissão (tribunal instalado em ago./2022, sem 12 meses de dados).', titulo = 'Meta 1 – Julgar mais processos que os distribuídos' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'estadual', 10, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'federal', 10, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'trabalho', 10, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'eleitoral', 10, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'militar', 10, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'superiores', 10, null);
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TSE', null, 'Não se aplica a este tribunal.');
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TRF6', null, 'Não se aplica a este tribunal.');
end if;
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2023 and k.codigo = '2023.PRO.06.V.m2' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = true, nota = 'Composição por segmento conforme as Metas Nacionais 2022 aprovadas no 15º ENPJ (2 e 3/12/2021); confere com os máximos do art. 6º, V. TRF6: critério desconsiderado pela Comissão (tribunal instalado em ago./2022, sem 12 meses de dados).', titulo = 'Meta 2 – Julgar processos mais antigos' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'estadual', 10, '≥80% dos distribuídos até 31/12/2018 no 1º grau; 80% dos distribuídos até 31/12/2019 no 2º grau; 90% dos distribuídos até 31/12/2019 nos Juizados Especiais e Turmas Recursais.');
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'federal', 10, '1º e 2º graus: 100% dos distribuídos até 31/12/2017 e 85% dos distribuídos em 2018; JEFs e Turmas Recursais: 100% dos distribuídos até 31/12/2019.');
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'trabalho', 10, '≥93% dos distribuídos até 31/12/2020, nos 1º e 2º graus.');
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'eleitoral', 10, '80% dos distribuídos até 31/12/2020.');
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'militar', 10, '≥90% dos distribuídos até 31/12/2020 nas Auditorias e ≥95% dos distribuídos até 31/12/2021 no 2º grau.');
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'superiores', 10, 'STJ: ≥99% dos distribuídos até 31/12/2017 e 95% dos distribuídos em 2018. TST: 100% dos distribuídos até 31/12/2018 e ≥90% dos distribuídos até 31/12/2019. STM (JMU): ≥95% dos distribuídos até 31/12/2019 nas Auditorias e 99% dos distribuídos até 31/12/2020 no STM.');
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TSE', null, 'Não se aplica a este tribunal.');
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TRF6', null, 'Não se aplica a este tribunal.');
end if;
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2023 and k.codigo = '2023.PRO.06.V.m3' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = true, nota = 'Composição por segmento conforme as Metas Nacionais 2022 aprovadas no 15º ENPJ (2 e 3/12/2021); confere com os máximos do art. 6º, V. TRF6: critério desconsiderado pela Comissão (tribunal instalado em ago./2022, sem 12 meses de dados).', titulo = 'Meta 3 – Estimular a conciliação' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'estadual', 10, 'Prêmio: percentual de conciliação em 2022 ≥18% = 10; ≥15% = 7. (Meta 2022: aumentar o índice de conciliação do Justiça em Números em 2 p.p. em relação a 2021.)');
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'federal', 10, 'Prêmio: cumprimento da meta ≥100% = 10; ≥92% = 7. (Meta 2022: alcançar ao menos 6% no Índice de Conciliação do Justiça em Números.)');
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'trabalho', 10, 'Prêmio: percentual de conciliação em 2022 ≥48% = 10; ≥43% = 7. (Meta 2022: aumentar o índice em 1 p.p. sobre a média de 2019/2020; cláusula de barreira 40%.)');
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TRF6', null, 'Não se aplica a este tribunal.');
end if;
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2023 and k.codigo = '2023.PRO.06.V.m4' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = true, nota = 'Composição por segmento conforme as Metas Nacionais 2022 aprovadas no 15º ENPJ (2 e 3/12/2021); confere com os máximos do art. 6º, V. TRF6: critério desconsiderado pela Comissão (tribunal instalado em ago./2022, sem 12 meses de dados).', titulo = 'Meta 4 – Priorizar o julgamento dos processos relativos aos crimes contra a Administração Pública, à improbidade administrativa e aos ilícitos eleitorais' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'estadual', 10, '60% das ações de improbidade e das ações penais de crimes contra a Administração Pública distribuídas até 31/12/2018 (em especial corrupção ativa e passiva, peculato e concussão).');
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'federal', 10, 'Faixa 1: 70% das ações de improbidade e das ações penais de crimes contra a Administração Pública distribuídas até 31/12/2019; Faixa 2: 60% das de improbidade e 70% das ações penais distribuídas até 31/12/2019.');
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'eleitoral', 10, '60% dos processos das eleições de 2020 e 90% dos das eleições de 2018, distribuídos até 31/12/2021, que possam importar perda de mandato eletivo ou inelegibilidade.');
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'militar', 10, '≥95% das ações penais de crimes contra a Administração Pública (inclusive Lei 13.491/2017) distribuídas até 31/12/2020 no 1º grau e ≥95% das distribuídas até 31/12/2021 no 2º grau.');
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'superiores', 10, 'STJ: 99% das ações de improbidade e das ações penais de crimes contra a Administração Pública distribuídas até 31/12/2019 e 90% das distribuídas em 2020. STM (JMU): ≥99% das ações penais de crimes contra a Administração Pública distribuídas até 31/12/2020 no STM e 95% das distribuídas até 31/12/2019 no 1º grau.');
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TST', null, 'Não se aplica a este tribunal.');
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TSE', null, 'Não se aplica a este tribunal.');
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TRF6', null, 'Não se aplica a este tribunal.');
end if;
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2023 and k.codigo = '2023.PRO.06.V.m5' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = true, nota = 'Composição por segmento conforme as Metas Nacionais 2022 aprovadas no 15º ENPJ (2 e 3/12/2021); confere com os máximos do art. 6º, V. TRF6: critério desconsiderado pela Comissão (tribunal instalado em ago./2022, sem 12 meses de dados).', titulo = 'Meta 5 – Reduzir a taxa de congestionamento' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'estadual', 10, 'Reduzir em 0,5 p.p. a taxa de congestionamento líquida de conhecimento em relação a 2021; cláusula de barreira 56%.');
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'federal', 10, 'Reduzir em 0,5 p.p. a taxa de congestionamento líquida, exceto execuções fiscais, em relação a 2021; cláusula de barreira 43%.');
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'trabalho', 10, 'Reduzir em 1 p.p. a taxa de congestionamento líquida, exceto execuções fiscais, em relação a 2020; cláusulas de barreira 40% (conhecimento) e 65% (execução).');
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'militar', 10, 'Reduzir em ao menos 0,5 p.p. a taxa de congestionamento líquida na fase de conhecimento no 1º grau em relação a 2020.');
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'superiores', 10, 'STJ: reduzir em 0,5 p.p. a taxa de congestionamento até 31/12/2022. TST: reduzir em 1 p.p. a taxa líquida, exceto execuções fiscais, em relação a 2021. STM (JMU): reduzir em ao menos 0,5 p.p. a taxa líquida do conhecimento no 1º grau em relação a 2020.');
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TSE', null, 'Não se aplica a este tribunal.');
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TRF6', null, 'Não se aplica a este tribunal.');
end if;
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2023 and k.codigo = '2023.PRO.06.V.m11' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = true, nota = 'Composição por segmento conforme as Metas Nacionais 2022 aprovadas no 15º ENPJ (2 e 3/12/2021); confere com os máximos do art. 6º, V. Para a Justiça do Trabalho a Meta 11 de 2022 era não processual (ação de combate ao trabalho infantil) e não integra o prêmio (a portaria limita a Meta 11 à JF e à JE). TRF6: critério desconsiderado pela Comissão (tribunal instalado em ago./2022, sem 12 meses de dados).', titulo = 'Meta 11 – Promover os direitos da criança e do adolescente' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'estadual', 10, '80% (1º grau) e 95% (2º grau) dos processos de conhecimento da Infância e Juventude cível e de apuração de ato infracional distribuídos até 31/12/2020.');
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'federal', 10, '100% dos casos de sequestro internacional de crianças distribuídos até 31/12/2021, em cada instância.');
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TRF6', null, 'Não se aplica a este tribunal.');
end if;
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2023 and k.codigo = '2023.PRO.06.V.m12' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = true, nota = 'Composição por segmento conforme as Metas Nacionais 2022 aprovadas no 15º ENPJ (2 e 3/12/2021); confere com os máximos do art. 6º, V. TRF6: critério desconsiderado pela Comissão (tribunal instalado em ago./2022, sem 12 meses de dados).', titulo = 'Meta 12 – Impulsionar os processos de ações ambientais' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'estadual', 10, 'Julgar 25% dos processos de ações ambientais distribuídos até 31/12/2021.');
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'federal', 10, 'Julgar, até 31/12/2022, 20% dos processos de matéria ambiental distribuídos até 31/12/2021.');
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'superiores', 10, 'STJ: julgar 65% dos processos de ações ambientais distribuídos até 31/12/2021.');
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TST', null, 'Não se aplica a este tribunal.');
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'STM', null, 'Não se aplica a este tribunal.');
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TSE', null, 'Não se aplica a este tribunal.');
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TRF6', null, 'Não se aplica a este tribunal.');
end if;
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2023 and k.codigo = '2023.GOV.05.XIV.b' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = true, nota = 'TRF6: critério desconsiderado pela Comissão (tribunal instalado em ago./2022, sem 12 meses de dados).', titulo = 'Relatório do art. 23, VII, da Res. 401/2021' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'estadual', 5, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'federal', 5, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'trabalho', 5, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'eleitoral', 5, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'militar', 5, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'superiores', 5, null);
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TRF6', null, 'Não se aplica a este tribunal.');
end if;
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2023 and k.codigo = '2023.GOV.05.XIV.c1' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = true, nota = 'TRF6: critério desconsiderado pela Comissão (tribunal instalado em ago./2022, sem 12 meses de dados).', titulo = 'Acessibilidade comunicacional em 70% ou mais dos eventos' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'estadual', 5, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'federal', 5, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'trabalho', 5, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'eleitoral', 5, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'militar', 5, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'superiores', 5, null);
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TRF6', null, 'Não se aplica a este tribunal.');
end if;
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2023 and k.codigo = '2023.GOV.05.XIV.c2' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = true, nota = 'TRF6: critério desconsiderado pela Comissão (tribunal instalado em ago./2022, sem 12 meses de dados).', titulo = 'Recursos de tecnologia assistiva para pessoas com deficiência visual' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'estadual', 5, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'federal', 5, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'trabalho', 5, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'eleitoral', 5, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'militar', 5, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'superiores', 5, null);
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TRF6', null, 'Não se aplica a este tribunal.');
end if;
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2024 and k.codigo = '2024.DAT.12.VIII.a' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = false, nota = 'Em 2023 o volume mínimo de autenticações SSO era absoluto por segmento (10.000 ou 3.000 operações/mês), não por pessoa da força de trabalho. Resultado oficial: item retirado pela Comissão para todos os tribunais (mesmo comentário nas fichas; o inciso passou a valer 20).', titulo = 'Média mensal de 300 autenticações SSO por pessoa da força de trabalho' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'estadual', 30, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'federal', 30, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'trabalho', 30, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'eleitoral', 30, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'militar', 30, null);
end if;
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2024 and k.codigo = '2024.PRO.10.II' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = true, nota = 'Resultado oficial: retirado para os TREs pela Comissão após os recursos (o TSE seguiu avaliado).', titulo = 'Redução ou nível da TCL (conhecimento)' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'estadual', 50, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'federal', 50, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'trabalho', 50, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'militar', 50, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'superiores', 50, 'Sem a faixa do percentil 10 (item e).');
end if;
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2024 and k.codigo = '2024.DAT.12.IX.a' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = true, nota = 'O Anexo IV aplica o requisito a todos, mas (a) e (b) medem o 1º grau (G1 + JE), inexistente nos Tribunais Superiores; possível desconsideração pela Comissão (art. 7º). Em 2023 o item (a) valia até 50 pts e media os processos distribuídos/recebidos (todos os graus); em 2024 só casos novos de 1º grau, e os baixados (b) são novos. Resultado oficial: não avaliado nos Tribunais Superiores (máximo oficial deles no inciso: 65, só itens c a f).', titulo = 'Casos novos no Codex em relação ao DataJud' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'estadual', 25, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'federal', 25, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'trabalho', 25, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'eleitoral', 25, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'militar', 25, null);
end if;
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2024 and k.codigo = '2024.DAT.12.IX.b' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = true, nota = 'Mede o 1º grau (G1 + JE), inexistente nos Tribunais Superiores; ver nota do item (a). Resultado oficial: não avaliado nos Tribunais Superiores (máximo oficial deles no inciso: 65, só itens c a f).', titulo = 'Casos baixados no Codex em relação ao DataJud' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'estadual', 25, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'federal', 25, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'trabalho', 25, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'eleitoral', 25, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'militar', 25, null);
end if;
update requisitos r set teto = 30, tribunais_texto = 'Tribunais de Justiça.' from certames c where c.id = r.certame_id and c.ano = 2024 and r.codigo = '2024.GOV.09.IV';
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2024 and k.codigo = '2024.GOV.09.IV.a' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = true, nota = 'Em 2023 bastava ter o NatJus implantado (a); as ações nos NatJus/Comitês (b) não têm equivalente em 2024. Resultado oficial: o máximo dos TJs no inciso foi 30 (planilha), não 50; a Comissão retirou 20 pontos sem indicar os itens — registrado como teto 30 no requisito.', titulo = 'NatJus ou Comitê Estadual de Saúde com equipe mínima' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'estadual', 10, null);
end if;
select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = 2024 and k.codigo = '2024.GOV.09.XXI' and k.subpremio_id is null;
if v_k is not null then
  update criterios set ativo = true, nota = 'O texto exclui apenas os TREs; o TSE (Tribunal Superior) foi mantido. Resultado oficial: sem avaliação do TSE neste item (sem linha na planilha).', titulo = 'Programa de Preparação à Aposentadoria (PPA) instituído' where id = v_k;
  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'estadual', 10, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'federal', 10, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'trabalho', 10, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'militar', 10, null);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, 'superiores', 10, null);
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, 'TSE', null, 'Não se aplica a este tribunal.');
end if;
end $$;
