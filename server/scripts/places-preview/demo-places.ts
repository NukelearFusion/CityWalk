import process from 'node:process';
import console from 'node:console';
import {
  PrismaClient,
  type PlaceCategory,
} from '../../apps/api/prisma/places-preview/generated/client/index.js';

/**
 * Demo Places: thirty well-known Poznań spots so the route generator has
 * something to choose from before real content is curated. Controlled by one
 * environment variable, checked on every start:
 *
 *   DEMO_PLACES=on   → the Places below are created (or refreshed)
 *   anything else    → every Place with the `demo_poi_` prefix is deleted
 *
 * Removing them is therefore just unsetting DEMO_PLACES on Render. Prices,
 * visit times and descriptions are rough demo values, not reviewed content.
 */
const prefix = 'demo_poi_';

interface DemoPlace {
  key: string;
  name: string;
  description: string;
  address: string;
  latitude: number;
  longitude: number;
  categoryIds: PlaceCategory[];
  visitDurationMinutes: number;
  estimatedCostPln: number;
}

const places: DemoPlace[] = [
  {
    key: 'stary_rynek',
    name: 'Stary Rynek',
    description:
      'Serce Poznania: kolorowe kamieniczki, kawiarniane ogródki i gwar przez cały dzień.',
    address: 'Stary Rynek, 61-772 Poznań',
    latitude: 52.4084,
    longitude: 16.934,
    categoryIds: ['sightseeing'],
    visitDurationMinutes: 30,
    estimatedCostPln: 0,
  },
  {
    key: 'ratusz',
    name: 'Ratusz i koziołki',
    description: 'Renesansowy ratusz; codziennie o 12:00 na wieży trykają się słynne koziołki.',
    address: 'Stary Rynek 1, 61-772 Poznań',
    latitude: 52.4086,
    longitude: 16.9343,
    categoryIds: ['sightseeing'],
    visitDurationMinutes: 20,
    estimatedCostPln: 0,
  },
  {
    key: 'fara',
    name: 'Fara Poznańska',
    description: 'Barokowa kolegiata z bogato zdobionym wnętrzem i zabytkowymi organami Ladegasta.',
    address: 'ul. Gołębia 1, 61-834 Poznań',
    latitude: 52.4066,
    longitude: 16.933,
    categoryIds: ['sightseeing'],
    visitDurationMinutes: 30,
    estimatedCostPln: 0,
  },
  {
    key: 'katedra',
    name: 'Katedra na Ostrowie Tumskim',
    description: 'Najstarsza katedra w Polsce, miejsce pochówku pierwszych Piastów.',
    address: 'ul. Ostrów Tumski 17, 61-109 Poznań',
    latitude: 52.4113,
    longitude: 16.948,
    categoryIds: ['sightseeing'],
    visitDurationMinutes: 40,
    estimatedCostPln: 0,
  },
  {
    key: 'brama_poznania',
    name: 'Brama Poznania ICHOT',
    description: 'Interaktywne muzeum o początkach państwa polskiego i historii Ostrowa Tumskiego.',
    address: 'ul. Gdańska 2, 61-123 Poznań',
    latitude: 52.4119,
    longitude: 16.9531,
    categoryIds: ['sightseeing', 'entertainment'],
    visitDurationMinutes: 60,
    estimatedCostPln: 25,
  },
  {
    key: 'srodka_mural',
    name: 'Mural na Śródce',
    description: 'Trójwymiarowa „Opowieść śródecka” — jeden z najbardziej znanych murali w Polsce.',
    address: 'ul. Śródka 3, 61-125 Poznań',
    latitude: 52.4126,
    longitude: 16.9541,
    categoryIds: ['sightseeing'],
    visitDurationMinutes: 15,
    estimatedCostPln: 0,
  },
  {
    key: 'most_jordana',
    name: 'Most Biskupa Jordana',
    description: 'Czerwona kładka nad Cybiną łącząca Ostrów Tumski ze Śródką.',
    address: 'Most Biskupa Jordana, 61-114 Poznań',
    latitude: 52.411,
    longitude: 16.951,
    categoryIds: ['sightseeing'],
    visitDurationMinutes: 10,
    estimatedCostPln: 0,
  },
  {
    key: 'zamek_krolewski',
    name: 'Zamek Królewski',
    description: 'Odbudowany zamek na Wzgórzu Przemysła z wieżą widokową nad Starym Miastem.',
    address: 'Góra Przemysła 1, 61-768 Poznań',
    latitude: 52.4093,
    longitude: 16.9302,
    categoryIds: ['sightseeing'],
    visitDurationMinutes: 45,
    estimatedCostPln: 15,
  },
  {
    key: 'muzeum_narodowe',
    name: 'Muzeum Narodowe',
    description: 'Galeria malarstwa polskiego i europejskiego, m.in. „Pomarańczarka” Gierymskiego.',
    address: 'Al. Marcinkowskiego 9, 61-745 Poznań',
    latitude: 52.4078,
    longitude: 16.9318,
    categoryIds: ['sightseeing'],
    visitDurationMinutes: 60,
    estimatedCostPln: 25,
  },
  {
    key: 'plac_wolnosci',
    name: 'Plac Wolności',
    description: 'Reprezentacyjny plac z fontanną Wolności i Biblioteką Raczyńskich.',
    address: 'Plac Wolności, 61-738 Poznań',
    latitude: 52.4075,
    longitude: 16.929,
    categoryIds: ['sightseeing'],
    visitDurationMinutes: 15,
    estimatedCostPln: 0,
  },
  {
    key: 'teatr_wielki',
    name: 'Teatr Wielki (Opera)',
    description: 'Neoklasycystyczny gmach opery z charakterystycznym Pegazem na dachu.',
    address: 'ul. Fredry 9, 60-967 Poznań',
    latitude: 52.408,
    longitude: 16.9215,
    categoryIds: ['sightseeing'],
    visitDurationMinutes: 15,
    estimatedCostPln: 0,
  },
  {
    key: 'muzeum_powstania',
    name: 'Muzeum Powstania Wielkopolskiego',
    description: 'Dawny Odwach na Starym Rynku; historia zwycięskiego powstania 1918–1919.',
    address: 'Stary Rynek 3, 61-772 Poznań',
    latitude: 52.4082,
    longitude: 16.9348,
    categoryIds: ['sightseeing'],
    visitDurationMinutes: 40,
    estimatedCostPln: 10,
  },
  {
    key: 'muzeum_archeologiczne',
    name: 'Muzeum Archeologiczne',
    description:
      'Renesansowy Pałac Górków z wystawą o pradziejach Wielkopolski i starożytnym Egipcie.',
    address: 'ul. Wodna 27, 61-781 Poznań',
    latitude: 52.4075,
    longitude: 16.9358,
    categoryIds: ['sightseeing'],
    visitDurationMinutes: 45,
    estimatedCostPln: 15,
  },
  {
    key: 'muzeum_instrumentow',
    name: 'Muzeum Instrumentów Muzycznych',
    description: 'Jedyne takie muzeum w Polsce, z fortepianem Chopina wśród eksponatów.',
    address: 'Stary Rynek 45, 61-772 Poznań',
    latitude: 52.409,
    longitude: 16.9345,
    categoryIds: ['sightseeing'],
    visitDurationMinutes: 40,
    estimatedCostPln: 15,
  },
  {
    key: 'rogalowe_muzeum',
    name: 'Rogalowe Muzeum Poznania',
    description: 'Pokaz wypieku rogali świętomarcińskich z dawką poznańskiej gwary.',
    address: 'ul. Klasztorna 23, 61-779 Poznań',
    latitude: 52.4086,
    longitude: 16.9352,
    categoryIds: ['entertainment'],
    visitDurationMinutes: 60,
    estimatedCostPln: 40,
  },
  {
    key: 'stary_browar',
    name: 'Stary Browar',
    description: 'Centrum handlu i sztuki w dawnym browarze, z pasażem i parkiem obok.',
    address: 'ul. Półwiejska 42, 61-888 Poznań',
    latitude: 52.4019,
    longitude: 16.9285,
    categoryIds: ['entertainment'],
    visitDurationMinutes: 60,
    estimatedCostPln: 0,
  },
  {
    key: 'termy_maltanskie',
    name: 'Termy Maltańskie',
    description: 'Kompleks basenów, zjeżdżalni i saun nad Jeziorem Maltańskim.',
    address: 'ul. Termalna 1, 61-028 Poznań',
    latitude: 52.399,
    longitude: 16.999,
    categoryIds: ['entertainment'],
    visitDurationMinutes: 120,
    estimatedCostPln: 70,
  },
  {
    key: 'cytadela',
    name: 'Park Cytadela',
    description: 'Największy park Poznania na dawnym forcie, z muzeami i rzeźbami „Nierozpoznani”.',
    address: 'Al. Armii Poznań, 61-663 Poznań',
    latitude: 52.42,
    longitude: 16.9325,
    categoryIds: ['nature', 'sightseeing'],
    visitDurationMinutes: 60,
    estimatedCostPln: 0,
  },
  {
    key: 'palmiarnia',
    name: 'Palmiarnia Poznańska',
    description: 'Jedna z największych palmiarni w Europie, z akwariami i tropikalnymi roślinami.',
    address: 'ul. Matejki 18, 60-767 Poznań',
    latitude: 52.401,
    longitude: 16.9035,
    categoryIds: ['nature'],
    visitDurationMinutes: 60,
    estimatedCostPln: 20,
  },
  {
    key: 'malta',
    name: 'Jezioro Maltańskie',
    description: 'Sztuczne jezioro z trasą spacerową dookoła i torem regatowym.',
    address: 'ul. Wiankowa, 61-131 Poznań',
    latitude: 52.403,
    longitude: 16.97,
    categoryIds: ['nature'],
    visitDurationMinutes: 60,
    estimatedCostPln: 0,
  },
  {
    key: 'stare_zoo',
    name: 'Stare Zoo',
    description: 'Najstarszy ogród zoologiczny Poznania — zielony park w samym centrum.',
    address: 'ul. Zwierzyniecka 19, 60-814 Poznań',
    latitude: 52.4085,
    longitude: 16.908,
    categoryIds: ['nature'],
    visitDurationMinutes: 40,
    estimatedCostPln: 0,
  },
  {
    key: 'park_solacki',
    name: 'Park Sołacki',
    description: 'Spokojny park z dwoma stawami w willowej dzielnicy Sołacz.',
    address: 'ul. Wojska Polskiego, 60-625 Poznań',
    latitude: 52.4245,
    longitude: 16.905,
    categoryIds: ['nature'],
    visitDurationMinutes: 45,
    estimatedCostPln: 0,
  },
  {
    key: 'ogrod_botaniczny',
    name: 'Ogród Botaniczny UAM',
    description: 'Kilka tysięcy gatunków roślin, ogród skalny i kolekcja roślin wodnych.',
    address: 'ul. Dąbrowskiego 165, 60-594 Poznań',
    latitude: 52.42,
    longitude: 16.878,
    categoryIds: ['nature'],
    visitDurationMinutes: 60,
    estimatedCostPln: 10,
  },
  {
    key: 'rusalka',
    name: 'Jezioro Rusałka',
    description: 'Leśne jezioro z plażą i ścieżką wokół brzegu, ulubione miejsce na spacer.',
    address: 'ul. Golęcińska, 60-626 Poznań',
    latitude: 52.431,
    longitude: 16.88,
    categoryIds: ['nature'],
    visitDurationMinutes: 60,
    estimatedCostPln: 0,
  },
  {
    key: 'pyra_bar',
    name: 'Pyra Bar',
    description: 'Kultowy bar z daniami z ziemniaków — pyrami po poznańsku.',
    address: 'ul. Strzałkowskiego 3, 61-755 Poznań',
    latitude: 52.4063,
    longitude: 16.9349,
    categoryIds: ['food'],
    visitDurationMinutes: 45,
    estimatedCostPln: 35,
  },
  {
    key: 'brovaria',
    name: 'Brovaria',
    description: 'Restauracja z własnym browarem na Starym Rynku.',
    address: 'Stary Rynek 73, 61-772 Poznań',
    latitude: 52.4091,
    longitude: 16.933,
    categoryIds: ['food'],
    visitDurationMinutes: 60,
    estimatedCostPln: 70,
  },
  {
    key: 'ptasie_radio',
    name: 'Ptasie Radio',
    description: 'Klimatyczna kawiarnia z domowymi ciastami i ptasimi motywami.',
    address: 'ul. Kościuszki 74, 61-891 Poznań',
    latitude: 52.4048,
    longitude: 16.9228,
    categoryIds: ['food'],
    visitDurationMinutes: 30,
    estimatedCostPln: 25,
  },
  {
    key: 'weranda',
    name: 'Weranda Caffe',
    description: 'Kawiarnia-ogród tuż przy Starym Rynku, znana z deserów i śniadań.',
    address: 'ul. Świętosławska 10, 61-840 Poznań',
    latitude: 52.4077,
    longitude: 16.9335,
    categoryIds: ['food'],
    visitDurationMinutes: 40,
    estimatedCostPln: 30,
  },
  {
    key: 'concordia_taste',
    name: 'Concordia Taste',
    description: 'Nowoczesna kuchnia w odnowionej drukarni Concordia Design.',
    address: 'ul. Zwierzyniecka 3, 60-813 Poznań',
    latitude: 52.406,
    longitude: 16.9155,
    categoryIds: ['food'],
    visitDurationMinutes: 60,
    estimatedCostPln: 60,
  },
  {
    key: 'stragan',
    name: 'Stragan',
    description: 'Popularna kawiarnia z dobrą kawą speciality i wypiekami.',
    address: 'ul. Ratajczaka 31, 61-816 Poznań',
    latitude: 52.4045,
    longitude: 16.9255,
    categoryIds: ['food'],
    visitDurationMinutes: 30,
    estimatedCostPln: 20,
  },
];

const url = process.env.DATABASE_URL?.trim();
if (!url) throw new Error('DATABASE_URL is required');
const db = new PrismaClient({ datasources: { db: { url } } });

try {
  if (process.env.DEMO_PLACES?.trim() === 'on') {
    const city = await db.city.findUnique({ where: { slug: 'poznan' } });
    if (!city) throw new Error('Poznań must exist before demo Places are added');
    for (const { key, ...place } of places) {
      const data = { ...place, cityId: city.id, isAvailable: true };
      await db.place.upsert({
        where: { id: prefix + key },
        create: { id: prefix + key, ...data },
        update: data,
      });
    }
    console.warn(`Demo Places ready: ${places.length}`);
  } else {
    const { count } = await db.place.deleteMany({ where: { id: { startsWith: prefix } } });
    if (count) console.warn(`Demo Places removed: ${count}`);
  }
} catch (error) {
  // A failed seed must not keep the API down: log it and let the server start.
  console.error(error instanceof Error ? error.message : 'Demo Places seed failed');
} finally {
  await db.$disconnect();
}
