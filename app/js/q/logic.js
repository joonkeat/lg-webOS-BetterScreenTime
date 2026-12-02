/* Logic & puzzles: patterns, sequences, odd one out, analogies, reasoning. */
(function (root) {
  'use strict';
  var QT = root.QT;
  var S = QT.svg;
  var LG = 'logic';

  // Shape/colour patterns with a picture
  QT.addSkill({ id: 'shapepattern', subject: LG, bands: [0, 1], weight: 1.3, gen: function (b, R) {
    var shapes = ['circle', 'square', 'triangle', 'star', 'heart'];
    var colors = ['red', 'blue', 'green', 'yellow', 'purple'];
    var unitLen = R.pick(b === 0 ? [2, 2, 3] : [2, 3, 3, 4]);
    var unit = [];
    var varyShape = R.chance(0.5);
    var baseShape = R.pick(shapes), baseColor = R.pick(colors);
    var picksS = R.sample(shapes, 3), picksC = R.sample(colors, 3);
    var patterns = { 2: [[0, 1]], 3: [[0, 1, 2], [0, 0, 1]], 4: [[0, 0, 1, 1], [0, 1, 2, 1]] };
    var pat = R.pick(patterns[unitLen]);
    pat.forEach(function (k) { unit.push(varyShape ? { shape: picksS[k], color: baseColor } : { shape: baseShape, color: picksC[k] }); });
    var total = unitLen === 2 ? 6 : unitLen === 3 ? 6 : 7;
    if (unitLen === 4) total = 7;
    var seq = [];
    for (var i = 0; i < total; i++) seq.push(unit[i % unitLen]);
    var next = unit[total % unitLen];
    var name = function (it) { return it.color + ' ' + it.shape; };
    var all = [];
    (varyShape ? picksS : picksC).forEach(function (v) { all.push(varyShape ? { shape: v, color: baseColor } : { shape: baseShape, color: v }); });
    var extra = varyShape ? { shape: R.pick(shapes.filter(function (s) { return picksS.indexOf(s) < 0; })), color: baseColor } : { shape: baseShape, color: R.pick(colors.filter(function (c) { return picksC.indexOf(c) < 0; })) };
    all.push(extra);
    var wrong = all.map(name).filter(function (n, i, a) { return n !== name(next) && a.indexOf(n) === i; });
    return { key: 'spat:' + seq.map(name).join(','), prompt: 'What comes next in the pattern?', picture: S.pattern(seq.concat([null])), answer: name(next), wrong: wrong.slice(0, 3) };
  } });

  // Number sequences
  QT.addSkill({ id: 'numpattern', subject: LG, bands: [1, 2, 3], weight: 1.2, gen: function (b, R) {
    var kind = R.pick(b === 1 ? ['add', 'sub'] : b === 2 ? ['add', 'sub', 'mul', 'alt'] : ['add', 'mul', 'alt', 'square', 'fib', 'grow']);
    var seq = [], a, d, i;
    if (kind === 'add') { a = R.int(1, 20); d = R.int(2, b === 1 ? 5 : 12); for (i = 0; i < 5; i++) seq.push(a + i * d); }
    else if (kind === 'sub') { d = R.int(2, b === 1 ? 5 : 9); a = d * 6 + R.int(0, 20); for (i = 0; i < 5; i++) seq.push(a - i * d); }
    else if (kind === 'mul') { a = R.int(1, 5); d = R.pick([2, 3]); for (i = 0; i < 5; i++) seq.push(a * Math.pow(d, i)); }
    else if (kind === 'alt') { a = R.int(1, 10); var p = R.int(2, 6), q = R.int(1, 5); seq.push(a); for (i = 1; i < 5; i++) seq.push(seq[i - 1] + (i % 2 ? p : q)); }
    else if (kind === 'square') { a = R.int(1, 5); for (i = 0; i < 5; i++) seq.push((a + i) * (a + i)); }
    else if (kind === 'fib') { a = R.int(1, 3); var c = R.int(a, a + 3); seq = [a, c]; for (i = 2; i < 5; i++) seq.push(seq[i - 1] + seq[i - 2]); }
    else { a = R.int(1, 10); seq.push(a); for (i = 1; i < 5; i++) seq.push(seq[i - 1] + i); }
    var ans = seq.pop();
    var explain = { add: 'Add ' + d + ' each time.', sub: 'Take away ' + d + ' each time.', mul: 'Multiply by ' + d + ' each time.', alt: 'The jumps take turns.', square: 'These are square numbers.', fib: 'Add the two numbers before.', grow: 'The jump grows by 1 each time.' }[kind];
    return { key: 'npat:' + seq.join(','), prompt: 'What comes next?    ' + seq.map(QT.fmt).join(',  ') + ',  ___', answer: QT.fmt(ans), wrong: QT.nearNumbers(R, ans, { min: 0 }).map(QT.fmt), explain: explain };
  } });

  // Letter sequences
  QT.addSkill({ id: 'letterpattern', subject: LG, bands: [2, 3], gen: function (b, R) {
    var A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    var step = R.pick(b === 2 ? [1, 2] : [2, 3, -1, -2]);
    // leave room around the answer for distractors
    var start = step > 0 ? R.int(0, 21 - step * 4) : R.int(4 - step * 4, 25);
    var seq = [];
    for (var i = 0; i < 4; i++) seq.push(A[start + i * step]);
    var ans = A[start + 4 * step];
    var ai = start + 4 * step;
    var wrong = [1, -1, 2, -2, 3, -3, 4].map(function (o) { return A[ai + o]; }).filter(function (x, i, arr) { return x && x !== ans && arr.indexOf(x) === i && seq.indexOf(x) < 0; });
    return { key: 'lpat:' + seq.join(''), prompt: 'Which letter comes next?    ' + seq.join(',  ') + ',  ___', answer: ans, wrong: wrong.slice(0, 3) };
  } });

  // Odd one out
  var CATS = {
    fruits: QT.list('apple|banana|mango|orange|grape|pineapple|cherry|pear|papaya|watermelon'),
    vegetables: QT.list('carrot|potato|onion|cabbage|broccoli|pumpkin|cucumber|spinach|pea|corn'),
    animals: QT.list('dog|lion|rabbit|horse|tiger|elephant|monkey|cow|giraffe|bear'),
    colours: QT.list('red|blue|green|yellow|purple|orange|pink|brown|white|black'),
    vehicles: QT.list('car|bus|train|bicycle|truck|boat|plane|motorbike|tuk-tuk|helicopter'),
    clothes: QT.list('shirt|socks|hat|jacket|dress|shorts|scarf|gloves|skirt|jeans'),
    shapes: QT.list('circle|square|triangle|rectangle|oval|hexagon|pentagon|star'),
    body: QT.list('arm|leg|nose|ear|hand|knee|elbow|foot|chin|shoulder'),
    furniture: QT.list('chair|table|sofa|bed|desk|cupboard|shelf|stool|bench|wardrobe'),
    instruments: QT.list('piano|guitar|drum|violin|flute|trumpet|harp|cello|xylophone|tambourine'),
    weather: QT.list('rain|snow|wind|fog|hail|thunder|sunshine|storm'),
    planets: QT.list('Mercury|Venus|Earth|Mars|Jupiter|Saturn|Uranus|Neptune'),
    sports: QT.list('football|tennis|swimming|basketball|badminton|volleyball|running|cycling')
  };
  var CAT_KEYS = Object.keys(CATS);
  QT.addSkill({ id: 'oddoneout', subject: LG, bands: [0, 1, 2, 3], weight: 1.2, gen: function (b, R) {
    var keys = b === 0 ? ['fruits', 'animals', 'colours', 'vehicles', 'clothes', 'shapes', 'body'] : CAT_KEYS;
    var k = R.pick(keys);
    var ok = R.sample(CATS[k], 3);
    var other = R.pick(keys.filter(function (x) { return x !== k && !(k === 'colours' && x === 'fruits') && !(k === 'fruits' && x === 'colours'); }));
    var odd = R.pick(CATS[other].filter(function (w) { return ok.indexOf(w) < 0 && CATS[k].indexOf(w) < 0; }));
    return { key: 'odd:' + ok.slice().sort().join(',') + odd, prompt: 'Which one does NOT belong with the others?', answer: odd, wrong: ok, explain: 'The others are all ' + k + '.' };
  } });

  // Analogies
  var ANALOGY = [
    ['bird', 'fly', 'fish', 'swim'], ['hot', 'cold', 'up', 'down'], ['puppy', 'dog', 'kitten', 'cat'], ['hand', 'glove', 'foot', 'sock'],
    ['day', 'night', 'black', 'white'], ['eye', 'see', 'ear', 'hear'], ['cow', 'milk', 'hen', 'egg'], ['bee', 'hive', 'bird', 'nest'],
    ['pen', 'write', 'knife', 'cut'], ['big', 'bigger', 'small', 'smaller'], ['one', 'first', 'two', 'second'], ['summer', 'hot', 'winter', 'cold'],
    ['book', 'read', 'song', 'sing'], ['doctor', 'hospital', 'teacher', 'school'], ['grass', 'green', 'sky', 'blue'], ['lion', 'roar', 'dog', 'bark'],
    ['finger', 'hand', 'toe', 'foot'], ['water', 'drink', 'bread', 'eat'], ['tree', 'forest', 'star', 'galaxy'], ['caterpillar', 'butterfly', 'tadpole', 'frog'],
    ['hammer', 'nail', 'screwdriver', 'screw'], ['paint', 'artist', 'music', 'musician'], ['ice', 'cold', 'fire', 'hot'], ['Monday', 'Tuesday', 'Saturday', 'Sunday'],
    ['author', 'book', 'composer', 'music'], ['chick', 'hen', 'calf', 'cow'], ['wheel', 'car', 'wing', 'plane'], ['pilot', 'plane', 'captain', 'ship']
  ];
  QT.addSkill({ id: 'analogy', subject: LG, bands: [1, 2, 3], gen: function (b, R) {
    var a = R.pick(ANALOGY);
    var pool = [];
    ANALOGY.forEach(function (x) { if (x !== a) pool.push(x[1], x[3]); });
    pool = pool.filter(function (w, i) { return pool.indexOf(w) === i && a.indexOf(w) < 0; });
    var wrong = R.sample(pool, 2);
    wrong.push(a[1]);
    return { key: 'anal:' + a.join(','), prompt: QT.cap(a[0]) + ' is to ' + a[1] + ' as ' + a[2] + ' is to ...?', answer: a[3], wrong: wrong.filter(function (w, i) { return wrong.indexOf(w) === i && w !== a[3]; }) };
  } });

  // Ordering (taller/older/faster) reasoning
  var NAMES = QT.list('Ana|Ben|Chan|Dara|Eli|Fay|Gus|Hana|Ivan|Jia|Kim|Lena|Mo|Nia|Omar|Pia');
  QT.addSkill({ id: 'ordering', subject: LG, bands: [2, 3], weight: 1.2, gen: function (b, R) {
    var adj = R.pick([['taller', 'tallest', 'shortest'], ['older', 'oldest', 'youngest'], ['faster', 'fastest', 'slowest'], ['heavier', 'heaviest', 'lightest']]);
    var n = b === 2 ? 3 : R.pick([3, 4]);
    var people = R.sample(NAMES, n); // people[0] is most
    var facts = [];
    for (var i = 0; i < n - 1; i++) facts.push(people[i] + ' is ' + adj[0] + ' than ' + people[i + 1] + '.');
    facts = R.shuffle(facts);
    var most = R.chance(0.5);
    var ans = most ? people[0] : people[n - 1];
    return { key: 'order:' + people.join(',') + most, prompt: facts.join(' ') + '  Who is the ' + (most ? adj[1] : adj[2]) + '?', answer: ans, wrong: people.filter(function (p) { return p !== ans; }) };
  } });

  // Legs counting
  QT.addSkill({ id: 'legs', subject: LG, bands: [1, 2], gen: function (b, R) {
    var animals = [['dogs', 4], ['chickens', 2], ['spiders', 8], ['ants', 6], ['cats', 4], ['ducks', 2], ['horses', 4], ['beetles', 6]];
    if (b === 1) {
      var a = R.pick(animals), n = R.int(2, 4);
      return { key: 'legs:' + a[0] + n, prompt: 'How many legs do ' + n + ' ' + a[0] + ' have altogether?', answer: String(a[1] * n), wrong: QT.nearNumbers(R, a[1] * n, { min: 1, step: a[1] === 2 ? 2 : 4 }).map(String) };
    }
    var p = R.sample(animals, 2), x = R.int(2, 5), y = R.int(2, 5);
    var total = p[0][1] * x + p[1][1] * y;
    return { key: 'legs2:' + p[0][0] + x + p[1][0] + y, prompt: 'A farm has ' + x + ' ' + p[0][0] + ' and ' + y + ' ' + p[1][0] + '. How many legs are there altogether?', answer: String(total), wrong: QT.nearNumbers(R, total, { min: 1, step: 2 }).map(String) };
  } });

  QT.addBank('riddles', LG, [1, 2, 3], [
    ['What has hands but cannot clap?', 'a clock', 'a tree', 'a chair', 'a fish'],
    ['What has keys but cannot open locks?', 'a piano', 'a door', 'a car', 'a box'],
    ['What gets wetter the more it dries?', 'a towel', 'a sponge cake', 'the sun', 'a rock'],
    ['What has a neck but no head?', 'a bottle', 'a giraffe', 'a snake', 'a shirt button'],
    ['What goes up but never comes down?', 'your age', 'a ball', 'a bird', 'rain'],
    ['What has legs but cannot walk?', 'a table', 'a dog', 'a spider', 'a baby'],
    ['What can you catch but not throw?', 'a cold', 'a ball', 'a fish', 'a stick'],
    ['What has one eye but cannot see?', 'a needle', 'a pirate', 'a cyclops', 'a camera'],
    ['What is full of holes but still holds water?', 'a sponge', 'a bucket', 'a cup', 'a bottle'],
    ['The more you take, the more you leave behind. What are they?', 'footsteps', 'cookies', 'photos', 'coins'],
    ['If you have 3 apples and take away 2, how many do YOU have?', '2', '1', '3', '0'],
    ['A farmer has 5 sheep. All but 2 run away. How many are left?', '2', '3', '5', '0'],
    ["Mary's mother has three children: April, May and ...?", 'Mary', 'June', 'July', 'March'],
    ['Which weighs more: a kilogram of feathers or a kilogram of rocks?', 'they weigh the same', 'the rocks', 'the feathers', 'it depends on the day'],
    ['How many months have 28 days?', 'all 12', '1', '2', '6'],
    ['What comes once in a minute, twice in a moment, but never in a thousand years?', 'the letter M', 'the letter T', 'a second', 'the moon'],
    ['I am an odd number. Take away one letter and I become even. What am I?', 'seven', 'three', 'five', 'nine'],
    ['A rooster lays an egg on a roof. Which way does it roll?', 'roosters do not lay eggs', 'to the left', 'to the right', 'straight down'],
    ['If there are 6 apples and you take away 4, how many do you have?', '4', '2', '6', '10'],
    ['What has to be broken before you can use it?', 'an egg', 'a pencil', 'a ball', 'a book']
  ]);
})(typeof window !== 'undefined' ? window : globalThis);
