# Gym Manager

Web aplikacija za vođenje teretane raspored treninga, klijenti, članarine, smjene trenera i portal za članove.

Live Demo: [https://gym-manager-taupe.vercel.app](https://www.stipezubcic.from.hr/login)

Credentials: `xyz@yahoo.com` / `lozinka`

## Tehnologije

- Next.js 16 (App Router), React 19
- TypeScript
- Tailwind CSS 4
- Supabase (Auth, Postgres, RLS)

## Funkcionalnosti

- `/` - nadzorna ploča (današnji termini, dolasci i smjene)
- `/kalendar` - tjedni raspored, stalni predlošci, pojedinačni treninzi, prijave i dolasci
- `/klijenti` - popis članova, stalne grupe i izrada računa za portal
- `/clanarine` - cjenici, mjesečni obračun i gotovinske uplate
- `/nedolasci` - pregled evidentiranih izostanaka
- `/raspored-trenera` - tjedne smjene trenera i rotacija petkom
- `/postavke` - postavke cijena i paketa
- `/portal` - klijentski portal za prijavu i otkazivanje termina

## Struktura projekta

- `app/` - rute, Server Actions, komponente i pomoćna logika po modulima
- `proxy.ts` - provjera sesije i zaštita ruta
- `utils/supabase/` - klijentski i serverski Supabase wrapperi
- `supabase/` - SQL migracije (`migrations/`), testni podaci (`seeds/`) i skripte za čišćenje (`maintenance/`)

## Pokretanje lokalno

1. Instalacija paketa:

```bash
npm install
```

2. Kreiraj `.env.local` u korijenu projekta i dodaj Supabase ključeve:

```env
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=...
SUPABASE_SECRET_KEY=...
PORTAL_PASSWORD_ENCRYPTION_KEY=...
```

(`SUPABASE_SECRET_KEY` ili `SUPABASE_SERVICE_ROLE_KEY` koristi se isključivo na serveru za izradu korisničkih računa klijentskog portala.)

3. Baza podataka:

SQL migracije iz `supabase/migrations/` pokreću se redom u Supabase SQL Editoru. Detaljniji opis redoslijeda migracija i testnih podataka nalazi se u `supabase/README.md`.

4. Pokretanje dev servera:

```bash
npm run dev
```

Aplikacija će biti dostupna na `http://localhost:3000`.

## Skripte

- `npm run dev` - lokalni razvoj
- `npm run build` - produkcijski build
- `npm run start` - pokretanje produkcijskog builda
- `npm run lint` - ESLint provjera
