import { useGreeting } from '@/hooks/useGreeting'

// The heading of the Recipes page (idea-home-greetings): a welcome, a food fact or a quote. Longer lines are smaller.
export default function Greeting() {
  const { text, by } = useGreeting()
  const size = text.length <= 48
    ? 'text-4xl sm:text-5xl lg:text-[56px] leading-[1.02]'
    : 'text-2xl sm:text-4xl lg:text-[42px] leading-[1.15]'
  return (
    <div className="max-w-[760px]">
      <h1 className={`${size} font-bold tracking-[-0.02em] text-balance`}>{by ? `“${text}”` : text}</h1>
      {by && <p className="mt-3 text-sm text-muted-foreground">{by}</p>}
    </div>
  )
}
