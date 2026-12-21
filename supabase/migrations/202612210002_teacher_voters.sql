-- Pemilih guru: login memakai nama lengkap saja, tanpa kelas/NIT.
-- Jalankan di Supabase SQL Editor, atau: npm run db:setup

alter table public.voters
    add column if not exists role text not null default 'taruna'
        check (role in ('taruna', 'guru'));

-- Guru tidak punya NIT/kelas. Unique constraint lama melarang dua guru dengan nit=''.
alter table public.voters drop constraint if exists voters_nit_key;
create unique index if not exists voters_taruna_nit_idx
    on public.voters (nit) where role = 'taruna';
create unique index if not exists voters_guru_name_idx
    on public.voters (name) where role = 'guru';

update public.voters
set class_name = '', nit = ''
where role = 'guru';

drop function if exists public.resolve_voter(text, text, text);
drop function if exists public.resolve_voter(text, text, text, text);
drop function if exists public.import_voters(jsonb);

create or replace function public.resolve_voter(
    p_name text,
    p_class text,
    p_nit text,
    p_role text default 'taruna'
)
returns table (
    id uuid,
    name text,
    class_name text,
    nit text,
    role text,
    voted_at timestamptz,
    created_at timestamptz,
    is_new boolean
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_name text := upper(regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'));
    v_class text := upper(regexp_replace(btrim(coalesce(p_class, '')), '\s+', ' ', 'g'));
    v_nit text := upper(btrim(coalesce(p_nit, '')));
    v_role text := lower(btrim(coalesce(p_role, 'taruna')));
    v_open boolean;
    v_voter public.voters%rowtype;
begin
    if v_role not in ('taruna', 'guru') then
        raise exception 'INVALID_ROLE';
    end if;
    if v_name = '' or length(v_name) > 120 then
        raise exception 'INVALID_NAME';
    end if;

    if v_role = 'guru' then
        select voter.* into v_voter
        from public.voters as voter
        where voter.role = 'guru' and voter.name = v_name;

        if found then
            if v_voter.voted_at is not null then
                raise exception 'ALREADY_VOTED';
            end if;

            return query
                select v_voter.id, v_voter.name, v_voter.class_name, v_voter.nit,
                       v_voter.role, v_voter.voted_at, v_voter.created_at, false;
            return;
        end if;
    else
        if v_class = '' or length(v_class) > 40 then
            raise exception 'INVALID_CLASS';
        end if;
        if v_nit !~ '^[0-9]{7}$' then
            raise exception 'INVALID_NIT';
        end if;

        select voter.* into v_voter
        from public.voters as voter
        where voter.nit = v_nit;

        if found then
            if v_voter.role <> 'taruna' then
                raise exception 'IDENTITY_MISMATCH';
            end if;
            if v_voter.name <> v_name or v_voter.class_name <> v_class then
                raise exception 'IDENTITY_MISMATCH';
            end if;
            if v_voter.voted_at is not null then
                raise exception 'ALREADY_VOTED';
            end if;

            return query
                select v_voter.id, v_voter.name, v_voter.class_name, v_voter.nit,
                       v_voter.role, v_voter.voted_at, v_voter.created_at, false;
            return;
        end if;
    end if;

    select settings.allow_self_registration into v_open
    from public.settings as settings
    where settings.id = 1;

    if not coalesce(v_open, false) then
        raise exception 'REGISTRATION_CLOSED';
    end if;

    begin
        if v_role = 'guru' then
            insert into public.voters (name, class_name, nit, role)
            values (v_name, '', '', 'guru')
            returning * into v_voter;
        else
            insert into public.voters (name, class_name, nit, role)
            values (v_name, v_class, v_nit, 'taruna')
            returning * into v_voter;
        end if;
    exception
        when unique_violation then
            if v_role = 'guru' then
                select voter.* into v_voter
                from public.voters as voter
                where voter.role = 'guru' and voter.name = v_name;
            else
                select voter.* into v_voter
                from public.voters as voter
                where voter.nit = v_nit;
            end if;

            if not found then
                raise;
            end if;
            if v_voter.voted_at is not null then
                raise exception 'ALREADY_VOTED';
            end if;
            if v_role = 'taruna' and (v_voter.name <> v_name or v_voter.class_name <> v_class) then
                raise exception 'IDENTITY_MISMATCH';
            end if;

            return query
                select v_voter.id, v_voter.name, v_voter.class_name, v_voter.nit,
                       v_voter.role, v_voter.voted_at, v_voter.created_at, false;
            return;
    end;

    return query
        select v_voter.id, v_voter.name, v_voter.class_name, v_voter.nit,
               v_voter.role, v_voter.voted_at, v_voter.created_at, true;
end;
$$;

create or replace function public.import_voters(p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_item jsonb;
    v_index integer;
    v_name text;
    v_class text;
    v_nit text;
    v_role text;
    v_added integer := 0;
    v_updated integer := 0;
    v_skipped integer := 0;
    v_invalid integer := 0;
    v_errors jsonb := '[]'::jsonb;
    v_seen_nit text[] := array[]::text[];
    v_seen_guru text[] := array[]::text[];
    v_voter public.voters%rowtype;
begin
    if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
        raise exception 'IMPORT_EMPTY';
    end if;
    if jsonb_array_length(p_rows) > 5000 then
        raise exception 'IMPORT_TOO_LARGE';
    end if;

    for v_item, v_index in
        select value, ordinality
        from jsonb_array_elements(p_rows) with ordinality
    loop
        v_name := upper(regexp_replace(btrim(coalesce(v_item->>'name', '')), '\s+', ' ', 'g'));
        v_class := upper(regexp_replace(btrim(coalesce(v_item->>'className', '')), '\s+', ' ', 'g'));
        v_nit := upper(btrim(coalesce(v_item->>'nit', '')));
        v_role := lower(btrim(coalesce(v_item->>'role', 'taruna')));

        if v_role not in ('taruna', 'guru') then
            v_role := 'taruna';
        end if;
        if v_role = 'guru' then
            v_class := '';
            v_nit := '';
        end if;

        if v_name = '' or length(v_name) > 120 then
            v_invalid := v_invalid + 1;
            if jsonb_array_length(v_errors) < 50 then
                v_errors := v_errors || jsonb_build_object(
                    'row', v_index, 'name', v_name, 'message', 'Nama wajib diisi (maksimal 120 karakter).'
                );
            end if;
            continue;
        end if;

        if v_role = 'taruna' and (v_class = '' or length(v_class) > 40) then
            v_invalid := v_invalid + 1;
            if jsonb_array_length(v_errors) < 50 then
                v_errors := v_errors || jsonb_build_object(
                    'row', v_index, 'name', v_name, 'message', 'Kelas wajib diisi (maksimal 40 karakter).'
                );
            end if;
            continue;
        end if;

        if v_role = 'taruna' and v_nit !~ '^[0-9]{7}$' then
            v_invalid := v_invalid + 1;
            if jsonb_array_length(v_errors) < 50 then
                v_errors := v_errors || jsonb_build_object(
                    'row', v_index, 'nit', v_nit, 'message', 'NIT tidak valid (harus 7 angka).'
                );
            end if;
            continue;
        end if;

        if v_role = 'guru' and v_name = any(v_seen_guru) then
            v_skipped := v_skipped + 1;
            if jsonb_array_length(v_errors) < 50 then
                v_errors := v_errors || jsonb_build_object(
                    'row', v_index, 'name', v_name, 'message', 'Nama guru duplikat di dalam file impor.'
                );
            end if;
            continue;
        end if;
        if v_role = 'taruna' and v_nit = any(v_seen_nit) then
            v_skipped := v_skipped + 1;
            if jsonb_array_length(v_errors) < 50 then
                v_errors := v_errors || jsonb_build_object(
                    'row', v_index, 'nit', v_nit, 'message', 'NIT duplikat di dalam file impor.'
                );
            end if;
            continue;
        end if;

        if v_role = 'guru' then
            v_seen_guru := array_append(v_seen_guru, v_name);
            select voter.* into v_voter
            from public.voters as voter
            where voter.role = 'guru' and voter.name = v_name;
        else
            v_seen_nit := array_append(v_seen_nit, v_nit);
            select voter.* into v_voter
            from public.voters as voter
            where voter.nit = v_nit;
        end if;

        if found then
            if v_voter.voted_at is not null then
                v_skipped := v_skipped + 1;
                if jsonb_array_length(v_errors) < 50 then
                    v_errors := v_errors || jsonb_build_object(
                        'row', v_index, 'message', 'Sudah mencoblos, data tidak diubah.'
                    );
                end if;
            elsif v_role = 'taruna' and (v_voter.name <> v_name or v_voter.class_name <> v_class) then
                update public.voters
                set name = v_name, class_name = v_class
                where id = v_voter.id;
                v_updated := v_updated + 1;
            else
                v_skipped := v_skipped + 1;
            end if;
        else
            insert into public.voters (name, class_name, nit, role)
            values (v_name, v_class, v_nit, v_role);
            v_added := v_added + 1;
        end if;
    end loop;

    return jsonb_build_object(
        'added', v_added,
        'updated', v_updated,
        'skipped', v_skipped,
        'invalid', v_invalid,
        'errors', v_errors
    );
end;
$$;

revoke all on function public.resolve_voter(text, text, text) from public;
revoke all on function public.resolve_voter(text, text, text, text) from public;
revoke all on function public.import_voters(jsonb) from public;

do $$
begin
    if exists (select 1 from pg_roles where rolname = 'service_role') then
        execute 'grant execute on function public.resolve_voter(text, text, text, text) to service_role';
        execute 'grant execute on function public.import_voters(jsonb) to service_role';
    end if;
end $$;

-- Data contoh guru (hanya nama).
insert into public.voters (name, class_name, nit, role)
values
    ('BU SUNARTI', '', '', 'guru'),
    ('PAK HENDRA WIBOWO', '', '', 'guru')
on conflict do nothing;
