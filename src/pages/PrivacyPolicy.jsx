import { Link } from 'react-router-dom'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'

export default function PrivacyPolicy() {
  return (
    <div className="min-h-screen bg-background p-6 max-w-2xl mx-auto">
      <div className="mb-6">
        <Button variant="ghost" asChild>
          <Link to="/">← Back</Link>
        </Button>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">Privacy Policy</CardTitle>
          <p className="text-sm text-muted-foreground">
            Last updated: December 2026 · See also the <Link to="/terms" className="underline">Terms of use</Link>
          </p>
        </CardHeader>
        <CardContent className="space-y-6 text-sm text-foreground leading-relaxed">
          <section>
            <h2 className="font-semibold text-base mb-2">What we collect</h2>
            <p>
              When you sign in with Google, we receive and store your <strong>name</strong>,{' '}
              <strong>email address</strong>, and <strong>profile picture URL</strong> from
              Google. We do not receive or store your Google password.
            </p>
            <p className="mt-2">
              If you sign in with a one-time code instead, we store only your <strong>email address</strong>{' '}
              (and the name you choose in the app). We email you a 6-digit code, valid for 10 minutes; it is not kept after it
              is used or expires. We do not store a password, because there is none.
            </p>
          </section>

          <section>
            <h2 className="font-semibold text-base mb-2">Why we collect it</h2>
            <p>
              Your name and profile picture are used to attribute recipes you upload to the
              catalogue (e.g. "Uploaded by Jane"). Your email address is used to identify
              your account, to send you the sign-in code if you use that way to sign in, and to control access to the app.
              Only invited email addresses can sign in, and the answer on the login page is the same whether or not an
              address is invited.
            </p>
          </section>

          <section>
            <h2 className="font-semibold text-base mb-2">Recipes you upload</h2>
            <p>
              Recipe PDFs you upload are stored on Supabase. The recipe, its cover and step pictures are shared with the other members of the app; the original PDF can be opened only by you and the app's admins. To read a
              recipe (its name, ingredients, steps and nutrition), the PDF is sent to Google's Gemini API. Where a card
              doesn't print nutrition values, Gemini estimates them from the ingredients; estimates are marked as such.
            </p>
            <p className="mt-2">
              In the same step Gemini also looks for other people&apos;s contact or account details (a name with an address,
              a phone number, an email address, an order or account number). If it finds some, the upload is rejected and
              its files are deleted at once, and you are asked to upload a copy without them. A recipe&apos;s author or a
              brand does not count. Nothing about this check is stored except that the upload was rejected.
            </p>
            <p className="mt-2">
              You can also add a recipe by pasting a link. Our server (not your browser) then fetches that page, and
              its recipe or text is sent to Gemini to read it; the recipe site sees our server, not you. The page's main
              photo is stored as the recipe's cover, and the recipe links back to the original page. The photos taken from the
              page (cover and step photos) are also sent to Gemini to check them for nudity, sexual content, graphic violence
              and hateful symbols before they are kept; if they are flagged, an admin reviews the recipe.
            </p>
            <p className="mt-2">
              You can also add a recipe from up to 4 photos of cookbook pages. Your browser shrinks them and removes
              everything stored inside the files (such as where and when they were taken) before uploading. The photos
              are stored with the recipe and, like the cover, the other members of the app can see them; they are sent to
              Google&apos;s Gemini API to read the recipe and, if printed, the book&apos;s title and page.
            </p>
            <p className="mt-2">
              You can also add a recipe from a cooking video you saved (an MP4, MOV or WebM of up to 2 minutes and 50 MB). The
              video goes to private storage that only you, the app&apos;s admins and the server can open, and the server sends
              it to Google&apos;s Gemini API, which watches and listens to it (it may show or record people and voices) to write the
              recipe. Gemini also checks it, like a PDF, for unacceptable content and for other people&apos;s personal details. The
              video is deleted from our storage and from Gemini as soon as the recipe is made, or fails or is rejected; a leftover
              is deleted within a day, and Google removes any file it still holds after 48 hours. Only the recipe is kept; nobody else
              sees the video. If your browser can play the video, you can pick one still from it as the recipe&apos;s cover photo; the
              still is made in your browser and kept like any other cover photo, and it is the only part of the video that is kept. If you type a caption, it is held for a few seconds so the server can read it with the video, and is
              then cleared; it is not kept. The creator name you may add (a name or handle, never a link) is kept with the recipe and
              shown as &quot;Video by …&quot;. Amounts the video never gives are estimated by Gemini, from what it sees or from what it knows of the dish, and marked with a ~. You can add 5
              videos a day.
            </p>
            <p className="mt-2">
              You can edit a recipe&apos;s name, ingredients and times. On a recipe you added, your edit can replace it
              for everyone. On anyone else&apos;s recipe, your edit is saved as your own copy, stored with your name; only
              you and the people in your household see it, unless you share it with friends. A copy keeps showing the
              original&apos;s cover and photos while the original exists.
            </p>
          </section>

          <section>
            <h2 className="font-semibold text-base mb-2">Recipes you cook</h2>
            <p>
              When a recipe page stays open on your screen the way it does while cooking (for example with Keep screen
              on, or for about 15 minutes with taps or scrolls now and then), the app notes that you may have cooked it.
              It only measures this on the recipe page itself, and it does not keep a history of what you looked at: it
              stores the recipe, the date, how it was noticed and a few numbers behind it (minutes on screen, phone or
              computer). Later we ask you to confirm, with an optional rating and comment; a No removes it. Recipes show
              how often they were cooked and their average rating as totals only, and your household sees how often
              you cooked them. This is kept until you or the recipe are deleted.
            </p>
          </section>

          <section>
            <h2 className="font-semibold text-base mb-2">Households</h2>
            <p>
              Each account belongs to a household (to begin with, a household of just you). Your shopping list, the
              recipes you pick and the quantities you adjust belong to your household, so everyone in it sees the same
              list. The same goes for this week&apos;s recipes: the recipes, servings and swaps saved when your list is
              sent to Albert Heijn or when someone saves them, kept until the next save.
            </p>
          </section>

          <section>
            <h2 className="font-semibold text-base mb-2">Friends and sharing</h2>
            <p>
              You can invite someone by email. We store their email address, who invited them and when, so they can
              sign in; an invite that isn't used within 30 days, or that you take back, is deleted. When they sign in,
              you become friends. You can also ask someone who already uses the app to be your friend, and remove a
              friend at any time. Other people using the app can find you by your name to send you a friend request;
              you can turn this off in Settings (Privacy), and they can then only add you by your email. Friends can share a recipe with you, with a short note; a share includes only the
              recipe, never your shopping list, staples or Albert Heijn data. Shares are deleted when the
              sender or recipient deletes them or their account.
            </p>
            <p className="mt-2">
              You can make groups of your friends. Everyone in a group sees its name and the names and pictures of
              everyone in it, including people they are not friends with. Only the person who made a group can add or
              remove people; you can leave a group at any time. We store the group&apos;s name, who is in it and when
              they were added, until the group is deleted or you leave it or delete your account. Comments you post
              on a recipe in a group are seen only by that group&apos;s members; they stay in the group if you leave it,
              and are deleted when you or the group&apos;s creator delete them, or with the group or your account.
            </p>
            <p className="mt-2">
              The app refuses a comment that contains an email address or a phone number; this check runs in your browser
              and nothing is stored.
            </p>
            <p className="mt-2">
              Comments you post for <strong>Everyone</strong> on a recipe are seen by everyone who uses the app, with
              your name. You, the person who added the recipe, or an admin can delete them; they are also deleted with
              the recipe or your account. The person who added a recipe sees new comments on it as alerts on their
              Social tab; we only store when they last looked at their alerts.
            </p>
            <p className="mt-2">
              You can report someone else&apos;s recipe, with a reason. We store who reported it, the reason and when; only
              admins can see it, and the person who added the recipe is not told who reported it. One report hides the
              recipe until an admin decides to keep it or remove it. You can send up to 10 reports a day. Reports are
              deleted with the recipe or your account.
            </p>
            <p className="mt-2">
              You can report the same way someone else&apos;s food photo, photo of a cooked result or public comment. We store the same things,
              only admins can see them, and the owner is not told who reported. A reported photo or comment is hidden
              from everyone except its owner and the admins until an admin decides to keep it or remove it. The same
              limit of 10 reports a day covers all reports. Reports are deleted with the photo, the comment or your account.
            </p>
            <p className="mt-2">
              When an admin removes something that was reported, they may also suspend the account of the person who
              added it. We store that the account is suspended, who suspended it, when, and an optional note, and we
              block that account from signing in. Only admins can see this. The suspended person is not emailed; the
              login page tells them the account is suspended. While an account is suspended, what it added is hidden
              from everyone except the admins. An admin can lift the suspension, which deletes this record. The record
              is also deleted with the account.
            </p>
          </section>

          <section>
            <h2 className="font-semibold text-base mb-2">Profile pages</h2>
            <p>
              Every signed-in member can open a page for any other active member. It shows their name, profile
              picture and the month they joined, the recipes they added (never edited copies), their food photos, three
              numbers (recipes, photos and places) and their recent public comments. Each list and number covers only
              what you could already see, so two people can see different numbers on the same page. It never shows
              their email, shopping lists, cooking history or ratings, friends, groups, group comments or how often a
              photo was viewed. A suspended person has no page. Profile pages store nothing new, and opening one
              records nothing: no visit is logged and nobody is told who looked. There are no profile settings.
            </p>
          </section>

          <section>
            <h2 className="font-semibold text-base mb-2">Share links</h2>
            <p>
              When you make a share link to a recipe, we store the link&apos;s secret code, the recipe, who made it, and
              when it was made, ends or was stopped. A link works for 30 days. We delete it 30 days after it ends or you
              stop it, and with the recipe or your account. Anyone with the link sees the recipe without signing in: its
              name, cover photo, times, servings, ingredients, steps and nutrition, and the protein swap options saved for it
              (vegetarian, vegan or half and half) that Gemini wrote about the recipe, which hold nothing about people. A
              visitor switches between them in their own browser and nothing is stored. They never see the original PDF,
              other photos or comments. The box that invites them to join shows only your first name.
            </p>
            <p className="mt-2">
              When someone opens a link page, our hosts (Vercel and Supabase) see their IP address, like any website.
              To stop abuse we count requests per address: we keep only a one-way hash of the address with the kind of
              request and the time, never the address, and delete it after a day. The page reads the browser&apos;s
              language on the visitor&apos;s own device only, to start on US or metric units.
            </p>
            <p className="mt-2">
              A visitor can type their email address to ask for an invitation. We treat that as an invite from the
              person who shared the link: we store the address as described under Friends and sharing and email the
              invitation (through Resend) with that person&apos;s name. If we cannot invite the address, for example
              because the sharer has used their five invitations for the day, it is not kept. The page gives the same
              answer whether or not the address already has an account.
            </p>
            <p className="mt-2">
              When a recipe link or a menu link is pasted into a chat app (WhatsApp, iMessage, Slack…), the app fetches the
              link to show a preview card. Our hosting (a small function on Vercel) then answers with the recipe&apos;s or
              menu&apos;s name, a short line (servings and times, or the number of recipes and guests) and its photo (for a menu, a collage of up to
              four dish photos): what anyone with the link sees on the page, never your name, the note on a menu, the PDF or other
              photos. A wrong, ended or stopped link gets the ordinary Apicius card. Some chat apps fetch the link on
              their own servers and may keep the preview for a while: stopping a link cannot take back a preview that was already made.
            </p>
          </section>

          <section>
            <h2 className="font-semibold text-base mb-2">Menus</h2>
            <p>
              A menu is a named list of recipes with a course for each, a number of guests and an optional note. It
              belongs to your household: everyone in it sees and edits it, and anyone in it can make or stop its link. We store the name
              and note you type, the recipes, their courses and order, the protein swap you chose for a recipe (if any), who made the menu and when it
              was changed. A menu holds nothing else about you, and what you type in the name and note is visible to anyone with the link, so
              keep it free of personal details. Adding a menu to the shopping list works like adding its recipes one by one.
            </p>
            <p className="mt-2">
              A menu link works like a recipe share link (see Share links): a secret code, the menu, who made it and when it was made,
              ends or was stopped; 30 days; deleted 30 days after it ends or is stopped, and with the menu or your account.
              Anyone with it, without signing in, sees the menu&apos;s name, note, guest count and its recipes in the same way as a recipe
              link, and can open each one. They see only your first name, in the box that invites them to join, and never your household or the other recipes. Visitors, the request
              counts and asking for an invitation from the page are handled as for recipe links; the invitation comes from the person who made
              the link. Deleting a menu removes its link at once.
            </p>
            <p className="mt-2">
              &ldquo;Cook this menu&rdquo; puts the menu&apos;s recipes in one plan: a combined prep list, a timeline back from a serving time and
              the steps. It uses the same recipes and swaps as the menu and the link page, and stores nothing new on our servers.
              The ticks you make, the guest count and the serving times you type stay in your browser on that device (local storage)
              and are never sent to us. On a menu link page the same holds for the visitor.
            </p>
          </section>

          <section>
            <h2 className="font-semibold text-base mb-2">&quot;I cooked this&quot; (optional)</h2>
            <p>
              The <strong>I cooked this</strong> button on a recipe page lets you say right away that you cooked it. A tap
              is stored like a confirmed cook (see above): the recipe, the date and that you tapped it, so it counts in how
              often the recipe was cooked and in your household&apos;s count. Several taps on the same day count once.
              In the same sheet you can add a star rating, a comment and up to 3 photos of the result. All three are
              optional.
            </p>
            <p className="mt-2">
              Your comment is posted for <strong>Everyone</strong> on the recipe, with your name, like any public comment
              (see Comments). Your rating counts in the recipe&apos;s average, shown as a total only.
            </p>
            <p className="mt-2">
              Your browser makes smaller copies of each photo and removes everything stored inside the files (camera, time,
              location) before uploading; only those copies are stored, in private storage. Unlike food photos, these have
              no place and no choice of who sees them: once checked, <strong>anyone who can see the recipe can see the
              photo</strong>, shown without your name, in a &quot;Cooked by&quot; strip on the recipe page. Until it is checked, only you see it.
              Gemini checks each photo for nudity, sexual content, graphic violence, hateful symbols and personal
              documents (such as identity documents, bank cards or bills); the small copy of the photo is sent to Google
              with no name or account details, and Gemini is not asked what is in the photo or who is in it. A photo that
              fails is held for an admin to review, and only you and the admins can see it until they decide.
            </p>
            <p className="mt-2">
              You can delete your own photos (not while one is held). You can report someone else&apos;s the same way as a
              food photo. Photos, ratings and comments are deleted with the recipe, or with your account, and their files
              with them. Photos of results do not appear on profile pages.
            </p>
          </section>

          <section>
            <h2 className="font-semibold text-base mb-2">Food photos (optional)</h2>
            <p>
              You can add photos of food you have eaten. Your browser makes smaller copies and removes everything
              stored inside the files (camera, time, exact location) before uploading; only those copies are stored,
              in private storage. For each photo we keep where it was eaten, the date it was taken and who can see
              it: your friends (the default; you can choose only you in Settings), one of your groups, or only you.
              You can change this later or delete the photo. Gemini also checks each photo for identity documents, bank
              cards, bills and readable contact details; a photo that shows one is held for an admin to review before
              anyone else sees it. It does not look at faces. If you leave a group or are removed from it, your
              photos shared with that group become visible only to you.
            </p>
            <p className="mt-2">
              After you add a photo, its small copy and the name of its place (for example &quot;Bangkok, Thailand&quot;;
              never the exact location) are sent to Google&apos;s Gemini API to suggest the dishes it could be, up to 3 for each plate and up to 6 plates (only
              the food is asked about; nothing about you is sent). Only you see the suggestions. The most likely one is
              shown on the photo as an &quot;AI estimate&quot; to whoever can see the photo, until you keep it, replace it
              with another or your own, or remove it. You can add, change or remove each dish yourself. When you ask for recipes for one of a photo&apos;s dishes, only that dish
              (name, cuisine, country) is sent to Gemini, which searches Google for recipe pages; Google keeps that
              search for up to 30 days to build the results. The results are shown to you and not stored. A recipe you
              add for a photo is linked to it, and whoever can see the photo sees that link. The same look also checks the photo for nudity, sexual content, graphic violence and hateful symbols. Until that check has passed, only you can see the photo. If it is flagged, an admin reviews it and you see &quot;Under review&quot;.
            </p>
            <p className="mt-2">
              When you open a photo that someone else took, we note that you viewed it, once, so the photo can show how
              many people have viewed it (for example &quot;Viewed by 3 people&quot;). Everyone who can see the photo sees
              that number. Nobody, not even the photo&apos;s owner, can see who the people are. Your own views of your
              own photos are not counted. These notes are deleted with the photo or your account.
            </p>
            <p className="mt-2">
              People who can see a photo can comment on it (up to 500 characters; not on photos only you can see).
              A comment is shown to everyone who can see the photo, with the commenter&apos;s name and the time, and
              &ldquo;edited&rdquo; if it was changed; we keep only the latest text. The commenter, the photo&apos;s owner, an
              admin or, for a photo shared with a group, the group&apos;s creator can delete a comment. The photo&apos;s owner
              sees new comments as alerts on their Social tab; we only store when they last looked at their alerts. A
              reported comment is hidden as described under Reports. Comments are deleted with the photo or the
              commenter&apos;s account.
            </p>
            <p className="mt-2">
              The place is the nearest city unless you choose an exact spot (for example a restaurant). To find the
              city, your browser sends our server the photo&apos;s location rounded to about 10 km; our server asks
              Geoapify, a place search service with data centres in the EU, for the city there. The exact location
              never leaves your device unless you pick an exact spot. When you search for a place by name, the words
              you type go the same way. Geoapify sees our server, not you, and nothing about who you are; we keep
              the cities found (without who asked) for 30 days and don&apos;t keep what you type. Place names come
              from OpenStreetMap (&copy; OpenStreetMap contributors).
            </p>
            <p className="mt-2">
              The food map shows the photos you may see on a world map. Your browser loads the map itself from
              Protomaps, which sees which areas of the map you look at and your IP address, but not the photos or who
              you are. Map fonts and icons come from our own site.
            </p>
          </section>

          <section>
            <h2 className="font-semibold text-base mb-2">Albert Heijn link (optional)</h2>
            <p>
              Your household&apos;s owner can switch on Albert Heijn on the Automated ordering tab (we record who did
              and when, and when your household first opened the weekly preview). You can then choose to link your
              AH account there. The app then stores an <strong>encrypted AH login token</strong>, when it was linked and when it
              was last used. We never see or store your AH password: you log in on Albert Heijn's own page.
            </p>
            <p className="mt-2">
              The token is used only to read your household's AH shopping list and to add items to it. The list is
              read when someone in your household opens this week's preview, to show what would change; it is shown
              on their screen and not stored by the app. When the preview is sent to AH (by the household owner, and
              only after confirming), the app adds or raises those items on your AH list and keeps a record of that
              send for 12 weeks: which items it added, raised or unticked, the quantities and whether each one reached
              AH. Everyone in your household can see these records. The app never removes items, and never places orders or
              makes payments: you check out in the AH app yourself. Albert Heijn receives the list items the app adds
              to your account. The token is encrypted with a key that is kept outside our
              database.
            </p>
            <p className="mt-2">
              With the link on, your household can also keep a list of <strong>staples</strong>: things you buy
              regularly, how many and how often. To find them, the app searches AH's product range through your link
              (search words are first sent to Google's Gemini API to put them into Dutch; when you use "Suggest AH
              products", Gemini also searches Google for the ingredient name at Albert Heijn; nothing about you is sent)
              and keeps the product details it sees (name, pack size, price, photo link), which contain nothing about you. Product
              photos are loaded by your browser straight from Albert Heijn's image server, which therefore sees your IP
              address, like any website you visit; the app does not tell it which page you are on. Staples
              belong to your household, everyone in it can see and change them, and they are deleted when you remove
              them or the household is deleted. The same goes for <strong>mapped ingredients</strong>: which AH
              product your household buys for a recipe ingredient, or that you always have it at home.
            </p>
            <p className="mt-2">
              Linking is based on your consent. You can withdraw it at any time by unlinking on the Automated ordering tab, which deletes
              the token immediately. We keep a log of linking, unlinking and token refreshes (who and when, never
              tokens or shopping contents) for 12 months.
            </p>
          </section>

          <section>
            <h2 className="font-semibold text-base mb-2">How long we keep it</h2>
            <p>
              Your data is retained for as long as your account is active. If you request
              deletion, your account and all associated data will be removed within 30 days.
              An Albert Heijn login token is kept only until you unlink, and is deleted together
              with your household. The log of AH link events is kept for 12 months. Unused invites are deleted
              once they expire (30 days) or are taken back. Share links and menu links are deleted 30 days after they end or are
              stopped; the request counts for share-link pages are deleted after a day. Food photos and photos of cooked results are kept until you delete them or your
              account (results photos also go with their recipe); a photo shared with a group becomes visible only to you if the group is deleted.
            </p>
          </section>

          <section>
            <h2 className="font-semibold text-base mb-2">Cookies and tracking</h2>
            <p>
              We do not use tracking cookies or analytics. Your login session is stored in
              your browser's local storage to keep you signed in — this is necessary for
              the app to function and is not used for tracking.
            </p>
          </section>

          <section>
            <h2 className="font-semibold text-base mb-2">Your rights (GDPR)</h2>
            <p>
              You have the right to access, correct, or delete the data we hold about you, and to
              withdraw consent for the Albert Heijn link at any time. To make a request, email{' '}
              <a href="mailto:apicius_trash@proton.me" className="underline">
                apicius_trash@proton.me
              </a>
              . We will respond within one month.
            </p>
          </section>

          <section>
            <h2 className="font-semibold text-base mb-2">Data storage</h2>
            <p>
              Your data is stored on{' '}
              <a href="https://supabase.com" className="underline" target="_blank" rel="noreferrer">
                Supabase
              </a>
              , a hosted PostgreSQL database provider. Data is stored in the EU (West EU, Ireland).
              The app itself is hosted on Vercel, and uploaded recipe PDFs are read by Google's
              Gemini API, which also suggests the dish in your food photos, checks photos of your cooked results for content that is not allowed, and, if you use the pantry photo on the Recipes tab, lists the food in the photos you choose (they are sent once, only to Gemini, and are not kept; nobody else can see them), and, if you ask for dish ideas, suggests dishes from the ingredient names you have chosen, plus the cuisine, time and diet if you pick them (sent once, only to Gemini, and not kept). Place names for food photos are looked up with Geoapify, in the EU. Sign-in codes are also sent through Resend (they hold the code and a short fixed message; nothing else about you). When something is reported, the admins get an email through Resend that says only that a report was made; it holds no names or content. When you invite someone, or someone asks for an invitation from your share link, we email the address through Resend: it says who invited them (your name), has a login link and describes the app. We send it once per invite.
            </p>
          </section>
        </CardContent>
      </Card>
    </div>
  )
}
