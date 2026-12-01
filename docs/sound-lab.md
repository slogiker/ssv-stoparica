# Piska premora

`/sound-lab.html` ureja dva neodvisna sintetična piska: ob začetku in ob koncu premora po pripravi orodja. Izvirni štartni posnetek in njegovo predvajanje se ne spreminjata. Pri premoru 0 s ni nobenega od teh dveh piskov.

Oba piska imata privzeto izvirni ton iz `7a54cc4`: pravokotni 880 Hz in žagasti 1320 Hz, 700 ms. Gumb **Izvirni pisk** ga vedno predvaja nespremenjenega, ne glede na odprte nastavitve.

V laboratoriju izberite pisk in primerjajte shranjeno različico (A) s svojimi nastavitvami (B). Nastavljivi so osnovna frekvenca, obliki obeh tonov, razmerje frekvenc, mešanica, trajanje, naraščanje, izzvenevanje in glasnost. Predogled in gumb za privzete vrednosti ne pišeta na strežnik. Za objavo ali obnovitev stare različice mora prijavljeni administrator potrditi OK. Shranjeni pisk se uporabi pri naslednjem merjenju po osvežitvi nastavitev, ne med tekočim odštevanjem. Ko se premor izteče, se končni pisk predvaja pred nespremenjenim štartnim posnetkom, da se zvoka ne prekrivata.

API `/api/pause-cues/begin` in `/api/pause-cues/end` izpostavlja potrjene vrednosti. Objavo varuje obstoječa vloga administratorja, konflikt različic vrne 409, zgodovina pa ostane v namenski tabeli `pause_cue_versions`. Pred objavo na produkciji izdelajte varnostno kopijo in preverite zvok na dejanski napravi oziroma zvočniku. Fizične glasnosti ne sklepajte iz brskalniških testov.
