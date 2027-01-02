import { otherDesignsHref, weddingDesignsHref } from "@/features/weddings/preview-catalog";
import { editUnlockPriceLabel, weddingPublicationPriceLabel } from "@/lib/wedding-publication";

/**
 * The public pages written for one search each ("wedding invitation website",
 * "online RSVP"…). One entry here plus a small app/<slug>/page.tsx makes a
 * page; the sitemap, footer, llms.txt and "related" links all read this list.
 *
 * Only claim what is live. Guest Reels (untested) and vertical videos (the
 * slideshow renders 1280×720) must not be promised here. See docs/seo-plan.md.
 */
export interface LandingPageContent {
  slug: string;
  /** Short name for the footer and "related" links. */
  linkLabel: string;
  /** <title>: the search phrase first, about 60 characters. */
  title: string;
  /** Shown under the title in search results, about 155 characters. */
  description: string;
  eyebrow: string;
  heading: string;
  intro: string;
  /** "wedding" opens the wedding website editor, "event" starts the wizard. */
  start: { kind: "wedding" | "event"; label: string };
  secondary: { href: string; label: string };
  /** Pictures from the wedding design gallery, or the live sample events. */
  showcase: "wedding-designs" | "sample-events" | null;
  sections: { heading: string; body: string }[];
  steps: { title: string; body: string }[];
  /** Ready-to-copy messages (the WhatsApp page). */
  messages?: { title: string; lang: "en" | "hi" | "mr"; text: string }[];
  faqs: { q: string; a: string }[];
}

const WEDDING_PAGE: LandingPageContent = {
  slug: "wedding-invitation-website",
  linkLabel: "Wedding Invitation Website",
  title: "Wedding Invitation Website Maker for Indian Weddings",
  description:
    "Create a wedding invitation website with every function, maps, countdown, photos and RSVP. Pick a design, preview it live and share one link on WhatsApp.",
  eyebrow: "Digital shaadi invitations",
  heading: "Create your wedding invitation website",
  intro:
    "One beautiful web page for your whole wedding: haldi, mehendi, sangeet, pheras and reception, each with its own time and venue. Guests open it from WhatsApp, with no app and no login.",
  start: { kind: "wedding", label: "Create your wedding website" },
  secondary: { href: weddingDesignsHref, label: "See the designs" },
  showcase: "wedding-designs",
  sections: [
    {
      heading: "An opening guests remember",
      body: "The invitation starts with an envelope, a curtain or palace doors that open at a tap, with music. Then your names, your families and the date.",
    },
    {
      heading: "Every function in one place",
      body: "Add haldi, mehendi, sangeet, the ceremony and the reception with separate dates, times and venues. Each has a map, so nobody turns up at the wrong hall.",
    },
    {
      heading: "RSVP with headcount and meals",
      body: "Guests reply on the page: coming or not, how many adults and children, and their meal choice. You see the totals for your caterer in one dashboard.",
    },
    {
      heading: "Change it after you share it",
      body: "If a time or venue changes, update the page and everyone with the link sees the new details. A printed card or an image can't do that.",
    },
    {
      heading: "Designs for different traditions",
      body: "Choose from Punjabi, Rajasthani, Gujarati, Bengali, Maharashtrian, Telugu, South Indian and Christian styles, or a modern look, and preview it with your own names.",
    },
    {
      heading: "Already have a printed card?",
      body: "Upload a photo of it. We read the names, date and venue from the card and fill in your page, and you check it before anything goes live.",
    },
  ],
  steps: [
    { title: "Pick a design", body: "Open the samples on your phone and choose the opening and colours you like." },
    { title: "Add your details", body: "Type your names, functions, venues and photos, and watch the page change as you go." },
    { title: "Share the link", body: "Publish it and send the link on WhatsApp to your family groups and guests." },
  ],
  faqs: [
    {
      q: "How much does a wedding invitation website cost?",
      a: `You can build and preview it before paying. Publishing a design from the wedding gallery costs ${weddingPublicationPriceLabel}. The pricing page lists the plans for larger guest lists and more storage.`,
    },
    {
      q: "Do my guests need an app or an account?",
      a: "Guests don't need an app, and they don't need to log in to see the invitation. If you send each guest a personal link, they can RSVP without signing in too.",
    },
    {
      q: "Can I change the details after publishing?",
      a: `Yes. Your editing time after publishing is shown in your account, and you can reopen editing later for ${editUnlockPriceLabel}.`,
    },
    {
      q: "Will strangers find my wedding page on Google?",
      a: "No, not unless you choose to list your event publicly. Otherwise we ask search engines not to show it. Anyone you give the link to can open it.",
    },
  ],
};

