with ranked as (
  select
    id,
    row_number() over (
      partition by job_id, dedup_hash
      order by created_at asc, id asc
    ) as rn
  from public.candidates
  where dedup_hash <> ''
)
delete from public.candidates
where id in (select id from ranked where rn > 1);

create unique index if not exists candidates_job_dedup_hash_uidx
  on public.candidates (job_id, dedup_hash)
  where dedup_hash <> '';
