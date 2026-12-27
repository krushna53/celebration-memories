# EveryMoment: search (SEO) plan

Written 27 Dec 2026. Rankings are never guaranteed. New pages usually take weeks to be
indexed and months to rank, and broad terms ("wedding invitation maker") are held by Canva,
Adobe Express and WedMeGood. Aim for specific searches first.

## Which page is for which search

| Search | Page |
|---|---|
| wedding invitation website, digital shaadi card, wedding webpage | `/wedding-invitation-website` |
| create an invitation online, online invitation with RSVP | `/online-invitation-maker` |
| wedding invitation video, photos to video with music | `/wedding-invitation-video` |
| online RSVP, wedding RSVP on WhatsApp | `/online-rsvp` |
| birthday invitation website, 75th / first birthday invitation | `/birthday-invitation-website` |
| wedding invitation message for WhatsApp (English, Hindi, Marathi) | `/whatsapp-wedding-invitation-message` |
| Punjabi / Rajasthani / Maharashtrian wedding invitation design | `/designs/wedding` |
| wedding website samples | `/wedding/webpages` |
| free AI invitation image | `/ai-invitation-image` |

Words live in `features/seo/landing-pages.ts`. To add a page: add an entry there and copy one of the
small `app/<slug>/page.tsx` files. The sitemap, footer and llms.txt pick it up. Give each page its own
search and useful content; near-copies per city or community can hurt the whole site.

## Do once, right after deploying

1. **Google Search Console** (search.google.com/search-console): add `everymoment.in` as a Domain
   property and verify by DNS. Or use the HTML-tag method: put its code in Netlify as
   `GOOGLE_SITE_VERIFICATION` and redeploy.
2. In Search Console, open **Sitemaps** and submit `https://everymoment.in/sitemap.xml`.
3. In **URL inspection**, request indexing for the homepage and the pages in the table above.
4. **Bing Webmaster Tools** (bing.com/webmasters): import the site from Search Console.
5. **Google Business Profile** for Krushna Web Works, if it meets customers in person or serves an
   area. Link to everymoment.in.

## Every month

- **Links from other sites** matter most now. Ask for them honestly: krushna53.com, wedding planners and
  photographers you work with, the wedding exhibition's exhibitor list, startup and wedding directories.
  Never buy links.
- **Real reviews** from real hosts, with their permission.
- **YouTube:** short screen recordings titled like searches ("How to make a wedding invitation website"),
  with the matching page linked in the description.
- **Social posts** should link to the matching page, not always the homepage.
- **Search Console > Performance:** find searches at positions 8 to 20 and improve that page first.

## Not claimed yet, because it isn't ready

- **"Wedding reel maker":** the slideshow video is landscape (1280x720). A vertical 9:16 option is needed
  before a page can honestly target reels.
- **Guest Reels:** untested end to end.
- **Vendor directory:** the five public vendors are samples from `scripts/seed-marketplace-demo.mjs`, so they
  and empty directory pages are kept out of search. A page becomes indexable when a real vendor is approved.
- **Christian weddings in Mumbai:** the page exists on the `christian-celebrations` branch, not yet live.