const ONLINE_INVITATION_PAGE: LandingPageContent = {
  slug: "online-invitation-maker",
  linkLabel: "Online Invitation Maker",
  title: "Online Invitation Maker: Create an Invitation with RSVP",
  description:
    "Make an online invitation for a birthday, wedding, anniversary, baby shower or office event. Add the date, map and photos, share on WhatsApp and collect RSVPs.",
  eyebrow: "For any celebration",
  heading: "Create an invitation online",
  intro:
    "Choose the occasion, add the details and get an invitation page you can send to everyone. It has the date, the map, your photos and an RSVP form, so you stop answering the same questions on the phone.",
  start: { kind: "event", label: "Create an invitation" },
  secondary: { href: otherDesignsHref, label: "See sample invitations" },
  showcase: "sample-events",
  sections: [
    {
      heading: "More than a picture of a card",
      body: "An image can't take an RSVP or open a map. An invitation page does both, and it still sends as one link with a preview picture on WhatsApp.",
    },
    {
      heading: "Every kind of occasion",
      body: "Birthdays, weddings, anniversaries, baby showers, retirements, reunions, workshops, company events and memorials each start with suitable wording.",
    },
    {
      heading: "Make the artwork with AI",
      body: "Describe the look you want in a sentence and get an invitation image. You can try this free tool without an account.",
    },
    {
      heading: "A personal link for each guest",
      body: "Add your guest list or import a spreadsheet. Every guest gets their own link, and you can see who opened it and who has replied.",
    },
    {
      heading: "Keep the photos together",
      body: "Guests add photos, videos and voice messages from their phones after the event. You approve each one before it appears.",
    },
    {
      heading: "No design skills needed",
      body: "Pick a template, choose your colours and hide the sections you don't need. The page fits phones, tablets and computers.",
    },
  ],
  steps: [
    { title: "Choose the occasion", body: "Tell us what you're celebrating and what you want to make." },
    { title: "Fill in the details", body: "Add the name, date, time, venue and a few photos, then choose a template." },
    { title: "Send and track", body: "Share it on WhatsApp, by email or anywhere else, and watch the replies come in." },
  ],
  faqs: [
    {
      q: "Is the invitation maker free?",
      a: "You can build an invitation and see it before you pay. The Free plan covers one event with up to 50 guests. Paid plans add more guests, storage and team members, and the wedding gallery designs are priced separately.",
    },
    {
      q: "Do I need an account to start?",
      a: "No. You can start straight away and create an account only when you want to put your page online.",
    },
    {
      q: "How do I send the invitation on WhatsApp?",
      a: "Copy the link into any chat or group. For personal links, EveryMoment writes a message for each guest that you send from your own WhatsApp.",
    },
    {
      q: "Can I just make an invitation image?",
      a: "Yes. Choose only the invitation card when you start, or use the free AI invitation image tool.",
    },
  ],
};

