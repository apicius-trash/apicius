import { Navigate, Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { TERMS_SUMMARY } from '@/components/TermsGate'
import ApiciusMark from '@/components/ApiciusMark'

export default function Login() {
  const { session, authError } = useAuth()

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
            <CardDescription>Use your Google account to access your recipes</CardDescription>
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
            <p className="text-xs text-muted-foreground text-center">
              By signing in, you agree to the <Link to="/terms" className="underline">Terms of use</Link> and
              that we store your name and email from Google to attribute your uploads (
              <Link to="/privacy" className="underline">Privacy Policy</Link>).
            </p>
          </CardFooter>
        </Card>
      </div>
    </div>
  )
}
