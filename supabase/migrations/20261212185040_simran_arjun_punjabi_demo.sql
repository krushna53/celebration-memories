insert into public.events (
  slug, category, occasion, honoree_name, event_title, hosted_by, venue_name, venue_address, maps_url,
  start_at, end_at, timezone, status, page_status, visibility, is_demo, template_slug, dress_code,
  short_description, wish_message, public_rsvp_enabled, public_memories_enabled, design_config
) values (
  'simran-arjun-punjabi-wedding', 'wedding', 'A Punjabi Wedding', 'Simran Kaur & Arjun Singh',
  'The Wedding of Simran & Arjun', 'The Kaur and Singh families', 'Punjab, India',
  'Illustrative wedding venues in Patiala and Chandigarh',
  'https://www.google.com/maps/search/?api=1&query=Patiala%2C+Punjab',
  '2027-11-28 10:30:00+05:30', '2027-11-28 23:00:00+05:30', 'Asia/Kolkata',
  'active', 'unpublished', 'private', true, 'punjabi-wedding',
  'Bright Punjabi festive wear for the pre-wedding celebrations. For Anand Karaj, please bring a head covering and choose modest attire. Jewel tones or formalwear for the reception.',
  'A demonstration Punjabi wedding by EveryMoment. All names, dates, venues and ceremony details on this page are samples.',
  'From the first beat of the dhol to the last dance, we would love to have you with us. Join our families for a weekend of music, blessings and Punjabi hospitality.',
  true, true,
  '{
    "bride":"Simran Kaur", "groom":"Arjun Singh",
    "brideParents":"Harpreet Kaur and Gurpreet Singh", "groomParents":"Manpreet Kaur and Rajinder Singh",
    "hashtag":"#SimranWedsArjun", "gift":"Your presence and blessings are all we wish for.",
    "closing":"With love and folded hands, we look forward to celebrating with you.", "shareMessage":"Join us for the wedding of Simran & Arjun. This is an EveryMoment demo invitation.",
    "mehendiTitle":"Mehendi", "mehendiTime":"Friday, 26 November 2027 · 2:00 PM", "mehendiVenue":"Palace Courtyard, Patiala", "mehendiDetails":"Henna, phulkari dupattas and afternoon chai in the courtyard.",
    "saganTitle":"Sagan", "saganTime":"Friday, 26 November 2027 · 6:00 PM", "saganVenue":"Palace Courtyard, Patiala", "saganDetails":"The families exchange gifts and give the couple their blessings.",
    "sangeetTitle":"Sangeet Night", "sangeetTime":"Saturday, 27 November 2027 · 7:00 PM", "sangeetVenue":"Palace Lawn, Patiala", "sangeetDetails":"Family performances, dinner and dancing to live dhol.",
    "haldiTitle":"Haldi", "haldiTime":"Saturday, 27 November 2027 · 11:00 AM", "haldiVenue":"Marigold Terrace, Patiala", "haldiDetails":"A sunny gathering for turmeric, laughter and blessings. Wear yellow if you can.",
    "baraatTitle":"Baraat", "baraatTime":"Sunday, 28 November 2027 · 9:00 AM", "baraatVenue":"Outside the gurdwara, Patiala", "baraatDetails":"Meet at the entrance to welcome the groom’s procession.",
    "anandTitle":"Anand Karaj", "anandTime":"Sunday, 28 November 2027 · 10:30 AM", "anandVenue":"Gurdwara Sahib, Patiala", "anandDetails":"Join us for the Sikh wedding ceremony, followed by langar.",
    "receptionTitle":"Reception", "receptionTime":"Sunday, 28 November 2027 · 7:30 PM", "receptionVenue":"Grand Ballroom, Chandigarh", "receptionDetails":"An evening of congratulations, dinner and dancing."
  }'::jsonb
) on conflict (slug) do nothing;
