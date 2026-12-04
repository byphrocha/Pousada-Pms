-- Rollback de 20261203_01_audit_search_path.sql: volta ao search_path padrão.
-- Não afeta dados; o gatilho continua recusando alterar/apagar a auditoria.
begin;
alter function public.audit_log_somente_acrescimo() reset search_path;
commit;
