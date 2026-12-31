// Every fate, its colour and its front pages. {N} is the player's name.
export const FATES = [
  { id: 'rich', label: 'Rich', verdict: 'RICH', color: '#ffc93c', papers: [
    ['{N} IS RICH!', '400 cousins get in touch before lunch'],
    ['{N} BECOMES A MILLIONAIRE', 'Still splits the bill to the last coin'],
    ['{N} BUYS A YACHT', 'Lives nowhere near water'],
    ['MONEY FINDS {N}', 'Money says it was looking for somebody else'],
    ['{N} WINS THE LOTTERY', 'Ticket was bought by accident, along with some gum']] },
  { id: 'love', label: 'True love', verdict: 'TRUE LOVE', color: '#ff5d73', papers: [
    ['{N} FINDS TRUE LOVE', "It's a dog. Everyone agrees it was the right choice"],
    ['{N} IS IN LOVE', 'Friends beg for one conversation about anything else'],
    ['LOVE AT FIRST SIGHT FOR {N}', 'Second sight reportedly also fine'],
    ['{N} MEETS "THE ONE"', 'They met reaching for the last samosa. Neither let go'],
    ['{N} FINALLY GETS A TEXT BACK', 'City declares public holiday']] },
  { id: 'famous', label: 'Famous', verdict: 'FAMOUS', color: '#ff9f43', papers: [
    ['{N} IS FAMOUS!', 'Nobody can explain why'],
    ['{N} GOES VIRAL', 'It was the video they asked everyone to delete'],
    ['{N} BECOMES A HOUSEHOLD NAME', 'Mostly in their own household'],
    ['CROWDS CHASE {N}', 'Turns out they dropped their wallet'],
    ['STATUE OF {N} UNVEILED', 'Pigeons extremely pleased']] },
  { id: 'dead', label: 'Dead', verdict: 'DEAD', color: '#b98cf0', papers: [
    ['{N} DIES IN 2027', 'Party was excellent, say guests'],
    ['{N} IS DEAD!', 'Finally gets eight hours of sleep'],
    ['FAREWELL, {N}', 'Last words: "Watch this"'],
    ['{N} LEAVES THE GROUP CHAT', 'And also the planet'],
    ['{N} PASSES AWAY', 'Phone battery outlives them by 2%']] },
  { id: 'married', label: 'Married', verdict: 'MARRIED', color: '#7fd1ff', papers: [
    ['{N} GETS MARRIED!', 'Guests confirm they came for the food'],
    ['{N} SAYS "I DO"', 'Later asks what the question was'],
    ['WEDDING OF THE YEAR FOR {N}', 'Uncle still on the dance floor, three days later'],
    ['{N} TIES THE KNOT', 'Couple already arguing about the fan speed'],
    ['{N} IS OFF THE MARKET', 'Market did not notice']] },
  { id: 'baby', label: 'New baby', verdict: 'NEW BABY', color: '#8fe388', papers: [
    ['{N} HAS A BABY!', 'Sleep cancelled until 2030'],
    ['BABY ARRIVES FOR {N}', 'Baby already in charge of the house'],
    ['{N} BECOMES A PARENT', '9,000 photos taken on day one'],
    ['IT\'S A BABY, {N}!', 'Grandparents have taken over the building'],
    ['{N} WELCOMES A TINY BOSS', 'Meetings now held at 3 a.m.']] },
  { id: 'travel', label: 'Travel', verdict: 'WORLD TRAVELLER', color: '#4fe0c4', papers: [
    ['{N} TRAVELS THE WORLD!', 'Luggage goes somewhere else'],
    ['{N} VISITS 40 COUNTRIES', 'Eats the same noodles in all of them'],
    ['{N} SEES THE WORLD', 'Mostly through a phone camera'],
    ['{N} LEAVES TOWN', 'Neighbours finally return the ladder'],
    ['{N} FLIES AROUND THE GLOBE', 'Middle seat every single time']] }];

export const APPEALS = [
  'Appeal denied. The judge is the coffin.',
  'Appeal accepted, then lost in the post. Original fate stands.',
  'Appeal denied. The jury was asleep.',
  'Appeal denied. Fate has blocked your number.',
  'Appeal denied. More coffins have been hired.'];
export const appealLine = (n) => APPEALS[n - 1] ?? `Appeal ${n} denied. Fate admires the effort.`;

export const MISSES = ['You missed the entire future. Try again.', 'That was the ground. Try again.', 'Fate looks away politely. Try again.', 'Pull further back. The future is over there.'];

export const cleanName = (s) => String(s ?? '').replace(/[\p{C}<>]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 14);
