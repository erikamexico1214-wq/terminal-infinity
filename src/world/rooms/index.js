// The rooms that do something. `single`: one object per kind of room, which moves into the nearest cell of that kind (see
// game/rooms.js). `many`: serves any number of cells by itself. `home` stands alone, behind the portal.
import Hub from './hub.js';
import DutyFree from './dutyfree.js';
import Security from './security.js';
import Baggage from './baggage.js';
import Lounge from './lounge.js';
import Jetway from './jetway.js';
import Travelators from './travelators.js';
import Home from './home.js';

export const ROOMS = { single: { hub: Hub, dutyfree: DutyFree, security: Security, baggage: Baggage, lounge: Lounge, jetway: Jetway }, many: { travelators: Travelators }, home: Home };
