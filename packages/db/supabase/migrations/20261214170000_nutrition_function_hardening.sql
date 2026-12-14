-- Nutrition helpers are for signed-in users only; pin the food log trigger's search_path.
revoke execute on function public.is_nutrition_person_owner(uuid) from anon;
revoke execute on function public.can_view_nutrition(uuid, text) from anon;

alter function public.food_log_entries_guard() set search_path = public;
