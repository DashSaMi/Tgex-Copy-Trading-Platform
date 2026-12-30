import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PUBLIC_PAGES,
  DEFAULT_BLOG_SEO_PAGES,
  DEFAULT_NON_INDEX_PAGES,
  resolveLocalizedSeo,
  buildLocalizedSeoPath,
  buildLocalizedSeoUrl,
  buildHreflangAlternates,
  isIndexableSeoEntry,
  generateLocalizedSitemapXml,
  findSeoEntry,
  isPrivateRouteKey,
  createPrivateSeoFallback,
  collectRobotsDisallowPaths,
  sanitizeCanonicalPath,
  type SeoPageEntry
} from './seoCore';

const BASE = 'https://tgex.online';

test('SEO defaults: every public and blog page has natural Persian and English metadata', () => {
  assert.ok(DEFAULT_PUBLIC_PAGES.length >= 10);
  assert.ok(DEFAULT_BLOG_SEO_PAGES.length >= 3);
  for (const page of [...DEFAULT_PUBLIC_PAGES, ...DEFAULT_BLOG_SEO_PAGES]) {
    assert.ok(page.title.trim(), `${page.id} title`);
    assert.ok(page.description.trim(), `${page.id} description`);
    assert.ok(page.keywords.trim(), `${page.id} keywords`);
    assert.ok((page.titleEn || '').trim(), `${page.id} titleEn`);
    assert.ok((page.descriptionEn || '').trim(), `${page.id} descriptionEn`);
    assert.ok((page.keywordsEn || '').trim(), `${page.id} keywordsEn`);
    assert.match(page.titleEn || '', /[A-Za-z]/, `${page.id} English title`);
    assert.match(page.descriptionEn || '', /[A-Za-z]/, `${page.id} English description`);
    assert.ok((page.ogTitleEn || '').trim(), `${page.id} ogTitleEn`);
    assert.ok((page.ogDescriptionEn || '').trim(), `${page.id} ogDescriptionEn`);
    assert.ok((page.twitterTitleEn || '').trim(), `${page.id} twitterTitleEn`);
    assert.ok((page.twitterDescriptionEn || '').trim(), `${page.id} twitterDescriptionEn`);
    assert.equal(isIndexableSeoEntry(page), true, `${page.id} indexable`);
  }
  const paths = DEFAULT_PUBLIC_PAGES.map((p) => p.path);
  assert.equal(new Set(paths).size, paths.length);
});

test('localized SEO resolution uses language-specific fields with graceful fallback', () => {
  const home = DEFAULT_PUBLIC_PAGES.find((p) => p.routeKey === 'home')!;
  const fa = resolveLocalizedSeo(home, 'fa');
  const en = resolveLocalizedSeo(home, 'en');
  assert.equal(fa.language, 'fa');
  assert.equal(fa.dir, 'rtl');
  assert.equal(fa.locale, 'fa_IR');
  assert.equal(fa.inLanguage, 'fa-IR');
  assert.equal(fa.title, home.title);
  assert.equal(en.language, 'en');
  assert.equal(en.dir, 'ltr');
  assert.equal(en.locale, 'en_US');
  assert.equal(en.inLanguage, 'en-US');
  assert.equal(en.title, home.titleEn);
  assert.equal(en.description, home.descriptionEn);
  assert.equal(en.keywords, home.keywordsEn);
  assert.equal(en.ogTitle, home.ogTitleEn);
  assert.equal(en.twitterTitle, home.twitterTitleEn);

  const partial = { ...home, titleEn: '', descriptionEn: '', keywordsEn: '' };
  assert.equal(resolveLocalizedSeo(partial, 'en').title, home.title);
  assert.equal(resolveLocalizedSeo(partial, 'en').description, home.description);
});

test('localized SEO URLs and hreflang alternates are consistent', () => {
  assert.equal(buildLocalizedSeoPath('/', 'fa'), '/?lang=fa');
  assert.equal(buildLocalizedSeoPath('/about', 'en'), '/about?lang=en');
  assert.equal(buildLocalizedSeoUrl('https://tgex.online/', '/about', 'en'), 'https://tgex.online/about?lang=en');
  assert.equal(buildLocalizedSeoUrl(BASE, '/', 'fa'), 'https://tgex.online/?lang=fa');

  const alternates = buildHreflangAlternates(BASE, '/about');
  assert.deepEqual(alternates.map((a) => a.hreflang), ['fa', 'en', 'x-default']);
  assert.equal(alternates[0].href, 'https://tgex.online/about?lang=fa');
  assert.equal(alternates[1].href, 'https://tgex.online/about?lang=en');
  assert.equal(alternates[2].href, 'https://tgex.online/about?lang=en');
});

