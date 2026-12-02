/* English: spelling, vocabulary, grammar, phonics. Word lists + generators + small banks. */
(function (root) {
  'use strict';
  var QT = root.QT;
  var L = QT.list;
  var E = 'english';

  var SPELL = [
    L('cat|dog|sun|hat|bed|pig|cup|fish|frog|duck|ball|book|tree|star|moon|cake|milk|bus|car|egg|hen|box|fox|red|ten|jam|map|pen|rug|leg|bag|bat|bee|cow|ship|shop|chip|kite|bike|rain|boat|nest|lamp|hand|sock'),
    L('house|water|happy|apple|green|sleep|school|jump|play|said|could|would|there|people|little|garden|rabbit|yellow|sister|mother|funny|window|flower|kitten|pencil|river|seven|under|after|again|every|before|write|light|night|train|snow|friend|because|birthday|teacher|family|morning|orange|purple|monkey|chicken|tiger|zebra|dinner'),
    L('beautiful|different|important|through|although|enough|library|island|knife|answer|believe|bicycle|breathe|calendar|caught|certain|century|decide|describe|early|earth|eight|exercise|famous|guard|guide|heard|heart|height|history|imagine|increase|interest|knowledge|length|medicine|minute|natural|notice|often|opposite|ordinary|perhaps|popular|position|possible|pressure|probably|promise|purpose|quarter|question|remember|sentence|separate|special|straight|strange|strength|surprise|thought|weight|women|February|Wednesday|scissors|tomorrow'),
    L('accommodate|achieve|aggressive|amateur|ancient|apparent|appreciate|available|average|awkward|bargain|bruise|category|cemetery|committee|communicate|community|competition|conscience|conscious|controversy|convenience|curiosity|definite|desperate|determined|develop|dictionary|disastrous|embarrass|environment|equipment|especially|exaggerate|excellent|existence|explanation|familiar|foreign|forty|frequently|government|guarantee|identity|immediately|individual|interfere|interrupt|language|leisure|lightning|mischievous|muscle|necessary|nuisance|occupy|occur|opportunity|parliament|persuade|physical|prejudice|privilege|profession|pronunciation|queue|recommend|relevant|restaurant|rhyme|rhythm|sacrifice|secretary|shoulder|signature|sincere|soldier|stomach|sufficient|suggest|symbol|system|temperature|thorough|twelfth|variety|vegetable|vehicle|yacht')
  ];
  var ALL_WORDS = {};
  SPELL.forEach(function (l) { l.forEach(function (w) { ALL_WORDS[w.toLowerCase()] = 1; }); });

  // Make a believable misspelling.
  function misspell(w, R) {
    var vowels = 'aeiou';
    var rules = [
      function (s) { // double or undouble a consonant
        var m = s.match(/([b-df-hj-np-tv-z])\1/);
        if (m) return s.replace(m[0], m[1]);
        var idx = [];
        for (var i = 1; i < s.length - 1; i++) if (vowels.indexOf(s[i]) < 0 && /[a-z]/.test(s[i])) idx.push(i);
        if (!idx.length) return null;
        var k = R.pick(idx);
        return s.slice(0, k) + s[k] + s.slice(k);
      },
      function (s) { return /ie/.test(s) ? s.replace('ie', 'ei') : /ei/.test(s) ? s.replace('ei', 'ie') : null; },
      function (s) { // change a vowel (only in longer words: short ones easily become real words)
        if (s.length < 6) return null;
        var idx = [];
        for (var i = 1; i < s.length; i++) if (vowels.indexOf(s[i]) >= 0) idx.push(i);
        if (!idx.length) return null;
        var k = R.pick(idx);
        var rep = R.pick(vowels.replace(s[k], '').split(''));
        return s.slice(0, k) + rep + s.slice(k + 1);
      },
      function (s) { // drop a letter
        if (s.length < 4) return null;
        var k = R.int(1, s.length - 2);
        return s.slice(0, k) + s.slice(k + 1);
      },
      function (s) { // swap two letters
        if (s.length < 4) return null;
        var k = R.int(1, s.length - 3);
        return s.slice(0, k) + s[k + 1] + s[k] + s.slice(k + 2);
      },
      function (s) { // sound-alike swaps
        var pairs = [['ph', 'f'], ['c', 'k'], ['ck', 'k'], ['s', 'c'], ['tion', 'shun'], ['ou', 'ow'], ['ee', 'ea'], ['igh', 'ite'], ['y', 'ie'], ['le', 'el'], ['ture', 'cher'], ['ough', 'uff'], ['wh', 'w'], ['kn', 'n'], ['wr', 'r']];
        var opts = pairs.filter(function (p) { return s.indexOf(p[0]) > 0 || (p[0].length > 1 && s.indexOf(p[0]) === 0); });
        if (!opts.length) return null;
        var p = R.pick(opts);
        return s.replace(p[0], p[1]);
      }
    ];
    for (var tries = 0; tries < 20; tries++) {
      var out = R.pick(rules)(w);
      if (out && out !== w && !ALL_WORDS[out.toLowerCase()] && out.length > 1) return out;
    }
    return null;
  }

  QT.addSkill({ id: 'spelling', subject: E, bands: [1, 2, 3], weight: 1.4, bankSize: SPELL[1].length + SPELL[2].length + SPELL[3].length, gen: function (b, R) {
    var word = R.pick(SPELL[b]);
    var wrong = [];
    for (var i = 0; i < 12 && wrong.length < 3; i++) {
      var m = misspell(word, R);
      if (m && wrong.indexOf(m) < 0) wrong.push(m);
    }
    if (wrong.length < 2) return null;
    return { key: 'spell:' + word, prompt: 'Which word is spelled correctly?', answer: word, wrong: wrong };
  } });

  // Missing letter (young readers)
  QT.addSkill({ id: 'missingletter', subject: E, bands: [1], gen: function (b, R) {
    var word = R.pick(SPELL[1].filter(function (w) { return w.length >= 5 && w.length <= 7; }));
    var k = R.int(0, word.length - 1);
    var letter = word[k];
    var shown = word.slice(0, k) + '_' + word.slice(k + 1);
    var alphabet = 'abcdefghijklmnopqrstuvwxyz'.split('').filter(function (c) {
      return c !== letter && !ALL_WORDS[word.slice(0, k) + c + word.slice(k + 1)];
    });
    return { key: 'miss:' + word + k, prompt: 'Which letter is missing?    ' + shown.split('').join(' '), answer: letter, wrong: R.sample(alphabet, 3), explain: 'The word is "' + word + '".' };
  } });

  QT.addSkill({ id: 'firstletter', subject: E, bands: [0], gen: function (b, R) {
    var word = R.pick(SPELL[0].concat(L('apple|orange|umbrella|elephant|igloo|octopus|zebra|violin|yo-yo|queen|jelly|window|lion|giraffe|monkey|nose|tiger|horse|rabbit|dinosaur')));
    var letter = word[0];
    var others = 'abcdefghijklmnoprstuwyz'.split('').filter(function (c) { return c !== letter; });
    return { key: 'first:' + word, prompt: 'What letter does the word "' + word + '" start with?', answer: letter.toUpperCase(), wrong: R.sample(others, 3).map(function (c) { return c.toUpperCase(); }) };
  } });

  // Rhymes
  var RHYMES = [
    L('cat|hat|bat|mat|rat|sat|flat'), L('dog|log|frog|fog|jog'), L('sun|run|fun|bun|one'), L('bed|red|head|bread|said'), L('pig|big|dig|wig|twig'),
    L('cake|lake|make|snake|bake'), L('star|car|far|jar'), L('moon|spoon|soon|balloon|tune'), L('bee|tree|see|three|sea|key'),
    L('ball|tall|wall|fall|small'), L('night|light|kite|white|bite'), L('boat|coat|goat|float|note'), L('bear|chair|hair|pear|square'),
    L('mouse|house|blouse'), L('king|ring|sing|wing|swing'), L('bug|hug|mug|rug|jug'), L('fish|dish|wish'), L('rain|train|plane|chain|lane'), L('book|look|cook|hook')
  ];
  QT.addSkill({ id: 'rhyme', subject: E, bands: [0, 1], weight: 1.2, gen: function (b, R) {
    var gi = R.int(0, RHYMES.length - 1), g = RHYMES[gi];
    var pair = R.sample(g, 2);
    var others = [];
    while (others.length < 3) {
      var oi = R.int(0, RHYMES.length - 1);
      if (oi === gi) continue;
      var w = R.pick(RHYMES[oi]);
      if (others.indexOf(w) < 0) others.push(w);
    }
    return { key: 'rhyme:' + pair[0] + pair[1], prompt: 'Which word rhymes with "' + pair[0] + '"?', answer: pair[1], wrong: others };
  } });

  // Opposites & synonyms (pairs per band)
  var OPP = [
    'big:small|hot:cold|up:down|happy:sad|fast:slow|day:night|wet:dry|open:closed|in:out|full:empty|tall:short|old:new|yes:no|on:off|light:dark|loud:quiet|hard:soft|clean:dirty|push:pull|top:bottom',
    'young:old|win:lose|early:late|rich:poor|thick:thin|sweet:sour|heavy:light|strong:weak|first:last|always:never|before:after|inside:outside|laugh:cry|give:take|remember:forget|asleep:awake|left:right|true:false|buy:sell|friend:enemy',
    'ancient:modern|brave:cowardly|generous:selfish|polite:rude|arrive:depart|accept:refuse|shallow:deep|smooth:rough|narrow:wide|victory:defeat|increase:decrease|maximum:minimum|expensive:cheap|frequent:rare|entrance:exit|include:exclude|horizontal:vertical|whisper:shout|ascend:descend|private:public',
    'temporary:permanent|optimist:pessimist|transparent:opaque|abundant:scarce|reveal:conceal|expand:contract|praise:blame|guilty:innocent|ancestor:descendant|external:internal|majority:minority|voluntary:compulsory|artificial:natural|superior:inferior|import:export|flexible:rigid|hostile:friendly|reject:approve|vague:clear|benefit:harm'
  ];
  var SYN = [
    'big:large|small:little|happy:glad|fast:quick|shut:close|begin:start|sick:ill|look:see|jump:hop|shout:yell',
    'big:huge|scared:afraid|tired:sleepy|easy:simple|angry:cross|end:finish|rock:stone|gift:present|smart:clever|grab:take|silly:funny|street:road',
    'brave:courageous|tiny:minute|answer:reply|enormous:gigantic|delicious:tasty|correct:right|odd:strange|rapid:fast|fearful:frightened|choose:select|mend:repair|shiny:gleaming|gloomy:dull|wealthy:rich',
    'abundant:plentiful|candid:honest|diligent:hard-working|eager:keen|feeble:weak|hazardous:dangerous|immense:vast|jubilant:joyful|sturdy:strong|obscure:unclear|ponder:consider|reluctant:unwilling|tranquil:calm|vivid:bright|wary:cautious|conceal:hide'
  ];
  function pairs(str) { return str.split('|').map(function (p) { return p.split(':'); }); }
  var OPP_P = OPP.map(pairs), SYN_P = SYN.map(pairs);

  function pairQ(kind, list, b, R) {
    var bands = b === 0 ? [0] : [b - 1, b];
    var pool = [];
    bands.forEach(function (bb) { pool = pool.concat(list[bb]); });
    var p = R.pick(pool);
    var flip = kind === 'opp' && R.chance(0.5);
    var q = flip ? p[1] : p[0], a = flip ? p[0] : p[1];
    var exclude = [q, a];
    var wrong = R.sample(pool.map(function (x) { return R.chance(0.5) ? x[0] : x[1]; }), 6).filter(function (w) { return exclude.indexOf(w) < 0; });
    wrong = wrong.filter(function (w, i) { return wrong.indexOf(w) === i; }).slice(0, 3);
    if (kind === 'opp') return { key: 'opp:' + q, prompt: 'What is the OPPOSITE of "' + q + '"?', answer: a, wrong: wrong };
    return { key: 'syn:' + q, prompt: 'Which word means the SAME as "' + q + '"?', answer: a, wrong: wrong };
  }
  QT.addSkill({ id: 'opposite', subject: E, bands: [0, 1, 2, 3], weight: 1.2, gen: function (b, R) { return pairQ('opp', OPP_P, b, R); } });
  QT.addSkill({ id: 'synonym', subject: E, bands: [1, 2, 3], gen: function (b, R) { return pairQ('syn', SYN_P, b, R); } });

  // Plurals
  var PLURALS = pairs('child:children|mouse:mice|tooth:teeth|foot:feet|man:men|woman:women|sheep:sheep|goose:geese|person:people|fish:fish|box:boxes|baby:babies|leaf:leaves|knife:knives|bus:buses|dish:dishes|city:cities|wolf:wolves|potato:potatoes|watch:watches|puppy:puppies|half:halves|church:churches|lady:ladies|cactus:cacti|ox:oxen|deer:deer|life:lives|hero:heroes|story:stories');
  QT.addSkill({ id: 'plural', subject: E, bands: [1, 2], gen: function (b, R) {
    var p = R.pick(PLURALS);
    var s = p[0], ans = p[1];
    var c = [s + 's', s + 'es', s.replace(/y$/, 'ys'), s.replace(/f(e?)$/, 'fs'), s + 'ies', s.replace(/oo/, 'ee'), s + 'en', s.replace(/y$/, 'eys'), s + 'ses'];
    var wrong = c.filter(function (w, i) { return w !== ans && w !== s && c.indexOf(w) === i; });
    wrong = R.shuffle(wrong).slice(0, 3);
    return { key: 'plural:' + s, prompt: 'One ' + s + ', two ...?', answer: ans, wrong: wrong };
  } });

  // Irregular past tense
  var PAST = pairs('go:went|eat:ate|run:ran|see:saw|swim:swam|sing:sang|drink:drank|write:wrote|take:took|give:gave|come:came|fly:flew|draw:drew|buy:bought|bring:brought|think:thought|catch:caught|teach:taught|sleep:slept|keep:kept|feel:felt|leave:left|make:made|find:found|tell:told|sit:sat|stand:stood|break:broke|choose:chose|freeze:froze|speak:spoke|wear:wore|throw:threw|grow:grew|know:knew|begin:began|ride:rode|hide:hid|fall:fell|forget:forgot');
  QT.addSkill({ id: 'pasttense', subject: E, bands: [1, 2, 3], gen: function (b, R) {
    var p = R.pick(PAST), v = p[0], ans = p[1];
    var c = [v + 'ed', v.replace(/e$/, '') + 'ed', v + 'd', v + 'ing', v.replace(/i/, 'a'), v.replace(/ee/, 'e') + 't', v + 's', v.replace(/ow$/, 'ew')];
    var wrong = c.filter(function (w, i) { return w !== ans && w !== v && c.indexOf(w) === i; });
    wrong = R.shuffle(wrong).slice(0, 3);
    return { key: 'past:' + v, prompt: 'Today I ' + v + '. Yesterday I ...', answer: ans, wrong: wrong };
  } });

  // Parts of speech
  var NOUNS = L('table|river|teacher|dog|city|happiness|pencil|mountain|friend|music|garden|window|doctor|bread|country|idea|cloud|bicycle|kitchen|ocean');
  var VERBS = L('run|jump|write|swim|think|laugh|build|climb|whisper|carry|dance|explore|sing|throw|listen|cook|paint|grow|shout|read');
  var ADJS = L('happy|tall|bright|noisy|gentle|purple|brave|tiny|enormous|soft|delicious|careful|sleepy|cold|shiny|kind|angry|quick|smooth|heavy');
  var ADVS = L('quickly|slowly|quietly|happily|carefully|loudly|gently|bravely|easily|suddenly|softly|badly');
  QT.addSkill({ id: 'wordclass', subject: E, bands: [2, 3], gen: function (b, R) {
    var classes = [['noun', NOUNS, 'a naming word (person, place or thing)'], ['verb', VERBS, 'a doing word'], ['adjective', ADJS, 'a describing word']];
    if (b === 3) classes.push(['adverb', ADVS, 'it describes how something is done']);
    var ci = R.int(0, classes.length - 1);
    var c = classes[ci];
    var ans = R.pick(c[1]);
    var others = [];
    classes.forEach(function (o, i) { if (i !== ci) others = others.concat(o[1]); });
    var wrong = R.sample(others, 3);
    return { key: 'wc:' + c[0] + ':' + ans, prompt: 'Which word is ' + (/^[aeiou]/.test(c[0]) ? 'an ' : 'a ') + c[0].toUpperCase() + '?', answer: ans, wrong: wrong, explain: QT.cap(QT.aOrAn(c[0])) + ' is ' + c[2] + '.' };
  } });

  // Contractions
  var CONTR = pairs("do not:don't|can not:can't|I am:I'm|it is:it's|you are:you're|they are:they're|we will:we'll|is not:isn't|was not:wasn't|did not:didn't|I have:I've|she will:she'll|would not:wouldn't|could not:couldn't|let us:let's|have not:haven't|we are:we're|he is:he's|will not:won't|should not:shouldn't");
  QT.addSkill({ id: 'contraction', subject: E, bands: [1, 2], gen: function (b, R) {
    var p = R.pick(CONTR);
    var wrong = R.sample(CONTR.map(function (x) { return x[1]; }), 3, [p[1]]);
    return { key: 'contr:' + p[0], prompt: 'What is the short form of "' + p[0] + '"?', answer: p[1], wrong: wrong };
  } });

  // Alphabetical order
  QT.addSkill({ id: 'abcorder', subject: E, bands: [1, 2], gen: function (b, R) {
    var words = R.sample(SPELL[b === 1 ? 0 : 1], 10);
    var firsts = {};
    words = words.filter(function (w) { if (firsts[w[0]]) return false; firsts[w[0]] = 1; return true; }).slice(0, 4);
    if (words.length < 3) return null;
    var sorted = words.slice().sort();
    var last = R.chance(0.3);
    var ans = last ? sorted[sorted.length - 1] : sorted[0];
    return { key: 'abc:' + sorted.join(','), prompt: 'Which word comes ' + (last ? 'LAST' : 'FIRST') + ' in alphabetical (ABC) order?', answer: ans, wrong: words.filter(function (w) { return w !== ans; }) };
  } });

  // Compound words
  var COMPOUND = pairs('sun:flower|rain:bow|foot:ball|butter:fly|cup:cake|tooth:brush|snow:man|bed:room|star:fish|pan:cake|fire:fly|sea:shell|home:work|play:ground|rain:coat|book:shelf|tea:pot|hand:bag|sand:castle|class:room');
  QT.addSkill({ id: 'compound', subject: E, bands: [1, 2], gen: function (b, R) {
    var p = R.pick(COMPOUND);
    var ans = p[0] + p[1];
    var wrong = R.sample(COMPOUND, 3, [p]).map(function (q) { return R.chance(0.5) ? p[0] + q[1] : q[0] + p[1]; });
    wrong = wrong.filter(function (w, i) { return w !== ans && wrong.indexOf(w) === i && !COMPOUND.some(function (c) { return c[0] + c[1] === w; }); });
    if (wrong.length < 2) return null;
    return { key: 'comp:' + ans, prompt: 'Join the words:  ' + p[0] + ' + ' + p[1] + ' = ?', answer: ans, wrong: wrong.concat([p[1] + p[0]]).slice(0, 3) };
  } });

  // Collective nouns
  var COLLECT = pairs('lions:pride|fish:school|bees:swarm|cows:herd|wolves:pack|birds:flock|sheep:flock|ants:colony|puppies:litter|geese:gaggle|crows:murder|owls:parliament|whales:pod|ships:fleet|stars:galaxy|grapes:bunch|soldiers:army|monkeys:troop');
  QT.addSkill({ id: 'collective', subject: E, bands: [2, 3], gen: function (b, R) {
    var p = R.pick(COLLECT);
    var wrong = [];
    R.shuffle(COLLECT).forEach(function (q) { if (q[1] !== p[1] && wrong.indexOf(q[1]) < 0 && wrong.length < 3) wrong.push(q[1]); });
    return { key: 'coll:' + p[0], prompt: 'A group of ' + p[0] + ' is called a ...', answer: p[1], wrong: wrong };
  } });

  // Prefixes for opposites
  var PREFIX = pairs('happy:un|kind:un|tidy:un|lock:un|possible:im|patient:im|polite:im|legal:il|regular:ir|responsible:ir|honest:dis|agree:dis|appear:dis|like:dis|visible:in|correct:in|complete:in|fair:un|usual:un|mature:im');
  QT.addSkill({ id: 'prefix', subject: E, bands: [2, 3], gen: function (b, R) {
    var p = R.pick(PREFIX);
    var ans = p[1] + p[0];
    var wrong = ['un', 'dis', 'im', 'in', 'ir', 'il', 'non'].filter(function (x) { return x !== p[1]; }).map(function (x) { return x + p[0]; });
    return { key: 'pre:' + p[0], prompt: 'Make the opposite of "' + p[0] + '" by adding a prefix:', answer: ans, wrong: R.sample(wrong, 3) };
  } });

  // Banks: grammar, homophones, vocabulary meaning, punctuation
  QT.addBank('homophone', E, [2, 3], [
    ['I can ___ the sea from here.', 'see', 'sea', 'si', 'cee'],
    ['They put ___ coats on the hook.', 'their', 'there', "they're", 'thier'],
    ["___ going to the park later.", "They're", 'Their', 'There', 'Thier'],
    ['The cat is over ___.', 'there', 'their', "they're", 'thare'],
    ['I would like ___ cookies, please.', 'two', 'to', 'too', 'tow'],
    ['This soup is ___ hot to eat!', 'too', 'to', 'two', 'tow'],
    ['We walked ___ the shop.', 'to', 'too', 'two', 'toe'],
    ['The wind ___ the leaves away.', 'blew', 'blue', 'blow', 'bloo'],
    ['The sky is ___ on a sunny day.', 'blue', 'blew', 'bloo', 'blu'],
    ['Do you ___ the answer?', 'know', 'no', 'now', 'knoe'],
    ['There are seven days in a ___.', 'week', 'weak', 'wick', 'weke'],
    ['I ___ a letter to my grandma.', 'wrote', 'rote', 'root', 'wroat'],
    ['Please ___ the door.', 'close', 'clothes', 'cloze', 'clows'],
    ['The baby ___ a lot of milk.', 'ate', 'eight', 'eat', 'ait'],
    ['A ___ has a long trunk and big ears.', 'elephant', 'elefant', 'elephent', 'ellephant'],
    ['Can you ___ the music?', 'hear', 'here', 'heer', 'hare'],
    ['Come over ___ and sit down.', 'here', 'hear', 'heer', 'hair'],
    ['The ___ is shining brightly today.', 'sun', 'son', 'sunn', 'soon'],
    ['I bought a new pair of ___ for school.', 'shoes', 'shoos', 'shews', 'shose'],
    ["___ the dog's ball?", "Where's", 'Wears', 'Wheres', 'Were'],
    ['The shop sells bread and ___.', 'flour', 'flower', 'flor', 'flowr'],
    ['A rose is a beautiful ___.', 'flower', 'flour', 'flawer', 'flowar'],
    ['The ___ of the story was happy.', 'tale', 'tail', 'tayle', 'tell'],
    ['The dog wagged its ___.', 'tail', 'tale', 'tial', 'tall'],
    ["It's ___ turn to play.", 'your', "you're", 'yore', 'yor'],
    ["___ my best friend.", "You're", 'Your', 'Yore', 'Youre'],
    ['The dog hurt ___ paw.', 'its', "it's", 'its\'', 'itz'],
    ["___ raining outside.", "It's", 'Its', "Its'", 'Itz']
  ], 1.2);

  QT.addBank('grammar', E, [1, 2, 3], [
    ['Which sentence is correct?', 'She is my sister.', 'She are my sister.', 'She am my sister.', 'She be my sister.'],
    ['Which sentence is correct?', 'They were playing outside.', 'They was playing outside.', 'They is playing outside.', 'They am playing outside.'],
    ['Which sentence is correct?', 'I have two brothers.', 'I has two brothers.', 'I haves two brothers.', 'I having two brothers.'],
    ['Which sentence is correct?', 'He goes to school by bus.', 'He go to school by bus.', 'He going to school by bus.', 'He gos to school by bus.'],
    ['Which sentence is correct?', 'We saw a big elephant.', 'We seen a big elephant.', 'We see a big elephant yesterday.', 'We seed a big elephant.'],
    ['Which sentence needs a question mark?', 'Where is my bag', 'My bag is here', 'Put the bag down', 'I like my bag'],
    ['Which sentence is written correctly?', 'My friend Sam lives in London.', 'my friend sam lives in london.', 'My friend sam lives in London.', 'my Friend Sam lives in London.'],
    ['Which word should start with a capital letter?', 'monday', 'apple', 'table', 'happy'],
    ['Choose the best word: "I have ___ umbrella."', 'an', 'a', 'the a', 'two'],
    ['Choose the best word: "She is ___ than her brother."', 'taller', 'tall', 'tallest', 'more tall'],
    ['Choose the best word: "This is the ___ day of my life!"', 'best', 'good', 'better', 'goodest'],
    ['Choose the best word: "There aren\'t ___ apples left."', 'any', 'some', 'no', 'none'],
    ['Choose the best word: "I ___ my homework already."', 'have finished', 'has finished', 'finishing', 'have finish'],
    ['Choose the best word: "If it rains, we ___ stay inside."', 'will', 'was', 'were', 'did'],
    ['Which is a full sentence?', 'The dog barked loudly.', 'The big brown dog.', 'Barked loudly at.', 'Because the dog.'],
    ['Which punctuation ends an exclamation?', '!', '?', ',', ';'],
    ['Which word joins two ideas: "I was hungry ___ I ate a sandwich."', 'so', 'but', 'or', 'if'],
    ['Which word joins two ideas: "I like tea ___ I don\'t like coffee."', 'but', 'so', 'because', 'and so'],
    ['Choose the correct word: "Neither Tom nor Ann ___ here."', 'is', 'are', 'were', 'be'],
    ['Choose the correct word: "Each of the students ___ a book."', 'has', 'have', 'having', 'are having'],
    ['Which sentence uses the apostrophe correctly?', "The girl's coat is red.", "The girls' coat's is red.", "The girl coat's is red.", "The girl's coat's is red."],
    ['Which word is a pronoun?', 'she', 'run', 'green', 'quickly'],
    ['Which word is a preposition?', 'under', 'jump', 'happy', 'slowly'],
    ['"The cake was eaten by the children." This sentence is in the ...', 'passive voice', 'active voice', 'future tense', 'question form'],
    ['Which sentence uses commas correctly?', 'I bought apples, pears and grapes.', 'I bought, apples pears and grapes.', 'I bought apples pears, and, grapes.', 'I, bought apples pears and grapes.']
  ], 1.2);

  QT.addBank('vocab', E, [2, 3], [
    ['What does "enormous" mean?', 'very big', 'very small', 'very fast', 'very old'],
    ['What does "fragile" mean?', 'easily broken', 'very heavy', 'very loud', 'full of water'],
    ['What does "nocturnal" mean?', 'active at night', 'lives in water', 'eats only plants', 'very colourful'],
    ['What does "ancient" mean?', 'very old', 'very new', 'very tall', 'very far'],
    ['What does "curious" mean?', 'wanting to know things', 'very tired', 'feeling angry', 'not hungry'],
    ['What does "exhausted" mean?', 'very tired', 'very excited', 'very hungry', 'very cold'],
    ['What does "generous" mean?', 'happy to give and share', 'very rich', 'always late', 'very shy'],
    ['What does "transparent" mean?', 'you can see through it', 'it is very heavy', 'it shines in the dark', 'it is very soft'],
    ['What does "predator" mean?', 'an animal that hunts others', 'an animal that eats plants', 'a baby animal', 'a pet animal'],
    ['What does "vanish" mean?', 'disappear', 'appear', 'grow', 'shout'],
    ['What does "fierce" mean?', 'wild and angry', 'calm and gentle', 'slow and sleepy', 'small and cute'],
    ['What does "cautious" mean?', 'careful', 'careless', 'cheerful', 'clever'],
    ['What does "drowsy" mean?', 'sleepy', 'thirsty', 'dusty', 'noisy'],
    ['What does "habitat" mean?', 'the natural home of an animal or plant', 'a kind of hat', 'a bad habit', 'a type of food'],
    ['What does "evaporate" mean?', 'turn from liquid into gas', 'turn from gas into liquid', 'freeze into ice', 'melt into water'],
    ['What does "reluctant" mean?', 'not wanting to do something', 'very keen', 'very quick', 'very proud'],
    ['What does "obstacle" mean?', 'something in the way', 'a musical instrument', 'a kind of tool', 'a short holiday'],
    ['What does "abundant" mean?', 'more than enough', 'not enough', 'very small', 'very far away'],
    ['What does "consume" mean?', 'eat or use up', 'build', 'throw away', 'count'],
    ['What does "inhabitant" mean?', 'someone who lives in a place', 'a visitor', 'a guard', 'a builder'],
    ['What does "precise" mean?', 'exact', 'rough', 'pretty', 'slow'],
    ['What does "illuminate" mean?', 'light up', 'cover up', 'break up', 'clean up'],
    ['What does "migrate" mean?', 'move to another place for a season', 'build a nest', 'sleep through winter', 'change colour'],
    ['What does "hibernate" mean?', 'sleep through the winter', 'fly south', 'hunt at night', 'live in a group'],
    ['What does "summit" mean?', 'the top of a mountain', 'the bottom of a valley', 'a river bank', 'a deep cave'],
    ['What does "punctual" mean?', 'on time', 'very late', 'very polite', 'very tidy'],
    ['What does "vacant" mean?', 'empty', 'crowded', 'noisy', 'dirty'],
    ['What does "fortunate" mean?', 'lucky', 'unhappy', 'strong', 'famous']
  ], 1.2);
})(typeof window !== 'undefined' ? window : globalThis);
