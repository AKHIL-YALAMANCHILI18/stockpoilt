-- Enable Supabase Realtime for live operational tables
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.inventory_batches;
    alter publication supabase_realtime add table public.orders;
    alter publication supabase_realtime add table public.alerts;
    alter publication supabase_realtime add table public.purchase_orders;
    alter publication supabase_realtime add table public.notifications;
  end if;
exception when duplicate_object then
  null;
end $$;
