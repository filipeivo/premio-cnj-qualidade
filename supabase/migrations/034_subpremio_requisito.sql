-- =====================================================================
-- 034 · Sub-prêmio vinculado ao requisito que ele apura
--
-- subpremios.criterio_id liga o sub-prêmio a um item só. Conciliar é Legal (PRO.10.III, 5 itens em 2027),
-- Juízo Verde (PRO.10.XII, 3 itens) e iGov-TIC-JUD (DAT.12.V, 2 itens) medem o requisito inteiro e ficavam
-- "não vinculados". subpremios.requisito_id liga o sub-prêmio ao requisito: os critérios próprios do
-- sub-prêmio aparecem em todos os itens dele (e o item de criterio_id continua valendo quando houver).
-- O vínculo é pelo requisito apurado pelo sub-prêmio: requisitos.fonte_apuracao = nome do sub-prêmio,
-- quando há exatamente um requisito assim na edição. Vale para todas as edições e, pelo gatilho, para as
-- próximas (copiar_certame e seeds inserem os sub-prêmios antes dos requisitos). Idempotente.
-- =====================================================================
alter table subpremios add column if not exists requisito_id uuid references requisitos(id) on delete set null;
comment on column subpremios.requisito_id is
  'Requisito do Prêmio apurado pelo sub-prêmio (todos os itens dele). criterio_id, quando preenchido, aponta o item.';
create index if not exists subpremios_requisito_idx on subpremios (requisito_id);

update subpremios s set requisito_id = r.id
  from requisitos r
 where s.requisito_id is null and r.certame_id = s.certame_id and r.fonte_apuracao = s.nome
   and (select count(*) from requisitos r2 where r2.certame_id = s.certame_id and r2.fonte_apuracao = s.nome) = 1;

create or replace function requisitos_vincula_subpremio() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.fonte_apuracao is not null then
    update subpremios s set requisito_id = new.id
     where s.certame_id = new.certame_id and s.nome = new.fonte_apuracao and s.requisito_id is null
       and (select count(*) from requisitos r where r.certame_id = new.certame_id and r.fonte_apuracao = new.fonte_apuracao) = 1;
  end if;
  return null;
end $$;
revoke all on function requisitos_vincula_subpremio() from public, anon, authenticated;

drop trigger if exists trg_requisitos_vincula_subpremio on requisitos;
create trigger trg_requisitos_vincula_subpremio after insert or update of fonte_apuracao on requisitos
  for each row execute function requisitos_vincula_subpremio();
