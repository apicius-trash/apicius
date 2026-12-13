import { useEffect, useState } from 'react'
import { Navigate, Link } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { TERMS_SUMMARY } from '@/components/TermsGate'
import ApiciusMark from '@/components/ApiciusMark'
import {
  CODE_LENGTH, afterWrongCode, checkCode, checkEmail, normalizeCode, resendWait, sendCodeOutcome, verifyOutcome,
} from '@/lib/emailSignIn'

// Sign in with Google, or with a one-time code sent to an invited email address (docs/adr/0023).
export default function Login() {
  const { session, authError } = useAuth()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState('email') // 'email' | 'code'
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null) // { kind: 'info' | 'error', text }
  const [sentAt, setSentAt] = useState(null)
  const [now, setNow] = useState(Date.now())
  const [wrong, setWrong] = useState(0)
  const [needNew, setNeedNew] = useState(false)

  // Ticks once a second while a new code cannot be asked for yet.
  const waitLeft = resendWait(sentAt, now)
  useEffect(() => {
    if (waitLeft <= 0) return undefined
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [waitLeft])

  if (session) return <Navigate to="/recipes" replace />

  const handleGoogleSignIn = async () => {
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
        queryParams: { prompt: 'select_account' },
      },
    })
  }

  async function sendCode(e) {
    e?.preventDefault()
    const checked = checkEmail(email)
    if (!checked.ok) { setNotice({ kind: 'error', text: checked.message }); return }
    setBusy(true)
    const { error } = await supabase.auth.signInWithOtp({ email: checked.email, options: { shouldCreateUser: true } })
    setBusy(false)
    const outcome = sendCodeOutcome(error)
    if (error && outcome.kind === 'sent') console.warn('sign-in code request failed:', error.message)
    if (outcome.kind !== 'sent') { setNotice({ kind: 'error', text: outcome.message }); return }
    setEmail(checked.email)
    setCode(''); setWrong(0); setNeedNew(false)
    setSentAt(Date.now()); setNow(Date.now())
    setStep('code')
    setNotice({ kind: 'info', text: outcome.message })
  }

  async function verify(e) {
    e.preventDefault()
    const checked = checkCode(code)
    if (!checked.ok) { setNotice({ kind: 'error', text: checked.message }); return }
    setBusy(true)
    const { error } = await supabase.auth.verifyOtp({ email, token: checked.code, type: 'email' })
    setBusy(false)
    const outcome = verifyOutcome(error)
    if (outcome.kind === 'ok') return // the session arrives through AuthContext, which then leaves this page
    if (outcome.kind === 'wrong') {
      const next = afterWrongCode(wrong)
      setWrong(next.count)
      setCode('')
      if (next.askNew) {
        setNeedNew(true)
        setNotice({ kind: 'error', text: 'Too many wrong codes. Ask for a new code.' })
        return
      }
    }
    setNotice({ kind: 'error', text: outcome.message })
  }

  function useOtherEmail() {
    setStep('email'); setCode(''); setNotice(null); setWrong(0); setNeedNew(false)
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex flex-col items-center text-center">
          <ApiciusMark className="mb-3 h-20 w-auto text-foreground" />
          <h1 className="font-display text-3xl font-bold text-foreground">Apicius</h1>
          <p className="text-muted-foreground mt-1">Less planning. More tasting.</p>
        </div>
        <section aria-label="What this app does" className="rounded-xl border border-border bg-card p-4 text-sm text-card-foreground">
          <h2 className="mb-2 font-semibold">What this app does</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-muted-foreground">
            {TERMS_SUMMARY.map(line => <li key={line}>{line}</li>)}
          </ul>
        </section>
        <Card>
          <CardHeader>
            <CardTitle>Sign in</CardTitle>
            <CardDescription>Use your Google account, or the email address you were invited with</CardDescription>
          </CardHeader>
          <CardContent>
            {authError && (
              <p className="text-sm text-destructive">{authError}</p>
            )}
          </CardContent>
          <CardFooter className="flex flex-col gap-3">
            <Button className="w-full" size="lg" onClick={handleGoogleSignIn}>
              Sign in with Google
            </Button>

            <div className="flex w-full items-center gap-3 text-xs text-muted-foreground" aria-hidden="true">
              <span className="h-px flex-1 bg-border" /> or <span className="h-px flex-1 bg-border" />
            </div>

            {step === 'email' ? (
              <form onSubmit={sendCode} className="w-full space-y-2">
                <label htmlFor="signin-email" className="sr-only">Email address</label>
                <Input id="signin-email" type="email" inputMode="email" autoComplete="email" placeholder="you@example.com"
                  value={email} onChange={(e) => { setEmail(e.target.value); setNotice(null) }} />
                <Button type="submit" variant="outline" className="w-full" size="lg" disabled={busy}>
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />} Email me a code
                </Button>
              </form>
            ) : (
              <form onSubmit={verify} className="w-full space-y-2">
                <p className="text-sm text-muted-foreground">Code sent to <span className="font-semibold text-foreground">{email}</span></p>
                <label htmlFor="signin-code" className="sr-only">{CODE_LENGTH}-digit code</label>
                <Input id="signin-code" inputMode="numeric" autoComplete="one-time-code" placeholder={'0'.repeat(CODE_LENGTH)}
                  maxLength={CODE_LENGTH + 4} className="text-center text-lg tracking-widest" value={code}
                  onChange={(e) => { setCode(normalizeCode(e.target.value)); setNotice(null) }} autoFocus />
                <Button type="submit" className="w-full" size="lg" disabled={busy || needNew}>
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />} Sign in
                </Button>
                <div className="flex items-center justify-between text-sm">
                  <button type="button" onClick={sendCode} disabled={busy || waitLeft > 0}
                    className="underline disabled:text-muted-foreground disabled:no-underline">
                    {waitLeft > 0 ? `Send a new code in ${waitLeft}s` : 'Send a new code'}
                  </button>
                  <button type="button" onClick={useOtherEmail} className="underline">Use another email</button>
                </div>
              </form>
            )}

            {notice && (
              <p className={`w-full text-sm ${notice.kind === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}
                role={notice.kind === 'error' ? 'alert' : 'status'}>{notice.text}</p>
            )}

            <p className="text-xs text-muted-foreground text-center">
              By signing in, you agree to the <Link to="/terms" className="underline">Terms of use</Link> and
              that we store your name and email to attribute your uploads (
              <Link to="/privacy" className="underline">Privacy Policy</Link>).
            </p>
          </CardFooter>
        </Card>
      </div>
    </div>
  )
}
