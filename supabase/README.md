# Raspored trenera

U Supabase Dashboardu otvorite **SQL Editor** za projekt koji koristi Gym Manager. U novi upit zalijepite cijeli sadržaj datoteke [202611180001_trainer_shifts.sql](migrations/202611180001_trainer_shifts.sql) i pokrenite ga. Migracija pretpostavlja postojeću tablicu `public.trainer_profiles` s UUID stupcem `id` koji odgovara ID-u prijavljenog korisnika i ulogama `admin` i `trainer`.

Nakon izvršenja otvorite **Raspored trenera** u aplikaciji. Domagoj može dodavati, uređivati, brisati i kopirati smjene. Filip i Luka mogu pregledavati tjedne i sate. Početak i završetak smjene unose se za isti datum. Početak jedne smjene smije biti jednak završetku prethodne.

Za provjeru RLS-a koristite postojeće korisničke račune. Uređivanje kroz SQL Editor koristi administratorsku ulogu baze i ne provjerava ovlasti korisnika aplikacije.

Za ponavljajući raspored trenera nakon prethodnih migracija primijenite [014 za tjedne smjene i petak u rotaciji](migrations/202611180014_recurring_trainer_shifts.sql). Ako baza može jednoznačno prepoznati Domagoja, Filipa i Luku po imenima aktivnih profila, raspored počinje u tjednu primjene. Domagoj može odabrati početni petak i profile u **Raspored trenera → Tjedni raspored i rotacija**. Uređivanje ili uklanjanje generirane smjene vrijedi za taj datum. Kalendar treninga i raspored trenera koriste isti izračun smjena.

# Kalendar treninga

Nakon migracije rasporeda trenera u Supabase **SQL Editoru** izvršite cijeli sadržaj datoteke [202611180002_training_calendar.sql](migrations/202611180002_training_calendar.sql).

Pri prikazu tjedna aplikacija za svaki aktivni grupni predložak izračuna datum prema danu u tjednu. Par `template_id` i `session_date` identificira grupni termin. Čitanje kalendara ne upisuje podatke. Uređivanje termina, ručna dodjela trenera ili otkazivanje spremaju konkretan zapis u `training_sessions`. Taj zapis ima prednost pred predloškom i čuva podatke za taj datum. Individualni termin uvijek je zaseban zapis. Promjene predloška utječu na sve prikazane tjedne u kojima termin još nema spremljen zapis.

Ako nema ručne dodjele, kalendar predlaže trenera kada točno jedan pokriva cijeli termin aktualnim smjenama. Prijedlog ostaje dinamičan, a ručna dodjela ostaje spremljena i nakon promjene smjene. Individualni termin s odabranim članom prikazuje 1/1.

Za mješovite grupne treninge zatim izvršite [202611180003_mixed_group_training.sql](migrations/202611180003_mixed_group_training.sql). Ako je početna migracija kalendara već izvršena, dovoljna je ova nova migracija.

Za odabir člana u individualnom terminu izvršite [202611180004_individual_training_member.sql](migrations/202611180004_individual_training_member.sql). Postojeći termini bez člana mogu se dopuniti uređivanjem u kalendaru.

Za dodavanje članova na grupni termin izvršite [202611180005_group_training_members.sql](migrations/202611180005_group_training_members.sql). Prvo dodavanje sprema konkretan termin i njegovo članstvo u istoj transakciji. Član se može dodati jednom po terminu, a kapacitet se smije prekoračiti.

Za evidenciju spola i filtriranje grupa izvršite redom [202611180006_male_group_eligibility.sql](migrations/202611180006_male_group_eligibility.sql) i [202611180007_female_group_eligibility.sql](migrations/202611180007_female_group_eligibility.sql). U rubrici **Klijenti** pri dodavanju ili uređivanju odaberite **Muško** ili **Žensko**. Filtar **Nije evidentiran** prikazuje postojeće klijente kojima taj podatak još nedostaje. Muška i ženska grupa nude aktivne klijente odgovarajućeg spola, a mješovita grupa sve aktivne klijente. Za prethodno unesene izmišljene klijente pokrenite [imaginary_client_genders.sql](seeds/imaginary_client_genders.sql).

## Stalni raspored Fit Studio DV

Nakon migracija do 010 primijenite [011 za valjanost predložaka i ovlasti](migrations/202611180011_fixed_training_schedule.sql), zatim [012 za unos stalnog rasporeda](migrations/202611180012_seed_fixed_training_schedule.sql). Unos počinje od ponedjeljka u tjednu primjene. Dodaje 52 predloška kad nema sukoba, a istovjetne postojeće predloške ponovno koristi zajedno s njihovim trajanjem i kapacitetom. Novi termini traju 60 minuta, uz kapacitet 6 za grupe i 1 za individualne termine.

