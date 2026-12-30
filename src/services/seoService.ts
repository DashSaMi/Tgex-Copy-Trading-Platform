import { PageId } from '../types';
import { blogService } from './blogService';
import { adminAuthService } from './adminAuthService';
import { getDoc, setDoc } from './db/docStore';
import {
  DEFAULT_PUBLIC_PAGES,
  DEFAULT_BLOG_SEO_PAGES,
  DEFAULT_NON_INDEX_PAGES,
  DEFAULT_SEO_BASE_URL,
  buildHreflangAlternates,
  buildLocalizedSeoUrl,
  collectRobotsDisallowPaths,
  createPrivateSeoFallback,
  findSeoEntry,
  generateLocalizedSitemapXml,
  isIndexableSeoEntry,
  isPrivateRouteKey,
  normalizeSeoLanguage,
  resolveLocalizedSeo,
  sanitizeCanonicalPath,
  sanitizeSafeUrl,
  type HreflangAlternate,
  type LocalizedSeoContent,
  type RobotsConfig,
  type SeoChangeFreq,
  type SeoLanguage,
  type SeoPageCategory,
  type SeoPageEntry,
  type SeoSchemaType,
  type SeoStoreState
} from './seoCore';

export type {
  RobotsConfig,
  SeoChangeFreq,
  SeoLanguage,
  SeoPageCategory,
  SeoPageEntry,
  SeoSchemaType,
  SeoStoreState
};
export {
  DEFAULT_PUBLIC_PAGES,
  DEFAULT_BLOG_SEO_PAGES,
  DEFAULT_NON_INDEX_PAGES,
  buildHreflangAlternates,
  buildLocalizedSeoUrl,
  createPrivateSeoFallback,
  findSeoEntry,
  generateLocalizedSitemapXml,
  isIndexableSeoEntry,
  isPrivateRouteKey,
  normalizeSeoLanguage,
  resolveLocalizedSeo,
  sanitizeCanonicalPath,
  sanitizeSafeUrl
};

const SEO_STORAGE_KEY = 'tgex_seo_manager_v1';
const TODAY_ISO = new Date().toISOString().split('T')[0];

/**
 * Normalizes legacy "تیجکس / TGEX / Tgex" branding in previously persisted SEO
 * state (localStorage or DB snapshot) to the "آکادمی تیجکس (Tgex Academy)" brand.
 * Internal identifiers, URLs and paths are left untouched.
 */
export function rebrandSeoText(value: string): string {
  return String(value || '')
    .replace(/آکادمی آکادمی تیجکس/g, 'آکادمی تیجکس')
    .replace(/(?<!آکادمی )تیجکس/g, 'آکادمی تیجکس')
    .replace(/\(TGEX\)/g, '(Tgex Academy)')
    .replace(/\bTGEX\b(?! ACADEMY| Academy)/g, 'Tgex Academy')
    .replace(/\bTgex\b(?! Academy)/g, 'Tgex Academy')
    .replace(/Tgex Academy Academy/g, 'Tgex Academy');
}

function getDefaultBaseUrl(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return DEFAULT_SEO_BASE_URL;
}

class SeoService {
  private state: SeoStoreState;
  private listeners: Array<(state: SeoStoreState) => void> = [];
  // Guards against re-entrant persist() calls. persist() dispatches
  // `tgex_seo_updated`, and a listener re-applies SEO (which would otherwise
  // call persist() again), causing a "Maximum call stack size exceeded" loop.
  private persisting = false;

  constructor() {
    this.state = this.loadInitialState();
    this.syncBlogEntries();
    // Re-read once the SQL snapshot has been hydrated (docs load after import).
    if (typeof window !== 'undefined') {
      window.addEventListener('tgex_documents_hydrated', () => {
        this.state = this.loadInitialState();
        this.syncBlogEntries();
        this.listeners.forEach((cb) => cb(this.state));
      });
    }
  }

