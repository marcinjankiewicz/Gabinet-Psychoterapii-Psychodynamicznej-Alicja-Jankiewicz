import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { 
  BookOpen, 
  ArrowLeft, 
  Plus, 
  Edit2, 
  Trash2, 
  Lock, 
  Unlock, 
  Clock, 
  ArrowRight, 
  Check, 
  FileText, 
  AlertCircle,
  Pin,
  Sparkles
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { BlogPost } from '../types';
import {
  fetchBlogPosts,
  saveBlogPost,
  deleteBlogPost,
  sortBlogPosts,
  signInAdmin,
  signOutAdmin,
  sendAdminVerificationEmail,
  subscribeToAdminAuth,
  DEFAULT_ADMIN_EMAIL,
} from '../lib/firebase';
import { compressBlogImage } from '../lib/imageCompressor';
import type { User } from 'firebase/auth';
import { slugify } from '../lib/slugify';
import BlogContentRenderer from './BlogContentRenderer';
import { CANONICAL_BASE_URL, parsePolishDateToIso, usePageSeo } from '../hooks/usePageSeo';

interface BlogSectionProps {
  onBackToHome?: () => void;
  onOpenBooking: () => void;
  activeSlug?: string | null;
  onSelectPostSlug?: (slug: string | null) => void;
}

const DEFAULT_POSTS: BlogPost[] = [];

const CATEGORIES = ['Wszystkie', 'Zdrowie emocjonalne', 'Psychoterapia', 'Relacje', 'Dla Rodziców', 'Inne'];

const BACKGROUND_PRESETS = [
  { id: 'slate', name: 'Ambient Slate', style: 'bg-gradient-to-br from-[#455a65]/35 to-[#1b1c1c]/10' },
  { id: 'sage', name: 'Warm Sage', style: 'bg-gradient-to-br from-[#4c6455]/30 to-[#cbe6d4]/40' },
  { id: 'waves', name: 'Flowing Waves', style: 'bg-gradient-to-br from-[#105459]/25 to-[#fbf9f8]' },
  { id: 'sand', name: 'Calming Sand', style: 'bg-gradient-to-br from-[#f6f3f2] via-[#e6e2e0] to-[#cbe6d4]/20' }
];

// 1. Funkcja generująca slug z polskich znaków
const generateSlug = (text: string): string => {
  const polishChars: Record<string, string> = {
    ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z',
    Ą: 'a', Ć: 'c', Ę: 'e', Ł: 'l', Ń: 'n', Ó: 'o', Ś: 's', Ź: 'z', Ż: 'z'
  };
  return text
    .split('')
    .map(char => polishChars[char] || char)
    .join('')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+/, '')
    .replace(/-+$/, '');
};

function getInitialPreloadedBlogList(): BlogPost[] {
  if (typeof window === 'undefined') return [];
  const preloaded = window.__PRERENDERED_BLOG_LIST__;
  if (!Array.isArray(preloaded) || preloaded.length === 0) return [];
  return preloaded.map((item) => ({
    ...item,
    content: item.content || '',
  }));
}

