import type { Locale } from '@/i18n/config';

/**
 * Help and legal texts (C18). These are drafts built from the platform's documented behaviour
 * (docs/11-security-compliance.md, backend cookie and retention settings). They must be
 * approved by a lawyer before launch; until NEXT_PUBLIC_LEGAL_APPROVED=true every page shows a
 * "draft" notice. `{brand}` is replaced with the product name.
 */
export const LEGAL_UPDATED = '2026-12-07';

export type LegalSlug = 'privacy' | 'terms' | 'cookies' | 'allergens-info';

export interface LegalSection {
  id: string;
  heading: string;
  paragraphs: string[];
  /** Optional table: first row is the header. */
  table?: string[][];
}

export interface LegalDoc {
  title: string;
  intro: string;
  sections: LegalSection[];
}

export const LEGAL: Record<LegalSlug, Record<Locale, LegalDoc>> = {
  privacy: {
    da: {
      title: 'Privatlivspolitik',
      intro: 'Sådan behandler {brand} dine personoplysninger, når du bestiller mad hos lokale restauranter.',
      sections: [
        {
          id: 'roller',
          heading: 'Hvem er ansvarlig',
          paragraphs: [
            '{brand} er dataansvarlig for din konto og for selve bestillingen på platformen.',
            'Restauranten, du bestiller hos, modtager de oplysninger, der skal bruges til at lave og levere din ordre: navn, telefonnummer, adresse og ordrens indhold.',
          ],
        },
        {
          id: 'oplysninger',
          heading: 'Hvilke oplysninger vi behandler',
          paragraphs: [
            'Konto: navn, email, mobilnummer, sprog, gemte adresser og favoritter.',
            'Bestillinger: hvad du har bestilt, hvornår, leveringsadresse, betalingsmåde og status.',
            'Teknisk: log-in-sessioner og sikkerhedslogs, så vi kan beskytte din konto mod misbrug.',
          ],
        },
        {
          id: 'grundlag',
          heading: 'Hvorfor og på hvilket grundlag',
          paragraphs: [
            'Aftale: for at gennemføre dine bestillinger.',
            'Legitim interesse: for at forebygge svindel og misbrug.',
            'Samtykke: til nyhedsbreve og til statistik-cookies. Du kan altid trække samtykket tilbage under Konto → Privatliv.',
          ],
        },
        {
          id: 'opbevaring',
          heading: 'Hvor længe vi gemmer data',
          paragraphs: [
            'Din konto gemmes, indtil du sletter den. Når du sletter kontoen, anonymiseres din ordrehistorik.',
            'Regnskabsoplysninger om ordrer gemmes i 5 år efter bogføringsloven.',
          ],
        },
        {
          id: 'rettigheder',
          heading: 'Dine rettigheder',
          paragraphs: [
            'Du kan selv hente en kopi af dine data og slette din konto under Konto → Privatliv.',
            'Du har ret til indsigt, berigtigelse, sletning, begrænsning og indsigelse. Du kan klage til Datatilsynet.',
          ],
        },
        {
          id: 'databehandlere',
          heading: 'Leverandører',
          paragraphs: [
            'Vi bruger leverandører til hosting, SMS, email og kort. Data opbevares i EU, hvor det er muligt, og der er indgået databehandleraftaler.',
          ],
        },
      ],
    },
    en: {
      title: 'Privacy policy',
      intro: 'How {brand} handles your personal data when you order food from local restaurants.',
      sections: [
        {
          id: 'roles',
          heading: 'Who is responsible',
          paragraphs: [
            '{brand} is the data controller for your account and for the order on the platform.',
            'The restaurant you order from receives what it needs to make and deliver your order: name, phone number, address and what you ordered.',
          ],
        },
        {
          id: 'data',
          heading: 'What we process',
          paragraphs: [
            'Account: name, email, mobile number, language, saved addresses and favourites.',
            'Orders: what you ordered, when, the delivery address, payment method and status.',
            'Technical: sign-in sessions and security logs, so we can protect your account from misuse.',
          ],
        },
        {
          id: 'basis',
          heading: 'Why, and on what basis',
          paragraphs: [
            'Contract: to carry out your orders.',
            'Legitimate interest: to prevent fraud and misuse.',
            'Consent: for newsletters and statistics cookies. You can withdraw consent any time under Account → Privacy.',
          ],
        },
        {
          id: 'retention',
          heading: 'How long we keep data',
          paragraphs: [
            'Your account is kept until you delete it. When you delete it, your order history is anonymised.',
            'Accounting records about orders are kept for 5 years under the Danish Bookkeeping Act.',
          ],
        },
        {
          id: 'rights',
          heading: 'Your rights',
          paragraphs: [
            'You can download a copy of your data and delete your account yourself under Account → Privacy.',
            'You have the right of access, rectification, erasure, restriction and objection. You can complain to the Danish Data Protection Agency (Datatilsynet).',
          ],
        },
        {
          id: 'processors',
          heading: 'Suppliers',
          paragraphs: [
            'We use suppliers for hosting, SMS, email and maps. Data is stored in the EU where possible, under data processing agreements.',
          ],
        },
      ],
    },
  },
  terms: {
    da: {
      title: 'Handelsbetingelser',
      intro: '{brand} formidler bestillinger mellem dig og lokale restauranter. Restauranten er sælger af maden.',
      sections: [
        {
          id: 'saelger',
          heading: 'Hvem du handler med',
          paragraphs: [
            'Når du bestiller, indgår du en aftale direkte med restauranten. Restaurantens navn og CVR-nummer står på ordrebekræftelsen.',
            'Bestiller du fra flere restauranter på én gang, bliver det til én ordre pr. restaurant. Hver restaurant laver og leverer sin egen ordre.',
          ],
        },
        {
          id: 'priser',
          heading: 'Priser og betaling',
          paragraphs: [
            'Alle priser er i danske kroner inklusive moms. Den samlede pris inklusive levering vises, før du bestiller.',
            'Du betaler restauranten ved levering eller afhentning, kontant eller med kort, medmindre du har valgt online betaling.',
            'Restauranterne betaler 0 % i kommission til {brand}.',
          ],
        },
        {
          id: 'annullering',
          heading: 'Annullering',
          paragraphs: [
            'Du kan annullere gratis, indtil restauranten har accepteret ordren.',
            'Mad til umiddelbart forbrug er undtaget fra fortrydelsesretten.',
          ],
        },
        {
          id: 'reklamation',
          heading: 'Hvis noget går galt',
          paragraphs: [
            'Kontakt restauranten først: telefonnummeret står på ordresiden. Kan I ikke finde en løsning, så kontakt os.',
          ],
        },
        {
          id: 'anmeldelser',
          heading: 'Anmeldelser',
          paragraphs: [
            'Du kan bedømme ordrer, der er leveret eller afhentet. Anmeldelser med telefonnumre, links eller krænkende indhold kan blive holdt tilbage.',
          ],
        },
      ],
    },
    en: {
      title: 'Terms',
      intro: '{brand} passes orders between you and local restaurants. The restaurant is the seller of the food.',
      sections: [
        {
          id: 'seller',
          heading: 'Who you buy from',
          paragraphs: [
            "When you order, your agreement is directly with the restaurant. The restaurant's name and CVR number are on the order confirmation.",
            'If you order from several restaurants at once, you get one order per restaurant. Each restaurant makes and delivers its own order.',
          ],
        },
        {
          id: 'prices',
          heading: 'Prices and payment',
          paragraphs: [
            'All prices are in Danish kroner including VAT. The total including delivery is shown before you order.',
            'You pay the restaurant on delivery or at pickup, in cash or by card, unless you chose online payment.',
            'Restaurants pay 0% commission to {brand}.',
          ],
        },
        {
          id: 'cancellation',
          heading: 'Cancellation',
          paragraphs: [
            'You can cancel free of charge until the restaurant has accepted the order.',
            'Food for immediate consumption is exempt from the right of withdrawal.',
          ],
        },
        {
          id: 'complaints',
          heading: 'If something goes wrong',
          paragraphs: ["Contact the restaurant first: its phone number is on the order page. If you can't sort it out, contact us."],
        },
        {
          id: 'reviews',
          heading: 'Reviews',
          paragraphs: [
            'You can rate orders that were delivered or picked up. Reviews with phone numbers, links or abusive content may be held back.',
          ],
        },
      ],
    },
  },
  cookies: {
    da: {
      title: 'Cookies',
      intro: '{brand} bruger kun de cookies, der er nødvendige for, at siden virker. Vi bruger ingen statistik- eller reklame-cookies uden dit samtykke.',
      sections: [
        {
          id: 'noedvendige',
          heading: 'Nødvendige cookies',
          paragraphs: ['Disse kan ikke slås fra, fordi log-in, kurv og sikkerhed ikke virker uden dem.'],
          table: [
            ['Navn', 'Formål', 'Varighed'],
            ['rdk_access', 'Holder dig logget ind', '15 minutter'],
            ['rdk_refresh', 'Fornyer dit log-in', 'Op til 30 dage'],
            ['rdk_csrf', 'Beskytter formularer mod forfalskede forespørgsler', 'Sessionen'],
            ['rdk_cart', 'Husker kurven, når du ikke er logget ind', '7 dage'],
            ['rdk_guest', 'Husker dit bekræftede nummer ved gæstebestilling', '7 dage'],
          ],
        },
        {
          id: 'lokal',
          heading: 'Lagring i browseren',
          paragraphs: [
            'Den adresse, du vælger, og om du vil have levering eller afhentning, gemmes i din browser (localStorage), så du ikke skal indtaste den igen. Den sendes ikke til os, før du søger eller bestiller.',
          ],
        },
      ],
    },
    en: {
      title: 'Cookies',
      intro: '{brand} only uses the cookies the site needs to work. We use no statistics or advertising cookies without your consent.',
      sections: [
        {
          id: 'necessary',
          heading: 'Necessary cookies',
          paragraphs: ["These can't be switched off, because sign-in, the cart and security don't work without them."],
          table: [
            ['Name', 'Purpose', 'Duration'],
            ['rdk_access', 'Keeps you signed in', '15 minutes'],
            ['rdk_refresh', 'Renews your sign-in', 'Up to 30 days'],
            ['rdk_csrf', 'Protects forms against forged requests', 'Session'],
            ['rdk_cart', "Remembers the cart when you're not signed in", '7 days'],
            ['rdk_guest', 'Remembers your verified number for guest orders', '7 days'],
          ],
        },
        {
          id: 'local',
          heading: 'Storage in the browser',
          paragraphs: [
            "The address you choose, and whether you want delivery or pickup, is kept in your browser (localStorage) so you don't have to type it again. It isn't sent to us until you search or order.",
          ],
        },
      ],
    },
  },
  'allergens-info': {
    da: {
      title: 'Allergener',
      intro: 'Restauranterne oplyser for hver ret, om den indeholder et af de 14 allergener, som EU-reglerne kræver.',
      sections: [
        {
          id: 'hvor',
          heading: 'Hvor du finder oplysningerne',
          paragraphs: [
            'Tryk på en ret for at se, hvad den indeholder, og hvad den kan indeholde spor af. Allergenerne står også på ordrebekræftelsen.',
          ],
        },
        {
          id: 'liste',
          heading: 'De 14 allergener',
          paragraphs: [
            'Glutenholdige kornprodukter, krebsdyr, æg, fisk, jordnødder, soja, mælk (herunder laktose), nødder, selleri, sennep, sesamfrø, svovldioxid og sulfitter, lupin og bløddyr.',
          ],
        },
        {
          id: 'ansvar',
          heading: 'Har du en allergi?',
          paragraphs: [
            'Restauranten er ansvarlig for, at oplysningerne er rigtige. Har du en alvorlig allergi, så ring til restauranten, før du bestiller. Nummeret står under Info på restaurantens side.',
          ],
        },
      ],
    },
    en: {
      title: 'Allergens',
      intro: 'For every dish, restaurants declare whether it contains any of the 14 allergens required by EU rules.',
      sections: [
        {
          id: 'where',
          heading: 'Where to find the information',
          paragraphs: ['Tap a dish to see what it contains and what it may contain traces of. Allergens are also on the order confirmation.'],
        },
        {
          id: 'list',
          heading: 'The 14 allergens',
          paragraphs: [
            'Cereals containing gluten, crustaceans, eggs, fish, peanuts, soybeans, milk (including lactose), nuts, celery, mustard, sesame seeds, sulphur dioxide and sulphites, lupin and molluscs.',
          ],
        },
        {
          id: 'responsibility',
          heading: 'Do you have an allergy?',
          paragraphs: [
            "The restaurant is responsible for the information being correct. If you have a severe allergy, call the restaurant before you order. The number is under Info on the restaurant's page.",
          ],
        },
      ],
    },
  },
};

