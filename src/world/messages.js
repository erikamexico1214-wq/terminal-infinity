// What things say to whoever picks them up: telephones, newspapers, luggage tags, the computers at the gates.
//
// The same house style as lore.js. The airport is calm and polite and a little too personal; one thing is wrong per item, and the
// item does not know it. A thing carries one of two kinds of message. A clue says where one of the five crystals is and how to get
// at it, and a clue is always true. Everything else is only what the airport has on its mind at 3:14.
//
// Nothing here draws or makes a sound. Every function takes the same description of the moment and returns plain data:
//
//   seed    the run                       turn    how many such messages without a clue this run has already seen: none comes twice
//   clue    { id, dist } or null          left    how many crystals are still out there
//   stats   { distance (m), gates, minutes, read }: the newspaper knows about you already
//
// Text in a pen (`pen`) is somebody's handwriting; `\u221e` is drawn by whoever paints it.
import { hash, rng } from '../core/rng.js';

/** The five rooms by number of their crystal, as a sign names them. */
export const PLACES = ['Baggage claim', 'Duty free', 'Meridian Lounge', 'Security', 'Gate \u221e'];
/** How to get at what is in there, as a clerk would put it … */
export const HOW = ['On the belt, in the open case', 'Behind the shutter. Please bend', 'Inside the piano. The lid is up', 'In the scanner. Run the belt', 'Through the door, to the very end'];
/** … and as somebody who has been there would. */
export const PEN = ['in the open case', 'get down low', 'inside the piano', 'run the belt', 'through the door, to the very end'];
/** What the airport calls the five things. */
export const ITEMS = ['Arrival', 'Duty', 'Layover', 'Screening', 'Departure'];

const SALT = { phone: 1, paper: 2, page: 3, tag: 4, screen: 5, note: 6, passport: 7, slip: 8, kiosk: 9, side: 10, stars: 11, desk: 12 };
/** The n-th entry of a list in an order of this run's own: shuffled, and nothing twice before everything once. */
export function deal(list, seed, turn, salt) {
  const r = rng(hash(seed, salt, 0x6e55)), o = list.map((_, i) => i); for (let i = o.length - 1; i > 0; i--) { const j = r.int(0, i); [o[i], o[j]] = [o[j], o[i]]; } return list[o[((turn % o.length) + o.length) % o.length]];
}
/** One of the ways to say a clue: another one for another thing. */
const way = (list, c) => list[hash(c.seed, c.key ?? 0, 0x51) % list.length];
/** Rounded as on the map (ui/pass.js). */
const metres = d => `${Math.max(5, d < 100 ? Math.round(d / 5) * 5 : Math.round(d / 10) * 10)} m`;

/* ================================================================ a telephone somebody left behind ========================= */

