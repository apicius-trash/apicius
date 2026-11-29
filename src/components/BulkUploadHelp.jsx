import { HelpCircle } from 'lucide-react'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

// "How to add many photos" for the Food photos card (docs/adr/0012): step-by-step ways to get
// many food photos into the app WITH their locations, per photo app. Screenshots are in
// public/help/food-photos (personal details blurred; the numbered badges match the steps).
// Why these routes: phones strip locations from photos picked in a browser on Android (and,
// unless Location is on under Options, on iPhone), so the ways below go through an album
// download, an export or the Files app instead.

const IMG = '/help/food-photos/'

const GUIDES = [
  {
    id: 'google',
    label: 'Google Photos',
    intro: 'On a computer. This is also the best way for photos on an Android phone.',
    steps: [
      { text: <>Open <b>photos.google.com</b> on a computer and search <b>food</b>.</>, img: 'google-photos-1-search.webp' },
      { text: <>Tick the photos you want. Tick one, hold <b>Shift</b> and tick another to select everything between.</>, img: 'google-photos-2-select.webp' },
      { text: <>Click <b>+</b> → <b>Album</b>.</>, img: 'google-photos-3-album.webp' },
      { text: <>Click <b>New album</b>.</>, img: 'google-photos-4-new-album.webp' },
      { text: <>Name it <b>Food</b>.</>, img: 'google-photos-5-title.webp' },
      { text: <>Click <b>✓</b> (top left) to finish.</>, img: 'google-photos-6-done.webp' },
      { text: <>In the album, click <b>⋮</b> (top right) → <b>Download all</b>. You get a ZIP file; big albums may come as several.</>, img: 'google-photos-7-download.webp' },
      { text: <>Here: <b>Add photos</b> → choose the ZIP. No need to unzip it.</>, img: 'google-photos-8-add.webp' },
    ],
  },
  {
    id: 'mac',
    label: 'Mac Photos',
    intro: 'For iPhone photos that sync to your Mac.',
    steps: [
      { text: <>In Photos, choose <b>File → New Album</b> and call it <b>Food</b>.</> },
      { text: <>Drag your food photos into it, then click the album in the sidebar.</> },
      { text: <><b>File → Export → Export Album</b>.</>, img: 'mac-photos-3-export.webp' },
      { text: <>Set <b>Photo Kind</b> to <b>JPEG</b>, tick <b>Location Information</b>, then click <b>Export</b>.</>, img: 'mac-photos-4-options.webp' },
      { text: <>Pick a folder, for example a new “Food photos” folder on your Desktop.</> },
      { text: <>Here: <b>Add photos</b>, open that folder, press <b>Cmd + A</b> to select all, then <b>Open</b>.</> },
    ],
  },
  {
    id: 'iphone',
    label: 'iPhone',
    intro: 'Straight from your phone, using Chrome.',
    steps: [
      { text: <>In Photos, select your food photos…</>, img: 'iphone-1-select.webp' },
      { text: <>…and tap <b>Share</b>.</> },
      { text: <>Tap <b>Add to Album</b>.</>, img: 'iphone-2-add-to-album.webp' },
      { text: <>Name the new album <b>Food</b>, then tap <b>Create</b>.</>, img: 'iphone-3-new-album.webp' },
      { text: <>Open the <b>Food</b> album.</>, img: 'iphone-4-album.webp' },
      { text: <>Tap <b>•••</b> → <b>Share</b>.</>, img: 'iphone-5-share.webp' },
      { text: <>Check that it says <b>Locations Are Included</b>. If it doesn’t, tap <b>Options</b> and turn <b>Location</b> on.</>, img: 'iphone-6-save-to-files.webp' },
      { text: <>Tap <b>Save to Files</b> and pick a folder.</> },
      { text: <>Here, in Chrome: <b>Add photos</b> → <b>Choose Files</b>, open that folder and select the photos.</>, img: 'iphone-7-choose-files.webp' },
    ],
  },
  {
    id: 'android',
    label: 'Android',
    intro: null,
    steps: [
      { text: <>Android removes the location from photos you pick on the phone, for privacy. Use the <b>Google Photos</b> steps on a computer instead.</> },
      { text: <>Or add them from the phone anyway and give each one a place by hand.</> },
    ],
  },
]

function Guide({ guide }) {
  return (
    <div className="space-y-4">
      {guide.intro && <p className="text-sm text-muted-foreground">{guide.intro}</p>}
      <ol className="space-y-4">
        {guide.steps.map((step, i) => (
          <li key={i} className="space-y-2">
            <p className="flex gap-2 text-sm">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-[12px] font-bold text-primary-foreground">{i + 1}</span>
              <span className="pt-0.5">{step.text}</span>
            </p>
            {step.img && (
              <img
                src={IMG + step.img}
                alt=""
                loading="lazy"
                className="mx-auto max-h-[420px] w-auto max-w-full rounded-[12px] border border-border"
              />
            )}
          </li>
        ))}
      </ol>
    </div>
  )
}

export default function BulkUploadHelp({ className = '' }) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <button type="button" className={`inline-flex items-center gap-1 text-[13px] font-semibold text-primary-text underline underline-offset-2 ${className}`}>
          <HelpCircle className="h-4 w-4" aria-hidden="true" /> How to add many photos
        </button>
      </SheetTrigger>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>Add many photos at once</SheetTitle>
          <SheetDescription>Keep each photo’s location, so it lands on the map.</SheetDescription>
        </SheetHeader>
        <div className="space-y-5 px-4 pb-8">
          <Tabs defaultValue="google">
            <TabsList className="flex-wrap">
              {GUIDES.map(g => <TabsTrigger key={g.id} value={g.id}>{g.label}</TabsTrigger>)}
            </TabsList>
            {GUIDES.map(g => <TabsContent key={g.id} value={g.id} className="pt-3"><Guide guide={g} /></TabsContent>)}
          </Tabs>
          <div className="space-y-1 rounded-[14px] bg-muted p-3 text-[13px] text-muted-foreground">
            <p>Photos without a location can get a place by hand, or be added without one (they won’t be on the map).</p>
            <p>You can keep up to 300 food photos.</p>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}
