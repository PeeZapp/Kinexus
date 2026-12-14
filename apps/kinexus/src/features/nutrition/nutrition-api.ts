import type { BarcodeFoodProduct } from '@kinexus/domain';
import { Platform } from 'react-native';

import type { AiCallResult } from '@/src/lib/meals-api';
import { supabase } from '@/src/lib/supabase';

export type FoodEstimate = {
  name: string;
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  note?: string;
};

function configuredUrl(): string {
  return process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '') ?? '';
}

function apiConfigured(): boolean {
  if (configuredUrl()) return true;
  return Platform.OS === 'web';
}

async function authHeader(): Promise<Record<string, string>> {
  if (!supabase) throw new Error('Sign in required');
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Sign in required');
  return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
}

async function postAi<T>(body: Record<string, unknown>): Promise<T> {
  if (!apiConfigured()) {
    throw new Error('API is not configured. Set EXPO_PUBLIC_API_URL and run the API server.');
  }
  const res = await fetch(`${configuredUrl()}/ai`, {
    method: 'POST',
    headers: await authHeader(),
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data;
}

export async function logFoodFromText(
  text: string,
  householdId: string,
): Promise<AiCallResult<FoodEstimate>> {
  const data = await postAi<{ food: FoodEstimate; resultsMayVary?: boolean }>({
    task: 'log_food_from_text',
    content: text,
    householdId,
  });
  return { value: data.food, resultsMayVary: data.resultsMayVary };
}

export async function logFoodFromPhoto(
  imageUrl: string,
  householdId: string,
  hint?: string,
): Promise<AiCallResult<FoodEstimate>> {
  const data = await postAi<{ food: FoodEstimate; resultsMayVary?: boolean }>({
    task: 'log_food_from_photo',
    imageUrl,
    content: hint,
    householdId,
  });
  return { value: data.food, resultsMayVary: data.resultsMayVary };
}

export async function lookupBarcodeFood(barcode: string): Promise<BarcodeFoodProduct> {
  if (!apiConfigured()) {
    throw new Error('API is not configured. Set EXPO_PUBLIC_API_URL and run the API server.');
  }
  const res = await fetch(`${configuredUrl()}/nutrition/barcode`, {
    method: 'POST',
    headers: await authHeader(),
    body: JSON.stringify({ barcode }),
  });
  const data = (await res.json().catch(() => ({}))) as { product?: BarcodeFoodProduct; error?: string };
  if (!res.ok) throw new Error(data.error ?? `Lookup failed (${res.status})`);
  if (!data.product) throw new Error('No product returned');
  return data.product;
}
