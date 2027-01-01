// Information points: map stands, check-in machines, maps that somebody left on a desk. And in the rotunda, the machine that buys.
//
// They came after the halls had been baked, so they are in none of the packs in assets/mod. withExtras() puts them into a module when
// it is loaded, in a dressing group of their own which a hall has or has not (World.infoAt). From then on they are furniture like all
// the rest: light from the probe grid, mirror image, contact shadow, a plain version for the distance, and something to walk into.
//
// Coordinates are the module's own three.js axes: x along the hall, y up, z across it. A turn of 0 faces +z, PI/2 faces +x. Where the
// hall itself is turned round, they turn with it. test/unit/extras.test.mjs knows what must not be stood on or stood in front of.

/** The dressing group of everything in here. The random groups end at 6. */
export const INFO = 7;

const DEG = Math.PI / 180;
/** What the engine prints or shows on a prop, in the prop's own frame: centre of the face, size, and how far it leans back (negative).
 *  The machines come with a picture of their own; theirs is 2 mm in front of it, so that the two do not fight from afar. */
export const FACES = {
  map_stand: { t: 'notice', p: [0, 1.3466, -.0033], w: .300, h: .200, tilt: -14 * DEG, notice: { look: 'map', icon: 'info', title: 'Terminal map', body: ['Please take one.'] } },
  kiosk_checkin: { t: 'kiosk', p: [0, 1.3794, .1156], w: .330, h: .528, tilt: -12 * DEG },
  // The first face is the one that is told what to show; `foot` becomes the place the casing stands on, from which src/game/exchange.js works. AT in pipeline/kit/props_exchange.py has the same numbers.
  exchange: [{ t: 'exchange', p: [.199, 1.512, .2352], w: .470, h: .520, foot: true }, { t: 'exchange_sign', p: [0, 1.988, .2812], w: .880, h: .262 }, { t: 'exchange_plate', p: [.020, .952, .3354], w: .190, h: .046 }],
};
/** Anchors for all faces of a list of places, in the order of the places: the n-th machine of a hall has the n-th kiosk anchor. */
function faces(place) {
  return place.filter(([prop]) => FACES[prop]).flatMap(([prop, x, y, z, turn, k = 1]) => [FACES[prop]].flat().map(({ p, w, h, foot, ...rest }) => {
    const c = Math.cos(turn), s = Math.sin(turn);
    return { ...rest, ...(foot && { foot: [x, y, z] }), p: [x + (p[0] * c + p[2] * s) * k, y + p[1] * k, z + (p[2] * c - p[0] * s) * k], r: turn, w: w * k, h: h * k };
  }));
}
/** A lit directory board (directory_totem): its picture, which the engine keeps up to date, on both sides. */
const board = (x, z, turn) => ({ t: 'plan', p: [x + .0775 * Math.sin(turn), 1.265, z + .0775 * Math.cos(turn)], r: turn, w: .720, h: 1.2545, two: true, d: .155 });

const at = (prop, x, z, deg, y = 0) => [prop, x, y, z, deg * DEG, 1];
const hall = (place, ...more) => ({ place, anchors: [...faces(place), ...more] });

/**
 * Module → { place: [[prop, x, y, z, turn, scale], …], anchors: […] }. A stand is at the edge of the walkway, where it is lit and seen from afar,
 * and turned towards those who come along it; the machines stand behind it, out of the way. They are bolted down. The stand is not, and it shows.
 */
export const EXTRAS = {
  // Whoever wakes up in the first hall and looks towards the rotunda looks straight at these three.
  gate_a: hall([at('map_stand', -8.90, 4.96, 121), at('kiosk_checkin', -8.49, 5.54, 125), at('kiosk_checkin', -8.03, 6.20, 125)]),
  // In front of the column, clear of the café and the washrooms, and facing the other way.
  gate_b: hall([at('map_stand', 4.90, 4.96, 240), at('kiosk_checkin', 4.49, 5.54, 235), at('kiosk_checkin', 4.03, 6.20, 235)]),
  // On the dark side, under the windows, where the screens are the brightest thing.
  transit: hall([at('map_stand', -1.20, -4.96, 50), at('kiosk_checkin', -.79, -5.54, 55), at('kiosk_checkin', -.33, -6.20, 55)]),
  // Around a column: the stand beside the directory board, the machines where the hall goes on.
  junction: hall([at('map_stand', 4.86, 8.12, 211), at('kiosk_checkin', 7.35, 5.75, 205), at('kiosk_checkin', 8.12, 5.39, 205)], board(5.60, 7.60, 35 * DEG)),
  // The stand where one comes in from the first hall, opposite the one out there; the machines between the bridge and the information desk; and a handful on the desk.
  // The exchange has its back against the column between the way out and the meeting point and faces the middle: whoever stands in front of the Machine, or comes
  // in from the first hall, has both of them in one glance, the warm one and next to it the cold one.
  hub: hall([at('exchange', -7.11, -4.98, 55), at('map_stand', 11.05, -4.86, 55), at('kiosk_checkin', -3.79, 9.95, 90), at('kiosk_checkin', -3.79, 10.85, 90), at('map_fan', -6.585, 9.162, 128, 1.1)]),
  // Beside a drink that somebody has finished.
  lounge: hall([at('map_folded', 5.06, -9.29, 45, .521)]),
};

/**
 * The description of a module with its information point in it. Used by library.js and by the tests without graphics; what it is given
 * stays as it was.
 */
export function withExtras(name, meta) {
  const e = EXTRAS[name]; if (!e || meta.place.some(p => p[6] === INFO)) return meta; const props = [...meta.props], id = prop => { const i = props.indexOf(prop); return i < 0 ? props.push(prop) - 1 : i; };
  return { ...meta, place: [...meta.place, ...e.place.map(([prop, x, y, z, turn, k = 1]) => [id(prop), x, y, z, turn, k, INFO])], props, anchors: [...meta.anchors, ...e.anchors.map(a => ({ ...a, g: INFO }))] };
}
