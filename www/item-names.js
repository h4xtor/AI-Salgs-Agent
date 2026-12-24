/* Faste navne på almindelige varer: gruppe | dansk | svensk | engelsk og andre engelske ord for det samme.
   Den lille AI-model på telefonen genkender bedst på engelsk og oversætter for upålideligt, så oversættelsen slås op her. */
(function (root) {
  'use strict';

  const ROWS = `
kitchen|knivblok|knivblock|knife block, knife holder, knife stand, knife storage block, knifeblock
kitchen|knivsæt|knivset|knife set, kitchen knife set, knife block set
kitchen|køkkenkniv|kökskniv|kitchen knife, chef's knife
kitchen|gryde|kastrull|cooking pot, pot, saucepan, casserole
kitchen|stegepande|stekpanna|frying pan, pan, skillet
kitchen|bradepande|långpanna|roasting pan, baking pan
kitchen|krus|mugg|mug, coffee mug, coffee cup
kitchen|kop med underkop|kopp med fat|cup and saucer
kitchen|tallerken|tallrik|plate
kitchen|skål|skål|bowl
kitchen|vinglas|vinglas|wine glass, goblet
kitchen|drikkeglas|dricksglas|drinking glass, tumbler
kitchen|bestik|bestick|cutlery, flatware, silverware
kitchen|skærebræt|skärbräda|cutting board, chopping board
kitchen|kaffemaskine|kaffebryggare|coffee maker, coffee machine
kitchen|espressomaskine|espressomaskin|espresso machine
kitchen|elkedel|vattenkokare|electric kettle, kettle
kitchen|brødrister|brödrost|toaster
kitchen|mikrobølgeovn|mikrovågsugn|microwave oven, microwave, mikroovn
kitchen|blender|mixer|blender
kitchen|røremaskine|köksmaskin|stand mixer, mixer, food processor
kitchen|airfryer|airfryer|air fryer
kitchen|tekande|tekanna|teapot
kitchen|termokande|termoskanna|thermos jug, thermos, thermos flask
kitchen|kande|kanna|pitcher, jug, carafe
kitchen|fad|serveringsfat|serving dish
kitchen|køkkenvægt|köksvåg|kitchen scale
kitchen|opbevaringsbøtte|matlåda|food storage container
kitchen|drikkedunk|vattenflaska|water bottle, drinking bottle
kitchen|køleskab|kylskåp|refrigerator, fridge
furniture|stol|stol|chair, wooden chair
furniture|spisebordsstol|matstol|dining chair
furniture|kontorstol|kontorsstol|office chair, desk chair, gaming chair
furniture|lænestol|fåtölj|armchair, recliner, lounge chair
furniture|gyngestol|gungstol|rocking chair
furniture|barstol|barstol|bar stool, barstool
furniture|skammel|pall|footstool, stool, ottoman, pouf
furniture|sofa|soffa|sofa, couch
furniture|sofabord|soffbord|coffee table, side table
furniture|spisebord|matbord|dining table, kitchen table
furniture|skrivebord|skrivbord|desk
furniture|sengebord|sängbord|bedside table, nightstand
furniture|seng|säng|bed
furniture|madras|madrass|mattress
furniture|kommode|byrå|chest of drawers, dresser, drawer unit
furniture|skænk|skänk|sideboard, buffet, credenza, console table
furniture|reol|bokhylla|bookcase, bookshelf, shelving unit
furniture|garderobeskab|garderob|wardrobe, closet, armoire
furniture|vitrineskab|vitrinskåp|display cabinet, cabinet, glass cabinet
furniture|bænk|bänk|bench
furniture|knagerække|klädhängare|coat rack, coat stand, clothes rack
furniture|tv-bord|tv-bänk|TV stand, TV unit, television stand
decor|bordlampe|bordslampa|table lamp, desk lamp
decor|gulvlampe|golvlampa|floor lamp, standing lamp
decor|pendel|taklampa|pendant lamp, ceiling lamp, chandelier, pendant light
decor|væglampe|vägglampa|wall lamp
decor|vase|vas|vase
decor|lysestage|ljusstake|candlestick, candle holder
decor|spejl|spegel|mirror
decor|maleri|målning|painting, picture, art print
decor|plakat|affisch|poster
decor|billedramme|fotoram|picture frame, photo frame, frame
decor|vægur|väggklocka|wall clock
decor|vækkeur|väckarklocka|alarm clock
decor|gulvtæppe|matta|rug, carpet
decor|pude|kudde|cushion, pillow
decor|plaid|filt|blanket, throw
decor|gardin|gardin|curtain, curtains
decor|figur|figurin|figurine, statue, sculpture
decor|urtepotte|blomkruka|flower pot, planter, plant pot
decor|potteplante|krukväxt|potted plant, plant, houseplant
decor|kurv|korg|basket
decor|opbevaringskasse|förvaringslåda|storage box, storage bin, plastic box
electronics|ekstern harddisk|extern hårddisk|external hard drive, external hard disk, portable hard drive, external hard disk drive, portable hard disk drive, external hdd
electronics|ekstern SSD|extern SSD|external ssd, portable ssd, external solid state drive
electronics|SSD|SSD|solid state drive, ssd
electronics|harddisk|hårddisk|hard drive, hard disk, hdd
electronics|RAM-modul|RAM-minne|RAM module, RAM memory, RAM stick, memory module, computer memory, random access memory
electronics|grafikkort|grafikkort|graphics card, video card, gpu
electronics|processor|processor|processor, computer processor, cpu
electronics|bundkort|moderkort|motherboard, mainboard
electronics|netværksswitch|nätverksswitch|network switch, ethernet switch
electronics|powerbank|powerbank|power bank, portable charger
electronics|projektor|projektor|projector, video projector
electronics|termostat|termostat|thermostat
electronics|babyalarm|babyvakt|baby monitor
electronics|mobiltelefon|mobiltelefon|smartphone, phone, mobile phone, cell phone
electronics|tablet|surfplatta|tablet computer, tablet
electronics|bærbar computer|bärbar dator|laptop, laptop computer, notebook computer
electronics|stationær computer|stationär dator|desktop computer, computer, pc
electronics|computerskærm|datorskärm|computer monitor, monitor
electronics|tastatur|tangentbord|computer keyboard, keyboard
electronics|computermus|datormus|computer mouse, mouse
electronics|printer|skrivare|printer
electronics|router|router|wifi router, router, modem
electronics|hub|hubb|hub, smart home hub
electronics|USB-hub|USB-hubb|USB hub
electronics|fjernsyn|tv|television, tv
electronics|fjernbetjening|fjärrkontroll|remote control
electronics|hovedtelefoner|hörlurar|headphones, headset, høretelefoner, høretelefon
electronics|øretelefoner|öronsnäckor|earbuds, earphones
electronics|højttaler|högtalare|speaker, loudspeaker, bluetooth speaker
electronics|forstærker|förstärkare|audio amplifier, amplifier, receiver
electronics|radio|radio|radio
electronics|pladespiller|skivspelare|record player, turntable
electronics|kamera|kamera|camera, digital camera
electronics|kameraobjektiv|kameraobjektiv|camera lens, lens
electronics|videokamera|videokamera|camcorder, video camera
electronics|spillekonsol|spelkonsol|game console, console, video game console
electronics|spilcontroller|spelkontroll|game controller, controller, gamepad
electronics|smartwatch|smartklocka|smartwatch, smart watch, smartur
electronics|oplader|laddare|charger, phone charger, adapter
electronics|strømforsyning|nätaggregat|power supply
electronics|ledning|kabel|cable, cord, power cord
electronics|støvsuger|dammsugare|vacuum cleaner, vacuum
electronics|robotstøvsuger|robotdammsugare|robot vacuum, robot vacuum cleaner
electronics|strygejern|strykjärn|clothes iron, iron
electronics|hårtørrer|hårtork|hair dryer, hairdryer, blow dryer
electronics|symaskine|symaskin|sewing machine
electronics|ventilator|fläkt|electric fan, fan
electronics|vaskemaskine|tvättmaskin|washing machine
tool|boremaskine|borrmaskin|electric drill, drill, power drill, cordless drill
tool|værktøjssæt|verktygssats|tool set, tool kit, toolkit, hand tool set, repair kit, repair tool kit, tool roll, set of tools, tools
tool|skruetrækkersæt|skruvmejselsats|screwdriver set, screwdriver kit, precision screwdriver set, screwdriver bit set, bit driver kit
tool|bitsæt|bitssats|bit set, drill bit set
tool|skruetrækker|skruvmejsel|screwdriver
tool|hammer|hammare|hammer
tool|sav|såg|saw, hand saw, handsaw
tool|rundsav|cirkelsåg|circular saw
tool|stiksav|sticksåg|jigsaw
tool|vinkelsliber|vinkelslip|angle grinder
tool|skruenøgle|skiftnyckel|wrench, spanner
tool|tang|tång|pliers
tool|værktøjskasse|verktygslåda|toolbox
tool|stige|stege|ladder
tool|økse|yxa|axe
tool|højtryksrenser|högtryckstvätt|pressure washer
clothing|jakke|jacka|jacket
clothing|blazer|kavaj|blazer, suit jacket
clothing|cardigan|kofta|cardigan
clothing|bluse|blus|blouse
clothing|tanktop|linne|tank top
clothing|crop top|crop top|crop top, cropped top
clothing|leggings|leggings|leggings, tights
clothing|buksedragt|jumpsuit|jumpsuit, romper
clothing|vest|väst|vest, waistcoat, gilet
clothing|frakke|kappa|coat
clothing|dunjakke|dunjacka|puffer jacket
clothing|trøje|tröja|sweater, pullover, jumper
clothing|hættetrøje|huvtröja|hoodie, sweatshirt
clothing|t-shirt|t-shirt|t-shirt, tshirt, tee
clothing|skjorte|skjorta|shirt
clothing|kjole|klänning|dress
clothing|nederdel|kjol|skirt
clothing|bukser|byxor|trousers, pants
clothing|jeans|jeans|jeans
clothing|shorts|shorts|shorts
clothing|jakkesæt|kostym|suit
clothing|slips|slips|necktie, tie
clothing|hue|mössa|beanie hat, beanie
clothing|kasket|keps|baseball cap, cap
clothing|hat|hatt|hat
clothing|halstørklæde|halsduk|scarf
clothing|handsker|handskar|gloves
clothing|sokker|strumpor|socks
clothing|badetøj|badkläder|swimwear, swimsuit, bikini
clothing|bælte|bälte|belt
clothing|håndtaske|handväska|handbag, purse, shoulder bag, tote bag
clothing|rygsæk|ryggsäck|backpack, rucksack
clothing|kuffert|resväska|suitcase, luggage
clothing|pung|plånbok|wallet
clothing|solbriller|solglasögon|sunglasses
clothing|briller|glasögon|eyeglasses, glasses
clothing|paraply|paraply|umbrella
shoes|sneakers|sneakers|sneakers, sneaker, running shoes, trainers
shoes|støvler|stövlar|boots, boot
shoes|højhælede sko|högklackade skor|high heels, high heel, heels
shoes|sandaler|sandaler|sandals, sandal
shoes|herresko|herrskor|dress shoes, leather shoes, loafers
shoes|gummistøvler|gummistövlar|rubber boots
shoes|hjemmesko|tofflor|slippers, slipper
jewelry|ring|ring|ring, finger ring
jewelry|halskæde|halsband|necklace
jewelry|armbånd|armband|bracelet
jewelry|øreringe|örhängen|earrings, earring
jewelry|armbåndsur|armbandsur|wristwatch, watch
toy|bamse|nalle|teddy bear, stuffed animal, plush toy, stuffed toy
toy|dukke|docka|doll
toy|legetøjsbil|leksaksbil|toy car, toy truck
toy|LEGO-klodser|LEGO-klossar|LEGO bricks, lego, building blocks
toy|brætspil|brädspel|board game
toy|puslespil|pussel|jigsaw puzzle, puzzle
toy|togbane|tågbana|toy train set, toy train
toy|dukkehus|dockhus|dollhouse
toy|gyngehest|gunghäst|rocking horse
baby|barnevogn|barnvagn|baby stroller, stroller, pram, pushchair
baby|autostol|bilbarnstol|child car seat, car seat, baby car seat
baby|højstol|barnstol|high chair
baby|tremmeseng|spjälsäng|baby crib, crib, cot
baby|sutteflaske|nappflaska|baby bottle
sport|cykel|cykel|bicycle, bike
sport|børnecykel|barncykel|children's bicycle, kids bike, children's bike
sport|elcykel|elcykel|electric bicycle, electric bike, e-bike
sport|løbehjul|sparkcykel|kick scooter, scooter
sport|elløbehjul|elsparkcykel|electric scooter
sport|skateboard|skateboard|skateboard
sport|rulleskøjter|rullskridskor|roller skates, roller skate, inline skates, rollerblades
sport|skøjter|skridskor|ice skates, ice skate
sport|ski|skidor|skis, ski
sport|snowboard|snowboard|snowboard
sport|fodbold|fotboll|soccer ball, football
sport|basketball|basketboll|basketball
sport|håndvægte|hantlar|dumbbells, dumbbell, weights
sport|vægtstang|skivstång|barbell
sport|træningsbænk|träningsbänk|weight bench
sport|motionscykel|motionscykel|exercise bike, stationary bike
sport|løbebånd|löpband|treadmill
sport|tennisketsjer|tennisracket|tennis racket
sport|badmintonketsjer|badmintonracket|badminton racket
sport|golfkølle|golfklubba|golf club
sport|fiskestang|fiskespö|fishing rod
sport|telt|tält|tent, camping tent
sport|sovepose|sovsäck|sleeping bag
sport|cykelhjelm|cykelhjälm|bicycle helmet, helmet, bike helmet
sport|boksehandsker|boxningshandskar|boxing gloves
other|guitar|gitarr|acoustic guitar, guitar
other|elguitar|elgitarr|electric guitar
other|keyboard|keyboard|electronic piano keyboard, digital piano, synthesizer
other|klaver|piano|piano
other|violin|fiol|violin
other|tromme|trumma|drum, drums, drum set
other|trompet|trumpet|trumpet
other|saxofon|saxofon|saxophone
other|harmonika|dragspel|accordion
electronics|LED-strip|LED-list|LED strip, LED light strip, LED tape, LED strip lights
electronics|mikrofon|mikrofon|microphone
book_media|bog|bok|book
book_media|bøger|böcker|stack of books, books
book_media|tegneserie|serietidning|comic book
book_media|LP-plade|LP-skiva|vinyl record, record, vinyl, lp
book_media|cd|cd-skiva|compact disc, cd
book_media|dvd-film|dvd-film|DVD movie, dvd
book_media|videospil|tv-spel|video game
garden|plæneklipper|gräsklippare|lawn mower
garden|havestol|trädgårdsstol|garden chair, patio chair, folding chair
garden|havebord|trädgårdsbord|garden table, patio table
garden|parasol|parasoll|parasol, patio umbrella
garden|grill|grill|barbecue grill, grill, bbq, barbecue
garden|hækkeklipper|häcksax|hedge trimmer
garden|skovl|spade|shovel, spade
garden|trillebør|skottkärra|wheelbarrow
garden|vandkande|vattenkanna|watering can
garden|haveslange|trädgårdsslang|garden hose
vehicle|bil|bil|car
vehicle|motorcykel|motorcykel|motorcycle
vehicle|knallert|moped|moped
vehicle_part|bildæk|bildäck|car tire, tire, tyre, car tyre
vehicle_part|fælge|fälgar|alloy wheel rims, rims, wheel, rim
vehicle_part|tagboks|takbox|car roof box
other|hundeseng|hundbädd|dog bed
other|hundebur|hundbur|dog crate
other|akvarium|akvarium|aquarium, fish tank
other|fuglebur|fågelbur|bird cage
other|mønt|mynt|coin
other|frimærke|frimärke|postage stamp, stamp
tool|sækkevogn|säckkärra|hand truck
other|kasse|kartong|cardboard box, box
other|pose|papperspåse|paper bag, gift bag
other|blyanter|pennor|pencils
decor|lampe|lampa|lamp
decor|ur|klocka|clock
furniture|bord|bord|table
furniture|hylde|hylla|shelf
clothing|taske|väska|bag
shoes|sko|skor|shoes
kitchen|kniv|kniv|knife
kitchen|glas|glas|glass
kitchen|kop|kopp|cup
other|saks|sax|scissors
`;

  const key = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const single = (s) => [s.replace(/s$/, ''), s.replace(/es$/, ''), s.replace(/ies$/, 'y')];
  const byName = new Map();
  const add = (name, item) => { if (!byName.has(name)) byName.set(name, item); };
  const entries = ROWS.trim().split('\n').flatMap((row) => {
    const [type, da, sv, names] = row.split('|');
    const en = names.split(', ');
    const item = Object.freeze({ type, da, sv, en: en[0] });
    return [da, ...en].map((name) => [key(name), item]);
  });
  // Hele navne først, så "glass" (glas) ikke bliver til ental af "glasses" (briller).
  for (const [name, item] of entries) add(name, item);
  for (const [name, item] of entries) for (const form of single(name)) add(form, item);

  /** Finder varen ud fra et dansk eller engelsk navn. "Brown wooden dining chair" giver spisebordsstol. */
  function find(name) {
    const words = key(name).split(' ').filter(Boolean);
    for (let i = 0; i < words.length; i++) {
      const phrase = words.slice(i).join(' ');
      for (const form of [phrase, ...single(phrase)]) if (byName.has(form)) return byName.get(form);
    }
    return null;
  }

  // Match whole product names, never a suffix of "compatible with ..." or an accessory.
  const brands = ['SmartThings', 'Samsung', 'Philips', 'Logitech', 'Sony', 'Bosch', 'IKEA',
    'Tommy Hilfiger', 'Hilfiger', 'Nike', 'Adidas', 'Puma', 'Ralph Lauren', 'Levi’s', 'Hummel'];
  function printedProduct(lines, corroborated = []) {
    const rows = lines.filter(l => l.conf >= 0.7).map(l => ({
      name: key(l.text.split(/[.!?](?:\s|$)/)[0]), img: l.img,
    }));
    const candidates = new Map();
    for (const { name, img } of rows) {
      const brand = brands.find(b => name.startsWith(key(b) + ' '));
      const type = brand ? name.slice(key(brand).length + 1) : name;
      const item = byName.get(type);
      if (!item || ['kasse', 'pose'].includes(item.da)) continue;
      const repeated = rows.some(r => r.img !== img && r.name === type);
      if (brand || repeated || (item.da === 'LED-strip' && corroborated.includes(item))) {
        const old = candidates.get(item);
        if (old && brand && old !== brand) return { conflict: true };
        candidates.set(item, brand || old || '');
      }
    }
    // Product family and type are often printed separately on the front.
    for (const row of rows) {
      if (row.name === 'smartthings' && rows.some(r => r.img === row.img && r.name === 'hub')) {
        candidates.set(byName.get('hub'), 'SmartThings');
      }
    }
    if (candidates.size > 1) return { conflict: true };
    const [item, brand] = [...candidates][0] || [];
    const logos = brands.filter(b => rows.some(r => r.name === key(b)));
    return { item, brand: brand || (logos.length === 1 ? logos[0] : '') };
  }

  const api = { find, printedProduct };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ItemNames = api;
})(typeof window !== 'undefined' ? window : globalThis);
