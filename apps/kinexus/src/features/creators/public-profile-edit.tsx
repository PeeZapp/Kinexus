import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import type { PublicProfileLink } from '@kinexus/domain';

import {
  fetchOwnProfileMeta,
  saveOwnProfileMeta,
} from '@/src/features/creators/creators-api';
import { Btn, ErrorText, Field, SettingsLockedRow } from '@/src/features/household/ui';
import { Sheet } from '@/src/features/meals/meals-kit';
import { colors } from '@/src/features/shell/theme';

export const BIO_MAX = 280;
export const LINKS_MAX = 5;

export type PublicMeta = {
  bio: string;
  links: PublicProfileLink[];
  isHidden: boolean;
};

export function emptyLink(): PublicProfileLink {
  return { url: '', label: '' };
}

export function cleanLinks(links: PublicProfileLink[]): PublicProfileLink[] {
  const cleaned = links
    .map((link) => ({
      url: link.url.trim(),
      label: link.label?.trim() || undefined,
    }))
    .filter((link) => link.url);
  for (const link of cleaned) {
    if (!link.url.toLowerCase().startsWith('https://')) {
      throw new Error('Links must use https://');
    }
  }
  if (cleaned.length > LINKS_MAX) throw new Error('At most 5 links');
  return cleaned;
}

export function linksSummary(links: PublicProfileLink[]): string {
  const urls = links.map((l) => l.url.trim()).filter(Boolean);
  if (urls.length === 0) return '';
  if (urls.length === 1) return urls[0]!;
  return `${urls.length} links`;
}

export function metaFromSaved(saved: {
  bio: string | null;
  links: PublicProfileLink[];
  isHidden: boolean;
}): PublicMeta {
  return {
    bio: saved.bio ?? '',
    links:
      saved.links.length > 0
        ? saved.links.map((l) => ({ url: l.url, label: l.label ?? '' }))
        : [emptyLink()],
    isHidden: saved.isHidden,
  };
}

export function usePublicProfileMeta() {
  const [meta, setMeta] = useState<PublicMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const next = await fetchOwnProfileMeta();
      setMeta(metaFromSaved(next));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load public profile');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { meta, setMeta, loading, error, setError, reload };
}

export function BioEditSheet({
  visible,
  meta,
  onClose,
  onSaved,
}: {
  visible: boolean;
  meta: PublicMeta;
  onClose: () => void;
  onSaved: (next: PublicMeta) => void;
}) {
  const [draft, setDraft] = useState(meta.bio);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setDraft(meta.bio);
    setError(null);
  }, [visible, meta.bio]);

  const dirty = draft.trim() !== meta.bio.trim();

  async function onSave() {
    if (!dirty) {
      onClose();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const cleaned = cleanLinks(meta.links);
      const saved = await saveOwnProfileMeta({
        bio: draft.trim() || null,
        links: cleaned,
        isHidden: meta.isHidden,
      });
      onSaved(metaFromSaved(saved));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save bio');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet visible={visible} title="Bio" onClose={onClose}>
      <View style={styles.sheetStack}>
        <Field
          label={`Bio (${draft.length}/${BIO_MAX})`}
          value={draft}
          onChangeText={(value) => setDraft(value.slice(0, BIO_MAX))}
          placeholder="A short bio"
          multiline
          editable={!busy}
        />
        <Btn label="Save" onPress={() => void onSave()} busy={busy} disabled={!dirty} />
        <ErrorText message={error} />
      </View>
    </Sheet>
  );
}

