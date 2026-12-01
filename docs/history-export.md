# Izvoz zgodovine

Izvoz uporablja trenutno filtrirane in razvrščene rezultate, ne le označenih vrstic. CSV je UTF-8 z BOM; Excel je pravi XLSX, s številskimi sekundami in datumom/uro kot Excelovo datumsko vrednostjo. Datum iz `datumIso` je prikazan v UTC (brez prilagoditve časovnemu pasu). CSV vsebuje ISO 8601 UTC. Besedila v CSV, ki bi lahko bila formule, so varno predponjena z apostrofom.

## Google Preglednice

Brez konfiguracije gumb odpre novo Google Preglednico in poskusi kopirati filtrirane vrstice v odložišče. V novi preglednici prilepite v A1. Če brskalnik prepreči kopiranje, ročno kopirajte označeno besedilo v prikazanem polju. Če je pojavno okno blokirano, uporabite prikazano povezavo.

Za samodejno ustvarjanje nastavite `content` meta oznake `google-client-id` v `frontend/history.html` na ID spletnega odjemalca OAuth. V Google Cloud omogočite Google Sheets API, konfigurirajte OAuth consent screen in odobrene JavaScript origins za dejanski izvor spletne strani. V brskalnik ne dodajajte odjemalčeve skrivnosti. Google Identity Services se naloži s strežnika Google; če ni na voljo, se uporabi ročni način. Po uporabnikovem kliku sledi Googlovo dovoljenje za obseg `drive.file`. Nato aplikacija ustvari preglednico in vanjo vpiše podatke kot RAW (besedilo ni formula) ter jo odpre. Če vpis ne uspe po ustvarjanju, se odpre prazna preglednica in prikaže opozorilo. Ta postopek zahteva internet in Google račun.

Uradna dokumentacija: https://developers.google.com/identity/oauth2/web/reference/js-reference, https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/create, https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets.values/batchUpdate.

Preverjanje: `node tests/history-export.test.js`; ustvari `/tmp/ssv-test.xlsx` in `/tmp/ssv-test.csv`, ki ju je mogoče preveriti z `openpyxl` in Pythonovim `csv`. Google klici v testu so izolirani nadomestki; test ne piše v Google račun.
