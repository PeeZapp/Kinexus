import { LegalPage } from '@/src/features/legal/LegalPage';

import { CONTACT_EMAIL as CONTACT, SITE_URL as SITE } from '@/src/features/site/site';

export default function DataDeletionScreen() {
  return (
    <LegalPage
      title="Data deletion"
      updated="8 December 2026"
      otherHref="/privacy"
      otherLabel="Privacy Policy"
      sections={[
        {
          title: 'Request deletion',
          paragraphs: [
            `You can delete your Kinexus account and the personal data we hold for it. This page explains how (${SITE}).`,
            'In the app: sign in → Settings → Household → Delete my account (shown when you are the only owner of that household). This removes your sign-in and deletes any household you solely own. It cannot be undone.',
            `By email: write to ${CONTACT} from the address on your account and ask us to delete your account and data. We will confirm identity, then delete or anonymise personal data we control, except where we must retain it for legal, security, or abuse-prevention reasons.`,
          ],
        },
        {
          title: 'What we delete',
          paragraphs: [
            'Account and profile details (email, display name, username, avatar choice).',
            'Household content you solely own (for example meal plans, recipes, lists, training data, finance entries stored in that household).',
            'Optional connection data: Google Calendar tokens, bank-feed tokens and unsorted bank transactions, and linked profile-photo sources.',
            'Shared household data owned by others is not removed by deleting your membership alone. Leave or ask an owner/admin to remove you first if you only need to exit a shared household.',
          ],
        },
        {
          title: 'Disconnect without deleting your account',
          paragraphs: [
            'Google Calendar: Settings → Connections → disconnect. We delete stored calendar tokens for that connection.',
            'Bank feed: Finances → Budget → Bank feed → Disconnect. We delete stored tokens, the account list, and unsorted transactions.',
            'Profile photo from Google or Facebook: Settings → Profile → choose a preset avatar. Switching away clears the provider photo source; we do not keep provider access tokens for photos.',
          ],
        },
        {
          title: 'Timing',
          paragraphs: [
            'In-app account deletion takes effect immediately after you confirm.',
            'Email requests are handled as soon as we can verify the request, typically within 30 days.',
          ],
        },
        {
          title: 'Contact',
          paragraphs: [`Questions about deletion: ${CONTACT}.`],
        },
      ]}
    />
  );
}
