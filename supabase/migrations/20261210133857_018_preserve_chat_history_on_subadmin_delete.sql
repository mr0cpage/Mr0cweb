-- Keep historical messages, polls, and vote counts after a subadmin account is permanently deleted.
alter table public.manager_chat_messages alter column sender_user_id drop not null;
alter table public.manager_chat_messages drop constraint manager_chat_messages_sender_user_id_fkey;
alter table public.manager_chat_messages add constraint manager_chat_messages_sender_user_id_fkey
  foreign key (sender_user_id) references auth.users(id) on delete set null;

alter table public.manager_chat_polls alter column created_by drop not null;
alter table public.manager_chat_polls drop constraint manager_chat_polls_created_by_fkey;
alter table public.manager_chat_polls add constraint manager_chat_polls_created_by_fkey
  foreign key (created_by) references auth.users(id) on delete set null;

alter table public.manager_chat_poll_votes alter column user_id drop not null;
alter table public.manager_chat_poll_votes drop constraint manager_chat_poll_votes_user_id_fkey;
alter table public.manager_chat_poll_votes add constraint manager_chat_poll_votes_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete set null;
