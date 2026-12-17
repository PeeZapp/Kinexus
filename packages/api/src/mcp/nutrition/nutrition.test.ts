import { describe, expect, it } from 'vitest';

import { assertRegistryAnnotations, MCP_TOOL_REGISTRY } from '../registry.js';
import type { McpCaller } from '../context.js';
import { NUTRITION_MCP_TOOLS } from './tools.js';
import { commitNutritionPreview, previewLogFood, previewUpdateFoodLogEntry } from './writes.js';

type Row = Record<string, unknown>;

function previewStore() {
  const store = new Map<string, Row>();
  return {
    store,
    from(table: string) {
      if (table !== 'mcp_previews') throw new Error(table);
      return {
        insert(row: Row) {
          store.set(String(row.id), { ...row, committed_at: null });
          return { error: null };
        },
        select() {
          return {
            eq(field: string, value: string) {
              return {
                eq(field2: string, value2: string) {
                  return {
                    async maybeSingle() {
                      for (const row of store.values()) {
                        if (row[field] === value && row[field2] === value2) return { data: row, error: null };
                      }
                      return { data: null, error: null };
                    },
                  };
                },
                async maybeSingle() {
                  for (const row of store.values()) {
                    if (row[field] === value) return { data: row, error: null };
                  }
                  return { data: null, error: null };
                },
              };
            },
          };
        },
        update(patch: Row) {
          return {
            eq(field: string, value: string) {
              return {
                eq(field2: string, value2: string) {
                  return {
                    is(_col: string, _val: null) {
                      return {
                        select() {
                          return {
                            async maybeSingle() {
                              for (const [id, row] of store) {
                                if (row[field] === value && row[field2] === value2 && row.committed_at == null) {
                                  const next = { ...row, ...patch };
                                  store.set(id, next);
                                  return { data: next, error: null };
                                }
                              }
                              return { data: null, error: null };
                            },
                          };
                        },
                      };
                    },
                  };
                },
              };
            },
          };
        },
      };
    },
  };
}

function nutritionClient(opts: {
  userId: string;
  householdId: string;
  personId: string;
  entries?: Row[];
}) {
  const entries = [...(opts.entries ?? [])];
  const previews = previewStore();
  let idSeq = 1;

  return {
    from(table: string) {
      if (table === 'mcp_previews') return previews.from(table);
      if (table === 'mcp_audit_log') {
        return { async insert() { return { error: null }; } };
      }
      if (table === 'household_members') {
        return {
          select() {
            return {
              eq(_f: string, userId: string) {
                return {
                  order() {
                    return {
                      limit() {
                        return {
                          async maybeSingle() {
                            if (userId !== opts.userId) return { data: null, error: null };
                            return {
                              data: { role: 'owner', household_id: opts.householdId },
                              error: null,
                            };
                          },
                        };
                      },
                    };
                  },
                };
              },
            };
          },
        };
      }
      if (table === 'household_people') {
        return {
          select() {
            return {
              eq() {
                return {
                  eq() {
                    return {
                      async maybeSingle() {
                        return { data: { id: opts.personId }, error: null };
                      },
                    };
                  },
                };
              },
            };
          },
        };
      }
      if (table === 'food_log_entries') {
        return {
          select(_cols?: string) {
            const state = { rows: [...entries] };
            const api = {
              eq(f: string, v: unknown) {
                state.rows = state.rows.filter((row) => row[f] === v);
                return api;
              },
              order() {
                return api;
              },
              async maybeSingle() {
                return { data: state.rows[0] ?? null, error: null };
              },
              then(resolve: (v: { data: Row[]; error: null }) => unknown) {
                return Promise.resolve({ data: state.rows, error: null }).then(resolve);
              },
            };
            return api;
          },
          insert(row: Row) {
            const saved = { id: `entry-${idSeq++}`, ...row };
            entries.push(saved);
            return {
              select() {
                return {
                  async single() {
                    return { data: saved, error: null };
                  },
                };
              },
            };
          },
          update(patch: Row) {
            const run = (filters: [string, unknown][] = []) => ({
              eq(f: string, v: unknown) {
                return run([...filters, [f, v]]);
              },
              select() {
                return {
                  async maybeSingle() {
                    const match = entries.find((row) => filters.every(([f, v]) => row[f] === v));
                    if (!match) return { data: null, error: null };
                    Object.assign(match, patch);
                    return { data: match, error: null };
                  },
                };
              },
            });
            return run();
          },
        };
      }
      throw new Error(`unexpected table ${table}`);
    },
    _entries: entries,
  };
}