const THREAD = [
  [['Your suitcase is still going round', 'Baggage claim. It\u2019s the open one', 'Nobody has taken it. We asked'],
    ['Did you pick up your case?', 'It has been round the belt eleven times now', 'You left it open, love']],
  [['Something in the perfume shop has a heartbeat', 'The shutter doesn\u2019t go all the way down', 'Mind your head'],
    ['You said you\u2019d bring something from Duty free', 'It\u2019s behind the shutter. You have to bend down', 'It\u2019s still warm']],
  [['Did you look inside the piano?', 'In the Meridian Lounge. The lid is up', 'You always forget to look inside the piano'],
    ['I can hear somebody practising', 'It sounds like your lounge, not ours', 'Look under the lid when you get there']],
  [['Security rang', 'One of your things is still in the scanner', 'Somebody has to run the belt. It might as well be you'],
    ['They say it didn\u2019t look like anything on the picture', 'It\u2019s stuck in the tunnel at Security', 'You just press the button. We were told not to']],
  [['Go to the last gate', 'Through the door, and keep going to the end', 'Don\u2019t worry about the aeroplane'],
    ['The gate with no number. Have you found it?', 'There\u2019s a door there. It isn\u2019t locked', 'It\u2019s raining at the end but it\u2019s all right']],
];
const CHATTER = [
  ['Are you on the plane?', 'It\u2019s just that your coat is in the hall', 'And you\u2019re in it'],
  ['Have you landed', 'Have you landed', 'Have you landed'],
  ['We left the light on', 'It has been on for some time'],
  ['Who is this?', 'You have this number saved as Home'],
  ['Don\u2019t wait up', 'Sorry. That was meant for you'],
  ['Dinner is at quarter past', 'It\u2019s nearly quarter past'],
  ['You left your phone on a seat', 'We can see the ceiling', 'Oh', 'Hello'],
  ['The key is under the usual stone', 'Somebody has moved the stone', 'Somebody has moved the step'],
  ['Your mother says there is no hurry', 'She has said it three times'],
  ['Which side of the glass are you on?', 'We waved'],
  ['Ring when you\u2019re at the gate', 'Not that gate'],
  ['Somebody is buying crystals in the rotunda', 'Please don\u2019t', 'We would rather have you'],
];
const DONE = ['That\u2019s everything. Well done', 'Now put them in the machine and come home', 'We\u2019ll leave the door on the latch'];
/** { from, lines: [text, …] in the order they arrive, battery, missed } */
export function thread(c) {
  const lines = c.clue ? [...way(THREAD[c.clue.id], c)] : c.left === 0 ? [...DONE] : [...deal(CHATTER, c.seed, c.turn, SALT.phone)];
  if (c.clue && hash(c.seed, c.key ?? 0, 3) % 5 < 3) lines.push(`You\u2019re ${metres(c.clue.dist)} away. We can see the dot`);
  return { from: 'Home', lines, battery: 3 + hash(c.seed, c.key ?? 0, 4) % 12, missed: 14 + hash(c.seed, c.key ?? 0, 5) % 300 };
}

/* ================================================================ the newspaper ============================================= */