  private loadInitialState(): SeoStoreState {
    const baseDefaults: SeoStoreState = {
      siteName: 'آکادمی تیجکس (Tgex Academy)',
      baseUrl: getDefaultBaseUrl(),
      defaultOgImage: '',
      pages: [...DEFAULT_PUBLIC_PAGES, ...DEFAULT_BLOG_SEO_PAGES, ...DEFAULT_NON_INDEX_PAGES],
      robots: {
        userAgent: '*',
        allowAllPublic: true,
        crawlDelay: 0,
        customRules: '',
        includeSitemap: true
      },
      updatedAt: new Date().toISOString()
    };

    try {
      const parsed = getDoc<Partial<SeoStoreState> | null>(SEO_STORAGE_KEY, null);
      if (!parsed) return baseDefaults;
      const storedPages = Array.isArray(parsed.pages) ? parsed.pages : [];
      const defaults = [...DEFAULT_PUBLIC_PAGES, ...DEFAULT_BLOG_SEO_PAGES, ...DEFAULT_NON_INDEX_PAGES];
      const defaultById = new Map(defaults.map((def) => [def.id, def]));
      const mergedMap = new Map<string, SeoPageEntry>();

      defaults.forEach((def) => {
        mergedMap.set(def.id, def);
      });

      storedPages.forEach((p) => {
        if (!p || !p.id || !p.path) return;
        const def = defaultById.get(p.id);
        const pick = (key: keyof SeoPageEntry, rebrand = true): string => {
          const storedVal = (p as unknown as Record<string, unknown>)[key as string];
          const defVal = def ? (def as unknown as Record<string, unknown>)[key as string] : '';
          const value = storedVal !== undefined && storedVal !== null ? storedVal : defVal;
          const text = typeof value === 'string' ? value : '';
          return rebrand ? rebrandSeoText(text) : text;
        };
        const merged: SeoPageEntry = {
          ...(def || {}),
          ...p,
          labelFa: pick('labelFa'),
          labelEn: pick('labelEn'),
          title: pick('title'),
          description: pick('description'),
          keywords: pick('keywords'),
          titleEn: pick('titleEn'),
          descriptionEn: pick('descriptionEn'),
          keywordsEn: pick('keywordsEn'),
          ogTitle: pick('ogTitle'),
          ogDescription: pick('ogDescription'),
          ogTitleEn: pick('ogTitleEn'),
          ogDescriptionEn: pick('ogDescriptionEn'),
          ogImageAlt: pick('ogImageAlt'),
          ogImageAltEn: pick('ogImageAltEn'),
          twitterTitle: pick('twitterTitle'),
          twitterDescription: pick('twitterDescription'),
          twitterTitleEn: pick('twitterTitleEn'),
          twitterDescriptionEn: pick('twitterDescriptionEn'),
          path: sanitizeCanonicalPath(pick('path', false) || '/'),
          canonicalPath: sanitizeCanonicalPath(pick('canonicalPath', false) || pick('path', false) || '/'),
          ogImage: sanitizeSafeUrl(pick('ogImage', false), ''),
          twitterImage: sanitizeSafeUrl(pick('twitterImage', false) || pick('ogImage', false), ''),
          lastmod: /^\d{4}-\d{2}-\d{2}$/.test(String(p.lastmod || '')) ? String(p.lastmod) : (def?.lastmod || TODAY_ISO)
        };
        mergedMap.set(p.id, merged);
      });

      return {
        siteName: rebrandSeoText(parsed.siteName || baseDefaults.siteName),
        baseUrl: sanitizeSafeUrl(parsed.baseUrl || '', baseDefaults.baseUrl) || baseDefaults.baseUrl,
        defaultOgImage: sanitizeSafeUrl(parsed.defaultOgImage || '', '') || '',
        pages: Array.from(mergedMap.values()),
        robots: {
          ...baseDefaults.robots,
          ...(parsed.robots || {})
        },
        updatedAt: parsed.updatedAt || new Date().toISOString()
      };
    } catch {
      return baseDefaults;
    }
  }

