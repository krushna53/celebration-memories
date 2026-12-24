/**
 * The complete wedding websites the website maker (/weddings/websites/create) makes. The couple fill in one form; the
 * choice is kept in its `showcase` field ("" = Sacred Garden) and picks how the page looks, in the maker's preview
 * (DesignFrame) and on the published event (templates/SacredGarden). Adding a design: an entry here, its fields below
 * and its component in WebsiteDesign.jsx.
 *
 * site: the colours and font of the site's own sections (the live RSVP…) inside that design.
 * sample: what a new website starts with, on top of the form's own sample (invitation-form.js).
 */
const OTHER_DESIGNS = {
  "royal-elephant": {
    label: "Royal Elephant",
    site: { colorAccent: "#8a5a1c", colorText: "#5a2a1c", colorBackground: "#fdf1df", fontBody: "Cormorant Garamond" },
    sample: {
      blessing: "॥ श्री गणेशाय नमः ॥", groom: "Kaushik", bride: "Ankita", date: "2027-10-11T19:00",
      groomParents: "S/O Shri Rajesh Kumar Verma & Smt. Kavita Verma", brideParents: "D/O Shri Ramesh Chandra Sharma & Smt. Sunita Sharma",
      program: [
        "Saturday, 9th Oct", "7pm | Ring Ceremony | Verma Residence",
        "Sunday, 10th Oct", "11am | Mehendi | The Lotus Lawns", "4pm onwards | Haldi | The Lotus Lawns", "8pm onwards | Sangeet | Darbar Hall",
        "Monday, 11th Oct", "7pm | Vivaah | The Mandap Courtyard", "9:30pm onwards | Reception | Darbar Hall",
      ].join("\n"),
      venueName: "The Lotus Palace — Sample Venue", venueAddress: "Lake Pichola Road, Udaipur, Rajasthan", venueMap: "Udaipur, Rajasthan",
      dress: "Festive Indian wear in jewel tones: wine, emerald and gold.",
    },
  },
  "curtain-card": {
    label: "Curtain Card",
    site: { colorAccent: "#a8763a", colorText: "#3f3a2e", colorBackground: "#fbf6ea", fontBody: "Cormorant Garamond" },
    sample: {
      blessing: "॥ श्री गणेशाय नमः ॥", groom: "Kunal", bride: "Aanchal", date: "2027-11-23T18:30",
      groomParents: "S/O Mrs. Kavita & Mr. Rajesh Sharma", brideParents: "D/O Mrs. Anjali & Mr. Vikram Mehta",
      program: [
        "Sunday, 21st Nov", "10am | Haldi | Poolside Lawns | Wear yellow and come ready to get messy!", "4pm | Mehndi | Garden Courtyard | An afternoon of henna, music and chai.",
        "Monday, 22nd Nov", "7:30pm | Sangeet | Grand Ballroom | Dance the night away with both families.",
        "Tuesday, 23rd Nov", "6:30pm | Wedding | Lakeside Mandap | Pheras under the stars by Lake Pichola.",
        "Wednesday, 24th Nov", "8pm | Reception | Durbar Hall | Dinner, toasts and our first dance.",
      ].join("\n"),
      venueName: "The Lakeside Palace — Sample Venue", venueAddress: "Lake Pichola, Udaipur, Rajasthan", venueMap: "Lake Pichola, Udaipur",
      dress: "Lehengas, sarees and sherwanis in jewel tones: rani pink, emerald and gold.",
    },
  },
};

/** The maker's "Website design" choices, as [form value, label]. */
export const DESIGN_CHOICES = [["", "Sacred Garden"], ...Object.entries(OTHER_DESIGNS).map(([key, { label }]) => [key, label])];

/** What is special about a saved `showcase` value; null for Sacred Garden (and anything unknown). */
export const otherDesign = (showcase) => (Object.hasOwn(OTHER_DESIGNS, showcase ?? "") ? OTHER_DESIGNS[showcase] : null);

/** ?design=<slug> in a link → the form's value; undefined when the link names no design. */
export const designFromLink = (slug) => (slug === "sacred-garden" ? "" : typeof slug === "string" && otherDesign(slug) ? slug : undefined);

const GARDEN_ONLY = ["couplePhoto", "closingVideo", "closingLayout", "fontScript", "fontNames", "fontBody", "fontBodyStyle",
  "colorAccent", "colorText", "colorBackground", "colorDetail", "colorTime", "colorButton", "introVideo", "introVideoDesktop", "autoOpen", "autoScroll"];
const GALLERY = ["galleryPhoto1", "galleryPhoto2", "galleryPhoto3", "galleryPhoto4"];
const FAMILY = ["groomGrandparents", "brideGrandparents", "compliments"];

/** Form fields a design does not show (what the couple typed there is kept, in case they switch back). */
const UNUSED = {
  "": [...GALLERY, ...FAMILY],
  "royal-elephant": [...GARDEN_ONLY, "coverDate", "heroPhoto", "welcome", "venueImage"],
  "curtain-card": [...GARDEN_ONLY, ...FAMILY, "welcomeTitle"],
};
export const usesField = (showcase, key) => !UNUSED[otherDesign(showcase) ? showcase : ""].includes(key);
