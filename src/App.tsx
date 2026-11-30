/**
 * @license
 * @spdx-license-identifier Apache-2.0
 */

import React, { useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Header from './components/Header';
import Hero from './components/Hero';
import AboutMe from './components/AboutMe';
import ProblemAreas from './components/ProblemAreas';
import OfferedServices from './components/OfferedServices';
import FirstVisitSteps from './components/FirstVisitSteps';
import TestimonialQuote from './components/TestimonialQuote';
import FAQ from './components/FAQ';
import ContactSection from './components/ContactSection';
import Footer from './components/Footer';
import BookingModal from './components/BookingModal';
import PrivacyPolicyModal from './components/PrivacyPolicyModal';
import ChildProtectionStandards from './components/ChildProtectionStandards';
import BlogSection from './components/BlogSection';
import BlogPostDetail from './components/BlogPostDetail'; // Dedykowany widok wpisu
import ServiceLandingPage, { ServiceRouteSlug } from './components/ServiceLandingPage';
import ScrollToTopButton from './components/ScrollToTopButton';
import NotFoundPage from './components/NotFoundPage';

export type AppView =
  | 'home'
  | 'standards'
  | 'blog'
  | ServiceRouteSlug;

export default function App() {
  const [isBookingOpen, setIsBookingOpen] = useState(false);
  const [selectedServiceId, setSelectedServiceId] = useState<string | null>(null);
  const [isPrivacyOpen, setIsPrivacyOpen] = useState(false);

  const handleOpenBooking = (serviceId?: string | null) => {
    setSelectedServiceId(serviceId ?? null);
    setIsBookingOpen(true);
  };

  const handleCloseBooking = () => {
    setIsBookingOpen(false);
    setSelectedServiceId(null);
  };

  return (
    <BrowserRouter>
      <div className="min-h-screen bg-brand-bg text-brand-charcoal selection:bg-brand-accent/40 selection:text-brand-primary">
        <Header onOpenBooking={() => handleOpenBooking()} />

        <main>
          <Routes>
            {/* Strona Główna */}
            <Route
              path="/"
              element={
                <>
                  <Hero onOpenBooking={() => handleOpenBooking()} />
                  <AboutMe />
                  <ProblemAreas onOpenBooking={() => handleOpenBooking()} />
                  <OfferedServices onSelectService={(serviceId) => handleOpenBooking(serviceId)} />
                  <FirstVisitSteps onOpenBooking={() => handleOpenBooking()} />
                  <TestimonialQuote />
                  <FAQ />
                  <ContactSection onOpenBooking={(serviceId) => handleOpenBooking(serviceId)} />
                </>
              }
            />

            {/* Dedykowane strony usług SEO */}
            <Route
              path="/psychoterapia-indywidualna-gdansk"
              element={
                <>
                  <ServiceLandingPage
                    slug="psychoterapia-indywidualna-gdansk"
                    onOpenBooking={(serviceId) => handleOpenBooking(serviceId)}
                  />
                  <ContactSection onOpenBooking={(serviceId) => handleOpenBooking(serviceId)} />
                </>
              }
            />
            <Route
              path="/psycholog-dzieciecy-gdansk"
              element={
                <>
                  <ServiceLandingPage
                    slug="psycholog-dzieciecy-gdansk"
                    onOpenBooking={(serviceId) => handleOpenBooking(serviceId)}
                  />
                  <ContactSection onOpenBooking={(serviceId) => handleOpenBooking(serviceId)} />
                </>
              }
            />
            <Route
              path="/pomoc-w-kryzysie-gdansk"
              element={
                <>
                  <ServiceLandingPage
                    slug="pomoc-w-kryzysie-gdansk"
                    onOpenBooking={(serviceId) => handleOpenBooking(serviceId)}
                  />
                  <ContactSection onOpenBooking={(serviceId) => handleOpenBooking(serviceId)} />
                </>
              }
            />

            {/* Standardy Ochrony Małoletnich */}
            <Route path="/standardy" element={<ChildProtectionStandards />} />
            <Route path="/ochrona-dzieci" element={<Navigate to="/standardy" replace />} />

            {/* Blog - Lista artykułów */}
            <Route
              path="/blog"
              element={<BlogSection onOpenBooking={() => handleOpenBooking()} />}
            />

            {/* Blog - Pojedynczy artykuł (SEO-friendly URL) */}
            <Route
              path="/blog/:slug"
              element={<BlogPostDetail onOpenBooking={() => handleOpenBooking()} />}
            />

            {/* Dedykowany widok 404 z dyrektywą noindex, follow */}
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </main>

        <Footer onOpenPrivacy={() => setIsPrivacyOpen(true)} />
        <ScrollToTopButton />

        <BookingModal
          isOpen={isBookingOpen}
          onClose={handleCloseBooking}
          preSelectedServiceId={selectedServiceId}
        />
        <PrivacyPolicyModal
          isOpen={isPrivacyOpen}
          onClose={() => setIsPrivacyOpen(false)}
        />
      </div>
    </BrowserRouter>
  );
}