Ako SQL Editor prijavi preklapanje sa stalnim rasporedom, usporedite postojeći predložak sa stvarnim rasporedom. U **Stalni tjedni termini** ispravite vrstu ili vrijeme postojećeg predloška od dogovorenog datuma, ili ga uklonite iz stalnog rasporeda i dodajte ispravan termin. Ponovno pokretanje unosa ne dodaje duplikate.

Izmjena predloška vrijedi od odabranog datuma. Već spremljen konkretan termin zadržava podatke i rezervacije za svoj datum. Otkazivanje samo jednog termina sprema otkazivanje za taj datum. Uklanjanje iz stalnog rasporeda prekida ponavljanje od odabranog datuma, a buduće rezervacije zahtijevaju dodatnu potvrdu. Njihovi zapisi ostaju povezani s otkazanim terminima u bazi.

Za stalne članove termina primijenite [013 za tjedne upise](migrations/202611180013_weekly_training_members.sql). Administrator može u detaljima stalnog termina odabrati **Upiši svaki tjedan** za prijavljenog člana ili uključiti tu opciju prije odabira novog člana. Prijave se automatski pripremaju za otvoreni tjedan, od odabranog datuma nadalje. Obično **Ukloni** preskače jedan datum. **Tjedni upisi → Prekini nakon ovog termina** uklanja buduće automatske prijave i čuva ručne rezervacije i evidentirane izostanke.

## Članarine i gotovina

Primijenite [017 za članarine i gotovinski obračun](migrations/202611180017_membership_cash_billing.sql). Migracija unosi početni cjenik od 1. svibnja 2026. Administrator dodjeljuje članarine i verzije cijena s datumom početka primjene. Potvrđeni mjesečni obračun sprema fiksni iznos prema stanju zadnjeg dana mjeseca. Obračun možete potvrditi tog dana ili kasnije.

Gotovinska uplata vezana je uz klijenta i mjesec i može se evidentirati prije ili nakon potvrde obračuna. Storno sprema razlog i osobu koja ga je evidentirala. Naplata po dolasku čeka potvrđene naplative dolaske, a cijene za par i troje imaju postavku po osobi ili po grupi. Klijente povezane s financijskim zapisima možete deaktivirati u aplikaciji kako bi povijest ostala dostupna.

## Portal za klijente

Primijenite [023 za račune i rezervacije klijenata](migrations/202611180023_member_portal.sql) nakon prethodnih migracija. U poslužiteljske varijable postavite `SUPABASE_SECRET_KEY` ili postojeći `SUPABASE_SERVICE_ROLE_KEY` za isti Supabase projekt. Ključ ide u poslužiteljsku konfiguraciju, primjerice `.env.local` u razvoju, bez prefiksa `NEXT_PUBLIC_`.

Administrator nakon spremanja klijenta otvara **Račun za portal** i izrađuje pristupne podatke. Nakon [migracije 029](migrations/202611180029_client_portal_usernames.sql) aplikacija automatski generira korisničko ime iz imena i prezimena te lozinku, a administrator ih osobno predaje klijentu. Postojeći računi s e-mailom mogu se i dalje prijaviti e-mailom. Promjena lozinke za povezani račun blokirana je u bazi prema [migraciji 026](migrations/202611180026_lock_portal_passwords.sql). Mjesečni paketi imaju tjedne limite grupnih rezervacija, a pojedinačni i Drop-in paket imaju pristup odgovarajućim terminima. Za par i troje trenutačno nema zasebnih vrsta termina za samostalnu rezervaciju.

## Testni listopad 2026.

Na testnom projektu u SQL Editoru pokrenite [unos 100 klijenata i listopadskih podataka](seeds/100_clients_october_2026_demo.sql). U izvještaju će se prikazati `administrator_uuid`. Zatim iz korijena repozitorija s konfiguriranim ključem testnog projekta pokrenite:

```bash
node --env-file=.env.local scripts/provision-october-demo-accounts.cjs UUID_ADMINISTRATORA
```

Skripta za prijavu preskače postojeće račune i ispisuje put do privatnog CSV-a s pristupnim podacima za novostvorene račune. Podaci imaju testne e-mail adrese s domenom `example.com`.

Za automatske tjedne prijave testnih stalnih članova pokrenite [dodjelu stalnih termina](seeds/assign_demo_regular_clients.sql). Skripta koristi aktivne grupne predloške i tjedne limite članarina.
