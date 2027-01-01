// The ten kinds of thing one can pick up and read. Each is a class with
//
//   constructor(data, hand)   data as world/messages.js returns it; hand: the Reader, for sounds and for the springs of the arm
//   layout(w, h)              see held.js
//   art(g, scale)             what keeps still, in points
//   shine(g) blink(g, at) step(dt) restless      for the two that give light of their own
//   words()                   everything on it, in plain sentences
import { Phone, Screen } from './read_glass.js';
import { Magazine } from './read_magazine.js';
import { Note, OldPass, Slip, Tag } from './read_papers.js';
import { Passport } from './read_passport.js';
import { BookPage, Newspaper } from './read_press.js';

export const KINDS = { phone: Phone, paper: Newspaper, magazine: Magazine, book: BookPage, passport: Passport, tag: Tag, slip: Slip, pass: OldPass, note: Note, screen: Screen };