/** As on the newspaper that lies about in the halls (pipeline/decals/small.png). */
export const MASTHEAD = { name: 'The Morning Edition', line: ['No. 3,140', '3:14 a.m., later edition', 'One copy'] };
const NEWS = [
  { head: 'Suitcase completes ten thousandth lap', sub: 'Open case still on the belt at Baggage claim', picture: 'belt', body: ['A suitcase at Baggage claim has now been going round since 3:14. It is open. Staff confirm that there is something in it, and that it gives off a little light.', 'Nobody has been asked to look. Nobody has been asked not to.'] },
  { head: 'Shop is closed, says shop', sub: 'Shutter at Duty free \u201cas far down as it goes\u201d', picture: 'shutter', body: ['Passengers report a pulse among the perfume. The shop, which is closed, does not comment.', 'Customers who are able to bend down will not be prevented, it was understood last night, which is tonight.'] },
  { head: 'Pianist leaves; piano carries on', sub: 'Meridian Lounge: lid is up, something in it is lit', picture: 'piano', body: ['The piano in the Meridian Lounge has gone on playing since its pianist went home. Guests are asked not to applaud.', 'Guests are also asked not to look inside the piano. Guests have begun to look inside the piano.'] },
  { head: 'Item declines to leave scanner', sub: 'Security would like somebody to run the belt', picture: 'scanner', body: ['An item has been inside a scanner at Security for some time. Its picture shows an item. \u201cIt went in all right,\u201d said nobody in particular.', 'The button that runs the belt is where it always was.'] },
  { head: 'Last gate still open', sub: 'No aircraft at Gate \u221e. Boarding continues', picture: 'gate', body: ['Passengers for the last gate should use the door and keep going. The floor slopes a little. This is intended.', 'At the far end it is raining, mostly in the usual direction.'] },
];
const HEADLINES = [
  c => ({ head: 'Passenger reads newspaper', sub: '\u201cYou are doing it now,\u201d say witnesses', picture: 'seat', body: [`A passenger who has walked ${Math.max(1, Math.round(c.stats?.distance || 0))} metres tonight stopped to read this newspaper. The passenger had reached this line when we went to press.`, 'The passenger then put the newspaper down. Full report tomorrow, page 1.'] }),
  () => ({ head: 'Time to remain 3:14', sub: 'Talks about quarter past adjourned until quarter past', picture: 'clock', body: ['There are no plans to change the time, the terminal said at 3:14. Passengers who feel that it is later are asked to sit down until this passes.', 'Clocks will go back an hour on Sunday, and then forward again.'] }),
  () => ({ head: 'New pier found behind old one', sub: 'It had been there for some time', picture: 'hall', body: ['The terminal is longer than was thought. Surveyors walking in opposite directions met again shortly afterwards and were surprised to have been expected.', 'The new pier has the same number of gates, and the same carpet, and the same surveyors.'] }),
  () => ({ head: 'Everybody accounted for', sub: 'Count includes one more than yesterday', picture: 'seat', body: ['All passengers were counted last night while they sat still. The total was correct. It was then counted again with you in it.', 'Passengers need do nothing.'] }),
  () => ({ head: 'Exchange reports brisk night', sub: 'All crystals welcome; no questions asked, or answered', picture: 'hall', body: ['It remains forbidden to sell the crystals. It is not forbidden to buy them, said the exchange, which has never been closed.', 'Passengers who have sold theirs could not be reached for comment. They are said to be out of doors.'] }),
  () => ({ head: 'Vending machine not out of order', sub: 'Shelves nearly full; prices unchanged', picture: 'machine', body: ['The only vending machine in the terminal is working, and has been kept warm. Everything in it is from home.', 'It does not take coins. It has asked after you.'] }),
  c => ({ head: 'Gates to be numbered', sub: 'Passengers \u201cwill get used to it\u201d', picture: 'gate', body: [`Every gate in the terminal is to have a number. Some have been given theirs already. A passenger who came past ${Math.max(1, Math.round(c.stats?.gates || 0))} of them tonight called the numbers \u201cnumbers\u201d.`, 'Numbers that cannot be written down will be read out.'] }),
];
const SIDEBARS = [
  ['Weather', 'Indoors: dry, 19\u00b0. Outdoors: continuing.'], ['Births', 'None tonight.'], ['Prize draw', 'The red car two halls beyond the rotunda has not been won. The keys are in it.'], ['Motoring', 'Small red car, one careful owner. Goes to every room. Honks back.'], ['Correction', 'Yesterday\u2019s paper was dated tonight. So is tonight\u2019s. We regret the error.'], ['For sale', 'One pair of brown shoes. Still standing.'],
  ['Lost', 'One name. It begins with the usual letter.'], ['Tides', 'High water at Gate 0: 3:14.'], ['Tomorrow', 'See page 1.'], ['Letters', '\u201cSir, I have been reading your paper since 3:14. When does it end?\u201d'],
  ['Chess', 'White to move. Black does not mind waiting.'], ['Situations vacant', 'Pianist, Meridian Lounge. Experience of leaving an advantage.'], ['Thank you', 'To whoever held the door. We are still holding it.'], ['Crossword', 'Yesterday\u2019s solution was HOME. So is tonight\u2019s.'],
];
/** { head, sub, body: [paragraph, …], picture, side: [[title, text], …] } */
export function newspaper(c) {
  const story = c.clue ? NEWS[c.clue.id] : c.left === 0 ? { head: 'All five items found', sub: 'Passenger expected at the machine', picture: 'machine', body: ['Everything that was missing has been found by the person who was missing it. The machine in the rotunda is ready.', 'This newspaper will not appear tomorrow.'] } : deal(HEADLINES, c.seed, c.turn, SALT.paper)(c);
  const at = hash(c.seed, c.key ?? 0, SALT.side); return { ...story, side: [0, 1, 2].map(k => deal(SIDEBARS, c.seed, at % 50 + k, SALT.side)) };
}

/* ================================================================ magazines and books ======================================= */

