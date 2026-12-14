import AsyncStorage from '@react-native-async-storage/async-storage';

import type { AiChatNudgeSection } from '@/src/features/connectors/ai-chat-nudge';

export type AiKeyNudgeSection = AiChatNudgeSection;

export const AI_KEY_TIPS_DISMISSED_QUERY_KEY = ['ai-key-tips-dismissed'] as const;

function tipsDismissedKey(userId: string): string {
  return `ai-key:tips-dismissed:${userId}`;
}

export async function loadAiKeyTipsDismissed(userId: string): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(tipsDismissedKey(userId));
    return raw === '1';
  } catch {
    return false;
  }
}

export async function setAiKeyTipsDismissed(userId: string, dismissed: boolean): Promise<void> {
  await AsyncStorage.setItem(tipsDismissedKey(userId), dismissed ? '1' : '0');
}

/** Short line for in-app AI that needs a household API key. */
export function aiKeyNudgeCopy(section: AiKeyNudgeSection, canManage: boolean): string {
  const action = canManage ? 'Add your AI key' : 'Ask an admin to add an AI key';
  switch (section) {
    case 'today':
      return `${action} for fuller in-app help — news catchup and more.`;
    case 'calendar':
      return `${action} so in-app AI can work at full strength.`;
    case 'meals':
      return `${action} to generate plans, import recipes, and read dish photos.`;
    case 'lists':
      return `${action} so in-app AI can help with imports and suggestions.`;
    case 'finances':
      return `${action} to parse receipts and import transactions in app.`;
    case 'nutrition':
      return `${action} to estimate meals from text or photos without limits.`;
    case 'train':
      return `${action} to generate training weeks and workouts in app.`;
  }
}

export const AI_KEY_CAPABILITY_BULLETS: readonly string[] = [
  'Generate meal plans and training weeks in the app',
  'Import recipes, lists, and budget transactions with AI',
  'Log food from a photo or short description',
  'News catchup and other in-app AI helpers',
  'Uses your household key instead of shared platform credits',
];
