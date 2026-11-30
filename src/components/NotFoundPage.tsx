import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, BookOpen, Compass } from 'lucide-react';
import { usePageSeo } from '../hooks/usePageSeo';

export default function NotFoundPage() {
  const location = useLocation();

  usePageSeo({
    title: '404 – Strona nie została znaleziona | Alicja Jankiewicz Gdańsk',
    description:
      'Szukana podstrona nie istnieje lub została przeniesiona. Wróć na stronę główną Gabinetu Psychoterapii Psychodynamicznej w Gdańsku lub przejdź do bloga.',
    canonicalPath: location.pathname || '/404',
    ogType: 'website',
    robots: 'noindex, follow',
  });

  return (
    <section className="py-16 md:py-24 max-w-[760px] mx-auto px-6 text-center">
      <div className="bg-brand-card/75 border border-brand-accent/40 rounded-3xl p-8 sm:p-12 shadow-soft-lift flex flex-col items-center gap-5">
        <div className="p-3.5 rounded-2xl bg-brand-bg text-brand-secondary border border-brand-card shadow-xs">
          <Compass size={28} />
        </div>

        <span className="text-xs font-bold uppercase tracking-widest text-brand-secondary bg-brand-accent/40 px-3.5 py-1 rounded-full">
          Błąd 404
        </span>

        <h1 className="text-3xl sm:text-4xl font-serif font-semibold text-brand-primary leading-tight">
          Strona nie została znaleziona
        </h1>

        <p className="text-brand-muted font-sans font-light text-sm sm:text-base leading-relaxed max-w-lg">
          Przepraszamy, podstrona pod tym adresem nie istnieje lub została przeniesiona. Możesz wrócić na stronę główną gabinetu albo przejrzeć artykuły w bazie wiedzy.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3.5 pt-2">
          <Link
            to="/"
            className="inline-flex items-center gap-2 bg-brand-primary hover:bg-brand-primary/95 text-white font-serif font-medium text-sm px-6 py-3 rounded-xl shadow-soft-lift transition-all"
          >
            <ArrowLeft size={16} />
            Wróć na stronę główną
          </Link>
          <Link
            to="/blog"
            className="inline-flex items-center gap-2 bg-brand-bg hover:bg-white text-brand-primary border border-brand-primary/20 font-serif font-medium text-sm px-6 py-3 rounded-xl transition-all"
          >
            <BookOpen size={16} className="text-brand-secondary" />
            Przejdź do bloga
          </Link>
        </div>
      </div>
    </section>
  );
}
