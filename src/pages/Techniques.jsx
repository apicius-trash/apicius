import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import TechniqueDrawing from '@/components/TechniqueDrawing'
import { useAuth } from '@/context/AuthContext'
import { GROUPS, TECHNIQUES, techniqueById } from '@/lib/techniques'

const link = 'font-semibold text-primary-text underline underline-offset-2'

function TechniqueCard({ technique, active }) {
  const { id, name, meaning, how, notTheSame = [], sources } = technique
  return (
    <article id={id} className={`flex scroll-mt-6 flex-col gap-4 rounded-[18px] border bg-card p-5 ${active ? 'border-ring' : 'border-border'}`}>
      <TechniqueDrawing id={id} className="w-full" />
      <div className="flex flex-col gap-1.5">
        <h3 className="text-2xl font-bold leading-tight">{name}</h3>
        <p className="text-[15px] leading-relaxed">{meaning}</p>
      </div>
      <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-[15px] leading-relaxed marker:font-semibold">
        {how.map(step => <li key={step}>{step}</li>)}
      </ol>
      {notTheSame.length > 0 && (
        <div className="flex flex-col gap-1 rounded-xl bg-muted px-4 py-3 text-sm leading-relaxed">
          <p className="font-semibold">Not the same as</p>
          {notTheSame.map(other => (
            <p key={other.id}>
              <Link to={`#${other.id}`} className={link}>{techniqueById(other.id).name}</Link>: {other.text}
            </p>
          ))}
        </div>
      )}
      <details className="mt-auto text-[13px] text-muted-foreground">
        <summary className="cursor-pointer">Sources</summary>
        <ul className="mt-1.5 flex flex-col gap-1">
          {sources.map(source => (
            <li key={source.url}>
              <a href={source.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{source.name}</a>
            </li>
          ))}
        </ul>
      </details>
    </article>
  )
}

// Cooking techniques (docs/adr/0040): what the words in a recipe step mean. /techniques#dice opens at one of them.
// Also open without signing in, since share links point here.
export default function Techniques() {
  const { hash, key } = useLocation()
  const { session } = useAuth()

  // The page loads after the address changes, so the browser does not go to the technique by itself.
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView()
  }, [hash, key])

  return (
    <div className="mx-auto flex max-w-[1200px] flex-col gap-10 px-4 py-8 lg:px-6 lg:py-12">
      <div className="flex flex-col gap-2">
        {session && <Link to="/recipes" className="self-start text-sm font-semibold text-primary-text underline underline-offset-2">← Recipes</Link>}
        <h1 className="text-4xl font-bold leading-tight tracking-[-0.02em]">Cooking techniques</h1>
        <p className="max-w-[560px] text-sm text-muted-foreground">
          What the words in a recipe mean, and how to do it. The facts come from university and culinary school guides, named under each one.
        </p>
      </div>
      <nav aria-label="Techniques" className="-mt-4 flex flex-wrap gap-2">
        {TECHNIQUES.map(t => (
          <Link key={t.id} to={`#${t.id}`} className="inline-flex h-11 items-center rounded-full border border-input bg-card px-4 text-sm font-semibold transition-colors hover:bg-accent">
            {t.name}
          </Link>
        ))}
      </nav>
      {/* On a wide screen a group of four fills the row, and two small groups share one. */}
      <div className="grid gap-x-4 gap-y-10 lg:grid-cols-2">
        {GROUPS.map(group => {
          const techniques = TECHNIQUES.filter(t => t.group === group.id)
          const wide = techniques.length > 2
          return (
            <section key={group.id} aria-labelledby={`group-${group.id}`} className={`flex flex-col gap-4 ${wide ? 'lg:col-span-2' : ''}`}>
              <h2 id={`group-${group.id}`} className="text-[28px] font-bold leading-tight">{group.name}</h2>
              <div className={`grid grow gap-4 sm:grid-cols-2 ${wide ? 'lg:grid-cols-4' : ''}`}>
                {techniques.map(t => <TechniqueCard key={t.id} technique={t} active={hash === `#${t.id}`} />)}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
