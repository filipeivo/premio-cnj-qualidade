-- 041 · Relatório do Prêmio por tribunal e certame
-- O relatório analítico (scripts/gerar-relatorio-premio.py) é gerado ao final de cada certame e publicado no
-- bucket privado "relatorios" (scripts/publicar-relatorios.py). O botão "Baixar relatório" do painel baixa o PDF
-- do tribunal em foco. Leitura: gestores do próprio tribunal e administradores; gravação: só administradores.

create table if not exists relatorios_premio (
  certame_id   uuid not null references certames (id) on delete cascade,
  tribunal_id  uuid not null references tribunais (id) on delete cascade,
  arquivo_pdf  text not null,                 -- caminho no bucket: <certame_id>/<SIGLA>.pdf
  arquivo_html text,                          -- caminho no bucket: <certame_id>/<SIGLA>.html
  paginas      integer,
  gerado_em    timestamptz not null default now(),
  primary key (certame_id, tribunal_id)
);
create index if not exists relatorios_premio_tribunal_idx on relatorios_premio (tribunal_id);

alter table relatorios_premio enable row level security;
drop policy if exists relatorios_premio_leitura on relatorios_premio;
create policy relatorios_premio_leitura on relatorios_premio for select to authenticated
  using ((select is_admin()) or tribunal_id = (select tribunal_gerido()));
drop policy if exists relatorios_premio_admin on relatorios_premio;
create policy relatorios_premio_admin on relatorios_premio for all to authenticated
  using ((select is_admin())) with check ((select is_admin()));
revoke all on relatorios_premio from anon;
grant select, insert, update, delete on relatorios_premio to authenticated;

-- Storage (só existe no Supabase; o banco de teste do CI não tem o schema storage)
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public) values ('relatorios', 'relatorios', false)
      on conflict (id) do nothing;
    execute 'drop policy if exists relatorios_leitura on storage.objects';
    execute $p$
      create policy relatorios_leitura on storage.objects for select to authenticated
        using (bucket_id = 'relatorios' and ((select public.is_admin()) or exists (
          select 1 from public.relatorios_premio r
           where r.tribunal_id = (select public.tribunal_gerido())
             and (r.arquivo_pdf = storage.objects.name or r.arquivo_html = storage.objects.name))))
    $p$;
    execute 'drop policy if exists relatorios_admin on storage.objects';
    execute $p$
      create policy relatorios_admin on storage.objects for all to authenticated
        using (bucket_id = 'relatorios' and (select public.is_admin()))
        with check (bucket_id = 'relatorios' and (select public.is_admin()))
    $p$;
  end if;
end $$;