export function LinksEditSheet({
  visible,
  meta,
  onClose,
  onSaved,
}: {
  visible: boolean;
  meta: PublicMeta;
  onClose: () => void;
  onSaved: (next: PublicMeta) => void;
}) {
  const [links, setLinks] = useState<PublicProfileLink[]>(meta.links);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setLinks(
      meta.links.length > 0 ? meta.links.map((l) => ({ url: l.url, label: l.label ?? '' })) : [emptyLink()],
    );
    setError(null);
  }, [visible, meta.links]);

  async function onSave() {
    setBusy(true);
    setError(null);
    try {
      const cleaned = cleanLinks(links);
      const saved = await saveOwnProfileMeta({
        bio: meta.bio.trim() || null,
        links: cleaned,
        isHidden: meta.isHidden,
      });
      onSaved(metaFromSaved(saved));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save links');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet visible={visible} title="Links" onClose={onClose}>
      <View style={styles.sheetStack}>
        {links.map((link, index) => (
          <View key={`link-${index}`} style={styles.linkBlock}>
            <Field
              label="URL"
              value={link.url}
              onChangeText={(url) =>
                setLinks((current) => current.map((row, i) => (i === index ? { ...row, url } : row)))
              }
              placeholder="https://"
              autoCapitalize="none"
              autoCorrect={false}
              editable={!busy}
            />
            <Field
              label="Label"
              value={link.label ?? ''}
              onChangeText={(label) =>
                setLinks((current) => current.map((row, i) => (i === index ? { ...row, label } : row)))
              }
              placeholder="Optional"
              editable={!busy}
            />
            {links.length > 1 ? (
              <Btn
                label="Remove"
                variant="ghost"
                onPress={() => setLinks((current) => current.filter((_, i) => i !== index))}
                disabled={busy}
              />
            ) : null}
          </View>
        ))}
        {links.length < LINKS_MAX ? (
          <Btn
            label="Add link"
            variant="ghost"
            onPress={() => setLinks((current) => [...current, emptyLink()])}
            disabled={busy}
          />
        ) : null}
        <Btn label="Save" onPress={() => void onSave()} busy={busy} />
        <ErrorText message={error} />
      </View>
    </Sheet>
  );
}

export async function toggleOwnProfileHidden(
  meta: PublicMeta,
  next: boolean,
): Promise<PublicMeta> {
  const cleaned = cleanLinks(meta.links);
  const saved = await saveOwnProfileMeta({
    bio: meta.bio.trim() || null,
    links: cleaned,
    isHidden: next,
  });
  return metaFromSaved(saved);
}

/** Settings-style locked rows + hide switch for bio/links. */
export function PublicProfileLockedSection() {
  const { meta, setMeta, loading, error, setError } = usePublicProfileMeta();
  const [bioOpen, setBioOpen] = useState(false);
  const [linksOpen, setLinksOpen] = useState(false);
  const [toggleBusy, setToggleBusy] = useState(false);

  async function onToggleHidden(next: boolean) {
    if (!meta || toggleBusy) return;
    const previous = meta.isHidden;
    setMeta({ ...meta, isHidden: next });
    setToggleBusy(true);
    setError(null);
    try {
      setMeta(await toggleOwnProfileHidden(meta, next));
    } catch (err) {
      setMeta({ ...meta, isHidden: previous });
      setError(err instanceof Error ? err.message : 'Could not update visibility');
    } finally {
      setToggleBusy(false);
    }
  }

  if (loading || !meta) {
    return (
      <View style={styles.stack}>
        <ActivityIndicator color={colors.accent} />
        <ErrorText message={error} />
      </View>
    );
  }

  return (
    <View style={styles.stack}>
      <SettingsLockedRow
        label="Bio"
        value={meta.bio}
        placeholder="Add bio"
        onPress={() => setBioOpen(true)}
      />
      <SettingsLockedRow
        label="Links"
        value={linksSummary(meta.links)}
        placeholder="Add links"
        onPress={() => setLinksOpen(true)}
      />
      <View style={styles.switchRow}>
        <Text style={styles.switchLabel}>Hide my public profile</Text>
        <Switch
          value={meta.isHidden}
          onValueChange={(value) => void onToggleHidden(value)}
          disabled={toggleBusy}
          trackColor={{ false: colors.border, true: colors.accentMuted }}
          thumbColor={meta.isHidden ? colors.accent : colors.textMuted}
        />
      </View>
      <ErrorText message={error} />
      <BioEditSheet
        visible={bioOpen}
        meta={meta}
        onClose={() => setBioOpen(false)}
        onSaved={setMeta}
      />
      <LinksEditSheet
        visible={linksOpen}
        meta={meta}
        onClose={() => setLinksOpen(false)}
        onSaved={setMeta}
      />
    </View>
  );
}