function callerFor(client: ReturnType<typeof nutritionClient>): McpCaller {
  return {
    userId: 'user-a',
    accessToken: 'tok',
    client: client as never,
    clientId: 'client-1',
    clientName: 'test',
    platform: 'other',
    connectionId: 'conn-1',
    scopes: ['nutrition:read', 'nutrition:write'],
  };
}

describe('nutrition MCP', () => {
  it('registers nutrition tools', () => {
    expect(() => assertRegistryAnnotations(MCP_TOOL_REGISTRY)).not.toThrow();
    expect(NUTRITION_MCP_TOOLS.map((t) => t.name)).toEqual(
      expect.arrayContaining([
        'get_nutrition_goals',
        'get_food_log',
        'preview_log_food',
        'preview_update_food_log_entry',
      ]),
    );
  });

  it('logs then updates a food entry via preview→commit', async () => {
    const client = nutritionClient({
      userId: 'user-a',
      householdId: 'hh-a',
      personId: 'person-a',
      entries: [
        {
          id: 'food-1',
          household_id: 'hh-a',
          person_id: 'person-a',
          logged_on: '2026-11-10',
          name: 'Shared pasta',
          calories: 500,
          protein: 20,
          carbs: 60,
          fat: 15,
          note: null,
          slot_key: null,
          source: 'mcp',
        },
      ],
    });
    const caller = callerFor(client);

    const log = await previewLogFood(caller, {
      name: 'Toast',
      calories: 200,
      protein: 8,
      carbs: 30,
      fat: 5,
      date: '2026-11-10',
    });
    expect(log.kind).toBe('preview');
    if (log.kind !== 'preview') return;
    const logged = await commitNutritionPreview(caller, { previewId: log.previewId });
    expect(logged.ok).toBe(true);
    expect(client._entries.some((e) => e.name === 'Toast')).toBe(true);

    const update = await previewUpdateFoodLogEntry(caller, {
      entryId: 'food-1',
      calories: 650,
      protein: 28,
      name: 'Shared pasta (half)',
    });
    expect(update.kind).toBe('preview');
    if (update.kind !== 'preview') return;
    const updated = await commitNutritionPreview(caller, { previewId: update.previewId });
    expect(updated.ok).toBe(true);
    expect(updated.result).toMatchObject({
      entryId: 'food-1',
      name: 'Shared pasta (half)',
      calories: 650,
      protein: 28,
    });
    expect(client._entries.find((e) => e.id === 'food-1')).toMatchObject({
      name: 'Shared pasta (half)',
      calories: 650,
      protein: 28,
      carbs: 60,
      fat: 15,
    });
  });

  it('blocks update with no fields or foreign entry', async () => {
    const client = nutritionClient({
      userId: 'user-a',
      householdId: 'hh-a',
      personId: 'person-a',
      entries: [
        {
          id: 'food-1',
          household_id: 'hh-a',
          person_id: 'person-b',
          logged_on: '2026-11-10',
          name: 'Other person',
          calories: 100,
          protein: 1,
          carbs: 1,
          fat: 1,
          note: null,
          slot_key: null,
        },
      ],
    });
    const caller = callerFor(client);
    await expect(previewUpdateFoodLogEntry(caller, { entryId: 'food-1' })).resolves.toMatchObject({
      kind: 'blocked',
    });
    await expect(previewUpdateFoodLogEntry(caller, { entryId: 'missing', calories: 10 })).resolves.toMatchObject({
      kind: 'blocked',
    });
  });
});