/** Two words that cross: [clue, answer] across and down. Somebody has already filled them in. */
const CROSSING = [
  [['Goes round with its lid open (8)', 'SUITCASE'], ['Claim this (7)', 'BAGGAGE']], [['The shop sells it. Tonight it has a pulse (7)', 'PERFUME'], ['Not quite all the way down (7)', 'SHUTTER']], [['Look inside (5)', 'PIANO'], ['Meridian, where somebody left off playing (6)', 'LOUNGE']],
  [['It went into this and has not come out (7)', 'SCANNER'], ['They would like you to run the belt (8)', 'SECURITY']], [['The last gate (8)', 'INFINITY'], ['It falls upwards at the end of the bridge (4)', 'RAIN']],
];
const STARS = [
  ['Departure', 'You will pick up a magazine. You have somewhere to be, but it will keep. Lucky number: 314. Lucky gate: the next one.'],
  ['Arrivals', 'A long journey is behind you, and in front of you, and on both sides. Wear the coat.'],
  ['Transfer', 'Someone you have not met is thinking of turning round. Let them. Lucky colour: the yellow one.'],
  ['Transit', 'This is a good evening for standing still. Others will notice and join in.'],
  ['Delay', 'What you are looking for is exactly where you would put it. So are you.'],
  ['Cabin crew', 'You have read this page before. It said the same. It was right.'],
];
const BOOK = [
  ['So the case went round. Nobody steals a suitcase at that hour, because nobody who is awake at that hour wants anything more to carry. It was open. Whatever lay in it gave off a little light, blue, like a kitchen seen from the garden.', 'He let it pass him twice before he reached in.'],
  ['The shop was closed, and behind the shutter something went on beating. She laid her hand flat against the metal. There was a gap at the bottom, about the height of a child.', 'It is only a matter of getting down low enough, she thought, and wondered who had told her that.'],
  ['The pianist had gone home without closing the lid. The tune went on without him, slower now, feeling for the keys in the dark.', 'I went and stood by the piano in the lounge, and did what nobody ever does, which is to look in.'],
  ['They had put it through the scanner at Security and it had not come out, and nobody liked to say so. The belt had stopped. One only had to press the button.', '\u201cAfter you,\u201d said the guard, who had not been there for some time.'],
  ['Past the last gate there was a door, and past the door a passage that leaned a little to the left. It smelled of rain.', 'There was no aeroplane at the end of it, and nobody had ever said there would be. But something was there.'],
];
const PAGES = [
  c => [`And you picked up the book, because it was lying open, and you read: And you picked up the book, because it was lying open. You looked up. Nothing had changed.`, `You had walked ${Math.max(1, Math.round(c.stats?.distance || 0))} metres since you woke, and you were holding a book.`],
  () => ['\u201cWhat time is it?\u201d', '\u201cThree fourteen.\u201d', '\u201cYou said that before.\u201d', '\u201cIt was three fourteen before.\u201d', 'She considered this, and found nothing wrong with it, and sat down again.'],
  () => ['It was not that the corridor was long. It was that it was the same length in both directions, and that this had been true wherever he had asked.'],
  () => ['He counted the travellers. Then he counted them again, and this time he remembered to include himself, and it came out right.', 'He wished that he had not.'],
  () => ['At home somebody would be putting out the cups. They would put out one too many, and look at it, and leave it where it was.'],
];
/** { kind: 'crossword', across, down } or { kind: 'stars', title, text } */
export function magazine(c) { if (c.clue) { const [across, down] = CROSSING[c.clue.id]; return { kind: 'crossword', across, down }; } const [title, text] = deal(STARS, c.seed, c.turn, SALT.stars); return { kind: 'stars', title, text }; }
/** { title, page, text: [paragraph, …] } */
export function bookPage(c) { return { title: 'The Long Connection', page: 314, text: c.clue ? BOOK[c.clue.id] : deal(PAGES, c.seed, c.turn, SALT.page)(c) }; }

/* ================================================================ papers and luggage ======================================== */