const VIDEO_PAGE: LandingPageContent = {
  slug: "wedding-invitation-video",
  linkLabel: "Wedding Invitation Video",
  title: "Wedding Invitation Video Maker: Photos to Video with Music",
  description:
    "Turn your couple photos into a wedding invitation video with captions and your own music. Choose the photos, set the pace and download an MP4 to share on WhatsApp.",
  eyebrow: "Photos to video",
  heading: "Make a wedding invitation video from your photos",
  intro:
    "Pick your favourite photos, put them in order and add a song. You get an MP4 you can send on WhatsApp, play on the big screen at the sangeet or add to your wedding website.",
  start: { kind: "event", label: "Make your video" },
  secondary: { href: "/wedding-invitation-website", label: "Add a wedding website" },
  showcase: null,
  sections: [
    {
      heading: "Start with your invitation card",
      body: "If you've made or uploaded an invitation card, it can open the video. Your couple photos and family moments follow.",
    },
    {
      heading: "Set your own pace",
      body: "Choose how many seconds each photo stays on screen and see the total length before you create the video.",
    },
    {
      heading: "Captions from your story",
      body: "Add your milestones, such as how you met, the proposal and the roka, and their titles can appear over the photos.",
    },
    {
      heading: "Your choice of music",
      body: "Upload the track you want. Use music you have the rights to, especially if you'll post the video publicly.",
    },
    {
      heading: "A real video file",
      body: "The video is made online, so there's no software to install. You download a standard HD MP4 in landscape (16:9) format.",
    },
    {
      heading: "Works with your wedding page",
      body: "Send the video first to catch attention, then the website link with the functions, maps and RSVP.",
    },
  ],
  steps: [
    { title: "Choose Slideshow Video", body: "Start with a wedding and select the slideshow when we ask what you want to make." },
    { title: "Add photos and music", body: "Upload your photos, reorder them, then set the pace, captions and song." },
    { title: "Create and download", body: "We put the video together in a few minutes. Download it and share it." },
  ],
  faqs: [
    {
      q: "Can I make a vertical video for Instagram Reels or WhatsApp Status?",
      a: "This photo video is landscape (16:9), which suits WhatsApp chats, YouTube, laptops and big screens. For a vertical film, see our AI 3D wedding reels at /ai-wedding-reels: you add your names and dates to a ready-made film.",
    },
    {
      q: "Do I need to install anything?",
      a: "No. It works in your browser, on a phone or a computer.",
    },
    {
      q: "What does the video cost?",
      a: "You can make a slideshow video while building your event, before you create an account. There's a limit on how many times you can render it, and the pricing page shows the cost of extra renders.",
    },
    {
      q: "Can I use it for other occasions?",
      a: "Yes. The same tool works for birthdays, anniversaries, retirements and reunions.",
    },
  ],
};

const RSVP_PAGE: LandingPageContent = {
  slug: "online-rsvp",
  linkLabel: "Online RSVP",
  title: "Online RSVP for Weddings and Events, Shared on WhatsApp",
  description:
    "Collect RSVPs online with headcount, meal choice and your own questions. Send each guest a personal WhatsApp link, see who replied and export the list.",
  eyebrow: "Know who's coming",
  heading: "Online RSVP your guests will actually answer",
  intro:
    "Guests tap the link in WhatsApp, say who's coming and choose their meal. You get one clear list, without calling every family twice.",
  start: { kind: "event", label: "Create an RSVP page" },
  secondary: { href: "/forms/new", label: "Just need a form?" },
  showcase: null,
  sections: [
    {
      heading: "A real headcount",
      body: "Ask for adults and children separately, with a Maybe option for guests who aren't sure, so you plan food and seating from numbers.",
    },
    {
      heading: "Meal choice for the caterer",
      body: "Guests choose their meal when they reply. Export the answers to a spreadsheet and hand it over.",
    },
    {
      heading: "Ask your own questions",
      body: "Which functions will you attend? Do you need a hotel room or a pickup? Add your own questions, including multiple choice.",
    },
    {
      heading: "See who hasn't opened it",
      body: "With personal links, you can see which guests have opened the invitation and who still hasn't replied, so you only remind those who need it.",
    },
    {
      heading: "Guests can change their reply",
      body: "Plans change. Guests open the same link and update their answer, and your totals follow.",
    },
    {
      heading: "Check-in on the day",
      body: "Search for a guest at the entrance, mark them as arrived and see the live attendance.",
    },
  ],
  steps: [
    { title: "Create the event", body: "Add the date, venue and the questions you want to ask." },
    { title: "Add your guests", body: "Type them in or import a spreadsheet. Each guest gets a personal link." },
    { title: "Send and watch", body: "Send the ready-made WhatsApp messages and see replies as they arrive." },
  ],
  faqs: [
    {
      q: "Do guests have to log in to RSVP?",
      a: "Not with a personal link: it already knows who they are. If you share one public RSVP link instead, guests may be asked for their phone number or a quick sign-in, so that replies stay genuine.",
    },
    {
      q: "Can one person reply for the whole family?",
      a: "Yes. The reply includes the number of adults and children, so one family member can answer for everyone.",
    },
    {
      q: "Does EveryMoment send the WhatsApp messages for me?",
      a: "It writes a message for each guest with their personal link. You send it from your own WhatsApp, so it comes from a number they know.",
    },
    {
      q: "Can I use it for office events and workshops?",
      a: "Yes. There are options for conferences, annual days, offsites and workshops, with questions you can change to suit them.",
    },
  ],
};

