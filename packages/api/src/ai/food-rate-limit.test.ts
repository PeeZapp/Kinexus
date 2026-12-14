import { beforeEach, describe, expect, it, vi } from 'vitest';

const { fromMock, createServiceClient, isServiceRoleConfigured } = vi.hoisted(() => {
  const fromMock = vi.fn();
  return {
    fromMock,
    createServiceClient: vi.fn(() => ({ from: fromMock })),
    isServiceRoleConfigured: vi.fn(() => true),
  };
});

vi.mock('../supabase-admin.js', () => ({
  createServiceClient,
  isServiceRoleConfigured,
}));

describe('assertFoodAiPlatformQuota', () => {
  beforeEach(() => {
    fromMock.mockReset();
    isServiceRoleConfigured.mockReturnValue(true);
  });

  it('allows when under the daily limit', async () => {
    fromMock.mockReturnValue({
      select: () => ({
        eq: () => ({
          eq: () => ({
            eq: () => ({
              in: () => ({
                gte: () => Promise.resolve({ count: 5, error: null }),
              }),
            }),
          }),
        }),
      }),
    });
    const { assertFoodAiPlatformQuota } = await import('./food-rate-limit.js');
    await expect(assertFoodAiPlatformQuota('h1')).resolves.toBeUndefined();
  });

  it('rejects at the daily limit', async () => {
    fromMock.mockReturnValue({
      select: () => ({
        eq: () => ({
          eq: () => ({
            eq: () => ({
              in: () => ({
                gte: () => Promise.resolve({ count: 10, error: null }),
              }),
            }),
          }),
        }),
      }),
    });
    const { assertFoodAiPlatformQuota, FOOD_AI_PLATFORM_DAILY_LIMIT } = await import('./food-rate-limit.js');
    await expect(assertFoodAiPlatformQuota('h1')).rejects.toMatchObject({
      code: 'rate_limited',
      message: expect.stringContaining('catalog'),
    });
    expect(FOOD_AI_PLATFORM_DAILY_LIMIT).toBe(10);
  });
});
