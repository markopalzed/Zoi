export interface VerifiedFactBullet {
  id: string;
  category: string;
  headline: string;
  body: string;
  region: string;
}

export interface SixtyMinClockSegment {
  id: string;
  window: string;
  label: string;
  kind: 'editorial' | 'ad_pod';
  durationSec: number;
  notes: string;
}

export interface HourlyBroadcastScriptBlock {
  hourIndex: number; // 0..23 CAT
  timeWindowLabel: string; // e.g. '00:00 – 01:00 CAT'
  channelSlug: string;
  fallbackChannelName: string;
  showTitle: string;
  hostsLabel: string;
  hostOneName: string;
  hostTwoName: string | null;
  isVoiceTrack: boolean;
  interactionMode: 'ai_dual' | 'ai_live_interview';
  languageFocus: string;
  segment1Script: string; // :00–:14 Cold Open & Verified Factual Feature
  segment2Script: string; // :15–:29 Deep-Dive Dialogue / Local Analysis
  segment3Script: string; // :30–:44 Interactive Listener Segment / Trivia / Voice Notes
  segment4Script: string; // :45–:59 Wrap-Up, Actionable Takeaway & Next-Hour Handover
  podA: string; // :14–:15 Ad Pod A
  podB: string; // :29–:30 Ad Pod B
  podC: string; // :44–:45 Ad Pod C
  verifiedFactRefs: string[];
  useVerbatim: boolean;
  isActive: boolean;
}

export const BROADCAST_PACK_DATE_DEFAULT = 'Thursday, December 10, 2026';

export const VERIFIED_DEC_2026_FACTS: VerifiedFactBullet[] = [
  {
    id: 'macro_boz_zamstats',
    category: 'Macroeconomics (Bank of Zambia & ZamStats)',
    headline: 'BoZ Mid-Rate K21.1420 & Inflation Holds at 6.4%',
    body: 'Bank of Zambia USD/ZMW mid-rate stands at 21.14 Kwacha (K21.1420), November 2026 annual inflation is 6.4% (non-food 8.2%, food 5.3%), Monetary Policy Rate is 10.75%, and VAT was reinstated on petrol and diesel effective December 1, 2026.',
    region: 'Zambia Macro',
  },
  {
    id: 'tech_starlink_beb',
    category: 'Tech & Connectivity',
    headline: '44 Starlink Kits Delivered for Child-Care Digital Inclusion',
    body: "Zambia's Ministry of Community Development and Social Services received 44 Starlink kits from Both Ends Believing (BEB) on December 9, 2026, for child-care facilities across Lusaka, Copperbelt, and Southern provinces to support the Children First Software.",
    region: 'Tech & Social',
  },
  {
    id: 'energy_mercuria_drc',
    category: 'Energy & Copperbelt Power',
    headline: '$250M Zambia–DRC High-Voltage Interconnectors Break Ground',
    body: 'Construction groundbreaking has started on two new high-voltage international power interconnectors between Zambia and the Democratic Republic of Congo backed by a $250 million investment from Mercuria.',
    region: 'Copperbelt Energy',
  },
  {
    id: 'sports_mtn_super_league',
    category: 'Sports (2026 MTN Super League)',
    headline: 'Nkana FC & Green Eagles Lead 2026 MTN Super League Groups',
    body: 'Nkana FC leads Group A with 25 points from 11 matches ahead of Konkola Blades and Power Dynamos on 20 points each; Green Eagles FC leads Group B with 22 points ahead of ZESCO United on 20 points.',
    region: 'Zambian Sports',
  },
];

export const STANDARD_60MIN_CLOCK_DEFAULT: SixtyMinClockSegment[] = [
  {
    id: 'seg1',
    window: ':00–:14',
    label: 'Segment 1: Cold Open & Verified Factual Feature',
    kind: 'editorial',
    durationSec: 840,
    notes: 'Exact Lusaka CAT time check, show framing, and verified December 2026 Zambian facts.',
  },
  {
    id: 'podA',
    window: ':14–:15',
    label: 'Ad Pod A (60s)',
    kind: 'ad_pod',
    durationSec: 60,
    notes: '30s Primary Spot + 15s Secondary Spot + 15s Zoin Radio ID',
  },
  {
    id: 'seg2',
    window: ':15–:29',
    label: 'Segment 2: Deep-Dive Dialogue / Local Analysis',
    kind: 'editorial',
    durationSec: 840,
    notes: 'Two-host analysis or local expert breakdown grounded in Zambian market realities.',
  },
  {
    id: 'podB',
    window: ':29–:30',
    label: 'Ad Pod B (60s)',
    kind: 'ad_pod',
    durationSec: 60,
    notes: '45s Mid-Hour Spot + 15s Half-Hour Stinger',
  },
  {
    id: 'seg3',
    window: ':30–:44',
    label: 'Segment 3: Interactive Listener Segment / Trivia / Voice Notes',
    kind: 'editorial',
    durationSec: 840,
    notes: 'Live listener call-ins, WhatsApp voice notes, Zambia trivia, and community shout-outs.',
  },
  {
    id: 'podC',
    window: ':44–:45',
    label: 'Ad Pod C (60s)',
    kind: 'ad_pod',
    durationSec: 60,
    notes: '30s Secondary Spot + 15s Primary Spot + 15s Zoin Radio ID',
  },
  {
    id: 'seg4',
    window: ':45–:59',
    label: 'Segment 4: Wrap-Up, Actionable Takeaway & Next-Hour Handover',
    kind: 'editorial',
    durationSec: 840,
    notes: 'Practical listener takeaway and warm handover into the upcoming CAT hour show.',
  },
];