const BIRTHDAY_PAGE: LandingPageContent = {
  slug: "birthday-invitation-website",
  linkLabel: "Birthday Invitation Website",
  title: "Birthday Invitation Website Maker with RSVP and Photos",
  description:
    "Create a birthday invitation page for a first birthday, 50th, 75th or kids' party. Add the countdown, map, photos and RSVP, and share it on WhatsApp.",
  eyebrow: "First birthday to 75th",
  heading: "Create a birthday invitation website",
  intro:
    "From a toddler's first cake to a grandparent's 75th, give the day a page of its own. Share the invitation, collect replies, then keep everyone's photos and wishes in one place.",
  start: { kind: "event", label: "Create a birthday page" },
  secondary: { href: otherDesignsHref, label: "See a sample birthday" },
  showcase: "sample-events",
  sections: [
    {
      heading: "Templates for every age",
      body: "Choose cartoon balloons for a kids' party, neon for a night out, or quiet gold for a milestone birthday. Then make the colours your own.",
    },
    {
      heading: "A life story in photos",
      body: "For a 50th, 60th or 75th, add a timeline of childhood, wedding, family and travel. Guests love scrolling through it before the party.",
    },
    {
      heading: "Games guests play on their phones",
      body: "Run Housie (Tambola) or a word search. Guests scan a QR code, join from their phone and claim prizes live.",
    },
    {
      heading: "Wishes in every form",
      body: "Family who can't travel can leave a message, a photo, a video or a voice note. You approve each one before it shows.",
    },
    {
      heading: "Easy for older relatives",
      body: "One link from WhatsApp, large buttons and a map for directions. They never have to remember a password.",
    },
    {
      heading: "Surprise party? Keep it quiet",
      body: "Leave the event off the public list and share the link only with the people in on it.",
    },
  ],
  steps: [
    { title: "Choose Birthday", body: "Pick the occasion and a template that suits the person." },
    { title: "Add the party details", body: "Enter the name, date, time and venue, then add a few favourite photos." },
    { title: "Share it", body: "Send the link on WhatsApp and see who's coming." },
  ],
  faqs: [
    {
      q: "Can I make a birthday invitation for free?",
      a: "Yes. The Free plan covers one event with up to 50 guests. Bigger parties can move to a paid plan, with one payment for the event.",
    },
    {
      q: "How long does it take?",
      a: "Have the date, venue and a few photos ready and you can finish a simple page in one sitting. You can come back and add more later.",
    },
    {
      q: "Can guests add their own photos?",
      a: "Yes. Guests upload from their phone's browser, and nothing appears until you approve it.",
    },
    {
      q: "Can I play the photos at the party?",
      a: "Yes. There's a big-screen view that shows guest photos and wishes on a TV or projector.",
    },
  ],
};

