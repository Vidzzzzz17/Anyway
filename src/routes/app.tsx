import { createFileRoute } from '@tanstack/react-router';
import { AnywayWorkspace } from '@/components/anyway-workspace';

export const Route = createFileRoute('/app')({
  head: () => ({ meta: [
    { title: 'AnywayEditor | Browser workspace' },
    { name: 'description', content: 'Edit code, review a guided theme change and export deployable source from the AnywayEditor browser workspace.' },
    { property: 'og:title', content: 'AnywayEditor | Browser workspace' },
    { property: 'og:description', content: 'Explore the Anyway editor, file workspace and plan-first review flow.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary_large_image' },
  ] }),
  component: AnywayWorkspace,
});