export const DEFAULT_24H_BROADCAST_PACK: HourlyBroadcastScriptBlock[] = [
  {
    hourIndex: 0,
    timeWindowLabel: '00:00 – 01:00 CAT',
    channelSlug: 'gospel-inspiration',
    fallbackChannelName: 'Arts, Kalindula & Heritage',
    showTitle: 'Midnight Roots & Kalindula: After-Midnight Session',
    hostsLabel: 'Bungu Mutale & Chipo Bwalya',
    hostOneName: 'Bungu Mutale',
    hostTwoName: 'Chipo Bwalya',
    isVoiceTrack: false,
    interactionMode: 'ai_dual',
    languageFocus: 'English / Bemba',
    segment1Script:
      'Bungu: Good after-midnight Zambia, and welcome to Arts, Kalindula and Heritage on Zoin Radio. It is zero hours Central African Time on Thursday, December tenth. Tonight we celebrate the pioneers who put Zambian electric music on the world map—nineteen-seventies Zamrock legends WITCH led by Emmanuel Chanda, Rikki Ililonga, and Amanaz.\nChipo: And right alongside Zamrock, Bungu, we honor the storytelling genius of Kalindula—from PK Chishala\'s social commentary to Amayenge\'s guitar harmonies. Settle in for sixty minutes of classic Zambian grooves, spoken word, and acoustic heritage.',
    segment2Script:
      'Bungu: Think about how those Copperbelt recording sessions in Kitwe and Ndola fused fuzzy electric guitars with traditional rhythm patterns.\nChipo: |yeah| Young Lusaka and Copperbelt producers today are sampling those exact Kalindula basslines and acoustic melodies to build fresh Zambian soundscapes for global listeners.',
    segment3Script:
      'Chipo: Drop your midnight dedication in the Zoin Radio player right now—tell us which classic Zambian artist shaped your family Sundays.\nBungu: Whether you are awake in Kabwe, Mansa, or tuned in from the diaspora, we are reading your Kalindula memories right over the air.',
    segment4Script:
      'Bungu: That is our Midnight Roots heritage hour. Keep respecting the craft of Zambian storytelling.\nChipo: Coming up next at one hour Central African Time, Tasha Phiri and DJ Mwape open Grow Zambia Agenda for everyone on the night shift!',
    podA: 'Boom 30s + MTN 15s + Zoin Radio ID',
    podB: 'MTN 45s + Zoin Half-Hour Stinger',
    podC: 'MTN 30s + Boom Soft 15s + Zoin Radio ID',
    verifiedFactRefs: [],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 1,
    timeWindowLabel: '01:00 – 02:00 CAT',
    channelSlug: 'campus-youth',
    fallbackChannelName: 'Grow Zambia Agenda',
    showTitle: 'Night Shift Builders: Mining, Value Addition & Diaspora',
    hostsLabel: 'Tasha Phiri & DJ Mwape',
    hostOneName: 'Tasha Phiri',
    hostTwoName: 'DJ Mwape',
    isVoiceTrack: false,
    interactionMode: 'ai_dual',
    languageFocus: 'English / Bemba',
    segment1Script:
      'Tasha: One hour Central African Time—welcome to Grow Zambia Agenda on Zoin Radio. A special salute to everyone working the night shift right now at University Teaching Hospital in Lusaka, underground in Chingola, and along the Chirundu border corridor.\nMwape: Tonight we look at Zambia\'s industrial push toward value addition and copper production growth, alongside practical ways Zambians in the diaspora can co-invest safely in local agro-processing and packaging using verified milestone contracts.',
    segment2Script:
      'Tasha: Instead of exporting raw inputs alone, look at how Copperbelt fabrication workshops and Lusaka food packers add measurable Kwacha value right here at home.\nMwape: |mhm| And for families abroad sending support, separating lifestyle remittances from documented milestone-based business contracts protects trust on both sides.',
    segment3Script:
      'Mwape: Night-shift crew—send us your workstation shout-out! Where are you tuned in from at one in the morning?\nTasha: Ask any question about small-scale agro-processing or diaspora partnerships and we will bring it straight to the mic.',
    segment4Script:
      'Tasha: Big respect to every builder holding down the night shift across Zambia.\nMwape: Stay locked right here—in Hour Two of Grow Zambia Agenda we break down digital freelancing and SADC regional exports!',
    podA: 'MTN 30s + Boom Soft 15s + Zoin Radio ID',
    podB: 'Boom 45s + Zoin Half-Hour Stinger',
    podC: 'Boom 30s + MTN 15s + Zoin Radio ID',
    verifiedFactRefs: [],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 2,
    timeWindowLabel: '02:00 – 03:00 CAT',
    channelSlug: 'campus-youth',
    fallbackChannelName: 'Grow Zambia Agenda',
    showTitle: 'Night Shift Builders: Digital Freelancing & SADC Trade',
    hostsLabel: 'DJ Mwape & Tasha Phiri',
    hostOneName: 'DJ Mwape',
    hostTwoName: 'Tasha Phiri',
    isVoiceTrack: false,
    interactionMode: 'ai_dual',
    languageFocus: 'English / Bemba',
    segment1Script:
      'Mwape: Two hours Central African Time—Hour two of Grow Zambia Agenda. Whether you are coding late or preparing morning deliveries, let us talk regional exports.\nTasha: For young Zambian manufacturers in Lusaka and Ndola, meeting SADC and COMESA packaging and quality standards opens doors across eight neighboring countries. Build verifiable digital portfolios, keep clean invoicing records, and start small with consistent quality.',
    segment2Script:
      'Mwape: A clean barcode, batch date, and tamper-evident seal can turn a backyard spice or honey brand into a shelf-ready regional export.\nTasha: And for digital freelancers—developers, editors, and bookkeepers—consistent delivery and transparent milestone billing earn repeat regional clients.',
    segment3Script:
      'Tasha: Shout-out to UNZA and CBU night-owls building software and trade prototypes right now. Send your brand or side-hustle name into the Zoin player!\nMwape: Let us hear which town is working hardest at two hours CAT.',
    segment4Script:
      'Mwape: Document every invoice, protect your product quality, and think across all eight Zambian borders.\nTasha: Next at three hours Central African Time, Dawn Gospel and Inspiration opens gently on Zoi Zed Beats.',
    podA: 'MTN 30s + Boom Soft 15s + Zoin Radio ID',
    podB: 'MTN 45s + Zoin Half-Hour Stinger',
    podC: 'Boom 30s + MTN 15s + Zoin Radio ID',
    verifiedFactRefs: [],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 3,
    timeWindowLabel: '03:00 – 04:00 CAT',
    channelSlug: 'zoin-music',
    fallbackChannelName: '17:00 Drive Music Mix',
    showTitle: 'Dawn Gospel & Inspiration: Quiet Reflection',
    hostsLabel: 'DJ Mwape (Voice-Track) & Chipo Bwalya (Voice-Track)',
    hostOneName: 'DJ Mwape',
    hostTwoName: 'Chipo Bwalya',
    isVoiceTrack: true,
    interactionMode: 'ai_dual',
    languageFocus: 'English / Bemba / Nyanja',
    segment1Script:
      'Mwape: Three hours Central African Time on Zoin Radio. As a brand-new Thursday prepares to break over the Zambezi, take a quiet breath with sixty minutes of uplifting Zambian gospel, choral harmonies, and morning reflection.\nChipo: From traditional Bemba and Nyanja church choirs to contemporary gospel voices like Pompi, Mag44, and Ephraim Son of Africa, let peace guard your home before the morning rush begins.',
    segment2Script:
      'Mwape: <breath> Keeping the pace calm and gentle right now as early travelers prepare for the day.\nChipo: Whether you are praying quietly in Livingstone, Chipata, or Solwezi, let these harmonies ground your spirit for Thursday, December tenth.',
    segment3Script:
      'Chipo: Send your early morning prayer greeting or family encouragement into the Zoin player.\nMwape: We keep the music smooth and warm through the three o\'clock hour.',
    segment4Script:
      'Mwape: Stay blessed as dawn draws closer across Zambia.\nChipo: Coming up at four hours CAT, we lift the tempo gently with Early Riser Praise.',
    podA: 'Boom Soft 15s + MTN 30s + Zoin Radio ID',
    podB: 'MTN 45s + Zoin Half-Hour Stinger',
    podC: 'Boom Soft 15s + MTN 30s + Zoin Radio ID',
    verifiedFactRefs: [],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 4,
    timeWindowLabel: '04:00 – 05:00 CAT',
    channelSlug: 'zoin-music',
    fallbackChannelName: '17:00 Drive Music Mix',
    showTitle: 'Dawn Gospel & Inspiration: Early Riser Praise',
    hostsLabel: 'DJ Mwape (Voice-Track) & Chipo Bwalya (Voice-Track)',
    hostOneName: 'Chipo Bwalya',
    hostTwoName: 'DJ Mwape',
    isVoiceTrack: true,
    interactionMode: 'ai_dual',
    languageFocus: 'English / Bemba / Nyanja',
    segment1Script:
      'Chipo: Four hours Central African Time—good early morning to market traders setting up stalls at Soweto and Chisokone, bus crews warming up engines, and farmers checking early rains.\nMwape: We are turning up the praise energy gently for the next hour—taking you right up to five hours when Musonda Tembo and Tasha Phiri open Agri-Business and Harvest.',
    segment2Script:
      'Chipo: Big respect to every baker, minibus driver, and early market vendor opening Zambia before sunrise.\nMwape: |yeah| Enjoy joyful Zed gospel rhythms as the sky brightens from Chipata to Mongu.',
    segment3Script:
      'Mwape: Early risers—drop your morning greeting and city in the Zoin Radio wall!\nChipo: Keep scanning your participating till slips today to turn everyday groceries into Juzzup and GBuzz.',
    segment4Script:
      'Chipo: Thank you for starting your Thursday morning on Zoin Radio.\nMwape: Up next at five hours Central African Time, Musonda Tembo and Tasha Phiri take over with Agri-Business and Harvest!',
    podA: 'MTN 30s + Boom Soft 15s + Zoin Radio ID',
    podB: 'Boom 45s + Zoin Half-Hour Stinger',
    podC: 'MTN 30s + Boom Soft 15s + Zoin Radio ID',
    verifiedFactRefs: [],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 5,
    timeWindowLabel: '05:00 – 06:00 CAT',
    channelSlug: 'agribusiness',
    fallbackChannelName: 'Agri-Business & Harvest',
    showTitle: "Early Farmer's Almanac",
    hostsLabel: 'Musonda Tembo & Tasha Phiri',
    hostOneName: 'Musonda Tembo',
    hostTwoName: 'Tasha Phiri',
    isVoiceTrack: false,
    interactionMode: 'ai_live_interview',
    languageFocus: 'English / Nyanja',
    segment1Script:
      'Musonda: Mulibwanji Zambia, mwabuka bwanji! It is five hours Central African Time on Thursday, December tenth, and you are locked into Agri-Business and Harvest on Zoin Radio. Whether you are farming in Mkushi, Mpongwe, Chipata, or Choma, we are tracking rainy-season crop management.\nTasha: Good morning farmers! With December rains active across Central, Eastern, and Southern provinces, scout your young maize leaves early for fall armyworm, ensure proper field drainage in low-lying dambos, and verify live wholesale produce rates directly at Soweto and Chisokone markets before dispatching your truck.',
    segment2Script:
      'Musonda: Look at post-harvest and cold-chain numbers too—November 2026 ZamStats food inflation stood at 5.3 percent, showing how steady supply from local horticulture and dairy farms keeps baskets balanced.\nTasha: |mhm| Farmers who test soil moisture and apply top-dressing fertilizer right between heavy downpours avoid costly leaching.',
    segment3Script:
      'Tasha: Tap Call In Live or drop your farm check-in! What rainfall and market prices are you seeing this morning in Chongwe, Kabwe, or Mazabuka?\nMusonda: We love hearing straight from Zambian growers and extension officers at dawn.',
    segment4Script:
      'Musonda: Check your drainage channels early and confirm buyer rates before loading transport.\nTasha: Coming up at six hours Central African Time, DJ Mwape and Chipo Bwalya launch The Zed Morning Rush!',
    podA: 'Boom 30s + MTN 15s + Zoin Radio ID',
    podB: 'MTN 45s + Zoin Half-Hour Stinger',
    podC: 'Boom 30s + MTN 15s + Zoin Radio ID',
    verifiedFactRefs: ['macro_boz_zamstats'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 6,
    timeWindowLabel: '06:00 – 07:00 CAT',
    channelSlug: 'zoin-music',
    fallbackChannelName: '17:00 Drive Music Mix',
    showTitle: 'The Zed Morning Rush: Early Commute',
    hostsLabel: 'DJ Mwape & Chipo Bwalya',
    hostOneName: 'DJ Mwape',
    hostTwoName: 'Chipo Bwalya',
    isVoiceTrack: false,
    interactionMode: 'ai_dual',
    languageFocus: 'English / Bemba / Nyanja',
    segment1Script:
      "Mwape: Y'ello Lusaka! Y'ello Copperbelt! Rise and shine—it is six hours Central African Time, and you are riding with DJ Mwape and Chipo Bwalya on Zoin Radio!\nChipo: Good morning Zambia! If you are hitting Great East Road past Arcades, coming inbound on Kafue Road past Makeni turn-off, or heading through Kitwe town center, keep us locked. Plus, today's Zambia geography trivia: Kalambo Falls on the Kalambo River is the second-highest uninterrupted single-drop waterfall in Africa!",
    segment2Script:
      'Mwape: Also on your morning drive—remember VAT was reinstated on petrol and diesel effective December first, 2026, so smooth driving and combined errands help stretch every Kwacha at the pump.\nChipo: |yeah| Clean Zed Afro-Pop and upbeat classics coming right at you while commuters roll into town.',
    segment3Script:
      'Chipo: Send your traffic eyes and morning shout-outs right inside the Zoin Radio player!\nMwape: Which junction is moving fastest right now—Great North Road or Independence Avenue?',
    segment4Script:
      'Mwape: Keep your focus sharp on the morning road, Zambia.\nChipo: We roll straight into Hour Two of The Zed Morning Rush at seven hours CAT—Peak Gridlock Mix!',
    podA: 'MTN 30s + Boom 15s + Zoin Radio ID',
    podB: 'Boom 45s + Zoin Half-Hour Stinger',
    podC: 'Boom 30s + MTN 15s + Zoin Radio ID',
    verifiedFactRefs: ['macro_boz_zamstats'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 7,
    timeWindowLabel: '07:00 – 08:00 CAT',
    channelSlug: 'zoin-music',
    fallbackChannelName: '17:00 Drive Music Mix',
    showTitle: 'The Zed Morning Rush: Peak Gridlock Mix',
    hostsLabel: 'Chipo Bwalya & DJ Mwape',
    hostOneName: 'Chipo Bwalya',
    hostTwoName: 'DJ Mwape',
    isVoiceTrack: false,
    interactionMode: 'ai_dual',
    languageFocus: 'English / Bemba / Nyanja',
    segment1Script:
      'Chipo: Seven hours Central African Time—peak school and office rush across Lusaka, Ndola, and Livingstone! Send us your WhatsApp road alerts so fellow drivers can plan around bottlenecks.\nMwape: And while you navigate traffic, we are dropping back-to-back Zed Beats, Amapiano, and fresh Zambian releases to keep your energy right!',
    segment2Script:
      'Chipo: Quick headline while you wait at the lights: Zambia received 44 Starlink kits from Both Ends Believing yesterday for child-care centers across Lusaka, Copperbelt, and Southern provinces.\nMwape: |yeah| Real connectivity upgrades on the ground while we spin the hottest local rhythms in the studio.',
    segment3Script:
      'Mwape: Tap Ask or Shout-Out right now—tell us what song you need to survive morning gridlock!\nChipo: Big love to every parent doing the school run and every kombi crew keeping Zambia moving.',
    segment4Script:
      'Chipo: Almost at your desk or morning gate—keep smiling through traffic.\nMwape: Next at eight hours CAT, we close The Zed Morning Rush with Desk and Shop Arrival!',
    podA: 'MTN 30s + Boom 15s + Zoin Radio ID',
    podB: 'MTN 45s + Zoin Half-Hour Stinger',
    podC: 'Boom 30s + MTN 15s + Zoin Radio ID',
    verifiedFactRefs: ['tech_starlink_beb'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 8,
    timeWindowLabel: '08:00 – 09:00 CAT',
    channelSlug: 'zoin-music',
    fallbackChannelName: '17:00 Drive Music Mix',
    showTitle: 'The Zed Morning Rush: Desk & Shop Arrival',
    hostsLabel: 'Chipo Bwalya & DJ Mwape',
    hostOneName: 'Chipo Bwalya',
    hostTwoName: 'DJ Mwape',
    isVoiceTrack: false,
    interactionMode: 'ai_dual',
    languageFocus: 'English / Bemba / Nyanja',
    segment1Script:
      'Chipo: Eight hours Central African Time—welcome to everyone opening shop doors in Kamwala, settling into offices in Longacres, or clocking in on the Copperbelt.\nMwape: We are spinning your top WhatsApp song requests for the next sixty minutes before handing over at nine hours to Musonda Tembo and Chipo Bwalya on Kwacha Finance and Markets.',
    segment2Script:
      'Chipo: For retailers and shopkeepers opening shutters today, don\'t forget Zoin shoppers can scan everyday Boom and Zambeef till slips for instant Juzzup rewards.\nMwape: Clean grooves, crisp morning energy, and zero dead air as Zambia gets down to business.',
    segment3Script:
      'Mwape: Last call for Morning Rush song requests—drop the artist and track in the Zoin player right now!\nChipo: Big ups to our Kamwala, Cairo Road, and Chisokone traders tuning in loud.',
    segment4Script:
      'Chipo: Have a productive morning session at the shop or office.\nMwape: At nine hours Central African Time, Musonda Tembo and Chipo Bwalya ring the Opening Bell on Kwacha Finance and Markets!',
    podA: 'Boom 30s + MTN 15s + Zoin Radio ID',
    podB: 'MTN 45s + Zoin Half-Hour Stinger',
    podC: 'MTN 30s + Boom 15s + Zoin Radio ID',
    verifiedFactRefs: [],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 9,
    timeWindowLabel: '09:00 – 10:00 CAT',
    channelSlug: 'finance',
    fallbackChannelName: 'Kwacha Finance & Markets',
    showTitle: 'Opening Bell Lusaka: Macro & FX Watch',
    hostsLabel: 'Musonda Tembo & Chipo Bwalya',
    hostOneName: 'Musonda Tembo',
    hostTwoName: 'Chipo Bwalya',
    isVoiceTrack: false,
    interactionMode: 'ai_dual',
    languageFocus: 'English',
    segment1Script:
      'Musonda: Good morning Zambia, and welcome to Kwacha Finance and Markets on Zoin Radio. It is nine hours Central African Time on Thursday, December tenth. Let us put verified December 2026 macro numbers on the table: Bank of Zambia USD to Kwacha mid-rate stands at 21.14 Kwacha—K21.1420—and November 2026 annual inflation is 6.4 percent.\nChipo: Breaking that down for households, Musonda, ZamStats recorded food inflation at 5.3 percent while non-food inflation sits at 8.2 percent, with the Monetary Policy Rate holding at 10.75 percent and VAT reinstated on petrol and diesel effective December first, 2026.',
    segment2Script:
      'Musonda: Why does non-food inflation at 8.2 percent matter right after December first? Because reinstated fuel VAT touches logistics, public transport budgeting, and shop restocking costs.\nChipo: |mhm| At the same time, holding single-digit headline inflation at 6.4 percent and an anchored BoZ mid-rate around K21.1420 gives importers and SMEs clearer year-end planning.',
    segment3Script:
      'Chipo: Listeners in Lusaka, Kitwe, and Livingstone—what non-food expense are you trimming this December, and are you parking spare cash in mobile money savings or Treasury Bills under the 10.75 percent policy rate?\nMusonda: Send your questions right in the Zoin Radio console.',
    segment4Script:
      'Musonda: Key takeaway this hour: track fuel-linked transport costs separately from core groceries, and lock supplier invoices early.\nChipo: Stay right here for Hour Two of Kwacha Finance and Markets at ten hours CAT—SME Treasury & LuSE Watch!',
    podA: 'Boom 30s + MTN 15s + Zoin Radio ID',
    podB: 'MTN 45s + Zoin Half-Hour Stinger',
    podC: 'MTN 30s + Boom 15s + Zoin Radio ID',
    verifiedFactRefs: ['macro_boz_zamstats'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 10,
    timeWindowLabel: '10:00 – 11:00 CAT',
    channelSlug: 'finance',
    fallbackChannelName: 'Kwacha Finance & Markets',
    showTitle: 'Mid-Morning Money: SME Cashflow & LuSE Watch',
    hostsLabel: 'Musonda Tembo & Chipo Bwalya',
    hostOneName: 'Musonda Tembo',
    hostTwoName: 'Chipo Bwalya',
    isVoiceTrack: false,
    interactionMode: 'ai_dual',
    languageFocus: 'English',
    segment1Script:
      'Musonda: Ten hours Central African Time—Hour two of Kwacha Finance and Markets on Zoin Radio. With the Bank of Zambia Monetary Policy Rate at 10.75 percent and USD/ZMW mid-rate at K21.1420, smart Zambian SMEs are tightening working-capital cycles.\nChipo: Exactly, Musonda. Whether you import electronics or distribute local consumer staples, turning stock faster rather than holding idle inventory protects cashflow when borrowing costs stay disciplined.',
    segment2Script:
      'Musonda: Let us also talk Lusaka Securities Exchange retail participation—building consistent monthly investments in dividend-paying Zambian blue chips alongside government paper.\nChipo: |yeah| Even small mobile-verified retail contributions compound cleanly when families avoid impulse festive debt.',
    segment3Script:
      'Chipo: Quick listener money trivia: If annual inflation is 6.4 percent and your idle cash sits uninvested at zero return, how fast does purchasing power shrink? Drop your budgeting hack in the player!\nMusonda: Shout out your SME town and sector and let us unpack your margin strategy.',
    segment4Script:
      'Musonda: Keep separate business and household mobile wallets this December.\nChipo: Next at eleven hours CAT, Bungu Mutale and Chipo Bwalya take you to Copperbelt Power and Clean Interconnectors!',
    podA: 'MTN 30s + Boom Soft 15s + Zoin Radio ID',
    podB: 'Boom 45s + Zoin Half-Hour Stinger',
    podC: 'Boom 30s + MTN 15s + Zoin Radio ID',
    verifiedFactRefs: ['macro_boz_zamstats'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 11,
    timeWindowLabel: '11:00 – 12:00 CAT',
    channelSlug: 'copper-energy',
    fallbackChannelName: 'Zoi Copper & Energy',
    showTitle: 'Copperbelt Power & Zambia–DRC Interconnectors',
    hostsLabel: 'Bungu Mutale & Chipo Bwalya',
    hostOneName: 'Bungu Mutale',
    hostTwoName: 'Chipo Bwalya',
    isVoiceTrack: false,
    interactionMode: 'ai_dual',
    languageFocus: 'English / Bemba',
    segment1Script:
      'Bungu: Eleven hours Central African Time—welcome to Zoi Copper and Energy on Zoin Radio. Big infrastructure news for Southern Africa\'s mining belt: construction groundbreaking is underway on two new high-voltage international power interconnectors between Zambia and the Democratic Republic of Congo.\nChipo: And those two interconnectors are backed by a 250 million dollar investment from Mercuria—strengthening cross-border grid reliability right where Copperbelt smelters and industrial corridors need dependable megawatts.',
    segment2Script:
      'Bungu: Why do high-voltage Zambia–DRC interconnectors matter to an everyday welder in Kitwe or cold-room operator in Ndola?\nChipo: |yeah| Stronger cross-border wheeling capacity stabilizes grid frequency across the Southern African Power Pool while local commercial solar and battery microgrids keep SMEs running seamlessly.',
    segment3Script:
      'Chipo: Engineers, solar installers, and Copperbelt contractors—weigh in via the Zoin Radio console! How has solar backup changed operating costs at your workshop?\nBungu: Muli shani ba Kitwe, Chingola, na Solwezi—your voices build this show.',
    segment4Script:
      'Bungu: Watch how the 250 million dollar Mercuria Zambia–DRC interconnector build creates engineering and local supply-chain demand.\nChipo: At twelve hours Central African Time, Tasha Phiri and DJ Mwape go live with Tech, AI & Lusaka Startups!',
    podA: 'Boom 30s + MTN 15s + Zoin Radio ID',
    podB: 'MTN 45s + Zoin Half-Hour Stinger',
    podC: 'MTN 30s + Boom Soft 15s + Zoin Radio ID',
    verifiedFactRefs: ['energy_mercuria_drc'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 12,
    timeWindowLabel: '12:00 – 13:00 CAT',
    channelSlug: 'tech-startups',
    fallbackChannelName: 'Zoi Tech & Hustle',
    showTitle: 'Midday Tech Spotlight: 44 Starlink Kits & Local Software',
    hostsLabel: 'Tasha Phiri & DJ Mwape',
    hostOneName: 'Tasha Phiri',
    hostTwoName: 'DJ Mwape',
    isVoiceTrack: false,
    interactionMode: 'ai_live_interview',
    languageFocus: 'English',
    segment1Script:
      "Tasha: Twelve hours Central African Time—welcome to the Lunchtime Rush on Zoi Tech and Hustle! On December ninth, Zambia's Ministry of Community Development and Social Services received 44 Starlink kits from Both Ends Believing for child-care facilities across Lusaka, Copperbelt, and Southern provinces.\nMwape: Those 44 Starlink kits specifically power the Children First Software—giving child-care centers reliable satellite broadband to track records, welfare, and family placement cleanly even outside fiber zones!",
    segment2Script:
      'Tasha: Think about the blueprint that sets for Zambian civic tech: pair low-earth-orbit connectivity with purposeful software built for real social impact.\nMwape: Meanwhile for Lusaka app builders, optimizing low-data audio and fast receipt verification ensures every Zambian smartphone user stays connected without burning bundles.',
    segment3Script:
      'Tasha: Founders, developers, and community tech leads—tap Call In Live right now on your screen! Tell Zambia what software problem you are solving this month.\nMwape: Drop a question in the interactive studio chat and let us test your pitch live on air!',
    segment4Script:
      'Tasha: Shout-out to Both Ends Believing and community social workers adopting Children First Software across all three provinces.\nMwape: Next at thirteen hours CAT, Musonda Tembo and Tasha Phiri return for Midday Harvest Desk on Zoi Agri-Smart!',
    podA: 'MTN 30s + Boom 15s + Zoin Radio ID',
    podB: 'Boom 45s + Zoin Half-Hour Stinger',
    podC: 'Boom 30s + MTN 15s + Zoin Radio ID',
    verifiedFactRefs: ['tech_starlink_beb'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 13,
    timeWindowLabel: '13:00 – 14:00 CAT',
    channelSlug: 'agribusiness',
    fallbackChannelName: 'Agri-Business & Harvest',
    showTitle: 'Midday Harvest Desk: Cold Chains, Feed & Off-Takers',
    hostsLabel: 'Musonda Tembo & Tasha Phiri',
    hostOneName: 'Musonda Tembo',
    hostTwoName: 'Tasha Phiri',
    isVoiceTrack: false,
    interactionMode: 'ai_live_interview',
    languageFocus: 'English / Nyanja',
    segment1Script:
      'Musonda: Thirteen hours Central African Time on Zoin Radio—Hour two of Agri-Business and Harvest for Thursday, December tenth. Let us connect farm production to retail shelves while November food inflation sits at 5.3 percent.\nTasha: Smart poultry, dairy, and horticulture cooperatives in Chisamba, Choma, and Chipata are cutting spoilage in half by sharing solar cold-room hubs and locking predictable weekly off-taker agreements.',
    segment2Script:
      'Musonda: Remember too that VAT reinstated on petrol and diesel since December first changes haulage economics for rural transporters.\nTasha: |mhm| Consolidating loads across neighboring smallholders in a cooperative saves fuel per crate of tomatoes or bags of soya.',
    segment3Script:
      'Tasha: Agronomists and agro-dealers tuned in right now—join our live interview line or post your province crop question!\nMusonda: Let us compare farm-gate transport strategies between Eastern and Southern corridors.',
    segment4Script:
      'Musonda: Aggregate your harvest loads, verify buyer settlement terms, and protect your cold chain.\nTasha: Up next at fourteen hours CAT, Chipo Bwalya and Tasha Phiri host Health, Youth and Hustle!',
    podA: 'Boom 30s + MTN 15s + Zoin Radio ID',
    podB: 'MTN 45s + Zoin Half-Hour Stinger',
    podC: 'MTN 30s + Boom 15s + Zoin Radio ID',
    verifiedFactRefs: ['macro_boz_zamstats'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 14,
    timeWindowLabel: '14:00 – 15:00 CAT',
    channelSlug: 'wellness-hustle',
    fallbackChannelName: 'Zoi Health & Wellness',
    showTitle: 'Afternoon Grind: Maternal Clinics, Nutrition & Hustle Balance',
    hostsLabel: 'Chipo Bwalya & Tasha Phiri',
    hostOneName: 'Chipo Bwalya',
    hostTwoName: 'Tasha Phiri',
    isVoiceTrack: false,
    interactionMode: 'ai_live_interview',
    languageFocus: 'English / Nyanja',
    segment1Script:
      'Chipo: Fourteen hours Central African Time—welcome to Zoi Health and Wellness on Zoin Radio. This afternoon we pair preventive community care with sustainable work energy.\nTasha: And look at how social care infrastructure connects too: those 44 Starlink kits delivered to child-care facilities across Lusaka, Copperbelt, and Southern provinces help guardians and clinics sync child welfare records through Children First Software.',
    segment2Script:
      'Chipo: On everyday household nutrition with ZamStats food inflation at 5.3 percent—seasonal leafy greens like chibwabwa and bondwe, kapenta, beans, and groundnuts deliver unbeatable protein and iron on a lean budget.\nTasha: |yeah| Hydrate well through warm afternoon work shifts and protect seven hours of real sleep.',
    segment3Script:
      'Tasha: Community nurses, pharmacists, and young founders—call in live or drop your health question in the studio chat!\nChipo: What is your go-to affordable high-energy lunch across Lusaka or Ndola?',
    segment4Script:
      'Chipo: Strong businesses depend on healthy minds and rested families.\nTasha: Coming up at fifteen hours CAT, DJ Mwape and Tasha Phiri bring Grow Zambia Campus Hour to UNZA, CBU, and Mulungushi!',
    podA: 'MTN 30s + Boom Soft 15s + Zoin Radio ID',
    podB: 'Boom 45s + Zoin Half-Hour Stinger',
    podC: 'Boom Soft 15s + MTN 30s + Zoin Radio ID',
    verifiedFactRefs: ['tech_starlink_beb', 'macro_boz_zamstats'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 15,
    timeWindowLabel: '15:00 – 16:00 CAT',
    channelSlug: 'campus-youth',
    fallbackChannelName: 'Zoi Campus & Youth',
    showTitle: 'Campus & Youth Career Desk: Engineering, FinTech & AI',
    hostsLabel: 'DJ Mwape & Tasha Phiri',
    hostOneName: 'DJ Mwape',
    hostTwoName: 'Tasha Phiri',
    isVoiceTrack: false,
    interactionMode: 'ai_dual',
    languageFocus: 'English / Bemba',
    segment1Script:
      'Mwape: Fifteen hours Central African Time—shout-out to every student at UNZA, CBU, Mulungushi, and Evelyn Hone locked into Zoi Campus and Youth!\nTasha: Look at two massive signals for your future career right now in Zambia: a 250 million dollar investment breaking ground on Zambia–DRC power interconnectors, and 44 Starlink kits deploying civic cloud tools like Children First Software.',
    segment2Script:
      'Mwape: That means Zambia needs electrical power engineers, grid analysts, data technicians, and practical product designers right here at home.\nTasha: |yeah| Don\'t wait for graduation day—publish real GitHub projects, volunteer on campus field audits, and keep your CV focused on measurable results.',
    segment3Script:
      'Tasha: Campus check-in! Which university or college are you repping this afternoon, and what internship skill are you sharpening over December?\nMwape: Drop your campus shout-out right in the Zoin player!',
    segment4Script:
      'Mwape: Build proof of skill every single week.\nTasha: Next at sixteen hours Central African Time, Musonda Tembo and Chipo Bwalya open Zoi Town Hall across seven Zambian languages!',
    podA: 'MTN 30s + Boom 15s + Zoin Radio ID',
    podB: 'MTN 45s + Zoin Half-Hour Stinger',
    podC: 'Boom 30s + MTN 15s + Zoin Radio ID',
    verifiedFactRefs: ['energy_mercuria_drc', 'tech_starlink_beb'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 16,
    timeWindowLabel: '16:00 – 17:00 CAT',
    channelSlug: 'town-hall',
    fallbackChannelName: 'Zoi Town Hall (7 Languages)',
    showTitle: 'Zoi Town Hall: 7-Language National Briefing & Consumer Desk',
    hostsLabel: 'Musonda Tembo & Chipo Bwalya',
    hostOneName: 'Musonda Tembo',
    hostTwoName: 'Chipo Bwalya',
    isVoiceTrack: false,
    interactionMode: 'ai_live_interview',
    languageFocus: 'Bemba / Nyanja / Tonga / Lozi',
    segment1Script:
      'Musonda: Muli shani, muli bwanji, mwabonwa, muzuhile! Sixteen hours Central African Time on Zoi Town Hall across all ten provinces of Zambia.\nChipo: Today\'s verified civic snapshot: the Bank of Zambia USD/ZMW mid-rate is K21.1420, November inflation held at 6.4 percent with food at 5.3 percent and non-food at 8.2 percent, and 44 Starlink kits were handed over to support child-care centers across Lusaka, Copperbelt, and Southern provinces.',
    segment2Script:
      'Musonda: Across Kaonde, Lunda, Luvale, Tonga, Lozi, Bemba, and Nyanja listener lines—families are also watching fuel-linked transport fares following December first VAT reinstatement.\nChipo: |mhm| Always demand an itemized retail receipt at checkout—not only does it protect your consumer rights, it earns verified Zoin Juzzup rewards every single day.',
    segment3Script:
      'Chipo: Listeners from Mongu, Solwezi, Chipata, Choma, Kasama, and Mansa—call in live on the mic in your preferred language and share one community priority in your district!\nMusonda: Every province gets equal space at Zoi Town Hall.',
    segment4Script:
      'Musonda: Zikomo kwambiri, natotela saana—thank you for building an informed Zambia.\nChipo: At seventeen hours Central African Time, DJ Mwape and Chipo Bwalya fire up the 17:00 Drive Music Mix!',
    podA: 'Boom 30s + MTN 15s + Zoin Radio ID',
    podB: 'MTN 45s + Zoin Half-Hour Stinger',
    podC: 'MTN 30s + Boom Soft 15s + Zoin Radio ID',
    verifiedFactRefs: ['macro_boz_zamstats', 'tech_starlink_beb'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 17,
    timeWindowLabel: '17:00 – 18:00 CAT',
    channelSlug: 'zoin-music',
    fallbackChannelName: '17:00 Drive Music Mix',
    showTitle: '17:00 Drive Music Mix: Evening Rush Hour',
    hostsLabel: 'DJ Mwape & Chipo Bwalya',
    hostOneName: 'DJ Mwape',
    hostTwoName: 'Chipo Bwalya',
    isVoiceTrack: false,
    interactionMode: 'ai_dual',
    languageFocus: 'English / Bemba / Nyanja',
    segment1Script:
      'Mwape: Seventeen hours Central African Time—clock out, turn the volume up, and ride home with the 17:00 Drive Music Mix on Zoin Radio!\nChipo: Big evening energy from Cairo Road and Addis Ababa Roundabout out to Woodlands, Kabwata, Ndola, and Kitwe! Keep those back-to-back Zed Afro-Pop, Kalindula Fusion, and Copperbelt hip-hop drops rolling.',
    segment2Script:
      'Mwape: Quick evening shout-out while the bass rides smoothly—check your Zoin wallet if you scanned groceries on your way home so every minute of your commute stacks GBuzz.\nChipo: |yeah| Plus don\'t miss tonight\'s sports showdown at nineteen hours CAT—Nkana FC and Green Eagles lead the 2026 MTN Super League tables!',
    segment3Script:
      'Chipo: Send your drive-home shout-out or request the next track in the player right now!\nMwape: Tell us who is riding shotgun with you across Zambia this Thursday evening.',
    segment4Script:
      'Mwape: Keep your hands steady on the wheel and your spirits lifted.\nChipo: Hour Two of the 17:00 Drive Music Mix—Golden Hour Groove—keeps rolling at eighteen hours CAT!',
    podA: 'MTN 30s + Boom 15s + Zoin Radio ID',
    podB: 'Boom 45s + Zoin Half-Hour Stinger',
    podC: 'Boom 30s + MTN 15s + Zoin Radio ID',
    verifiedFactRefs: ['sports_mtn_super_league'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 18,
    timeWindowLabel: '18:00 – 19:00 CAT',
    channelSlug: 'zoin-music',
    fallbackChannelName: '17:00 Drive Music Mix',
    showTitle: '17:00 Drive Music Mix: Golden Hour Groove',
    hostsLabel: 'Chipo Bwalya & DJ Mwape',
    hostOneName: 'Chipo Bwalya',
    hostTwoName: 'DJ Mwape',
    isVoiceTrack: false,
    interactionMode: 'ai_dual',
    languageFocus: 'English / Bemba / Nyanja',
    segment1Script:
      'Chipo: Eighteen hours Central African Time on Zoin Radio—sunset gold across the Zambezi and Hour Two of our evening music drive.\nMwape: We are featuring independent Zambian studio uploads and fan-tipped artists alongside Lusaka sunset favorites before handing over at nineteen hours to Zoi Sports Arena!',
    segment2Script:
      'Chipo: Remember every artist tip on Zoin sends direct GBuzz appreciation to local creators from Kabwe, Ndola, and Lusaka.\nMwape: |mhm| Pure Copperbelt basslines and crisp Amapiano percussion easing you right into dinner time.',
    segment3Script:
      'Mwape: Tap Like on your favorite track cover and tell us which Zambian artist deserves tonight\'s spotlight!\nChipo: Shout out your neighborhood—Chelstone, Chilenje, Riverside, or Kansenshi!',
    segment4Script:
      'Chipo: Stay locked as dusk settles over Zambia.\nMwape: Next at nineteen hours Central African Time, Musonda Tembo joins me in Zoi Sports Arena for the 2026 MTN Super League table breakdown!',
    podA: 'Boom 30s + MTN 15s + Zoin Radio ID',
    podB: 'MTN 45s + Zoin Half-Hour Stinger',
    podC: 'MTN 30s + Boom 15s + Zoin Radio ID',
    verifiedFactRefs: [],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 19,
    timeWindowLabel: '19:00 – 20:00 CAT',
    channelSlug: 'sports-arena',
    fallbackChannelName: 'Zoi Sports Arena',
    showTitle: 'Prime Matchday Desk: 2026 MTN Super League',
    hostsLabel: 'DJ Mwape & Musonda Tembo',
    hostOneName: 'DJ Mwape',
    hostTwoName: 'Musonda Tembo',
    isVoiceTrack: false,
    interactionMode: 'ai_live_interview',
    languageFocus: 'English / Nyanja',
    segment1Script:
      'Mwape: Nineteen hours Central African Time—welcome to Zoi Sports Arena on Zoin Radio! Let us check the verified 2026 MTN Super League standings right now.\nMusonda: In Group A, Nkana FC sits firmly on top with 25 points from 11 matches, holding a five-point cushion over Konkola Blades and Power Dynamos tied on 20 points each. Over in Group B, Green Eagles FC leads on 22 points ahead of ZESCO United on 20 points!',
    segment2Script:
      'Mwape: Kalampa supporters in Wusakile are buzzing at 25 points from 11 games, while Power Dynamos and Konkola Blades know every point at 20 counts in the chase.\nMusonda: |yeah| And in Group B, Green Eagles holding 22 points over a heavyweight like ZESCO United at 20 sets up an electric weekend fixture slate.',
    segment3Script:
      'Mwape: Football fans from Kitwe, Chililabombwe, Choma, and Ndola—tap Call In Live right now! Can Nkana FC protect that five-point lead, or will Power Dynamos and ZESCO United surge back?\nMusonda: Give us your matchday score predictions on air!',
    segment4Script:
      'Mwape: Big respect to every supporter backing local Zambian football cleanly in the stands.\nMusonda: Coming up at twenty hours Central African Time, Tasha Phiri and Chipo Bwalya host Evening Hustle & Financial Peace!',
    podA: 'MTN 30s + Boom 15s + Zoin Radio ID',
    podB: 'Boom 45s + Zoin Half-Hour Stinger',
    podC: 'Boom 30s + MTN 15s + Zoin Radio ID',
    verifiedFactRefs: ['sports_mtn_super_league'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 20,
    timeWindowLabel: '20:00 – 21:00 CAT',
    channelSlug: 'wellness-hustle',
    fallbackChannelName: 'Zoi Health & Wellness',
    showTitle: 'Night Chill: Mental Focus, Family Calm & Smart Budgeting',
    hostsLabel: 'Chipo Bwalya & Tasha Phiri',
    hostOneName: 'Chipo Bwalya',
    hostTwoName: 'Tasha Phiri',
    isVoiceTrack: false,
    interactionMode: 'ai_dual',
    languageFocus: 'English / Nyanja',
    segment1Script:
      'Chipo: Twenty hours Central African Time on Zoin Radio—wind down cleanly with Zoi Health and Wellness.\nTasha: Tonight we focus on financial peace as a wellness pillar: knowing November 2026 non-food inflation is 8.2 percent while food inflation is 5.3 percent helps families plan end-of-year budgets without midnight anxiety.',
    segment2Script:
      'Chipo: Write tomorrow\'s top three priorities before putting your phone down, keep screens dim after twenty-one hours, and give your household unhurried conversation.\nTasha: |mhm| Calm evening routines rebuild stamina for tomorrow\'s opportunities.',
    segment3Script:
      'Tasha: Share one evening wind-down habit that works in your home via the listener chat.\nChipo: Shout-outs rolling out to families in Lusaka, Kabwe, Livingstone, and Chipata.',
    segment4Script:
      'Chipo: Rest your mind tonight so you wake up sharp.\nTasha: Next at twenty-one hours CAT, Bungu Mutale and Chipo Bwalya dive deep into Copperbelt Energy & Solar Engineering!',
    podA: 'Boom Soft 15s + MTN 30s + Zoin Radio ID',
    podB: 'MTN 45s + Zoin Half-Hour Stinger',
    podC: 'Boom Soft 15s + MTN 30s + Zoin Radio ID',
    verifiedFactRefs: ['macro_boz_zamstats'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 21,
    timeWindowLabel: '21:00 – 22:00 CAT',
    channelSlug: 'copper-energy',
    fallbackChannelName: 'Zoi Copper & Energy',
    showTitle: 'Night Grid & Solar Engineering Roundtable',
    hostsLabel: 'Bungu Mutale & Chipo Bwalya',
    hostOneName: 'Bungu Mutale',
    hostTwoName: 'Chipo Bwalya',
    isVoiceTrack: false,
    interactionMode: 'ai_dual',
    languageFocus: 'English / Bemba',
    segment1Script:
      'Bungu: Twenty-one hours Central African Time—good evening Zambia and welcome back to Zoi Copper and Energy.\nChipo: Tonight we take a deeper engineering look at the two new high-voltage international power interconnectors breaking ground between Zambia and the DRC under Mercuria\'s 250 million dollar investment.',
    segment2Script:
      'Bungu: Cross-border transmission corridors allow surplus clean hydro and solar generation across Southern Africa to balance Copperbelt industrial peaks efficiently.\nChipo: |yeah| Pairing macro grid transmission with commercial lithium-solar storage at district hospitals and SME hubs creates genuine energy resilience.',
    segment3Script:
      'Bungu: Energy technicians and students—what off-grid inverter sizing or solar setup questions do you have tonight? Drop them in the Zoin console!\nChipo: Let us share practical battery longevity habits for Zambian households.',
    segment4Script:
      'Bungu: Clean power unlocks manufacturing, clinics, and digital education alike.\nChipo: Coming up at twenty-two hours CAT, we switch into Arts, Kalindula & Evening Inspiration!',
    podA: 'MTN 30s + Boom Soft 15s + Zoin Radio ID',
    podB: 'Boom 45s + Zoin Half-Hour Stinger',
    podC: 'Boom 30s + MTN 15s + Zoin Radio ID',
    verifiedFactRefs: ['energy_mercuria_drc'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 22,
    timeWindowLabel: '22:00 – 23:00 CAT',
    channelSlug: 'gospel-inspiration',
    fallbackChannelName: 'Zoi Gospel & Inspiration',
    showTitle: 'Night Chill Reflections: Zambian Choirs, Stories & Gratitude',
    hostsLabel: 'Chipo Bwalya & Bungu Mutale',
    hostOneName: 'Chipo Bwalya',
    hostTwoName: 'Bungu Mutale',
    isVoiceTrack: false,
    interactionMode: 'ai_dual',
    languageFocus: 'English / Bemba',
    segment1Script:
      'Chipo: Twenty-two hours Central African Time on Zoin Radio. Let us slow the pace down for an inspiring hour of gratitude, acoustic melodies, and community encouragement.\nBungu: From neighborhood choir fellowships in Lusaka and Kitwe to quiet family reflections across Southern and Eastern provinces, tonight celebrates resilience and kindness.',
    segment2Script:
      'Chipo: Today reminded us how communities thrive when technology serves people—just like 44 Starlink kits equipping child-care facilities with Children First Software.\nBungu: |mhm| Every act of patience and honest craftsmanship leaves Zambia stronger tomorrow.',
    segment3Script:
      'Bungu: Send a late-evening thank-you to someone who encouraged you this week—drop their name in the Zoin Radio player!\nChipo: We are reading your gratitude notes gently on air.',
    segment4Script:
      'Chipo: Sleep peacefully wherever you are listening across Zambia.\nBungu: At twenty-three hours Central African Time, Musonda Tembo and Chipo Bwalya close the Thursday cycle with Global Zambia Diaspora Town Hall!',
    podA: 'Boom Soft 15s + MTN 30s + Zoin Radio ID',
    podB: 'MTN 45s + Zoin Half-Hour Stinger',
    podC: 'MTN 30s + Boom Soft 15s + Zoin Radio ID',
    verifiedFactRefs: ['tech_starlink_beb'],
    useVerbatim: true,
    isActive: true,
  },
  {
    hourIndex: 23,
    timeWindowLabel: '23:00 – 24:00 CAT',
    channelSlug: 'town-hall',
    fallbackChannelName: 'Zoi Town Hall (7 Languages)',
    showTitle: 'Overnight & Diaspora Window: Thursday Dec 10 Zambia Recap',
    hostsLabel: 'Musonda Tembo & Chipo Bwalya',
    hostOneName: 'Musonda Tembo',
    hostTwoName: 'Chipo Bwalya',
    isVoiceTrack: false,
    interactionMode: 'ai_live_interview',
    languageFocus: 'Bemba / Nyanja / Tonga / Lozi',
    segment1Script:
      'Musonda: Twenty-three hours Central African Time—good night Zambia and hello to our diaspora family tuned in from Johannesburg, London, and Washington! Welcome to our Thursday, December tenth overnight recap on Zoi Town Hall.\nChipo: Today\'s verified headline recap: BoZ USD/ZMW mid-rate at K21.1420, November inflation at 6.4 percent with a 10.75 percent policy rate, 44 Starlink kits delivered by BEB for Children First Software, groundbreaking on two 250 million dollar Zambia–DRC power interconnectors, and in football Nkana FC leads Group A on 25 points while Green Eagles leads Group B on 22 points!',
    segment2Script:
      'Musonda: Look at the breadth of progress moving across Zambia—macroeconomic anchors, cross-border Copperbelt energy investment, and digital inclusion reaching child-care centers in three provinces.\nChipo: |yeah| And diaspora listeners co-investing back home can follow every market pulse cleanly right here on Zoin Radio.',
    segment3Script:
      'Chipo: Calling UK, South Africa, North America, and late-night Zambian listeners—drop your city in the live player chat or tap Call In Live for a quick hello!\nMusonda: Which Zambian province is home for you?',
    segment4Script:
      'Musonda: Thank you for spending Thursday, December tenth across all ten official Zoin Radio channels.\nChipo: Coming up at zero hours Central African Time, Bungu Mutale and I return with Midnight Roots and Kalindula to begin a fresh day!',
    podA: 'MTN 30s + Boom Soft 15s + Zoin Radio ID',
    podB: 'Boom 45s + Zoin Half-Hour Stinger',
    podC: 'Boom Soft 15s + MTN 30s + Zoin Radio ID',
    verifiedFactRefs: [
      'macro_boz_zamstats',
      'tech_starlink_beb',
      'energy_mercuria_drc',
      'sports_mtn_super_league',
    ],
    useVerbatim: true,
    isActive: true,
  },
];

export interface LusakaCatParts {
  catHour: number;
  catMinute: number;
  catSecond: number;
  catDateStr: string;
  shortHourStr: string;
  hourSlotKey: string;
  timeWindowLabel: string;
  secondsIntoHour: number;
}

export function getLusakaCatParts(now = new Date(), hourOverride?: number | null): LusakaCatParts {
  // Lusaka CAT is strictly UTC+2 year-round (no DST)
  const catDate = new Date(now.getTime() + 2 * 3600_000);
  const actualHour = catDate.getUTCHours();
  const catHour =
    typeof hourOverride === 'number' && Number.isInteger(hourOverride) && hourOverride >= 0 && hourOverride <= 23
      ? hourOverride
      : actualHour;
  const catMinute = catDate.getUTCMinutes();
  const catSecond = catDate.getUTCSeconds();
  const catDateStr = catDate.toISOString().slice(0, 10);
  const hh = String(catHour).padStart(2, '0');
  const nextHh = String((catHour + 1) % 24 || 24).padStart(2, '0');
  const shortHourStr = `${hh}:00`;
  return {
    catHour,
    catMinute,
    catSecond,
    catDateStr,
    shortHourStr,
    hourSlotKey: `${catDateStr}T${hh}:00CAT`,
    timeWindowLabel: `${hh}:00 – ${nextHh === '00' ? '24' : nextHh}:00 CAT`,
    secondsIntoHour: catMinute * 60 + catSecond,
  };
}

export function findActiveScheduleBlockForChannel(
  channelSlug: string,
  catHour: number,
  hours: HourlyBroadcastScriptBlock[]
): HourlyBroadcastScriptBlock | null {
  const exactCurrent = hours.find(
    (h) => h.isActive && h.hourIndex === catHour && h.channelSlug === channelSlug
  );
  if (exactCurrent) return exactCurrent;
  const forChannel = hours.filter((h) => h.isActive && h.channelSlug === channelSlug);
  if (forChannel.length === 0) return null;
  const pastOrNow = forChannel.filter((h) => h.hourIndex <= catHour);
  return pastOrNow.length > 0 ? pastOrNow[pastOrNow.length - 1] : forChannel[catHour % forChannel.length];
}

export function formatSpokenCatTime(catHour: number, catMinute: number): string {
  const hh = String(catHour).padStart(2, '0');
  const mm = String(catMinute).padStart(2, '0');
  return `${hh}:${mm}`;
}

export const DEFAULT_BROADCAST_DYNAMIC_TOKENS: Record<string, string> = {
  usd_zmw_rate: 'K21.1420',
  inflation_rate: '6.4%',
  food_inflation_rate: '5.3%',
  non_food_inflation_rate: '8.2%',
  mpr_rate: '10.75%',
  copper_price: 'LME Copperbelt reference steady',
  lusaka_traffic_status: 'Great East Rd & Kafue Rd active rush',
  soweto_maize_price_range: 'K330–K380 per 50kg bag',
  soweto_groundnuts_price: 'K1,150–K1,350 per 50kg',
  soweto_tomato_price: 'K180–K240 per crate',
  super_league_top_standings:
    'Nkana FC leads Group A with 25 pts (11 matches) ahead of Konkola Blades and Power Dynamos on 20 pts; Green Eagles FC leads Group B with 22 pts ahead of ZESCO United on 20 pts',
  upcoming_super_league_fixtures:
    'Sat Dec 12: Power Dynamos vs Kansanshi Dynamos, Nkana vs NAPSA Stars, ZESCO United vs Roan United',
  mtn_ussd_code: '*117#',
};

export function interpolateBroadcastTokens(
  text: string,
  tokenMap?: Record<string, string> | null
): string {
  if (!text || !text.includes('{{')) return text;
  const merged: Record<string, string> = {
    ...DEFAULT_BROADCAST_DYNAMIC_TOKENS,
    ...(tokenMap || {}),
  };
  return text.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (full, key: string) => {
    const val = merged[key];
    return typeof val === 'string' && val.trim() ? val.trim() : full;
  });
}

export function composeFullPodcastScriptsFromHourBlock(
  block: HourlyBroadcastScriptBlock,
  advert?: { brandName: string; title: string; body: string; claimCode: string | null } | null,
  liveSync?: { catHour: number; catMinute: number; catTimeStr: string } | null,
  tokenMap?: Record<string, string> | null
): {
  title: string;
  summary: string;
  part1Script: string;
  commercialScript: string;
  part2Script: string;
  fullTranscript: string;
} {
  let rawSeg1 = interpolateBroadcastTokens(block.segment1Script.trim(), tokenMap);
  const resolvedSeg2 = interpolateBroadcastTokens(block.segment2Script.trim(), tokenMap);
  const resolvedSeg3 = interpolateBroadcastTokens(block.segment3Script.trim(), tokenMap);
  const resolvedSeg4 = interpolateBroadcastTokens(block.segment4Script.trim(), tokenMap);
  const resolvedPodA = interpolateBroadcastTokens(block.podA, tokenMap);
  const resolvedPodB = interpolateBroadcastTokens(block.podB, tokenMap);
  const resolvedPodC = interpolateBroadcastTokens(block.podC, tokenMap);

  const isEncoreSlot = Boolean(liveSync && liveSync.catHour !== block.hourIndex);
  if (liveSync && isEncoreSlot) {
    const h1 = (block.hostOneName || 'Host').split(/\s+/)[0];
    const spokenNow = formatSpokenCatTime(liveSync.catHour, liveSync.catMinute);
    // Avoid jarring contradictory hour claims at top of an off-slot encore playback
    rawSeg1 = rawSeg1.replace(
      /\b(It is\s+)?(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|twenty-one|twenty-two|twenty-three)\s+hours?\s+Central\s+African\s+Time[^.!?\n]*[.!?—-]?/gi,
      ''
    ).replace(/([A-Za-z]+:\s*)[—\-\s]+/g, '$1').trim();
    rawSeg1 = `${h1}: Live Lusaka time check—it is ${spokenNow} Central African Time on Zoin Radio! Bringing you an encore session of ${block.showTitle}, scheduled at ${block.timeWindowLabel}.\n${rawSeg1}`;
  }

  const part1Script = [rawSeg1, resolvedSeg2].filter(Boolean).join('\n');

  const adSummaryLine = advert
    ? `Quick word from ${advert.brandName}: ${advert.title}. ${interpolateBroadcastTokens(advert.body, tokenMap)}${
        advert.claimCode ? ` Tap Claim Code ${advert.claimCode} right on your Zoin Radio player for instant Juzzup!` : ''
      }`
    : `Zoin Radio Commercial Pod Rotation: Pod A (${resolvedPodA}) · Pod B (${resolvedPodB}) · Pod C (${resolvedPodC}). Stay tuned across all ten official Zoin channels!`;

  const commercialScript = adSummaryLine.trim();

  const part2Script = [resolvedSeg3, resolvedSeg4].filter(Boolean).join('\n');

  const fullTranscript = [
    `[${block.timeWindowLabel}] ${block.showTitle} (${block.hostsLabel})`,
    `--- Segment 1 (:00–:14) ---\n${rawSeg1}`,
    `--- Ad Pod A (:14–:15) ---\n${resolvedPodA}`,
    `--- Segment 2 (:15–:29) ---\n${resolvedSeg2}`,
    `--- Ad Pod B (:29–:30) ---\n${resolvedPodB}`,
    `--- Segment 3 (:30–:44) ---\n${resolvedSeg3}`,
    `--- Ad Pod C (:44–:45) ---\n${resolvedPodC}`,
    `--- Segment 4 (:45–:59) ---\n${resolvedSeg4}`,
  ].join('\n\n');

  const firstSentence = rawSeg1
    .split('\n')[0]
    .replace(/^[^:]+:\s*/, '')
    .trim();

  return {
    title: block.showTitle,
    summary: firstSentence.slice(0, 220),
    part1Script,
    commercialScript,
    part2Script,
    fullTranscript,
  };
}

export interface SchemaV21AdvertInput {
  campaign_code: string;
  advertiser: string;
  spots: Record<string, string>;
}

export interface SchemaV21SegmentInput {
  window: string;
  type: string;
  duration_sec?: number;
  cue?: string;
  script?: string;
  slots?: string[];
}

export interface SchemaV21ScheduleHourInput {
  hour_index: number;
  start_time: string;
  end_time: string;
  channel_id?: number;
  channel_name?: string;
  slug: string;
  show_title: string;
  mode?: string;
  languages?: string[];
  official_channel_hosts?: string[];
  lead_anchor?: string;
  co_host_mode?: string;
  sponsor?: string;
  dynamic_tokens?: string[];
  segments?: SchemaV21SegmentInput[];
}

export interface SchemaV21BroadcastPackInput {
  schema_version?: string;
  network?: string;
  broadcast_date?: string;
  timezone?: string;
  total_hours?: number;
  adverts?: SchemaV21AdvertInput[];
  schedule: SchemaV21ScheduleHourInput[];
}

const SLUG_TO_FALLBACK_CHANNEL: Record<string, string> = {
  'zoin-music': '17:00 Drive Music Mix',
  finance: 'Kwacha Finance & Markets',
  agribusiness: 'Agri-Business & Harvest',
  'tech-startups': 'Tech, AI & Lusaka Startups',
  'campus-youth': 'Grow Zambia Agenda',
  'copper-energy': 'Green Economy & Clean Energy',
  'sports-arena': 'Zoi Sports Arena',
  'gospel-inspiration': 'Arts, Kalindula & Heritage',
  'wellness-hustle': 'Health, Youth & Hustle',
  'town-hall': 'Zoi Town Hall (7 Languages)',
};

function formatPodSlotString(slots: string[] | undefined): string {
  if (!slots || slots.length === 0) return 'YELLO48:30s + BOOM48:15s + ZOIN_ID:15s';
  return slots
    .map((s) =>
      s
        .replace('YELLO48:', 'MTN ')
        .replace('BOOM48:15s_soft', 'Boom Soft 15s')
        .replace('BOOM48:', 'Boom ')
        .replace('ZOIN_ID:15s', 'Zoin Radio ID')
        .replace('ZOIN_STINGER:15s', 'Zoin Half-Hour Stinger')
    )
    .join(' + ');
}

function parseStartHourFromSchedule(item: SchemaV21ScheduleHourInput): number {
  const m = /^(\d{1,2}):/.exec(String(item.start_time || ''));
  if (m) {
    const h = Number(m[1]);
    if (h >= 0 && h <= 23) return h;
  }
  const idx = Number(item.hour_index);
  if (idx >= 1 && idx <= 24) return idx - 1;
  return Math.max(0, Math.min(23, idx));
}

export function parseSchemaV21BroadcastPack(
  rawInput: unknown,
  spokenNarrativeOverrides?: Record<number, Partial<HourlyBroadcastScriptBlock>>
): {
  packDate: string;
  hours: HourlyBroadcastScriptBlock[];
  adverts: SchemaV21AdvertInput[];
  referencedTokens: string[];
} {
  const obj =
    typeof rawInput === 'string'
      ? (JSON.parse(rawInput) as SchemaV21BroadcastPackInput)
      : (rawInput as SchemaV21BroadcastPackInput);
  if (!obj || !Array.isArray(obj.schedule) || obj.schedule.length === 0) {
    throw new Error('Broadcast pack JSON must contain a non-empty schedule array');
  }

  const packDate =
    typeof obj.broadcast_date === 'string' && obj.broadcast_date.trim()
      ? /^\d{4}-\d{2}-\d{2}$/.test(obj.broadcast_date.trim())
        ? `${obj.broadcast_date.trim()} (${obj.timezone || 'Africa/Lusaka (CAT)'})`
        : obj.broadcast_date.trim()
      : BROADCAST_PACK_DATE_DEFAULT;

  const referencedTokenSet = new Set<string>();
  const hours: HourlyBroadcastScriptBlock[] = [];

  for (const entry of obj.schedule) {
    const hourIndex = parseStartHourFromSchedule(entry);
    const override = spokenNarrativeOverrides?.[hourIndex];
    const hosts = Array.isArray(entry.official_channel_hosts) && entry.official_channel_hosts.length > 0
      ? entry.official_channel_hosts
      : ['DJ Mwape', 'Chipo Bwalya'];
    const leadClean = (entry.lead_anchor || hosts[0] || 'DJ Mwape').replace(/\s*\(Voice-Track\)/i, '').trim();
    const otherHost = hosts.find((h) => h !== leadClean) || (hosts[1] ?? null);
    const hostOneName = override?.hostOneName || leadClean;
    const hostTwoName = override?.hostTwoName !== undefined ? override.hostTwoName : otherHost;
    const isVoiceTrack = entry.mode === 'automated_vt' || /voice-track/i.test(String(entry.lead_anchor || ''));
    const h1First = hostOneName.split(/\s+/)[0];
    const h2First = hostTwoName ? hostTwoName.split(/\s+/)[0] : h1First;

    const segs = Array.isArray(entry.segments) ? entry.segments : [];
    const editorialSegs = segs.filter((s) => s.type !== 'ad_pod');
    const podSegs = segs.filter((s) => s.type === 'ad_pod');

    const buildLine = (seg: SchemaV21SegmentInput | undefined, fallbackCue: string, speaker: string) => {
      if (seg?.script && seg.script.trim()) return seg.script.trim();
      const cueText = (seg?.cue || fallbackCue).trim();
      return `${speaker}: ${cueText}`;
    };

    const segment1Script =
      override?.segment1Script ||
      buildLine(
        editorialSegs[0],
        `Welcome to ${entry.show_title} at ${entry.start_time} CAT on Zoin Radio.`,
        h1First
      );
    const segment2Script =
      override?.segment2Script ||
      buildLine(editorialSegs[1], `${entry.show_title} local analysis across Zambia.`, h2First);
    const segment3Script =
      override?.segment3Script ||
      buildLine(editorialSegs[2], `Interactive listener segment and voice notes on Zoin Radio.`, h1First);
    const segment4Script =
      override?.segment4Script ||
      buildLine(editorialSegs[3], `Closing takeaways as we hand over toward ${entry.end_time} CAT.`, h2First);

    const podA = override?.podA || formatPodSlotString(podSegs[0]?.slots);
    const podB = override?.podB || formatPodSlotString(podSegs[1]?.slots);
    const podC = override?.podC || formatPodSlotString(podSegs[2]?.slots);

    for (const tok of entry.dynamic_tokens || []) {
      const clean = String(tok).replace(/^\{\{|\}\}$/g, '').trim();
      if (clean) referencedTokenSet.add(clean);
    }

    const factRefs: string[] = [];
    const combinedText = `${segment1Script} ${segment2Script} ${segment3Script}`;
    if (/K21\.1420|6\.4|10\.75|inflation|usd_zmw_rate/i.test(combinedText)) factRefs.push('macro_boz_zamstats');
    if (/Starlink|Children First/i.test(combinedText)) factRefs.push('tech_starlink_beb');
    if (/Mercuria|interconnector|250/i.test(combinedText)) factRefs.push('energy_mercuria_drc');
    if (/Nkana FC|Green Eagles|Super League|super_league/i.test(combinedText)) factRefs.push('sports_mtn_super_league');

    hours.push({
      hourIndex,
      timeWindowLabel: `${entry.start_time} – ${entry.end_time} CAT`,
      channelSlug: entry.slug,
      fallbackChannelName: entry.channel_name || SLUG_TO_FALLBACK_CHANNEL[entry.slug] || entry.slug,
      showTitle: entry.show_title,
      hostsLabel:
        override?.hostsLabel ||
        (isVoiceTrack && hostTwoName
          ? `${hostOneName} (Voice-Track) & ${hostTwoName} (Voice-Track)`
          : hostTwoName
          ? `${hostOneName} & ${hostTwoName}`
          : hostOneName),
      hostOneName,
      hostTwoName,
      isVoiceTrack,
      interactionMode: entry.mode === 'live_interview' ? 'ai_live_interview' : 'ai_dual',
      languageFocus: Array.isArray(entry.languages) && entry.languages.length > 0 ? entry.languages.join(' / ') : 'English',
      segment1Script,
      segment2Script,
      segment3Script,
      segment4Script,
      podA,
      podB,
      podC,
      verifiedFactRefs: factRefs,
      useVerbatim: true,
      isActive: true,
    });
  }

  return {
    packDate,
    hours: hours.sort((a, b) => a.hourIndex - b.hourIndex),
    adverts: Array.isArray(obj.adverts) ? obj.adverts : [],
    referencedTokens: Array.from(referencedTokenSet),
  };
}

export const DEC_10_2026_V21_PACK_JSON: SchemaV21BroadcastPackInput = {
  schema_version: '2.1.0',
  network: 'Zoin Radio',
  broadcast_date: 'Thursday, December 10, 2026',
  timezone: 'Africa/Lusaka (CAT)',
  total_hours: 24,
  adverts: [
    {
      campaign_code: 'YELLO48',
      advertiser: 'MTN Zambia',
      spots: {
        '15s': "Stay fast with MTN Y'ello 48—48 hours of non-stop data and calls. Dial {{mtn_ussd_code}} or open MyMTN. Everywhere You Go.",
        '30s': "Lusaka to Kitwe, don't let slow data interrupt your day! Dial {{mtn_ussd_code}} or open the MyMTN App to activate the Y'ello 48 bundle—48 hours of fast streaming, WhatsApp, and clear calls at an affordable Kwacha rate. Whether you're commuting along Great East Road or streaming Zoin Radio live, stay connected with MTN—Everywhere You Go.",
        '45s': "From Lusaka tech hubs to Copperbelt towns and rural districts, staying online shouldn't drain your wallet. With Y'ello 48, get 48 hours of reliable mobile data and voice access so you can run your business, message family, and stream live audio without limits. Dial {{mtn_ussd_code}} or use the MyMTN App today. MTN—Everywhere You Go.",
      },
    },
    {
      campaign_code: 'BOOM48',
      advertiser: 'Trade Kings Boom',
      spots: {
        '15s_soft': 'Clean mornings start with Boom—trusted in Zambian homes from dawn to dusk. Trade Kings, proudly made in Zambia.',
        '15s': 'Tough rainy-season mud? One scoop of Boom Detergent builds rich foam that lifts dirt fast. Trade Kings—Proudly Made in Zambia.',
        '30s': 'Rainy-season mud on school uniforms or stubborn sports stains? Let Boom Detergent Paste and Washing Powder do the heavy work. One scoop builds rich foam that lifts tough dirt while staying gentle on hands and leaving clothes fresh. Pick up your pack at your nearest shop today. Boom—Proudly Made in Zambia by Trade Kings.',
        '45s': 'From rainy-season school uniforms to weekend football kits and household laundry, Zambian families trust Boom Detergent Paste and Washing Powder. Formulated for rich, long-lasting foam that lifts stubborn dirt while staying gentle on hands, Boom keeps your wardrobe fresh every day. Pick up your family pack at your nearest shop today. Boom—Proudly Made in Zambia by Trade Kings.',
      },
    },
  ],
  schedule: [
    {
      hour_index: 1,
      start_time: '00:00',
      end_time: '01:00',
      channel_id: 7,
      channel_name: 'Arts, Kalindula & Heritage',
      slug: 'gospel-inspiration',
      show_title: 'Midnight Roots & Kalindula: After-Midnight Session',
      mode: 'live_interview',
      languages: ['English', 'Bemba', 'Nyanja'],
      official_channel_hosts: ['Bungu Mutale', 'Chipo Bwalya'],
      lead_anchor: 'Bungu Mutale',
      segments: [
        { window: '00:00-00:14', type: 'music_talk', cue: '1970s Zamrock vinyl roots featuring WITCH, Rikki Ililonga, and Amanaz.' },
        { window: '00:14-00:15', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:30s', 'YELLO48:15s', 'ZOIN_ID:15s'] },
        { window: '00:15-00:29', type: 'music_talk', cue: 'Kalindula storytelling classics from PK Chishala and Amayenge.' },
        { window: '00:29-00:30', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:45s', 'ZOIN_STINGER:15s'] },
        { window: '00:30-00:44', type: 'interview', cue: 'Chipo Bwalya recorded studio session with a Lusaka acoustic guitarist and spoken-word poet.' },
        { window: '00:44-00:45', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:30s', 'BOOM48:15s_soft', 'ZOIN_ID:15s'] },
        { window: '00:45-00:59', type: 'music', cue: 'Traditional kalimba thumb-piano wind-down into 01:00 CAT.' },
      ],
    },
    {
      hour_index: 2,
      start_time: '01:00',
      end_time: '02:00',
      channel_id: 3,
      channel_name: 'Grow Zambia Agenda',
      slug: 'campus-youth',
      show_title: 'Night Shift Builders: Mining, Value Addition & Diaspora',
      mode: 'standard',
      languages: ['English'],
      official_channel_hosts: ['Tasha Phiri', 'DJ Mwape'],
      lead_anchor: 'Tasha Phiri',
      segments: [
        { window: '01:00-01:14', type: 'talk', cue: 'Salute to overnight workers at UTH, Chingola mines, and Chirundu; agro-processing opportunities.' },
        { window: '01:14-01:15', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:30s', 'BOOM48:15s_soft', 'ZOIN_ID:15s'] },
        { window: '01:15-01:29', type: 'talk', cue: 'Safe diaspora co-investment frameworks for farming, housing, and clean energy.' },
        { window: '01:29-01:30', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:45s', 'ZOIN_STINGER:15s'] },
        { window: '01:30-01:44', type: 'talk', cue: 'DJ Mwape segment on meeting SADC and COMESA quality and packaging standards.' },
        { window: '01:44-01:45', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:30s', 'YELLO48:15s', 'ZOIN_ID:15s'] },
        { window: '01:45-01:59', type: 'talk', cue: 'Cash-flow discipline takeaway before 02:00 CAT.' },
      ],
    },
    {
      hour_index: 3,
      start_time: '02:00',
      end_time: '03:00',
      channel_id: 3,
      channel_name: 'Grow Zambia Agenda',
      slug: 'campus-youth',
      show_title: 'Night Shift Builders: Digital Freelancing & SADC Trade',
      mode: 'standard',
      languages: ['English'],
      official_channel_hosts: ['DJ Mwape', 'Tasha Phiri'],
      lead_anchor: 'DJ Mwape',
      segments: [
        { window: '02:00-02:14', type: 'talk', cue: 'Piloting youth-led civic tech and regional export portfolios.' },
        { window: '02:14-02:15', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:30s', 'BOOM48:15s_soft', 'ZOIN_ID:15s'] },
        { window: '02:15-02:29', type: 'talk', cue: 'SADC and COMESA packaging standards and clean invoicing.' },
        { window: '02:29-02:30', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:45s', 'ZOIN_STINGER:15s'] },
        { window: '02:30-02:44', type: 'interactive', cue: 'Overnight listener voice notes from workers across Zambia.' },
        { window: '02:44-02:45', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:30s', 'YELLO48:15s', 'ZOIN_ID:15s'] },
        { window: '02:45-02:59', type: 'music', cue: 'Calm instrumental transition into 03:00 CAT.' },
      ],
    },
    {
      hour_index: 4,
      start_time: '03:00',
      end_time: '04:00',
      channel_id: 1,
      channel_name: '17:00 Drive Music Mix',
      slug: 'zoin-music',
      show_title: 'Dawn Gospel & Inspiration: Quiet Reflection',
      mode: 'automated_vt',
      languages: ['English', 'Bemba', 'Nyanja'],
      official_channel_hosts: ['DJ Mwape', 'Chipo Bwalya'],
      lead_anchor: 'DJ Mwape (Voice-Track)',
      segments: [
        { window: '03:00-03:14', type: 'music', cue: 'Quiet dawn praise and worship set featuring Bemba & Nyanja choirs.' },
        { window: '03:14-03:15', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:15s_soft', 'YELLO48:30s', 'ZOIN_ID:15s'] },
        { window: '03:15-03:29', type: 'music', cue: 'Contemporary Zambian gospel favorites including Pompi, Mag44, and Ephraim Son of Africa.' },
        { window: '03:29-03:30', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:45s', 'ZOIN_STINGER:15s'] },
        { window: '03:30-03:44', type: 'talk_music', cue: 'Morning reflection voice-track and acoustic gospel.' },
        { window: '03:44-03:45', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:15s_soft', 'YELLO48:30s', 'ZOIN_ID:15s'] },
        { window: '03:45-03:59', type: 'music', cue: 'Soft gospel tracks continuing into 04:00 CAT.' },
      ],
    },
    {
      hour_index: 5,
      start_time: '04:00',
      end_time: '05:00',
      channel_id: 1,
      channel_name: '17:00 Drive Music Mix',
      slug: 'zoin-music',
      show_title: 'Dawn Gospel & Inspiration: Early Riser Praise',
      mode: 'automated_vt',
      languages: ['English', 'Bemba', 'Nyanja'],
      official_channel_hosts: ['Chipo Bwalya', 'DJ Mwape'],
      lead_anchor: 'Chipo Bwalya (Voice-Track)',
      segments: [
        { window: '04:00-04:14', type: 'music', cue: 'Uplifting gospel for early commuters, Soweto & Chisokone traders, and farmers.' },
        { window: '04:14-04:15', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:30s', 'BOOM48:15s_soft', 'ZOIN_ID:15s'] },
        { window: '04:15-04:29', type: 'music', cue: 'Joyful Zed gospel favorites.' },
        { window: '04:29-04:30', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:45s', 'ZOIN_STINGER:15s'] },
        { window: '04:30-04:44', type: 'music', cue: 'Listener morning dedications and praise.' },
        { window: '04:44-04:45', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:30s', 'BOOM48:15s_soft', 'ZOIN_ID:15s'] },
        { window: '04:45-04:59', type: 'handoff', cue: 'Countdown to Agri-Business & Harvest at 05:00 CAT.' },
      ],
    },
    {
      hour_index: 6,
      start_time: '05:00',
      end_time: '06:00',
      channel_id: 6,
      channel_name: 'Agri-Business & Harvest',
      slug: 'agribusiness',
      show_title: "Early Farmer's Almanac",
      mode: 'live',
      languages: ['English', 'Nyanja', 'Bemba'],
      official_channel_hosts: ['Musonda Tembo', 'Tasha Phiri'],
      lead_anchor: 'Musonda Tembo',
      dynamic_tokens: ['{{soweto_maize_price_range}}', '{{soweto_groundnuts_price}}', '{{soweto_tomato_price}}'],
      segments: [
        { window: '05:00-05:14', type: 'talk', cue: 'Rainy-season crop scouting, dambo drainage, and fall armyworm checks.' },
        { window: '05:14-05:15', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:30s', 'YELLO48:15s', 'ZOIN_ID:15s'] },
        { window: '05:15-05:29', type: 'market_data', cue: 'Soweto & Chisokone wholesale rates: {{soweto_maize_price_range}}, groundnuts {{soweto_groundnuts_price}}, tomatoes {{soweto_tomato_price}}.' },
        { window: '05:29-05:30', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:45s', 'ZOIN_STINGER:15s'] },
        { window: '05:30-05:44', type: 'interactive', cue: 'Agronomist Q&A on hybrid seed spacing, drainage, and livestock housing.' },
        { window: '05:44-05:45', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:30s', 'YELLO48:15s', 'ZOIN_ID:15s'] },
        { window: '05:45-05:59', type: 'handoff', cue: 'Poultry ventilation checklist and handoff to 06:00 CAT.' },
      ],
    },
    {
      hour_index: 7,
      start_time: '06:00',
      end_time: '07:00',
      channel_id: 1,
      channel_name: '17:00 Drive Music Mix',
      slug: 'zoin-music',
      show_title: 'The Zed Morning Rush: Early Commute',
      mode: 'live',
      languages: ['English', 'Town Nyanja'],
      official_channel_hosts: ['DJ Mwape', 'Chipo Bwalya'],
      lead_anchor: 'DJ Mwape',
      dynamic_tokens: ['{{lusaka_traffic_status}}'],
      segments: [
        { window: '06:00-06:14', type: 'music_talk', cue: 'Great East Road, Kafue Road, and Kitwe commute opener plus Kalambo Falls trivia.' },
        { window: '06:14-06:15', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:30s', 'BOOM48:15s', 'ZOIN_ID:15s'] },
        { window: '06:15-06:29', type: 'talk', cue: 'Traffic pulse ({{lusaka_traffic_status}}) and fuel VAT December 1 budgeting reminders.' },
        { window: '06:29-06:30', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:45s', 'ZOIN_STINGER:15s'] },
        { window: '06:30-06:44', type: 'interactive', cue: 'Zambia Geography Trivia (Kalambo Falls) & listener WhatsApp voice notes.' },
        { window: '06:44-06:45', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:30s', 'YELLO48:15s', 'ZOIN_ID:15s'] },
        { window: '06:45-06:59', type: 'music', cue: 'Classic Zambian throwback leading into 07:00 CAT.' },
      ],
    },
    {
      hour_index: 8,
      start_time: '07:00',
      end_time: '08:00',
      channel_id: 1,
      channel_name: '17:00 Drive Music Mix',
      slug: 'zoin-music',
      show_title: 'The Zed Morning Rush: Peak Gridlock Mix',
      mode: 'live',
      languages: ['English', 'Town Nyanja'],
      official_channel_hosts: ['DJ Mwape', 'Chipo Bwalya'],
      lead_anchor: 'Chipo Bwalya',
      dynamic_tokens: ['{{lusaka_traffic_status}}'],
      segments: [
        { window: '07:00-07:14', type: 'music', cue: 'Peak school and office rush mix across Lusaka, Ndola, and Livingstone.' },
        { window: '07:14-07:15', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:30s', 'BOOM48:15s', 'ZOIN_ID:15s'] },
        { window: '07:15-07:29', type: 'interactive', cue: 'Commuter shout-outs and road alerts: {{lusaka_traffic_status}}.' },
        { window: '07:29-07:30', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:45s', 'ZOIN_STINGER:15s'] },
        { window: '07:30-07:44', type: 'music_talk', cue: 'Zed Beats, Amapiano, and fresh Zambian releases.' },
        { window: '07:44-07:45', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:30s', 'YELLO48:15s', 'ZOIN_ID:15s'] },
        { window: '07:45-07:59', type: 'music', cue: 'Upbeat morning drive set into 08:00 CAT.' },
      ],
    },
    {
      hour_index: 9,
      start_time: '08:00',
      end_time: '09:00',
      channel_id: 1,
      channel_name: '17:00 Drive Music Mix',
      slug: 'zoin-music',
      show_title: 'The Zed Morning Rush: Desk & Shop Arrival',
      mode: 'live',
      languages: ['English', 'Town Nyanja'],
      official_channel_hosts: ['Chipo Bwalya', 'DJ Mwape'],
      lead_anchor: 'Chipo Bwalya',
      segments: [
        { window: '08:00-08:14', type: 'music_talk', cue: '08:00 arrival check-in for Kamwala shops, Longacres offices, and Copperbelt teams.' },
        { window: '08:14-08:15', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:30s', 'YELLO48:15s', 'ZOIN_ID:15s'] },
        { window: '08:15-08:29', type: 'interactive', cue: 'Top WhatsApp listener song requests.' },
        { window: '08:29-08:30', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:45s', 'ZOIN_STINGER:15s'] },
        { window: '08:30-08:44', type: 'talk', cue: 'Community stories and Zoin receipt scanning check-in.' },
        { window: '08:44-08:45', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:30s', 'BOOM48:15s', 'ZOIN_ID:15s'] },
        { window: '08:45-08:59', type: 'handoff', cue: 'Handoff to Kwacha Finance & Markets at 09:00 CAT.' },
      ],
    },
    {
      hour_index: 10,
      start_time: '09:00',
      end_time: '10:00',
      channel_id: 2,
      channel_name: 'Kwacha Finance & Markets',
      slug: 'finance',
      show_title: 'Opening Bell Lusaka: Macro & FX Watch',
      mode: 'live',
      languages: ['English'],
      official_channel_hosts: ['Musonda Tembo', 'Chipo Bwalya'],
      lead_anchor: 'Musonda Tembo',
      dynamic_tokens: ['{{usd_zmw_rate}}', '{{inflation_rate}}', '{{mpr_rate}}', '{{copper_price}}'],
      segments: [
        { window: '09:00-09:14', type: 'market_data', cue: 'BoZ USD/ZMW mid-rate {{usd_zmw_rate}}, November annual inflation {{inflation_rate}} (food {{food_inflation_rate}}, non-food {{non_food_inflation_rate}}), MPR {{mpr_rate}}, Dec 1 fuel VAT.' },
        { window: '09:14-09:15', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:30s', 'BOOM48:15s', 'ZOIN_ID:15s'] },
        { window: '09:15-09:29', type: 'talk', cue: 'Retailer restock quotes and fuel-linked logistics budgeting.' },
        { window: '09:29-09:30', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:45s', 'ZOIN_STINGER:15s'] },
        { window: '09:30-09:44', type: 'talk', cue: 'LuSE counters, Treasury yields, and {{copper_price}}.' },
        { window: '09:44-09:45', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:30s', 'YELLO48:15s', 'ZOIN_ID:15s'] },
        { window: '09:45-09:59', type: 'talk', cue: 'Hour 1 macro summary heading into 10:00 CAT.' },
      ],
    },
    {
      hour_index: 11,
      start_time: '10:00',
      end_time: '11:00',
      channel_id: 2,
      channel_name: 'Kwacha Finance & Markets',
      slug: 'finance',
      show_title: 'Opening Bell Lusaka: SME Three-Bucket Cash Clinic',
      mode: 'live',
      languages: ['English'],
      official_channel_hosts: ['Musonda Tembo', 'Chipo Bwalya'],
      lead_anchor: 'Chipo Bwalya',
      segments: [
        { window: '10:00-10:14', type: 'talk', cue: 'Avoiding January cash crunch after festive December retail turnover.' },
        { window: '10:14-09:15'.replace('09:15', '10:15'), type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:30s', 'BOOM48:15s', 'ZOIN_ID:15s'] },
        { window: '10:15-10:29', type: 'talk', cue: 'The three-bucket rule: wholesale restock, rent/ZESCO/tax reserve, and owner draw.' },
        { window: '10:29-10:30', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:45s', 'ZOIN_STINGER:15s'] },
        { window: '10:30-10:44', type: 'interactive', cue: 'SME listener Q&A on bookkeeping and digital merchant records.' },
        { window: '10:44-10:45', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:30s', 'BOOM48:15s', 'ZOIN_ID:15s'] },
        { window: '10:45-10:59', type: 'handoff', cue: 'Handoff to Green Economy & Clean Energy at 11:00 CAT.' },
      ],
    },
    {
      hour_index: 12,
      start_time: '11:00',
      end_time: '12:00',
      channel_id: 4,
      channel_name: 'Green Economy & Clean Energy',
      slug: 'copper-energy',
      show_title: 'Powering Zambia: Regional Interconnectors & Home Solar',
      mode: 'live',
      languages: ['English'],
      official_channel_hosts: ['Bungu Mutale', 'Chipo Bwalya'],
      lead_anchor: 'Bungu Mutale',
      segments: [
        { window: '11:00-11:14', type: 'talk', cue: 'Two high-voltage Zambia–DRC interconnectors backed by $250M Mercuria investment.' },
        { window: '11:14-11:15', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:30s', 'YELLO48:15s', 'ZOIN_ID:15s'] },
        { window: '11:15-11:29', type: 'talk', cue: 'Practical buyer guide to sizing home solar and lithium battery backup wattage.' },
        { window: '11:29-11:30', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:45s', 'ZOIN_STINGER:15s'] },
        { window: '11:30-11:44', type: 'talk', cue: 'Copperbelt industrial grid resilience and Southern African Power Pool trading.' },
        { window: '11:44-11:45', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:30s', 'YELLO48:15s', 'ZOIN_ID:15s'] },
        { window: '11:45-11:59', type: 'talk', cue: 'Inverter wattage tips leading into 12:00 CAT.' },
      ],
    },
    {
      hour_index: 13,
      start_time: '12:00',
      end_time: '13:00',
      channel_id: 4,
      channel_name: 'Green Economy & Clean Energy',
      slug: 'copper-energy',
      show_title: 'Powering Zambia: Solar Cold Hubs & Safety',
      mode: 'live',
      languages: ['English'],
      official_channel_hosts: ['Bungu Mutale', 'Chipo Bwalya'],
      lead_anchor: 'Bungu Mutale',
      segments: [
        { window: '12:00-12:14', type: 'talk', cue: 'Solar cold storage hubs in Chisamba cutting post-harvest vegetable spoilage.' },
        { window: '12:14-12:15', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:30s', 'BOOM48:15s', 'ZOIN_ID:15s'] },
        { window: '12:15-12:29', type: 'talk', cue: 'Rainy-season electrical safety: earthing, surge protection, dry inverter rooms.' },
        { window: '12:29-12:30', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:45s', 'ZOIN_STINGER:15s'] },
        { window: '12:30-12:44', type: 'interactive', cue: 'Solar technician and workshop energy Q&A.' },
        { window: '12:44-12:45', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:30s', 'BOOM48:15s', 'ZOIN_ID:15s'] },
        { window: '12:45-12:59', type: 'handoff', cue: 'Handoff to Tech, AI & Lusaka Startups at 13:00 CAT.' },
      ],
    },
    {
      hour_index: 14,
      start_time: '13:00',
      end_time: '14:00',
      channel_id: 5,
      channel_name: 'Tech, AI & Lusaka Startups',
      slug: 'tech-startups',
      show_title: 'Silicon Savannah Live: Starlink Rollout & Local Founders',
      mode: 'live_interview',
      languages: ['English'],
      official_channel_hosts: ['Tasha Phiri', 'DJ Mwape'],
      lead_anchor: 'Tasha Phiri',
      segments: [
        { window: '13:00-13:14', type: 'talk', cue: '44 Starlink kits delivered Dec 9 by Both Ends Believing for Lusaka, Copperbelt & Southern child-care facilities running Children First Software.' },
        { window: '13:14-13:15', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:30s', 'BOOM48:15s', 'ZOIN_ID:15s'] },
        { window: '13:15-13:29', type: 'interview', cue: 'Live Lusaka software founder interview on building offline-first low-data apps.' },
        { window: '13:29-13:30', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:45s', 'ZOIN_STINGER:15s'] },
        { window: '13:30-13:44', type: 'interview', cue: 'Regional scaling and compliance for Zambian civic & FinTech tools.' },
        { window: '13:44-13:45', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:30s', 'YELLO48:15s', 'ZOIN_ID:15s'] },
        { window: '13:45-13:59', type: 'talk', cue: 'Hour 1 tech wrap into 14:00 CAT.' },
      ],
    },
    {
      hour_index: 15,
      start_time: '14:00',
      end_time: '15:00',
      channel_id: 5,
      channel_name: 'Tech, AI & Lusaka Startups',
      slug: 'tech-startups',
      show_title: 'Silicon Savannah Live: AI Workflows & UX Clinic',
      mode: 'live_interview',
      languages: ['English'],
      official_channel_hosts: ['DJ Mwape', 'Tasha Phiri'],
      lead_anchor: 'DJ Mwape',
      segments: [
        { window: '14:00-14:14', type: 'talk', cue: 'Practical AI tools for Zambian SMEs: clean quotes, mobile-money receipt reconciliation, fast WhatsApp replies.' },
        { window: '14:14-14:15', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:30s', 'YELLO48:15s', 'ZOIN_ID:15s'] },
        { window: '14:15-14:29', type: 'talk', cue: 'UX clinic: fast UI design on modest Zambian data bundles.' },
        { window: '14:29-14:30', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:45s', 'ZOIN_STINGER:15s'] },
        { window: '14:30-14:44', type: 'interactive', cue: 'Live developer questions from Lusaka, Kitwe, and Ndola.' },
        { window: '14:44-14:45', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:30s', 'BOOM48:15s', 'ZOIN_ID:15s'] },
        { window: '14:45-14:59', type: 'handoff', cue: 'Handoff to Health, Youth & Hustle at 15:00 CAT.' },
      ],
    },
    {
      hour_index: 16,
      start_time: '15:00',
      end_time: '16:00',
      channel_id: 8,
      channel_name: 'Health, Youth & Hustle',
      slug: 'wellness-hustle',
      show_title: 'Campus & Hustle Plug: Side-Hustle Blueprint',
      mode: 'live',
      languages: ['English', 'Town Nyanja'],
      official_channel_hosts: ['Chipo Bwalya', 'Tasha Phiri'],
      lead_anchor: 'Chipo Bwalya',
      segments: [
        { window: '15:00-15:14', type: 'music_talk', cue: 'Shout-out to UNZA, CBU, and Mulungushi; 3 zero-inventory side hustles.' },
        { window: '15:14-15:15', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:30s', 'YELLO48:15s', 'ZOIN_ID:15s'] },
        { window: '15:15-15:29', type: 'talk', cue: 'CV/LinkedIn revamps, campus sneaker-cleaning drop-offs, short-form business video editing.' },
        { window: '15:29-15:30', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:45s', 'ZOIN_STINGER:15s'] },
        { window: '15:30-15:44', type: 'interactive', cue: 'Student hustle check-in and trending Zed tracks.' },
        { window: '15:44-15:45', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:30s', 'YELLO48:15s', 'ZOIN_ID:15s'] },
        { window: '15:45-15:59', type: 'music_talk', cue: 'Youth creator shout-outs into 16:00 CAT.' },
      ],
    },
    {
      hour_index: 17,
      start_time: '16:00',
      end_time: '17:00',
      channel_id: 8,
      channel_name: 'Health, Youth & Hustle',
      slug: 'wellness-hustle',
      show_title: 'Campus & Hustle Plug: Wellness & Creator Countdown',
      mode: 'live',
      languages: ['English', 'Town Nyanja'],
      official_channel_hosts: ['Tasha Phiri', 'Chipo Bwalya'],
      lead_anchor: 'Tasha Phiri',
      segments: [
        { window: '16:00-16:14', type: 'music_talk', cue: 'Year-end exam and festive financial pressure wellness check-in.' },
        { window: '16:14-16:15', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:30s', 'YELLO48:15s', 'ZOIN_ID:15s'] },
        { window: '16:15-16:29', type: 'music', cue: 'Top 5 hottest Zambian youth tracks countdown.' },
        { window: '16:29-16:30', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:45s', 'ZOIN_STINGER:15s'] },
        { window: '16:30-16:44', type: 'interactive', cue: 'Listener hustle wins and campus counseling resources.' },
        { window: '16:44-16:45', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:30s', 'BOOM48:15s', 'ZOIN_ID:15s'] },
        { window: '16:45-16:59', type: 'handoff', cue: 'Handoff to 17:00 Drive Music Mix at 17:00 CAT.' },
      ],
    },
    {
      hour_index: 18,
      start_time: '17:00',
      end_time: '18:00',
      channel_id: 1,
      channel_name: '17:00 Drive Music Mix',
      slug: 'zoin-music',
      show_title: '17:00 Drive Music Mix: Rush Hour Session',
      mode: 'live',
      languages: ['English', 'Nyanja'],
      official_channel_hosts: ['DJ Mwape', 'Chipo Bwalya'],
      sponsor: 'MTN Zambia',
      lead_anchor: 'DJ Mwape',
      dynamic_tokens: ['{{lusaka_traffic_status}}'],
      segments: [
        { window: '17:00-17:14', type: 'music', cue: 'MTN Zambia sponsored Seventeen-Hundred Drive Mix opener.' },
        { window: '17:14-17:15', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:30s', 'BOOM48:15s', 'ZOIN_ID:15s'] },
        { window: '17:15-17:29', type: 'talk_music', cue: 'Lumumba Rd, Addis Ababa roundabout, and Copperbelt commuter shout-outs.' },
        { window: '17:29-17:30', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:45s', 'ZOIN_STINGER:15s'] },
        { window: '17:30-17:44', type: 'music', cue: 'Non-stop Zed Hip-Hop, Amapiano, and club blends.' },
        { window: '17:44-17:45', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:30s', 'YELLO48:15s', 'ZOIN_ID:15s'] },
        { window: '17:45-17:59', type: 'music', cue: 'Drive-home anthem set into 18:00 CAT.' },
      ],
    },
    {
      hour_index: 19,
      start_time: '18:00',
      end_time: '19:00',
      channel_id: 1,
      channel_name: '17:00 Drive Music Mix',
      slug: 'zoin-music',
      show_title: '17:00 Drive Music Mix: Homeward Groove',
      mode: 'live',
      languages: ['English', 'Nyanja'],
      official_channel_hosts: ['DJ Mwape', 'Chipo Bwalya'],
      sponsor: 'MTN Zambia',
      lead_anchor: 'DJ Mwape',
      segments: [
        { window: '18:00-18:14', type: 'music', cue: 'Hour Two homeward groove with modern Kalindula remixes.' },
        { window: '18:14-18:15', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:30s', 'BOOM48:15s', 'ZOIN_ID:15s'] },
        { window: '18:15-18:29', type: 'music_talk', cue: 'Classic Zambian anthems and Zamrock fusion.' },
        { window: '18:29-18:30', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:45s', 'ZOIN_STINGER:15s'] },
        { window: '18:30-18:44', type: 'interactive', cue: 'Evening WhatsApp dedications and requests.' },
        { window: '18:44-18:45', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:30s', 'YELLO48:15s', 'ZOIN_ID:15s'] },
        { window: '18:45-18:59', type: 'handoff', cue: 'Handoff to Zoi Town Hall across 7 languages at 19:00 CAT.' },
      ],
    },
    {
      hour_index: 20,
      start_time: '19:00',
      end_time: '20:00',
      channel_id: 18,
      channel_name: 'Zoi Town Hall (7 Languages)',
      slug: 'town-hall',
      show_title: 'Boma & Citizen Forum: Ward Infrastructure & CDF',
      mode: 'live_interview',
      languages: ['Bemba', 'Nyanja', 'Tonga', 'Lozi', 'Kaonde', 'Luvale', 'Lunda'],
      official_channel_hosts: ['Musonda Tembo', 'Chipo Bwalya'],
      lead_anchor: 'Musonda Tembo',
      segments: [
        { window: '19:00-19:14', type: 'talk', cue: '7-language welcome on Constituency Development Fund projects and rainy-season drainage.' },
        { window: '19:14-19:15', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:30s', 'BOOM48:15s', 'ZOIN_ID:15s'] },
        { window: '19:15-19:29', type: 'interview', cue: 'Northern & Copperbelt citizen calls in Bemba, Kaonde, and Lunda.' },
        { window: '19:29-19:30', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:45s', 'ZOIN_STINGER:15s'] },
        { window: '19:30-19:44', type: 'interview', cue: 'Southern, Western & Eastern calls on clinic access and community boreholes.' },
        { window: '19:44-19:45', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:30s', 'BOOM48:15s', 'ZOIN_ID:15s'] },
        { window: '19:45-19:59', type: 'talk', cue: 'Hour 1 multilingual citizen summary.' },
      ],
    },
    {
      hour_index: 21,
      start_time: '20:00',
      end_time: '21:00',
      channel_id: 18,
      channel_name: 'Zoi Town Hall (7 Languages)',
      slug: 'town-hall',
      show_title: 'Boma & Citizen Forum: Local Service Accountability',
      mode: 'live_interview',
      languages: ['Bemba', 'Nyanja', 'Tonga', 'Lozi', 'Kaonde', 'Luvale', 'Lunda'],
      official_channel_hosts: ['Musonda Tembo', 'Chipo Bwalya'],
      lead_anchor: 'Musonda Tembo',
      segments: [
        { window: '20:00-20:14', type: 'talk', cue: 'Citizen reports from Eastern, Southern, Western, Northern, and North-Western provinces.' },
        { window: '20:14-20:15', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:30s', 'BOOM48:15s', 'ZOIN_ID:15s'] },
        { window: '20:15-20:29', type: 'interview', cue: 'Ward Development Committee transparency and published project timelines.' },
        { window: '20:29-20:30', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:45s', 'ZOIN_STINGER:15s'] },
        { window: '20:30-20:44', type: 'interactive', cue: 'Luvale, Lunda, and Kaonde regional voice notes.' },
        { window: '20:44-20:45', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:30s', 'YELLO48:15s', 'ZOIN_ID:15s'] },
        { window: '20:45-20:59', type: 'handoff', cue: 'Handoff to Zoi Sports Arena at 21:00 CAT.' },
      ],
    },
    {
      hour_index: 22,
      start_time: '21:00',
      end_time: '22:00',
      channel_id: 15,
      channel_name: 'Zoi Sports Arena',
      slug: 'sports-arena',
      show_title: 'Night Kickoff & MTN Super League Talk',
      mode: 'live_interview',
      languages: ['English', 'Nyanja'],
      official_channel_hosts: ['DJ Mwape', 'Musonda Tembo'],
      lead_anchor: 'DJ Mwape',
      dynamic_tokens: ['{{super_league_top_standings}}', '{{upcoming_super_league_fixtures}}'],
      segments: [
        { window: '21:00-21:14', type: 'sports_data', cue: 'Standings: Nkana FC leads Group A (25 pts/11 matches) ahead of Konkola Blades & Power Dynamos (20 pts), MUZA (19); Green Eagles leads Group B (22 pts) ahead of ZESCO United (20 pts).' },
        { window: '21:14-21:15', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:30s', 'BOOM48:15s', 'ZOIN_ID:15s'] },
        { window: '21:15-21:29', type: 'talk', cue: 'Weekend fixtures ({{upcoming_super_league_fixtures}}): Power Dynamos vs Kansanshi, Nkana vs NAPSA, ZESCO vs Roan.' },
        { window: '21:29-21:30', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:45s', 'ZOIN_STINGER:15s'] },
        { window: '21:30-21:44', type: 'interactive', cue: 'Live supporter predictions and banter.' },
        { window: '21:44-21:45', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:30s', 'BOOM48:15s', 'ZOIN_ID:15s'] },
        { window: '21:45-21:59', type: 'talk', cue: 'Hour 1 sports recap into 22:00 CAT.' },
      ],
    },
    {
      hour_index: 23,
      start_time: '22:00',
      end_time: '23:00',
      channel_id: 15,
      channel_name: 'Zoi Sports Arena',
      slug: 'sports-arena',
      show_title: 'Night Kickoff: Boxing, Athletics & Fan Banter',
      mode: 'live_interview',
      languages: ['English', 'Nyanja'],
      official_channel_hosts: ['Musonda Tembo', 'DJ Mwape'],
      lead_anchor: 'Musonda Tembo',
      segments: [
        { window: '22:00-22:14', type: 'talk', cue: 'Celebrating Zambian boxers, track sprinters, and netball athletes.' },
        { window: '22:14-22:15', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:30s', 'BOOM48:15s', 'ZOIN_ID:15s'] },
        { window: '22:15-22:29', type: 'interview', cue: 'Continental athletics and boxing spotlight.' },
        { window: '22:29-22:30', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:45s', 'ZOIN_STINGER:15s'] },
        { window: '22:30-22:44', type: 'interactive', cue: 'Saturday MTN Super League WhatsApp score predictions.' },
        { window: '22:44-22:45', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:30s', 'YELLO48:15s', 'ZOIN_ID:15s'] },
        { window: '22:45-22:59', type: 'handoff', cue: 'Handoff to Bungu Mutale and Chipo Bwalya on Arts, Kalindula & Heritage at 23:00 CAT.' },
      ],
    },
    {
      hour_index: 24,
      start_time: '23:00',
      end_time: '24:00',
      channel_id: 7,
      channel_name: 'Arts, Kalindula & Heritage',
      slug: 'gospel-inspiration',
      show_title: 'Midnight Roots & Kalindula: Late-Night Session',
      mode: 'live_interview',
      languages: ['English', 'Bemba', 'Nyanja'],
      official_channel_hosts: ['Bungu Mutale', 'Chipo Bwalya'],
      lead_anchor: 'Bungu Mutale',
      segments: [
        { window: '23:00-23:14', type: 'music_talk', cue: 'Timeless Zambian guitar melodies, folk rhythms, and cultural storytelling.' },
        { window: '23:14-23:15', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:15s_soft', 'YELLO48:30s', 'ZOIN_ID:15s'] },
        { window: '23:15-23:29', type: 'music', cue: 'Regional folk and classic Zambian recordings.' },
        { window: '23:29-23:30', type: 'ad_pod', duration_sec: 60, slots: ['YELLO48:45s', 'ZOIN_STINGER:15s'] },
        { window: '23:30-23:44', type: 'music_talk', cue: 'Poetry and evening reflections across all ten provinces.' },
        { window: '23:44-23:45', type: 'ad_pod', duration_sec: 60, slots: ['BOOM48:15s_soft', 'YELLO48:30s', 'ZOIN_ID:15s'] },
        { window: '23:45-23:59', type: 'music', cue: 'Smooth instrumental wind-down to 24:00 CAT.' },
      ],
    },
  ],
};

const DEC_10_2026_SPOKEN_OVERRIDES: Record<number, Partial<HourlyBroadcastScriptBlock>> = {
  0: {
    segment1Script:
      "Bungu: Good after-midnight Zambia, and welcome to Arts, Kalindula and Heritage on Zoin Radio. It is zero hours Central African Time on Thursday, December tenth. Tonight we celebrate the pioneers who put Zambian electric music on the world map—nineteen-seventies Zamrock legends WITCH led by Emmanuel Chanda, Rikki Ililonga, and Amanaz.\nChipo: And right alongside Zamrock, Bungu, we honor the storytelling genius of Kalindula—from PK Chishala's social commentary to Amayenge's guitar harmonies. Settle in for sixty minutes of classic Zambian grooves, spoken word, and acoustic heritage.",
  },
  1: {
    segment1Script:
      "Tasha: One hour Central African Time—welcome to Grow Zambia Agenda on Zoin Radio. A special salute to everyone working the night shift right now at University Teaching Hospital in Lusaka, underground in Chingola, and along the Chirundu border corridor.\nMwape: Tonight we look at Zambia's industrial push toward value addition and copper production growth, alongside practical ways Zambians in the diaspora can co-invest safely in local agro-processing and packaging using verified milestone contracts.",
  },
  2: {
    segment1Script:
      "Mwape: Two hours Central African Time—Hour two of Grow Zambia Agenda. Whether you are coding late or preparing morning deliveries, let us talk regional exports.\nTasha: For young Zambian manufacturers in Lusaka and Ndola, meeting SADC and COMESA packaging and quality standards opens doors across eight neighboring countries. Build verifiable digital portfolios, keep clean invoicing records, and start small with consistent quality.",
  },
  3: {
    segment1Script:
      "Mwape: Three hours Central African Time on Zoin Radio. As a brand-new Thursday prepares to break over the Zambezi, take a quiet breath with sixty minutes of uplifting Zambian gospel, choral harmonies, and morning reflection.\nChipo: From traditional Bemba and Nyanja church choirs to contemporary gospel voices like Pompi, Mag44, and Ephraim Son of Africa, let peace guard your home before the morning rush begins.",
  },
  4: {
    segment1Script:
      "Chipo: Four hours Central African Time—good early morning to market traders setting up stalls at Soweto and Chisokone, bus crews warming up engines, and farmers checking early rains.\nMwape: We are turning up the praise energy gently for the next hour—taking you right up to five hours when Musonda Tembo and Tasha Phiri open Agri-Business and Harvest.",
  },
  5: {
    segment1Script:
      "Musonda: Mulibwanji Zambia, mwabuka bwanji! It is five hours Central African Time on Thursday, December tenth, and you are locked into Agri-Business and Harvest on Zoin Radio. Whether you are farming in Mkushi, Mpongwe, Chipata, or Choma, we are tracking rainy-season crop management.\nTasha: Good morning farmers! With December rains active across Central, Eastern, and Southern provinces, scout your young maize leaves early for fall armyworm, ensure proper field drainage in low-lying dambos, and verify live wholesale produce rates directly at Soweto and Chisokone markets before dispatching your truck.",
  },
  6: {
    segment1Script:
      "Mwape: Y'ello Lusaka! Y'ello Copperbelt! Rise and shine—it is six hours Central African Time, and you are riding with DJ Mwape and Chipo Bwalya on Zoin Radio!\nChipo: Good morning Zambia! If you are hitting Great East Road past Arcades, coming inbound on Kafue Road past Makeni turn-off, or heading through Kitwe town center, keep us locked. Plus, today's Zambia geography trivia: Kalambo Falls on the Kalambo River is the second-highest uninterrupted single-drop waterfall in Africa!",
  },
  7: {
    segment1Script:
      "Chipo: Seven hours Central African Time—peak school and office rush across Lusaka, Ndola, and Livingstone! Send us your WhatsApp road alerts so fellow drivers can plan around bottlenecks.\nMwape: And while you navigate traffic, we are dropping back-to-back Zed Beats, Amapiano, and fresh Zambian releases to keep your energy right!",
  },
  8: {
    segment1Script:
      "Chipo: Eight hours Central African Time—welcome to everyone opening shop doors in Kamwala, settling into offices in Longacres, or clocking in on the Copperbelt.\nMwape: We are spinning your top WhatsApp song requests for the next sixty minutes before handing over at nine hours to Musonda Tembo and Chipo Bwalya on Kwacha Finance and Markets.",
  },
  9: {
    segment1Script:
      "Musonda: Good morning Zambia, and welcome to Kwacha Finance and Markets on Zoin Radio. It is nine hours Central African Time on Thursday, December tenth. Let us review the official Bank of Zambia and Zambia Statistics Agency indicators.\nChipo: The Bank of Zambia reference exchange rate has the Kwacha holding steady at {{usd_zmw_rate}} per US Dollar. Annual inflation stands at {{inflation_rate}}—with food inflation easing to {{food_inflation_rate}} and non-food inflation at {{non_food_inflation_rate}} following the December first reinstatement of value-added tax on petrol and diesel. Meanwhile, the Monetary Policy Rate remains at {{mpr_rate}}.\nMusonda: For small retailers, a steady Kwacha helps stabilize wholesale restock quotes, while higher fuel VAT means delivery and transport budgets need tighter tracking this month.",
  },
  10: {
    segment1Script:
      "Chipo: Ten hours Central African Time—Hour two of Kwacha Finance and Markets. Every December, small shops record strong festive turnover, yet many face cash shortages in January when rent and school fees hit.\nMusonda: The fix is the three-bucket rule every evening: transfer wholesale replacement cost into a dedicated restock account first, set aside a daily percentage for rent, ZESCO units, and tax second, and only spend what remains in bucket three.",
  },
  11: {
    segment1Script:
      "Bungu: Eleven hours Central African Time—welcome to Green Economy and Clean Energy on Zoin Radio. Big regional power news this month: construction has broken ground on two new high-voltage international power interconnectors linking Zambia and the Democratic Republic of Congo, backed by a two-hundred-and-fifty-million-dollar investment from Mercuria to strengthen Southern African Power Pool trading.\nChipo: And at the household level, Bungu, we break down how to size a home solar and lithium battery backup system properly—calculating real fridge, lighting, and router wattage instead of guessing.",
  },
  12: {
    segment1Script:
      "Bungu: Twelve hours Central African Time—Hour two of Green Economy and Clean Energy. Across horticultural corridors like Chisamba, solar-powered cold storage hubs are helping small-scale farmers cut post-harvest vegetable spoilage.\nChipo: Plus, we review essential electrical safety during the rainy season: proper earthing, surge protection for household appliances, and keeping inverter rooms dry and ventilated.",
  },
  13: {
    segment1Script:
      "Tasha: Thirteen hours Central African Time—welcome to Tech, AI and Lusaka Startups on Zoin Radio with Tasha Phiri and DJ Mwape. Fresh local tech news: the Ministry of Community Development and Social Services has just received forty-four Starlink satellite internet kits from Both Ends Believing.\nMwape: Those forty-four kits are rolling out to child-care facilities across Lusaka, Copperbelt, and Southern provinces to strengthen internet access and run the Children First Software platform. In our live interview segment today, we talk with a Lusaka software founder about building offline-first tools that work reliably even on modest mobile data.",
  },
  14: {
    segment1Script:
      "Mwape: Fourteen hours Central African Time—Hour two of Tech, AI and Lusaka Startups. Let us talk practical artificial intelligence for Zambian businesses.\nTasha: Instead of hype, local shop owners and freelancers are using AI tools to draft clean customer quotes, reconcile daily mobile-money receipts, and answer routine WhatsApp inquiries faster. Send us your developer questions!",
  },
  15: {
    segment1Script:
      "Chipo: Awe mwandi! Fifteen hours Central African Time—welcome to Health, Youth and Hustle on Zoin Radio with Chipo Bwalya and Tasha Phiri! Shout out to students at UNZA Great East Road campus, Copperbelt University in Kitwe, and Mulungushi University in Kabwe.\nTasha: Today we break down three zero-inventory side-hustles you can start this week: professional CV and LinkedIn revamps, campus sneaker-cleaning drop-offs, and short-form video editing for local businesses.",
  },
  16: {
    segment1Script:
      "Tasha: Sixteen hours Central African Time—Hour two of Health, Youth and Hustle. Year-end exams and festive financial pressure can weigh heavily on young people, so take time to rest, hydrate, and talk openly with trusted friends or campus counselors.\nChipo: Plus, we count down the five hottest Zambian youth tracks trending right now before handing over to the seventeen-hours drive mix!",
  },
  17: {
    segment1Script:
      "Mwape: Seventeen hours on the dot! Clock out, buckle up, and turn the volume up—you are locked into the Seventeen-Hundred Drive Music Mix on Zoin Radio, sponsored by MTN Zambia!\nChipo: Whether you are navigating evening traffic along Lumumba Road, Addis Ababa roundabout, or heading home across the Copperbelt, we have non-stop Zed Hip-Hop, Amapiano, and commuter shout-outs!",
  },
  18: {
    segment1Script:
      "Mwape: Eighteen hours Central African Time—Hour two of the Seventeen-Hundred Drive Music Mix! Dropping modern Kalindula remixes and classic Zambian anthems to carry you safely home.\nChipo: Keep those evening dedications rolling in on WhatsApp—at nineteen hours, Musonda Tembo and I open Zoi Town Hall across all seven major Zambian languages.",
  },
  19: {
    segment1Script:
      "Musonda: Mulishani bonse! Muli bwanji! Mwabonwa! Lumela! Good evening Zambia, and welcome to Zoi Town Hall across all seven major Zambian languages—Bemba, Nyanja, Tonga, Lozi, Kaonde, Luvale, and Lunda. It is nineteen hours Central African Time.\nChipo: Tonight our national microphone is open on Constituency Development Fund project delivery and rainy-season readiness in your ward. Are storm drainages cleared, clinics accessible, and community boreholes working? Send your voice notes in your own language!",
  },
  20: {
    segment1Script:
      "Musonda: Twenty hours Central African Time—Hour two of Zoi Town Hall. We continue taking citizen reports from Eastern, Southern, Western, Northern, and North-Western provinces.\nChipo: Remember, attending your Ward Development Committee meetings and tracking published project timelines is the surest way to keep local service delivery transparent.",
  },
  21: {
    segment1Script:
      "Mwape: Bola! Bola! Bola! Good evening Zambia, and welcome to Zoi Sports Arena at twenty-one hours Central African Time! I am DJ Mwape alongside Musonda Tembo, and the twenty-twenty-six MTN Super League race is wide open!\nMusonda: Look at the standings after eleven matches: in Group A, Nkana FC sit proudly at the top on twenty-five points after their four-one win over Makeni All Stars, five points clear of Konkola Blades and defending champions Power Dynamos on twenty points each, with MUZA right behind on nineteen. Over in Group B, Green Eagles lead on twenty-two points, two ahead of ZESCO United on twenty following their thrilling three-three draw.\nMwape: And mark your calendars for Saturday, December twelfth—Power Dynamos host Kansanshi Dynamos, Nkana face NAPSA Stars, and ZESCO United meet Roan United! Call in now with your predictions!",
  },
  22: {
    segment1Script:
      "Musonda: Twenty-two hours Central African Time—Hour two of Zoi Sports Arena. Beyond football, we celebrate Zambian boxers, track sprinters, and netball athletes representing the nation on the continental stage.\nMwape: Keep your Saturday MTN Super League score predictions coming on WhatsApp before we hand over at twenty-three hours to Bungu Mutale and Chipo Bwalya on Arts, Kalindula and Heritage.",
  },
  23: {
    segment1Script:
      "Bungu: Twenty-three hours Central African Time—welcome to Arts, Kalindula and Heritage on Zoin Radio with Bungu Mutale and Chipo Bwalya. Slow down the night with timeless Zambian guitar melodies, folk rhythms, and cultural storytelling.\nChipo: Thank you for spending Thursday with Zoin Radio across all ten provinces. Stay safe, rest well, and keep your dial locked as we roll toward midnight.",
  },
};

export const DEC_10_2026_V21_BROADCAST_PACK = parseSchemaV21BroadcastPack(
  DEC_10_2026_V21_PACK_JSON,
  DEC_10_2026_SPOKEN_OVERRIDES
);

