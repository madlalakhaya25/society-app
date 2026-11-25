# Translation review (member pages)

The isiZulu, isiXhosa, Sesotho and Setswana texts were drafted by an AI and then reviewed by a second AI pass per language (one reviewer each, using web searches where it could). **Neither pass was a first-language speaker.** The reviewers fixed what they were confident was wrong; this file lists what they could not settle, so a first-language speaker can decide.

Please read the language files in `web/member/lang/` once through, starting with the privacy notice (the long sentences near the top) and the money words, and settle the questions below.

How to change a text: each line is `"English text": "translation"`. Keep every `{value}` exactly as written. `npm test --prefix tests` checks that nothing is missing and the values are kept.

## Things every language should settle

- **Sesotho spelling:** the file uses Lesotho-style spelling (`ea`, `oa`, `li-`). Government pages for South African Sesotho use `ya`, `wa`, `di-`. Which should members see?
- **Setswana:** `nomore` or `nomoro` for number (government pages use `nomoro`).
- **Numbers inside sentences** (for example "abantu abangu-{n}"): the right prefix changes with the number in isiZulu and isiXhosa. Where a sentence is wrong for some numbers, a number-first wording such as "Abantu: {n}" is safer.
- **Sentences that end before the society's name** (the privacy tick box) only read well when the name follows.
- **"Credit"** (money paid ahead): all four reviewers found the first choice could be read as a debt or loan and changed it to a wording like "money kept". A native speaker should confirm the word members actually use.

## isiZulu

I reviewed all 337 lines (~330) entries (the web search tool only gave summaries, so Zulu grammar judgements are mostly from my own knowledge). The most serious errors are 'ihlobo' (summer) used for 'next of kin' instead of 'isihlobo', 'Sizokukhokhela' (we will pay for you) used for 'we will guide you', 'Thumela umphathi' (send the admin), and 'isikweletu' (debt) used for credit. Several grammar slips: 'seliswelekile' for passed away, 'buyimisiwe/luyimisiwe', 'ayinalutho' for ifayela, 'uzokuthinta', 'uliqede', object concords for imininingwane. 'Dependant' is translated two ways. The file also needs native-speaker review of dependant/relationship words and progress messages.

Changes made after review: 41 (19 high confidence, 22 medium).

### Open questions for a native speaker

- **Dependant** — now: `Ohlinzekelwayo`; alternative: `Ondliwayo / Ohlalwa nabo`. Which word do members use for 'dependant' on a funeral policy? 'Ohlinzekelwayo' is formal; a native speaker should confirm.
- **Aunt** — now: `Anti`; alternative: `Ubabekazi (father's sister) / Umamekazi or Ugogo`. Isi-Zulu distinguishes paternal and maternal aunts. 'Anti' is a common loan. Should the form offer a specific word?
- **Uncle** — now: `Malume`; alternative: `Malume (mother's brother) vs Ubaba omdala / omncane (father's brother)`. 'Malume' is only the maternal uncle. Is it acceptable alone or should paternal uncles be added?
- **Spouse** — now: `Umlingani`; alternative: `Umfazi / Indoda (wife/husband) or 'Umlingani wekhaya'`. 'Umlingani' is partner/companion; confirm that it is understood as husband/wife.
- **Credit** — now: `Isikweletu`; alternative: `Ikhredithi`. Confirm best word for money a member has paid in advance. I could not find a source for 'ikhredithi'; 'isikweletu' is used for credit in the NCR brochure but in the sense of a loan.
- **Tip: take a screenshot of this page so you have the number.** — now: `Isiphakamiso: thatha isithombe sesikrini salelikhasi ukuze ube nenombolo.`; alternative: `Ithiphu: ... or Qaphela: ...`. 'Isiphakamiso' (suggestion) for 'Tip'. Is there a more natural label?
- **Loading…** — now: `Iyalayisha…`; alternative: `Kuyalayishwa…`. Progress messages ('Iyathumela…', 'Iyagcina…', 'Iyahlola…', 'Iyangena…') use i- with no clear subject. 'Kuyalayishwa…', 'Kuyathunyelwa…', 'Kuyagcinwa…', 'Kuyahlolwa…' may sound more natural. Which does a native speaker prefer?
- **Type the last 4 digits of your cellphone number to continue.** — now: `Faka izinombolo ezi-4 zokugcina zenombolo yakho yeselula ukuze uqhubeke.`; alternative: `izinombolo ezine zokugcina`. Digit forms 'ezi-4' (here) vs 'eziyi-10' (10-digit) vs 'ezingu-30': is the pattern consistent and correct with numerals? Using words for 4 ('ezine') might be safest.
- **Saved: {n} person added. Thank you!** — now: `Kugciniwe: umuntu o-{n} ungeziwe. Siyabonga!`; alternative: `Kugciniwe: umuntu oyedwa ungeziwe.`. The singular with {n}=1 reads 'umuntu o-1'. Is that acceptable?
- **disputed** — now: `kuphikiswana ngakho`; alternative: `kuphikiswa`. Status label for a disputed payment; 'kuphikiswana ngakho' is heavy. Confirm.
- **the society** — now: `inhlangano`; alternative: `n/a`. Placeholder-like fragments ('...kule nhlangano:' + 'the society', 'Le app isetshenziswa yi-' + 'the society') depend on the society name being printed after; if the app prints a common noun instead, 'yi-inhlangano' / 'kule nhlangano: inhlangano' will be wrong.
- **Join the society** — now: `Joyina inhlangano`; alternative: `Zibhalise enhlanganweni`. 'Joyina' is a loan from English; confirm older members understand it.
- **bereavement support society. The society’s admins look after your information.** — now: `inhlangano yosizo uma kukhona ofelwayo. Abaphathi bayo bagcina ulwazi lwakho.`; alternative: `inhlangano yomngcwabo`. Is 'inhlangano yomngcwabo' (burial society) the term members actually use?
- **Cellphone number** — now: `Inombolo yeselula`; alternative: `Inombolo yocingo lwamaselula / Inombolo yefoni`. 'iselula' is widely used but is a loan; keep?
- **What you are paying for** — now: `Okukhokhelayo`; alternative: `Okukhokhela kona`. Confirm natural form.
- **Type your BP number and your cellphone number. An admin will send a new code to your WhatsApp. This can take up to a day.** — now: `... Lokhu kungathatha usuku olulodwa.`; alternative: `Lokhu kungathatha kuze kufike usuku olulodwa.`. Best way to say 'up to a day'.

