import { MAX_CANDIDATES } from './generator.js';
import { isDeepStrictEqual } from 'node:util';
import { connectPreviewDatabase } from './database.js';
const reviews: {
  identity: string;
  name: string;
  address: string;
  cost: number;
  url: string;
  menu: string;
  basis: string;
  minutes?: number;
  budgetStatus?: string;
  durationBasis?: string;
  stopLabel?: string;
}[] = [
  {
    identity: 'node/430266133',
    name: 'Weranda Caffe',
    address: 'Świętosławska 10, 61-870 Poznań',
    cost: 80,
    url: 'https://werandafamily.com/pl/restaurant/weranda-caffe',
    menu: 'https://werandafamily.com/pl/restaurant/weranda-caffe/menu',
    basis: 'Meal planning allowance; published dishes approximately 49–69 PLN plus a drink.',
  },
  {
    identity: 'node/1084218513',
    name: 'Zielona Weranda',
    address: 'Ignacego Paderewskiego 7, 61-770 Poznań',
    cost: 85,
    url: 'https://werandafamily.com/pl/restaurant/weranda-zielona',
    menu: 'https://werandafamily.com/pl/restaurant/weranda-zielona/menu',
    basis: 'Meal planning allowance; published salads/bowls approximately 55–68 PLN plus a drink.',
  },
  {
    identity: 'node/430552685',
    name: 'Pierogarnia Stary Młyn',
    address: 'Zamkowa 7, Poznań',
    cost: 80,
    url: 'https://www.pierogarnie.com/restauracje/stary-mlyn-poznan/',
    menu: 'https://poznan.menu.pl/stary-mlyn-poznan',
    basis:
      'Editorial meal allowance informed by the ordering menu linked by the venue: pierogi portions approximately 38–64 PLN, plus drink/sauce allowance. Delivery prices may differ from dine-in; not a quote.',
  },
  {
    identity: 'node/430552833',
    name: 'Pijalnia Czekolady Wedel',
    address: 'Stary Rynek 92, 61-773 Poznań',
    cost: 50,
    minutes: 35,
    url: 'https://wedelpijalnie.pl/menu-w-dostawie',
    menu: 'https://wedelpijalnie.pl/karta-menu',
    basis:
      'Editorial allowance for a chocolate/coffee and sweet snack stop. Venue/address and menu offering confirmed on official pages; current dine-in prices not verified.',
    budgetStatus: 'editorial_estimate_price_unverified',
    durationBasis: 'Editorial sweet break estimate; not measured service time',
    stopLabel: 'przerwa na czekoladę lub deser',
  },
  {
    identity: 'node/6525542573',
    name: 'Brovaria',
    address: 'Stary Rynek 73-74, 61-772 Poznań',
    cost: 110,
    url: 'https://brovaria.pl/restauracja/',
    menu: 'https://brovaria.pl/restauracja/menu/',
    basis:
      'Editorial allowance for a restaurant meal and non-alcoholic drink. Official venue address and seasonal 2026–2027 menu link confirmed; individual menu prices not verified.',
    budgetStatus: 'editorial_estimate_price_unverified',
  },
  {
    identity: 'node/431337371',
    name: 'Cacao Republika',
    address: 'Zamkowa 7, 61-768 Poznań',
    cost: 50,
    minutes: 35,
    url: 'https://cacaorepublika.pl/kontakt/',
    menu: 'https://cacaorepublika.pl/menu/',
    basis:
      'Editorial chocolate/coffee and cake allowance. Official venue address confirmed; old published menu is not evidence of current prices.',
    budgetStatus: 'editorial_estimate_price_unverified',
    durationBasis: 'Editorial sweet break estimate; not measured service time',
    stopLabel: 'przerwa na czekoladę lub deser',
  },
  {
    identity: 'node/430552658',
    name: 'Ratuszova',
    address: 'Stary Rynek 55, 61-772 Poznań',
    cost: 140,
    minutes: 75,
    url: 'https://ratuszova.pl/wp-content/uploads/2026/01/FITE-MENU-STYCZEN-2026.pdf',
    menu: 'https://ratuszova.pl/wp-content/uploads/2025/04/PDF-MENU-NIETOLERANCJI.pdf',
    basis:
      'Editorial restaurant meal and non-alcoholic drink allowance. Venue/address confirmed in official 2026 document. Available 2025 menu is historical; current dine-in prices unverified.',
    budgetStatus: 'editorial_estimate_price_unverified',
  },
  {
    identity: 'node/3778562773',
    name: 'Bazar 1838',
    address: 'Ignacego Paderewskiego 8, 61-770 Poznań',
    cost: 120,
    minutes: 75,
    url: 'https://bazar1838.pl/kontakt/',
    menu: 'https://bazar1838.pl/',
    basis:
      'Editorial allowance for a standard main dish and non-alcoholic drink. Official website lists selected mains 58–98 PLN and drinks 12–22 PLN; premium steak and multi-course meals can exceed this allowance. Group service charges may apply.',
  },
  {
    identity: 'node/2500594131',
    name: 'Frontiera',
    address: 'Szewska 21, 61-760 Poznań',
    cost: 65,
    minutes: 45,
    url: 'https://www.frontiera.pl/',
    menu: 'https://www.frontiera.pl/',
    basis:
      'Editorial meal and non-alcoholic drink allowance. Official venue website confirms address and displays Carbonara 36 PLN and Panna Cotta 16 PLN. Ordering prices can differ from dine-in; allowance is not a guaranteed bill.',
  },
  {
    identity: 'node/431337276',
    name: 'Lavenda Gastro & Caffe',
    address: 'Wodna 3/4, 61-781 Poznań',
    cost: 85,
    minutes: 60,
    url: 'https://lavendapoznan.pl/lavenda-ul-wodna/',
    menu: 'https://lavendapoznan.pl/lavenda-ul-wodna/',
    basis:
      'Editorial meal and non-alcoholic drink allowance. Official Wodna branch page confirms address and breakfast/lunch/main-menu offering. Current prices not verified. This is the Wodna branch, not Grunwaldzka.',
    budgetStatus: 'editorial_estimate_price_unverified',
  },
];
const { prisma: db, database } = connectPreviewDatabase();
try {
  const result = await db.$transaction(async (tx) => {
    const city = await tx.city.findFirstOrThrow({ where: { name: 'Poznań' } });
    const enabled = [];
    for (const review of reviews) {
      const minutes = review.minutes ?? 60;
      const p = await tx.place.findUniqueOrThrow({
        where: {
          provider_providerPlaceId: { provider: 'openstreetmap', providerPlaceId: review.identity },
        },
        include: { osmSource: true },
      });
      if (
        p.cityId !== city.id ||
        !p.osmSource ||
        p.latitude < 52.405 ||
        p.latitude > 52.411 ||
        p.longitude < 16.928 ||
        p.longitude > 16.938
      )
        throw new Error('Review identity/location mismatch');
      // Do not change any Place already used by a route; use the normal admin workflow.
      if (await tx.routeStop.count({ where: { placeId: p.id } }))
        throw new Error('Place is already linked to a route');
      const previous = p.osmSource.details as Record<string, unknown>;
      if (previous.planningReview)
        throw new Error(
          'Admin planning edits exist; reconcile them before applying the review manifest',
        );
      if (
        previous.review &&
        !isDeepStrictEqual(previous.review, {
          ...review,
          reviewedOn: '2026-12-10',
          visitMinutes: minutes,
          durationBasis:
            review.durationBasis ?? 'Editorial meal stop estimate; not measured service time',
          availabilityMeaning: 'Eligible for planning; not an open-now guarantee',
        })
      )
        throw new Error('Existing review differs; manual review required');
      await tx.place.update({
        where: { id: p.id },
        data: {
          address: review.address,
          estimatedCostPln: review.cost,
          visitDurationMinutes: minutes,
          isAvailable: true,
          description: `${review.name} — ${review.stopLabel ?? 'przerwa na posiłek'}. Budżet orientacyjny ${review.cost} zł/os.; planowany pobyt ${minutes} min. Ceny i czas są szacunkowe; sprawdź godziny i aktualne menu. © OpenStreetMap contributors.`,
        },
      });
      await tx.osmPlaceSource.update({
        where: { placeId: p.id },
        data: {
          details: {
            ...previous,
            review: {
              ...review,
              reviewedOn: '2026-12-10',
              visitMinutes: minutes,
              durationBasis:
                review.durationBasis ?? 'Editorial meal stop estimate; not measured service time',
              availabilityMeaning: 'Eligible for planning; not an open-now guarantee',
            },
            budgetStatus: review.budgetStatus ?? 'editorial_estimate_menu_informed',
            visitDurationStatus: 'editorial_estimate',
            reviewRequired: false,
            planningFoodRole: ['node/430552833', 'node/431337371'].includes(review.identity)
              ? 'coffee'
              : 'meal',
          },
        },
      });
      enabled.push({ id: p.id, name: review.name, cost: review.cost, minutes });
    }
    if ((await tx.place.count({ where: { cityId: city.id, isAvailable: true } })) > MAX_CANDIDATES)
      throw new Error('Preview generator capacity exceeded');
    return enabled;
  });
  console.warn(JSON.stringify({ database, enabled: result }, null, 2));
} catch (e) {
  console.error(e instanceof Error ? e.message : 'Review failed');
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
