import { db, transaction } from './db.js';
import { hashPassword } from './auth.js';
import { today, addDays, nightsBetween, PROPERTY_TYPES, AMENITIES } from './util.js';

const DEMO_PASSWORD = 'password123';

const USERS = [
  { id: 1, name: 'Alex Rivera', email: 'demo@roost.test', img: 12, bio: 'Product designer from Denver who plans every trip around a great coffee shop and a long hike. Hosting a few favourite spots of my own, too.' },
  { id: 2, name: 'Maya Chen', email: 'maya@roost.test', img: 47, bio: 'Architect splitting time between Brooklyn and Lisbon. I love old buildings with good bones and fresh light.' },
  { id: 3, name: 'Jonas Weber', email: 'jonas@roost.test', img: 33, bio: 'Photographer chasing northern skies. I host design-minded lofts in cities I would happily live in.' },
  { id: 4, name: 'Priya Nair', email: 'priya@roost.test', img: 45, bio: 'Former hotelier turned villa host. Fresh flowers, slow breakfasts and sea views are my love language.' },
  { id: 5, name: 'Lucas Moreau', email: 'lucas@roost.test', img: 53, bio: 'Mountain guide and ski instructor. My cabins are built for muddy boots and big appetites.' },
  { id: 6, name: 'Sofia Alvarez', email: 'sofia@roost.test', img: 44, bio: 'Surfer, cook and local-food evangelist. Ask me for taco recommendations anywhere on the planet.' },
  { id: 7, name: 'Kenji Tanaka', email: 'kenji@roost.test', img: 59, bio: 'Restoring traditional homes is my craft. I believe a good stay should feel quiet, considered and calm.' },
  { id: 8, name: 'Amara Okafor', email: 'amara@roost.test', img: 49, bio: 'Travel writer with a soft spot for coastal towns and old medinas. Happy to share my notebook of hidden gems.' },
];

