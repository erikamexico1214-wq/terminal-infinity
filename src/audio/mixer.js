// How a sound gets from a node into the room: a parameter that does not chatter, and a place in the world.

/** An AudioParam that is only written to when the difference could be heard, so a long run does not pile up automation. */
export class Knob {
  constructor(param, value) {
    this.param = param;
    param.value = this.value = value;
  }
  /** Glide to a value. Meant to be called every frame; most of the time it does nothing. */
  to(value, now, tau = 0.05) {
    if (Math.abs(value - this.value) <= Math.max(1e-4, Math.abs(this.value) * 0.012)) return;
    this.value = value;
    this.param.setTargetAtTime(value, now, tau);
  }
  /** Drop whatever was planned from `at` on and be there `ramp` seconds later. */
  jump(value, at, ramp = 0.012) {
    this.value = value;
    this.param.cancelScheduledValues(at);
    this.param.setTargetAtTime(value, at, ramp / 3);
  }
}

/** A place that sound comes from. Direct level, brightness and the share sent to the room follow the listener.
 *  ref: metres at which the sound is as loud as it was baked. wet: share for the room, which falls off more slowly than the
 *  direct sound: far things are mostly reverberation. With no pos it is inside your head. */
export class Spot {
  constructor(engine, group, { ref = 1.5, wet = 0.5, hrtf = false, pos = null }) {
    this.engine = engine;
    this.ref = ref;
    this.wet = wet;
    this.pos = pos && { x: pos.x, y: pos.y, z: pos.z };
    this.into = engine.make('Gain');
    this.tone = engine.make('BiquadFilter');
    this.tone.type = 'lowpass';
    this.tone.Q.value = 0.5;
    this.dry = engine.make('Gain');
    this.send = engine.make('Gain');
    this.nodes = [this.into, this.tone, this.dry, this.send];
    this.level = new Knob(this.into.gain, 1);
    this.cut = new Knob(this.tone.frequency, 20000);
    this.near = new Knob(this.dry.gain, pos ? 0 : 1);
    this.far = new Knob(this.send.gain, pos ? 0 : wet);
    this.into.connect(this.tone);
    this.tone.connect(this.dry);
    this.tone.connect(this.send).connect(group.send);
    if (pos) {
      this.pan = engine.panner(pos, hrtf);
      this.dry.connect(this.pan).connect(group.dry);
      this.nodes.push(this.pan);
    } else this.dry.connect(group.dry);
  }
  /** Follow the listener. floor: never quieter than this, however far. */
  aim(now, tau = 0.04, floor = 0) {
    if (!this.pos) return;
    const heard = this.engine.reach(this.pos, this.ref), gain = Math.max(floor, heard.gain);
    this.near.to(gain, now, tau);
    this.far.to(this.wet * Math.sqrt(gain), now, tau * 2);
    this.cut.to(heard.cut, now, tau * 2);
  }
  move(pos) {
    this.pos.x = pos.x;
    this.pos.y = pos.y;
    this.pos.z = pos.z;
    this.engine.place(this.pan, pos);
  }
  free() {
    this.engine.release(this.nodes);
  }
}