  public syncBlogEntries(persist = true): SeoPageEntry[] {
    const posts = blogService.getAllPosts();
    const existingById = new Map(this.state.pages.map((p) => [p.id, p]));
    const staticPages = this.state.pages.filter((p) => p.category !== 'blog');

    const blogPages: SeoPageEntry[] = posts.map((post) => {
      const seoId = `seo-blog-${post.id}`;
      const existing = existingById.get(seoId);
      const slugPath = `/blog/${post.slug}`;
      const ogImage = sanitizeSafeUrl(
        post.seo?.ogImage || existing?.ogImage || post.coverImage,
        post.coverImage || ''
      );
      const title = post.seo?.metaTitle || existing?.title || post.title;
      const description = post.seo?.metaDescription || existing?.description || post.summary;
      const keywords = post.seo?.keywords || post.seo?.focusKeyword || existing?.keywords || (post.tags || []).join(', ');
      const titleEn = post.seo?.metaTitleEn || existing?.titleEn || post.titleEn || title;
      const descriptionEn = post.seo?.metaDescriptionEn || existing?.descriptionEn || post.summaryEn || description;
      const keywordsEn = post.seo?.keywordsEn || existing?.keywordsEn || (post.tagsEn || []).join(', ') || keywords;
      const noindex = typeof post.seo?.noIndex === 'boolean'
        ? post.seo.noIndex
        : existing?.noindex ?? (post.status !== 'published');

      return {
        id: seoId,
        routeKey: `blog:${post.slug}`,
        path: slugPath,
        labelFa: post.title,
        labelEn: post.titleEn || post.slug,
        category: 'blog',
        noindex,
        title,
        description,
        keywords,
        titleEn,
        descriptionEn,
        keywordsEn,
        ogTitle: post.seo?.ogTitle || existing?.ogTitle || title,
        ogDescription: post.seo?.ogDescription || existing?.ogDescription || description,
        ogTitleEn: post.seo?.ogTitleEn || existing?.ogTitleEn || titleEn,
        ogDescriptionEn: post.seo?.ogDescriptionEn || existing?.ogDescriptionEn || descriptionEn,
        ogImage,
        ogImageAlt: post.seo?.ogImageAlt || existing?.ogImageAlt || post.title,
        ogImageAltEn: post.seo?.ogImageAltEn || existing?.ogImageAltEn || post.titleEn || post.title,
        ogType: 'article',
        twitterCard: post.seo?.twitterCard || existing?.twitterCard || 'summary_large_image',
        twitterTitle: existing?.twitterTitle || post.seo?.ogTitle || title,
        twitterDescription: existing?.twitterDescription || post.seo?.ogDescription || description,
        twitterTitleEn: existing?.twitterTitleEn || post.seo?.ogTitleEn || titleEn,
        twitterDescriptionEn: existing?.twitterDescriptionEn || post.seo?.ogDescriptionEn || descriptionEn,
        twitterImage: existing?.twitterImage || ogImage,
        canonicalPath: sanitizeCanonicalPath(post.seo?.canonicalUrl || existing?.canonicalPath || slugPath),
        schemaType: 'Article',
        changefreq: existing?.changefreq || 'weekly',
        priority: existing?.priority || '0.8',
        lastmod: post.updatedAt || post.publishedAt || TODAY_ISO,
        blogPostId: post.id,
        blogStatus: post.status
      };
    });

    this.state = {
      ...this.state,
      pages: [...staticPages, ...blogPages]
    };
    if (persist) this.persist();
    return this.state.pages;
  }