const LISTINGS = [
  {
    host: 2, title: 'Sunlit Alfama Apartment with River Views', type: 'Apartment',
    city: 'Lisbon', country: 'Portugal', address: 'Alfama', lat: 38.7114, lng: -9.13,
    price: 145, cleaning: 45, guests: 4, bedrooms: 2, beds: 2, baths: 1,
    amenities: ['Wifi', 'Kitchen', 'Washer', 'Air conditioning', 'Heating', 'Dedicated workspace', 'TV', 'Hair dryer', 'Smoke alarm'],
    description: [
      'Tucked into the winding lanes of Alfama, this top-floor apartment opens onto a wrought-iron balcony overlooking terracotta rooftops and the wide blue Tagus. Morning light floods the living room, and in the evening you can hear fado drifting up from the tavernas below.',
      'The original azulejo tiles and wooden floors have been lovingly restored, while the kitchen and bathroom are entirely new. Tram 28, the São Jorge castle and the Miradouro de Santa Luzia are all a short, hilly stroll away.',
    ],
  },
  {
    host: 7, title: 'Quiet Machiya Townhouse near Gion', type: 'House',
    city: 'Kyoto', country: 'Japan', address: 'Higashiyama', lat: 35.0037, lng: 135.7788,
    price: 230, cleaning: 60, guests: 4, bedrooms: 2, beds: 3, baths: 1.5,
    amenities: ['Wifi', 'Kitchen', 'Washer', 'Air conditioning', 'Heating', 'Hair dryer', 'Iron', 'Smoke alarm', 'Carbon monoxide alarm'],
    description: [
      'A century-old wooden machiya restored by local carpenters, with sliding shoji screens, tatami bedrooms and a tiny moss garden visible from the deep cedar soaking tub. It is the kind of place where you instinctively slow down and take your shoes off at the door.',
      'Gion, Yasaka Shrine and the stone lanes of Ninenzaka are a ten-minute walk away, yet the house sits on a hushed residential street. We leave a welcome tray of matcha and wagashi from the confectioner around the corner.',
    ],
  },
  {
    host: 8, title: 'Clifton Beach House with Atlantic Sunsets', type: 'Beach house',
    city: 'Cape Town', country: 'South Africa', address: 'Clifton', lat: -33.9375, lng: 18.377,
    price: 480, cleaning: 120, guests: 8, bedrooms: 4, beds: 5, baths: 3.5,
    amenities: ['Wifi', 'Kitchen', 'Washer', 'Dryer', 'Pool', 'Free parking', 'BBQ grill', 'Beachfront', 'TV', 'Dedicated workspace', 'Smoke alarm'],
    description: [
      'Perched above Clifton Fourth Beach, this glass-fronted house has floor-to-ceiling views of the Atlantic and the Twelve Apostles. Every bedroom faces the ocean, and the infinity pool seems to spill straight into the sea.',
      'A private staircase leads down to the white sand in two minutes. Spend the evening at the outdoor braai while the sun sinks behind Lion\'s Head, then wander to the cafés of Camps Bay for dessert.',
    ],
  },
  {
    host: 6, title: 'Jungle Treehouse Steps from the Cenotes', type: 'Treehouse',
    city: 'Tulum', country: 'Mexico', address: 'Aldea Zamá', lat: 20.201, lng: -87.466,
    price: 175, cleaning: 40, guests: 2, bedrooms: 1, beds: 1, baths: 1,
    amenities: ['Wifi', 'Air conditioning', 'Breakfast', 'Free parking', 'Hair dryer', 'Pets allowed', 'Smoke alarm'],
    description: [
      'Built from local chukum and tropical hardwood, this treehouse sits high in the canopy with a hammock deck where toucans and motmots visit at dawn. An open-air rain shower and a king bed draped in netting make it a true jungle hideaway.',
      'Fresh fruit, eggs and Mexican coffee are delivered to your door every morning. Borrow our bikes to reach Gran Cenote or the beach clubs along the coast road in about fifteen minutes.',
    ],
  },
  {
    host: 3, title: 'Harbour Loft with Northern Lights Windows', type: 'Loft',
    city: 'Reykjavik', country: 'Iceland', address: 'Vesturbær', lat: 64.15, lng: -21.95,
    price: 210, cleaning: 55, guests: 3, bedrooms: 1, beds: 2, baths: 1,
    amenities: ['Wifi', 'Kitchen', 'Washer', 'Dryer', 'Heating', 'Dedicated workspace', 'TV', 'Waterfront', 'Smoke alarm'],
    description: [
      'A converted fishing warehouse loft with a wall of north-facing windows framing the old harbour and Mount Esja across the bay. On clear winter nights the aurora dances right above the boats, and you can watch it from the sofa under a wool blanket.',
      'Geothermal floor heating keeps the polished concrete toasty, and the open kitchen is stocked for cooking with local lamb and skyr. Vesturbæjarlaug, the neighbourhood thermal pool, is a short walk away.',
    ],
  },
  {
    host: 4, title: 'Cliffside Cave Villa in Oia', type: 'Villa',
    city: 'Santorini', country: 'Greece', address: 'Oia', lat: 36.4618, lng: 25.3753,
    price: 650, cleaning: 150, guests: 4, bedrooms: 2, beds: 2, baths: 2,
    amenities: ['Wifi', 'Air conditioning', 'Hot tub', 'Breakfast', 'Kitchen', 'Hair dryer', 'Iron', 'TV', 'Smoke alarm', 'Waterfront'],
    description: [
      'Carved into the caldera cliff, this whitewashed cave villa has vaulted ceilings, a private heated plunge pool and a terrace with one of the most famous sunset views in the world. The volcanic stone keeps the rooms cool even at the height of summer.',
      'A traditional Greek breakfast of yoghurt, honey and pastries is served on your terrace each morning. Oia\'s marble lanes, galleries and seafood tavernas at Ammoudi Bay are right on your doorstep.',
    ],
  },
  {
    host: 5, title: 'Timber Cabin under Cascade Mountain', type: 'Cabin',
    city: 'Banff', country: 'Canada', address: 'Tunnel Mountain', lat: 51.185, lng: -115.553,
    price: 290, cleaning: 85, guests: 6, bedrooms: 3, beds: 4, baths: 2,
    amenities: ['Wifi', 'Kitchen', 'Washer', 'Dryer', 'Heating', 'Fireplace', 'Hot tub', 'Free parking', 'BBQ grill', 'Smoke alarm', 'Carbon monoxide alarm'],
    description: [
      'Hand-hewn log walls, a river-stone fireplace and a cedar hot tub facing the snowy flank of Cascade Mountain make this the quintessential Rockies cabin. Elk often wander through the meadow behind the house at dusk.',
      'Banff Avenue is a five-minute drive, and the shuttles to Sunshine Village and Lake Louise stop nearby. There is a boot dryer, a ski locker and a fully equipped kitchen for long après-ski dinners.',
    ],
  },
  {
    host: 8, title: 'Riad Courtyard Suite in the Medina', type: 'House',
    city: 'Marrakech', country: 'Morocco', address: 'Medina', lat: 31.6295, lng: -7.9811,
    price: 120, cleaning: 30, guests: 4, bedrooms: 2, beds: 2, baths: 2,
    amenities: ['Wifi', 'Air conditioning', 'Breakfast', 'Pool', 'Heating', 'Hair dryer', 'Smoke alarm'],
    description: [
      'Step through an unmarked cedar door into a tranquil riad courtyard with orange trees, a tiled plunge pool and the sound of a trickling fountain. Hand-carved plaster, zellige tiles and brass lanterns fill every room with warm colour.',
      'Breakfast of msemen, amlou and fresh mint tea is served on the roof terrace overlooking the Atlas Mountains. Jemaa el-Fnaa and the souks are a ten-minute walk through the lanes, and our house manager can arrange hammam visits.',
    ],
  },
  {
    host: 4, title: 'Rice Terrace Villa with Private Pool', type: 'Villa',
    city: 'Ubud', country: 'Indonesia', address: 'Penestanan', lat: -8.5069, lng: 115.252,
    price: 195, cleaning: 50, guests: 6, bedrooms: 3, beds: 3, baths: 3,
    amenities: ['Wifi', 'Kitchen', 'Air conditioning', 'Pool', 'Breakfast', 'Free parking', 'Dedicated workspace', 'Hair dryer', 'Smoke alarm'],
    description: [
      'Three thatched pavilions surround a saltwater pool that looks straight onto emerald rice terraces. Each bedroom has an open-air garden bathroom with a stone tub, and the whole villa is shaded by frangipani and coconut palms.',
      'Our staff prepare a Balinese breakfast daily and can arrange yoga, massages or a driver to the Tegallalang terraces. Ubud\'s cafés, Monkey Forest and the Campuhan Ridge walk are all within easy reach.',
    ],
  },
  {
    host: 2, title: 'Brownstone Garden Apartment in Brooklyn', type: 'Apartment',
    city: 'New York', country: 'United States', address: 'Park Slope, Brooklyn', lat: 40.671, lng: -73.9814,
    price: 260, cleaning: 90, guests: 4, bedrooms: 2, beds: 2, baths: 1,
    amenities: ['Wifi', 'Kitchen', 'Washer', 'Dryer', 'Air conditioning', 'Heating', 'Dedicated workspace', 'TV', 'Pets allowed', 'Smoke alarm', 'Carbon monoxide alarm'],
    description: [
      'The garden level of an 1890s brownstone on a tree-lined Park Slope block, with exposed brick, a marble fireplace and French doors opening onto a private backyard. It is a calm, leafy base that still puts Manhattan twenty-five minutes away by subway.',
      'Prospect Park and the Saturday farmers market at Grand Army Plaza are three blocks away. The kitchen is stocked with good knives, a pour-over setup and beans from the roaster down the street.',
    ],
  },
  {
    host: 7, title: 'Haussmann Flat with a Balcony on the Marais', type: 'Apartment',
    city: 'Paris', country: 'France', address: 'Le Marais', lat: 48.859, lng: 2.362,
    price: 320, cleaning: 80, guests: 4, bedrooms: 2, beds: 2, baths: 1,
    amenities: ['Wifi', 'Kitchen', 'Washer', 'Heating', 'TV', 'Hair dryer', 'Iron', 'Dedicated workspace', 'Smoke alarm'],
    description: [
      'High ceilings, herringbone parquet and ornate mouldings define this classic Haussmann apartment on the third floor. Long windows open onto a wrought-iron balcony overlooking a quiet street of boutiques and galleries.',
      'Place des Vosges, the Picasso Museum and the falafel stands of Rue des Rosiers are moments away. Pick up croissants from the award-winning bakery downstairs and enjoy them with a view of Parisian rooftops.',
    ],
  },
  {
    host: 1, title: 'Blue Ridge Cottage with Hot Tub', type: 'Cottage',
    city: 'Asheville', country: 'United States', address: 'Montford', lat: 35.61, lng: -82.56,
    price: 165, cleaning: 75, guests: 4, bedrooms: 2, beds: 2, baths: 1.5,
    amenities: ['Wifi', 'Kitchen', 'Washer', 'Dryer', 'Heating', 'Hot tub', 'Fireplace', 'Free parking', 'Pets allowed', 'Smoke alarm', 'Carbon monoxide alarm'],
    description: [
      'A craftsman cottage with a wraparound porch, rocking chairs and a bubbling hot tub tucked under the oaks. Inside, a gas fireplace, a reading nook stacked with paperbacks and a farmhouse kitchen make it easy to settle in.',
      'Downtown breweries and the River Arts District are a short drive, and the Blue Ridge Parkway is fifteen minutes away for waterfalls and leaf-peeping. Well-behaved dogs are welcome and the yard is fully fenced.',
    ],
  },
  {
    host: 5, title: 'Lakeview Ski Cabin with Wood Stove', type: 'Cabin',
    city: 'Lake Tahoe', country: 'United States', address: 'Tahoe City', lat: 39.1677, lng: -120.1452,
    price: 340, cleaning: 120, guests: 8, bedrooms: 4, beds: 5, baths: 2.5,
    amenities: ['Wifi', 'Kitchen', 'Washer', 'Dryer', 'Heating', 'Fireplace', 'Hot tub', 'Free parking', 'EV charger', 'TV', 'BBQ grill', 'Smoke alarm'],
    description: [
      'Tall pines frame glimpses of the impossibly blue lake from this A-frame cabin with soaring ceilings and a cast-iron wood stove. The loft bunk room is a favourite with kids, and the deck hot tub is perfect after a day on the slopes.',
      'Palisades Tahoe and Northstar are both under thirty minutes away, and in summer the beaches and bike trails of the west shore start just down the road. There is a level-two EV charger in the garage.',
    ],
  },
  {
    host: 6, title: 'Bondi Beach House with Ocean Deck', type: 'Beach house',
    city: 'Sydney', country: 'Australia', address: 'North Bondi', lat: -33.8915, lng: 151.2767,
    price: 420, cleaning: 110, guests: 6, bedrooms: 3, beds: 4, baths: 2,
    amenities: ['Wifi', 'Kitchen', 'Washer', 'Dryer', 'Air conditioning', 'BBQ grill', 'Beachfront', 'Free parking', 'TV', 'Smoke alarm'],
    description: [
      'A breezy, light-filled house with a timber deck looking straight over the surf at North Bondi. Wake up to the sound of waves and join the early swimmers at Icebergs, then come home to an outdoor shower and a barbecue on the deck.',
      'The Bondi to Coogee coastal walk starts at the end of the street, and the cafés of Hall Street are a few minutes away. Boards and beach umbrellas are stored under the house for you to use.',
    ],
  },
  {
    host: 3, title: 'Colonial Loft inside the Walled City', type: 'Loft',
    city: 'Cartagena', country: 'Colombia', address: 'San Diego', lat: 10.4262, lng: -75.548,
    price: 135, cleaning: 35, guests: 3, bedrooms: 1, beds: 2, baths: 1,
    amenities: ['Wifi', 'Kitchen', 'Air conditioning', 'Pool', 'TV', 'Dedicated workspace', 'Hair dryer', 'Smoke alarm'],
    description: [
      'Behind a bougainvillea-draped balcony in a 17th-century mansion, this double-height loft blends coral-stone walls with crisp modern design. A shared rooftop plunge pool offers views of church domes and the Caribbean beyond the city walls.',
      'You are steps from Plaza San Diego\'s bars and restaurants, yet the thick walls keep things cool and quiet at night. Walk the ramparts at sunset, then dive into ceviche at the cevichería around the corner.',
    ],
  },
  {
    host: 7, title: 'Georgian Townhouse Flat in the New Town', type: 'Apartment',
    city: 'Edinburgh', country: 'United Kingdom', address: 'New Town', lat: 55.956, lng: -3.196,
    price: 185, cleaning: 50, guests: 5, bedrooms: 2, beds: 3, baths: 1.5,
    amenities: ['Wifi', 'Kitchen', 'Washer', 'Dryer', 'Heating', 'Fireplace', 'TV', 'Dedicated workspace', 'Iron', 'Smoke alarm', 'Carbon monoxide alarm'],
    description: [
      'Sash windows, a working fireplace and shelves of Scottish literature fill this elegant first-floor flat in a 1790s Georgian terrace. The drawing room overlooks a private garden square, which guests are welcome to use.',
      'Princes Street and the castle are a ten-minute walk, and Stockbridge\'s Sunday market and cosy pubs are just down the hill. We leave shortbread and a list of our favourite whisky bars.',
    ],
  },
  {
    host: 4, title: 'Lemon Grove Villa above the Amalfi Coast', type: 'Villa',
    city: 'Amalfi', country: 'Italy', address: 'Pogerola', lat: 40.642, lng: 14.588,
    price: 720, cleaning: 150, guests: 10, bedrooms: 5, beds: 6, baths: 4,
    amenities: ['Wifi', 'Kitchen', 'Washer', 'Air conditioning', 'Pool', 'Breakfast', 'Free parking', 'BBQ grill', 'TV', 'Hair dryer', 'Smoke alarm', 'Waterfront'],
    description: [
      'Terraced lemon groves cascade down from this restored 18th-century villa, ending at an infinity pool suspended above the Tyrrhenian Sea. Frescoed ceilings, majolica floors and a long pergola dining table make it ideal for family gatherings.',
      'Our cook can prepare dinners with produce from the garden, and homemade limoncello waits in the freezer. Amalfi town is a short drive or a scenic staircase walk down, with ferries to Positano and Capri.',
    ],
  },
  {
    host: 1, title: 'Desert Tiny Home with Stargazing Deck', type: 'Tiny home',
    city: 'Joshua Tree', country: 'United States', address: 'Joshua Tree', lat: 34.1347, lng: -116.3131,
    price: 115, cleaning: 40, guests: 2, bedrooms: 1, beds: 1, baths: 1,
    amenities: ['Wifi', 'Kitchen', 'Air conditioning', 'Heating', 'Hot tub', 'Free parking', 'BBQ grill', 'Smoke alarm'],
    description: [
      'A tiny cedar-clad home on five acres of high desert, surrounded by boulders, creosote and its namesake Joshua trees. A rooftop deck with a telescope and a cowboy tub make the dark-sky nights unforgettable.',
      'The park\'s west entrance is ten minutes away for sunrise hikes, and Pappy & Harriet\'s is a short drive for live music. Inside you will find a surprisingly roomy kitchen, a lofted bed and a record player.',
    ],
  },
  {
    host: 5, title: 'Alpine Lake House with Remarkables Views', type: 'House',
    city: 'Queenstown', country: 'New Zealand', address: 'Frankton', lat: -45.017, lng: 168.723,
    price: 380, cleaning: 100, guests: 8, bedrooms: 4, beds: 4, baths: 3,
    amenities: ['Wifi', 'Kitchen', 'Washer', 'Dryer', 'Heating', 'Fireplace', 'Hot tub', 'Free parking', 'TV', 'Waterfront', 'Smoke alarm'],
    description: [
      'A contemporary schist-and-glass home on the shore of Lake Wakatipu, facing the jagged peaks of the Remarkables. Floor-to-ceiling windows, a double-sided fireplace and an outdoor hot tub put the mountains at the centre of every moment.',
      'The Frankton lakefront trail runs past the garden, and Coronet Peak, the Remarkables ski field and the Gibbston wine valley are all within half an hour. There is room for bikes, skis and plenty of gear.',
    ],
  },
  {
    host: 8, title: 'Stone Cottage by the Pakleni Islands', type: 'Cottage',
    city: 'Hvar', country: 'Croatia', address: 'Hvar Town', lat: 43.1729, lng: 16.4411,
    price: 155, cleaning: 45, guests: 4, bedrooms: 2, beds: 2, baths: 1,
    amenities: ['Wifi', 'Kitchen', 'Air conditioning', 'BBQ grill', 'Waterfront', 'Free parking', 'Hair dryer', 'Smoke alarm'],
    description: [
      'A 200-year-old Dalmatian stone cottage with green shutters, a vine-covered terrace and lavender growing along the garden wall. The view across the water to the Pakleni Islands is especially magical at golden hour.',
      'Hvar\'s harbour, fortress and seafood konobas are a fifteen-minute walk along the seafront. Water taxis to the islands\' hidden coves leave from the little pier just below the house.',
    ],
  },
  {
    host: 3, title: 'Canal-side Design Loft in Christianshavn', type: 'Loft',
    city: 'Copenhagen', country: 'Denmark', address: 'Christianshavn', lat: 55.6727, lng: 12.594,
    price: 240, cleaning: 60, guests: 2, bedrooms: 1, beds: 1, baths: 1,
    amenities: ['Wifi', 'Kitchen', 'Washer', 'Heating', 'Dedicated workspace', 'TV', 'Waterfront', 'Hair dryer', 'Smoke alarm'],
    description: [
      'Exposed oak beams, Danish mid-century furniture and big windows over the canal give this former warehouse loft a calm, unmistakably Scandinavian feel. Watch kayaks and harbour boats drift by from the window seat.',
      'Borrow the two city bikes to explore Nyhavn, Refshaleøen\'s food market and the harbour baths. The spiral spire of Vor Frelsers Kirke is around the corner for one of the best views in the city.',
    ],
  },
  {
    host: 1, title: 'Hill Country Farmhouse with Pool', type: 'Farmhouse',
    city: 'Austin', country: 'United States', address: 'Dripping Springs', lat: 30.1902, lng: -98.0867,
    price: 310, cleaning: 125, guests: 10, bedrooms: 4, beds: 6, baths: 3,
    amenities: ['Wifi', 'Kitchen', 'Washer', 'Dryer', 'Air conditioning', 'Pool', 'Free parking', 'EV charger', 'BBQ grill', 'TV', 'Pets allowed', 'Smoke alarm'],
    description: [
      'A modern farmhouse on twelve acres of live oaks, with a sparkling pool, a fire pit and a screened porch made for long Texas evenings. The open kitchen and twelve-seat dining table are built for groups and celebrations.',
      'Wineries, distilleries and the swimming holes of Hamilton Pool are nearby, and downtown Austin\'s live music is about forty minutes away. Kids love the hammocks and the friendly goats next door.',
    ],
  },
  {
    host: 6, title: 'Roma Norte Apartment with Rooftop Terrace', type: 'Apartment',
    city: 'Mexico City', country: 'Mexico', address: 'Roma Norte', lat: 19.417, lng: -99.162,
    price: 95, cleaning: 25, guests: 3, bedrooms: 1, beds: 2, baths: 1,
    amenities: ['Wifi', 'Kitchen', 'Washer', 'Dedicated workspace', 'TV', 'Hair dryer', 'Iron', 'Smoke alarm'],
    description: [
      'An art deco apartment on a jacaranda-lined street in Roma Norte, with original tiled floors, colourful local art and a private rooftop terrace full of plants. It is a peaceful nest in one of the most exciting food neighbourhoods anywhere.',
      'Some of the city\'s best taquerías, natural wine bars and coffee roasters are within a few blocks. Parque México, Condesa and the Sunday bike route on Reforma are an easy walk away.',
    ],
  },
  {
    host: 2, title: 'Redwood Cabin on the Big Sur Coast', type: 'Cabin',
    city: 'Big Sur', country: 'United States', address: 'Big Sur Coast', lat: 36.2704, lng: -121.8081,
    price: 560, cleaning: 140, guests: 4, bedrooms: 2, beds: 2, baths: 1.5,
    amenities: ['Kitchen', 'Heating', 'Fireplace', 'Hot tub', 'Free parking', 'BBQ grill', 'Waterfront', 'Smoke alarm', 'Carbon monoxide alarm'],
    description: [
      'Hidden among old-growth redwoods on a ridge above Highway 1, this cabin of glass and reclaimed timber looks out over a thousand feet of cliffs to the Pacific. Fog rolls through the trees in the morning and burns off to reveal endless blue.',
      'Wifi is intentionally absent, so bring books and hiking boots. McWay Falls, Pfeiffer Beach and Nepenthe\'s terrace are a short drive along one of the most beautiful roads in the world.',
    ],
  },
];