export interface FaqGroup {
  heading: string;
  items: { q: string; a: string }[];
}

export const FAQ: Record<Locale, FaqGroup[]> = {
  da: [
    {
      heading: 'Bestilling',
      items: [
        { q: 'Kan jeg bestille fra flere restauranter på én gang?', a: 'Ja. Kurven deles op pr. restaurant, og du betaler og får leveret hver ordre for sig.' },
        { q: 'Kan jeg bestille til senere?', a: 'Ja. Vælg "Planlæg" ved tidspunkt i kassen og vælg en ledig tid de næste 7 dage.' },
        { q: 'Kan jeg annullere?', a: 'Ja, gratis indtil restauranten har accepteret ordren. Brug knappen på ordresiden.' },
      ],
    },
    {
      heading: 'Betaling',
      items: [
        { q: 'Hvordan betaler jeg?', a: 'Du betaler restauranten ved levering eller afhentning, kontant eller med kort.' },
        { q: 'Hvorfor skal jeg bekræfte mit nummer?', a: 'Restauranten og buddet skal kunne ringe til dig, og det beskytter restauranterne mod falske bestillinger.' },
      ],
    },
    {
      heading: 'Levering',
      items: [
        { q: 'Hvem leverer maden?', a: 'Restaurantens egne bude. Spørgsmål om leveringen besvares derfor bedst af restauranten.' },
        { q: 'Hvorfor kan jeg ikke vælge levering?', a: 'Restauranten leverer ikke til din adresse lige nu. Vælg afhentning eller en anden adresse.' },
      ],
    },
    {
      heading: 'Konto',
      items: [
        { q: 'Hvordan sletter jeg min konto?', a: 'Under Konto → Privatliv. Du kan også hente en kopi af dine data der.' },
        { q: 'Jeg har glemt min adgangskode', a: 'Vælg "Glemt adgangskode?" ved log ind, så sender vi et link til din email.' },
      ],
    },
  ],
  en: [
    {
      heading: 'Ordering',
      items: [
        { q: 'Can I order from several restaurants at once?', a: 'Yes. The cart is split per restaurant, and each order is paid and delivered separately.' },
        { q: 'Can I order for later?', a: 'Yes. Choose "Schedule" under time at checkout and pick a free time in the next 7 days.' },
        { q: 'Can I cancel?', a: 'Yes, free of charge until the restaurant accepts the order. Use the button on the order page.' },
      ],
    },
    {
      heading: 'Payment',
      items: [
        { q: 'How do I pay?', a: 'You pay the restaurant on delivery or at pickup, in cash or by card.' },
        { q: 'Why do I need to verify my number?', a: 'The restaurant and the driver must be able to call you, and it protects restaurants from fake orders.' },
      ],
    },
    {
      heading: 'Delivery',
      items: [
        { q: 'Who delivers the food?', a: "The restaurant's own drivers, so the restaurant is best placed to answer delivery questions." },
        { q: "Why can't I choose delivery?", a: "The restaurant doesn't deliver to your address right now. Choose pickup or another address." },
      ],
    },
    {
      heading: 'Account',
      items: [
        { q: 'How do I delete my account?', a: 'Under Account → Privacy. You can also download a copy of your data there.' },
        { q: 'I forgot my password', a: 'Choose "Forgot password?" when signing in and we will email you a link.' },
      ],
    },
  ],
};