  private persist() {
    // Re-entrancy guard: a dispatched `tgex_seo_updated` listener may re-apply
    // SEO (applyPageSeoToDocument -> syncBlogEntries -> persist). Without this
    // guard that cycle recurses until the call stack overflows.
    if (this.persisting) return;
    this.persisting = true;
    try {
      setDoc(SEO_STORAGE_KEY, this.state);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('tgex_seo_updated', { detail: this.state }));
      }
    } catch {
      // Ignore storage errors
    } finally {
      this.persisting = false;
    }
    this.listeners.forEach((cb) => cb(this.state));
  }

  public getState(): SeoStoreState {
    return {
      ...this.state,
      pages: [...this.state.pages],
      robots: { ...this.state.robots }
    };
  }

  public subscribe(cb: (state: SeoStoreState) => void): () => void {
    this.listeners.push(cb);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== cb);
    };
  }

  public updatePage(id: string, patch: Partial<SeoPageEntry>): SeoStoreState {
    const updatedPages = this.state.pages.map((entry) => {
      if (entry.id !== id) return entry;
      const merged: SeoPageEntry = {
        ...entry,
        ...patch,
        title: rebrandSeoText(patch.title ?? entry.title),
        description: rebrandSeoText(patch.description ?? entry.description),
        keywords: rebrandSeoText(patch.keywords ?? entry.keywords),
        titleEn: patch.titleEn !== undefined ? rebrandSeoText(patch.titleEn) : entry.titleEn,
        descriptionEn: patch.descriptionEn !== undefined ? rebrandSeoText(patch.descriptionEn) : entry.descriptionEn,
        keywordsEn: patch.keywordsEn !== undefined ? rebrandSeoText(patch.keywordsEn) : entry.keywordsEn,
        ogTitle: rebrandSeoText(patch.ogTitle ?? entry.ogTitle),
        ogDescription: rebrandSeoText(patch.ogDescription ?? entry.ogDescription),
        ogTitleEn: patch.ogTitleEn !== undefined ? rebrandSeoText(patch.ogTitleEn) : entry.ogTitleEn,
        ogDescriptionEn: patch.ogDescriptionEn !== undefined ? rebrandSeoText(patch.ogDescriptionEn) : entry.ogDescriptionEn,
        ogImageAlt: rebrandSeoText(patch.ogImageAlt ?? entry.ogImageAlt),
        ogImageAltEn: patch.ogImageAltEn !== undefined ? rebrandSeoText(patch.ogImageAltEn) : entry.ogImageAltEn,
        path: sanitizeCanonicalPath(patch.path ?? entry.path),
        canonicalPath: sanitizeCanonicalPath(patch.canonicalPath ?? entry.canonicalPath),
        ogImage: sanitizeSafeUrl(patch.ogImage ?? entry.ogImage, entry.ogImage || ''),
        twitterImage: sanitizeSafeUrl(patch.twitterImage ?? patch.ogImage ?? entry.twitterImage, entry.twitterImage || ''),
        lastmod: new Date().toISOString().split('T')[0]
      };

      // Sync back to blogService if this is a blog/vlog post
      if (merged.category === 'blog' && merged.blogPostId) {
        const currentPost = blogService.getPostById(merged.blogPostId);
        if (currentPost) {
          blogService.updatePost(merged.blogPostId, {
            seo: {
              ...currentPost.seo,
              metaTitle: merged.title,
              metaDescription: merged.description,
              metaTitleEn: merged.titleEn,
              metaDescriptionEn: merged.descriptionEn,
              focusKeyword: merged.keywords.split(',')[0]?.trim() || currentPost.seo.focusKeyword,
              keywords: merged.keywords,
              keywordsEn: merged.keywordsEn,
              canonicalUrl: merged.canonicalPath,
              ogTitle: merged.ogTitle,
              ogDescription: merged.ogDescription,
              ogTitleEn: merged.ogTitleEn,
              ogDescriptionEn: merged.ogDescriptionEn,
              ogImage: merged.ogImage,
              ogImageAlt: merged.ogImageAlt,
              ogImageAltEn: merged.ogImageAltEn,
              twitterCard: merged.twitterCard,
              noIndex: merged.noindex
            }
          });
        }
      }

      return merged;
    });

    this.state = {
      ...this.state,
      pages: updatedPages,
      updatedAt: new Date().toISOString()
    };
    this.persist();
    return this.getState();
  }

  public toggleNoIndex(id: string): SeoStoreState {
    const target = this.state.pages.find((p) => p.id === id);
    if (!target) return this.getState();
    return this.updatePage(id, { noindex: !target.noindex });
  }

  public updateGlobalSettings(patch: Partial<Pick<SeoStoreState, 'siteName' | 'baseUrl' | 'defaultOgImage'>>): SeoStoreState {
    this.state = {
      ...this.state,
      siteName: patch.siteName !== undefined ? patch.siteName : this.state.siteName,
      baseUrl: patch.baseUrl !== undefined ? (sanitizeSafeUrl(patch.baseUrl, getDefaultBaseUrl()) || getDefaultBaseUrl()) : this.state.baseUrl,
      defaultOgImage: patch.defaultOgImage !== undefined ? (sanitizeSafeUrl(patch.defaultOgImage, '') || '') : this.state.defaultOgImage,
      updatedAt: new Date().toISOString()
    };
    this.persist();
    return this.getState();
  }

  public updateRobots(patch: Partial<RobotsConfig>): SeoStoreState {
    this.state = {
      ...this.state,
      robots: {
        ...this.state.robots,
        ...patch
      },
      updatedAt: new Date().toISOString()
    };
    this.persist();
    return this.getState();
  }

  public resetDefaults(): SeoStoreState {
    setDoc(SEO_STORAGE_KEY, null);
    this.state = this.loadInitialState();
    this.syncBlogEntries();
    return this.getState();
  }

  public generateSitemapXml(originOverride?: string): string {
    const base = sanitizeSafeUrl(originOverride || this.state.baseUrl, getDefaultBaseUrl()).replace(/\/+$/, '');
    return generateLocalizedSitemapXml(this.state.pages, base, { defaultLastmod: TODAY_ISO });
  }

  public generateRobotsTxt(originOverride?: string): string {
    const base = sanitizeSafeUrl(originOverride || this.state.baseUrl, getDefaultBaseUrl()).replace(/\/+$/, '');
    const { robots, pages } = this.state;
    const lines: string[] = [
      `# Tgex Academy Robots & Crawling Policy (Auto-generated by Admin SEO Console)`,
      `User-agent: ${(robots.userAgent || '*').replace(/[\r\n]+/g, ' ').trim()}`,
      robots.allowAllPublic ? 'Allow: /' : 'Disallow: /'
    ];

    if (robots.crawlDelay && robots.crawlDelay > 0) {
      lines.push(`Crawl-delay: ${Math.min(60, Math.max(1, Math.floor(robots.crawlDelay)))}`);
    }

    collectRobotsDisallowPaths(pages).forEach((p) => {
      lines.push(`Disallow: ${p.replace(/[\r\n]+/g, '')}`);
    });

    if (robots.customRules && robots.customRules.trim()) {
      lines.push('');
      lines.push('# Custom Directives');
      robots.customRules
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0 && !line.includes('\0'))
        .forEach((line) => lines.push(line));
    }

    if (robots.includeSitemap) {
      lines.push('');
      lines.push(`Sitemap: ${base}/sitemap.xml`);
    }

    return lines.join('\n');
  }

  public async syncToServer(): Promise<{ success: boolean; message: string }> {
    const token = adminAuthService.getCurrentSession()?.token;
    if (!token) {
      return {
        success: false,
        message: 'توکن احراز هویت مدیریت یافت نشد. لطفاً مجدداً وارد پنل مدیریت شوید.'
      };
    }

    try {
      const response = await fetch('/api/seo/config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          siteName: this.state.siteName,
          baseUrl: this.state.baseUrl,
          defaultOgImage: this.state.defaultOgImage,
          robots: this.state.robots,
          pages: this.state.pages.map((p) => ({
            id: p.id,
            routeKey: p.routeKey,
            path: p.path,
            labelFa: p.labelFa,
            labelEn: p.labelEn,
            category: p.category,
            noindex: p.noindex,
            title: p.title,
            description: p.description,
            keywords: p.keywords,
            titleEn: p.titleEn,
            descriptionEn: p.descriptionEn,
            keywordsEn: p.keywordsEn,
            ogTitle: p.ogTitle,
            ogDescription: p.ogDescription,
            ogTitleEn: p.ogTitleEn,
            ogDescriptionEn: p.ogDescriptionEn,
            ogImage: p.ogImage,
            ogImageAlt: p.ogImageAlt,
            ogImageAltEn: p.ogImageAltEn,
            ogType: p.ogType,
            twitterCard: p.twitterCard,
            twitterTitle: p.twitterTitle,
            twitterDescription: p.twitterDescription,
            twitterTitleEn: p.twitterTitleEn,
            twitterDescriptionEn: p.twitterDescriptionEn,
            twitterImage: p.twitterImage,
            canonicalPath: p.canonicalPath,
            schemaType: p.schemaType,
            changefreq: p.changefreq,
            priority: p.priority,
            lastmod: p.lastmod,
            blogPostId: p.blogPostId,
            blogStatus: p.blogStatus
          }))
        })
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.success) {
        return {
          success: false,
          message: payload?.message || 'خطا در همگام‌سازی تنظیمات با سرور.'
        };
      }
      return {
        success: true,
        message: 'تنظیمات سئو، Sitemap.xml و Robots.txt با موفقیت روی سرور زنده اعمال شد.'
      };
    } catch {
      return {
        success: false,
        message: 'خطا در برقراری ارتباط با سرور برای ذخیره تنظیمات سئو.'
      };
    }
  }

  public applyPageSeoToDocument(currentPage: PageId, blogSlug?: string, language: SeoLanguage = 'fa') {
    if (typeof document === 'undefined') return;

    // Read-only sync into in-memory state for accurate meta tags; do NOT persist
    // here, otherwise it re-dispatches `tgex_seo_updated` and recurses.
    this.syncBlogEntries(false);

    const entry = findSeoEntry(this.state.pages, currentPage, blogSlug);
    if (!entry) return;

    const lang = normalizeSeoLanguage(language);
    const content: LocalizedSeoContent = resolveLocalizedSeo(entry, lang);
    const base = sanitizeSafeUrl(this.state.baseUrl, getDefaultBaseUrl()).replace(/\/+$/, '');
    const canonicalPath = sanitizeCanonicalPath(entry.canonicalPath || entry.path);
    const indexable = isIndexableSeoEntry(entry);
    const cleanCanonical = `${base}${canonicalPath === '/' ? '/' : canonicalPath}`;
    const canonicalHref = indexable
      ? buildLocalizedSeoUrl(base, canonicalPath, lang)
      : cleanCanonical;
    const hreflangAlternates: HreflangAlternate[] = indexable
      ? buildHreflangAlternates(base, canonicalPath)
      : [];
    const ogImagePath = entry.ogImage || this.state.defaultOgImage || '';
    const absoluteOgImage = ogImagePath
      ? (ogImagePath.startsWith('http') ? ogImagePath : `${base}${ogImagePath.startsWith('/') ? ogImagePath : `/${ogImagePath}`}`)
      : '';

    document.title = content.title;
    if (document.documentElement) {
      document.documentElement.lang = content.htmlLang;
      document.documentElement.dir = content.dir;
    }

    const upsertMeta = (attrName: 'name' | 'property', attrVal: string, contentValue: string) => {
      let el = document.querySelector(`meta[${attrName}="${attrVal}"]`);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attrName, attrVal);
        document.head.appendChild(el);
      }
      el.setAttribute('content', contentValue);
    };

    // Removes a meta tag entirely (used when no image is configured so we never
    // emit a broken og:image / twitter:image reference).
    const removeMeta = (attrName: 'name' | 'property', attrVal: string) => {
      document.querySelectorAll(`meta[${attrName}="${attrVal}"]`).forEach((el) => el.remove());
    };

    upsertMeta('name', 'description', content.description);
    upsertMeta('name', 'keywords', content.keywords);
    upsertMeta('name', 'robots', indexable ? 'index, follow, max-image-preview:large' : 'noindex, nofollow');

    upsertMeta('property', 'og:site_name', this.state.siteName);
    upsertMeta('property', 'og:title', content.ogTitle);
    upsertMeta('property', 'og:description', content.ogDescription);
    upsertMeta('property', 'og:type', entry.ogType || 'website');
    upsertMeta('property', 'og:url', canonicalHref);
    if (absoluteOgImage) {
      upsertMeta('property', 'og:image', absoluteOgImage);
      upsertMeta('property', 'og:image:alt', content.ogImageAlt);
    } else {
      removeMeta('property', 'og:image');
      removeMeta('property', 'og:image:alt');
    }
    upsertMeta('property', 'og:locale', content.locale);
    upsertMeta('property', 'og:locale:alternate', content.alternateLocale);

    upsertMeta('name', 'twitter:card', absoluteOgImage ? (entry.twitterCard || 'summary_large_image') : 'summary');
    upsertMeta('name', 'twitter:title', content.twitterTitle);
    upsertMeta('name', 'twitter:description', content.twitterDescription);
    const absoluteTwitterImage = entry.twitterImage?.startsWith('http') ? entry.twitterImage : absoluteOgImage;
    if (absoluteTwitterImage) {
      upsertMeta('name', 'twitter:image', absoluteTwitterImage);
    } else {
      removeMeta('name', 'twitter:image');
    }

    const canonicalEls = Array.from(document.querySelectorAll('link[rel="canonical"]')) as HTMLLinkElement[];
    let canonicalEl = canonicalEls[0];
    canonicalEls.slice(1).forEach((el) => el.remove());
    if (!canonicalEl) {
      canonicalEl = document.createElement('link');
      canonicalEl.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalEl);
    }
    canonicalEl.setAttribute('href', canonicalHref);

    // Replace per-page language alternates. Private/noindex routes expose none.
    document.querySelectorAll('link[rel="alternate"][hreflang]').forEach((el) => el.remove());
    hreflangAlternates.forEach((alt) => {
      const link = document.createElement('link');
      link.setAttribute('rel', 'alternate');
      link.setAttribute('hreflang', alt.hreflang);
      link.setAttribute('href', alt.href);
      document.head.appendChild(link);
    });

    // Structured Data (Schema.org JSON-LD via textContent — never innerHTML)
    const ldObj: Record<string, unknown> = {
      '@context': 'https://schema.org',
      '@type': entry.schemaType || 'WebPage',
      name: content.title,
      description: content.description,
      url: canonicalHref,
      inLanguage: content.inLanguage,
      ...(absoluteOgImage ? { image: absoluteOgImage } : {}),
      isPartOf: {
        '@type': 'WebSite',
        name: this.state.siteName,
        url: base
      },
      publisher: {
        '@type': 'Organization',
        name: this.state.siteName,
        url: base,
        email: 'info@tgex.online',
        telephone: '+989351657685',
        address: {
          '@type': 'PostalAddress',
          streetAddress: 'Rennweg 35',
          addressLocality: 'Nürnberg',
          addressCountry: 'DE'
        }
      }
    };

    if (entry.schemaType === 'WebApplication') {
      ldObj.applicationCategory = 'FinanceApplication';
      ldObj.operatingSystem = 'Web';
    } else if (entry.schemaType === 'Article') {
      ldObj.headline = content.title;
      ldObj.dateModified = entry.lastmod;
      ldObj.mainEntityOfPage = canonicalHref;
    }

    let ldScript = document.getElementById('tgex-jsonld') as HTMLScriptElement | null;
    if (!ldScript) {
      ldScript = document.createElement('script');
      ldScript.id = 'tgex-jsonld';
      ldScript.type = 'application/ld+json';
      document.head.appendChild(ldScript);
    }
    ldScript.textContent = JSON.stringify(ldObj);
  }
}

export const seoService = new SeoService();
