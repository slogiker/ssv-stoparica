# Zvok ob začetku premora

V nastavitvah stoparice odprite **Sound Lab**. **A** predvaja aktivni zvok, **B** pa spremembe iz urejevalnika. Obe valovni obliki imata skupno časovno os. **Shrani na tej napravi** nastavi zvok v trenutnem brskalniku. V razdelku **Upravljanje zvoka** lahko uvozite ali izvozite datoteko z nastavitvami.

Izvirni pisk uporablja pravokotni ton 880 Hz in žagasti ton 1320 Hz in traja 700 ms. Nastavite lahko tudi frekvenco, ovojnico, ponovitve in učinke. Stoparica zaključi pisk ob izteku premora, nato predvaja štartni posnetek GZS. Pri premoru 0 s predvaja neposredno štartni posnetek.

Administratorji lahko objavijo skupni zvok ali naložijo starejšo različico. API je dostopen prek `/api/pause-cues/begin`. Zgodovina začetnega zvoka ostane v tabeli `pause_cue_versions`.
