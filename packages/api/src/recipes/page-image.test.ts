import { describe, expect, it } from 'vitest';

import { absoluteHttpImage, canonicalizeRecipeImageUrl, imageUrlFromRecipeHtml } from './page-image.js';

const page = 'https://example.com/recipes/pie';

describe('imageUrlFromRecipeHtml', () => {
  it('prefers the schema.org recipe image over the social preview', () => {
    const html = `
      <html>
        <meta property="og:image" content="https://cdn.example/logo.png" />
        <script type="application/ld+json">
          { "@type": "Recipe", "name": "Pie", "image": ["https://cdn.example/pie.jpg"] }
        </script>
      </html>
    `;
    expect(imageUrlFromRecipeHtml(html, page)).toBe('https://cdn.example/pie.jpg');
  });

  it('uses the social preview when the page has no recipe image', () => {
    const html = `<meta property="og:image" content="/photos/stew.jpg?w=1200" />`;
    expect(imageUrlFromRecipeHtml(html, page)).toBe('https://example.com/photos/stew.jpg?w=1200');
  });

  it('reads an image nested in @graph', () => {
    const html = `
      <script type="application/ld+json">
        { "@graph": [{ "@type": "Recipe", "image": { "url": "https://cdn.example/graph.webp" } }] }
      </script>
    `;
    expect(imageUrlFromRecipeHtml(html, page)).toBe('https://cdn.example/graph.webp');
  });
});

describe('absoluteHttpImage', () => {
  it('drops data urls and svg files', () => {
    expect(absoluteHttpImage('data:image/png;base64,abc', page)).toBeUndefined();
    expect(absoluteHttpImage('https://cdn.example/icon.svg', page)).toBeUndefined();
  });

  it('skips a site logo when that is the only image', () => {
    const html = `<meta property="og:image" content="https://en.wikibooks.org/static/images/project-logos/enwikibooks.png" />`;
    expect(imageUrlFromRecipeHtml(html, page)).toBeUndefined();
  });

  it('rewrites Wikimedia thumbs onto the upload host', () => {
    const thumb =
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/36/Chimichurri3.jpg/1280px-Chimichurri3.jpg?utm_source=x';
    expect(absoluteHttpImage(thumb, page)).toBe(
      'https://upload.wikimedia.org/wikipedia/commons/thumb/3/36/Chimichurri3.jpg/1280px-Chimichurri3.jpg',
    );
  });
});

describe('canonicalizeRecipeImageUrl', () => {
  it('leaves non-Wikimedia URLs alone', () => {
    expect(canonicalizeRecipeImageUrl('https://cdn.example/pie.jpg')).toBe('https://cdn.example/pie.jpg');
  });

  it('adds a card-sized thumb for bare Wikimedia originals', () => {
    expect(
      canonicalizeRecipeImageUrl('https://upload.wikimedia.org/wikipedia/commons/d/de/Bowl.jpg'),
    ).toBe('https://upload.wikimedia.org/wikipedia/commons/thumb/d/de/Bowl.jpg/1280px-Bowl.jpg');
  });

  it('caps oversized Wikimedia thumbs at 1280px', () => {
    expect(
      canonicalizeRecipeImageUrl(
        'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/8f/Lomo.jpg/3840px-Lomo.jpg',
      ),
    ).toBe('https://upload.wikimedia.org/wikipedia/commons/thumb/8/8f/Lomo.jpg/1280px-Lomo.jpg');
  });
});
