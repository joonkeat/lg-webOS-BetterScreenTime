/* General knowledge: days, months, colours, jobs, geography, world facts. */
(function (root) {
  'use strict';
  var QT = root.QT;
  var G = 'general';

  var DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  QT.addSkill({ id: 'days', subject: G, bands: [0, 1, 2], gen: function (b, R) {
    var i = R.int(0, 6);
    var after = R.chance(0.5);
    var step = b >= 2 ? R.int(2, 5) : 1;
    var ans = DAYS[((after ? i + step : i - step) % 7 + 7) % 7];
    var prompt = step === 1
      ? 'What day comes ' + (after ? 'after' : 'before') + ' ' + DAYS[i] + '?'
      : 'If today is ' + DAYS[i] + ', what day was it ' + step + ' days ' + (after ? 'from now' : 'ago') + '?';
    if (step > 1 && after) prompt = 'If today is ' + DAYS[i] + ', what day will it be in ' + step + ' days?';
    return { key: 'days:' + i + after + step, prompt: prompt, answer: ans, wrong: R.sample(DAYS, 3, [ans, DAYS[i]]) };
  } });

  QT.addSkill({ id: 'months', subject: G, bands: [1, 2, 3], gen: function (b, R) {
    var i = R.int(0, 11);
    var step = b === 1 ? 1 : R.int(1, 4);
    var after = R.chance(0.6);
    var ans = MONTHS[((after ? i + step : i - step) % 12 + 12) % 12];
    var prompt = step === 1 ? 'Which month comes ' + (after ? 'after' : 'before') + ' ' + MONTHS[i] + '?' : 'Which month is ' + step + ' months ' + (after ? 'after' : 'before') + ' ' + MONTHS[i] + '?';
    return { key: 'months:' + i + after + step, prompt: prompt, answer: ans, wrong: R.sample(MONTHS, 3, [ans, MONTHS[i]]) };
  } });

  QT.addBank('colours', G, [0, 1], [
    ['What colour do you get when you mix RED and YELLOW?', 'orange', 'green', 'purple', 'brown'],
    ['What colour do you get when you mix BLUE and YELLOW?', 'green', 'orange', 'purple', 'pink'],
    ['What colour do you get when you mix RED and BLUE?', 'purple', 'green', 'orange', 'yellow'],
    ['What colour do you get when you mix RED and WHITE?', 'pink', 'brown', 'blue', 'green'],
    ['What colour is a ripe banana?', 'yellow', 'blue', 'red', 'purple'],
    ['What colour is the sky on a sunny day?', 'blue', 'green', 'orange', 'brown'],
    ['What colour is grass?', 'green', 'red', 'white', 'blue'],
    ['What colour is snow?', 'white', 'black', 'green', 'orange'],
    ['What colour does a traffic light show when you must STOP?', 'red', 'green', 'blue', 'white'],
    ['What colour does a traffic light show when you can GO?', 'green', 'red', 'purple', 'black'],
    ['What colour is a carrot?', 'orange', 'blue', 'purple', 'white']
  ]);

  QT.addBank('jobs', G, [0, 1], [
    ['Who helps you when you are sick?', 'a doctor', 'a pilot', 'a baker', 'a farmer'],
    ['Who puts out fires?', 'a firefighter', 'a teacher', 'a chef', 'a dentist'],
    ['Who flies an aeroplane?', 'a pilot', 'a farmer', 'a nurse', 'a builder'],
    ['Who grows food on a farm?', 'a farmer', 'a pilot', 'a dentist', 'a police officer'],
    ['Who looks after your teeth?', 'a dentist', 'a vet', 'a chef', 'a firefighter'],
    ['Who looks after sick animals?', 'a vet', 'a dentist', 'a pilot', 'a teacher'],
    ['Who cooks food in a restaurant?', 'a chef', 'a pilot', 'a vet', 'a farmer'],
    ['Who bakes bread?', 'a baker', 'a builder', 'a dentist', 'a pilot'],
    ['Who helps you learn at school?', 'a teacher', 'a firefighter', 'a farmer', 'a pilot'],
    ['Who builds houses?', 'a builder', 'a doctor', 'a chef', 'a vet'],
    ['Who goes into space?', 'an astronaut', 'a baker', 'a dentist', 'a farmer'],
    ['Who catches fish from the sea?', 'a fisherman', 'a pilot', 'a teacher', 'a baker']
  ]);

  QT.addBank('timefacts', G, [1, 2], [
    ['How many days are in a week?', '7', '5', '10', '12'],
    ['How many months are in a year?', '12', '10', '7', '52'],
    ['How many minutes are in an hour?', '60', '100', '30', '24'],
    ['How many hours are in a day?', '24', '12', '60', '7'],
    ['How many seconds are in a minute?', '60', '100', '10', '30'],
    ['How many days are in a year (not a leap year)?', '365', '360', '300', '366'],
    ['How many weeks are in a year?', '52', '12', '48', '365'],
    ['Which month has the fewest days?', 'February', 'January', 'June', 'December'],
    ['How many days are in a leap year?', '366', '365', '364', '360'],
    ['How many days does September have?', '30', '31', '28', '29'],
    ['Which is the first month of the year?', 'January', 'December', 'March', 'June'],
    ['How many years are in a century?', '100', '10', '1000', '50'],
    ['How many years are in a decade?', '10', '100', '12', '5']
  ]);

  // country | capital | continent
  var COUNTRIES = [
    'Cambodia|Phnom Penh|Asia', 'Thailand|Bangkok|Asia', 'Vietnam|Hanoi|Asia', 'Laos|Vientiane|Asia', 'Malaysia|Kuala Lumpur|Asia',
    'Singapore|Singapore|Asia', 'Indonesia|Jakarta|Asia', 'Philippines|Manila|Asia', 'Japan|Tokyo|Asia', 'China|Beijing|Asia',
    'South Korea|Seoul|Asia', 'India|New Delhi|Asia', 'Myanmar|Naypyidaw|Asia', 'Nepal|Kathmandu|Asia', 'Saudi Arabia|Riyadh|Asia',
    'France|Paris|Europe', 'United Kingdom|London|Europe', 'Germany|Berlin|Europe', 'Italy|Rome|Europe', 'Spain|Madrid|Europe',
    'Portugal|Lisbon|Europe', 'Greece|Athens|Europe', 'Netherlands|Amsterdam|Europe', 'Norway|Oslo|Europe', 'Sweden|Stockholm|Europe',
    'Ireland|Dublin|Europe', 'Poland|Warsaw|Europe', 'Russia|Moscow|Europe', 'Egypt|Cairo|Africa', 'Kenya|Nairobi|Africa',
    'Nigeria|Abuja|Africa', 'Morocco|Rabat|Africa', 'Ghana|Accra|Africa', 'Ethiopia|Addis Ababa|Africa', 'United States|Washington, D.C.|North America',
    'Canada|Ottawa|North America', 'Mexico|Mexico City|North America', 'Cuba|Havana|North America', 'Brazil|Brasília|South America', 'Argentina|Buenos Aires|South America',
    'Peru|Lima|South America', 'Chile|Santiago|South America', 'Colombia|Bogotá|South America', 'Australia|Canberra|Oceania', 'New Zealand|Wellington|Oceania'
  ].map(function (r) { var p = r.split('|'); return { country: p[0], capital: p[1], continent: p[2] }; });
  var CONTINENTS = ['Asia', 'Europe', 'Africa', 'North America', 'South America', 'Oceania', 'Antarctica'];

  QT.addSkill({ id: 'capital', subject: G, bands: [2, 3], weight: 1.2, gen: function (b, R) {
    var pool = b === 2 ? COUNTRIES.filter(function (c) { return ['Cambodia', 'Thailand', 'Vietnam', 'Japan', 'China', 'France', 'United Kingdom', 'Italy', 'Spain', 'Egypt', 'United States', 'Russia', 'Australia', 'South Korea', 'Malaysia', 'Germany', 'Greece', 'Mexico', 'Laos', 'Philippines'].indexOf(c.country) >= 0; }) : COUNTRIES;
    pool = pool.filter(function (x) { return x.capital !== x.country; });
    var c = R.pick(pool);
    var wrong = R.sample(COUNTRIES, 3, [c]).map(function (x) { return x.capital; });
    return { key: 'cap:' + c.country, prompt: 'What is the capital city of ' + c.country + '?', answer: c.capital, wrong: wrong };
  } });
  QT.addSkill({ id: 'continent', subject: G, bands: [2, 3], gen: function (b, R) {
    // Russia spans Europe and Asia, so leave it out of this one.
    var c = R.pick(COUNTRIES.filter(function (x) { return x.country !== 'Russia'; }));
    return { key: 'cont:' + c.country, prompt: 'Which continent is ' + c.country + ' in?', answer: c.continent, wrong: R.sample(CONTINENTS, 3, [c.continent]) };
  } });

  QT.addBank('world', G, [1, 2, 3], [
    ['What is the largest ocean on Earth?', 'Pacific Ocean', 'Atlantic Ocean', 'Indian Ocean', 'Arctic Ocean'],
    ['What is the tallest mountain in the world?', 'Mount Everest', 'Mount Fuji', 'Mount Kilimanjaro', 'Mont Blanc'],
    ['What is the largest continent?', 'Asia', 'Africa', 'Europe', 'Oceania'],
    ['Which continent is the coldest?', 'Antarctica', 'Europe', 'Asia', 'Africa'],
    ['What is the biggest hot desert in the world?', 'the Sahara', 'the Gobi', 'the Kalahari', 'the Atacama'],
    ['Which is the largest country by area?', 'Russia', 'China', 'Brazil', 'Australia'],
    ['Which big river flows through Cambodia, Laos and Vietnam?', 'the Mekong', 'the Nile', 'the Amazon', 'the Thames'],
    ['In which country is Angkor Wat?', 'Cambodia', 'Thailand', 'India', 'Japan'],
    ['In which country is the Great Wall?', 'China', 'Japan', 'India', 'Egypt'],
    ['In which city is the Eiffel Tower?', 'Paris', 'London', 'Rome', 'Madrid'],
    ['In which country are the Great Pyramids of Giza?', 'Egypt', 'Mexico', 'Peru', 'Greece'],
    ['In which country is the Taj Mahal?', 'India', 'China', 'Thailand', 'Egypt'],
    ['Where is the Statue of Liberty?', 'New York', 'London', 'Paris', 'Sydney'],
    ['Where is the Sydney Opera House?', 'Australia', 'New Zealand', 'Canada', 'England'],
    ['How many continents are there?', '7', '5', '6', '9'],
    ['How many oceans are there?', '5', '3', '7', '4'],
    ['What is the largest lake in Cambodia?', 'Tonlé Sap', 'Lake Victoria', 'Lake Baikal', 'Lake Toba'],
    ['Which animal is the symbol of Australia and carries babies in a pouch?', 'kangaroo', 'panda', 'lion', 'elephant'],
    ['Which country is famous for pandas?', 'China', 'Brazil', 'Egypt', 'Canada'],
    ['What do we call a piece of land with water all around it?', 'an island', 'a valley', 'a desert', 'a hill'],
    ['What do we call a very large area of sand with little rain?', 'a desert', 'a forest', 'a lake', 'a swamp'],
    ['What is the line around the middle of Earth called?', 'the equator', 'the horizon', 'the axis', 'the border'],
    ['Which is the longest river in Asia?', 'the Yangtze', 'the Mekong', 'the Ganges', 'the Danube'],
    ['Which language has the most native speakers?', 'Mandarin Chinese', 'English', 'Spanish', 'French'],
    ['Which instrument has black and white keys?', 'piano', 'guitar', 'drum', 'violin'],
    ['How many players are on a football (soccer) team on the field?', '11', '9', '7', '15'],
    ['How often are the Summer Olympic Games held?', 'every 4 years', 'every year', 'every 2 years', 'every 10 years'],
    ['Which shape is a stop sign?', 'octagon', 'circle', 'triangle', 'square']
  ], 1.2);

  QT.addBank('safety', G, [0, 1], [
    ['What should you do before crossing the road?', 'stop, look and listen', 'run fast', 'close your eyes', 'look at your feet'],
    ['What should you wear when riding a bike?', 'a helmet', 'a party hat', 'sunglasses only', 'slippers'],
    ['What should you do before eating?', 'wash your hands', 'go to sleep', 'play in the mud', 'run around'],
    ['Where is the safest place to cross a road?', 'at a zebra crossing', 'between parked cars', 'on a bend', 'anywhere'],
    ['What do you do if you see a fire?', 'tell a grown-up straight away', 'try to touch it', 'hide in a cupboard', 'ignore it'],
    ['How many times a day should you brush your teeth?', 'twice', 'never', 'once a week', 'ten times'],
    ['What should you wear in a car?', 'a seat belt', 'a helmet', 'a raincoat', 'gloves'],
    ['What do you drink most to stay healthy?', 'water', 'soda', 'syrup', 'coffee']
  ]);
})(typeof window !== 'undefined' ? window : globalThis);