const WHATSAPP_PAGE: LandingPageContent = {
  slug: "whatsapp-wedding-invitation-message",
  linkLabel: "WhatsApp Invitation Messages",
  title: "Wedding Invitation Messages for WhatsApp to Copy",
  description:
    "Copy a wedding invitation message for WhatsApp in English, Hindi or Marathi: formal, for friends, save the date, RSVP reminder and thank you.",
  eyebrow: "Ready to copy",
  heading: "Wedding invitation messages for WhatsApp",
  intro:
    "Copy a message, change the words in [brackets] and send. Below the messages are a few tips for inviting people on WhatsApp politely.",
  start: { kind: "wedding", label: "Create a link to send with it" },
  secondary: { href: "/wedding-invitation-website", label: "About wedding websites" },
  showcase: null,
  messages: [
    {
      title: "Formal, from the parents",
      lang: "en",
      text: "With the blessings of our elders, we invite you and your family to the wedding of our [son/daughter] [Name] with [Name].\n\nDate: [Date]\nTime: [Time]\nVenue: [Venue, City]\n\nAll functions, directions and RSVP: [Link]\n\nYour presence and blessings will mean a great deal to us.\n\nWarm regards,\n[Family name]",
    },
    {
      title: "From the couple, for friends",
      lang: "en",
      text: "It's finally happening! 🎉\n\n[Name] and [Name] are getting married on [Date] in [City], and it won't be the same without you.\n\nEverything you need, from the sangeet to the reception, is here: [Link]\n\nTell us you're coming!",
    },
    {
      title: "Save the date",
      lang: "en",
      text: "Save the date! 💍\n\n[Name] & [Name]\n[Date] · [City]\n\nPlease keep the day free. The full invitation will follow soon.",
    },
    {
      title: "RSVP reminder",
      lang: "en",
      text: "Hi [Name], we hope you're well! We're giving the caterer final numbers on [Date].\n\nCould you please let us know if you can join us, and how many will be coming? You can reply here: [Link]\n\nThank you!",
    },
    {
      title: "Hindi, from the family",
      lang: "hi",
      text: "सादर आमंत्रण 🙏\n\nआपको यह बताते हुए हमें अत्यंत हर्ष हो रहा है कि हमारे [सुपुत्र/सुपुत्री] [नाम] का शुभ विवाह [नाम] के साथ तय हुआ है।\n\nदिनांक: [दिनांक]\nसमय: [समय]\nस्थान: [स्थान]\n\nसभी कार्यक्रमों की जानकारी: [लिंक]\n\nआप सपरिवार पधारकर वर-वधू को आशीर्वाद दें।\n\nनिवेदक: [परिवार का नाम]",
    },
    {
      title: "Marathi, from the family",
      lang: "mr",
      text: "सस्नेह निमंत्रण 🙏\n\nआमचे [चिरंजीव/सुकन्या] [नाव] यांचा शुभविवाह [नाव] यांच्याशी होणार आहे.\n\nदिनांक: [दिनांक]\nवेळ: [वेळ]\nस्थळ: [स्थळ]\n\nसर्व कार्यक्रमांची माहिती: [लिंक]\n\nआपण सहकुटुंब उपस्थित राहून वधू-वरांस शुभाशीर्वाद द्यावेत, ही नम्र विनंती.\n\nनिमंत्रक: [कुटुंबाचे नाव]",
    },
    {
      title: "Thank you, after the wedding",
      lang: "en",
      text: "Dear [Name], thank you for being with us on our special day. Your blessings made it complete. ❤️\n\nIf you took any photos, we'd love to see them. You can add them here: [Link]\n\nWith love,\n[Name] & [Name]",
    },
  ],
  sections: [
    {
      heading: "Call the elders first",
      body: "A message is a good reminder, but many families still expect a phone call or a visit. Send the link after you've spoken.",
    },
    {
      heading: "Write to people by name",
      body: "A message with the guest's name gets more replies than one dropped into a big group. Use groups for reminders, not for the first invitation.",
    },
    {
      heading: "Say who is invited",
      body: "\"You and your family\" and \"the two of you\" mean different things to a caterer. Be clear, and ask for the number coming.",
    },
    {
      heading: "Send one link, not ten files",
      body: "Separate images for each function get lost in the chat. A single page keeps the times, maps and any changes together.",
    },
  ],
  steps: [
    { title: "Send a save the date", body: "Do it as soon as the date and city are fixed, especially if guests need to book travel." },
    { title: "Send the invitation", body: "Share the full details once venues and timings are confirmed." },
    { title: "Remind once", body: "Follow up only with guests who haven't replied, before you give final numbers to the caterer." },
  ],
  faqs: [
    {
      q: "Is it polite to invite people to a wedding on WhatsApp?",
      a: "For friends and colleagues, usually yes. For elders and close relatives, call or visit first and then send the message with the details.",
    },
    {
      q: "What should a WhatsApp wedding invitation include?",
      a: "The couple's names, the hosting family, date, time, venue with a map, who is invited, and how to reply. Everything else can go on the invitation page.",
    },
    {
      q: "Can EveryMoment write a message for each guest?",
      a: "Yes. Add your guests and it writes a WhatsApp message for each one with their name and personal RSVP link. You press send.",
    },
  ],
};

export const LANDING_PAGES: readonly LandingPageContent[] = [
  WEDDING_PAGE,
  ONLINE_INVITATION_PAGE,
  VIDEO_PAGE,
  RSVP_PAGE,
  BIRTHDAY_PAGE,
  WHATSAPP_PAGE,
];

export function getLandingPage(slug: string): LandingPageContent {
  const page = LANDING_PAGES.find((item) => item.slug === slug);
  if (!page) throw new Error(`No landing page content for "${slug}"`);
  return page;
}
