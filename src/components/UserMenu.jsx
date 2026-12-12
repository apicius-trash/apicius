import { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { FileText, ShieldAlert, ShieldCheck, Thermometer, Ruler, Scale, Settings as SettingsIcon, User } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

function getInitials(fullName, email) {
  if (fullName) {
    const parts = fullName.trim().split(' ')
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
    }
    return parts[0][0].toUpperCase()
  }
  return email[0].toUpperCase()
}

export default function UserMenu() {
  const { session, signOut, isAdmin, adminMode, toggleAdminMode, unitPrefs, updateUnitPref } = useAuth()
  const [imgError, setImgError] = useState(false)
  // Flagged uploads waiting for an admin (ADR 0017). Counted when the app loads, on each change
  // of page, when the tab comes back into view and when the menu opens; a red dot on the avatar says something is waiting.
  const [flaggedCount, setFlaggedCount] = useState(0)
  const refreshFlagged = useCallback(async () => {
    if (!isAdmin) return
    const { count, error } = await supabase
      .from('recipes')
      .select('id', { count: 'exact', head: true })
      // Flagged uploads, and recipes held because someone reported them (ADR 0017).
      .or('status.eq.flagged,and(status.eq.held,reported_at.not.is.null)')
    // Held food photos wait here too (ADR 0017 step e).
    const { count: photoCount, error: photoError } = await supabase
      .from('food_photos')
      .select('id', { count: 'exact', head: true })
      .eq('check_status', 'held')
    // Held photos of cooked dishes (ADR 0022).
    const { count: cookPhotoCount, error: cookPhotoError } = await supabase
      .from('recipe_cook_photos')
      .select('id', { count: 'exact', head: true })
      .eq('check_status', 'held')
    // And reported public comments (step f part 2).
    const { count: commentCount, error: commentError } = await supabase
      .from('recipe_comments')
      .select('id', { count: 'exact', head: true })
      .not('hidden_at', 'is', null)
    if (!error) setFlaggedCount((count ?? 0) + (photoError ? 0 : photoCount ?? 0) + (cookPhotoError ? 0 : cookPhotoCount ?? 0) + (commentError ? 0 : commentCount ?? 0))
  }, [isAdmin])
  useEffect(() => {
    if (!isAdmin) { setFlaggedCount(0); return }
    const onVisible = () => { if (document.visibilityState === 'visible') refreshFlagged() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [isAdmin, refreshFlagged])
  const { pathname } = useLocation()
  useEffect(() => { refreshFlagged() }, [pathname, refreshFlagged])
  const waiting = isAdmin && flaggedCount > 0
  const navigate = useNavigate()
  const user = session?.user
  const avatarUrl = user?.user_metadata?.avatar_url
  const fullName = user?.user_metadata?.full_name
  const email = user?.email
  const initials = getInitials(fullName, email)

  return (
    <DropdownMenu onOpenChange={(open) => { if (open) refreshFlagged() }}>
      <DropdownMenuTrigger asChild>
        <button
          aria-label={`Account menu: units, admin, settings, sign out${waiting ? `. ${flaggedCount} upload${flaggedCount === 1 ? '' : 's'} waiting for review` : ''}`}
          className={`relative cursor-pointer rounded-full w-11 h-11 shrink-0 border border-input transition-opacity hover:opacity-80 focus:outline-none focus:ring-offset-2 ${adminMode ? 'ring-2 ring-primary ring-offset-2' : 'focus:ring-2 focus:ring-primary'}`}
        >
          <span className="block w-full h-full rounded-full overflow-hidden">
          {avatarUrl && !imgError ? (
            <img
              src={avatarUrl}
              alt={initials}
              className="w-full h-full object-cover"
              onError={() => setImgError(true)}
            />
          ) : (
            <span className="w-full h-full bg-muted flex items-center justify-center text-foreground text-sm font-bold">
              {initials}
            </span>
          )}
          </span>
          {waiting && (
            <span
              aria-hidden="true"
              className="absolute -top-0.5 -right-0.5 h-3 w-3 rounded-full bg-destructive ring-2 ring-background"
            />
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48 animate-none" style={{ opacity: 1 }}>
        <DropdownMenuLabel className="font-normal">
          <div className="flex flex-col space-y-1">
            {fullName && <p className="text-sm font-semibold">{fullName}</p>}
            <p className="text-xs text-muted-foreground">{email}</p>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {isAdmin && (
          <DropdownMenuItem className="cursor-pointer gap-2" onClick={toggleAdminMode}>
            <ShieldCheck className={`h-4 w-4 ${adminMode ? 'text-primary-text' : 'text-muted-foreground'}`} />
            <span>Admin mode {adminMode ? 'on' : 'off'}</span>
          </DropdownMenuItem>
        )}
        {/* In admin mode always; otherwise only when something is waiting, so the red dot leads somewhere. */}
        {isAdmin && (adminMode || waiting) && (
          <DropdownMenuItem className="cursor-pointer gap-2" onClick={() => navigate('/admin/review')}>
            <ShieldAlert className={`h-4 w-4 ${waiting ? 'text-destructive' : 'text-muted-foreground'}`} />
            <span>Review uploads{waiting ? ` (${flaggedCount})` : ''}</span>
          </DropdownMenuItem>
        )}
        {isAdmin && <DropdownMenuSeparator />}
        <DropdownMenuItem className="cursor-pointer gap-2" onClick={() => navigate(`/people/${user.id}`)}>
          <User className="h-4 w-4 text-muted-foreground" />
          <span>My profile</span>
        </DropdownMenuItem>
        <DropdownMenuItem
          className="cursor-pointer gap-2"
          onSelect={(e) => e.preventDefault()}
          onClick={() => updateUnitPref('temperature_unit', unitPrefs.temperature_unit === 'F' ? 'C' : 'F')}
        >
          <Thermometer className="h-4 w-4 text-muted-foreground" />
          <span>Temperature: °{unitPrefs.temperature_unit}</span>
        </DropdownMenuItem>
        <DropdownMenuItem
          className="cursor-pointer gap-2"
          onSelect={(e) => e.preventDefault()}
          onClick={() => updateUnitPref('volume_unit', unitPrefs.volume_unit === 'us' ? 'metric' : 'us')}
        >
          <Ruler className="h-4 w-4 text-muted-foreground" />
          <span>Volume: {unitPrefs.volume_unit === 'us' ? 'US' : 'Metric'}</span>
        </DropdownMenuItem>
        <DropdownMenuItem
          className="cursor-pointer gap-2"
          onSelect={(e) => e.preventDefault()}
          onClick={() => updateUnitPref('mass_unit', unitPrefs.mass_unit === 'us' ? 'metric' : 'us')}
        >
          <Scale className="h-4 w-4 text-muted-foreground" />
          <span>Mass: {unitPrefs.mass_unit === 'us' ? 'US' : 'Metric'}</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="cursor-pointer gap-2" onClick={() => navigate('/settings')}>
          <SettingsIcon className="h-4 w-4 text-muted-foreground" />
          <span>Settings</span>
        </DropdownMenuItem>
        <DropdownMenuItem className="cursor-pointer gap-2" onClick={() => navigate('/terms')}>
          <FileText className="h-4 w-4 text-muted-foreground" />
          <span>Terms of use</span>
        </DropdownMenuItem>
        <DropdownMenuItem className="cursor-pointer gap-2" onClick={() => navigate('/privacy')}>
          <ShieldCheck className="h-4 w-4 text-muted-foreground" />
          <span>Privacy Policy</span>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" className="cursor-pointer" onClick={signOut}>
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
