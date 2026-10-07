-- ============================================================
-- AUTH-04 · Suppression de compte et de toutes les données (RGPD art. 17)
--
-- Contexte : `user_id` est une colonne `text` sans clé étrangère vers
-- `auth.users`. Il n'existe donc AUCUN ON DELETE CASCADE depuis le compte :
-- supprimer la ligne `auth.users` seule laisserait des données personnelles
-- orphelines dans les 3 tables. L'effacement doit être explicite.
--
-- Pourquoi `security definer` plutôt que la clé service_role côté app :
-- cette clé contourne RLS, socle de sécurité de l'application. La fonction,
-- elle, ne lit que `auth.uid()` : l'appelant ne peut supprimer que son
-- propre compte, même s'il forge la requête. Et aucun secret nouveau n'entre
-- dans le runtime, les GitHub Secrets ou le .env du VPS.
--
-- `set search_path` est obligatoire sur une fonction security definer :
-- sans lui, un schéma malveillant placé en tête de chemin pourrait faire
-- résoudre `calendar_events` ou `users` vers ses propres tables.
-- ============================================================

create or replace function public.delete_my_account()
  returns void
  language plpgsql
  security definer
  set search_path = public, auth, pg_temp
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Non autorisé : aucune session' using errcode = '28000';
  end if;

  -- Données métier. `conversations` cascade sur `messages` (FK on delete cascade),
  -- inutile de supprimer ces derniers explicitement.
  delete from public.calendar_events where user_id = uid::text;
  delete from public.conversations   where user_id = uid::text;

  -- Le compte lui-même. Les cascades du schéma `auth` emportent identités,
  -- sessions et refresh tokens.
  delete from auth.users where id = uid;
end;
$$;

comment on function public.delete_my_account() is
  'AUTH-04 : supprime le compte de l''appelant et toutes ses données. Appelée via RPC par la route DELETE /api/account.';

-- Surface d'appel minimale : seul un utilisateur authentifié peut l'invoquer.
-- `public` inclut `anon`, d'où le revoke explicite.
revoke execute on function public.delete_my_account() from public;
revoke execute on function public.delete_my_account() from anon;
grant  execute on function public.delete_my_account() to authenticated;
