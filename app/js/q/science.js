/* Science: animals, materials, space, body, plants, forces. Tables + banks. */
(function (root) {
  'use strict';
  var QT = root.QT;
  var SC = 'science';

  // name | group | diet (h/c/o or -) | habitat | baby | sound
  var ANIMALS = [
    'cow|mammal|h|farm|calf|moo', 'cat|mammal|c|-|kitten|meow', 'dog|mammal|-|-|puppy|woof', 'horse|mammal|h|farm|foal|neigh',
    'sheep|mammal|h|farm|lamb|baa', 'pig|mammal|o|farm|piglet|oink', 'duck|bird|o|pond|duckling|quack', 'chicken|bird|o|farm|chick|cluck',
    'lion|mammal|c|savanna|cub|roar', 'tiger|mammal|c|jungle|cub|-', 'elephant|mammal|h|savanna|calf|-', 'giraffe|mammal|h|savanna|calf|-',
    'zebra|mammal|h|savanna|foal|-', 'monkey|mammal|o|jungle|-|-', 'bear|mammal|o|forest|cub|growl', 'wolf|mammal|c|forest|pup|howl',
    'rabbit|mammal|h|-|kit|-', 'deer|mammal|h|forest|fawn|-', 'kangaroo|mammal|h|-|joey|-', 'koala|mammal|h|-|joey|-',
    'whale|mammal|c|ocean|calf|-', 'dolphin|mammal|c|ocean|calf|-', 'bat|mammal|-|-|pup|-', 'owl|bird|c|forest|owlet|hoot',
    'eagle|bird|c|-|eaglet|-', 'penguin|bird|c|ice|chick|-', 'parrot|bird|h|jungle|chick|-', 'ostrich|bird|o|savanna|chick|-',
    'shark|fish|c|ocean|pup|-', 'goldfish|fish|o|pond|fry|-', 'salmon|fish|c|-|fry|-', 'crocodile|reptile|c|river|hatchling|-',
    'snake|reptile|c|-|hatchling|hiss', 'turtle|reptile|o|-|hatchling|-', 'lizard|reptile|-|-|hatchling|-', 'frog|amphibian|c|pond|tadpole|croak',
    'toad|amphibian|c|-|tadpole|-', 'salamander|amphibian|c|-|-|-', 'butterfly|insect|h|-|caterpillar|-', 'bee|insect|h|-|larva|buzz',
    'ant|insect|-|-|-|-', 'beetle|insect|-|-|-|-', 'grasshopper|insect|h|-|-|-', 'mosquito|insect|-|-|-|-', 'camel|mammal|h|desert|calf|-',
    'polar bear|mammal|c|ice|cub|-', 'seal|mammal|c|ice|pup|-', 'hippo|mammal|h|river|calf|-', 'goat|mammal|h|farm|kid|-', 'mouse|mammal|o|-|pup|squeak',
    'gorilla|mammal|h|jungle|-|-', 'swan|bird|h|pond|cygnet|-', 'goose|bird|h|-|gosling|honk', 'tuna|fish|c|ocean|-|-', 'octopus|-|c|ocean|-|-'
  ].map(function (r) {
    var p = r.split('|');
    return { name: p[0], group: p[1], diet: p[2], home: p[3], baby: p[4], sound: p[5] };
  });
  var GROUPS = ['mammal', 'bird', 'fish', 'reptile', 'amphibian', 'insect'];
  var HOMES = { farm: 'on a farm', savanna: 'on the grassland (savanna)', jungle: 'in the jungle', forest: 'in the forest', ocean: 'in the ocean', pond: 'in or near a pond', ice: 'in icy, cold places', river: 'in or near a river', desert: 'in the desert' };
  function withField(f) { return ANIMALS.filter(function (a) { return a[f] && a[f] !== '-'; }); }

  QT.addSkill({ id: 'animalsound', subject: SC, bands: [0], gen: function (b, R) {
    var pool = withField('sound');
    var a = R.pick(pool);
    return { key: 'sound:' + a.name, prompt: 'Which animal says "' + a.sound + '"?', answer: a.name, wrong: R.sample(pool, 3, [a]).map(function (x) { return x.name; }) };
  } });
  QT.addSkill({ id: 'animalhome', subject: SC, bands: [0, 1], weight: 1.2, gen: function (b, R) {
    var pool = withField('home');
    var a = R.pick(pool);
    var wrong = R.sample(Object.keys(HOMES), 3, [a.home]).map(function (k) { return HOMES[k]; });
    return { key: 'home:' + a.name, prompt: 'Where does ' + QT.aOrAn(a.name) + ' usually live?', answer: HOMES[a.home], wrong: wrong };
  } });
  QT.addSkill({ id: 'animalbaby', subject: SC, bands: [1, 2], gen: function (b, R) {
    var pool = withField('baby');
    var a = R.pick(pool);
    var others = [];
    R.shuffle(pool).forEach(function (x) { if (x.baby !== a.baby && others.indexOf(x.baby) < 0 && others.length < 3) others.push(x.baby); });
    return { key: 'baby:' + a.name, prompt: 'What is a baby ' + a.name + ' called?', answer: a.baby, wrong: others };
  } });
  QT.addSkill({ id: 'animalgroup', subject: SC, bands: [1, 2, 3], weight: 1.2, gen: function (b, R) {
    var pool = ANIMALS.filter(function (a) { return GROUPS.indexOf(a.group) >= 0; });
    var a = R.pick(pool);
    return {
      key: 'group:' + a.name, prompt: 'What kind of animal is ' + QT.aOrAn(a.name) + '?', answer: a.group, wrong: R.sample(GROUPS, 3, [a.group]),
      explain: { mammal: 'Mammals have hair or fur and feed their babies milk.', bird: 'Birds have feathers and lay eggs.', fish: 'Fish live in water and breathe with gills.', reptile: 'Reptiles have dry, scaly skin.', amphibian: 'Amphibians start life in water and can later live on land.', insect: 'Insects have six legs and three body parts.' }[a.group]
    };
  } });
  QT.addSkill({ id: 'animaldiet', subject: SC, bands: [2, 3], gen: function (b, R) {
    var kinds = { h: ['herbivore', 'eats only plants'], c: ['carnivore', 'eats meat'], o: ['omnivore', 'eats plants and meat'] };
    var want = R.pick(['h', 'c']);
    // insects and whales make confusing examples here, so leave them out
    var clear = ANIMALS.filter(function (a) { return a.group !== 'insect' && a.name !== 'whale' && a.name !== 'parrot'; });
    var pool = clear.filter(function (a) { return a.diet === want; });
    var other = clear.filter(function (a) { return a.diet !== want && a.diet !== '-' && a.diet !== 'o'; });
    var a = R.pick(pool);
    return { key: 'diet:' + want + a.name, prompt: 'Which animal is a ' + kinds[want][0].toUpperCase() + ' (' + kinds[want][1] + ')?', answer: a.name, wrong: R.sample(other, 3).map(function (x) { return x.name; }) };
  } });
  QT.addSkill({ id: 'notgroup', subject: SC, bands: [2, 3], gen: function (b, R) {
    var g = R.pick(['mammal', 'bird', 'insect', 'reptile', 'fish']);
    var ins = ANIMALS.filter(function (a) { return a.group === g; });
    var outs = ANIMALS.filter(function (a) { return a.group !== g && a.group !== '-'; });
    var odd = R.pick(outs);
    return { key: 'notgrp:' + g + odd.name, prompt: 'Which one is NOT ' + QT.aOrAn(g) + '?', answer: odd.name, wrong: R.sample(ins, 3).map(function (x) { return x.name; }), explain: 'A ' + odd.name + ' is ' + QT.aOrAn(odd.group) + '.' };
  } });

  // States of matter
  var MATTER = { solid: QT.list('ice|rock|wood|a coin|a pencil|sand|a brick|a spoon|a book|chocolate bar'), liquid: QT.list('water|milk|juice|honey|cooking oil|rain|lemonade|shampoo|soup|vinegar'), gas: QT.list('steam|air|oxygen|helium in a balloon|carbon dioxide|water vapour') };
  QT.addSkill({ id: 'matter', subject: SC, bands: [1, 2], gen: function (b, R) {
    var st = R.pick(['solid', 'liquid', 'gas']);
    if (R.chance(0.5)) {
      var it = R.pick(MATTER[st]);
      return { key: 'matter:' + it, prompt: 'Is ' + it + ' a solid, a liquid or a gas?', answer: st, wrong: ['solid', 'liquid', 'gas'].filter(function (x) { return x !== st; }) };
    }
    var ans = R.pick(MATTER[st]);
    var wrong = [];
    ['solid', 'liquid', 'gas'].forEach(function (o) { if (o !== st) wrong.push(R.pick(MATTER[o])); });
    var o2 = R.pick(['solid', 'liquid', 'gas'].filter(function (x) { return x !== st; }));
    wrong.push(R.pick(MATTER[o2].filter(function (x) { return wrong.indexOf(x) < 0; })));
    return { key: 'matter2:' + st + ans, prompt: 'Which one is a ' + st.toUpperCase() + '?', answer: ans, wrong: wrong };
  } });

  var LIVING = QT.list('a tree|a dog|a mushroom|a bird|a flower|grass|a fish|a butterfly|a baby|a frog|a cactus|a worm');
  var NONLIVING = QT.list('a rock|a chair|a car|a cloud|a teddy bear|a cup|a shoe|a robot|a ball|a spoon|a book|a bicycle');
  QT.addSkill({ id: 'living', subject: SC, bands: [0, 1], gen: function (b, R) {
    var liv = R.chance(0.6);
    var ans = R.pick(liv ? LIVING : NONLIVING);
    return { key: 'living:' + liv + ans, prompt: 'Which one is ' + (liv ? 'a LIVING thing' : 'NOT alive') + '?', answer: ans, wrong: R.sample(liv ? NONLIVING : LIVING, 3) };
  } });

  var CONDUCT = QT.list('a copper wire|a steel spoon|an iron nail|aluminium foil|a metal key|a silver coin');
  var INSUL = QT.list('a rubber band|a plastic ruler|a wooden spoon|a glass marble|a cotton sock|a paper cup|a cork');
  QT.addSkill({ id: 'conductor', subject: SC, bands: [2, 3], gen: function (b, R) {
    var c = R.chance(0.6);
    var ans = R.pick(c ? CONDUCT : INSUL);
    return { key: 'cond:' + c + ans, prompt: 'Which one would let ELECTRICITY flow through it ' + (c ? 'easily' : '... NOT at all (an insulator)') + '?', answer: ans, wrong: R.sample(c ? INSUL : CONDUCT, 3), explain: 'Metals conduct electricity; rubber, plastic, wood and glass do not.' };
  } });
  QT.addSkill({ id: 'magnet', subject: SC, bands: [1, 2], gen: function (b, R) {
    var mag = QT.list('an iron nail|a steel paper clip|a steel pin|an iron key|a steel bottle cap');
    var non = QT.list('a plastic toy|a wooden block|a rubber eraser|a glass marble|a paper clip made of plastic|an aluminium can|a gold ring|a copper coin');
    var ans = R.pick(mag);
    return { key: 'mag:' + ans, prompt: 'Which object will a MAGNET pick up?', answer: ans, wrong: R.sample(non, 3), explain: 'Magnets attract iron and steel.' };
  } });

  var PLANETS = ['Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'];
  var ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
  QT.addSkill({ id: 'planetorder', subject: SC, bands: [2, 3], gen: function (b, R) {
    var i = R.int(0, 7);
    return { key: 'planet:' + i, prompt: 'Which planet is ' + ORD[i] + ' from the Sun?', answer: PLANETS[i], wrong: R.sample(PLANETS, 3, [PLANETS[i]]), explain: 'Order: ' + PLANETS.join(', ') + '.' };
  } });

  QT.addBank('science0', SC, [0, 1], [
    ['Which body part do you use to SMELL?', 'nose', 'ears', 'eyes', 'hands'],
    ['Which body part do you use to HEAR?', 'ears', 'nose', 'feet', 'mouth'],
    ['Which body part do you use to SEE?', 'eyes', 'ears', 'knees', 'nose'],
    ['Which body part do you use to TASTE?', 'tongue', 'elbow', 'ears', 'hair'],
    ['What do plants need to grow?', 'water and sunlight', 'chocolate and milk', 'toys and books', 'only darkness'],
    ['What falls from clouds when it rains?', 'water', 'sand', 'leaves', 'stones'],
    ['What do bees make?', 'honey', 'milk', 'bread', 'juice'],
    ['What gives us light during the day?', 'the Sun', 'the Moon', 'a lamp', 'the stars'],
    ['What do we call frozen water?', 'ice', 'steam', 'juice', 'rain'],
    ['What happens to ice when it gets warm?', 'it melts', 'it grows', 'it freezes', 'it sings'],
    ['How many legs does a spider have?', '8', '6', '4', '10'],
    ['How many legs does an insect have?', '6', '8', '4', '2'],
    ['Which animal can fly?', 'bird', 'dog', 'fish', 'snail'],
    ['What does a caterpillar turn into?', 'a butterfly', 'a bee', 'a frog', 'a bird'],
    ['What does a tadpole grow into?', 'a frog', 'a fish', 'a snake', 'a duck'],
    ['Where do fish breathe?', 'in water, with gills', 'on land, with lungs', 'in trees', 'in the sky'],
    ['What do cows give us?', 'milk', 'eggs', 'wool', 'honey'],
    ['What do sheep give us?', 'wool', 'eggs', 'honey', 'feathers'],
    ['What do hens lay?', 'eggs', 'milk', 'apples', 'stones'],
    ['Which season is usually the coldest?', 'winter', 'summer', 'spring', 'autumn'],
    ['What do we see in the sky at night?', 'the Moon and stars', 'the rainbow only', 'clouds of sand', 'the Sun'],
    ['What colour are most leaves?', 'green', 'blue', 'purple', 'black'],
    ['What do you need to brush your teeth?', 'a toothbrush', 'a hairbrush', 'a spoon', 'a pencil'],
    ['Which food is a fruit?', 'banana', 'carrot', 'bread', 'cheese'],
    ['Which food is a vegetable?', 'carrot', 'apple', 'cake', 'grape'],
    ['Which is the healthiest snack?', 'an apple', 'candy', 'chips', 'soda'],
    ['What part of the plant is under the ground?', 'the roots', 'the flower', 'the leaves', 'the fruit']
  ], 1.3);

  QT.addBank('science1', SC, [1, 2], [
    ['What does your heart do?', 'pumps blood around your body', 'helps you think', 'digests food', 'helps you see'],
    ['What do your lungs help you do?', 'breathe', 'walk', 'hear', 'taste'],
    ['What protects your brain?', 'your skull', 'your ribs', 'your skin only', 'your teeth'],
    ['Which part of a plant makes seeds?', 'the flower', 'the root', 'the stem', 'the soil'],
    ['What do roots do for a plant?', 'take in water from the soil', 'make the flowers smell', 'catch insects', 'make the leaves green'],
    ['What makes a shadow?', 'something blocking the light', 'a mirror', 'water', 'wind'],
    ['What is a pull that makes things fall to the ground?', 'gravity', 'magnetism', 'electricity', 'wind'],
    ['Which is a source of light?', 'a torch', 'a mirror', 'the Moon', 'a window'],
    ['Why can we see the Moon at night?', 'it reflects light from the Sun', 'it makes its own light', 'it is on fire', 'it is made of lamps'],
    ['How long does Earth take to go around the Sun?', 'about one year', 'one day', 'one week', 'one month'],
    ['How long does Earth take to spin around once?', 'one day', 'one year', 'one hour', 'one week'],
    ['What is the Sun?', 'a star', 'a planet', 'a moon', 'a comet'],
    ['Which planet do we live on?', 'Earth', 'Mars', 'Venus', 'Jupiter'],
    ['What is the largest planet?', 'Jupiter', 'Earth', 'Mars', 'Mercury'],
    ['Which planet is known as the Red Planet?', 'Mars', 'Venus', 'Saturn', 'Neptune'],
    ['Which planet is famous for its big bright rings?', 'Saturn', 'Mars', 'Mercury', 'Earth'],
    ['How many colours are in a rainbow?', '7', '5', '3', '10'],
    ['What do we use to measure temperature?', 'a thermometer', 'a ruler', 'a clock', 'a scale'],
    ['What happens to water when it is boiled?', 'it turns into steam', 'it turns into ice', 'it turns into sand', 'nothing'],
    ['Which material is waterproof?', 'plastic', 'paper', 'cotton', 'cardboard'],
    ['Which animal sleeps through the winter (hibernates)?', 'bear', 'cow', 'chicken', 'horse'],
    ['Where does a baby kangaroo live after it is born?', "in its mother's pouch", 'in a nest', 'in a hole', 'in the water'],
    ['What do we call animals that eat only plants?', 'herbivores', 'carnivores', 'omnivores', 'predators'],
    ['Which sense do you use when you touch something?', 'touch (feeling)', 'sight', 'hearing', 'smell'],
    ['Is a spider an insect?', 'No, it has 8 legs', 'Yes, it has 6 legs', 'Yes, it can fly', 'No, it is a fish'],
    ['Is a whale a fish?', 'No, it is a mammal', 'Yes, it lives in water', 'No, it is a bird', 'Yes, it has gills'],
    ['Is a bat a bird?', 'No, it is a mammal', 'Yes, it can fly', 'No, it is an insect', 'Yes, it has feathers'],
    ['What do we need to breathe in to live?', 'oxygen', 'smoke', 'helium', 'steam'],
    ['Which of these is a push?', 'kicking a ball', 'opening a drawer toward you', 'lifting a bag', 'pulling a rope']
  ], 1.3);

  QT.addBank('science2', SC, [2, 3], [
    ['At what temperature does water boil (at sea level)?', '100°C', '0°C', '50°C', '212°C'],
    ['At what temperature does water freeze?', '0°C', '100°C', '10°C', '−10°C'],
    ['What is the chemical formula for water?', 'H₂O', 'CO₂', 'O₂', 'NaCl'],
    ['What gas do plants take in from the air?', 'carbon dioxide', 'oxygen', 'helium', 'nitrogen only'],
    ['What gas do plants give out?', 'oxygen', 'carbon dioxide', 'smoke', 'helium'],
    ['What do plants make using sunlight?', 'their own food (sugar)', 'stones', 'soil', 'rain'],
    ['What is this process called: plants making food from sunlight?', 'photosynthesis', 'evaporation', 'digestion', 'condensation'],
    ['When water vapour cools and turns into droplets, it is called...', 'condensation', 'evaporation', 'melting', 'freezing'],
    ['When water is heated and turns into vapour, it is called...', 'evaporation', 'condensation', 'freezing', 'precipitation'],
    ['Rain, snow and hail are all types of...', 'precipitation', 'evaporation', 'erosion', 'photosynthesis'],
    ['Which travels faster?', 'light', 'sound', 'they are the same', 'neither moves'],
    ['Sound is made by...', 'vibrations', 'magnets', 'light', 'shadows'],
    ['Which force slows down a sliding object?', 'friction', 'gravity', 'magnetism', 'buoyancy'],
    ['How many bones does an adult human have?', '206', '106', '300', '52'],
    ['What is the largest organ of the human body?', 'the skin', 'the heart', 'the brain', 'the liver'],
    ['Which organ digests food?', 'the stomach', 'the lungs', 'the heart', 'the kidneys'],
    ['Which blood vessels carry blood away from the heart?', 'arteries', 'veins', 'nerves', 'muscles'],
    ['Which organ cleans (filters) the blood?', 'the kidneys', 'the lungs', 'the stomach', 'the bones'],
    ['What is the centre of an atom called?', 'the nucleus', 'the electron', 'the shell', 'the orbit'],
    ['A plant that is first in a food chain is called a...', 'producer', 'consumer', 'predator', 'decomposer'],
    ['An animal that hunts other animals is a...', 'predator', 'prey', 'producer', 'herbivore'],
    ['Which of these breaks down dead plants and animals?', 'fungi and bacteria', 'lions', 'rocks', 'sunlight'],
    ['Which planet is closest to the Sun?', 'Mercury', 'Venus', 'Earth', 'Mars'],
    ['Which planet is the hottest?', 'Venus', 'Mercury', 'Mars', 'Jupiter'],
    ['What causes day and night?', 'Earth spinning on its axis', 'Earth moving around the Sun', 'the Moon blocking the Sun', 'clouds'],
    ['What causes the seasons?', "the tilt of Earth's axis", 'the distance to the Moon', 'clouds', 'the size of the Sun'],
    ['What do we call a scientist who studies rocks?', 'a geologist', 'a biologist', 'an astronomer', 'a chemist'],
    ['What do we call a scientist who studies space?', 'an astronomer', 'a geologist', 'a botanist', 'a zoologist'],
    ['Which is a renewable energy source?', 'wind', 'coal', 'oil', 'natural gas'],
    ['What is the hard outer layer of Earth called?', 'the crust', 'the core', 'the mantle', 'the atmosphere'],
    ['What protects Earth and lets us breathe?', 'the atmosphere', 'the crust', 'the core', 'the Moon'],
    ['What is the boiling point of water in Fahrenheit?', '212°F', '100°F', '32°F', '180°F'],
    ['Which simple machine is a ramp?', 'an inclined plane', 'a pulley', 'a lever', 'a wheel'],
    ['A see-saw is an example of a...', 'lever', 'pulley', 'screw', 'wedge'],
    ['Which material is a good thermal insulator (keeps heat in)?', 'wool', 'copper', 'aluminium', 'iron'],
    ['What do we call animals without a backbone?', 'invertebrates', 'vertebrates', 'mammals', 'reptiles']
  ], 1.3);
})(typeof window !== 'undefined' ? window : globalThis);
