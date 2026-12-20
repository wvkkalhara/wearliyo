import { useParams } from 'react-router';
import { Empty, Go, usePage } from '@/components/ui';
import { guides, type Section } from '@/config/guides';

const date = (d: string) => new Date(`${d}T12:00`).toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' });

export function Sections({ sections }: { sections: Section[] }) {
  return (
    <div className="prose-liyo">
      {sections.map((s) => (
        <section key={s.heading}>
          <h2>{s.heading}</h2>
          {s.body.map((p) => (
            <p key={p}>{p}</p>
          ))}
          {s.list && (
            <ul>
              {s.list.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}

export default function Guides() {
  const { slug } = useParams();
  const g = guides.find((x) => x.slug === slug);
  usePage(g?.title ?? 'Guides');
  if (slug && !g) return <Empty title="That guide is not here" action={<Go to="/guides" className="btn btn-main">All guides</Go>} />;
  if (g)
    return (
      <article className="mx-auto max-w-3xl pt-2 lg:pt-0">
        <h1 className="title">{g.title}</h1>
        <p className="mt-3 text-lg text-muted">{g.description}</p>
        <p className="mt-3 text-sm text-muted">
          Updated {date(g.updated)}, {g.readMinutes} minute read
        </p>
        <div className="pad mt-8 rounded-lg">
          <img src={g.image} alt={g.imageAlt} className="mx-auto h-72 object-contain p-6 lg:h-96" fetchPriority="high" />
        </div>
        <Sections sections={g.sections} />
        <div className="mt-10 flex flex-wrap gap-2 border-t border-line pt-6">
          <Go to="/match" className="btn btn-main">
            Try it in Match
          </Go>
          <Go to="/guides" className="btn btn-quiet">
            More guides
          </Go>
        </div>
      </article>
    );
  return (
    <div className="pt-2 lg:pt-0">
      <h1 className="title mb-8">Guides</h1>
      <ul className="grid gap-x-8 gap-y-10 lg:grid-cols-2">
        {guides.map((x) => (
          <li key={x.slug}>
            <Go to={`/guides/${x.slug}`} className="group grid grid-cols-[7rem_1fr] gap-4 lg:grid-cols-[12rem_1fr] lg:gap-6">
              <span className="pad rounded-md">
                <img src={x.image} alt="" loading="lazy" className="aspect-4/5 w-full object-contain p-2" />
              </span>
              <span>
                <span className="block font-display text-xl leading-snug group-hover:text-accent lg:text-2xl">{x.title}</span>
                <span className="mt-2 block text-[0.9375rem] text-muted">{x.description}</span>
              </span>
            </Go>
          </li>
        ))}
      </ul>
    </div>
  );
}
