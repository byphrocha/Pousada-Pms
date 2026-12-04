-- Aviso do Supabase (lint 0011 function_search_path_mutable), 03/12/2026:
-- a função do gatilho que impede alterar/apagar o histórico de auditoria não
-- fixava o search_path. Fixar em vazio impede que um objeto com o mesmo nome em
-- outro schema seja usado no lugar do esperado. A função só faz "raise" (não usa
-- tabela), então o comportamento não muda.
-- Rollback: 20261203_01_audit_search_path.down.sql
begin;
alter function public.audit_log_somente_acrescimo() set search_path = '';
commit;
