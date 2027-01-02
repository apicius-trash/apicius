import { Suspense } from 'react'
import { BrowserRouter, Navigate, Outlet, Routes, Route } from 'react-router-dom'
import { Toaster } from 'sonner'
import { AuthProvider, useAuth } from '@/context/AuthContext'
import ProtectedRoute from '@/components/ProtectedRoute'
import AppShell from '@/components/AppShell'
import ErrorBoundary from '@/components/ErrorBoundary'
import { lazyPage, useNewVersionNotice } from '@/hooks/useNewVersionNotice'

const Login = lazyPage(() => import('./pages/Login'))
const Recipes = lazyPage(() => import('./pages/Recipes'))
const Shopping = lazyPage(() => import('./pages/Shopping'))
const Ordering = lazyPage(() => import('./pages/Ordering'))
const Menus = lazyPage(() => import('./pages/Menus'))
const MenuEdit = lazyPage(() => import('./pages/MenuEdit'))
const MenuCook = lazyPage(() => import('./pages/MenuCook'))
const Social = lazyPage(() => import('./pages/Social'))
const FoodMap = lazyPage(() => import('./pages/FoodMap'))
const PrivacyPolicy = lazyPage(() => import('./pages/PrivacyPolicy'))
const TermsOfUse = lazyPage(() => import('./pages/TermsOfUse'))
const Settings = lazyPage(() => import('./pages/Settings'))
const Review = lazyPage(() => import('./pages/Review'))
const Profile = lazyPage(() => import('./pages/Profile'))
const SharedRecipe = lazyPage(() => import('./pages/SharedRecipe'))
const SharedMenu = lazyPage(() => import('./pages/SharedMenu'))
const Techniques = lazyPage(() => import('./pages/Techniques'))

// A page for everyone: with the header and tabs for people who are signed in, on its own for visitors of a share link.
function OpenShell() {
  const { session } = useAuth()
  if (session === undefined) return null
  return session ? <AppShell /> : <div className="min-h-screen bg-background"><Outlet /></div>
}

export default function App() {
  useNewVersionNotice()
  // The outer ErrorBoundary is the backstop: an error outside a page (header, sign-in) shows
  // a message instead of a blank screen. Pages have their own inside AppShell.
  return (
    <ErrorBoundary>
    <BrowserRouter>
      <Toaster position="bottom-right" richColors />
      <AuthProvider>
        <Suspense fallback={null}>
          <Routes>
            <Route path="/" element={<Login />} />
            {/* Signed-in pages share the header and the tab navigation. */}
            <Route
              element={
                <ProtectedRoute>
                  <AppShell />
                </ProtectedRoute>
              }
            >
              <Route path="/recipes" element={<Recipes />} />
              <Route path="/shopping" element={<Shopping />} />
              <Route path="/ordering" element={<Ordering />} />
              <Route path="/menus" element={<Menus />} />
              <Route path="/menus/:id" element={<MenuEdit />} />
              <Route path="/menus/:id/cook" element={<MenuCook />} />
              <Route path="/social" element={<Social />} />
              <Route path="/social/map" element={<FoodMap />} />
              <Route path="/people/:id" element={<Profile />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/admin/review" element={<Review />} />
            </Route>
            {/* Cooking techniques (docs/adr/0040): share links point here too, so no login needed. */}
            <Route element={<OpenShell />}>
              <Route path="/techniques" element={<Techniques />} />
            </Route>
            {/* Old address of the Recipes page (bookmarks, the installed app). */}
            <Route path="/home" element={<Navigate to="/recipes" replace />} />
            {/* Public share link (docs/adr/0020): one recipe, no login. */}
            <Route path="/r/:token" element={<SharedRecipe />} />
            <Route path="/m/:token" element={<SharedMenu />} />
            <Route path="/m/:token/:n" element={<SharedMenu />} />
            <Route path="/privacy" element={<PrivacyPolicy />} />
            <Route path="/terms" element={<TermsOfUse />} />
          </Routes>
        </Suspense>
      </AuthProvider>
    </BrowserRouter>
    </ErrorBoundary>
  )
}
