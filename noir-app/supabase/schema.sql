-- NOIR backend (Supabase SQL editor mein ek baar chalana hai)
-- Niyam: sirf 10 member, invite code se hi judna, invite sirf malik (owner) banaye,
-- server par sirf band-taala message (ciphertext) — plaintext kabhi nahi.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  public_key text not null,           -- X25519 public key (base64)
  is_owner boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.members (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now()
);

create table if not exists public.invites (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique,     -- code ka SHA-256 hash, asal code server par nahi
  created_by uuid not null references public.profiles(id),
  expires_at timestamptz not null default (now() + interval '72 hours'),
  used_by uuid references public.profiles(id),
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id),
  recipient_id uuid not null references public.profiles(id),
  nonce text not null,
  ciphertext text not null,           -- AES-256-GCM band taala; server padh nahi sakta
  created_at timestamptz not null default now()
);

-- 10 ki seema server par pakki: 11va member ghus hi nahi payega
create or replace function public.noir_member_limit() returns trigger
language plpgsql as $$
begin
  if (select count(*) from public.members) >= 10 then
    raise exception 'NOIR circle bhar gaya: sirf 10 log';
  end if;
  return new;
end $$;

drop trigger if exists noir_member_limit_trg on public.members;
create trigger noir_member_limit_trg before insert on public.members
for each row execute function public.noir_member_limit();

-- Invite banana: sirf owner
create or replace function public.noir_create_invite(p_code_hash text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and is_owner) then
    raise exception 'Invite code sirf malik bana sakta hai';
  end if;
  insert into public.invites (code_hash, created_by) values (p_code_hash, auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- Invite se judna: code sahi + khaali + samay ke andar + jagah ho tabhi
create or replace function public.noir_redeem_invite(p_code_hash text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_invite public.invites%rowtype;
begin
  select * into v_invite from public.invites
   where code_hash = p_code_hash and used_by is null and expires_at > now()
   for update;
  if not found then
    raise exception 'Invite code galat ya khatm ho gaya';
  end if;
  insert into public.members (user_id) values (auth.uid());  -- 10 wali seema trigger dekhega
  update public.invites set used_by = auth.uid(), used_at = now() where id = v_invite.id;
  return true;
end $$;

alter table public.profiles enable row level security;
alter table public.members  enable row level security;
alter table public.invites  enable row level security;
alter table public.messages enable row level security;

-- Member hi ek dusre ki profile (public key) dekh sakta hai
create policy "members read profiles" on public.profiles for select
  using (exists (select 1 from public.members m where m.user_id = auth.uid()));
create policy "own profile write" on public.profiles for all
  using (id = auth.uid()) with check (id = auth.uid());
create policy "members read members" on public.members for select
  using (exists (select 1 from public.members m where m.user_id = auth.uid()));
-- Message: bhejne wala aur paane wala hi dekh sakta hai, woh bhi sirf ciphertext
create policy "own messages read" on public.messages for select
  using (sender_id = auth.uid() or recipient_id = auth.uid());
create policy "member sends message" on public.messages for insert
  with check (sender_id = auth.uid()
    and exists (select 1 from public.members m where m.user_id = auth.uid())
    and exists (select 1 from public.members m where m.user_id = recipient_id));
-- invites table seedha kisi ko nahi; sirf upar wale function se