export default function BlogSection({
  onBackToHome,
  onOpenBooking,
  activeSlug = null,
  onSelectPostSlug,
}: BlogSectionProps) {
  const navigate = useNavigate();
  const [posts, setPosts] = useState<BlogPost[]>(getInitialPreloadedBlogList);
  const [selectedCategory, setSelectedCategory] = useState('Wszystkie');
  const [selectedPost, setSelectedPost] = useState<BlogPost | null>(null);

  const handleSelectPost = (post: BlogPost | null) => {
    if (post) {
      const targetSlug = post.slug || slugify(post.title);
      navigate(`/blog/${targetSlug}`);
    } else {
      setSelectedPost(null);
      if (onSelectPostSlug) {
        onSelectPostSlug(null);
      }
    }
  };
  
  // Admin Mode states (Firebase Authentication)
  const [adminUser, setAdminUser] = useState<User | null>(null);
  const [isAdminEmailVerified, setIsAdminEmailVerified] = useState(false);
  const isAdminUnlocked = !!adminUser && isAdminEmailVerified;
  const [showAdminLogin, setShowAdminLogin] = useState(false);
  const [emailInput, setEmailInput] = useState(DEFAULT_ADMIN_EMAIL);
  const [passwordInput, setPasswordInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [isAddingNew, setIsAddingNew] = useState(false);
  const [editingPostId, setEditingPostId] = useState<string | null>(null);

  // Form states
  const [formTitle, setFormTitle] = useState('');
  const [formSlug, setFormSlug] = useState('');
  const [formCategory, setFormCategory] = useState('Psychoterapia');
  const [formExcerpt, setFormExcerpt] = useState('');
  const [formContent, setFormContent] = useState('');
  const [formImage, setFormImage] = useState<string>('');
  const [isCompressingImage, setIsCompressingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [compressedImageInfo, setCompressedImageInfo] = useState<string | null>(null);
  const [formPresetStyle, setFormPresetStyle] = useState('bg-gradient-to-br from-[#455a65]/20 to-[#4c6455]/30');
  const [formDate, setFormDate] = useState('');
  const [formIsPinned, setFormIsPinned] = useState(false);

  const CHARACTER_LIMIT_A4 = 3500;
  const contentCharCount = formContent.length;
  const a4UsagePercent = Math.min(Math.round((contentCharCount / CHARACTER_LIMIT_A4) * 100), 100);

  const [isLoading, setIsLoading] = useState(false);

  // Load and save logic (odświeżanie w tle bez czyszczenia wyprerenderowanej listy)
  const loadPostsFromFirebase = async () => {
    setIsLoading(true);
    try {
      const dbPosts = await fetchBlogPosts();
      setPosts(dbPosts);
      localStorage.setItem('alicja_jankiewicz_blog_posts_v2', JSON.stringify(dbPosts));
    } catch (e) {
      console.error('Failed to fetch from Firebase, reading backup cache:', e);
      const saved = localStorage.getItem('alicja_jankiewicz_blog_posts_v2');
      if (saved) {
        try {
          const parsed: BlogPost[] = JSON.parse(saved);
          const normalized = sortBlogPosts(
            parsed.map((p) => ({
              ...p,
              slug: p.slug || slugify(p.title || '') || p.id,
            }))
          );
          setPosts((prev) => (normalized.length > 0 ? normalized : prev));
        } catch {
          setPosts((prev) => (prev.length > 0 ? prev : DEFAULT_POSTS));
        }
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadPostsFromFirebase();
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeToAdminAuth((user) => {
      setAdminUser(user);
      setIsAdminEmailVerified(!!user?.emailVerified);
      if (user && user.emailVerified) {
        setShowAdminLogin(false);
        setAuthError(null);
        setPasswordInput('');
      }
    });
    return () => unsubscribe();
  }, []);

  // Synchronize selectedPost with URL slug (/blog/:slug or /blog)
  useEffect(() => {
    if (!activeSlug) {
      setSelectedPost(null);
      return;
    }
    if (posts.length > 0) {
      const matched = posts.find(
        (p) => p.slug === activeSlug || slugify(p.title) === activeSlug || p.id === activeSlug
      );
      if (matched) {
        setSelectedPost(matched);
      }
    }
  }, [activeSlug, posts]);

  // Dynamic SEO metadata + Schema.org BlogPosting via usePageSeo
  const activePostSlug = selectedPost ? selectedPost.slug || slugify(selectedPost.title) : '';
  const activePostCanonicalUrl = activePostSlug
    ? `${CANONICAL_BASE_URL}/blog/${activePostSlug}`
    : `${CANONICAL_BASE_URL}/blog`;
  const activePostDescription = selectedPost
    ? selectedPost.excerpt ||
      selectedPost.content.replace(/[#*]/g, '').substring(0, 155).trim() + '...'
    : 'Artykuły o psychoterapii psychodynamicznej, zdrowiu psychicznym, wsparciu dzieci i młodzieży oraz radzeniu sobie z kryzysem emocjonalnym – Gdańsk Jasień.';
  const activePostImage =
    selectedPost?.image && selectedPost.image.startsWith('http')
      ? selectedPost.image
      : `${CANONICAL_BASE_URL}/alicjajankiewicz1.webp`;

  usePageSeo({
    title: selectedPost
      ? `${selectedPost.title} | Blog Psychologiczny – Alicja Jankiewicz Gdańsk`
      : 'Artykuły i Baza Wiedzy – Psychoterapia Psychodynamiczna Gdańsk | Alicja Jankiewicz',
    description: activePostDescription,
    canonicalPath: selectedPost ? `/blog/${activePostSlug}` : '/blog',
    ogType: selectedPost ? 'article' : 'website',
    ogImage: activePostImage,
    jsonLd: selectedPost
      ? {
          '@context': 'https://schema.org',
          '@type': 'BlogPosting',
          '@id': `${activePostCanonicalUrl}#article`,
          mainEntityOfPage: {
            '@type': 'WebPage',
            '@id': activePostCanonicalUrl,
          },
          headline: selectedPost.title,
          description: activePostDescription,
          image: activePostImage,
          datePublished: parsePolishDateToIso(selectedPost.date),
          articleSection: selectedPost.category,
          inLanguage: 'pl-PL',
          author: {
            '@type': 'Person',
            '@id': `${CANONICAL_BASE_URL}/#alicja-jankiewicz`,
            name: 'Alicja Jankiewicz',
            jobTitle: 'Psycholog, Psychoterapeuta psychodynamiczny',
            url: `${CANONICAL_BASE_URL}/`,
          },
          publisher: {
            '@id': `${CANONICAL_BASE_URL}/#gabinet`,
          },
          url: activePostCanonicalUrl,
        }
      : null,
    jsonLdId: 'blog-post-schema-jsonld',
  });

  const savePostsToCache = (newPosts: BlogPost[]) => {
    setPosts(newPosts);
    localStorage.setItem('alicja_jankiewicz_blog_posts_v2', JSON.stringify(newPosts));
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailInput.trim() || !passwordInput) {
      setAuthError('Wpisz adres e-mail oraz hasło.');
      return;
    }

    setIsAuthenticating(true);
    setAuthError(null);
    setVerificationSent(false);
    try {
      const user = await signInAdmin(emailInput, passwordInput);
      setAdminUser(user);
      setIsAdminEmailVerified(user.emailVerified);
      setPasswordInput('');
      if (user.emailVerified) {
        setShowAdminLogin(false);
      }
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: string }).code)
          : err instanceof Error
          ? err.message
          : '';

      if (code.includes('auth/unauthorized-email')) {
        setAuthError('To konto nie ma uprawnień administratora bloga.');
      } else if (code.includes('auth/too-many-requests')) {
        setAuthError('Zbyt wiele nieudanych prób logowania. Spróbuj ponownie za kilka minut.');
      } else if (code.includes('auth/network-request-failed')) {
        setAuthError('Brak połączenia z serwerem uwierzytelniania. Sprawdź internet.');
      } else {
        setAuthError('Niepoprawny adres e-mail lub hasło. Spróbuj ponownie.');
      }
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleAdminLogout = async () => {
    try {
      await signOutAdmin();
      setAdminUser(null);
      setIsAdminEmailVerified(false);
      setIsAddingNew(false);
      setEditingPostId(null);
      setVerificationSent(false);
    } catch (err) {
      console.error('Sign out failed:', err);
    }
  };

  const handleSendVerification = async () => {
    try {
      await sendAdminVerificationEmail();
      setVerificationSent(true);
      setAuthError(null);
    } catch {
      setAuthError('Nie udało się wysłać linku weryfikacyjnego. Spróbuj za chwilę.');
    }
  };

  const handleRefreshVerificationStatus = async () => {
    if (!adminUser) return;
    try {
      await adminUser.reload();
      await adminUser.getIdToken(true);
      if (adminUser.emailVerified) {
        setIsAdminEmailVerified(true);
        setShowAdminLogin(false);
        setAuthError(null);
      } else {
        setAuthError('Adres e-mail nie został jeszcze potwierdzony. Kliknij link w otrzymanej wiadomości.');
      }
    } catch {
      setAuthError('Nie udało się odświeżyć statusu konta.');
    }
  };

  const handleImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;

    setImageError(null);
    setCompressedImageInfo(null);
    setIsCompressingImage(true);
    try {
      const result = await compressBlogImage(file);
      const formatLabel = result.dataUrl.startsWith('data:image/webp') ? 'WebP' : 'JPEG';
      setFormImage(result.dataUrl);
      setCompressedImageInfo(
        `Zoptymalizowano: ${result.sizeKb} KB (${formatLabel}, ${result.width}×${result.height} px)`
      );
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Nie udało się przetworzyć wybranego zdjęcia. Spróbuj użyć innego pliku.';
      setImageError(message);
    } finally {
      setIsCompressingImage(false);
      input.value = '';
    }
  };

  const estimateReadTime = (text: string): string => {
    const words = text.trim().split(/\s+/).length;
    const wpm = 200; 
    const minutes = Math.max(1, Math.ceil(words / wpm));
    return `${minutes} min czytania`;
  };

  const startNewPost = () => {
    const now = new Date();
    const formattedDate = now.toLocaleDateString('pl-PL', {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
    
    setEditingPostId(null);
    setFormTitle('');
    setFormSlug('');
    setFormCategory('Psychoterapia');
    setFormExcerpt('');
    setFormContent('');
    setFormImage('');
    setImageError(null);
    setCompressedImageInfo(null);
    setIsCompressingImage(false);
    setFormPresetStyle('bg-gradient-to-br from-[#455a65]/20 to-[#4c6455]/30');
    setFormDate(formattedDate);
    setFormIsPinned(false);
    setIsAddingNew(true);
  };

  const startEditPost = (post: BlogPost) => {
    setEditingPostId(post.id);
    setFormTitle(post.title);
    setFormSlug(post?.slug || generateSlug(post.title));
    setFormCategory(post.category);
    setFormExcerpt(post.excerpt);
    setFormContent(post.content);
    setFormImage(post.image || '');
    setImageError(null);
    setCompressedImageInfo(null);
    setIsCompressingImage(false);
    setFormPresetStyle(post.imagePlaceholderStyle || 'bg-gradient-to-br from-[#455a65]/20 to-[#4c6455]/30');
    setFormDate(post.date);
    setFormIsPinned(!!post.isPinned);
    setIsAddingNew(true);
  };

  const handleDeletePost = async (id: string) => {
    if (confirm('Czy na pewno chcesz usunąć ten artykuł? Ta operacja jest nieodwracalna.')) {
      setIsLoading(true);
      try {
        await deleteBlogPost(id);
        const filtered = posts.filter(p => p.id !== id);
        savePostsToCache(filtered);
        if (selectedPost && selectedPost.id === id) {
          handleSelectPost(null);
        }
      } catch (err) {
        console.error('Delete failed:', err);
        alert('Nie udało się usunąć artykułu z bazy danych Firebase.');
      } finally {
        setIsLoading(false);
      }
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCompressingImage) return;
    if (!formTitle.trim() || !formContent.trim()) {
      alert('Tytuł oraz treść są wymagane!');
      return;
    }

    setIsLoading(true);
    try {
      const finalImageUrl: string | undefined = formImage || undefined;

      const normalizedContent = formContent
        .replace(/[\u200B-\u200D\uFEFF]/g, '')
        .replace(/\r\n/g, '\n')
        .replace(/\s+$/, '');
      const calculatedReadTime = estimateReadTime(normalizedContent);
      const cleanExcerptFallback = normalizedContent.replace(/^[#\s*-]+/gm, '').replace(/\s+/g, ' ').trim();
      const finalExcerpt = formExcerpt.trim() || (cleanExcerptFallback.substring(0, 160) + '...');

      const postData: BlogPost = {
        id: editingPostId || '',
        slug: formSlug.trim() || generateSlug(formTitle),
        title: formTitle.trim(),
        category: formCategory,
        excerpt: finalExcerpt.trim(),
        content: normalizedContent,
        image: finalImageUrl,
        imagePlaceholderStyle: !finalImageUrl ? formPresetStyle : undefined,
        date: formDate || new Date().toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' }),
        readTime: calculatedReadTime,
        isPinned: formIsPinned
      };

      const savedResult = await saveBlogPost(postData);

      let updatedPosts = [...posts];

      if (editingPostId) {
        updatedPosts = updatedPosts.map(p => p.id === editingPostId ? savedResult : p);
      } else {
        updatedPosts = [savedResult, ...updatedPosts];
      }

      updatedPosts = sortBlogPosts(updatedPosts);

      savePostsToCache(updatedPosts);
      setIsAddingNew(false);
      setEditingPostId(null);
      setImageError(null);
      setCompressedImageInfo(null);
    } catch (err) {
      console.error('Save failed:', err);
      alert('Nie udało się zapisać artykułu w bazie danych Firebase.');
    } finally {
      setIsLoading(false);
    }
  };

  const filteredPosts = selectedCategory === 'Wszystkie'
    ? posts
    : posts.filter(p => p.category === selectedCategory);

  return (
    <div className="max-w-[1140px] mx-auto px-6 py-8 md:py-10" id="blog-view">
      <AnimatePresence mode="wait">
        
        {/* Full Post Reader Mode */}
        {selectedPost ? (
          <motion.div
            key="reader"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            className="bg-brand-bg min-h-[600px]"
          >
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-brand-card pb-6 mb-8">
              <button 
                onClick={() => handleSelectPost(null)}
                className="flex items-center gap-2 text-brand-secondary font-semibold hover:text-brand-primary transition-colors cursor-pointer text-sm"
              >
                <ArrowLeft size={16} />
                Powrót do listy artykułów
              </button>
              
              <div className="flex items-center gap-2">
                <span className="text-xs text-brand-muted">{selectedPost.date}</span>
                <span className="text-brand-accent/60">|</span>
                <span className="text-xs text-brand-muted flex items-center gap-1">
                  <Clock size={12} /> {selectedPost.readTime}
                </span>
              </div>
            </div>

            <article className="max-w-3xl mx-auto">
              <div className="mb-6">
                <span className="inline-block px-3 py-1 bg-brand-accent/50 text-brand-secondary rounded-full text-xs font-semibold uppercase tracking-wider mb-4">
                  {selectedPost.category}
                </span>
                <h1 className="text-3xl md:text-5xl font-serif text-brand-primary leading-tight font-bold tracking-tight mb-6">
                  {selectedPost.title}
                </h1>
              </div>

              {selectedPost.image ? (
                <div className="w-full h-64 md:h-96 rounded-2xl overflow-hidden mb-10 shadow-soft-lift">
                  <img 
                    src={selectedPost.image} 
                    alt={`${selectedPost.title} – artykuł psychologiczny, Gabinet Psychoterapii Gdańsk`} 
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                    fetchPriority="high" 
                    decoding="async"    
                  />
                </div>
              ) : (
                <div className={`w-full h-40 md:h-56 rounded-2xl ${selectedPost.imagePlaceholderStyle || 'bg-brand-card'} mb-10 flex items-center justify-center relative overflow-hidden shadow-soft-lift`}>
                  <div className="absolute inset-0 opacity-10 bg-[radial-gradient(#455a65_1px,transparent_1px)] [background-size:16px_16px]" />
                  <BookOpen className="text-brand-primary/30 w-16 h-16 relative z-10" />
                </div>
              )}

              <BlogContentRenderer content={selectedPost.content} />

              <div className="mt-16 p-8 rounded-2xl bg-brand-card/85 border border-brand-accent/40 text-center shadow-soft-lift">
                <h2 className="font-serif text-xl text-brand-primary font-semibold mb-2">
                  Potrzebujesz spokojnej, profesjonalnej rozmowy?
                </h2>
                <p className="text-brand-muted text-sm max-w-lg mx-auto mb-6">
                  Jeśli poruszane tematy rezonują z Twoimi trudnościami, zapraszam na pierwszą konsultację psychologiczną w moim gabinecie w Gdańsku (dzielnica Jasień, ul. Kartuska 356a).
                </p>
                <div className="flex flex-wrap justify-center gap-4">
                  <button
                    onClick={onOpenBooking}
                    className="bg-brand-primary hover:bg-brand-primary/95 text-white font-medium text-sm px-6 py-3 rounded-lg shadow-soft-lift transition-all cursor-pointer"
                  >
                    Umów konsultację
                  </button>
                  <button
                    onClick={() => handleSelectPost(null)}
                    className="border border-brand-muted/30 hover:border-brand-primary text-brand-muted hover:text-brand-primary text-sm px-5 py-3 rounded-lg transition-all cursor-pointer bg-brand-bg"
                  >
                    Powrót do bloga
                  </button>
                </div>
              </div>
            </article>
          </motion.div>
        ) : isAddingNew ? (
          
          /* Therapist Creator Panel View */
          <motion.div
            key="creator"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            className="bg-brand-card border border-brand-accent/40 rounded-3xl p-6 md:p-10 shadow-soft-lift"
          >
            <div className="flex items-center justify-between border-b border-brand-accent/20 pb-5 mb-8">
              <div>
                <span className="text-xs uppercase font-semibold text-brand-secondary tracking-widest block mb-1">Panel Terapeuty</span>
                <h2 className="text-2xl md:text-3xl font-serif text-brand-primary font-bold">
                  {editingPostId ? 'Edytuj artykuł' : 'Stwórz nowy artykuł'}
                </h2>
              </div>
              <button
                onClick={() => setIsAddingNew(false)}
                className="text-brand-muted hover:text-brand-primary text-sm font-semibold flex items-center gap-1 cursor-pointer transition-colors"
              >
                <ArrowLeft size={16} /> Anuluj
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                
                <div className="space-y-6">
                  <div>
                    <label className="block text-xs font-bold uppercase text-brand-primary tracking-wider mb-2">
                      Tytuł Artykułu *
                    </label>
                    <input
                      type="text"
                      value={formTitle}
                      onChange={(e) => {
                        setFormTitle(e.target.value);
                        if (!editingPostId) {
                          setFormSlug(generateSlug(e.target.value));
                        }
                      }}
                      placeholder="np. Jak stawiać zdrowe granice w rodzinie"
                      className="w-full bg-brand-bg border border-brand-muted/20 focus:border-brand-secondary focus:ring-1 focus:ring-brand-secondary outline-none rounded-xl px-4 py-3 text-sm text-brand-charcoal transition-all font-medium"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase text-brand-primary tracking-wider mb-2">
                      Adres URL (Slug) *
                    </label>
                    <input
                      type="text"
                      value={formSlug}
                      onChange={(e) => setFormSlug(generateSlug(e.target.value))}
                      placeholder="np. czym-jest-psychoterapia-psychodynamiczna"
                      className="w-full bg-brand-bg border border-brand-muted/20 focus:border-brand-secondary outline-none rounded-xl px-4 py-3 text-sm font-mono text-brand-charcoal"
                      required
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold uppercase text-brand-primary tracking-wider mb-2">
                        Kategoria
                      </label>
                      <select
                        value={formCategory}
                        onChange={(e) => setFormCategory(e.target.value)}
                        className="w-full bg-brand-bg border border-brand-muted/20 focus:border-brand-secondary focus:ring-1 focus:ring-brand-secondary outline-none rounded-xl px-4 py-3 text-sm text-brand-charcoal transition-all font-medium appearance-none cursor-pointer"
                      >
                        {CATEGORIES.filter(c => c !== 'Wszystkie').map(c => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase text-brand-primary tracking-wider mb-2">
                        Data publikacji
                      </label>
                      <input
                        type="text"
                        value={formDate}
                        onChange={(e) => setFormDate(e.target.value)}
                        placeholder="np. 22 czerwca 2026"
                        className="w-full bg-brand-bg border border-brand-muted/20 focus:border-brand-secondary outline-none rounded-xl px-4 py-3 text-sm text-brand-charcoal transition-all font-medium"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase text-brand-primary tracking-wider mb-2">
                      Krótki skrót / Zajawka (Optional)
                    </label>
                    <textarea
                      value={formExcerpt}
                      onChange={(e) => setFormExcerpt(e.target.value)}
                      placeholder="Krótkie streszczenie, które będzie widoczne na liście artykułów. Jeśli zostawisz puste, wygeneruje się automatycznie."
                      rows={2}
                      className="w-full bg-brand-bg border border-brand-muted/20 focus:border-brand-secondary focus:ring-1 focus:ring-brand-secondary outline-none rounded-xl px-4 py-3 text-sm text-brand-charcoal transition-all font-medium resize-none"
                    />
                  </div>

                  <div className="flex items-center gap-2 pt-2">
                    <input
                      type="checkbox"
                      id="pin-post"
                      checked={formIsPinned}
                      onChange={(e) => setFormIsPinned(e.target.checked)}
                      className="accent-brand-secondary h-4 w-4 rounded cursor-pointer"
                    />
                    <label htmlFor="pin-post" className="text-xs font-bold uppercase text-brand-muted cursor-pointer select-none flex items-center gap-1.5">
                      <Pin size={12} className="text-brand-secondary rotate-45" /> Przypnij ten artykuł na górze listy (Spotlight)
                    </label>
                  </div>
                </div>

                <div className="space-y-6">
                  <div>
                    <span className="block text-xs font-bold uppercase text-brand-primary tracking-wider mb-2">
                      Grafika towarzysząca (Opcjonalna)
                    </span>
                    
                    <div className="bg-brand-bg border border-brand-muted/15 p-5 rounded-2xl">
                      <div className="flex gap-4 mb-4">
                        <button
                          type="button"
                          onClick={() => {
                            setFormImage('');
                            setImageError(null);
                            setCompressedImageInfo(null);
                          }}
                          className={`flex-1 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${!formImage ? 'bg-brand-primary text-white shadow-soft-lift' : 'bg-brand-card text-brand-muted hover:text-brand-primary'}`}
                        >
                          Użyj tła pastelowego
                        </button>
                        <label
                          className={`flex-1 text-center py-2 rounded-lg text-xs font-semibold transition-colors border ${isCompressingImage ? 'opacity-70 cursor-wait' : 'cursor-pointer'} ${formImage ? 'bg-brand-primary text-white shadow-soft-lift border-brand-primary' : 'bg-brand-card text-brand-muted hover:text-brand-primary border-transparent'}`}
                        >
                          <input 
                            type="file" 
                            accept="image/*" 
                            onChange={handleImageFileChange}
                            disabled={isCompressingImage}
                            className="hidden" 
                          />
                          {isCompressingImage ? 'Optymalizowanie...' : 'Wgraj plik z dysku'}
                        </label>
                      </div>

                      {formImage ? (
                        <div className="space-y-2.5">
                          <div className="relative rounded-xl overflow-hidden h-36 shadow-soft-lift bg-black/5">
                            <img 
                              src={formImage} 
                              alt="Podgląd" 
                              className="w-full h-full object-cover" 
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setFormImage('');
                                setImageError(null);
                                setCompressedImageInfo(null);
                              }}
                              className="absolute top-2 right-2 p-1.5 bg-black/60 hover:bg-black/85 text-white rounded-full text-xs transition-colors cursor-pointer"
                            >
                              Usuń
                            </button>
                          </div>
                          {compressedImageInfo && (
                            <p className="text-[11px] font-semibold text-brand-secondary flex items-center gap-1.5">
                              <Check size={13} className="shrink-0" />
                              <span>{compressedImageInfo}</span>
                            </p>
                          )}
                        </div>
                      ) : (
                        <div>
                          <p className="text-[11px] text-brand-muted mb-3 font-medium">Brak własnego pliku? Wybierz jedno z gotowych, harmonijnych teł pasujących do gabinetu:</p>
                          <div className="grid grid-cols-2 gap-2.5">
                            {BACKGROUND_PRESETS.map((p) => (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => setFormPresetStyle(p.style)}
                                className={`h-11 rounded-xl text-[11px] font-medium leading-none ${p.style} flex items-center justify-between px-3 text-brand-charcoal transition-all border cursor-pointer ${formPresetStyle === p.style ? 'ring-2 ring-brand-secondary border-brand-secondary scale-[1.02] font-bold' : 'border-black/5'}`}
                              >
                                <span>{p.name}</span>
                                {formPresetStyle === p.style && <Check size={12} className="text-brand-secondary" />}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {imageError && (
                        <p className="mt-3 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2 flex items-start gap-2">
                          <AlertCircle size={14} className="shrink-0 mt-0.5" />
                          <span>{imageError}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-brand-bg border border-brand-accent/30 space-y-2">
                    <span className="text-xs font-bold text-brand-primary flex items-center gap-1">
                      <Sparkles size={13} className="text-brand-secondary" /> Porady pisarskie:
                    </span>
                    <ul className="text-[11px] leading-relaxed text-brand-muted space-y-1 list-disc pl-3">
                      <li>Pojedynczy <code className="bg-brand-accent/35 px-1 py-0.5 rounded font-mono text-[9px]">Enter</code> przenosi tekst do nowej linii, a podwójny <code className="bg-brand-accent/35 px-1 py-0.5 rounded font-mono text-[9px]">Enter</code> tworzy nowy akapit.</li>
                      <li>Spacje oraz klawisz <code className="bg-brand-accent/35 px-1 py-0.5 rounded font-mono text-[9px]">Tab</code> (wcięcia i tabulacja) są zachowywane dokładnie tak, jak je wpiszesz.</li>
                      <li>Śródtytuły wyróżnisz dodając na początku linii <code className="bg-brand-accent/35 px-1 py-0.5 rounded font-mono text-[9px]">##</code> lub <code className="bg-brand-accent/35 px-1 py-0.5 rounded font-mono text-[9px]">###</code>, a listy rozpoczynając linię od <code className="bg-brand-accent/35 px-1 py-0.5 rounded font-mono text-[9px]">-</code>, <code className="bg-brand-accent/35 px-1 py-0.5 rounded font-mono text-[9px]">•</code> lub <code className="bg-brand-accent/35 px-1 py-0.5 rounded font-mono text-[9px]">1.</code> (działają ze spacją oraz bez spacji).</li>
                    </ul>
                  </div>
                </div>

              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <label className="block text-xs font-bold uppercase text-brand-primary tracking-wider">
                    Treść artykułu *
                  </label>
                  <div className="flex flex-wrap items-center gap-4 text-xs font-semibold">
                    <span className="text-brand-muted flex items-center gap-1">
                      <FileText size={13} /> Długość: {contentCharCount} znaków
                    </span>
                    <span className={`${a4UsagePercent > 90 ? 'text-amber-700 font-bold' : 'text-brand-secondary'} flex items-center gap-1`}>
                      <AlertCircle size={13} /> {a4UsagePercent}% strony A4
                    </span>
                  </div>
                </div>

                <div className="mb-2 bg-brand-bg rounded-2xl border border-brand-muted/20 focus-within:border-brand-secondary focus-within:ring-1 focus-within:ring-brand-secondary overflow-hidden transition-all">
                  <textarea
                    value={formContent}
                    onChange={(e) => setFormContent(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Tab') {
                        e.preventDefault();
                        const target = e.currentTarget;
                        const start = target.selectionStart;
                        const end = target.selectionEnd;
                        const nextValue = formContent.substring(0, start) + '\t' + formContent.substring(end);
                        setFormContent(nextValue);
                        requestAnimationFrame(() => {
                          target.selectionStart = target.selectionEnd = start + 1;
                        });
                      }
                    }}
                    placeholder="Wpisz treść artykułu..."
                    rows={12}
                    className="w-full bg-transparent border-none outline-none px-5 py-4 text-sm md:text-base text-brand-charcoal resize-y font-sans leading-relaxed whitespace-pre-wrap break-words [tab-size:4]"
                    required
                  />
                </div>

                <div className="w-full bg-brand-bg/50 h-1.5 rounded-full overflow-hidden mb-1 border border-black/5">
                  <div 
                    className={`h-full transition-all duration-300 rounded-full ${a4UsagePercent > 85 ? 'bg-amber-600' : 'bg-brand-secondary'}`}
                    style={{ width: `${a4UsagePercent}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-brand-muted font-medium">
                  <span>Zajętość strony A4</span>
                  <span>{a4UsagePercent >= 100 ? 'Osiągnięto limit 1 strony A4' : 'Zalecana wielkość artykułu: do jednej strony A4'}</span>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-brand-accent/20">
                <button
                  type="button"
                  onClick={() => setIsAddingNew(false)}
                  className="px-5 py-2.5 rounded-lg text-sm font-semibold text-brand-muted hover:text-brand-primary transition-colors cursor-pointer"
                >
                  Anuluj i zamknij
                </button>
                <button
                  type="submit"
                  disabled={isLoading || isCompressingImage}
                  className={`bg-brand-primary hover:bg-brand-primary/95 text-white font-medium text-sm px-6 py-2.5 rounded-lg shadow-soft-lift transition-all flex items-center gap-1.5 ${isLoading || isCompressingImage ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}`}
                >
                  {isCompressingImage ? (
                    <>
                      <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                      <span>Optymalizowanie zdjęcia...</span>
                    </>
                  ) : isLoading ? (
                    <>
                      <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                      <span>Zapisywanie...</span>
                    </>
                  ) : (
                    <>
                      <Check size={16} /> <span>Opublikuj artykuł</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </motion.div>
        ) : (
          
          /* Blog Landing Page Reader Screen */
          <motion.div
            key="list"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="space-y-8 md:space-y-10"
          >
            {/* Powrót do strony głównej */}
            <div className="flex justify-start">
              <Link
                to="/"
                onClick={(e) => {
                  if (onBackToHome) {
                    e.preventDefault();
                    onBackToHome();
                  }
                }}
                className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-brand-muted hover:text-brand-secondary transition-colors cursor-pointer bg-brand-card/40 px-4 py-2 rounded-xl border border-black/5"
              >
                <ArrowLeft size={14} /> Powrót do strony głównej
              </Link>
            </div>

            <div className="text-center max-w-2xl mx-auto space-y-4">
              <span className="text-xs font-bold uppercase tracking-widest text-brand-secondary bg-brand-accent/40 px-3.5 py-1.5 rounded-full inline-block">
                Artykuły i Przemyślenia
              </span>
              <h1 className="text-4xl md:text-5xl font-serif text-brand-primary font-bold tracking-tight">
                Przestrzeń Refleksji
              </h1>
              <p className="text-brand-muted text-sm md:text-base leading-relaxed">
                Miejsce, w którym dzielę się wiedzą o psychologii, terapii psychodynamicznej oraz dbaniu o zdrowie emocjonalne swoje i najbliższych.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-brand-card pb-5">
              
              {/* Category buttons */}
              <div className="flex flex-wrap items-center gap-1.5 md:gap-2">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    onClick={() => {
                      setSelectedCategory(cat);
                      handleSelectPost(null);
                    }}
                    className={`px-4 py-2 rounded-full text-xs font-semibold cursor-pointer transition-all duration-200 ${selectedCategory === cat ? 'bg-brand-secondary text-white shadow-soft-lift scale-[1.02]' : 'bg-brand-card/85 text-brand-muted hover:bg-brand-card hover:text-brand-primary'}`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                {isAdminUnlocked ? (
                  <div className="flex items-center gap-2 bg-brand-accent/35 border border-brand-accent px-3 py-1.5 rounded-xl">
                    <span className="text-[11px] font-bold text-brand-secondary uppercase flex items-center gap-1">
                      <Unlock size={12} /> Zalogowano
                    </span>
                    <button
                      onClick={startNewPost}
                      className="bg-brand-primary hover:bg-brand-primary/95 text-white p-1.5 rounded-lg shadow-sm cursor-pointer transition-all"
                      title="Dodaj nowy artykuł"
                    >
                      <Plus size={14} />
                    </button>
                    <button
                      onClick={handleAdminLogout}
                      className="text-brand-muted hover:text-brand-primary text-xs font-semibold underline underline-offset-2 ml-1 cursor-pointer"
                    >
                      Wyloguj
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => {
                      setShowAdminLogin(!showAdminLogin);
                      setAuthError(null);
                      setPasswordInput('');
                    }}
                    className="flex items-center gap-1.5 text-xs font-semibold text-brand-muted hover:text-brand-primary transition-all cursor-pointer bg-brand-card/50 hover:bg-brand-card px-3.5 py-2 rounded-xl border border-black/5"
                  >
                    <Lock size={12} /> Panel Terapeuty
                  </button>
                )}
              </div>
            </div>

            <AnimatePresence>
              {adminUser && !isAdminEmailVerified && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="bg-amber-50 border border-amber-200 rounded-2xl p-5 max-w-md ml-auto shadow-soft-lift space-y-3"
                >
                  <p className="text-xs font-bold text-amber-900">
                    Konto {adminUser.email} wymaga jednorazowego potwierdzenia adresu e-mail przed edycją artykułów.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleSendVerification}
                      className="bg-brand-primary hover:bg-brand-primary/95 text-white px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors"
                    >
                      Wyślij link weryfikacyjny
                    </button>
                    <button
                      type="button"
                      onClick={handleRefreshVerificationStatus}
                      className="bg-white border border-brand-muted/25 text-brand-primary hover:border-brand-primary px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors"
                    >
                      Sprawdź ponownie
                    </button>
                    <button
                      type="button"
                      onClick={handleAdminLogout}
                      className="text-brand-muted hover:text-brand-primary px-2 py-2 text-xs font-semibold underline cursor-pointer"
                    >
                      Wyloguj
                    </button>
                  </div>
                  {verificationSent && (
                    <p className="text-[11px] text-emerald-700 font-semibold">
                      Wysłano wiadomość weryfikacyjną na {adminUser.email}. Kliknij link w poczcie i naciśnij „Sprawdź ponownie”.
                    </p>
                  )}
                  {authError && <p className="text-[11px] text-red-600 font-bold">{authError}</p>}
                </motion.div>
              )}

              {showAdminLogin && !adminUser && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="bg-brand-card/90 border border-brand-accent/40 rounded-2xl p-5 max-w-sm ml-auto shadow-soft-lift"
                >
                  <form onSubmit={handleAdminLogin} className="space-y-3">
                    <span className="block text-xs font-bold text-brand-primary uppercase tracking-wider">
                      Logowanie do Panelu Terapeuty
                    </span>
                    <div className="space-y-2">
                      <input
                        type="email"
                        autoComplete="username"
                        placeholder="Adres e-mail administratora"
                        value={emailInput}
                        onChange={(e) => setEmailInput(e.target.value)}
                        className="w-full bg-brand-bg border border-brand-muted/20 focus:border-brand-secondary outline-none rounded-lg px-3 py-2 text-xs font-medium text-brand-charcoal"
                        required
                      />
                      <div className="flex gap-2">
                        <input
                          type="password"
                          autoComplete="current-password"
                          placeholder="Wpisz hasło dostępu"
                          value={passwordInput}
                          onChange={(e) => setPasswordInput(e.target.value)}
                          className="flex-1 bg-brand-bg border border-brand-muted/20 focus:border-brand-secondary outline-none rounded-lg px-3 py-2 text-xs font-semibold text-brand-charcoal"
                          autoFocus
                          required
                        />
                        <button
                          type="submit"
                          disabled={isAuthenticating}
                          className="bg-brand-primary hover:bg-brand-primary/95 disabled:opacity-60 text-white px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors"
                        >
                          {isAuthenticating ? 'Logowanie...' : 'Odblokuj'}
                        </button>
                      </div>
                    </div>
                    {authError && (
                      <p className="text-[11px] text-red-600 font-bold">{authError}</p>
                    )}
                  </form>
                </motion.div>
              )}
            </AnimatePresence>

            {filteredPosts.length === 0 ? (
              <div className="text-center py-20 bg-brand-card/45 rounded-2xl border border-black/[0.02]">
                <BookOpen className="text-brand-muted/20 w-16 h-16 mx-auto mb-4" />
                <h3 className="font-serif text-lg text-brand-primary font-medium mb-1">Brak artykułów w tej kategorii</h3>
                <p className="text-brand-muted text-xs">Cofnij filtr na "Wszystkie", aby zobaczyć całą treść.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                
                {filteredPosts.map((post) => {
                  const isPostPinned = !!post.isPinned;
                  const postSlug = post.slug || slugify(post.title);
                  
                  return (
                    <motion.article
                      key={post.id}
                      layoutId={`post-container-${post.id}`}
                      className={`group bg-brand-card hover:bg-brand-bg/40 border border-brand-card hover:border-brand-accent/50 rounded-2xl md:rounded-3xl p-6 transition-all duration-300 relative flex flex-col justify-between overflow-hidden shadow-soft-lift ${isPostPinned ? 'md:col-span-2' : ''}`}
                    >
                      {isPostPinned && (
                        <div className="absolute top-0 right-0 bg-brand-accent/90 text-brand-secondary px-4 py-1.5 rounded-bl-2xl text-[10px] font-bold tracking-widest uppercase flex items-center gap-1 z-10 select-none">
                          <Pin size={10} className="rotate-45" /> Polecane
                        </div>
                      )}

                      <div className="space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-brand-secondary bg-brand-accent/30 px-2.5 py-1 rounded-md">
                            {post.category}
                          </span>
                          <span className="text-[10px] text-brand-muted font-medium">{post.date}</span>
                        </div>

                        <div className="space-y-2">
                          <h3 className={`font-serif text-brand-primary leading-tight font-bold group-hover:text-brand-secondary transition-colors ${isPostPinned ? 'text-2xl md:text-3xl' : 'text-lg md:text-xl'}`}>
                            <Link to={`/blog/${postSlug}`}>
                              {post.title}
                            </Link>
                          </h3>
                          <p className="text-brand-muted text-xs md:text-sm leading-relaxed line-clamp-3">
                            {post.excerpt}
                          </p>
                        </div>
                      </div>

                      {isPostPinned && !post.image && (
                        <div className="my-5 h-20 rounded-xl bg-gradient-to-r from-brand-accent/25 via-brand-card to-transparent border border-black/[0.02]" />
                      )}

                      <div className="pt-6 mt-6 border-t border-brand-accent/15 flex items-center justify-between">
                        <Link
                          to={`/blog/${postSlug}`}
                          className="text-brand-secondary font-bold text-xs flex items-center gap-1 group-hover:gap-2 transition-all cursor-pointer hover:text-brand-primary uppercase tracking-wider"
                        >
                          Czytaj artykuł <ArrowRight size={14} />
                        </Link>

                        <div className="flex items-center gap-2">
                          <span className="text-[10px] text-brand-muted font-medium flex items-center gap-1">
                            <Clock size={11} /> {post.readTime}
                          </span>

                          {isAdminUnlocked && (
                            <div className="flex items-center gap-1 border-l border-brand-accent/30 pl-2 ml-1">
                              <button
                                onClick={() => startEditPost(post)}
                                className="p-1 hover:bg-brand-accent/40 rounded text-brand-muted hover:text-brand-secondary transition-colors cursor-pointer"
                                title="Edytuj post"
                              >
                                <Edit2 size={12} />
                              </button>
                              <button
                                onClick={() => handleDeletePost(post.id)}
                                className="p-1 hover:bg-red-50 rounded text-brand-muted hover:text-red-600 transition-colors cursor-pointer"
                                title="Usuń post"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          )}
                        </div>

                      </div>
                    </motion.article>
                  );
                })}

              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
