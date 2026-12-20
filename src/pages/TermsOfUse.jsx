import { Link } from 'react-router-dom'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { TERMS_VERSION } from '@/lib/terms'

// Terms of use (3 Dec 2026; checks, reports and suspension added 10 Dec; share links 12 Dec; cooking videos 20 Dec). When this text changes, change TERMS_VERSION in src/lib/terms.js
// to the date of the change: everyone is then asked to accept again.
export default function TermsOfUse() {
  return (
    <div className="min-h-screen bg-background p-6 max-w-2xl mx-auto">
      <div className="mb-6">
        <Button variant="ghost" asChild>
          <Link to="/">← Back</Link>
        </Button>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">Terms of use</CardTitle>
          <p className="text-sm text-muted-foreground">Last updated: {TERMS_VERSION}</p>
        </CardHeader>
        <CardContent className="space-y-6 text-sm text-foreground leading-relaxed">
          <section>
            <h2 className="font-semibold text-base mb-2">What Apicius is</h2>
            <p>
              A free, non-commercial recipe app run by two friends for friends. You can collect recipes from PDF recipe
              cards, recipe web pages, photos of cookbook pages and cooking videos you saved; plan the week and get one shopping list; optionally
              send that list to your Albert Heijn account; and share recipes, comments and food photos with friends and
              groups.
            </p>
          </section>

          <section>
            <h2 className="font-semibold text-base mb-2">Who sees what you add</h2>
            <p>
              The recipe catalogue is shared: every recipe you add, with its cover, step and cookbook page photos and
              comments, can be seen by everyone who uses the app. The original PDF can be opened only by you and the
              app's admins. Food photos are seen only by the people you choose
              (friends, a group, or only you). Your shopping list, staples and Albert Heijn link belong to your
              household.
            </p>
          </section>

          <section>
            <h2 className="font-semibold text-base mb-2">Share links</h2>
            <p>
              On a recipe&apos;s Share panel you can make a link to it. Anyone who has the link can open that recipe
              without an account: its name, cover photo, times, ingredients, steps and nutrition. They do not see the
              original PDF, comments or anything about you; the page only says a friend shared it. A link works for 30
              days and you can stop it at any time. Stopping it keeps new people out; it cannot take back what someone
              has already seen or saved.
            </p>
            <p className="mt-2">
              Treat a link like a public page: only make links to recipes you may share, and only pass them to people
              you want to see them. A recipe&apos;s links stop working if it is reported and held, removed, or its owner
              is suspended. Someone who opens a link can ask for an invitation with their email address. That counts
              as one of your five invitations a day, and the invitation email says you invited them.
            </p>
          </section>

          <section>
            <h2 className="font-semibold text-base mb-2">Only upload what you may share</h2>
            <p>Because the catalogue is shared, only add material you have the right to share with the other users. Do not upload:</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>copyrighted material you are not allowed to share, such as scans of whole cookbooks or magazines, recipes from paid services, or other people&apos;s photos;</li>
              <li>more of a cookbook than the page or two of a recipe you cook, and always with the book&apos;s title so it is credited;</li>
              <li>cooking videos you are not allowed to use: only upload videos you made, or have permission to use (the app does not fetch videos from other sites);</li>
              <li>photos of other people without their permission, or anyone else&apos;s personal details;</li>
              <li>anything illegal, hateful or offensive.</li>
            </ul>
            <p className="mt-2">
              Recipes added from a link always point back to the original page. Recipe cards from meal-kit boxes you
              received are fine to add for your own cooking.
            </p>
          </section>

          <section>
            <h2 className="font-semibold text-base mb-2">Checks, reports and removal</h2>
            <p>
              Uploads are checked automatically by Google&apos;s Gemini for content that is sexual, violent, hateful or
              dangerous. Anything it flags is kept out of sight until an admin has looked at it. Recipes, food photos and
              public comments have a Report button: use it for anything that breaks these terms. A reported item is hidden from everyone except its owner and the admins until an admin decides to
              keep it or remove it, and the admins are emailed that a report was made. The owner is not told who
              reported it.
            </p>
            <p className="mt-2">
              If an admin removes something because it breaks these terms, the admin may also suspend the account of
              the person who added it. A suspended account cannot sign in, and what it added is hidden from other
              people. An admin can lift a suspension. Admins decide case by case; we do not remove or suspend
              automatically.
            </p>
          </section>

          <section>
            <h2 className="font-semibold text-base mb-2">If something of yours is here</h2>
            <p>
              If you think something in the app uses your work without permission, email us (below) with a link or the
              recipe name and we will take it down. We may remove any content, or an account, that breaks these terms.
            </p>
          </section>

          <section>
            <h2 className="font-semibold text-base mb-2">AI features</h2>
            <p>
              Google&apos;s Gemini reads your uploads and suggests nutrition values, protein swaps, dishes and recipes.
              From a cooking video it also works out amounts that are not said or shown; those are marked with a ~.
              These can be wrong. Check ingredients, allergens and cooking times yourself before you rely on them.
            </p>
          </section>

          <section>
            <h2 className="font-semibold text-base mb-2">Albert Heijn</h2>
            <p>
              Linking Albert Heijn is optional. This app is not made by or connected with Albert Heijn. It only adds
              items to your AH shopping list; you check the list, choose a time slot and pay in the AH app yourself, and
              you are responsible for what you order. AH can change or stop its service at any time, and we may switch
              the link off.
            </p>
          </section>

          <section>
            <h2 className="font-semibold text-base mb-2">No guarantees</h2>
            <p>
              The app is provided as it is, for free, without any guarantee that it works or keeps working, and we may
              change or stop it. How we handle your data is in the{' '}
              <Link to="/privacy" className="underline">Privacy Policy</Link>. When these terms change, we ask you to
              accept them again.
            </p>
          </section>

          <section>
            <h2 className="font-semibold text-base mb-2">Contact</h2>
            <p>
              <a href="mailto:apicius_trash@proton.me" className="underline">apicius_trash@proton.me</a>
            </p>
          </section>
        </CardContent>
      </Card>
    </div>
  )
}