const PERSON = [['THE LAST', 'PASSENGER'], ['AS BEFORE', 'PASSENGER'], ['SEE OVER', 'PASSENGER']];
/** { fields: [[label, value], …], stamps: [{ text, line, id? }], photo } */
export function passport(c) {
  const [given, sur] = PERSON[hash(c.seed, c.key ?? 0, 2) % 3], plain = [['NOT YET', '3:14'], ['AGAIN', '3:14'], ['STILL HERE', '3:14'], ['SEEN', 'AND LEFT'], ['ADMITTED', 'SINCE 3:14']];
  return { fields: [['Surname', sur], ['Given names', given], ['Nationality', 'IN TRANSIT'], ['Date of birth', '3:14'], ['Place of birth', 'HERE'], ['Date of expiry', '3:15']], photo: 'away',
    stamps: c.clue ? [{ text: PLACES[c.clue.id].toUpperCase(), line: 'ADMITTED 3:14', id: c.clue.id, pen: PEN[c.clue.id] }] : [0, 1].map(k => { const [text, line] = deal(plain, c.seed, c.turn * 2 + k, SALT.passport); return { text, line }; }) };
}
const TAGS = [['Contents', 'one coat, one key, one Sunday'], ['Owner', 'please see other side'], ['If lost', 'please stay where you are'], ['Weight', 'the same as when you left'], ['Handle', 'as you would your own'], ['This bag', 'has come 41 km tonight and would like to be put down'], ['To be opened', 'at home']];
/** { to, no, line: [label, text], pen } */
export function tag(c) { const no = `T\u221e ${String(hash(c.seed, c.key ?? 0, 6) % 1000).padStart(3, '0')} 314`; return c.clue ? { to: 'HOME', no, line: ['If found, return to', PLACES[c.clue.id]], pen: PEN[c.clue.id] } : { to: 'HOME', no, line: deal(TAGS, c.seed, c.turn, SALT.tag), pen: '' }; }
const GOODS = [['1 SUITCASE, OPEN', 'AT BAGGAGE CLAIM'], ['1 HEART, CRIMSON', 'BEHIND THE SHUTTER'], ['1 TUNE, UNFINISHED', 'IN THE PIANO, LOUNGE'], ['1 ITEM, SCANNED', 'RUN BELT AT SECURITY'], ['1 DEPARTURE', 'GATE \u221e, PAST THE DOOR']];
/** A slip of thermal paper. { title, rows: [[what, price] | text, …], total, foot } */
export function receipt(c) {
  const item = c.clue ? GOODS[c.clue.id] : null; return { title: 'DUTY FREE', rows: [...(item ? [[item[0], '0.00'], `  ${item[1]}`] : [['1 NIGHT', '0.00']]), ['1 SHUTTER, LOWERED', '0.00'], ['1 CUSTOMER, STANDING', '0.00']], total: '\u25c6', foot: item ? ['NOT YET COLLECTED', 'PLEASE KEEP THIS RECEIPT'] : ['THANK YOU FOR WAITING', 'YOU WERE SERVED BY NOBODY'] };
}
/** Somebody else's boarding pass: fields as src/ui/pass.js prints them, and what was written across it. */
export function oldPass(c) { const d = [{ name: 'PASSENGER', seat: '3B', flight: 'TI 313', date: 'EARLIER', group: 'LAST' }, { name: 'PASSENGER', seat: '3A', flight: 'TI 314', date: 'TONIGHT', group: 'FIRST' }, { name: 'SOMEBODY', seat: '3C', flight: 'TI 315', date: 'TOMORROW', group: 'NEXT' }][hash(c.seed, c.key ?? 0, 7) % 3]; return { ...d, pen: c.clue ? [PLACES[c.clue.id].replace('\u221e', 'infinity'), PEN[c.clue.id]] : deal([['keep this'], ['not this one'], ['ask for the window'], ['same seat as last time']], c.seed, c.turn, SALT.slip) }; }
const NOTES = [
  [['belt 3, the open one', 'don\u2019t wait for it to stop', 'it doesn\u2019t stop']], [['the shop is shut', 'the shutter isn\u2019t', '(get down low)']], [['it\u2019s not ON the piano', 'it\u2019s IN the piano']], [['Security. press the button', 'it comes out by itself']], [['last gate, use the door', 'the floor slopes', 'keep going']],
];
const LISTS = [['milk', 'bulb for the hall', 'be at the airport by 3:14'], ['if this is your coat', 'the pocket is yours too'], ['left at the same place', 'as last time'], ['don\u2019t forget', '(you know what)'], ['coat', 'key', 'the other shoe']];
/** A page from a notebook, in biro: [line, …] */
export function note(c) { return { pen: c.clue ? NOTES[c.clue.id][0] : deal(LISTS, c.seed, c.turn, SALT.note) }; }

/* ================================================================ screens ==================================================== */