const COMMENTS = {
  5: [
    'Absolutely stunning place. The photos do not do the view justice, and the host thought of every little detail, right down to the fresh flowers on arrival.',
    'We have stayed in a lot of rentals and this is easily the best. Spotless, beautifully designed and so peaceful. Already planning our return to {city}.',
    'The host\'s guidebook was a gem: every restaurant recommendation was spot on. The beds were incredibly comfortable and the kitchen had everything we needed.',
    'Perfect base for exploring {city}. Quiet at night, close to everything during the day, and check-in could not have been easier.',
    'This was our honeymoon stay and it was magical. Watching the sunset from the terrace with a glass of wine is a memory we will keep forever.',
    'Immaculate, cosy and full of character. The host replied within minutes whenever we had a question and even arranged a late checkout for us.',
    'Everything was exactly as described. The coffee setup alone deserves five stars, and the neighbourhood was a delight to wander.',
    'A truly special home. We travelled with our parents and there was plenty of space for everyone to relax without feeling on top of each other.',
    'I worked remotely for the week and the desk, chair and wifi were all excellent. Then in the evenings {city} was right outside the door. Ideal.',
    'Our kids still talk about this trip. Thoughtful touches everywhere, from board games to beach towels, made it feel like home straight away.',
    'Gorgeous light, gorgeous design and a host who clearly cares. One of those places that makes a whole trip feel effortless.',
    'We could not have asked for more. Super clean, great water pressure, blackout curtains and a view that made us skip the alarm every morning.',
  ],
  4: [
    'Lovely stay overall. The location in {city} is fantastic, though the stairs up were a bit of a workout with heavy luggage.',
    'Beautiful home and a very responsive host. The kitchen could use a couple of better pans, but that is a tiny quibble.',
    'Really enjoyed our time here. The street gets a little noisy on weekend nights, but earplugs were provided and the bed was great.',
    'Comfortable, clean and well located. Parking was a little tricky to find the first evening, but the host\'s instructions helped.',
    'Great value for {city}. The space is a bit smaller than it looks in the photos, yet it was perfectly fine for two of us.',
    'Charming place with lots of personality. The wifi dropped a couple of times, otherwise it was a very relaxing week.',
    'Wonderful views and a calm atmosphere. The shower takes a minute to warm up, but everything else was excellent.',
    'Very pleasant stay and easy self check-in. We would happily come back, maybe in a slightly cooler season next time.',
  ],
  3: [
    'Good location and a nice space, but it was not as clean as we hoped when we arrived. The host did send someone over quickly to fix it.',
    'The view is the star here. The furniture is showing its age and the mattress in the second bedroom was quite soft.',
    'Decent stay. Check-in instructions were confusing and we waited a while outside, though the host was apologetic and helpful afterwards.',
    'It was fine for a short trip to {city}. A few things in the listing were out of date, like the coffee machine that had been replaced by a kettle.',
  ],
};

