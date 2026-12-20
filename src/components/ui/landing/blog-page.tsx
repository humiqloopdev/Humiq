// src/components/ui/landing/blog-page.tsx
// Placeholder for the Blogs link in the top header. Articles are not written yet, so the page says so.
import { useNavigate } from '@tanstack/react-router';
import { Btn } from '@/components/ui/common';
import { PageHero, PublicPage } from './public-page';

export function BlogPage() {
  const navigate = useNavigate();
  return (
    <PublicPage>
      <PageHero eyebrow="Blog" title="Articles are coming soon" body="Notes on hiring and AI interviews will appear here. In the meantime, see how Humiq Loop works.">
        <Btn onClick={() => navigate({ to: '/how-it-works' })}>How it works</Btn>
        <Btn v="outline" onClick={() => navigate({ to: '/' })}>Back to home</Btn>
      </PageHero>
    </PublicPage>
  );
}
