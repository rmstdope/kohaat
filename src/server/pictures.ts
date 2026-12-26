/**
 * Fetches a picture from a web address an AI assistant gave, and makes of it what the
 * editor makes of a chosen file: a JPEG no larger than pictures may be. The address is
 * anybody's to choose, so nothing inside the server's own network is ever asked.
 */
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { crc32, deflateSync, inflateSync } from "node:zlib";
import { MAX_IMAGE_SIDE_PX } from "../shared/quiz";

const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 20_000;
const MAX_DOWNLOAD_BYTES = 15 * 1024 * 1024;
/** Four bytes each while being worked on. */
const MAX_PIXELS = 40_000_000;
/** Bounds what downloads hold in memory at once, whoever asks. */
const MAX_FETCHES_AT_ONCE = 4;

export type PictureRefusal = "address" | "unreachable" | "too-large" | "unreadable";

export class PictureRefused extends Error {
  constructor(readonly reason: PictureRefusal) {
    super(reason);
  }
}

/** DNS and the web, as the server reaches them. Tests stand in for both. */
export interface PictureNet {
  resolve(host: string): Promise<string[]>;
  /** Asks for `url` at `address` and nowhere else, following no redirect. */
  get(url: URL, address: string, init: { headers: Record<string, string>; signal: AbortSignal }): Promise<Response>;
}

const realNet: PictureNet = {
  resolve: async (host) => (await lookup(host, { all: true, order: "ipv4first" })).map((found) => found.address),
  // To the address that was checked, so the name cannot lead elsewhere in between.
  // The certificate is still checked against the name.
  get: (url, address, { headers, signal }) =>
    fetch(`https://${isIP(address) === 6 ? `[${address}]` : address}${url.pathname}${url.search}`, {
      headers: { ...headers, Host: url.host },
      tls: { serverName: bare(url.hostname) },
      redirect: "manual",
      signal,
    }),
};

/** Everything that is not an ordinary address on the internet. */
const inside = new BlockList();
for (const [network, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  inside.addSubnet(network, bits, "ipv4");
}
// Of IPv6 only global unicast is taken, without what leads back to IPv4.
const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");
const tunnelsV6 = new BlockList();
tunnelsV6.addSubnet("2001::", 32, "ipv6");
tunnelsV6.addSubnet("2001:db8::", 32, "ipv6");
tunnelsV6.addSubnet("2002::", 16, "ipv6");

function isPublic(address: string): boolean {
  if (isIP(address) === 4) return !inside.check(address, "ipv4");
  return isIP(address) === 6 && globalV6.check(address, "ipv6") && !tunnelsV6.check(address, "ipv6");
}

/** An IPv6 address stands in brackets in a URL. */
const bare = (hostname: string) => hostname.replace(/^\[|\]$/g, "");

function parsed(address: string, base?: URL): URL {
  let url: URL;
  try {
    url = new URL(address, base);
  } catch {
    throw new PictureRefused("address");
  }
  if (url.protocol !== "https:" || url.port !== "" || url.username || url.password) throw new PictureRefused("address");
  return url;
}

async function download(net: PictureNet, address: string, userAgent: string): Promise<Uint8Array> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const headers = { "User-Agent": userAgent, Accept: "image/jpeg, image/png, image/webp, image/gif" };
  let url = parsed(address);
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
    const addresses = await within(signal, net.resolve(bare(url.hostname)));
    if (!addresses.every(isPublic)) throw new PictureRefused("address");
    const first = addresses[0];
    if (first === undefined) break;
    const response = await net.get(url, first, { headers, signal });
    const location = response.headers.get("Location");
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel();
      url = parsed(location, url);
      continue;
    }
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      break;
    }
    return read(response.body, Number(response.headers.get("Content-Length") ?? 0));
  }
  throw new PictureRefused("unreachable");
}

/** For what cannot be told to stop: it is no longer waited for. */
function within<T>(signal: AbortSignal, work: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const late = () => reject(signal.reason);
    signal.addEventListener("abort", late, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", late));
  });
}

async function read(body: ReadableStream<Uint8Array>, said: number): Promise<Uint8Array> {
  const reader = body.getReader();
  const parts: Uint8Array[] = [];
  let length = 0;
  let done = false;
  try {
    if (said > MAX_DOWNLOAD_BYTES) throw new PictureRefused("too-large");
    while (!done) {
      const part = await reader.read();
      done = part.done;
      if (part.value === undefined) continue;
      length += part.value.length;
      if (length > MAX_DOWNLOAD_BYTES) throw new PictureRefused("too-large");
      parts.push(part.value);
    }
  } finally {
    if (!done) await reader.cancel();
  }
  return Buffer.concat(parts);
}

