/* DBA's kategorier (hovedkategori > underkategori > produktkategori) for de faste varer i item-names.js.
   Navnene er hentet fra dba.dk 14.12.2026 og skal stå præcis som i DBA's lister.
   Tøj og sko stopper ved det, et foto kan vise; dame/herre vælger sælgeren selv. */
(function (root) {
  'use strict';

  const ROWS = `
Møbler og indretning > Køkkenudstyr og service > Køkkenknive og bestik: knivblok, køkkenkniv, bestik, kniv
Møbler og indretning > Køkkenudstyr og service > Køkkenredskaber: gryde, stegepande, bradepande, skærebræt, køkkenvægt
Møbler og indretning > Køkkenudstyr og service > Kopper og krus: krus, kop med underkop, kop
Møbler og indretning > Køkkenudstyr og service > Spisestel og tallerkener: tallerken, skål
Møbler og indretning > Køkkenudstyr og service > Drikkeglas: vinglas, drikkeglas, glas
Møbler og indretning > Køkkenudstyr og service > Serveringsfade: fad
Møbler og indretning > Køkkenudstyr og service > Opbevaringsbeholdere: opbevaringsbøtte
Møbler og indretning > Køkkenudstyr og service > Andet køkkenudstyr: tekande, termokande, kande, drikkedunk
Møbler og indretning > Borde og stole > Kontorstole: kontorstol
Møbler og indretning > Borde og stole > Skriveborde: skrivebord
Møbler og indretning > Borde og stole > Sofaborde: sofabord
Møbler og indretning > Borde og stole > Spiseborde: spisebord
Møbler og indretning > Borde og stole > Stole og taburetter: stol, spisebordsstol, gyngestol, barstol, skammel
Møbler og indretning > Borde og stole > Andre borde og stole: bænk, bord
Møbler og indretning > Sofaer og lænestole > Lænestole: lænestol
Møbler og indretning > Sofaer og lænestole > Sofaer: sofa
Møbler og indretning > Senge og madrasser > Senge: seng
Møbler og indretning > Senge og madrasser > Madrasser: madras
Møbler og indretning > Hylder og kommoder > Sengeborde: sengebord
Møbler og indretning > Hylder og kommoder > Kommoder: kommode
Møbler og indretning > Hylder og kommoder > Skænke: skænk
Møbler og indretning > Hylder og kommoder > TV- og mediemøbler: tv-bord
Møbler og indretning > Hylder og kommoder > Hylder: hylde
Møbler og indretning > Skabe og reoler > Reoler: reol
Møbler og indretning > Skabe og reoler > Garderobeskabe: garderobeskab
Møbler og indretning > Skabe og reoler > Vitrineskabe og skabe: vitrineskab
Møbler og indretning > Andre møbler og indretning: knagerække, opbevaringskasse, kurv
Møbler og indretning > Lamper > Bordlamper: bordlampe
Møbler og indretning > Lamper > Standerlamper: gulvlampe
Møbler og indretning > Lamper > Loftlamper: pendel
Møbler og indretning > Lamper > Væglamper: væglampe
Møbler og indretning > Lamper > Andet belysning: lampe
Møbler og indretning > Dekoration og pyntegenstande > Vaser og krukker: vase, urtepotte
Møbler og indretning > Dekoration og pyntegenstande > Lysestager: lysestage
Møbler og indretning > Dekoration og pyntegenstande > Spejle: spejl
Møbler og indretning > Dekoration og pyntegenstande > Billeder og rammer: maleri, plakat, billedramme
Møbler og indretning > Dekoration og pyntegenstande > Andet pynt: vægur, vækkeur, figur, ur
Møbler og indretning > Tæpper og tekstiler > Tæpper: gulvtæppe, plaid
Møbler og indretning > Tæpper og tekstiler > Puder: pude
Møbler og indretning > Tæpper og tekstiler > Gardiner: gardin
Elektronik og hvidevarer > Husholdningsapparater > Kaffemaskiner: kaffemaskine, espressomaskine
Elektronik og hvidevarer > Husholdningsapparater > Elkedler: elkedel
Elektronik og hvidevarer > Husholdningsapparater > Brødristere: brødrister
Elektronik og hvidevarer > Husholdningsapparater > Blendere: blender
Elektronik og hvidevarer > Husholdningsapparater > Køkkenmaskiner og foodprocessorer: røremaskine
Elektronik og hvidevarer > Husholdningsapparater > Støvsugere: støvsuger, robotstøvsuger
Elektronik og hvidevarer > Husholdningsapparater > Strygejern: strygejern
Elektronik og hvidevarer > Husholdningsapparater > Andre husholdningsapparater: airfryer, ventilator
Elektronik og hvidevarer > Hvidevarer > Mikrobølgeovne: mikrobølgeovn
Elektronik og hvidevarer > Hvidevarer > Køleskabe: køleskab
Elektronik og hvidevarer > Hvidevarer > Vaskemaskiner: vaskemaskine
Elektronik og hvidevarer > Telefoner og telefontilbehør > Mobiltelefoner: mobiltelefon
Elektronik og hvidevarer > Computere > Tablets: tablet
Elektronik og hvidevarer > Computere > Bærbare computere og laptops: bærbar computer
Elektronik og hvidevarer > Computere > Stationære computere: stationær computer
Elektronik og hvidevarer > Computere > Skærme: computerskærm
Elektronik og hvidevarer > Computere > Computertilbehør: tastatur, computermus, printer
Elektronik og hvidevarer > Computere > Netværk: router, netværksswitch
Elektronik og hvidevarer > Computere > Computerdele: RAM-modul, grafikkort, processor, bundkort
Elektronik og hvidevarer > Computere > Harddiske og lagring: harddisk, ekstern harddisk, SSD, ekstern SSD
Elektronik og hvidevarer > Telefoner og telefontilbehør > Tilbehør til mobiltelefoner: powerbank
Elektronik og hvidevarer > Lyd og billede > TV: fjernsyn
Elektronik og hvidevarer > Lyd og billede > Høretelefoner: hovedtelefoner, øretelefoner
Elektronik og hvidevarer > Lyd og billede > Højttalere: højttaler
Elektronik og hvidevarer > Lyd og billede > Forstærkere og receivere: forstærker
Elektronik og hvidevarer > Lyd og billede > Radioer: radio
Elektronik og hvidevarer > Lyd og billede > Stereoanlæg: pladespiller
Elektronik og hvidevarer > Lyd og billede > Kabler og tilbehør: fjernbetjening
Elektronik og hvidevarer > Foto og video > Objektiver: kameraobjektiv
Elektronik og hvidevarer > Foto og video > Videokameraer: videokamera
Elektronik og hvidevarer > Foto og video: kamera
Elektronik og hvidevarer > Videospil og konsoller > Spillekonsoller: spillekonsol
Elektronik og hvidevarer > Videospil og konsoller > Gaming-udstyr: spilcontroller
Elektronik og hvidevarer > Videospil og konsoller > Spil: videospil
Elektronik og hvidevarer > Personlig pleje: hårtørrer
Elektronik og hvidevarer > Andet elektronik: oplader, strømforsyning, ledning
Have og renovering > Værktøj: boremaskine, værktøjssæt, skruetrækkersæt, bitsæt, skruetrækker, hammer, sav, rundsav, stiksav, vinkelsliber, skruenøgle, tang, værktøjskasse, stige, økse, sækkevogn
Have og renovering > Have og gårdhave > Plæneklippere: plæneklipper
Have og renovering > Have og gårdhave > Havemøbler: havestol, havebord
Have og renovering > Have og gårdhave > Markiser og parasoller: parasol
Have og renovering > Have og gårdhave > Grill: grill
Have og renovering > Have og gårdhave > Planter og tilbehør: potteplante
Have og renovering > Have og gårdhave > Haveredskaber: hækkeklipper, skovl, trillebør, vandkande, haveslange
Have og renovering > Have og gårdhave > Andet haveudstyr: højtryksrenser
Mode og skønhed > Accessories > Bælter: bælte
Mode og skønhed > Accessories > Slips og butterfly: slips
Mode og skønhed > Accessories > Andre accessories: paraply
Mode og skønhed > Briller og solbriller > Solbriller: solbriller
Mode og skønhed > Briller og solbriller > Briller: briller
Mode og skønhed > Tasker og punge > Håndtasker: håndtaske
Mode og skønhed > Tasker og punge > Rygsække: rygsæk
Mode og skønhed > Tasker og punge > Kufferter: kuffert
Mode og skønhed > Tasker og punge > Punge og kortholdere: pung
Mode og skønhed > Tasker og punge > Andre tasker: taske
Mode og skønhed > Sko og støvler: sneakers, støvler, sandaler, gummistøvler, hjemmesko, sko
Mode og skønhed > Sko og støvler > Damesko: højhælede sko
Mode og skønhed > Sko og støvler > Herresko: herresko
Mode og skønhed > Smykker og smykkeopbevaring > Ringe: ring
Mode og skønhed > Smykker og smykkeopbevaring > Halskæder: halskæde
Mode og skønhed > Smykker og smykkeopbevaring > Armbånd: armbånd
Mode og skønhed > Smykker og smykkeopbevaring > Øreringe: øreringe
Mode og skønhed > Ure: armbåndsur
Forældre og børn > Legetøj > Bamser, dukker og figurer: bamse, dukke, dukkehus
Forældre og børn > Legetøj > Biler og baner: legetøjsbil, togbane
Forældre og børn > Legetøj > LEGO og DUPLO: LEGO-klodser
Forældre og børn > Legetøj > Andet legetøj: gyngehest
Forældre og børn > Barne- og klapvogne > Barnevogne: barnevogn
Forældre og børn > Børnesæder > Autostole: autostol
Forældre og børn > Børnemøbler > Børnestole: højstol
Forældre og børn > Børnemøbler > Børnesenge: tremmeseng
Forældre og børn > Børnetilbehør og sikkerhed: sutteflaske
Underholdning og hobby > Brætspil og bordspil > Brætspil: brætspil
Underholdning og hobby > Brætspil og bordspil > Puslespil: puslespil
Underholdning og hobby > Bøger og magasiner > Tegneserier: tegneserie
Underholdning og hobby > Bøger og magasiner > Andre bøger: bog, bøger
Underholdning og hobby > Musik og film > LP'er og EP'er: LP-plade
Underholdning og hobby > Musik og film > CD'er: cd
Underholdning og hobby > Musik og film > DVD'er: dvd-film
Underholdning og hobby > Musikinstrumenter > Guitarer: guitar, elguitar
Underholdning og hobby > Musikinstrumenter > Keyboards og synthesizere: keyboard
Underholdning og hobby > Musikinstrumenter > Klaverer og flygler: klaver
Underholdning og hobby > Musikinstrumenter > Strygeinstrumenter: violin
Underholdning og hobby > Musikinstrumenter > Percussion og trommer: tromme
Underholdning og hobby > Musikinstrumenter > Blæseinstrumenter: trompet, saxofon
Underholdning og hobby > Musikinstrumenter > Harmonikaer: harmonika
Underholdning og hobby > Musikinstrumenter > Lydudstyr: mikrofon
Underholdning og hobby > Håndarbejde > Symaskiner: symaskine
Underholdning og hobby > Samlerobjekter > Mønter og sedler: mønt
Underholdning og hobby > Samlerobjekter > Frimærker: frimærke
Sport og friluftsliv > Pulsure og fitness-trackere: smartwatch
Sport og friluftsliv > Cykling > Cykler: cykel, elcykel
Sport og friluftsliv > Cykling > Børnecykler: børnecykel
Sport og friluftsliv > Cykling > Løbehjul: løbehjul, elløbehjul
Sport og friluftsliv > Cykling > Cykeludstyr: cykelhjelm
Sport og friluftsliv > Ekstremsport > Skateboarding og longboarding: skateboard
Sport og friluftsliv > Rulleskøjter, ishockey og skøjteløb: rulleskøjter, skøjter
Sport og friluftsliv > Ski > Snowboards: snowboard
Sport og friluftsliv > Ski: ski
Sport og friluftsliv > Boldsport > Fodbold: fodbold
Sport og friluftsliv > Boldsport > Basketball: basketball
Sport og friluftsliv > Boldsport > Tennis: tennisketsjer
Sport og friluftsliv > Boldsport > Badminton: badmintonketsjer
Sport og friluftsliv > Golf > Golfkøller: golfkølle
Sport og friluftsliv > Jagt, fiskeri og friluftsliv > Fiskestænger: fiskestang
Sport og friluftsliv > Jagt, fiskeri og friluftsliv > Telte: telt
Sport og friluftsliv > Jagt, fiskeri og friluftsliv > Soveposer: sovepose
Sport og friluftsliv > Træningsmaskiner og -udstyr > Styrketræning: håndvægte, vægtstang, træningsbænk
Sport og friluftsliv > Træningsmaskiner og -udstyr > Spinningcykler: motionscykel
Sport og friluftsliv > Træningsmaskiner og -udstyr > Løbebånd: løbebånd
Sport og friluftsliv > Anden sport: boksehandsker
Bil-, båd- og motorcykeludstyr > Biltilbehør og reservedele > Dæk og fælge: bildæk, fælge
Bil-, båd- og motorcykeludstyr > Biltilbehør og reservedele > Tagbøjler og -bokse: tagboks
Dyr og udstyr > Hundeudstyr: hundeseng, hundebur
Dyr og udstyr > Akvarier: akvarium
Dyr og udstyr > Bure: fuglebur
`;

  // Når varen ikke står på listen, bruges gruppen. Kun hovedkategori betyder: sælgeren vælger resten.
  const GROUPS = {
    electronics: ['Elektronik og hvidevarer', 'Andet elektronik'],
    clothing: ['Mode og skønhed'],
    shoes: ['Mode og skønhed', 'Sko og støvler'],
    furniture: ['Møbler og indretning', 'Andre møbler og indretning'],
    tool: ['Have og renovering', 'Værktøj'],
    kitchen: ['Møbler og indretning', 'Køkkenudstyr og service', 'Andet køkkenudstyr'],
    toy: ['Forældre og børn', 'Legetøj', 'Andet legetøj'],
    sport: ['Sport og friluftsliv', 'Anden sport'],
    vehicle_part: ['Bil-, båd- og motorcykeludstyr'],
    book_media: ['Underholdning og hobby'],
    jewelry: ['Mode og skønhed', 'Smykker og smykkeopbevaring', 'Andre smykker'],
    decor: ['Møbler og indretning', 'Dekoration og pyntegenstande', 'Andet pynt'],
    garden: ['Have og renovering', 'Have og gårdhave', 'Andet haveudstyr'],
    baby: ['Forældre og børn', 'Andet forældre og børn'],
  };

  const paths = new Map(ROWS.trim().split('\n').flatMap((row) => {
    const [path, items] = row.split(': ');
    return items.split(', ').map((item) => [item.toLowerCase(), path.split(' > ')]);
  }));

  // Aflæst på rigtige annoncer på dba.dk 22.12.2026. Står typen ikke her, vælger sælgeren selv det sidste led.
  const WEAR = {
    Dame: { path: 'Dametøj', shoes: 'Damesko', kjole: 'Kjoler', jeans: 'Jeans', bukser: 'Bukser og shorts', shorts: 'Bukser og shorts', leggings: 'Bukser og shorts',
      trøje: 'Sweatre og strik', cardigan: 'Sweatre og strik', skjorte: 'Skjorter og bluser', bluse: 'Skjorter og bluser', 't-shirt': 'T-shirts',
      jakke: 'Jakker og frakker', frakke: 'Jakker og frakker', dunjakke: 'Jakker og frakker' },
    Herre: { path: 'Herretøj', shoes: 'Herresko', jeans: 'Jeans til mænd', skjorte: 'Skjorter', 't-shirt': 'T-shirts og toppe',
      trøje: 'Sweatre og strik', cardigan: 'Sweatre og strik', jakkesæt: 'Jakkesæt' },
  };

  /** Kategoristien for en dansk varetype, ellers for gruppen. Tom liste, når vi ikke ved det. */
  function find(typeDa, group, gender) {
    const type = String(typeDa || '').trim().toLowerCase();
    const path = paths.get(type) || GROUPS[group] || [];
    const wear = WEAR[gender];
    if (!wear) return path;
    if (group === 'shoes') return path.length === 2 ? [...path, wear.shoes] : path;
    return group === 'clothing' && path.length < 2 ? ['Mode og skønhed', wear.path, wear[type]].filter(Boolean) : path;
  }

  const api = { find, paths, GROUPS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DbaCategories = api;
})(typeof window !== 'undefined' ? window : globalThis);
