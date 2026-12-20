import { useParams } from 'react-router';
import { Empty, Go, usePage } from '@/components/ui';
import { legalPages } from '@/config/legal';
import { Sections } from './Guides';

export default function Legal() {
  const { slug } = useParams();
  const page = legalPages.find((p) => p.slug === slug);
  usePage(page?.title ?? 'Page not found');
  if (!page) return <Empty title="There is no page here" action={<Go to="/" className="btn btn-main">Go to the start</Go>} />;
  return (
    <article className="mx-auto max-w-3xl pt-2 lg:pt-0">
      <h1 className="title">{page.title}</h1>
      <p className="mt-3 text-muted">{page.description}</p>
      <p className="mt-2 text-sm text-muted">Updated {new Date(`${page.updated}T12:00`).toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
      <Sections sections={page.sections} />
    </article>
  );
}
