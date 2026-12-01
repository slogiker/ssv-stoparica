# Prihodnji posnetki odštevanja

Posnetkov še ni; trenutno odštevanje 5–1 uporablja obstoječi govorni sintetizator. Uradna startna posnetka v `sounds.js` ostaneta nespremenjena.

Integracijska točka je `speakPrepSeconds(s)` v `frontend/js/timer.js`. Ko bodo na voljo pravi posnetki, jih hranite ločeno od startnega signala, na primer `frontend/audio/countdown/1.mp3` do `5.mp3`, in dodajte ekspliciten manifest `sekunda → URL`. Uporabite isti nivo glasnosti kot pri govoru, spoštujte nastavitev glasovnega odštevanja, ustavite predvajanje ob preklicu ter ob manjkajoči datoteki ali napaki predvajanja uporabite sedanji govorni sintetizator. Ne spreminjajte trenutka začetka meritve. Preverite tudi dovoljenja za predvajanje na mobilnih brskalnikih. Datotek ali manifesta do prejema posnetkov ne ustvarjamo.