async function toJpeg(bytes: Uint8Array): Promise<Uint8Array> {
  // Bun.Image answers this with an error of its own sort.
  if (bytes.length === 0) throw new PictureRefused("unreadable");
  const scaled = (from: Uint8Array) =>
    new Bun.Image(from, { maxPixels: MAX_PIXELS }).resize(MAX_IMAGE_SIDE_PX, MAX_IMAGE_SIDE_PX, { fit: "inside", withoutEnlargement: true });
  try {
    // A JPEG has no transparency, so it is spared the work on single pixels, which
    // holds up everything else the server does, running games included.
    if ((await new Bun.Image(bytes).metadata()).format === "jpeg") return await scaled(bytes).jpeg({ quality: 85 }).bytes();
    const png = await scaled(bytes).png().bytes();
    return await new Bun.Image(onWhite(Buffer.from(png))).jpeg({ quality: 85 }).bytes();
  } catch (error) {
    const code = (error as { code?: unknown }).code;
    if (code === "ERR_IMAGE_TOO_MANY_PIXELS") throw new PictureRefused("too-large");
    if (typeof code === "string" && code.startsWith("ERR_IMAGE_")) throw new PictureRefused("unreadable");
    throw error;
  }
}

/**
 * JPEG has no transparency, and without this transparent areas turn black. Bun.Image
 * cannot flatten, so it is done to the pixels of the PNG it wrote: 8 bits, not interlaced.
 */
function onWhite(png: Buffer): Buffer {
  const width = png.readUInt32BE(16);
  // Colour type 6 is the one with transparency.
  if (png[24] !== 8 || png[25] !== 6 || png[28] !== 0) return png;
  const before: Buffer[] = [];
  const data: Buffer[] = [];
  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at)) {
    const type = png.toString("latin1", at + 4, at + 8);
    const whole = png.subarray(at, at + 12 + png.readUInt32BE(at));
    if (type === "IDAT") data.push(whole.subarray(8, -4));
    else if (type !== "IEND") before.push(whole);
  }
  const pixels = unfiltered(inflateSync(Buffer.concat(data)), width * 4);
  for (let at = 0; at < pixels.length; at += 1) {
    if (at % (width * 4 + 1) === 0) continue;
    // `at` is a red value here; its alpha is three further on.
    const alpha = pixels[at + 3]! / 255;
    for (let colour = 0; colour < 3; colour++) pixels[at + colour] = Math.round(pixels[at + colour]! * alpha + 255 * (1 - alpha));
    pixels[at + 3] = 255;
    at += 3;
  }
  return Buffer.concat([png.subarray(0, 8), ...before, chunk("IDAT", deflateSync(pixels, { level: 1 })), chunk("IEND", Buffer.alloc(0))]);
}

/** Undoes PNG's row filters in place; every row is then of filter type 0. */
function unfiltered(rows: Buffer, stride: number): Buffer {
  for (let start = 0; start < rows.length; start += stride + 1) {
    const filter = rows[start];
    for (let x = 0; x < stride && filter !== 0; x++) {
      const at = start + 1 + x;
      const left = x >= 4 ? rows[at - 4]! : 0;
      const up = start > 0 ? rows[at - stride - 1]! : 0;
      const corner = start > 0 && x >= 4 ? rows[at - stride - 5]! : 0;
      let predicted: number;
      if (filter === 1) predicted = left;
      else if (filter === 2) predicted = up;
      else if (filter === 3) predicted = (left + up) >> 1;
      else {
        const guess = left + up - corner;
        const toLeft = Math.abs(guess - left);
        const toUp = Math.abs(guess - up);
        const toCorner = Math.abs(guess - corner);
        predicted = toLeft <= toUp && toLeft <= toCorner ? left : toUp <= toCorner ? up : corner;
      }
      rows[at] = rows[at]! + predicted;
    }
    rows[start] = 0;
  }
  return rows;
}

export function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "latin1");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

export type FetchPicture = (address: string) => Promise<Uint8Array>;

export function createPictures(net: PictureNet = realNet, userAgent = "Kohaat"): FetchPicture {
  /** Pictures are worked on one at a time, which bounds the memory they take. */
  let queue: Promise<unknown> = Promise.resolve();
  let free = MAX_FETCHES_AT_ONCE;
  const waiting: (() => void)[] = [];
  /** One of the few places there are; a place given up goes to whoever has waited longest. */
  async function inTurn<T>(work: () => Promise<T>): Promise<T> {
    if (free > 0) free -= 1;
    else await new Promise<void>((resolve) => waiting.push(resolve));
    try {
      return await work();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else free += 1;
    }
  }
  const fetchOne = async (address: string) => {
    let bytes: Uint8Array;
    try {
      bytes = await download(net, address, userAgent);
    } catch (error) {
      if (error instanceof PictureRefused) throw error;
      // No such host, no answer, a bad certificate, too slow.
      throw new PictureRefused("unreachable");
    }
    const result = queue.then(() => toJpeg(bytes));
    queue = result.catch(() => {});
    return result;
  };
  return (address) => inTurn(() => fetchOne(address));
}
