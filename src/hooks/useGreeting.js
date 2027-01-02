import { useState } from 'react'
import { nextGreeting, readGreetingState } from '@/lib/greetings'
import { FACTS, QUOTES, WELCOMES } from '@/lib/greetingLines'

const KEY = 'greetings'
const POOL = [...FACTS, ...QUOTES]

// Picked once each time the app opens, so the line stays the same while someone moves around in it.
let line = null

// The line at the top of the Recipes page (idea-home-greetings). What was shown is remembered in this browser only.
function greetingForThisVisit() {
  if (!line) {
    let saved = null
    try { saved = localStorage.getItem(KEY) } catch { /* private mode: every visit is the first */ }
    const next = nextGreeting(readGreetingState(saved), { welcomes: WELCOMES, pool: POOL, random: Math.random })
    line = next.line
    try { localStorage.setItem(KEY, JSON.stringify(next.state)) } catch { /* nothing is kept */ }
  }
  return line
}

export function useGreeting() {
  const [greeting] = useState(greetingForThisVisit)
  return greeting
}
