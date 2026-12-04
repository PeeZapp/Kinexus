import { describe, expect, it } from 'vitest';

import { resolveAlertHref } from './alert-href';

describe('resolveAlertHref', () => {
  it('links calendar alerts to the event and its day', () => {
    expect(
      resolveAlertHref({ segment: 'calendar', href: '/calendar', body: '2026-12-10', payload: { eventId: 'e1' } }),
    ).toBe('/calendar?eventId=e1&day=2026-12-10');
  });

  it('links checklist and wishlist alerts to the list and product', () => {
    expect(resolveAlertHref({ segment: 'checklist', href: '/lists', payload: { listId: 'l1' } })).toBe(
      '/lists?listId=l1',
    );
    expect(
      resolveAlertHref({ segment: 'wishlist', href: '/lists/wishlists', payload: { listId: 'l1', productId: 'p1' } }),
    ).toBe('/lists/wishlists?listId=l1&productId=p1');
  });

  it('links tasks and talk to the item on Today', () => {
    expect(
      resolveAlertHref({ segment: 'tasks', href: '/today', payload: { taskId: 't1', day: '2026-12-04' } }),
    ).toBe('/today?taskId=t1&day=2026-12-04');
    expect(resolveAlertHref({ segment: 'talk', href: '/today', payload: { talkItemId: 'k1' } })).toBe(
      '/today?talkItemId=k1',
    );
  });

  it('links meal plan alerts to the day', () => {
    expect(
      resolveAlertHref({ segment: 'meal_plan', href: '/meals', payload: { day: 'tuesday', slotKey: 'dinner' } }),
    ).toBe('/meals?day=tuesday');
  });

  it('keeps existing params and falls back to the stored href', () => {
    expect(
      resolveAlertHref({ segment: 'watchlist_available', href: '/lists/watchlist?titleId=a', payload: { titleId: 'b' } }),
    ).toBe('/lists/watchlist?titleId=a');
    expect(resolveAlertHref({ segment: 'shopping', href: '/meals/shopping', payload: {} })).toBe('/meals/shopping');
    expect(resolveAlertHref({ segment: 'calendar', href: '/calendar', payload: null })).toBe('/calendar');
  });
});
