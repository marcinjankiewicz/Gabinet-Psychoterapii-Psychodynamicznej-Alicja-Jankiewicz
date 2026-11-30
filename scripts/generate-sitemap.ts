import { initializeApp } from 'firebase/app';
import { initializeFirestore, getFirestore, collection, getDocs } from 'firebase/firestore';
import fs from 'fs';
import path from 'path';
import firebaseConfig from '../firebase-applet-config.json';

const SITE_URL = 'https://gabinetpsychologagdansk.pl';

// Realistyczne, stałe daty ostatniej modyfikacji podstron statycznych
const STATIC_LASTMOD = {
  home: '2026-11-30',
  psychoterapiaIndywidualna: '2026-11-30',
  psychologDzieciecy: '2026-11-30',
  pomocWKryzysie: '2026-11-30',
  standardy: '2026-11-30',
  blogFallback: '2026-11-30',
};

// Funkcja konwertująca tytuł z polskimi znakami na przyjazny adres URL (slug)
function slugify(text: string): string {
  const polishChars: Record<string, string> = {
    ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z',
    Ą: 'a', Ć: 'c', Ę: 'e', Ł: 'l', Ń: 'n', Ó: 'o', Ś: 's', Ź: 'z', Ż: 'z',
  };
  return text
    .toString()
    .split('')
    .map((char) => polishChars[char] || char)
    .join('')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+/, '')
    .replace(/-+$/, '');
}

// Pomocnicza konwersja polskiej daty (np. "22 czerwca 2026") na YYYY-MM-DD
function parsePolishDateToISO(dateStr?: string, fallback: string = STATIC_LASTMOD.blogFallback): string {
  if (!dateStr) return fallback;
  const trimmed = dateStr.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }
  const months: Record<string, string> = {
    stycznia: '01',
    lutego: '02',
    marca: '03',
    kwietnia: '04',
    maja: '05',
    czerwca: '06',
    lipca: '07',
    sierpnia: '08',
    września: '09',
    października: '10',
    listopada: '11',
    grudnia: '12',
  };
  const parts = trimmed.split(/\s+/);
  if (parts.length === 3 && months[parts[1].toLowerCase()]) {
    const day = parts[0].padStart(2, '0');
    const month = months[parts[1].toLowerCase()];
    const year = parts[2];
    return `${year}-${month}-${day}`;
  }
  return fallback;
}

interface SitemapEntry {
  loc: string;
  lastmod: string;
  changefreq: string;
  priority: string;
}

async function generateSitemap() {
  console.log('Pobieranie artykułów z Firebase Firestore (tryb read-only)...');
  const app = initializeApp(firebaseConfig);
  let db;
  try {
    db = initializeFirestore(
      app,
      { experimentalForceLongPolling: true },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }

  const snapshot = await getDocs(collection(db, 'blog_posts'));

  // Dynamiczne podstrony artykułów blogowych (wyłącznie odczyt, bez zapisu do Firestore)
  const blogEntries: SitemapEntry[] = [];

  for (const docSnap of snapshot.docs) {
    const data = docSnap.data();
    const rawSlug = data.slug && data.slug !== docSnap.id ? String(data.slug) : '';
    const titleSlug = data.title ? slugify(String(data.title)) : '';
    const finalSlug = (rawSlug ? slugify(rawSlug) : titleSlug) || docSnap.id;

    const lastmod = parsePolishDateToISO(
      data.updatedAt ? String(data.updatedAt) : data.date ? String(data.date) : undefined,
      STATIC_LASTMOD.blogFallback
    );

    blogEntries.push({
      loc: `${SITE_URL}/blog/${finalSlug}`,
      lastmod,
      changefreq: 'monthly',
      priority: data.isPinned ? '0.8' : '0.7',
    });
  }

  // Sortowanie deterministyczne malejąco po dacie, a następnie po URL
  blogEntries.sort((a, b) => {
    const dateDiff = b.lastmod.localeCompare(a.lastmod);
    if (dateDiff !== 0) return dateDiff;
    return a.loc.localeCompare(b.loc);
  });

  // Wyznacz lastmod strony /blog na podstawie najnowszego artykułu z Firestore
  const latestBlogLastmod =
    blogEntries.length > 0 ? blogEntries[0].lastmod : STATIC_LASTMOD.blogFallback;

  // Statyczne podstrony główne i ofertowe SEO
  const urls: SitemapEntry[] = [
    { loc: `${SITE_URL}/`, lastmod: STATIC_LASTMOD.home, changefreq: 'weekly', priority: '1.0' },
    {
      loc: `${SITE_URL}/psychoterapia-indywidualna-gdansk`,
      lastmod: STATIC_LASTMOD.psychoterapiaIndywidualna,
      changefreq: 'monthly',
      priority: '0.9',
    },
    {
      loc: `${SITE_URL}/psycholog-dzieciecy-gdansk`,
      lastmod: STATIC_LASTMOD.psychologDzieciecy,
      changefreq: 'monthly',
      priority: '0.9',
    },
    {
      loc: `${SITE_URL}/pomoc-w-kryzysie-gdansk`,
      lastmod: STATIC_LASTMOD.pomocWKryzysie,
      changefreq: 'monthly',
      priority: '0.9',
    },
    { loc: `${SITE_URL}/blog`, lastmod: latestBlogLastmod, changefreq: 'daily', priority: '0.9' },
    {
      loc: `${SITE_URL}/standardy`,
      lastmod: STATIC_LASTMOD.standardy,
      changefreq: 'monthly',
      priority: '0.8',
    },
    ...blogEntries,
  ];

  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${u.loc}</loc>
    <lastmod>${u.lastmod}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
  )
  .join('\n')}
</urlset>`;

  const outputPath = path.resolve(process.cwd(), 'public/sitemap.xml');
  fs.writeFileSync(outputPath, sitemapXml, 'utf-8');
  console.log(`Zaktualizowano sitemap.xml (${urls.length} adresów URL, /blog lastmod: ${latestBlogLastmod}).`);
  process.exit(0);
}

generateSitemap().catch((err) => {
  console.error('Błąd generowania sitemap.xml:', err);
  process.exit(1);
});
