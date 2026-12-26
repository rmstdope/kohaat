import { describe, expect, test } from "bun:test";
import { inflateSync } from "node:zlib";
import { png } from "../dev/png";
import { createPictures, type PictureNet, PictureRefused, type PictureRefusal } from "./pictures";

const PUBLIC = "93.184.215.14";

interface Asked {
  url: string;
  address: string;
}

/** A web where every host is public and every address answers with what `pages` says. */
function web(pages: Record<string, () => Response>, hosts: Record<string, string[]> = {}) {
  const asked: Asked[] = [];
  const net: PictureNet = {
    resolve: async (host) => hosts[host] ?? [PUBLIC],
    get: async (url, address) => {
      asked.push({ url: url.href, address });
      return pages[url.href]?.() ?? new Response("Not found", { status: 404 });
    },
  };
  return { asked, fetchPicture: createPictures(net, "Kohaat/test") };
}

const serving = (bytes: Buffer, type = "image/png") => () => new Response(new Uint8Array(bytes), { headers: { "Content-Type": type } });
const to = (location: string) => () => new Response(null, { status: 302, headers: { Location: location } });

async function refusal(work: Promise<unknown>): Promise<PictureRefusal | undefined> {
  try {
    await work;
  } catch (error) {
    if (error instanceof PictureRefused) return error.reason;
    throw error;
  }
  return undefined;
}

/** The first pixel of a JPEG. */
async function firstPixel(jpeg: Uint8Array): Promise<number[]> {
  const out = Buffer.from(await new Bun.Image(jpeg).png().bytes());
  for (let at = 8; at < out.length; at += 12 + out.readUInt32BE(at)) {
    if (out.toString("latin1", at + 4, at + 8) !== "IDAT") continue;
    // The first pixel of the first row is unchanged by every PNG filter.
    return [...inflateSync(out.subarray(at + 8, at + 8 + out.readUInt32BE(at))).subarray(1, 4)];
  }
  throw new Error("no pixels");
}

describe("a picture from a web address", () => {
  test("becomes a JPEG", async () => {
    const { fetchPicture, asked } = web({ "https://pictures.example/red.png": serving(png(40, 20)) });
    const jpeg = await fetchPicture("https://pictures.example/red.png");
    expect(await new Bun.Image(jpeg).metadata()).toMatchObject({ format: "jpeg", width: 40, height: 20 });
    expect(asked).toEqual([{ url: "https://pictures.example/red.png", address: PUBLIC }]);
  });

  test("is made smaller, keeping its shape, when it is larger than pictures may be", async () => {
    const { fetchPicture } = web({ "https://pictures.example/wide.png": serving(png(3200, 800)) });
    const jpeg = await fetchPicture("https://pictures.example/wide.png");
    expect(await new Bun.Image(jpeg).metadata()).toMatchObject({ width: 1600, height: 400 });
  });

  test("gets white where it was transparent", async () => {
    const { fetchPicture } = web({ "https://pictures.example/clear.png": serving(png(4, 4, [0, 0, 0, 0])) });
    for (const value of await firstPixel(await fetchPicture("https://pictures.example/clear.png"))) expect(value).toBeGreaterThan(250);
  });

  test("that is a JPEG already is scaled too", async () => {
    const jpeg = Buffer.from(await new Bun.Image(png(3200, 800)).jpeg().bytes());
    const { fetchPicture } = web({ "https://pictures.example/wide.jpg": serving(jpeg, "image/jpeg") });
    const out = await fetchPicture("https://pictures.example/wide.jpg");
    expect(await new Bun.Image(out).metadata()).toMatchObject({ format: "jpeg", width: 1600, height: 400 });
  });

  test("is fetched a few at a time", async () => {
    let busy = 0;
    let most = 0;
    const fetchPicture = createPictures(
      {
        resolve: async () => [PUBLIC],
        get: async () => {
          most = Math.max(most, ++busy);
          await Bun.sleep(5);
          busy -= 1;
          return new Response(new Uint8Array(png(2, 2)));
        },
      },
      "Kohaat/test",
    );
    await Promise.all(Array.from({ length: 12 }, () => fetchPicture("https://pictures.example/a.png")));
    expect(most).toBe(4);
  });

  test("is followed to where it has moved", async () => {
    const { fetchPicture, asked } = web({
      "https://pictures.example/old": to("/new"),
      "https://pictures.example/new": serving(png(4, 4)),
    });
    await fetchPicture("https://pictures.example/old");
    expect(asked.map((ask) => ask.url)).toEqual(["https://pictures.example/old", "https://pictures.example/new"]);
  });
});

