// Reader for the TPAK container written by pipeline/tpak.py: JSON header + typed arrays, gzipped.
const TYPES = { f32: Float32Array, i16: Int16Array, u16: Uint16Array, i8: Int8Array, u8: Uint8Array, u32: Uint32Array, f16: Uint16Array };

async function gunzip(buf) {
  const stream = new Response(buf).body.pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

// Undo the "component-major, delta, byte-plane" filter.
function unfilter(bytes, n, c, size, Type) {
  const total = n * c, U = size === 1 ? Uint8Array : size === 2 ? Uint16Array : Uint32Array;
  const out = new U(total);
  for (let k = 0; k < c; k++) {
    let acc = 0;
    for (let i = 0, src = k * n, dst = k; i < n; i++, src++, dst += c) {
      let v = 0;
      for (let b = size - 1; b >= 0; b--) v = (v << 8) | bytes[b * total + src];
      acc = (acc + v) >>> 0;
      out[dst] = acc;               // typed-array store wraps to the element size
    }
  }
  return new Type(out.buffer);
}

/** @returns {Promise<{meta:object, arrays:Record<string,{data:ArrayLike<number>,n:number,c:number}>}>} */
export async function readTpak(buffer) {
  const magic = new Uint8Array(buffer, 0, 2);
  if (magic[0] === 0x1f && magic[1] === 0x8b) buffer = await gunzip(buffer);
  const view = new DataView(buffer);
  const headLen = view.getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, headLen)));
  const base = 8 + headLen, arrays = {};
  for (const [name, h] of Object.entries(head.arrays)) {
    const Type = TYPES[h.t], size = Type.BYTES_PER_ELEMENT, count = h.n * h.c;
    const data = h.f
      ? unfilter(new Uint8Array(buffer, base + h.o, count * size), h.n, h.c, size, Type)
      : new Type(buffer.slice(base + h.o, base + h.o + count * size));
    arrays[name] = { data, n: h.n, c: h.c };
  }
  return { meta: head.meta, arrays };
}
