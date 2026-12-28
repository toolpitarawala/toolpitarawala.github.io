# NOIR

Private messaging app — sirf 10 log, invite code se hi judna, pehli screen par PIN,
message band taale mein (E2EE: X25519 + HKDF-SHA256 + AES-256-GCM, @noble library).

## Haal (28 Dec 2026)
- Pehla roop (MVP): PIN taala (galat PIN par taala hilta hai), malik circle banata hai,
  invite code banta hai (sirf malik), 10 ki seema, band-taala chat (demo dost ke saath).
- Server mode abhi band hai: Supabase project judte hi asal 10 log judenge.
  Backend taiyaar hai: `supabase/schema.sql` (10 ki seema server trigger se pakki,
  invite sirf owner, server par sirf ciphertext).
- APK GitHub Actions se banta hai (`.github/workflows/build-apk.yml`), EAS bina.
  Har build ka APK repo ke Releases mein milta hai.

## Jaanch
`npm test` — PIN sahi/galat, invite code, 10 ki seema, E2EE (dost padhe, bahar wala na padhe).

## Server jodna (boss ka ek step)
1. supabase.com par muft project banao (login boss khud karega).
2. SQL editor mein `supabase/schema.sql` chalao.
3. Project URL + anon key `.env` mein daalo (`.env.example` dekho) — anon key public hoti hai,
   asal suraksha RLS niyam se hai. Service-role key kabhi app/code mein mat daalo.