describe("what is not fetched", () => {
  test.each(["http://pictures.example/a.png", "ftp://pictures.example/a", "https://user:pw@pictures.example/a", "https://pictures.example:8080/a", "not an address"])(
    "%s",
    async (url) => {
      const { fetchPicture, asked } = web({});
      expect(await refusal(fetchPicture(url))).toBe("address");
      expect(asked).toEqual([]);
    },
  );

  test.each([
    "127.0.0.1",
    "10.0.0.5",
    "172.18.0.2",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "::1",
    "::",
    "fe80::1",
    "fd00::1",
    "::ffff:127.0.0.1",
    "64:ff9b::a00:1",
    "2002:a00:1::1",
  ])("a host at %s", async (address) => {
    const { fetchPicture, asked } = web({}, { "inside.example": [address] });
    expect(await refusal(fetchPicture("https://inside.example/a.png"))).toBe("address");
    expect(asked).toEqual([]);
  });

  test("a host with one address inside among public ones", async () => {
    const { fetchPicture } = web({}, { "both.example": [PUBLIC, "10.0.0.1"] });
    expect(await refusal(fetchPicture("https://both.example/a.png"))).toBe("address");
  });

  test("an address written as numbers", async () => {
    const { fetchPicture, asked } = web({}, { "127.0.0.1": ["127.0.0.1"], "::1": ["::1"] });
    expect(await refusal(fetchPicture("https://127.0.0.1/a.png"))).toBe("address");
    expect(await refusal(fetchPicture("https://[::1]/a.png"))).toBe("address");
    expect(asked).toEqual([]);
  });

  test("a move to a host inside", async () => {
    const { fetchPicture, asked } = web({ "https://pictures.example/a": to("https://inside.example/a") }, { "inside.example": ["10.0.0.1"] });
    expect(await refusal(fetchPicture("https://pictures.example/a"))).toBe("address");
    expect(asked).toHaveLength(1);
  });

  test("a move that never ends", async () => {
    const { fetchPicture, asked } = web({ "https://pictures.example/a": to("/a") });
    expect(await refusal(fetchPicture("https://pictures.example/a"))).toBe("unreachable");
    expect(asked).toHaveLength(6);
  });
});

describe("what is not taken", () => {
  test("an address with nothing there", async () => {
    const { fetchPicture } = web({});
    expect(await refusal(fetchPicture("https://pictures.example/none.png"))).toBe("unreachable");
  });

  test("a host that cannot be found", async () => {
    const fetchPicture = createPictures({ resolve: async () => Promise.reject(new Error("ENOTFOUND")), get: async () => new Response() }, "Kohaat/test");
    expect(await refusal(fetchPicture("https://nowhere.example/a.png"))).toBe("unreachable");
  });

  test("nothing at all", async () => {
    const { fetchPicture } = web({ "https://pictures.example/empty": serving(Buffer.alloc(0)) });
    expect(await refusal(fetchPicture("https://pictures.example/empty"))).toBe("unreadable");
  });

  test("something that is not a picture", async () => {
    const { fetchPicture } = web({ "https://pictures.example/page": serving(Buffer.from("<svg/>"), "image/svg+xml") });
    expect(await refusal(fetchPicture("https://pictures.example/page"))).toBe("unreadable");
  });

  test("too much, whether or not it says so beforehand", async () => {
    let sent = 0;
    const endless = () =>
      new ReadableStream<Uint8Array>({
        pull(controller) {
          sent += 1;
          controller.enqueue(new Uint8Array(1024 * 1024));
        },
      });
    const { fetchPicture } = web({
      "https://pictures.example/said": () => new Response("x", { headers: { "Content-Length": String(100 * 1024 * 1024) } }),
      "https://pictures.example/endless": () => new Response(endless()),
    });
    expect(await refusal(fetchPicture("https://pictures.example/said"))).toBe("too-large");
    expect(await refusal(fetchPicture("https://pictures.example/endless"))).toBe("too-large");
    expect(sent).toBeLessThan(20);
  });

  test("more pixels than can be worked on", async () => {
    const huge = png(1, 1);
    huge.writeUInt32BE(10_000, 16);
    huge.writeUInt32BE(10_000, 20);
    const { fetchPicture } = web({ "https://pictures.example/huge.png": serving(huge) });
    expect(await refusal(fetchPicture("https://pictures.example/huge.png"))).toBe("too-large");
  });
});