### Terms chosen

| English | Used | Note / source |
| --- | --- | --- |
| next of kin | isihlobo esiseduze | File uses 'ihlobo eliseduze' (summer!) in 5 places; corrected to isihlobo esiseduze. (https://www.sars.gov.za/wp-content/uploads/Docs/EstateDuty/Administration-of-Deceased-Estates-SARS-2022-isiZulu.pdf (search result summary says 'isihlobo esiseduze' = close relative; I did not open the PDF)) |
| secret code | ikhodi eyimfihlo | Consistent throughout. Fine. (none found) |
| cellphone number | inombolo yeselula | Consistent. (none found) |
| BP number | inombolo ye-BP | Consistent. (none found) |
| admin | umphathi / abaphathi | Consistent. Alternative 'umlawuli'. (none found) |
| registration fee | imali yokubhalisa | Consistent. (none found) |
| contribution | umnikelo / iminikelo | Consistent. (none found) |
| death certificate | isitifiketi sokufa | Standard. (none found) |
| credit | isikweletu (flagged) | Means debt/loan; suggested 'imali egciniwe'. (https://www.ncr.org.za/documents/Brochures/NCR_zulu.pdf (search result summary only)) |
| Dependant | Ohlinzekelwayo vs Ogcinwayo | INCONSISTENT; fixed. (none found) |
| passed away | ofile (Ubani ofile) vs shona (ukushona kuka-) | Mixed; unify with 'oshonile'/'ukushona'. (none found) |
| 30 days / number prefixes | ezingama-30 | Tens use ngama-. (https://www.gov.za/zu/services/services-residents/birth/bhalisa-ukuzalwa-kwengane (search summary)) |

## isiXhosa

I reviewed all 332 entries in the file. Meaning is mostly right and the tone is polite and plain, but there are real mistakes: a few meaning errors (WhatsApp button reads 'send the admin' rather than 'message the admin', 'ukukhohlisa' for 'mistake', 'usebenza' for 'active', 'enye' for 'same'), concord/typo errors (buyimisiwe, eli ilinki, wale phepha, sesele, eli-R), mis-formed locatives (osuluhlwini/usuluhlwini), and non-idiomatic date phrasing ('nge-{date}'). Placeholders with numbers ({n}) use concords that only work for some values, which needs a native speaker or a different sentence structure. Research with web search was limited: only the SARS and gov.za isiXhosa pages (death certificate) were seen; no source for banking-style terms such as 'ukungena' or 'ubungqina bentlawulo' was found, so most terminology rests on my own knowledge and should be checked by a first-language speaker.

Changes made after review: 50 (13 high confidence, 37 medium).

### Open questions for a native speaker

- **Not you?** — now: `Ayinguwe?`; alternative: `Awunguye? / Akunguwe?`. Which is the correct negative copulative for 'you' (2nd person)? 'Ayinguwe' uses a class 9 subject concord, which looks wrong. Native speaker please decide.
- **Report a death** — now: `Chaza ukusweleka`; alternative: `Azisa ngokusweleka`. 'Chaza' means to explain/declare; 'Azisa' means to notify. Which would members expect on a button?
- **Spouse** — now: `Iqabane`; alternative: `Umlingane / Umfazi nendoda (husband/wife)`. 'Iqabane' also means comrade/partner; is it acceptable for spouse in a form? Also 'Anti' and 'Malume' (aunt/uncle): malume is only a mother's brother, and 'anti' is a loan; are these acceptable or should a father's side relation be offered?
- **I have read this and I agree. I also confirm that I told the people on my family list that I gave their details to** — now: `... kulo mbutho:`; alternative: `end with 'ndizinike' and no 'lo mbutho'`. The next key ('the society') is a separate value placed after this text and translated 'umbutho'. The result reads 'kulo mbutho: umbutho'. Check how the page lays these out and fix word order so that it reads once.
- **How long:** — now: `ngoxa ulilungu, nangoko nje isicelo senkxaso okanye umthetho ukufuna. Emva koko iyacinywa.`; alternative: `ngoxa ulilungu, nangoko nje isicelo senkxaso okanye umthetho kusafuna ukuyigcina`. 'nangoko nje ... ukufuna' is a loose rendering of 'for as long as ... needs it'. Is there a more natural way?
- **What we keep:** — now: `iislip zentlawulo`; alternative: `iziqinisekiso zentlawulo`. 'iislip' is an awkward plural loanword (key: 'your name, cellphone number, ID details, your family list, payment slips...'). Is 'iisilipi' / 'iziqinisekiso' better?
- **Loading…** — now: `Iyalayisha…`; alternative: `Kuyalayishwa…`. The progress words 'Iyalayisha / Iyathumela / Iyagcina / Iyajonga / Iyafuna / Iyangena' have no clear subject. Would a native speaker prefer impersonal 'Kuyalayishwa… / Kuyathunyelwa… / Kuyagcinwa… / Kuyajongwa…' or 'Siyathumela…'?
- **{n} people** — now: `Abantu aba-{n}`; alternative: `Abantu: {n}`. isiXhosa numerals 1-5 take adjectival concords ('abantu abahlanu', 'umntu omnye'), so 'aba-{n}' and 'o-{n}' break for many values (and 'Umntu o-1' is odd). Same issue in '{n} person', '{n} contribution(s) paid in advance', '{n} contribution(s) in advance', 'Saved: {n} person/people added', 'And {n} more' and '{n} to pay'. A concord-free form (label: number) is safest. Native speaker to decide.
- **{n} contribution in advance (R{amt})** — now: `igalelo eli-{n} kwangaphambili (R{amt})`; alternative: `Amagalelo kwangaphambili: {n} (R{amt})`. Same numeral concord problem; also 'igalelo eli-1' would read oddly. Is the amount better written 'eyi-R{amt}'?
- **Saved: {n} people added. Thank you!** — now: `Kugcinwe: abantu aba-{n} abongeziweyo. Enkosi!`; alternative: `Kugcinwe. Abantu abongeziweyo: {n}. Enkosi!`. Numeral concord problem (see '{n} people'). The singular 'umntu o-{n}' has the same issue.
- **Waiting for an admin to check: {nos}.** — now: `Kulindwe ukuba umlawuli ajonge: {nos}.`; alternative: `Kulindelwe ukuba umlawuli ajonge: {nos}.`. Is 'kulindwe' the right form for 'waiting for', or should it be 'kulindelwe' / 'Silindele umlawuli ukuba ajonge'?
- **Family lists are closed** — now: `Uluhlu losapho luvaliwe`; alternative: `Izihlu zosapho zivaliwe`. English is plural ('lists'); the Xhosa uses singular. Fine since each member has one, or should it be plural?
- **© 2026 All rights reserved. This app is used by** — now: `© 2026 Onke amalungelo agciniwe. Le app isetyenziswa yi-`; alternative: `... isetyenziswa ngu-/yi- (without hyphen, like 'yiGoogle')`. The file writes 'yi-' with a hyphen here but 'yiSupabase', 'yiGoogle' without one elsewhere. Does a hyphen before a name placeholder look right?
- **Your rights:** — now: `ungacela umlawuli akubonise, alungise okanye acime ulwazi lwakho. Unokukwazi nokukhalaza kwi-Information Regulator kwi-inforegulator.org.za.`; alternative: `Unokukhalaza kwi-Information Regulator ...`. 'Unokukwazi nokukhalaza' is wordy. Also 'kwi-inforegulator.org.za' for a web address: acceptable as is?
- **admin** — now: `umlawuli (abalawuli)`; alternative: `umphathi (abaphathi)`. 'Umlawuli' also carries a sense of 'ruler/one who controls'; is 'umphathi' a friendlier word for the society's administrator?
- **Next of kin** — now: `isalamane esikufutshane`; alternative: `isalamane esisondeleyo / ihlobo elikufutshane`. Which phrase would members of a society recognise as 'next of kin'?
- **Another date** — now: `Olunye usuku`; alternative: `Omnye umhla`. The file uses 'umhla' for date everywhere else, but 'usuku' here; harmonise?

### Terms chosen

| English | Used | Note / source |
| --- | --- | --- |
| secret code | ikhowudi eyimfihlo | Used consistently. Plain and understandable; 'inombolo yemfihlo' (PIN) is an alternative. (none found) |
| sign in / sign out | ngena / phuma | 'Ngena' (enter) is consistent; 'Phuma' (leave) as sign out. Consistent, but 'ukungena' wasn't confirmed against an isiXhosa banking page. 'Sign-in page' = 'iphepha lokungena'. (none found (a Zulu Airbnb page uses 'ukungena' for log in, not isiXhosa)) |
| cellphone number | inombolo yomnxeba | Consistent; but short labels use only 'umnxeba' ('Cellphone (optional)', 'Use your cellphone and surname'). Acceptable but a little ambiguous. Also 'ifowuni' is used for 'phone'. (none found) |
| BP number | inombolo ye-BP | Consistent. (n/a) |
| next of kin | isalamane esikufutshane | Consistent. See doubts. (none found) |
| family list | uluhlu losapho | Consistent, but the locative is wrong in three rows (osuluhlwini/usuluhlwini); fixed above. (none found) |
| contribution | igalelo (amagalelo) | Consistent. (none found) |
| registration fee | intlawulo yokubhalisa | Consistent. (none found) |
| death certificate | isatifikethi sokufa | Consistent. Supported by SARS isiXhosa deceased-estates guide; the gov.za isiXhosa page uses 'isatikiketi sokusweleka', so either is accepted by official sources, but the file uses 'ukusweleka' for 'death' elsewhere (a mixed set but normal). (https://www.sars.gov.za/wp-content/uploads/Docs/EstateDuty/Administration-of-Deceased-Estates-SARS-2022-isiXhosa.pdf ; https://www.gov.za/xh/services/services-residents/end-life/isatikiketi-sokusweleka (seen in search results)) |
| proof of payment | ubungqina bentlawulo | Consistent. Understandable; no official source seen. (none found) |
| admin | umlawuli (abalawuli) | Consistent. See doubts. (none found) |
| waiting list | uluhlu lokulinda | Locative fixed to 'ukuluhlu'. (none found) |
| credit | ikhredithi | Consistent loanword. (none found) |
| account / account no. / branch code | i-akhawunti / inombolo ye-akhawunti / ikhowudi yesebe | Consistent. 'Ikhowudi' is used for both 'secret code' and 'branch code', which is fine. (none found) |
| privacy | imfihlo -> ubumfihlo (suggested) | Currently 'imfihlo' (a secret). 'Ubumfihlo' is the abstract noun. (none found) |
| paid | kuhlawulwe (and kuhlawuliwe) | Inconsistent; unified to 'kuhlawulwe'. (none found) |
| screen | iscreen / iskrini | Inconsistent between 'iscreen' and 'weskrini'; suggested 'isikrini'. (none found) |
| support | inkxaso | Consistent. (none found) |

## Sesotho

I reviewed all 332 entries. The draft is mostly readable and consistent in its core terms (khoutu ea lekunutu, lethathamo la lelapa, tefo ea ngoliso, motsamaisi), but I found real faults: 'WhatsApp an admin' translated as 'send the admin to WhatsApp', 'kolo' used for credit (risks meaning debt), a mis-structured consent sentence that ends in 'mokhatlong ona:', wrong tenses ('koaloa', 'fela', 'felletse'), 'khokelo' for connection, and 'Kena' used for both Sign in and Join. The file uses Lesotho orthography while South African gov.za Sesotho pages use ya/wa and di- plurals; I kept the file's convention (fixing tš/ts' inconsistency) and flag the choice for a human. Web research was weak: searches gave little direct confirmation, and I could not open the SARS or UFS glossaries, so most changes rest on grammar knowledge and are marked medium where I am not certain. A native speaker must still review everything.

Changes made after review: 33 (8 high confidence, 25 medium).

### Open questions for a native speaker

- **GLOBAL: orthography** — now: `(global)`; alternative: `Switch whole file to South African Sesotho orthography: ya/wa/tsa (not ea/oa), di- plurals (dintlha, ditho, dikabelo), l->d before i/u (ngodisa, ngodiso), tjhelete, tshehetso, 'mme', 'tshwaya'.`. The file uses the Lesotho spelling (ea/oa, li- plurals, 'me, ts', ngolisa). Gov.za Sesotho pages that I saw in search results (titles such as 'Kopo ya setifikeiti sa lenyalo', 'Ho ngodisa jwalo ka mohlokomedi wa maqheku', 'Dithuso tsa ditjhelete tsa Boqhwala', 'Lengolo la lefu') use the South African spelling. Members in South Africa may find the Lesotho spelling stranger, but it is understood. Which convention should the society use? I kept the file's Lesotho convention and only fixed internal inconsistencies (tš vs ts').
- **Cash to an admin** — now: `Chelete ho motsamaisi`; alternative: `Chelete e fanoeng motsamaisi`. Current elliptical; is a 'paid-by' label OK as is?
- **Privacy** — now: `Lekunutu`; alternative: `Boitsebiso / Tšireletso ea lintlha tsa botho`. 'Lekunutu' means 'secret'; it is also used for 'Secret code' so Privacy and Secret code share a word. The ECDSRAC Sesotho PAIA manual snippet I saw uses 'lekunutu' for confidentiality; the Information Regulator Sesotho manual uses 'Tshireletso ya Lesedi' for POPIA (snippet only). Is 'Lekunutu' clear as a page title for older members?
- **Next of kin · {rel}** — now: `Oa haufi · {rel}`; alternative: `Keep Oa haufi unless a native speaker prefers a clearer phrase`. 'Oa haufi' = 'one who is close' is vague. Does a first-language speaker immediately read it as 'next of kin' (the person to contact when the member dies)? Alternative: 'a short explanatory phrase
- **Aunt** — now: `Rakhali`; alternative: `Rakhali (father's sister) / Mme-moholo or Mangoane (mother's sister)`. Aunt and Uncle: 'Rakhali' is paternal aunt only and 'Malome' maternal uncle only. Paternal uncle (Ntate-moholo/Ntate'mè) and maternal aunt are missed. Offer more specific options or keep?
- **Uncle** — now: `Malome`; alternative: `Malome (mother's brother) / Rangoane or Ntate-moholo (father's brother)`. Same as Aunt.
- **Niece** — now: `Mochana`; alternative: `Mochana (but also used for Nephew)`. Both Niece and Nephew are 'Mochana'; fine for a family list or should they be distinguished (e.g. 'Mochana (ngoana oa khaitseli/abuti)')?
- **Spouse** — now: `Molekane`; alternative: `Molekane / Monna kapa Mosali`. 'Molekane' means partner/companion; is it clearly 'husband or wife'?
- **Mother-in-law** — now: `Mme oa molekane`; alternative: `Ntsoale? Mohats'abo? (kept 'Mme oa molekane')`. Descriptive 'mother of spouse' used. Is there a standard single word?
- **Pay a contribution** — now: `Patala kabelo`; alternative: `Lefa kabelo / Lefa menehelo`. Verb choice: 'patala' (Afrikaans loan) is used throughout, while 'tefo' (payment) comes from 'lefa'. Gov.za and SARS Sesotho might use 'lefa'; I could not open them. Which verb do members use? 'Kabelo' (share) for 'contribution' also needs a check vs 'menehelo'.
- **{n} person** — now: `Motho a {n}`; alternative: `Motho: {n} / Batho: {n}`. 'Motho a {n}' gives 'Motho a 1' which is odd; same for 'Saved: {n} person added' ('motho a 1 o kentsoe'). A pattern like 'Motho: 1' avoids the grammar problem.
- **Saved: {n} person added. Thank you!** — now: `Ho bolokiloe: motho a {n} o kentsoe. Kea leboha!`; alternative: `Ho bolokiloe: motho ea ngoe o kentsoe. Kea leboha!`. The {n} token with 1 cannot be grammatical in Sesotho without a different string; maybe supply singular text that does not carry the number.
- **Not accepted** — now: `Ha e amoheloa`; alternative: `Ha ea amoheloa`. Present negative 'ha e amoheloa' ('is not accepted') vs perfect negative 'ha ea amoheloa' ('was not accepted'). Which is natural for a payment status?
- **approved** — now: `e amohetsoe`; alternative: `e lumelletsoe`. 'approved' and 'received' are both 'amohetsoe' (see 'Request received'). 'e lumelletsoe' separates them; please confirm.
- **disputed** — now: `ho phehisanoa ka eona`; alternative: `e na le khang`. 'Ho phehisanoa ka eona' is awkward; 'e na le khang' (it has a dispute) is simpler, unsure.
- **Cellphone number** — now: `Nomoro ea mohala`; alternative: `Nomoro ea mohala oa letsoho / keep 'mohala'`. 'Mohala' is just 'phone/wire'. Do members say 'mohala' alone for cellphone? I assumed yes.
- **Surname** — now: `Fane`; alternative: `Fane / Lebitso la lelapa`. 'Fane' is common in Lesotho; South African speakers may say 'fane' or 'bitso la lelapa'. Please confirm which is recognised by members.
- **safely on secure servers run by Supabase in Ireland, in the European Union, where data protection laws are at least as strong as South Africa’s. The website itself is delivered by Google.** — now: `ka polokeho literefong tse sireletsehileng tse tsamaisoang ke Supabase Ireland, ka har'a European Union, moo melao ea ts'ireletso ea lintlha e matla bonyane joaloka ea Afrika Boroa. Webosaete ka boeona e tlisoa ke Google.`; alternative: `literefong -> liseveng / lisevereng`. 'Literefong' for 'servers' is an unfamiliar form; which loan word do speakers use (seva/severi)?
- **Secret code** — now: `Khoutu ea lekunutu`; alternative: `Nomoro ea lekunutu`. 'Khoutu' (loan from code) vs 'nomoro ea lekunutu' (PIN-like). I did not find a Sesotho source for PIN. Which is easier for older members?
- **Sign in** — now: `Kena`; alternative: `Kena`. Bare 'Kena' (enter) as a button is short; confirm older members read it as sign-in rather than 'come in'.
- **Reference:** — now: `Tšupiso:`; alternative: `Nomoro ea tšupiso`. 'Tšupiso' alone may read as 'indication'; for a bank reference it may need 'tšupiso ea tefo'.
- **Relationship to you** — now: `Likamano le uena`; alternative: `Kamano ea hae le uena`. 'Likamano le uena' is plural/odd; singular 'kamano' with a possessive may be better.

### Terms chosen

| English | Used | Note / source |
| --- | --- | --- |
| secret code | khoutu ea lekunutu | Consistent across file. Loan 'khoutu' + 'lekunutu'. 'Lekunutu' also used for 'Privacy' (ambiguity). (none found) |
| sign in | kena / ho kena | Consistent (Sign in, Signing in, sign-in page). But 'Kena' also used for 'Join' -> fixed. (none found) |
| sign out | tsoa | Consistent. (none found) |
| cellphone number | nomoro ea mohala | Consistent; 'mohala' alone also used. (none found) |
| BP number | nomoro ea BP | Consistent. (none found) |
| next of kin | oa haufi | Consistent but vague (doubt). (none found) |
| family list | lethathamo la lelapa | Consistent. 'lethathamo' = list. (none found) |
| contribution | kabelo (likabelo) | Consistent; 'Bereavement contribution' = kabelo ea tšehetso. (none found) |
| registration fee | tefo ea ngoliso | Consistent; once-off = 'ea hang'. (none found) |
| death certificate | setifikeiti sa lefu | Consistent. A gov.za Sesotho page titled 'Lengolo la lefu' (Home Affairs, search result) uses 'lengolo' instead of the loan 'setifikeiti'; gov.za also has 'Kopo ya setifikeiti sa lenyalo' for marriage certificate. Either is probably understood. (https://www.gov.za/st/services/services-residents/end-life/lengolo-la-lefu) |
| proof of payment | bopaki ba tefo | Consistent. (none found) |
| admin | motsamaisi (batsamaisi) | Consistent. 'Motsamaisi' = one who manages/administers. (none found) |
| waiting list | lethathamo la ho ema | Single use. (none found) |
| credit | kolo -> chelete e setseng (suggested) | Inconsistent with meaning; see change. (none found) |
| bank account / account no. / branch code | akhaonto / nomoro ea akhaonto / khoutu ea lekala | 'akhaonto ya banka' confirmed as a UFS term for bank account in a search snippet (spelled with ya); rest not verified. (https://pokello.ufs.ac.za/s/PUO/item/34092) |
| pay | patala | Consistent but loan; 'lefa' alternative (doubt). (none found) |
| support (tšehetso) | tšehetso | Mixed tš / ts' in file -> made tš. (none found) |
| reactivate | khutlisetsa -> bula ... hape | Fixed. (none found) |
| Information Regulator Sesotho term for POPIA | (not used) | Sesotho Information Regulator PAIA manual snippet uses 'Tshireletso ya Lesedi' (SA spelling), which supports tšireletso; only a search snippet. (https://inforegulator.org.za/wp-content/uploads/2025/12/PAIA-Manual-NOV-2025-Sesotho-Final-Signed.pdf) |

## Setswana

The file is generally understandable but has several serious errors. The most important are: 'Kopa' (ask) used for Copy, a Sesotho word 'ho' and a nonsensical credit explanation in the pay-ahead note, 'Romela motsamaisi' (send the admin) for WhatsApp an admin, and 'Ke bala' for 'I have read' in the consent line. The word for contribution mixes seabe, dikabelo and a non-existent plural 'diseabe', and 'Kadimo' for credit means a loan. Several concord and object-marker mistakes were fixed. Sources: only the gov.za Setswana page 'Setifikeiti sa loso' and Setswana page titles showing 'nomoro', 'kwadisa' and 'kopo' were actually seen; most other fixes rest on my own knowledge, not on a cited source, and need a first-language speaker.

Changes made after review: 59 (16 high confidence, 43 medium).

### Open questions for a native speaker

- **Brother** — now: `Kgaitsedi`; alternative: `Kgaitsadi / monnawe`. 'Kgaitsedi' is usually brother-of-a-woman and 'kgaitsadi' sister-of-a-man; the label depends on the member's sex. Is there a neutral form for a form field (e.g. 'Ngwanabo rre/mme')? Please confirm Brother/Sister labels.
- **Sister** — now: `Kgaitsadi`; alternative: `Kgaitsadi / kgaitsedi`. See Brother: which is right depends on who is filling the form.
- **Niece** — now: `Morwadi wa kgaitsedi`; alternative: `Ngwana wa kgaitsadi / ngwana wa kgaitsedi`. Is 'Morwadi wa kgaitsedi' the natural word for niece? Many speakers say 'ngwana wa kgaitsadi/kgaitsedi'. Same for Nephew.
- **Nephew** — now: `Morwa wa kgaitsedi`; alternative: `Ngwana wa kgaitsadi / ngwana wa kgaitsedi`. See Niece.
- **Aunt** — now: `Rakgadi`; alternative: `Rakgadi (father's sister) is right; consider adding Mmangwane for mother's sister`. Aunt is ambiguous: rakgadi = father's sister, mmangwane/rangwane for mother's/father's younger sisters or brothers. Does the society need these?
- **Uncle** — now: `Malome`; alternative: `Malome (mother's brother) is right; rangwane for father's brother`. Same as Aunt.
- **Spouse** — now: `Molekane`; alternative: `Mogatse / Monna wa me / Mosadi wa me`. 'Molekane' means partner/companion/friend. Is it right for spouse on a form?
- **Mother-in-law** — now: `Mme wa molekane`; alternative: `Mmatsale / Mogatsa-rre`. Is there a specific word for mother-in-law (some speakers use 'mmatsale', 'rratsale')? Current wording is understandable but descriptive.
- **Father-in-law** — now: `Rre wa molekane`; alternative: `Rratsale`. Same as mother-in-law.
- **Main member** — now: `Leloko le legolo`; alternative: `Leloko le le kwadisitsweng / Mongwe wa ntlha`. 'Leloko le legolo' (big/senior member) may sound like an elder rather than the primary account holder. Is there a better phrase?
- **Dependant** — now: `Yo o tshegediwang`; alternative: `Moikaegi`. 'Moikaegi' (one who depends) is used for dependant in some Setswana texts; 'yo o tshegediwang' (one who is supported) is understandable. Which do members use?
- **Credit** — now: `Kadimo`; alternative: `Madi a a setseng`. Is 'Madi a a setseng' (money remaining) clear enough as a credit balance for members?
- **Secret code** — now: `Khoutu ya sephiri`; alternative: `Nomoro ya sephiri`. 'Khoutu' is a loan from English 'code'. Botswana often uses 'nomoro ya sephiri' for PIN. Which would members recognise? I could not confirm either in a source.
- **Cellphone number** — now: `Nomore ya mogala`; alternative: `Nomoro ya mogala`. gov.za Setswana pages that I saw (e.g. 'Nomoro ya mogala' on health and NPA documents; 'nomoro' in gov.za/tn service titles) spell it 'nomoro', not 'nomore'. The whole file uses 'nomore'. Should it be switched globally?
- **Version {v}** — now: `Phetolelo {v}`; alternative: `Bersene {v}`. 'Phetolelo' means translation; is 'Bersene' or 'Mofuta' better for app version?
- **Reference:** — now: `Tshupo:`; alternative: `Nomoro ya tuelo / Tshupo ya tuelo`. Is 'Tshupo' (pointer/indication) understood as a payment reference? Banks may use another word.
- **disputed** — now: `go a ganetsanwa`; alternative: `e a belaelwa / e ganetswe`. 'go a ganetsanwa' is impersonal and means people are arguing; 'disputed' for a payment may be better as 'e a belaelwa'.
- **This link has expired or did not work. You can sign in with your secret code instead, or ask for a new code on the sign-in page.** — now: `Lengwalo leno le fedile kana ga le a dira. O ka tsena ka khoutu ya gago ya sephiri, kana o kope khoutu e ntšha mo tsebeng ya go tsena.`; alternative: `Link eno / Kgolagano eno`. 'Lengwalo' means letter, not web link. Which loan or word do members use for a link sent by message?
- **Family lists are closed** — now: `Mananeo a malapa a tswaletswe`; alternative: `Dilenaane / mananeo`. Is the plural of lenaane 'mananeo' or 'dilenaane'?
- **We could not match that request number and cellphone number.** — now: `Ga re a kgona go tshwanya nomore eo ya kopo le ya mogala.`; alternative: `Ga re a kgona go tshwantshanya...`. Line 295 uses 'tshwananya', line 314 'tshwanya'. Which verb is right for 'match'?
- **Once-off registration fee (was due by {d})** — now: `Tuelo ya kwadiso ya gangwe (e ne e tshwanetse go duelwa ka {d})`; alternative: `duela pele ga {d}`. 'ka {d}' can mean 'on' or 'by'. For 'pay by' / 'due by' a deadline word (pele ga / bofelo ka) may be clearer.
- **Stay signed in for 30 days** — now: `Nna o tsene malatsi a le 30`; alternative: `Nna o tsene ka malatsi a le 30`. Sounds a bit literal; is there a more natural way to say 'stay signed in for 30 days'?
- **Loading…** — now: `Go a laisiwa…`; alternative: `Go a tsenngwa…`. 'laisiwa' means loading cargo; is it understood for page loading? Maybe 'Go a tsena…'
- **Sending your proof of payment…** — now: `Go romela bosupi jwa tuelo ya gago…`; alternative: `Go a romelwa…`. Progress messages are inconsistent ('Go romela' vs 'Go a romelwa'); native speaker to unify.

### Terms chosen

| English | Used | Note / source |
| --- | --- | --- |
| secret code (PIN) | Khoutu ya sephiri | Consistent across the file. 'Khoutu' is a loan from 'code'. Alternative 'nomoro ya sephiri' not verified. (none found (searches for a Setswana PIN term found nothing; SARS Setswana material keeps 'PIN')) |
| cellphone number | Nomore ya mogala | Consistent. Spelling 'nomoro' is what I saw on gov.za Setswana pages. (https://www.gov.za/tn/services/services-organisations/driving-and-transport/kopa-tumelelo-ya-kgwebo-ya-dikoloi-le-nomoro (title seen in search results)) |
| BP number | Nomore ya BP | Consistent. (none needed) |
| death certificate | Setifikeiti sa loso | Matches the gov.za Setswana page title I saw. (https://www.gov.za/tn/services/services-residents/end-life/setifikeiti-sa-loso) |
| registration fee | Tuelo ya kwadiso | Consistent; 'kwadisa' = register is used on gov.za Setswana pages seen in search results. (https://www.gov.za/tn/services/services-residents/retirement-and-old-age/kwadisa-jaaka-motlhokomedi-wa-batsofe) |
| contribution | Seabe (singular) / dikabelo and diseabe (plural) | INCONSISTENT: three forms. Recommend kabelo/dikabelo throughout. (none found) |
| next of kin | Wa losika lo lo gaufi | Consistent but unverified. (none found) |
| family list | Lenaane la lelapa | Consistent. (none found) |
| admin | Motsamaisi / batsamaisi | Consistent. (none found) |
| proof of payment | Bosupi jwa tuelo | Consistent. (none found) |
| credit | Kadimo | Probably wrong (means loan); suggest 'madi a a setseng'. (none found) |
| copy | Kopa (wrong) | Means 'ask'; use 'kopolola'. (none found) |
| privacy | Sephiri | Clashes with 'secret'; suggest 'bosephiri'. (none found) |
| sign in / sign out | Tsena / Tswa | Consistent and understandable. (none found) |
| join | Kopanela | Suggest 'tsenela'. (none found) |
| request | Kopo | Consistent; also used by gov.za Setswana pages ('Kopo ya ...'). (https://www.gov.za/tn/services/marriage/getting-married (title seen in search results)) |
| cellphone number vs phone | Mogala / nomore ya mogala | 'Mogala' alone is used for cellphone in some labels; acceptable. (none found) |

## Comparison with Google Translate

As a third opinion, all 332 texts were run through Google Sheets' translate function and compared with ours. Google does **not** offer Setswana in that function, so Setswana was not compared. Only the English texts and the translations were sent: no member data is involved.

How to read it: where Google and our text agree closely, that is a weak sign the wording is common. Where they differ, one of them is wrong, and Google is often the one that is wrong (it mangled the `{values}` in several sentences and translated "the society" as "community"). So this list shows where to look first, not what to change.

| Language | Texts that agree closely (80% or more) | Partly | Differ a lot (under 50%) |
| --- | --- | --- | --- |
| isiZulu | 243 of 332 | 72 | 17 |
| isiXhosa | 223 of 332 | 85 | 24 |
| Sesotho | 217 of 332 | 94 | 21 |

### Words where Google chose differently (worth a native speaker's opinion)

- **Credit** (money paid ahead): isiZulu Google uses the loanword *ikhredithi*; we use *imali egciniwe*. isiXhosa Google gives *ityala* (debt), which would be wrong. Sesotho Google gives *mokitlane*.
- **Contribution:** isiXhosa Google uses *umrhumo / imirhumo*, we use *igalelo / amagalelo*. Sesotho Google uses *monehelo / menehelo*, we use *kabelo / likabelo*.
- **Sign in:** Google uses *ngena ngemvume* (isiZulu and isiXhosa); we use *ngena*.
- **Brother, sister** (Sesotho): Google *moena, ausi*; we use *abuti, khaitseli*.
- **Report a death:** isiXhosa Google *xela ukufa*; we use *chaza ukusweleka*.

### The texts that differ most, per language

These are the 25 texts with the lowest agreement (single words and fragments left out). Check these first.

#### isiZulu

| English | Google | Ours |
| --- | --- | --- |
| What you owe | Lokho okukweletayo | Okufanele ukukhokhe |
| Credit | Ikhredithi | Imali egciniwe |
| Saving… | Ilondoloza... | Iyagcina… |
| EFT / app | I-EFT / uhlelo lokusebenza | EFT / app |
| Signing in… | Ukungena ngemvume… | Iyangena… |
| Dependant | Oxhomeke kuye | Ohlinzekelwayo |
| bereavement support society. The society’s admins look after your information. | Umphakathi wokusekela abantu abashonelwe. Abaphathi bomphakathi banakekela imininingwane yakho. | inhlangano yosizo uma kukhona ofelwayo. Abaphathi bayo bagcina ulwazi lwakho. |
| Bereavement support for members | Ukusekelwa kwamalungu ngokufelwa | Usizo lwamalungu ngesikhathi sosizi |
| Unknown society. | Umphakathi ongaziwa. | Inhlangano ayaziwa. |
| My payments | Izinkokhelo zami | Ukukhokha kwami |
| Relationship… | Ubudlelwano… | Ubuhlobo… |
| Sign in | Ngena ngemvume | Ngena |
| Sign out | Phuma ngemvume | Phuma |
| Looking… | Ngibheka… | Kuyabhekwa… |
| Not accepted | Akwamukeleki | Ayamukelwanga |
| All my payments ({n}) | Zonke izinkokhelo zami ({n}) | Konke engikukhokhile ({n}) |
| Saving your family list… | Ilondoloza uhlu lwakho lomndeni… | Iyagcina uhlu lomndeni wakho… |
| Sign in to see what you have paid and what is still due. | Ngena ngemvume ukuze ubone ukuthi usukhokhile malini nokuthi yini okufanele uyikhokhe. | Ngena ukuze ubone osukhokhile nokusadingeka. |
| My family | Umkhaya wami | Umndeni wami |
| Bereavement contribution for the late {who} | Umnikelo wokushonelwa komuntu oshonile {who} | Umnikelo wosizo ngenxa yokushona kuka-{who} |
| Join the society | Joyina umphakathi | Joyina inhlangano |
| Not paid yet | Akukakhokhwa okwamanje | Ayikakhokhwa |
| Need help? WhatsApp an admin | Udinga usizo? WhatsApp nomphathi | Udinga usizo? Bhalela umphathi ku-WhatsApp |
| R{amount} for {what}. Membership: {bp}. | I-R{amount} ye-{what}. Ubulungu: {bp}. | Okukhokhelwe: {what} (R{amount}). Ubulungu: {bp}. |
| Choose from phone | Khetha kusuka ocingweni | Khetha efonini |

#### isiXhosa

| English | Google | Ours |
| --- | --- | --- |
| Cellphone (optional) | Iselfowuni (ukhetho) | Umnxeba (akunyanzelekanga) |
| Sister | Usisi | Udade |
| Credit | Ityala | Ikhredithi |
| Looking… | Ujonge… | Iyafuna… |
| What you owe | Oko ukutyalayo | Into ekufuneka uyihlawule |
| EFT / app | I-EFT / usetyenziso | EFT / app |
| Signing in… | Ukungena ngemvume… | Iyangena… |
| Copy the reference | Khuphela ireferensi | Kopa isalathiso |
| R{amount} contribution for the late {who}. | Umrhumo we-R{amount} womfi {who}. | Igalelo eliyi-R{amount} ngenxa yokusweleka kuka-{who}. |
| Welcome back, | Siyakwamkela emva, | Wamkelekile kwakhona, |
| Fees and contributions | Imirhumo kunye neminikelo | Iintlawulo namagalelo |
| Need help? WhatsApp an admin | Ngaba ufuna uncedo? WhatsApp kunye nomlawuli | Ufuna uncedo? Thumelela umlawuli umyalezo kwi-WhatsApp |
| Contributions | Iminikelo | Amagalelo |
| Report a death | Xela ukufa | Chaza ukusweleka |
| Just the number is fine, e.g. 123 | Inani lilungile, umz. 123 | Inombolo kuphela iyanela, umz. 123 |
| Bereavement support for members | Inkxaso yokufelwa kwamalungu | Inkxaso yamalungu ngexesha lokuphulukana |
| Copy {what} | Kopisha {yintoni} | Kopa {what} |
| Another date | Omnye umhla | Olunye usuku |
| Unknown society. | Uluntu olungaziwayo. | Umbutho awaziwa. |
| Father-in-law | Utatazala | Uyisezala |
| R{amount} registration fee. Due {date}. | Umrhumo wokubhalisa we-R{amount}. Umhla wokugqibela. | Intlawulo yokubhalisa eyi-R{amount}. Kufuneka ihlawulwe ngomhla we-{date}. |
| Bereavement contribution for the late {who} | Igalelo lokufelwa komfi {who} | Igalelo lenkxaso ngenxa yokusweleka kuka-{who} |
| To be fully active: {things}. | Ukuba matasa ngokupheleleyo: {izinto}. | Ukuze ubulungu bakho busebenze ngokupheleleyo: {things}. |
| Thank you. If these details match a member, an admin will send a new secret code | Enkosi. Ukuba ezi nkcukacha zihambelana nelungu, umlawuli uza kuthumela ikhowudi entsha eyimfihlo kwiWhatsApp. Ukuba ino | Enkosi. Ukuba ezi nkcukacha ziyahambelana nelungu, umlawuli uza kuthumela ikhowudi entsha eyimfihlo kwi-WhatsApp. Ukuba  |
| Not you? | Hayi wena? | Ayinguwe? |

#### Sesotho

| English | Google | Ours |
| --- | --- | --- |
| Credit | Mokitlane | Chelete e setseng |
| Brother | Moena | Abuti |
| Loading… | Ho ntse ho kenngoa… | Ema hanyane… |
| Version {v} | Phetolelo {v} | Mofuta {v} |
| Contributions | Menehelo | Likabelo |
| Bereavement contribution for the late {who} | Monehelo oa mofu bakeng sa mofu {who} | Kabelo ea tšehetso ka lebaka la lefu la {who} |
| How long: | Bolelele bo bokae: | Ka nako e kae: |
| With the death certificate | Ka lengolo la lefu | Le setifikeiti sa lefu |
| Pay a contribution | Lefa monehelo | Patala kabelo |
| Sister | Ausi | Khaitseli |
| Cellphone (optional) | Selefounu (ha ho hlokahale) | Mohala (ha ho qobelloe) |
| Mother-in-law | M'e matsale | Mme oa molekane |
| How the app is used: | Mokhoa oo sesebelisoa se sebelisoang ka oona: | Hore app e sebelisoa joang: |
| EFT / app | EFT / sesebelisoa | EFT / app |
| Nephew | Motsoal'ae | Mochana |
| Niece | Motsoal'ae | Mochana |
| What you owe | Seo u se kolotang | Seo u lokelang ho se patala |
| Unknown society. | Sechaba se sa tsejoeng. | Mokhatlo ha o tsejoe. |
| Pay ahead for later contributions | Lefa esale pele bakeng sa menehelo ea morao | Patala esale pele likabelo tse tlang |
| {name} (request {no}) | {lebitso} (kopo {ntlha}) | {name} (kopo {no}) |
| Where it is kept: | Moo e bolokoang teng: | E bolokiloe hokae: |
| You can pay at most {n} contributions in advance, counting any credit you alread | O ka lefa bonyane menehelo ya {n} esale pele, ho balwa mokitlane ofe kapa ofe oo o seng o ntse o na le wona. | U ka patala ho fihlela ho likabelo tse {n} esale pele, ho kenyeletsoa chelete e setseng eo u nang le eona. |
| My credit (R{amount}) | Mokitlane oa ka (R{amount}) | Chelete ea ka e setseng (R{amount}) |
| To be fully active: {things}. | Ho ba mafolofolo ka botlalo: {lintho}. | Hore bosetho ba hao bo sebetse ka botlalo: {things}. |
| Need help? WhatsApp an admin | Na u hloka thuso? WhatsApp le motsamaisi | U hloka thuso? Romella motsamaisi molaetsa ka WhatsApp |
