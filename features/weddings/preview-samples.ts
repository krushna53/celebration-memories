import type { PreviewCeremony } from "@/lib/wedding-content";

/**
 * Culture-matched sample details for the regional designs in /weddings/designs.
 * The demo event in the database is a Punjabi wedding (Simran & Arjun); these
 * override its names, venues and ceremonies only on the preview page, so a
 * Christian or Maharashtrian design never shows an Anand Karaj in Patiala.
 * Values go through readWeddingPreview's normal search-param validation.
 */
interface PreviewSample {
  fields: Record<string, string>;
  schedule: PreviewCeremony[];
}

/** [key, name, date (YYYY-MM-DD), time, details, venue?] → a ceremony, dated like the other samples. */
type RegionalCeremony = [key: string, name: string, date: string, time: string, details: string, venue?: string];
function regional(fields: Record<string, string>, venue: string, ceremonies: RegionalCeremony[]): PreviewSample {
  const day = (date: string) => new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${date}T00:00:00Z`)).replace(/^(\w+) /, "$1, ");
  return { fields, schedule: ceremonies.map(([key, name, date, time, details, place]) => ({ key, name, time: `${day(date)} · ${time}`, venue: place ?? venue, details })) };
}

const samples: Record<string, PreviewSample> = {
  "maharashtrian-tradition": {
    fields: {
      bride: "Sayali Deshpande", groom: "Aditya Kulkarni",
      brideParents: "Anjali and Prakash Deshpande", groomParents: "Sunita and Vinayak Kulkarni",
      heroIntro: "The Deshpande and Kulkarni families invite you to celebrate",
      hashtag: "#SayaliWedsAditya",
      venueName: "Pune, Maharashtra", venueAddress: "Illustrative wedding venues in Pune",
      wishMessage: "From the first notes of the sanai to the last pangat, we would love to have you with us. Join our families for a weekend of rituals, blessings and Maharashtrian hospitality.",
      dressCode: "Nauvari and Paithani sarees, kurtas and pheta are welcome. Traditional wear for the Lagna; festive or formal wear for the reception.",
    },
    schedule: [
      { key: "kelvan", name: "Kelvan", time: "Friday, 26 November 2027 · 7:00 PM", venue: "Deshpande Wada, Pune", details: "A family feast to bless the couple before the wedding." },
      { key: "haldi", name: "Halad", time: "Saturday, 27 November 2027 · 10:00 AM", venue: "Courtyard Lawn, Pune", details: "Turmeric, laughter and blessings. Wear yellow if you can." },
      { key: "simant", name: "Simant Pujan", time: "Saturday, 27 November 2027 · 6:00 PM", venue: "Shubh Mangal Karyalay, Pune", details: "The bride’s family welcomes the groom and his family." },
      { key: "lagna", name: "Lagna", time: "Sunday, 28 November 2027 · 11:15 AM", venue: "Shubh Mangal Karyalay, Pune", details: "Antarpat, Mangalashtak and Saptapadi at the muhurta, followed by a traditional lunch." },
      { key: "reception", name: "Reception", time: "Sunday, 28 November 2027 · 7:30 PM", venue: "Riverside Banquet, Pune", details: "An evening of congratulations, dinner and music." },
    ],
  },
  "christian-elegance": {
    fields: {
      bride: "Anita Fernandes", groom: "Joel D’Souza",
      brideParents: "Maria and Anthony Fernandes", groomParents: "Grace and Peter D’Souza",
      heroIntro: "The Fernandes and D’Souza families invite you to celebrate",
      hashtag: "#AnitaWedsJoel",
      venueName: "Goa, India", venueAddress: "Illustrative wedding venues in Panaji, Goa",
      wishMessage: "From the first hymn to the last dance, we would love to have you with us. Join our families for a weekend of prayer, music and Goan hospitality.",
      dressCode: "Formal wear for the Nuptial Mass, with shoulders covered in church. Pastels or cocktail attire for the reception.",
    },
    schedule: [
      { key: "roce", name: "Roce", time: "Friday, 26 November 2027 · 4:00 PM", venue: "Fernandes Family Home, Margao", details: "The traditional Goan anointing with coconut milk, with songs and blessings." },
      { key: "rehearsal", name: "Rehearsal Dinner", time: "Saturday, 27 November 2027 · 7:00 PM", venue: "Beachside Lawn, Candolim", details: "Dinner with family and close friends on the eve of the wedding." },
      { key: "mass", name: "Nuptial Mass", time: "Sunday, 28 November 2027 · 10:30 AM", venue: "Church of Our Lady, Panaji", details: "Join us as we exchange our vows before God, family and friends." },
      { key: "reception", name: "Reception", time: "Sunday, 28 November 2027 · 7:30 PM", venue: "Seaside Ballroom, Panaji", details: "Toasts, the first dance, dinner and a live band." },
    ],
  },
  "south-indian-heritage": {
    fields: {
      bride: "Meenakshi Iyer", groom: "Karthik Raman",
      brideParents: "Lakshmi and Venkatesh Iyer", groomParents: "Uma and Raman Subramanian",
      heroIntro: "The Iyer and Subramanian families invite you to celebrate",
      hashtag: "#MeenakshiWedsKarthik",
      venueName: "Chennai, Tamil Nadu", venueAddress: "Illustrative wedding venues in Mylapore, Chennai",
      wishMessage: "From the first notes of the nadaswaram to the last banana-leaf feast, we would love to have you with us. Join our families for a weekend of rituals, music and South Indian hospitality.",
      dressCode: "Silk sarees, veshti and angavastram for the Muhurtham. Festive or formal wear for the reception.",
    },
    schedule: [
      { key: "nichayam", name: "Nichayathartham", time: "Friday, 26 November 2027 · 6:00 PM", venue: "Sri Lakshmi Kalyana Mandapam, Mylapore", details: "The formal engagement, with blessings from both families." },
      { key: "janavasam", name: "Janavasam", time: "Saturday, 27 November 2027 · 6:00 PM", venue: "Sri Lakshmi Kalyana Mandapam, Mylapore", details: "The groom’s welcome procession, followed by dinner." },
      { key: "muhurtham", name: "Muhurtham", time: "Sunday, 28 November 2027 · 9:00 AM", venue: "Sri Lakshmi Kalyana Mandapam, Mylapore", details: "Kashi Yatra, Oonjal, Kanyadanam and Mangalya Dharanam, followed by a traditional lunch." },
      { key: "reception", name: "Reception", time: "Sunday, 28 November 2027 · 7:00 PM", venue: "Grand Ballroom, Chennai", details: "An evening of congratulations, Carnatic music and dinner." },
    ],
  },
  "royal-rajasthani": {
    fields: {
      bride: "Aishwarya Rathore", groom: "Vikram Shekhawat",
      brideParents: "Padmini and Mahendra Singh Rathore", groomParents: "Rajeshwari and Bhupendra Singh Shekhawat",
      heroIntro: "The Rathore and Shekhawat families invite you to celebrate",
      hashtag: "#AishwaryaWedsVikram",
      venueName: "Jaipur, Rajasthan", venueAddress: "Illustrative wedding venues in Jaipur",
      wishMessage: "From the first beat of the nagada to the last ghoomar, we would love to have you with us. Join our families for a weekend of music, blessings and Rajasthani hospitality.",
      dressCode: "Bandhani, leheriya and safas are welcome for the pre-wedding celebrations. Traditional or formal wear for the pheras and reception.",
    },
    schedule: [
      { key: "mehendi", name: "Mehendi", time: "Friday, 26 November 2027 · 3:00 PM", venue: "Haveli Courtyard, Jaipur", details: "Henna, folk music and afternoon chai in the courtyard." },
      { key: "mayra", name: "Mayra", time: "Saturday, 27 November 2027 · 11:00 AM", venue: "Haveli Courtyard, Jaipur", details: "The bride’s maternal family arrives with gifts and blessings." },
      { key: "sangeet", name: "Sangeet Night", time: "Saturday, 27 November 2027 · 7:00 PM", venue: "Palace Lawn, Jaipur", details: "Ghoomar, family performances and a royal dinner." },
      { key: "baraat", name: "Baraat & Toran", time: "Sunday, 28 November 2027 · 6:00 PM", venue: "Palace Gate, Jaipur", details: "Welcome the groom’s procession at the palace gate." },
      { key: "pheras", name: "Pheras", time: "Sunday, 28 November 2027 · 8:30 PM", venue: "Palace Mandap, Jaipur", details: "The seven sacred rounds around the holy fire, followed by dinner." },
    ],
  },
  // The regional designs: the first five have sample content from everymoment-5-templates/reference/configs
  "gujarati-elegance": regional({
    bride: "Khushi Shah", groom: "Dhruv Patel", brideParents: "Hetal and Nilesh Shah", groomParents: "Jigna and Rajesh Patel",
    heroIntro: "The Patel and Shah families invite you to celebrate", hashtag: "#DhruvWedsKhushi",
    venueName: "Riverfront Lawns", venueAddress: "Ashram Road, Ahmedabad, Gujarat", startAt: "2027-02-13T19:15",
    wishMessage: "From the first garba round to the last pheras, we would love to have you with us. Join our families for a weekend of music, blessings and Gujarati hospitality.",
    dressCode: "Chaniya choli and kediyu for Garba night, red and gold for the Lagna, Indo-western for the reception.",
  }, "Riverfront Lawns, Ahmedabad", [
    ["mehendi", "Mehendi", "2027-02-12", "4:00 PM", "Henna, folk songs and sweets. Wear green and pink."],
    ["garba", "Garba Night", "2027-02-12", "8:30 PM", "Dandiya and garba till late. Chaniya choli and kediyu."],
    ["mameru", "Mameru", "2027-02-13", "9:00 AM", "The bride’s mosal (maternal family) arrives with gifts and blessings.", "Shah Residence, Navrangpura"],
    ["pithi", "Pithi", "2027-02-13", "11:00 AM", "Turmeric and blessings for the couple. Wear yellow."],
    ["lagna", "Lagna", "2027-02-13", "6:00 PM", "Hast Melap at 7:15 PM under the mandap. Red and gold."],
    ["reception", "Reception", "2027-02-14", "8:00 PM", "Dinner and dancing at The Grand Ballroom. Indo-western.", "The Grand Ballroom, Ahmedabad"],
  ]),
  "bengali-heritage": regional({
    bride: "Moumita Banerjee", groom: "Arnab Chatterjee", brideParents: "Sumita and Subrata Banerjee", groomParents: "Rina and Partha Chatterjee",
    heroIntro: "The Banerjee and Chatterjee families invite you to celebrate", hashtag: "#MoumitaWedsArnab",
    venueName: "Lake View Banquet", venueAddress: "Southern Avenue, Kolkata 700029", startAt: "2027-01-21T20:20",
    wishMessage: "From the first sound of the shankh to the last bite of mishti, we would love to have you with us. Join our families for the biye and Bengali hospitality.",
    dressCode: "Yellow for Gaye Holud, red and white for the Biye, festive wear for Bou Bhaat.",
  }, "Lake View Banquet, Kolkata", [
    ["aiburobhat", "Aiburobhat", "2027-01-20", "1:00 PM", "The last bachelor feast at the Banerjee home.", "Banerjee Bari, Kolkata"],
    ["gayeholud", "Gaye Holud", "2027-01-21", "9:00 AM", "Turmeric, conch shells and laughter. Wear yellow."],
    ["biye", "Biye", "2027-01-21", "7:00 PM", "Shubho Drishti and Saat Paak at 8:20 PM. Red and white."],
    ["reception", "Bou Bhaat", "2027-01-23", "8:00 PM", "The Chatterjee family welcomes the new bride with a reception dinner.", "Chatterjee Bari, Salt Lake, Kolkata"],
  ]),
  "telugu-tradition": regional({
    bride: "Sravani Rao", groom: "Karthik Reddy", brideParents: "Padma and Srinivasa Rao", groomParents: "Lakshmi and Venkata Reddy",
    heroIntro: "The Reddy and Rao families invite you to celebrate", hashtag: "#SravaniWedsKarthik",
    venueName: "Sri Venkateswara Kalyana Mandapam", venueAddress: "Madhapur, Hyderabad, Telangana", startAt: "2027-03-04T10:42",
    wishMessage: "From the first notes of the nadaswaram to the last talambralu, we would love to have you with us. Join our families for the pelli and Telugu hospitality.",
    dressCode: "Yellow for Pellikuthuru and Pellikoduku, pattu silks and pancha for the Pelli, formal wear for the reception.",
  }, "Sri Venkateswara Kalyana Mandapam, Hyderabad", [
    ["pellikuthuru", "Pellikuthuru", "2027-03-03", "9:00 AM", "Mangala snanam and pasupu for the bride. Wear yellow.", "Rao Residence, Hyderabad"],
    ["pellikoduku", "Pellikoduku", "2027-03-03", "11:30 AM", "Mangala snanam and blessings for the groom.", "Reddy Residence, Hyderabad"],
    ["pelli", "Pelli", "2027-03-04", "9:30 AM", "Kasi Yatra, Jeelakarra Bellam at 10:42 AM, Mangalya Dharana and Talambralu. Pattu silks."],
    ["reception", "Reception", "2027-03-05", "7:30 PM", "Dinner and music. Formal wear."],
  ]),
  "banarasi-royal": regional({
    bride: "Shreya Tiwari", groom: "Aditya Mishra", brideParents: "Sunita and Rajesh Tiwari", groomParents: "Kiran and Alok Mishra",
    heroIntro: "The Mishra and Tiwari families invite you to celebrate", hashtag: "#ShreyaWedsAditya",
    venueName: "Riverside Haveli", venueAddress: "Bhelupur, Varanasi, Uttar Pradesh", startAt: "2027-02-10T21:00",
    wishMessage: "From the tilak to the last phera, we would love to have you with us. Join our families in Kashi for music, blessings and Banarasi hospitality.",
    dressCode: "Yellow for Haldi, festive wear for the Sangeet, Banarasi silk for the wedding.",
  }, "Riverside Haveli, Varanasi", [
    ["tilak", "Tilak", "2027-02-08", "11:00 AM", "The Tiwari family blesses the groom with tilak and gifts.", "Mishra Niwas, Varanasi"],
    ["haldi", "Haldi", "2027-02-09", "10:00 AM", "Turmeric and blessings. Wear yellow."],
    ["sangeet", "Sangeet", "2027-02-09", "7:00 PM", "Music, dance and dinner by the river."],
    ["shaadi", "Shaadi", "2027-02-10", "7:30 PM", "Baraat, Jaimala, then the pheras at 9:00 PM. Banarasi silk."],
  ]),
  "vedic-minimal": regional({
    bride: "Meera Iyer", groom: "Ishaan Kulkarni", brideParents: "Radha and Suresh Iyer", groomParents: "Neha and Anil Kulkarni",
    heroIntro: "The Iyer and Kulkarni families invite you to celebrate", hashtag: "#MeeraWedsIshaan",
    venueName: "The Courtyard", venueAddress: "Koregaon Park, Pune", startAt: "2027-04-18T11:00",
    wishMessage: "A simple Vedic wedding with the people we love most. Join our families for the pheras, a quiet lunch and an evening together.",
    dressCode: "Pastel yellow for Haldi, ivory and gold for the wedding, smart casual for dinner.",
  }, "The Courtyard, Pune", [
    ["haldi", "Haldi", "2027-04-17", "9:00 AM", "Turmeric and blessings. Pastel yellow."],
    ["wedding", "Wedding", "2027-04-18", "10:30 AM", "The pheras at 11:00 AM around the sacred fire. Ivory and gold."],
    ["dinner", "Dinner", "2027-04-18", "7:30 PM", "A relaxed dinner with family and friends. Smart casual."],
  ]),
  "kerala-kasavu": regional({
    bride: "Anjali Nair", groom: "Vishnu Menon", brideParents: "Latha and Suresh Nair", groomParents: "Geetha and Rajan Menon",
    heroIntro: "The Menon and Nair families invite you to celebrate", hashtag: "#AnjaliWedsVishnu",
    venueName: "Backwater Convention Centre", venueAddress: "Kumarakom, Kottayam, Kerala", startAt: "2027-04-25T10:30",
    wishMessage: "From the first beat of the chenda to the last helping of payasam, we would love to have you with us. Join our families for the kalyanam and a Kerala sadya.",
    dressCode: "Yellow for Haldi, kasavu sarees and mundu for the Kalyanam, festive wear for the reception.",
  }, "Backwater Convention Centre, Kumarakom", [
    ["haldi", "Haldi", "2027-04-24", "10:00 AM", "Turmeric, songs and blessings. Wear yellow.", "Nair Tharavad, Kottayam"],
    ["kalyanam", "Kalyanam", "2027-04-25", "9:30 AM", "Thalikettu at 10:30 AM, with nadaswaram and chenda melam. Kasavu sarees and mundu."],
    ["sadya", "Sadya", "2027-04-25", "12:30 PM", "A traditional feast on the banana leaf."],
    ["reception", "Reception", "2027-04-25", "7:00 PM", "Dinner and music by the backwaters. Festive wear."],
  ]),
  "emerald-nikah": regional({
    bride: "Zoya Khan", groom: "Ayaan Siddiqui", brideParents: "Nasreen and Imran Khan", groomParents: "Farah and Salman Siddiqui",
    heroIntro: "The Siddiqui and Khan families invite you to celebrate", hashtag: "#ZoyaWedsAyaan",
    venueName: "Noor Mahal Lawns", venueAddress: "Gomti Nagar, Lucknow, Uttar Pradesh", startAt: "2027-02-20T17:30",
    wishMessage: "Your presence and your duas would make our day complete. Join our families for the nikah, a Lucknowi dinner and an evening of happiness.",
    dressCode: "Green for the Mehendi, sherwanis, shararas and ghararas for the Nikah, formal wear for the Walima.",
  }, "Noor Mahal Lawns, Lucknow", [
    ["mehendi", "Mehendi", "2027-02-19", "5:00 PM", "Henna, songs and sweets with family. Wear green.", "Khan Residence, Lucknow"],
    ["nikah", "Nikah", "2027-02-20", "5:00 PM", "The nikah at 5:30 PM, followed by dua and dinner. Traditional wear."],
    ["reception", "Walima", "2027-02-21", "8:00 PM", "The Siddiqui family welcomes you to dinner. Formal wear."],
  ]),
  "kashmiri-chinar": regional({
    bride: "Aarohi Kaul", groom: "Rohan Dhar", brideParents: "Neerja and Sanjay Kaul", groomParents: "Usha and Ashok Dhar",
    heroIntro: "The Dhar and Kaul families invite you to celebrate", hashtag: "#AarohiWedsRohan",
    venueName: "Chinar Lake Gardens", venueAddress: "Boulevard Road, Srinagar", startAt: "2027-10-24T11:45",
    wishMessage: "When the chinars turn gold, our families come together. Join us by the lake for the lagan, a wazwan-style feast and an evening of Kashmiri music.",
    dressCode: "Warm festive colours for Maenzraat, pherans and silk for the Lagan, formal wear for the reception. Carry a shawl.",
  }, "Chinar Lake Gardens, Srinagar", [
    ["maenzraat", "Maenzraat", "2027-10-22", "6:00 PM", "The mehendi night, with songs and kahwa.", "Kaul Residence, Srinagar"],
    ["devgon", "Devgon", "2027-10-23", "10:00 AM", "Prayers and blessings for the couple with close family."],
    ["lagan", "Lagan", "2027-10-24", "11:00 AM", "The lagan at 11:45 AM under the chinars. Pherans and silk."],
    ["reception", "Reception", "2027-10-24", "7:30 PM", "Dinner and santoor music by the lake."],
  ]),
  "odia-konark": regional({
    bride: "Subhashree Patnaik", groom: "Soumya Mohanty", brideParents: "Sasmita and Bijay Patnaik", groomParents: "Mamata and Prakash Mohanty",
    heroIntro: "The Mohanty and Patnaik families invite you to celebrate", hashtag: "#SubhashreeWedsSoumya",
    venueName: "Kalinga Utsav Mandap", venueAddress: "Chandrasekharpur, Bhubaneswar, Odisha", startAt: "2027-02-24T20:15",
    wishMessage: "From the first hulahuli to the last rasagola, we would love to have you with us. Join our families for the bahaghara and Odia hospitality.",
    dressCode: "Yellow for Mangan, Sambalpuri and Bomkai silks for the Bahaghara, festive wear for the reception.",
  }, "Kalinga Utsav Mandap, Bhubaneswar", [
    ["mangan", "Mangan", "2027-02-23", "10:00 AM", "Turmeric and blessings for the bride. Wear yellow.", "Patnaik Residence, Bhubaneswar"],
    ["barajatri", "Barajatri", "2027-02-24", "6:30 PM", "Welcome the groom’s procession with conches and hulahuli."],
    ["bahaghara", "Bahaghara", "2027-02-24", "7:30 PM", "Hastaganthi at 8:15 PM under the mandap. Sambalpuri and Bomkai silks."],
    ["reception", "Reception", "2027-02-26", "7:30 PM", "The Mohanty family welcomes you to dinner.", "Mohanty Residence, Cuttack"],
  ]),
  "seaside-sunset": regional({
    bride: "Tara Kapoor", groom: "Neil Mathur", brideParents: "Ritu and Vikram Kapoor", groomParents: "Leena and Arun Mathur",
    heroIntro: "The Mathur and Kapoor families invite you to celebrate", hashtag: "#TaraWedsNeil",
    venueName: "Palm Cove Beach Resort", venueAddress: "Varkala, Kerala", startAt: "2027-12-11T17:15",
    wishMessage: "Sand under our feet, the sea behind us and everyone we love around us. Join us for a weekend of sunshine, music and one very special sunset.",
    dressCode: "Whites and blues for welcome drinks, yellow for Haldi, pastel linens for the wedding, cocktail attire for the party.",
  }, "Palm Cove Beach Resort, Varkala", [
    ["welcome", "Welcome Drinks", "2027-12-10", "6:00 PM", "Coconut water, cocktails and a bonfire. Whites and blues."],
    ["haldi", "Haldi", "2027-12-11", "10:00 AM", "Turmeric and marigolds by the pool. Wear yellow."],
    ["wedding", "Wedding", "2027-12-11", "5:00 PM", "Vows by the sea at 5:15 PM, just before sunset. Pastels and linen."],
    ["reception", "Reception", "2027-12-11", "7:30 PM", "Dinner under fairy lights, then dancing on the sand."],
  ]),
};

/** Search-style params for readWeddingPreview, or {} for designs that keep the Punjabi demo. */
export function weddingPreviewSample(slug: string): Record<string, string> {
  const sample = samples[slug];
  return sample ? { ...sample.fields, schedule: JSON.stringify(sample.schedule) } : {};
}

/** Event-level text readWeddingPreview doesn't cover (title, share message), so nothing Punjabi leaks into the page. */
export function applyWeddingPreviewSample<T extends { honoreeName: string; hostedBy: string; eventTitle: string | null; occasion: string | null; shortDescription: string | null; designConfig: Record<string, string> }>(slug: string, event: T): T {
  const sample = samples[slug];
  if (!sample) return event;
  const { bride = "", groom = "" } = sample.fields;
  const [b, g] = [bride.split(" ")[0], groom.split(" ")[0]];
  return {
    ...event,
    honoreeName: `${bride} & ${groom}`, hostedBy: sample.fields.heroIntro?.replace(/ invite you.*$/i, "") || event.hostedBy, eventTitle: `The Wedding of ${b} & ${g}`, occasion: "A Wedding",
    shortDescription: `The wedding invitation of ${bride} and ${groom}.`,
    designConfig: { ...event.designConfig, shareMessage: `Join us for the wedding of ${b} & ${g}. This is an EveryMoment demo invitation.` },
  };
}