/** Sheet used while viewing your own public profile. */
export function OwnPublicProfileEditSheet({
  visible,
  onClose,
  onChanged,
  onOpenAccountSettings,
}: {
  visible: boolean;
  onClose: () => void;
  onChanged: () => void;
  onOpenAccountSettings: () => void;
}) {
  const { meta, setMeta, loading, error, setError, reload } = usePublicProfileMeta();
  const [bioOpen, setBioOpen] = useState(false);
  const [linksOpen, setLinksOpen] = useState(false);
  const [toggleBusy, setToggleBusy] = useState(false);

  useEffect(() => {
    if (visible) void reload();
  }, [visible, reload]);

  async function onToggleHidden(next: boolean) {
    if (!meta || toggleBusy) return;
    const previous = meta.isHidden;
    setMeta({ ...meta, isHidden: next });
    setToggleBusy(true);
    setError(null);
    try {
      setMeta(await toggleOwnProfileHidden(meta, next));
      onChanged();
    } catch (err) {
      setMeta({ ...meta, isHidden: previous });
      setError(err instanceof Error ? err.message : 'Could not update visibility');
    } finally {
      setToggleBusy(false);
    }
  }

  return (
    <>
      <Sheet visible={visible && !bioOpen && !linksOpen} title="Edit profile" onClose={onClose}>
        <View style={styles.sheetStack}>
          {loading || !meta ? (
            <ActivityIndicator color={colors.accent} />
          ) : (
            <>
              <Pressable
                onPress={() => setBioOpen(true)}
                accessibilityRole="button"
                style={styles.editRow}>
                <Text style={styles.editLabel}>Bio</Text>
                <Text style={[styles.editValue, !meta.bio.trim() && styles.editPlaceholder]} numberOfLines={2}>
                  {meta.bio.trim() || 'Add bio'}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setLinksOpen(true)}
                accessibilityRole="button"
                style={styles.editRow}>
                <Text style={styles.editLabel}>Links</Text>
                <Text
                  style={[styles.editValue, !linksSummary(meta.links) && styles.editPlaceholder]}
                  numberOfLines={1}>
                  {linksSummary(meta.links) || 'Add links'}
                </Text>
              </Pressable>
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Hide my public profile</Text>
                <Switch
                  value={meta.isHidden}
                  onValueChange={(value) => void onToggleHidden(value)}
                  disabled={toggleBusy}
                  trackColor={{ false: colors.border, true: colors.accentMuted }}
                  thumbColor={meta.isHidden ? colors.accent : colors.textMuted}
                />
              </View>
              <Btn
                label="Username & photo"
                variant="secondary"
                onPress={() => {
                  onClose();
                  onOpenAccountSettings();
                }}
              />
            </>
          )}
          <ErrorText message={error} />
        </View>
      </Sheet>
      {meta ? (
        <>
          <BioEditSheet
            visible={bioOpen}
            meta={meta}
            onClose={() => setBioOpen(false)}
            onSaved={(next) => {
              setMeta(next);
              onChanged();
            }}
          />
          <LinksEditSheet
            visible={linksOpen}
            meta={meta}
            onClose={() => setLinksOpen(false)}
            onSaved={(next) => {
              setMeta(next);
              onChanged();
            }}
          />
        </>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
  sheetStack: { gap: 12, paddingBottom: 12 },
  linkBlock: { gap: 8 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 4,
  },
  switchLabel: { flex: 1, color: colors.text, fontSize: 15, fontWeight: '600' },
  editRow: { gap: 4, paddingVertical: 8 },
  editLabel: { color: colors.textMuted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  editValue: { color: colors.text, fontSize: 15, lineHeight: 20 },
  editPlaceholder: { color: colors.textMuted },
});
