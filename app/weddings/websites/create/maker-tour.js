const SEEN = "em-website-maker-tour-seen";

/** The website maker's walkthrough: the buttons over the preview first, then the form. Plays once per browser. */
export function makerTour({ price, unpaid, live, saveLabel }) {
  return [
    { href: "hint", title: "Edit on the page itself", description: "Tap any text or photo in the preview and change it right there. The red pencil on a section opens everything in it." },
    { href: "bar-design", title: "Design", description: "Switch between Sacred Garden, Royal Elephant and Curtain Card any time. Your details stay." },
    { href: "bar-opening", title: "Opening", description: "What guests see first: curtains, an envelope, a wax seal, or straight to the invitation. Pick one and it plays." },
    { href: "bar-music", title: "Music", description: "Keep the design's music, upload your own song, or turn it off." },
    { href: "bar", title: "Everything else", description: "These buttons are for what you can't tap on the page, such as your website link or a hashtag." },
    { href: "form", title: "Prefer a form?", description: "Every detail is here too: names, families, date, functions, venue and photos. The page and the form always match." },
    { href: "preview", title: "See it as a guest", description: "Plays your invitation full screen, from the opening." },
    { href: "save", title: unpaid ? "Pay and publish" : saveLabel, description: unpaid
      ? `When it looks right, pay ${price} to choose your web address and publish. Not ready yet? Save draft keeps your work in your account.`
      : live ? "Your changes go live on your website straight away." : "Keeps your design." },
  ];
}

export function tourSeen() {
  try { return window.localStorage.getItem(SEEN) === "1"; } catch { return false; }
}
export function markTourSeen() {
  try { window.localStorage.setItem(SEEN, "1"); } catch {}
}
