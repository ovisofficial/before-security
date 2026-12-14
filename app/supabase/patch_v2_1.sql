-- v2.1 패치: Supabase에서는 pgcrypto(gen_random_bytes)가 extensions 스키마에 있어서 팀 만들기가 실패하던 문제 수정
create extension if not exists pgcrypto with schema extensions;
alter function public.create_team(text, text) set search_path = public, extensions;
