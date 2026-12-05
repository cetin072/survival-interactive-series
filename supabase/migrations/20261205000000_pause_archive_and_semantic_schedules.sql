-- Preserve job definitions, schedules and run history for targeted reactivation.
do $$
declare
  task record;
begin
  for task in select jobid from cron.job where active and jobname = any(array[
    'afterfall-archive-external-dispatch', 'afterfall-archive-production-external-dispatch',
    'afterfall-illustration-prep-dispatch', 'afterfall-illustration-retry-prep-dispatch',
    'afterfall-knowledge-semantic-prep-am', 'afterfall-knowledge-semantic-prep-pm',
    'afterfall-knowledge-semantic-finalizer'
  ]) loop
    perform cron.alter_job(task.jobid, active := false);
  end loop;
end $$;
