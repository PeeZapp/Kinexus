/** In-app confirm bridge. UI lives in ConfirmHost (AppModal). */

export type ConfirmTone = 'default' | 'danger' | 'cancel';

export type ConfirmButton = {
  key: string;
  label: string;
  detail?: string;
  tone?: ConfirmTone;
};

export type ConfirmRequest = {
  id: number;
  title: string;
  message?: string;
  buttons: ConfirmButton[];
};

type Pending = ConfirmRequest & {
  resolve: (key: string | null) => void;
};

let nextId = 1;
let active: Pending | null = null;
const queue: Pending[] = [];
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

function pump() {
  if (active || queue.length === 0) {
    notify();
    return;
  }
  active = queue.shift() ?? null;
  notify();
}

function present(input: Omit<ConfirmRequest, 'id'>): Promise<string | null> {
  return new Promise((resolve) => {
    queue.push({ ...input, id: nextId++, resolve });
    pump();
  });
}

export function subscribeConfirm(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getActiveConfirm(): ConfirmRequest | null {
  if (!active) return null;
  const { resolve: _resolve, ...request } = active;
  return request;
}

export function settleConfirm(key: string | null) {
  if (!active) return;
  const pending = active;
  active = null;
  pending.resolve(key);
  pump();
}

function isDestructiveTitle(title: string): boolean {
  return /^(remove|delete|clear|block|disconnect|discard|leave|cancel)\b/i.test(title.trim());
}

function inferConfirmLabel(title: string): string {
  const match = title.trim().match(/^(remove|delete|clear|block|disconnect|discard|leave|cancel)\b/i);
  if (!match) return 'Confirm';
  const word = match[1]!;
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

/** Yes/no gate used across destructive and discard flows. */
export async function confirmAction(title: string, message?: string): Promise<boolean> {
  const destructive = isDestructiveTitle(title);
  const key = await present({
    title,
    message,
    buttons: [
      { key: 'confirm', label: inferConfirmLabel(title), tone: destructive ? 'danger' : 'default' },
      { key: 'cancel', label: 'Cancel', tone: 'cancel' },
    ],
  });
  return key === 'confirm';
}

/** Mark-as-read gate: keep on the current list, or remove it after marking finished. */
export async function chooseKeepOrRemoveFromList(listName: string): Promise<'keep' | 'remove' | 'cancel'> {
  const key = await present({
    title: 'Mark as already read?',
    message: `Do you want to remove this from ${listName}?`,
    buttons: [
      {
        key: 'remove',
        label: 'Remove from list',
        detail: `Take it off ${listName}`,
        tone: 'danger',
      },
      {
        key: 'keep',
        label: 'Keep on list',
        detail: `Stay on ${listName}`,
      },
      { key: 'cancel', label: 'Cancel', tone: 'cancel' },
    ],
  });
  if (key === 'keep' || key === 'remove') return key;
  return 'cancel';
}

/** Resume gate used before starting another live session. */
export async function chooseResumeOrStartNew(): Promise<'resume' | 'start' | 'cancel'> {
  const key = await present({
    title: 'Workout in progress',
    message: 'You already have a live session open.',
    buttons: [
      { key: 'resume', label: 'Resume', detail: 'Continue where you left off' },
      { key: 'start', label: 'Start new', detail: 'Leave the current session' },
      { key: 'cancel', label: 'Cancel', tone: 'cancel' },
    ],
  });
  if (key === 'resume' || key === 'start') return key;
  return 'cancel';
}
