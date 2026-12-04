type AlertLinkInput = { segment: string; href: string | null; body?: string | null; payload: unknown };

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const MEAL_DAYS = new Set(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']);

function str(payload: unknown, key: string): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const value = (payload as Record<string, unknown>)[key];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function withParams(href: string, params: Record<string, string | null>): string {
  const [path, existing = ''] = href.split('?');
  const search = new URLSearchParams(existing);
  for (const [key, value] of Object.entries(params)) {
    if (value && !search.has(key)) search.set(key, value);
  }
  const qs = search.toString();
  return qs ? `${path}?${qs}` : path;
}

/**
 * Turn a stored alert into a link to the exact item (not just the module tab).
 * Built from the payload so alerts sent before deep links existed also land on the item.
 */
export function resolveAlertHref(item: AlertLinkInput): string | null {
  const { payload } = item;
  switch (item.segment) {
    case 'watchlist_available':
      return withParams(item.href ?? '/lists/watchlist', { titleId: str(payload, 'titleId') });
    case 'calendar': {
      const eventId = str(payload, 'eventId');
      const bodyDay = item.body?.trim().slice(0, 10) ?? '';
      const day = str(payload, 'day') ?? (ISO_DAY.test(bodyDay) ? bodyDay : null);
      return withParams(item.href ?? '/calendar', { eventId, day });
    }
    case 'checklist':
      return withParams(item.href ?? '/lists', { listId: str(payload, 'listId') });
    case 'wishlist':
      return withParams(item.href ?? '/lists/wishlists', {
        listId: str(payload, 'listId'),
        productId: str(payload, 'productId'),
      });
    case 'tasks':
      return withParams(item.href ?? '/today', { taskId: str(payload, 'taskId'), day: str(payload, 'day') });
    case 'talk':
      return withParams(item.href ?? '/today', { talkItemId: str(payload, 'talkItemId') });
    case 'meal_plan': {
      const day = str(payload, 'day');
      return withParams(item.href ?? '/meals', { day: day && MEAL_DAYS.has(day) ? day : null });
    }
    default:
      return item.href;
  }
}

/** Read a single string from an expo-router search param. */
export function paramString(value: string | string[] | undefined): string | null {
  const first = Array.isArray(value) ? value[0] : value;
  return typeof first === 'string' && first.length > 0 ? first : null;
}
