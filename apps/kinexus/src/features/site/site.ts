/** Public-site constants shared by the marketing, support, and legal pages. */
export const SITE_URL = 'https://kinexus-green.vercel.app';
export const CONTACT_EMAIL = 'pzappft@gmail.com';
export const CONTACT_MAILTO = `mailto:${CONTACT_EMAIL}`;

export type SiteHref = '/' | '/support' | '/privacy' | '/terms' | '/data-deletion' | '/sign-in';

export const SITE_NAV: readonly { label: string; href: SiteHref }[] = [
  { label: 'Support', href: '/support' },
  { label: 'Privacy', href: '/privacy' },
];

export const FOOTER_LINKS: readonly { label: string; href: SiteHref }[] = [
  { label: 'Home', href: '/' },
  { label: 'Support', href: '/support' },
  { label: 'Privacy Policy', href: '/privacy' },
  { label: 'Terms of Service', href: '/terms' },
  { label: 'Data deletion', href: '/data-deletion' },
];