const REMARKS = [['NOTE', 'PASSENGER HAS ASKED THIS BEFORE'], ['MEAL', 'AS AT HOME'], ['WINDOW SEAT', 'YES. WINDOW: NO'], ['DELAY', 'NONE. IT IS STILL 03:14'], ['STANDBY', 'EVERYBODY'], ['LAST CALL', 'FOR YOU, 03:14, 03:14, 03:14'], ['CREW', 'SEATED AMONG PASSENGERS'], ['SWAP SEATS WITH', 'PASSENGER BEHIND YOU']];
/** The computer behind a gate counter. gate: what the sign over it says; null: the one at a lane of Security. { title, clock, rows: [[label, value] | null, …], cursor } */
export function gateScreen(c, gate = '\u221e') {
  const rows = gate === null ? [['LANE', 'CLOSED UNTIL 03:14'], ['BAGS', '1'], ['OWNER', 'STANDING AT THIS DESK'], null] : [['FLIGHT', 'TI 314  HOME'], ['BOOKED', '1'], ['SEATED', '0'], ['SEAT 3A', 'STANDING AT THIS DESK'], null], paid = 5 - (c.left ?? 5);
  if (c.clue) rows.push(['HOLD ITEMS', `5, FOUND ${paid}`], ['NOT LOADED', ITEMS[c.clue.id].toUpperCase()], ['LAST SEEN', PLACES[c.clue.id].toUpperCase()], ['REMARK', HOW[c.clue.id].toUpperCase()], ['DISTANCE', metres(c.clue.dist).toUpperCase()]);
  else if (c.left === 0) rows.push(['HOLD ITEMS', '5, FOUND 5'], ['GATE', 'THE MACHINE'], ['REMARK', 'PLEASE GO HOME']); else rows.push(deal(REMARKS, c.seed, c.turn * 2, SALT.screen), deal(REMARKS, c.seed, c.turn * 2 + 1, SALT.screen));
  return { title: gate === null ? 'SECURITY' : `GATE ${gate}`, clock: '03:14', rows };
}
const SMALLTALK = [
  { title: 'Did you pack this yourself?', lines: ['Yes', 'Yes'] }, { title: 'Please look at the camera', lines: ['Thank you.', 'You may stop now.'] }, { title: 'Your seat is 3A', lines: ['It has been kept warm.'] }, { title: 'Window or aisle?', lines: ['There is only', 'the one aisle.'] },
  { title: 'Checked in', lines: ['You have been checked in', 'since 03:14.'] }, { title: 'Is this still you?', lines: ['We thought so.'] }, { title: 'Anything to declare?', lines: ['We have put down', '\u201ctired\u201d.'] },
];
const WAITING = [['One moment', 'Looking for you'], ['One moment', 'You are not where you were'], ['One moment', 'Please do not think of anything'], ['One moment', 'It is always this one']];
/**
 * A check-in machine, as plain data for the sign painter. step: 'idle' | 'busy' | 'answer' | 'printing' | 'ready' | 'bye'.
 * { mode, title, lines: [text, …], place?, dist?, button?, foot }; the arrow is added by whoever knows which way the machine faces.
 */