const RATING_PATTERN = [5, 5, 4, 5, 4, 5, 3, 5, 5, 4, 5, 4, 5, 3, 5, 4];

function validateData() {
  for (const [i, l] of LISTINGS.entries()) {
    if (!PROPERTY_TYPES.includes(l.type)) throw new Error(`Seed listing ${i + 1} has invalid type ${l.type}`);
    for (const a of l.amenities) {
      if (!AMENITIES.includes(a)) throw new Error(`Seed listing ${i + 1} has unknown amenity ${a}`);
    }
    if (l.amenities.length < 6 || l.amenities.length > 12) throw new Error(`Seed listing ${i + 1} needs 6–12 amenities`);
    if (new Set(l.amenities).size !== l.amenities.length) throw new Error(`Seed listing ${i + 1} has duplicate amenities`);
  }
  if (LISTINGS.filter((l) => l.host === 1).length !== 3) throw new Error('Demo user must host exactly 3 listings');
}

function photosFor(listingNumber) {
  const photos = [];
  for (let p = 1; p <= 5; p++) photos.push(`https://picsum.photos/seed/roost-${listingNumber}-${p}/1200/800`);
  return photos;
}

export async function seed() {
  validateData();
  const hashes = [];
  for (let i = 0; i < USERS.length; i++) hashes.push(await hashPassword(DEMO_PASSWORD));

  const t = today();
  const yesterday = addDays(t, -1);
  const bookingCreatedAt = (checkIn) => {
    const candidate = addDays(checkIn, -14);
    return (candidate < yesterday ? candidate : yesterday) + ' 12:00:00';
  };

  return transaction(() => {
    db.exec(`
      DELETE FROM wishlist;
      DELETE FROM reviews;
      DELETE FROM bookings;
      DELETE FROM listings;
      DELETE FROM sessions;
      DELETE FROM users;
      DELETE FROM sqlite_sequence;
    `);

    const insertUser = db.prepare(
      `INSERT INTO users (id, email, name, password_hash, avatar_url, bio, created_at)
       VALUES (:id, :email, :name, :password_hash, :avatar_url, :bio, :created_at)`
    );
    const insertListing = db.prepare(
      `INSERT INTO listings (id, host_id, title, description, property_type, city, country, address, lat, lng,
         price_per_night, cleaning_fee, max_guests, bedrooms, beds, bathrooms, amenities, photos, created_at)
       VALUES (:id, :host_id, :title, :description, :property_type, :city, :country, :address, :lat, :lng,
         :price_per_night, :cleaning_fee, :max_guests, :bedrooms, :beds, :bathrooms, :amenities, :photos, :created_at)`
    );
    const insertBooking = db.prepare(
      `INSERT INTO bookings (listing_id, guest_id, check_in, check_out, guests, nights, total_price, status, created_at)
       VALUES (:listing_id, :guest_id, :check_in, :check_out, :guests, :nights, :total_price, :status, :created_at)`
    );
    const insertReview = db.prepare(
      `INSERT INTO reviews (listing_id, author_id, booking_id, rating, comment, created_at)
       VALUES (:listing_id, :author_id, :booking_id, :rating, :comment, :created_at)`
    );

    USERS.forEach((u, i) => {
      insertUser.run({
        id: u.id,
        email: u.email,
        name: u.name,
        password_hash: hashes[i],
        avatar_url: `https://i.pravatar.cc/150?img=${u.img}`,
        bio: u.bio,
        created_at: addDays(t, -(540 - i * 25)) + ' 09:00:00',
      });
    });

    LISTINGS.forEach((l, i) => {
      insertListing.run({
        id: i + 1,
        host_id: l.host,
        title: l.title,
        description: l.description.join('\n\n'),
        property_type: l.type,
        city: l.city,
        country: l.country,
        address: l.address,
        lat: l.lat,
        lng: l.lng,
        price_per_night: l.price,
        cleaning_fee: l.cleaning,
        max_guests: l.guests,
        bedrooms: l.bedrooms,
        beds: l.beds,
        bathrooms: l.baths,
        amenities: JSON.stringify(l.amenities),
        photos: JSON.stringify(photosFor(i + 1)),
        created_at: addDays(t, -(320 - i * 7)) + ' 10:00:00',
      });
    });

    const confirmedRanges = new Map();
    let bookingCount = 0;
    let reviewCount = 0;
    let ratingIndex = 0;
    const commentCursor = { 5: 0, 4: 0, 3: 0 };

    function addBooking(listingIndex, guestId, checkIn, checkOut, guests, status = 'confirmed') {
      const l = LISTINGS[listingIndex];
      const listingId = listingIndex + 1;
      if (guestId === l.host) throw new Error(`Seed booking guest is host of listing ${listingId}`);
      if (status === 'confirmed') {
        const ranges = confirmedRanges.get(listingId) ?? [];
        for (const r of ranges) {
          if (checkIn < r.check_out && checkOut > r.check_in) {
            throw new Error(`Seed bookings overlap on listing ${listingId}`);
          }
        }
        ranges.push({ check_in: checkIn, check_out: checkOut });
        confirmedRanges.set(listingId, ranges);
      }
      const nights = nightsBetween(checkIn, checkOut);
      const result = insertBooking.run({
        listing_id: listingId,
        guest_id: guestId,
        check_in: checkIn,
        check_out: checkOut,
        guests: Math.min(Math.max(1, guests), l.guests),
        nights,
        total_price: nights * l.price + l.cleaning,
        status,
        created_at: bookingCreatedAt(checkIn),
      });
      bookingCount++;
      return Number(result.lastInsertRowid);
    }

    function addReview(listingIndex, authorId, bookingId, checkOut, forcedRating) {
      const rating = forcedRating ?? RATING_PATTERN[ratingIndex++ % RATING_PATTERN.length];
      const pool = COMMENTS[rating];
      const comment = pool[commentCursor[rating]++ % pool.length].replaceAll('{city}', LISTINGS[listingIndex].city);
      const reviewDay = addDays(checkOut, 1);
      insertReview.run({
        listing_id: listingIndex + 1,
        author_id: authorId,
        booking_id: bookingId,
        rating,
        comment,
        created_at: (reviewDay <= t ? reviewDay : t) + ' 10:00:00',
      });
      reviewCount++;
    }

    LISTINGS.forEach((l, i) => {
      const candidates = [2, 3, 4, 5, 6, 7, 8].filter((id) => id !== l.host);

      const pastCount = 2 + (i % 4);
      for (let k = pastCount - 1; k >= 0; k--) {
        const checkOut = addDays(t, -(10 + k * 25 + (i % 5) * 2));
        const nights = 2 + ((i + k) % 5);
        const checkIn = addDays(checkOut, -nights);
        const guestId = candidates[(i * 2 + k) % candidates.length];
        const guests = 1 + ((i + k) % l.guests);
        const bookingId = addBooking(i, guestId, checkIn, checkOut, guests);
        addReview(i, guestId, bookingId, checkOut);
      }

      const upcomingCount = i % 3;
      for (let j = 0; j < upcomingCount; j++) {
        const checkIn = addDays(t, 5 + (i % 4) * 3 + j * 20);
        const nights = 2 + ((i + j) % 4);
        const checkOut = addDays(checkIn, nights);
        const guestId = candidates[(i + j + 3) % candidates.length];
        const guests = 1 + ((i + j + 1) % l.guests);
        addBooking(i, guestId, checkIn, checkOut, guests);
      }
    });

    // Demo user's trips (listings hosted by others)
    // Past stay without a review (Kyoto) -> can_review true
    addBooking(1, 1, addDays(t, -6), addDays(t, -2), 2);
    // Past stay with a review (Reykjavik)
    const reviewedId = addBooking(4, 1, addDays(t, -6), addDays(t, -3), 2);
    addReview(4, 1, reviewedId, addDays(t, -3), 5);
    // Upcoming confirmed stay (Santorini)
    addBooking(5, 1, addDays(t, 45), addDays(t, 50), 2);
    // Cancelled future stay (Marrakech)
    addBooking(7, 1, addDays(t, 52), addDays(t, 56), 2, 'cancelled');

    return {
      users: USERS.length,
      listings: LISTINGS.length,
      bookings: bookingCount,
      reviews: reviewCount,
    };
  });
}

if (import.meta.main) {
  const counts = await seed();
  console.log(
    `Seeded ${counts.users} users, ${counts.listings} listings, ${counts.bookings} bookings, ${counts.reviews} reviews`
  );
  console.log('Demo login: demo@roost.test / password123');
}