test('sitemap includes both language URLs with alternates and excludes private/draft pages', () => {
  const draft: SeoPageEntry = {
    ...DEFAULT_BLOG_SEO_PAGES[0],
    id: 'seo-draft-test',
    routeKey: 'blog:draft-test',
    path: '/blog/draft-test',
    canonicalPath: '/blog/draft-test',
    blogStatus: 'draft'
  };
  assert.equal(isIndexableSeoEntry(draft), false);

  const xml = generateLocalizedSitemapXml(
    [...DEFAULT_PUBLIC_PAGES, ...DEFAULT_BLOG_SEO_PAGES, ...DEFAULT_NON_INDEX_PAGES, draft],
    BASE,
    { defaultLastmod: '2026-01-01' }
  );
  assert.ok(xml.includes('<loc>https://tgex.online/?lang=fa</loc>'));
  assert.ok(xml.includes('<loc>https://tgex.online/?lang=en</loc>'));
  assert.ok(xml.includes('hreflang="fa"'));
  assert.ok(xml.includes('hreflang="en"'));
  assert.ok(xml.includes('hreflang="x-default"'));
  assert.ok(xml.includes('https://tgex.online/about?lang=fa'));
  assert.ok(xml.includes('https://tgex.online/about?lang=en'));
  assert.ok(!xml.includes('/login'));
  assert.ok(!xml.includes('/dashboard'));
  assert.ok(!xml.includes('/admin'));
  assert.ok(!xml.includes('/blog/draft-test'));

  for (const page of DEFAULT_PUBLIC_PAGES) {
    assert.ok(xml.includes(buildLocalizedSeoUrl(BASE, page.canonicalPath || page.path, 'fa')), page.id);
    assert.ok(xml.includes(buildLocalizedSeoUrl(BASE, page.canonicalPath || page.path, 'en')), page.id);
  }
});

test('private routes and unknown blog details fall back to noindex metadata', () => {
  assert.equal(isPrivateRouteKey('admin-users'), true);
  assert.equal(isPrivateRouteKey('dashboard-network'), true);
  assert.equal(isPrivateRouteKey('login'), true);
  assert.equal(isPrivateRouteKey('register'), true);
  assert.equal(isPrivateRouteKey('about'), false);

  const privateEntry = findSeoEntry(DEFAULT_NON_INDEX_PAGES, 'admin-users');
  assert.ok(privateEntry);
  assert.equal(privateEntry!.noindex, true);
  assert.equal(privateEntry!.category, 'non_index');
  assert.equal(privateEntry!.path, '/admin-users');

  const loginEntry = findSeoEntry([...DEFAULT_PUBLIC_PAGES, ...DEFAULT_NON_INDEX_PAGES], 'login');
  assert.equal(loginEntry!.noindex, true);

  const unknownBlog = findSeoEntry(DEFAULT_BLOG_SEO_PAGES, 'blog-detail', 'missing-slug');
  assert.ok(unknownBlog);
  assert.equal(unknownBlog!.noindex, true);
  assert.equal(unknownBlog!.path, '/blog/missing-slug');

  const knownBlog = findSeoEntry(DEFAULT_BLOG_SEO_PAGES, 'blog-detail', 'complete-guide-to-20-level-matrix-rewards');
  assert.equal(knownBlog!.noindex, false);

  const fallback = createPrivateSeoFallback('secret-admin');
  assert.equal(fallback.noindex, true);
  assert.equal(fallback.path, '/secret-admin');
  assert.ok(fallback.titleEn && fallback.descriptionEn);
});

test('robots disallow list covers private/auth/dashboard/admin paths and keeps public paths allowed', () => {
  const disallow = collectRobotsDisallowPaths([...DEFAULT_PUBLIC_PAGES, ...DEFAULT_NON_INDEX_PAGES]);
  for (const path of [
    '/api/',
    '/login',
    '/signup',
    '/register',
    '/forgot-password',
    '/reset-password',
    '/verify-email',
    '/dashboard',
    '/admin',
    '/contact',
    '/support',
    '/support-tickets',
    '/copy-trading'
  ]) {
    assert.ok(disallow.includes(path), `missing disallow ${path}`);
  }
  assert.ok(!disallow.includes('/'));
  assert.ok(!disallow.includes('/about'));
  assert.ok(!disallow.includes('/blog/complete-guide-to-20-level-matrix-rewards'));
});

test('canonical path sanitizer strips origins, queries and duplicate slashes', () => {
  assert.equal(sanitizeCanonicalPath('https://tgex.online/about?lang=en#top'), '/about');
  assert.equal(sanitizeCanonicalPath('about/'), '/about');
  assert.equal(sanitizeCanonicalPath('//about///team'), '/about/team');
  assert.equal(sanitizeCanonicalPath(''), '/');
});