export function kiosk(c, step = 'idle') {
  if (step === 'idle') return { mode: 'idle', title: 'Self check-in', lines: ['Nobody is waiting'], button: 'Touch to begin', foot: '03:14' };
  if (step === 'busy') { const [title, line] = WAITING[hash(c.seed, c.key ?? 0, c.turn) % WAITING.length]; return { mode: 'busy', title, lines: [line], foot: '03:14' }; }
  if (step === 'printing') return { mode: 'busy', title: 'Your map', lines: ['is being printed.', 'It knows where you are.'], foot: '03:14' };
  if (step === 'ready') return { mode: 'ready', title: 'Your map', lines: ['is ready.', 'It knows where you are.'], foot: 'Please take it below' };
  if (step === 'bye') return { mode: 'bye', title: 'Goodbye', lines: ['Please take yourself', 'with you.'], foot: '03:14' };
  if (c.clue) return { mode: 'clue', id: c.clue.id, title: 'Welcome back', lines: [`${c.left} of your items ${c.left === 1 ? 'is' : 'are'} still here.`], place: PLACES[c.clue.id], how: HOW[c.clue.id], dist: metres(c.clue.dist), foot: ITEMS[c.clue.id] };
  if (c.left === 0) return { mode: 'home', title: 'Thank you', lines: ['You have everything.', 'Please return to', 'the machine.'], foot: 'We will leave the light on' };
  return { mode: 'talk', ...deal(SMALLTALK, c.seed, c.turn, SALT.kiosk), foot: '03:14' };
}
/** The desk in the rotunda keeps count of the questions. { asked, question, answer: [line, …] } */
export function desk(c, asked = 1) {
  if (c.clue) return { asked, question: 'WHERE ARE MY THINGS', answer: [PLACES[c.clue.id].toUpperCase(), ...HOW[c.clue.id].toUpperCase().split('. ')] }; if (c.left === 0) return { asked, question: 'WHAT NOW', answer: ['BEHIND YOU'] };
  const [question, ...answer] = deal([['WHERE IS THIS', 'HERE'], ['WHAT TIME IS IT', 'THANK YOU FOR ASKING'], ['IS ANYBODY THERE', 'YES'], ['WHEN DO WE LEAVE', 'WHEN YOU ARE READY'], ['HOW LONG IS THE TERMINAL', 'AS LONG AS YOU LIKE']], c.seed, c.turn, SALT.desk); return { asked, question, answer };
}

const BUTTON = ['LOOK ON|THE BELT', 'BEND DOWN AT|THE SHUTTER', 'LOOK INSIDE|THE PIANO', 'RUN THE BELT|AT SECURITY', 'LAST GATE|KEEP GOING'];
/** What the Machine puts on its dot matrix when somebody presses a button and has nothing to give it. `|` turns the page; letters and length as in game/fx_display.js, where the things are that it says to itself. */
export function button(c) { return c.clue ? BUTTON[c.clue.id] : deal(['ONE OF EACH|PLEASE', 'PLEASE PAY|FIRST', 'THAT ONE|IS YOURS', 'NOT YET', 'I CAN WAIT', 'IT IS KEPT|WARM'], c.seed, c.turn, SALT.slip + 20); }

/* ================================================================ voices, and things that need no words ===================== */

/** Recorded lines of src/audio/lines.js for somebody who lifts a receiver. Whoever carries several crystals is told, sooner or later, that one could also keep them. */
export function call(c) { return c.clue ? `call_${c.clue.id}` : c.left === 0 ? 'call_done' : c.carried > 1 && c.turn % 3 === 0 ? 'call_keep' : deal(['call_light', 'call_dinner', 'call_you', 'call_number'], c.seed, c.turn, SALT.phone); }
/** What is playing in a pair of headphones, for a caption. The sound is the room of the crystal itself. */
export const LISTEN = ['(A conveyor belt. Something going round.)', '(A heartbeat, through a wall of glass.)', '(A piano. Somebody hesitates.)', '(A fan, and a belt that wants to start.)', '(Rain on a long metal roof.)'];
export const LISTEN_NOTHING = ['(Somebody at home, washing up.)', '(The sea, or an air conditioner.)', '(You, a moment ago.)'];
const CUP = ['Still warm.', 'This one is warm as well.', 'They are all still warm.'];
/** One touch, one remark: about the first of its kind, about the second, and what they all have in common. */
export const TOUCH = {
  cup_paper: CUP, mug: CUP, shoes_pair: ['Your size.', 'Also your size.', 'They are all your size.'], scarf_drop: ['It smells of your own hall.', 'Somebody has warmed it for you.'], umbrella_folded: ['Wet. It has not been outside.', 'Wet as well.', 'None of them has been outside.'],
  wheelchair: ['The brake is on. One footrest has been folded up for you.', 'The brake is on. It always is.'], bottle_water: ['Two thirds drunk. You had left it full.', 'Two thirds drunk, like the other one.'],
};
/** Somebody knocks back: as many times as there are halls between you and the nearest of your things. */
export const KNOCK = n => `(Somebody knocks back. ${['Once', 'Twice', 'Three times', 'Four times', 'Five times', 'Six times', 'Seven times', 'Eight times', 'Nine times'][Math.max(0, Math.min(8, n - 1))]}.)`;
