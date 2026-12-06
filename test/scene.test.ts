// @vitest-environment node
import { readFile } from "node:fs/promises";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import snapshot from "../public/yard.json";
import { DESCRIPTION, pageAlias, play, type Description } from "../src/demo";
import { addStage } from "../src/edit";
import { banded, CHIMNEY, COLOUR, coloured, accented, flat, HAT, loadKit, SILO_HEIGHT, TINT, toned, type Kit, type Part } from "../src/kit";
import { HEADSHUNT, layout, people, PLACE_X, PLATFORM_LENGTH, PLATFORM_WIDTH, RETURN_Z, SHED_WIDTH, SIDING_Z, type Board, type Gate, type Layout, type Shed } from "../src/layout";
import { curve, GOODS_END, goodsSeconds, measure, PUFF_SECONDS, PUFFS, RUN_OUT, station, turnout, TWEEN_MIN, WALK_MAX } from "../src/motion";
import { accentAt, accents, building, dress, engine, fault as tint, hat, iron, lamp, liveried, livery, paint, palette, SHADE, shade, smoke, stand, steam, tinted, weathering, type Accent, type Tone } from "../src/palette";
import { BACKLOG, COUPLING } from "../src/shunt";
import { awaits, delivery, describe as tip, draw, fuelled, gateLamp, Grid, GRID_Y, house, PLATFORM_HEIGHT, Rails, refuel, release, resets, sign, SlabMark, SLEEPER_SPACING, SLEEPER_THICK, Stock, titled, waited, wrong } from "../src/scene";
import { SNOW, SNOWFLAKE } from "../src/theme";
import { bayed, bays, stretches } from "../src/pieces";
import type { Bead, Edge, Provider, Quota, Yard } from "../src/yard";

// A picture as a page has it once it is read: its size and its pixels, four
// bytes each. A PNG as the packs' textures are: eight bits, with a palette,
// or red, green and blue with or without alpha, and not interlaced.
interface Pixels {
  width: number;
  height: number;
  data: Uint8Array;
}
async function png(file: Uint8Array<ArrayBuffer>): Promise<Pixels> {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  let [width, height, kind] = [0, 0, 0];
  let palette: Uint8Array = new Uint8Array();
  const packed: Uint8Array<ArrayBuffer>[] = [];
  for (let at = 8; at < file.length; ) {
    const size = view.getUint32(at);
    const name = String.fromCharCode(...file.subarray(at + 4, at + 8));
    const body = file.subarray(at + 8, at + 8 + size);
    if (name === "IHDR") {
      [width, height, kind] = [view.getUint32(at + 8), view.getUint32(at + 12), body[9]!];
      if (body[8] !== 8 || body[12] !== 0) throw new Error("png: eight bits and not interlaced, or it is not read");
    }
    if (name === "PLTE") palette = body;
    if (name === "IDAT") packed.push(body);
    at += size + 12;
  }
  const each = { 2: 3, 3: 1, 6: 4 }[kind];
  if (each === undefined) throw new Error(`png: colour type ${kind} is not read`);
  const lines = new Uint8Array(await new Response(new Blob(packed).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer());
  const row = width * each;
  const raw = new Uint8Array(row * height);
  for (let y = 0; y < height; y++) {
    const filter = lines[y * (row + 1)]!;
    for (let x = 0; x < row; x++) {
      const left = x >= each ? raw[y * row + x - each]! : 0;
      const up = y > 0 ? raw[(y - 1) * row + x]! : 0;
      const corner = x >= each && y > 0 ? raw[(y - 1) * row + x - each]! : 0;
      const near = [left, up, corner].reduce((a, b) => (Math.abs(left + up - corner - b) < Math.abs(left + up - corner - a) ? b : a));
      const guess = [0, left, up, (left + up) >> 1, near][filter]!;
      raw[y * row + x] = lines[y * (row + 1) + 1 + x]! + guess;
    }
  }
  const data = new Uint8Array(width * height * 4).fill(255);
  for (let i = 0; i < width * height; i++) {
    const from = kind === 3 ? palette.subarray(3 * raw[i]!, 3 * raw[i]! + 3) : raw.subarray(i * each, i * each + 3);
    data.set(from, i * 4);
  }
  return { width, height, data };
}

// The kit's files as the page is served them, under this address, and a
// texture read as the browser reads one.
const KIT = "http://kit.test/";
const served = async (address: unknown) => new Response(await readFile(new URL(`../public${new URL(String(address instanceof Request ? address.url : address)).pathname}`, import.meta.url)));

// No file of the kit is there: every model is its box. And no page: a label
// is an element, of which the scene needs little, and a canvas gives back the
// picture drawn on it.
let kit: Kit;
const warned: string[] = [];
beforeAll(async () => {
  vi.stubGlobal("fetch", async () => new Response("", { status: 404 }));
  class Element {
    style = {};
    dataset = {};
    ownerDocument = { defaultView: { Element } };
    parentNode = null;
    // What a label holds: its text, and the elements in it. Setting the text drops them, as a browser
    // does; replaceChildren takes text and elements, and the text is theirs in a row.
    children: Element[] = [];
    #text = "";
    get textContent() {
      return this.#text;
    }
    set textContent(text: string) {
      this.#text = text;
      this.children = [];
    }
    replaceChildren(...nodes: (string | Element)[]) {
      this.children = nodes.filter((node): node is Element => typeof node !== "string");
      this.#text = nodes.map((node) => (typeof node === "string" ? node : node.textContent)).join("");
    }
    setAttribute() {}
    remove() {}
  }
  class Canvas extends Element {
    getContext() {
      let drawn: Pixels | undefined;
      return { drawImage: (image: Pixels) => void (drawn = image), getImageData: () => drawn };
    }
  }
  vi.stubGlobal("document", { createElement: (tag: string) => (tag === "canvas" ? new Canvas() : new Element()) });
  vi.spyOn(console, "warn").mockImplementation((text: string) => void warned.push(text));
  kit = await loadKit("/");
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const yard = snapshot as Yard;
const meshes = (o: THREE.Object3D) => {
  let n = 0;
  o.traverse((part) => {
    if (part instanceof THREE.Mesh) n++;
  });
  return n;
};

describe("a kit whose files are missing", () => {
  test("a figure is two boxes and stands as it is: no clips", () => {
    for (const outfit of ["builder", "reviewer", "crew"] as const) {
      const figure = kit.figure(outfit, 7);
      expect(meshes(figure.object), outfit).toBe(2);
      expect(figure.clips).toEqual({});
      // About a wagon's height, on the ground.
      const box = new THREE.Box3().setFromObject(figure.object);
      expect(box.min.y).toBeCloseTo(0);
      expect(box.max.y).toBeGreaterThan(1.2);
      expect(box.max.y).toBeLessThan(1.7);
    }
    // Each its own: moving one moves no other.
    expect(kit.figure("builder").object).not.toBe(kit.figure("builder").object);
  });

  test("a building, a wagon and a rail are a box each", () => {
    for (const part of ["station", "hut", "office", "wagon", "van", "locomotive", "shunter", "rail"] as const) {
      expect(meshes(kit.make(part)), part).toBe(1);
    }
    // A works' box has a stub of a chimney, and says where its mouth is.
    const works = kit.make("works");
    expect(meshes(works)).toBe(2);
    const top = new THREE.Box3().setFromObject(works).max.y;
    expect(works.userData[CHIMNEY]).toEqual([expect.any(Number), top, 0]);
    expect(works.clone().userData[CHIMNEY]).toEqual(works.userData[CHIMNEY]);
    expect(warned).toContain("kit: people/character-male-e did not load, drawing a box");
    expect(warned).toContain("kit: city/building-i did not load, drawing a box");
  });

  test("a building's box is in its walls' accent, a wagon's in the kit's own blue, a locomotive's in its livery's navy, and a shunter's and a van's a tone", () => {
    const wears = (o: THREE.Object3D) => {
      const seen: THREE.Material[] = [];
      o.traverse((part) => {
        if (part instanceof THREE.Mesh) seen.push(part.material as THREE.Material);
      });
      return seen;
    };
    for (const part of ["station", "hut", "office", "silo"] as const) expect(wears(kit.make(part))[0], part).toBe(paint(building[part][0]));
    expect(wears(kit.make("works"))).toEqual([paint(building.works[0]), paint(building.works[1])]);
    // The lightest of the kit's blue container, as its texture has it, and
    // the lifted navy of footplate's icon. Nothing of them is left for the
    // scene.
    expect([stand.wagon, stand.locomotive]).toEqual([0x658dd6, engine.navy]);
    expect(engine).toEqual({ navy: 0x1f4f95, brass: 0xe8b355 });
    for (const part of ["wagon", "locomotive"] as const) expect(wears(kit.make(part)), part).toEqual([paint(stand[part])]);
    expect(wears(kit.make("shunter"))).toEqual([paint("slate")]);
    expect(wears(kit.make("van"))).toEqual([paint("roof")]);
  });

  test("a silo is a box with the band its provider's colour goes on", () => {
    const silo = kit.make("silo");
    const named: string[] = [];
    silo.traverse((part) => {
      if (part instanceof THREE.Mesh) named.push((part.material as THREE.Material).name);
    });
    expect(named).toEqual(["", TINT]);
    expect(new THREE.Box3().setFromObject(silo).max.y).toBeCloseTo(SILO_HEIGHT);
    expect(warned).toContain("kit: city/detail-tank-large did not load, drawing a box");
  });

  test("a model's faces on the palette's orange become a material of their own, the rest keep the model's", () => {
    // Three faces as the pack's files have them, one material and a colour
    // by where the corners lie: a wall, the band, and one that only touches it.
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(new Array(27).fill(0), 3));
    const wall = [0.844, 0.6];
    const orange = [0.719, 0.4];
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute([...wall, ...wall, ...wall, ...orange, ...orange, ...orange, ...orange, ...orange, 0.719, 0.6], 2));
    geometry.setIndex([3, 4, 5, 0, 1, 2, 6, 7, 8]);
    const own = new THREE.MeshStandardMaterial();
    const mesh = new THREE.Mesh(geometry, own);
    banded(new THREE.Group().add(mesh));
    const materials = mesh.material as unknown as THREE.Material[];
    expect(materials.map((m) => m.name)).toEqual(["", TINT]);
    expect(materials[0]).toBe(own);
    expect(geometry.groups).toEqual([
      { start: 0, count: 6, materialIndex: 0 },
      { start: 6, count: 3, materialIndex: 1 },
    ]);
    expect([...geometry.getIndex()!.array]).toEqual([0, 1, 2, 6, 7, 8, 3, 4, 5]);
    // A model with no orange on it is left as it is.
    const plain = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), own);
    banded(plain);
    expect(plain.material).toBe(own);
  });

  test("a model is painted flat: its faces sorted by the tone of each, in the palette's paint, and the band left for the scene", () => {
    // Three faces of one material, as banded leaves a silo: a wall, the
    // band, and a dark one. The tone is asked for by the middle of a face.
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(new Array(27).fill(0), 3));
    const wall = [0.1, 0.6];
    const orange = [0.719, 0.4];
    const dark = [0.9, 0.9];
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute([...dark, ...dark, 0.9, 0.6, ...orange, ...orange, ...orange, ...wall, ...wall, ...wall], 2));
    geometry.setIndex([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    const own = new THREE.MeshStandardMaterial();
    const mesh = new THREE.Mesh(geometry, own);
    const model = new THREE.Group().add(mesh);
    banded(model);
    const band = (mesh.material as unknown as THREE.Material[])[1]!;
    const asked: [number, number, THREE.Material][] = [];
    flat(model, (u, v, wears) => {
      asked.push([u, v, wears]);
      return u > 0.5 ? "slate" : "wall";
    });
    expect(mesh.material).toEqual([paint("slate"), paint("wall"), band]);
    expect(band.name).toBe(TINT);
    expect([...geometry.getIndex()!.array]).toEqual([0, 1, 2, 6, 7, 8, 3, 4, 5]);
    expect(geometry.groups).toEqual([
      { start: 0, count: 3, materialIndex: 0 },
      { start: 3, count: 3, materialIndex: 1 },
      { start: 6, count: 3, materialIndex: 2 },
    ]);
    // Nobody is asked about the band, and the others by their middles.
    expect(asked.map(([, , wears]) => wears)).toEqual([own, own]);
    expect(asked[0]![0]).toBeCloseTo(0.9);
    expect(asked[0]![1]).toBeCloseTo(0.8);
    expect(mesh.castShadow && mesh.receiveShadow).toBe(true);
    // Paint is matt and flat, and one for all that wear a tone.
    expect(paint("wall")).toBe(paint("wall"));
    expect(paint("wall")).toBeInstanceOf(THREE.MeshLambertMaterial);
    expect(paint("wall").flatShading).toBe(true);
    expect(paint("wall").map).toBeNull();
  });

  test("the faces a model leaves to the scene are one material of it, by the name of the band's", () => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(new Array(27).fill(0), 3));
    const body = [0.1, 0.6];
    const frame = [0.9, 0.9];
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute([...body, ...body, ...body, ...frame, ...frame, ...frame, ...body, ...body, ...body], 2));
    geometry.setIndex([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
    flat(mesh, (u) => (u > 0.5 ? "slate" : TINT));
    const [left, frames] = mesh.material as unknown as THREE.Material[];
    expect(left!.name).toBe(TINT);
    expect(frames).toBe(paint("slate"));
    expect(geometry.groups).toEqual([
      { start: 0, count: 6, materialIndex: 0 },
      { start: 6, count: 3, materialIndex: 1 },
    ]);
    // An accent is paint as a tone is.
    const plain = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
    flat(plain, () => "mauve");
    expect(plain.material).toEqual([paint("mauve")]);
  });

  test("a colour of the packs is a tone by how light it is, whatever its hue", () => {
    expect(toned(255, 255, 255)).toBe("wall");
    expect(toned(0xd0, 0xe4, 0xff)).toBe("wall");
    expect(toned(0x90, 0x98, 0xb0)).toBe("pale");
    expect(toned(0x38, 0x38, 0x40)).toBe("slate");
    // The red, the green and the blue of the containers: no accent is left.
    const tones: Tone[] = [toned(0xe0, 0x50, 0x58), toned(0x60, 0xcc, 0x90), toned(0x60, 0x90, 0xd8)];
    for (const tone of tones) expect(["pale", "roof"]).toContain(tone);
  });

  test("under the snowflake theme a crew figure wears Snowflake blue and a works' chimney snow; the rest is as it was", async () => {
    // No file loads twice through the stub: a second failing load hangs in
    // the loader, so the themed kit's files fail outright, as the figures'.
    const loading = vi.spyOn(GLTFLoader.prototype, "loadAsync").mockRejectedValue(new Error("no such file"));
    const snowy = await loadKit("/", "snowflake");
    loading.mockRestore();
    const wears = (o: THREE.Object3D) => {
      const seen: THREE.Material[] = [];
      o.traverse((part) => {
        if (part instanceof THREE.Mesh) seen.push(part.material as THREE.Material);
      });
      return seen;
    };
    expect(wears(snowy.figure("crew").object)).toEqual([paint(SNOWFLAKE), paint("wall")]);
    expect(wears(snowy.figure("builder").object)).toEqual(wears(kit.figure("builder").object));
    expect(wears(snowy.figure("reviewer").object)).toEqual(wears(kit.figure("reviewer").object));
    expect(wears(snowy.make("works"))).toEqual([paint(building.works[0]), paint(SNOW)]);
    expect(wears(snowy.make("hut"))).toEqual(wears(kit.make("hut")));
  });
});

describe("the kit's own models", () => {
  // The files themselves, loaded as the page loads them.
  let own: Kit;
  const textures: Record<string, Pixels> = {};
  beforeAll(async () => {
    for (const pack of ["", "city/"]) textures[pack] = await png(await readFile(new URL(`../public/kit/${pack}Textures/colormap.png`, import.meta.url)));
    vi.stubGlobal("fetch", served);
    // The loader says how far it is, to nobody here, and asks the page for
    // an address only for a picture inside a file: the packs' lie beside.
    vi.stubGlobal("ProgressEvent", class {});
    vi.stubGlobal("self", { URL });
    vi.stubGlobal("createImageBitmap", async (file: Blob) => ({ ...(await png(new Uint8Array(await file.arrayBuffer()))), close() {} }));
    const before = warned.length;
    own = await loadKit(KIT);
    expect(warned.slice(before)).toEqual([]);
    vi.stubGlobal("fetch", async () => new Response("", { status: 404 }));
  });

  // A texture's swatches: sixteen columns of four rows, each one colour or
  // one that fades down it. The saturation of a swatch from its least to its
  // most, as COLOUR measures it.
  const swatch = ({ width, height, data }: Pixels, row: number, column: number): [number, number] | undefined => {
    const all: number[] = [];
    for (let y = (row * height) / 4; y < ((row + 1) * height) / 4; y++) {
      for (let x = (column * width) / 16; x < ((column + 1) * width) / 16; x++) {
        const [red, green, blue] = data.subarray(4 * (y * width + x), 4 * (y * width + x) + 3) as unknown as [number, number, number];
        const most = Math.max(red, green, blue);
        all.push(most === 0 ? -1 : (most - Math.min(red, green, blue)) / most);
      }
    }
    // The texture is black where it has no swatch.
    return all.every((s) => s < 0) ? undefined : [Math.min(...all), Math.max(...all)];
  };
  // The swatches of a texture on each side of COLOUR, and those it parts,
  // each as row and column.
  const sides = (pack: string) => {
    const found = { neutral: [] as string[], colour: [] as string[], parted: [] as string[] };
    let [neutral, colour] = [0, 1];
    for (let row = 0; row < 4; row++) {
      for (let column = 0; column < 16; column++) {
        const span = swatch(textures[pack]!, row, column);
        if (!span) continue;
        const side = span[1] <= COLOUR ? "neutral" : span[0] > COLOUR ? "colour" : "parted";
        found[side].push(`${row}/${column}`);
        if (side === "neutral") neutral = Math.max(neutral, span[1]);
        if (side === "colour") colour = Math.min(colour, span[0]);
      }
    }
    return { ...found, most: neutral, least: colour };
  };

  test("COLOUR parts the swatches of the packs' textures: white, iron, dark, pale glass and cream below it, and every hue above, wood with them", () => {
    const train = sides("");
    // Row 1: red, blue, the pale glass and its fade into blue, purple, pink.
    // Row 2: white, terracotta, wood, skin and its fade into tan, cream,
    // green, yellow, orange. Row 3: glass, the whites, red, orange, and from
    // column 8 the darks and the irons.
    expect(train.colour).toEqual(["1/0", "1/1", "1/2", "1/3", "1/6", "1/7", "1/8", "1/9", "2/2", "2/3", "2/4", "2/5", "2/10", "2/11", "2/12", "2/13", "2/14", "2/15", "3/4", "3/5", "3/6", "3/7"]);
    expect(train.neutral).toEqual(["1/4", "2/0", "2/1", "2/6", "2/8", "2/9", "3/0", "3/2", "3/3", "3/8", "3/9", "3/10", "3/11", "3/12", "3/13", "3/14", "3/15"]);
    expect(train.parted).toEqual(["1/5", "2/7", "3/1"]);
    const city = sides("city/");
    // Row 0: blue, glass, purple, pink, pale pink. Row 1: terracotta, wood,
    // skin, cream, green, yellow, orange, red. Row 2: the irons, the darks,
    // white. Row 3: dark, green, brick, slate blue, glass, a deep blue and a
    // periwinkle that fades across the line, white.
    expect(city.colour).toEqual(["0/0", "0/1", "0/4", "0/5", "0/6", "0/7", "1/0", "1/1", "1/2", "1/3", "1/8", "1/9", "1/10", "1/11", "1/12", "1/13", "1/14", "1/15", "3/2", "3/3", "3/4", "3/12"]);
    expect(city.parted).toEqual(["0/3", "1/5", "3/5", "3/9", "3/13"]);
    expect(city.neutral.length).toBe(31);
    // The two sides lie well apart: the line is between them, not on one.
    for (const { most, least } of [train, city]) {
      expect(most).toBeLessThan(0.39);
      expect(least).toBeGreaterThan(0.48);
      expect(COLOUR).toBeGreaterThan(most + 0.05);
      expect(COLOUR).toBeLessThan(least - 0.03);
    }
    // As the kit asks it: the wagons' irons and white are no colour, glass
    // neither, and a container's red, green and blue are, and a log's brown.
    expect([coloured(0x86, 0x8b, 0xa1), coloured(255, 255, 255), coloured(0x38, 0x38, 0x3d), coloured(0xd0, 0xe8, 0xff), coloured(0, 0, 0)]).toEqual([false, false, false, false, false]);
    expect([coloured(0xe7, 0x58, 0x5e), coloured(0x61, 0xcb, 0x8b), coloured(0x67, 0x94, 0xd9), coloured(0xb0, 0x60, 0x41)]).toEqual([true, true, true, true]);
  });

  // What a model wears, and how much of it by the area of its faces: the
  // pack's texture ("texture"), its glass, TINT, or a paint of the palette
  // by its name.
  const named = new Map<THREE.Material, string>(([...Object.values(building).flat(), "overlay", "track", "slate"] as const).map((of) => [paint(of), of]));
  for (const [name, colour] of Object.entries(engine)) named.set(paint(colour), name);
  const worn = (model: THREE.Object3D) => {
    const area: Record<string, number> = {};
    model.updateMatrixWorld(true);
    model.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      expect(part.castShadow && part.receiveShadow).toBe(true);
      const geometry = part.geometry as THREE.BufferGeometry;
      const [at, index] = [geometry.getAttribute("position"), geometry.getIndex()!];
      const materials = [part.material].flat() as THREE.MeshStandardMaterial[];
      const groups = geometry.groups.length > 0 ? geometry.groups : [{ start: 0, count: index.count, materialIndex: 0 }];
      for (const { start, count, materialIndex } of groups) {
        const m = materials[materialIndex ?? 0]!;
        const name = named.get(m) ?? (m.name === TINT ? TINT : m.name.endsWith("specular") ? "glass" : m.map ? "texture" : "other");
        for (let i = start; i < start + count; i += 3) {
          const [a, b, c] = [0, 1, 2].map((n) => new THREE.Vector3().fromBufferAttribute(at, index.getX(i + n)).applyMatrix4(part.matrixWorld));
          area[name] = (area[name] ?? 0) + new THREE.Triangle(a, b, c).getArea();
        }
      }
    });
    return area;
  };
  const kinds = (part: Part, n: number) => Array.from({ length: n }, (_, pick) => worn(own.make(part, pick)));

  // The colours a model is painted, with the area of the faces that have
  // each: the pack's as the texture has it under a face, or a paint's of
  // the palette where the face was painted again. Those of more than a trim,
  // a colour (coloured) or iron.
  const hex = (colour: number) => colour.toString(16).padStart(6, "0");
  const painted = (model: THREE.Object3D, colour: boolean) => {
    const area = new Map<number, number>();
    model.updateMatrixWorld(true);
    model.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      const geometry = part.geometry as THREE.BufferGeometry;
      const [at, uv, index] = [geometry.getAttribute("position"), geometry.getAttribute("uv"), geometry.getIndex()!];
      const materials = [part.material].flat() as THREE.MeshStandardMaterial[];
      const groups = geometry.groups.length > 0 ? geometry.groups : [{ start: 0, count: index.count, materialIndex: 0 }];
      const pixel = (t: number, size: number) => Math.min(size - 1, Math.floor((t - Math.floor(t)) * size));
      for (const { start, count, materialIndex } of groups) {
        const wears = materials[materialIndex ?? 0]!;
        const picture = wears.map?.image as Pixels | undefined;
        for (let i = start; i < start + count; i += 3) {
          const face = [0, 1, 2].map((n) => index.getX(i + n));
          const [a, b, c] = face.map((n) => new THREE.Vector3().fromBufferAttribute(at, n).applyMatrix4(part.matrixWorld));
          let is = wears.color.getHex();
          if (picture) {
            const { width, height, data } = picture;
            const middle = (of: "getX" | "getY") => face.reduce((sum, n) => sum + uv[of](n), 0) / 3;
            const from = 4 * (pixel(middle("getY"), height) * width + pixel(middle("getX"), width));
            is = (data[from]! << 16) | (data[from + 1]! << 8) | data[from + 2]!;
          }
          area.set(is, (area.get(is) ?? 0) + new THREE.Triangle(a, b, c).getArea());
        }
      }
    });
    return [...area].filter(([is, of]) => of > 0.3 && coloured(is >> 16, (is >> 8) & 0xff, is & 0xff) === colour).map(([is]) => is);
  };
  // The texture is a picture: its colours are as a screen has them.
  const texel = (colour: number) => linear(colour);
  const STOCK = ["container-blue", "container-green", "container-red", "tank", "wood"];

  test("what rolls wears the pack's texture as it came, colours and all, but the steam locomotive: nothing of the others is the scene's or the palette's", () => {
    // Three containers, a tank, a load of logs; two vans; a shunter, whose
    // windows are glass of the texture.
    for (const of of [...kinds("wagon", 5), ...kinds("van", 2), ...kinds("shunter", 1)]) {
      expect(Object.keys(of)).toEqual(["texture"]);
      expect(of.texture).toBeGreaterThan(20);
    }
    // The pack's own colours are on them: a container's from its dark to its
    // light, the red of a tank's ends, the logs, the shunter's yellow. A van
    // is iron all over.
    const colours = (part: Part, pick: number) => painted(own.make(part, pick), true).map(hex);
    expect(colours("wagon", 0)).toEqual(expect.arrayContaining(["595cbf", "658dd6"]));
    expect(colours("wagon", 1)).toEqual(expect.arrayContaining(["1f886b", "56c186"]));
    expect(colours("wagon", 2)).toEqual(expect.arrayContaining(["b53137", "e05359"]));
    expect(colours("wagon", 3)).toEqual(expect.arrayContaining(["b53137", "e05359"]));
    expect(colours("wagon", 4)).toEqual(expect.arrayContaining(["b46444", "ec9368"]));
    expect(colours("shunter", 0)).toEqual(expect.arrayContaining(["ff9d36", "ffb046"]));
    for (const pick of [0, 1]) expect(colours("van", pick)).toEqual([]);
    // The box that stands for one that did not load is of them.
    expect(colours("wagon", 0)).toContain(hex(stand.wagon));
  });

  test("the steam locomotive is in footplate's navy and brass: navy where the pack had it green, brass where red and yellow, by day and by night, and its iron the texture's", () => {
    // The pair is read as a building's: its first goes where the lightest
    // of the model's colours is, the yellow of the front beam, and the red
    // of the beams and the wheels is of that hue as accented counts hues.
    // So brass is the first of the two.
    expect(steam).toEqual([engine.brass, engine.navy]);
    for (const dark of [false, true]) {
      dress(dark);
      const model = own.make("locomotive");
      const of = worn(model);
      expect(Object.keys(of).sort()).toEqual(["brass", "navy", "texture"]);
      // The boiler and the cab are navy; the beams, the running board and
      // the middles of the four wheels brass: half as much. The rest is
      // iron: the smokebox, the frame, the roof.
      // As the file has them, by the area of its faces: 9.47 of the pack's
      // greens, and 4.78 of its reds and the yellow of the front beam.
      expect(of.navy).toBeCloseTo(9.47, 2);
      expect(of.brass).toBeCloseTo(4.78, 2);
      expect(of.texture).toBeGreaterThan(of.navy!);
      // No colour of the pack's is left on it, and the paints are the
      // livery's own, whatever the hour.
      expect(painted(model, true).map(hex).sort()).toEqual([hex(engine.navy), hex(engine.brass)].sort());
      expect([paint(engine.navy).color.getHex(), paint(engine.brass).color.getHex()]).toEqual([engine.navy, engine.brass]);
    }
    dress(false);
    // The box that stands for one that did not load is its navy.
    expect(stand.locomotive).toBe(engine.navy);
    // The brass lies low, under the running board: no face of it is in the
    // upper half of the engine, where a lamp and a flag stand over the roof.
    const model = own.make("locomotive");
    model.updateMatrixWorld(true);
    let [top, brass] = [0, 0];
    model.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      const geometry = part.geometry as THREE.BufferGeometry;
      const [at, index] = [geometry.getAttribute("position"), geometry.getIndex()!];
      for (const { start, count, materialIndex } of geometry.groups) {
        for (let i = start; i < start + count; i++) {
          const { y } = new THREE.Vector3().fromBufferAttribute(at, index.getX(i)).applyMatrix4(part.matrixWorld);
          top = Math.max(top, y);
          if ((part.material as THREE.Material[])[materialIndex ?? 0] === paint(engine.brass)) brass = Math.max(brass, y);
        }
      }
    });
    expect(brass).toBeGreaterThan(0);
    expect(brass).toBeLessThan(top / 2);
  });

  test("what means something is told from the kit's paint: the clear and amber lamps on every wagon, and a red lamp, a flag and chocks from the ground they are seen against", () => {
    // A mark against every colour of a model, fresh, dull and rusted, in the
    // sun and in the shade: the least of the distances, to two places.
    const least = (mark: Triple[], own: number[]) => {
      const faces = own.flatMap((is) => [texel(is), times(texel(is), linear(weathering.dull)), times(texel(is), linear(weathering.rusted))]).flatMap((face) => [face, lit(face, SHADE)]);
      return Math.round(100 * Math.min(...faces.flatMap((face) => mark.map((m) => apart(m, face))))) / 100;
    };
    // A lamp shines: it is its colour whatever the sun does. A flag and
    // chocks are painted, and have a side in the shade.
    const marks: Record<string, Triple[]> = {
      amber: [linear(lamp.wait)],
      clear: [linear(lamp.clear)],
      lamp: [linear(lamp.stop)],
      flag: [linear(lamp.stop), lit(linear(lamp.stop), SHADE)],
      chocks: [linear(tint.chock), lit(linear(tint.chock), SHADE)],
    };
    const models = [...STOCK.map((name, pick) => [name, own.make("wagon", pick)] as const), ["locomotive", own.make("locomotive")] as const];
    const figures = Object.fromEntries(models.map(([name, model]) => [name, Object.fromEntries(Object.entries(marks).map(([mark, as]) => [mark, least(as, painted(model, true))]))]));
    expect(figures).toEqual({
      "container-blue": { amber: 0.33, clear: 0.39, lamp: 0.11, flag: 0.05, chocks: 0.18 },
      "container-green": { amber: 0.21, clear: 0.18, lamp: 0.29, flag: 0.26, chocks: 0.21 },
      "container-red": { amber: 0.24, clear: 0.44, lamp: 0.02, flag: 0.01, chocks: 0.11 },
      tank: { amber: 0.24, clear: 0.44, lamp: 0.02, flag: 0.01, chocks: 0.11 },
      wood: { amber: 0.11, clear: 0.31, lamp: 0.09, flag: 0.08, chocks: 0.05 },
      locomotive: { amber: 0.04, clear: 0.23, lamp: 0.13, flag: 0.09, chocks: 0.07 },
    });
    for (const [name, model] of models) {
      // The amber of a wait lies on the roof: it reads on every colour. A
      // locomotive's brass alone is amber's neighbour, and lies low, on the
      // beams and the wheels: over its roof the amber is seen against the
      // navy, and reads there.
      if (name !== "locomotive") expect(figures[name]!.amber, `amber on ${name}`).toBeGreaterThan(READS);
      else expect(least(marks.amber!, [engine.navy]), "amber on the locomotive's navy").toBe(0.48);
      expect(figures[name]!.clear, `clear on ${name}`).toBeGreaterThan(READS);
      // And every mark reads on the iron of frame and wheels.
      for (const [mark, as] of Object.entries(marks)) expect(least(as, painted(model, false)), `${mark} on the iron of ${name}`).toBeGreaterThan(READS);
    }
    // The kit's red is a fault's red, and its logs are near chocks' orange:
    // by colour a red lamp and a flag are not told from a red container or
    // a tank's ends. They stand on a post over the
    // roof, and chocks lie on the rail: what they are seen against is the
    // ground, and there they read, by day and by night.
    for (const dark of [false, true]) {
      dress(dark);
      for (const tone of ["ground", "bed", "track", "platform", "terminal"] satisfies Tone[]) {
        const under = [linear(palette[tone]), lit(linear(palette[tone]), SHADE)];
        for (const mark of ["lamp", "flag", "chocks"]) {
          expect(Math.min(...under.flatMap((face) => marks[mark]!.map((m) => apart(m, face)))), `${mark} on ${tone} ${dark ? "by night" : "by day"}`).toBeGreaterThan(READS);
        }
      }
    }
    dress(false);
  });

  test("the weather is seen on every colour of the kit's: dull and rusted are told from fresh, and moss from rust", () => {
    const moss = linear(weathering.moss);
    for (const [pick, name] of STOCK.entries()) {
      const model = own.make("wagon", pick);
      for (const is of [...painted(model, true), ...painted(model, false)]) {
        const fresh = texel(is);
        const dull = times(fresh, linear(weathering.dull));
        const rusted = times(fresh, linear(weathering.rusted));
        // The darks of a frame have little to lose: they are not asked.
        const slate = toned(is >> 16, (is >> 8) & 0xff, is & 0xff) === "slate";
        if (!slate) expect(apart(fresh, dull), `dull ${hex(is)} of ${name}`).toBeGreaterThan(READS);
        expect(apart(fresh, rusted), `rusted ${hex(is)} of ${name}`).toBeGreaterThan(READS);
        // Rust is a step on from dull on the iron every wagon has, and on
        // its blue and green. On the kit's red and its logs it is not: rust
        // is their own hue, and there the iron beside them says it.
        const warm = (is >> 16) > 1.5 * ((is >> 8) & 0xff);
        if (!warm && !slate) expect(apart(dull, rusted), `rusted on from dull ${hex(is)} of ${name}`).toBeGreaterThan(0.08);
        if (warm) expect(apart(dull, rusted), `rusted on from dull ${hex(is)} of ${name}`).toBeLessThan(0.08);
        expect(Math.min(apart(moss, rusted), apart(moss, lit(rusted, SHADE)), apart(lit(moss, SHADE), lit(rusted, SHADE))), `moss on ${hex(is)} of ${name}`).toBeGreaterThan(READS);
      }
    }
  });

  test("a building wears the pack's texture, and the little the pack painted a colour is its kind's accents: the lightest hue its walls', another its roof's", () => {
    const [station] = kinds("station", 1);
    const [hut] = kinds("hut", 1);
    const [office] = kinds("office", 1);
    const [works] = kinds("works", 1);
    // A station and a works have the pack's yellow alone: their walls'.
    expect(Object.keys(station!).sort()).toEqual(["glass", "teal", "texture"]);
    expect(Object.keys(works!).sort()).toEqual(["glass", "lavender", "texture"]);
    // A hut and an office have a plant by the door too, green in its pot:
    // their roof's.
    expect(Object.keys(hut!).sort()).toEqual(["glass", "peach", "texture", "yellow"]);
    expect(Object.keys(office!).sort()).toEqual(["glass", "sapphire", "sky", "texture"]);
    // The pack's buildings are iron and white: the accent is a trim.
    for (const of of [station!, hut!, office!, works!]) {
      const accent = Object.entries(of).reduce((sum, [name, area]) => (name === "texture" || name === "glass" ? sum : sum + area), 0);
      expect(accent).toBeGreaterThan(0.1);
      expect(accent).toBeLessThan(of.texture! / 8);
    }
    // A silo's band is its provider's, and the tank has no colour beside it.
    const [silo] = kinds("silo", 1);
    expect(Object.keys(silo!).sort()).toEqual(["texture", TINT]);
    // The rail tile is its rails, flat, in the slate a curve's rails wear.
    expect(Object.keys(kinds("rail", 1)[0]!).sort()).toEqual(["slate"]);
  });

  test("a straight's sleepers and rails are a curve's: the tile has no sleepers, one box lies along both, SLEEPER_THICK thick and SLEEPER_SPACING apart, and the rails and the sleepers wear the paint of the line, running or quiet", () => {
    // mckean asked for sleepers halfway between the pack's tile (0.2 thick,
    // 0.5 apart) and what a curve had (0.1, 0.45).
    expect([SLEEPER_THICK, SLEEPER_SPACING]).toEqual([0.15, 0.475]);
    // Ten tiles of 0.95 from the origin, and a curve from their end. A step
    // that is not 1 would stretch a sleeper that stood on the tile.
    const [from, to] = [{ x: 9.5, z: 0 }, { x: 14, z: 1.5 }];
    const matrices = (of: THREE.InstancedMesh) =>
      Array.from({ length: of.count }, (_, i) => {
        const m = new THREE.Matrix4();
        of.getMatrixAt(i, m);
        return m;
      });
    const places = (of: THREE.InstancedMesh) => matrices(of).map((m) => new THREE.Vector3().setFromMatrixPosition(m));
    for (const quiet of [false, true]) {
      const line = quiet ? "quiet" : "running";
      const rails = new Rails();
      rails.run({ x: 0, z: 0 }, 9.5, 0, quiet);
      rails.curve(from, to, quiet);
      const tiles: THREE.InstancedMesh[] = [];
      const boxes: THREE.InstancedMesh[] = [];
      const swept: THREE.Mesh[] = [];
      rails.build(own.make("rail")).traverse((part) => {
        if (part instanceof THREE.InstancedMesh) (part.geometry instanceof THREE.BoxGeometry ? boxes : tiles).push(part);
        else if (part instanceof THREE.Mesh) swept.push(part);
      });
      // The tile is its rails: nothing of it stands lower than their feet, at
      // 0.05, where the pack's sleepers stood from the ground.
      expect(tiles, line).toHaveLength(1);
      const [position, index] = [tiles[0]!.geometry.getAttribute("position"), tiles[0]!.geometry.getIndex()!];
      expect(Math.min(...Array.from(index.array, (i) => position.getY(i))), line).toBeCloseTo(0.05, 6);
      // The straight's rails wear what the curve's two swept rails wear, and
      // all of them the line's slate: nothing of the tile is the sleepers'
      // tone.
      const slate = paint(quiet ? "quietRail" : "slate");
      expect(swept.map((r) => r.material), line).toEqual([slate, slate]);
      expect([tiles[0]!.material].flat(), line).toEqual([slate]);
      // One box for the run and one for the curve, the same box, the run's
      // first along x.
      expect(boxes, line).toHaveLength(2);
      const [straight, curved] = boxes.sort((a, b) => places(a)[0]!.x - places(b)[0]!.x) as [THREE.InstancedMesh, THREE.InstancedMesh];
      expect(straight.geometry, line).toBe(curved.geometry);
      for (const [way, length] of [[straight, 9.5], [curved, measure(curve(from, to))]] as const) {
        expect(way.material, line).toBe(paint(quiet ? "quietTrack" : "track"));
        // Along the track a sleeper is the box's thickness, and no instance
        // stretches it.
        way.geometry.computeBoundingBox();
        const thick = way.geometry.boundingBox!.getSize(new THREE.Vector3()).x;
        for (const m of matrices(way)) expect(thick * new THREE.Vector3().setFromMatrixScale(m).x, line).toBeCloseTo(SLEEPER_THICK, 6);
        // SLEEPER_SPACING apart, as near as the whole number of them allows:
        // the count is the way's length over it, rounded.
        expect(Math.abs(length / way.count - SLEEPER_SPACING), line).toBeLessThanOrEqual(SLEEPER_SPACING / (2 * way.count) + 1e-9);
      }
      // Across the joint they stand as far apart as along either, so that
      // nobody tells by them where one ends.
      const at = [...places(straight), ...places(curved)];
      at.slice(1).forEach((p, i) => expect(Math.hypot(p.x - at[i]!.x, p.z - at[i]!.z), `${line} ${i}`).toBeCloseTo(SLEEPER_SPACING, 1));
    }
  });

  test("a wagon in the yard wears the kit's texture and nothing else, whatever its bead's type, and night changes none of it", () => {
    const bead = (id: string, type: string): Bead => ({ id, title: id, type, stage: "backlog", depot: "sextant", priority: 2, created_at: "2099-01-01T00:00:00Z" });
    const stock = new Stock(layout({ ...yard, beads: [bead("sextant-a", "task"), bead("sextant-m", "memory"), bead("sextant-s", "spike")] }), own);
    const wears = new Set<THREE.MeshStandardMaterial>();
    for (const id of ["sextant-a", "sextant-m", "sextant-s"]) {
      stock.root.children.find((o) => (o.userData.bead as Bead | undefined)?.id === id)!.traverse((part) => {
        if (part instanceof THREE.Mesh) for (const m of [part.material].flat()) wears.add(m as THREE.MeshStandardMaterial);
      });
    }
    // A file of the pack has one material: its texture, white under it.
    expect(wears.size).toBeGreaterThan(0);
    const as = () => [...wears].map((m) => [m.map !== null, m.name === TINT, m.color.getHex()]);
    for (const is of as()) expect(is).toEqual([true, false, 0xffffff]);
    const day = as();
    dress(true);
    expect(as()).toEqual(day);
    dress(false);
  });

  test("weathering tints the whole wagon, the kit's texture with it, and leaves the kit's own material as it was", () => {
    const now = Date.parse("2099-01-20T00:00:00Z");
    const aged = (id: string, days: number): Bead => ({ id, title: id, type: "task", stage: "backlog", depot: "sextant", priority: 2, created_at: new Date(now - days * 24 * 60 * 60 * 1000).toISOString() });
    const stock = new Stock(layout({ ...yard, beads: [aged("sextant-fresh", 0), aged("sextant-dull", 3), aged("sextant-rusted", 7)] }, {}, now), own);
    const wears = (id: string) => {
      const seen = new Set<THREE.MeshStandardMaterial>();
      stock.root.children.find((o) => (o.userData.bead as Bead | undefined)?.id === id)!.traverse((part) => {
        if (part instanceof THREE.Mesh) for (const m of [part.material].flat()) seen.add(m as THREE.MeshStandardMaterial);
      });
      return [...seen];
    };
    const [fresh] = wears("sextant-fresh");
    expect(fresh!.map).not.toBeNull();
    for (const [id, by] of [["sextant-dull", weathering.dull], ["sextant-rusted", weathering.rusted]] as const) {
      const worn = wears(id);
      // Every part of it: no face keeps the fresh paint.
      expect(worn.length, id).toBe(1);
      expect(worn[0]!.map, id).not.toBeNull();
      expect(worn[0]!.color.getHex(), id).toBe(new THREE.Color(by).getHex());
    }
    // What the kit hands out next is fresh.
    expect(fresh!.color.getHex()).toBe(0xffffff);
    for (let pick = 0; pick < 5; pick++) {
      own.make("wagon", pick).traverse((part) => {
        if (part instanceof THREE.Mesh) expect((part.material as THREE.MeshStandardMaterial).color.getHex()).toBe(0xffffff);
      });
    }
  });

  test("a model whose texture cannot be read is as the pack has it", () => {
    const worn = new THREE.MeshStandardMaterial({ map: new THREE.Texture() });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), worn);
    accented(mesh, [TINT, TINT]);
    expect(mesh.material).toEqual([worn]);
    expect(mesh.castShadow && mesh.receiveShadow).toBe(true);
  });

  test("under the snowflake theme the crew wears Snowflake blue and the roofs snow; the locomotive keeps its livery", async () => {
    vi.stubGlobal("fetch", served);
    const snowy = await loadKit(KIT, "snowflake");
    vi.stubGlobal("fetch", async () => new Response("", { status: 404 }));
    const materials = (o: THREE.Object3D) => {
      const seen = new Set<THREE.Material>();
      o.traverse((part) => {
        if (part instanceof THREE.Mesh) for (const m of [part.material].flat()) seen.add(m as THREE.Material);
      });
      return seen;
    };
    // The crew figure: Snowflake blue on its cap and shirt, the rest the pack's.
    expect(materials(snowy.figure("crew").object).has(paint(SNOWFLAKE))).toBe(true);
    expect(materials(own.figure("crew").object).has(paint(SNOWFLAKE))).toBe(false);
    // Builders keep the pack's colours altogether.
    expect(materials(snowy.figure("builder").object).has(paint(SNOWFLAKE))).toBe(false);
    // Every figure keeps all its faces: sorting runs once, on the model, so
    // a second figure drops none of the first's.
    const faces = (o: THREE.Object3D) => {
      let n = 0;
      o.traverse((part) => {
        if (part instanceof THREE.Mesh) n += (part.geometry as THREE.BufferGeometry).getIndex()!.count;
      });
      return n;
    };
    const first = snowy.figure("crew").object;
    const whole = faces(first);
    snowy.figure("crew");
    expect(faces(first)).toBe(whole);
    // A hut's roof wears snow for its peach, its walls their yellow.
    expect(Object.keys(worn(own.make("hut")))).toContain("peach");
    const hut = Object.keys(worn(snowy.make("hut")));
    expect(hut).toEqual(expect.arrayContaining(["other", "texture", "yellow"]));
    expect(hut).not.toContain("peach");
    // The locomotive keeps its livery's navy and brass.
    expect(Object.keys(worn(snowy.make("locomotive"))).sort()).toEqual(["brass", "navy", "texture"]);
  });
});

describe("the kit's figures", () => {
  // The pack's files as far as a figure goes: one mesh in the texture all
  // its figures share, on a head bone.
  const worn = new THREE.MeshStandardMaterial({ map: new THREE.Texture() });
  let cast: Kit;
  beforeAll(async () => {
    const loading = vi.spyOn(GLTFLoader.prototype, "loadAsync").mockImplementation(async (name) => {
      if (!String(name).startsWith("people/")) throw new Error("no such file");
      const head = new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), worn));
      head.name = "head";
      return { scene: new THREE.Group().add(head), animations: [] } as never;
    });
    cast = await loadKit("/");
    loading.mockRestore();
  });

  test("a figure is the pack's own: its texture as it came, under the yard's sun, and no paint of the palette", () => {
    for (const outfit of ["builder", "reviewer", "crew"] as const) {
      const own: THREE.Mesh[] = [];
      cast.figure(outfit).object.traverse((part) => {
        if (part instanceof THREE.Mesh && !part.parent?.name.startsWith(HAT)) own.push(part);
      });
      expect(own.length, outfit).toBe(1);
      expect(own[0]!.material, outfit).toBe(worn);
      expect(own[0]!.castShadow && own[0]!.receiveShadow, outfit).toBe(true);
    }
    expect(worn.map).not.toBeNull();
  });

  test("a builder's hard hat is hi-vis and a reviewer's white, by day and by night; the crew has none", () => {
    const hats = (outfit: "builder" | "reviewer" | "crew") => {
      const seen: number[] = [];
      cast.figure(outfit).object.getObjectByName(HAT)?.traverse((part) => {
        if (part instanceof THREE.Mesh) seen.push((part.material as THREE.MeshLambertMaterial).color.getHex());
      });
      return seen;
    };
    for (const dark of [false, true]) {
      dress(dark);
      expect(hats("builder")).toEqual([hat.builder, hat.builder]);
      expect(hats("reviewer")).toEqual([hat.reviewer, hat.reviewer]);
      expect(hats("crew")).toEqual([]);
    }
    dress(false);
    expect([hat.builder, hat.reviewer]).toEqual([0xffd21f, 0xffffff]);
  });
});

// A colour as the light has it, and how far two are apart to the eye: their
// distance in Oklab (Ottosson 2020), where 0.02 is about the least that is
// seen and black to white is 1. Two that are READS apart are told from one
// another at a glance, whatever their lightness.
type Triple = [number, number, number];
const READS = 0.1;
const linear = (colour: number): Triple => {
  const { r, g, b } = new THREE.Color(colour);
  return [r, g, b];
};
const times = (a: Triple, b: Triple): Triple => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
const lit = (a: Triple, by: number): Triple => [a[0] * by, a[1] * by, a[2] * by];
const oklab = ([r, g, b]: Triple): Triple => {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const apart = (a: Triple, b: Triple) => {
  const [p, q] = [oklab(a), oklab(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
};

// How far a colour is from grey: the widest gap between its red, green and
// blue, of 1.
const chroma = (colour: number) => {
  const parts = [colour >> 16, (colour >> 8) & 0xff, colour & 0xff];
  return (Math.max(...parts) - Math.min(...parts)) / 255;
};

describe("the palette", () => {
  afterAll(() => dress(false));

  test("by day and by night the tones are near grey, and only what means something is not", () => {
    for (const dark of [false, true]) {
      dress(dark);
      for (const [tone, colour] of Object.entries(palette)) expect(chroma(colour), `${tone} ${dark ? "by night" : "by day"}`).toBeLessThan(0.12);
      // An accent is a colour in both, but for overlay, which is no provider's.
      for (const [accent, colour] of Object.entries(accents)) {
        if (accent !== "overlay") expect(chroma(colour), `${accent} ${dark ? "by night" : "by day"}`).toBeGreaterThan(0.09);
      }
      expect(chroma(accents.overlay)).toBeLessThan(0.12);
    }
    const bold = [lamp.clear, lamp.stop, lamp.wait, tint.chock, hat.builder];
    for (const colour of bold) expect(chroma(colour), colour.toString(16)).toBeGreaterThan(0.5);
  });

  test("the accents are Catppuccin's: Latte's by day and Mocha's by night, under the same names, and their paint changes where it is", () => {
    // As palette.json has them.
    const latte = { rosewater: 0xdc8a78, flamingo: 0xdd7878, pink: 0xea76cb, mauve: 0x8839ef, red: 0xd20f39, maroon: 0xe64553, peach: 0xfe640b, yellow: 0xdf8e1d, green: 0x40a02b, teal: 0x179299, sky: 0x04a5e5, sapphire: 0x209fb5, blue: 0x1e66f5, lavender: 0x7287fd, overlay: 0x8c8fa1 };
    const mocha = { rosewater: 0xf5e0dc, flamingo: 0xf2cdcd, pink: 0xf5c2e7, mauve: 0xcba6f7, red: 0xf38ba8, maroon: 0xeba0ac, peach: 0xfab387, yellow: 0xf9e2af, green: 0xa6e3a1, teal: 0x94e2d5, sky: 0x89dceb, sapphire: 0x74c7ec, blue: 0x89b4fa, lavender: 0xb4befe, overlay: 0x7f849c };
    dress(false);
    const mauve = paint("mauve");
    const rusted = tinted(mauve, weathering.rusted) as THREE.MeshLambertMaterial;
    expect(accents).toEqual(latte);
    // An accent as an hour has it is asked for by the hour, whatever the palette wears.
    for (const name of Object.keys(latte) as Accent[]) {
      expect(accentAt(name, false), name).toBe(latte[name]);
      expect(accentAt(name, true), name).toBe(mocha[name]);
    }
    expect(mauve.color.getHex()).toBe(latte.mauve);
    expect(shade("mauve")).toBe(latte.mauve);
    expect(shade("wall")).toBe(palette.wall);
    dress(true);
    expect(accents).toEqual(mocha);
    expect(paint("mauve")).toBe(mauve);
    expect(mauve.color.getHex()).toBe(mocha.mauve);
    expect(rusted.color.getHex()).toBe(new THREE.Color(mocha.mauve).multiply(new THREE.Color(weathering.rusted)).getHex());
    dress(false);
    expect(mauve.color.getHex()).toBe(latte.mauve);
  });

  test("a building is its kind's two accents; none is red or maroon, which are a fault's", () => {
    expect(Object.keys(building).sort()).toEqual(["board", "box", "hut", "office", "post", "silo", "station", "works"]);
    const worn: Accent[] = Object.values(building).flat();
    for (const accent of worn) {
      expect(Object.keys(accents)).toContain(accent);
      expect(["red", "maroon"]).not.toContain(accent);
    }
    // The kinds of building that stand in a depot are told apart by their roofs.
    const roofs = (["station", "hut", "office", "works"] as const).map((kind) => building[kind][1]);
    expect(new Set(roofs).size).toBe(4);
  });

  test("a provider's band stands out from its silo, and from another provider's, by day and by night", () => {
    for (const dark of [false, true]) {
      dress(dark);
      const bands = ["claude", "codex", "kimi", "any other"].map(liveried);
      expect(bands).toEqual(["peach", "green", "blue", "overlay"]);
      for (const band of bands) {
        for (const wall of building.silo) expect(apart(linear(shade(band)), linear(shade(wall))), `${band} on ${wall} ${dark ? "by night" : "by day"}`).toBeGreaterThan(READS);
        for (const other of bands) if (other !== band) expect(apart(linear(shade(band)), linear(shade(other))), `${band} by ${other}`).toBeGreaterThan(READS);
      }
    }
  });

  test("night is the same picture: the ground dark, the labels turned round, and every tone in its place between the others", () => {
    const light = (colour: number) => (colour >> 16) + ((colour >> 8) & 0xff) + (colour & 0xff);
    const order = () => (["slate", "roof", "pale", "wall"] satisfies Tone[]).sort((a, b) => light(palette[b]) - light(palette[a]));
    dress(false);
    const day = { ...palette };
    expect(order()).toEqual(["wall", "pale", "roof", "slate"]);
    expect(light(day.bed)).toBeLessThan(light(day.ground));
    expect(light(day.ink)).toBeLessThan(light(day.pill));
    // A label's pill is lighter than the bed it stands on, so it has an edge there.
    expect(light(day.pill)).toBeGreaterThan(light(day.bed));
    dress(true);
    expect(order()).toEqual(["wall", "pale", "roof", "slate"]);
    // Darker than --dusk-800, the bed's grey.
    expect(light(palette.ground)).toBeLessThan(light(0x232426));
    expect(light(palette.bed)).toBeGreaterThan(light(palette.ground));
    expect(light(palette.ink)).toBeGreaterThan(light(palette.pill));
    expect(light(palette.pill)).toBeGreaterThan(light(palette.bed));
    for (const tone of Object.keys(day) as Tone[]) expect(palette[tone], tone).not.toBe(day[tone]);
  });

  test("night changes a tone's paint where it is, and the weathered paint made of it; a lamp's stays, and a provider's is its accent's", () => {
    dress(false);
    const wall = paint("wall");
    const rusted = tinted(wall, weathering.rusted);
    const stop = paint(lamp.stop);
    const claude = paint(liveried("claude"));
    const by = (of: THREE.MeshLambertMaterial) => of.color.clone().multiply(new THREE.Color(weathering.rusted)).getHex();
    const day = wall.color.getHex();
    expect((rusted as THREE.MeshLambertMaterial).color.getHex()).toBe(by(wall));
    dress(true);
    expect(wall.color.getHex()).toBe(palette.wall);
    expect(wall.color.getHex()).not.toBe(day);
    expect(tinted(wall, weathering.rusted)).toBe(rusted);
    expect((rusted as THREE.MeshLambertMaterial).color.getHex()).toBe(by(wall));
    expect(stop.color.getHex()).toBe(lamp.stop);
    expect(livery.claude).toBe("peach");
    expect(claude.color.getHex()).toBe(accents.peach);
    // A provider with no colour is overlay, as overlay is now.
    expect(paint(liveried("grok")).color.getHex()).toBe(accents.overlay);
    dress(false);
    expect(wall.color.getHex()).toBe(day);
  });
});

describe("the box the first view holds", () => {
  // A dir depot with no flow, as a fresh yard has it: a board and nothing on it.
  const bare: Yard = { ...yard, depots: [{ name: "papers", kind: "dir" }], flows: [{ depot: "papers", flows: [] }], routes: [], peers: [], beads: [] };

  test("a board with no flow has its whole plot in it, in whatever slot it stands", () => {
    for (const slot of [0, 4]) {
      const l = layout(bare, { depots: { papers: slot } });
      const board = l.boards[0]!;
      expect(l.tracks).toEqual([]);
      expect(board.width).toBeGreaterThan(0);
      expect(board.depth).toBeGreaterThan(0);
      const { min, max } = draw(l, kit).bounds;
      expect(min.x).toBeLessThanOrEqual(board.at.x);
      expect(min.z).toBeLessThanOrEqual(board.at.z);
      expect(max.x).toBeGreaterThanOrEqual(board.at.x + board.width);
      expect(max.z).toBeGreaterThanOrEqual(board.at.z + board.depth);
    }
  });

  test("it is as high as the signal boxes: their signs are not over the view's edge", () => {
    const { min, max } = draw(layout(bare), kit).bounds;
    expect(min.y).toBe(0);
    expect(max.y).toBeGreaterThanOrEqual(new THREE.Box3().setFromObject(draw(layout(bare), kit).root).max.y);
  });
});

describe("the rails of a track", () => {
  // Where the laid tiles stand, how they are turned and scaled, and of what
  // material: every instance of the rails' meshes.
  interface Tile {
    x: number;
    z: number;
    yaw: number;
    sx: number;
    sz: number;
    mats: THREE.Material[];
    // A sleeper's box, a straight's or a curve's, told from a straight's
    // tile by its size: a box is under 0.5 across and the tile is 0.7. No
    // place tells them apart: a straight's sleepers stand on its tiles' line,
    // and a curve's middle one over the return line.
    sleeper: boolean;
  }
  const tiles = (l: ReturnType<typeof layout>): Tile[] => {
    const found: Tile[] = [];
    draw(l, kit).root.traverse((part) => {
      if (!(part instanceof THREE.InstancedMesh)) return;
      const m = new THREE.Matrix4();
      const at = new THREE.Vector3();
      const turn = new THREE.Quaternion();
      const scale = new THREE.Vector3();
      const mats = Array.isArray(part.material) ? part.material : [part.material];
      part.geometry.computeBoundingBox();
      const sleeper = part.geometry.boundingBox!.getSize(new THREE.Vector3()).x < 0.5;
      for (let i = 0; i < part.count; i++) {
        part.getMatrixAt(i, m);
        m.decompose(at, turn, scale);
        found.push({ x: at.x, z: at.z, yaw: new THREE.Euler().setFromQuaternion(turn).y, sx: scale.x, sz: scale.z, mats, sleeper });
      }
    });
    return found;
  };

  // The swept rails: every mesh that is no instance, with its box and what
  // it wears. A curve's rails are low on the ground and span the curve.
  interface Span {
    min: THREE.Vector3;
    max: THREE.Vector3;
    wears: THREE.Material;
  }
  const spans = (l: ReturnType<typeof layout>): Span[] => {
    const found: Span[] = [];
    draw(l, kit).root.traverse((part) => {
      if (!(part instanceof THREE.Mesh) || part instanceof THREE.InstancedMesh) return;
      const box = new THREE.Box3().setFromObject(part);
      found.push({ min: box.min, max: box.max, wears: part.material as THREE.Material });
    });
    return found;
  };

  test("the return line runs over the headshunt's points, then as rail beside every track to the buffer", () => {
    const l = layout(yard);
    expect(l.tracks.length).toBeGreaterThan(0);
    const laid = tiles(l);
    for (const t of l.tracks) {
      const ends = turnout(t.at.x - HEADSHUNT, t.at.z);
      // An instance matrix is stored in float32: its z is the tile's within
      // rounding, well under a tile from any other rail.
      const on = laid.filter((p) => !p.sleeper && Math.abs(p.z - (t.at.z + RETURN_Z)) < 1e-4 && p.x > ends.to.x).map((p) => p.x);
      // The straight's tiles, each about a unit long: the first and last
      // centres stand half a tile in from each end. To five places: at the
      // far end a unit is millions of float32 steps from the origin.
      const length = t.at.x + t.length - ends.to.x;
      const step = length / Math.max(1, Math.round(length));
      expect(Math.min(...on), t.key).toBeCloseTo(ends.to.x + step / 2, 5);
      expect(Math.max(...on), t.key).toBeCloseTo(ends.to.x + length - step / 2, 5);
      // The points' curve before it: swept rails from the single track out to
      // the return line, with single sleepers along it, SLEEPER_SPACING
      // apart, joining both tangentially.
      const bent = laid
        .filter((p) => p.sleeper && p.x > ends.from.x - 0.01 && p.x < ends.to.x + 0.01 && p.z < t.at.z - 1e-4 && p.z > t.at.z + RETURN_Z + 1e-4)
        .sort((a, b) => a.x - b.x);
      expect(bent.length, t.key).toBe(Math.round(measure(curve(ends.from, ends.to)) / SLEEPER_SPACING));
      const straight = laid.find((p) => !p.sleeper && Math.abs(p.z - (t.at.z + RETURN_Z)) < 1e-4 && p.x > ends.to.x)!.yaw;
      expect(Math.abs(bent[0]!.yaw - straight), t.key).toBeLessThan(0.3);
      expect(Math.abs(bent.at(-1)!.yaw - straight), t.key).toBeLessThan(0.3);
      expect(Math.max(...bent.map((p) => Math.abs(p.yaw - straight))), t.key).toBeGreaterThan(0.5);
      for (const p of bent) {
        expect(p.mats, t.key).toContain(paint("quietTrack"));
        expect(p.sx, t.key).toBeCloseTo(1, 6);
        expect(p.sz, t.key).toBeCloseTo(1, 6);
      }
    }
    // One mesh per rail, low on the ground and spanning the points. Every
    // track's points stand at the same x, and nothing else wears the
    // return line's rail, so the count is over the whole yard.
    const low = spans(l).filter((r) => r.wears === paint("quietRail") && r.max.y < 1);
    expect(low.length).toBe(2 * l.tracks.length);
    const shared = turnout(l.tracks[0]!.at.x - HEADSHUNT, l.tracks[0]!.at.z);
    for (const r of low) {
      expect(r.min.x).toBeLessThan(shared.from.x + 0.1);
      expect(r.max.x).toBeGreaterThan(shared.to.x - 0.1);
    }
  });

  test("a siding's points are a curve that joins the main line and the stub tangentially", () => {
    const l = layout(yard);
    expect(l.sidings.length).toBeGreaterThan(0);
    const laid = tiles(l);
    const low = spans(l);
    for (const s of l.sidings) {
      const main = s.at.z - SIDING_Z;
      const from = { x: s.at.x + SIDING_Z, z: main };
      // The curve's sleepers: between the main line and the stub, and not
      // the return line's. Its straight's sleepers stand there too and are
      // told from them by their paint, not by place: the curve's middle
      // sleeper stands over the return line.
      const bent = laid
        .filter((p) => p.sleeper && !p.mats.includes(paint("quietTrack")) && p.x > from.x - 0.01 && p.x < s.at.x + 0.01 && p.z < main - 1e-4 && p.z > s.at.z + 1e-4)
        .sort((a, b) => a.x - b.x);
      expect(bent.length, s.key).toBe(Math.round(measure(curve(from, s.at)) / SLEEPER_SPACING));
      const straight = laid.find((p) => !p.sleeper && Math.abs(p.z - main) < 1e-4)!.yaw;
      expect(Math.abs(bent[0]!.yaw - straight), s.key).toBeLessThan(0.3);
      expect(Math.abs(bent.at(-1)!.yaw - straight), s.key).toBeLessThan(0.3);
      expect(Math.max(...bent.map((p) => Math.abs(p.yaw - straight))), s.key).toBeGreaterThan(0.8);
      // Single sleepers in the main line's colours, each turned to the
      // tangent and not scaled.
      for (const p of bent) {
        expect(p.mats, s.key).toContain(paint("track"));
        expect(p.sx, s.key).toBeCloseTo(1, 6);
        expect(p.sz, s.key).toBeCloseTo(1, 6);
      }
      // One mesh per rail, low on the ground, spanning the points and
      // centred on them; what else is slate is small, high or elsewhere.
      // Points at the same x serve other tracks, far up the page.
      const middle = (r: { min: THREE.Vector3; max: THREE.Vector3 }) => (r.min.z + r.max.z) / 2;
      expect(
        low.filter((r) => r.wears === paint("slate") && r.max.y < 1 && r.min.x < from.x + 0.1 && r.max.x > s.at.x - 0.1 && middle(r) > s.at.z - 0.4 && middle(r) < main + 0.4)
          .length,
        s.key,
      ).toBe(2);
    }
  });

  test("the return line uses quieter sleepers and rails than the running line", () => {
    const l = layout(yard);
    const running = new Set<THREE.Material>();
    const returns = new Set<THREE.Material>();
    // Give the rail tile both face materials; loadKit's missing-file fallback
    // is a single-color box and cannot exercise the rail-face remapping.
    const twoToneRail: Kit = {
      make: (part, pick) => part === "rail"
        ? new THREE.Group().add(
          new THREE.Mesh(new THREE.BoxGeometry(1, 0.12, 0.8), paint("track")),
          new THREE.Mesh(new THREE.BoxGeometry(1, 0.04, 0.08), paint("slate")),
        )
        : kit.make(part, pick),
      figure: (outfit, pick) => kit.figure(outfit, pick),
    };
    draw(l, twoToneRail).root.traverse((part) => {
      if (!(part instanceof THREE.InstancedMesh)) return;
      let onRunning = false;
      let onReturn = false;
      const m = new THREE.Matrix4();
      for (let i = 0; i < part.count; i++) {
        const z = new THREE.Vector3().setFromMatrixPosition(part.getMatrixAt(i, m)).z;
        if (l.tracks.some((t) => Math.abs(z - t.at.z) < 1e-4)) onRunning = true;
        if (l.tracks.some((t) => Math.abs(z - (t.at.z + RETURN_Z)) < 1e-4)) onReturn = true;
      }
      const materials = Array.isArray(part.material) ? part.material : [part.material];
      if (onRunning) materials.forEach((material) => running.add(material));
      if (onReturn) materials.forEach((material) => returns.add(material));
    });
    expect(running).toContain(paint("track"));
    expect(running).toContain(paint("slate"));
    expect(returns).toContain(paint("quietTrack"));
    expect(returns).toContain(paint("quietRail"));
    expect(returns).not.toContain(paint("track"));
    expect(returns).not.toContain(paint("slate"));
  });

  test("the return line is the main line's gauge: its instances share the running line's z scale", () => {
    const l = layout(yard);
    const running: number[] = [];
    const returns: number[] = [];
    draw(l, kit).root.traverse((part) => {
      if (!(part instanceof THREE.InstancedMesh)) return;
      const m = new THREE.Matrix4();
      const at = new THREE.Vector3();
      const turn = new THREE.Quaternion();
      const scale = new THREE.Vector3();
      for (let i = 0; i < part.count; i++) {
        part.getMatrixAt(i, m);
        m.decompose(at, turn, scale);
        if (l.tracks.some((t) => Math.abs(at.z - t.at.z) < 1e-4)) running.push(scale.z);
        else if (l.tracks.some((t) => Math.abs(at.z - (t.at.z + RETURN_Z)) < 1e-4)) returns.push(scale.z);
      }
    });
    expect(running.length).toBeGreaterThan(0);
    expect(returns.length).toBeGreaterThan(0);
    for (const z of running) expect(z).toBeCloseTo(1, 6);
    for (const z of returns) expect(z).toBeCloseTo(1, 6);
  });

  // A placed track: one flow of three stages, none of them a person's, with
  // the platforms put where the page likes (src/pieces.ts lays the rails).
  const pier = { ...yard, depots: [{ name: "pier", kind: "git", base: "main" }], flows: [{ depot: "pier", flows: [{ name: "default", stages: [{ stage: "one", next: ["two"] }, { stage: "two", next: ["three"] }, { stage: "three", terminal: true }] }] }], groups: [], routes: [], crew: [], peers: [], beads: [], edges: [] } satisfies Yard;
  const placing = (put: Record<string, { x: number; z: number }>) => layout(pier, {}, undefined, {}, [], put);
  // The buffer stops: the slate post of each, 0.3 by 0.9 by 1.1.
  const buffers = (l: ReturnType<typeof layout>) => {
    const found: { x: number; z: number }[] = [];
    draw(l, kit).root.traverse((part) => {
      const box = part instanceof THREE.Mesh && part.geometry instanceof THREE.BoxGeometry ? part.geometry.parameters : undefined;
      if (box?.width === 0.3 && box.height === 0.9 && box.depth === 1.1) found.push({ x: part.position.x, z: part.position.z });
    });
    return found.sort((a, b) => a.x - b.x);
  };

  test("a placed track is laid from its path: straights as tiles at their angle, turns swept, no return line, a buffer at each end", () => {
    // Stage two is 15 below stage one's rail: an S with six of straight along z between its turns.
    const l = placing({ "pier/default/one": { x: 0, z: 12 }, "pier/default/two": { x: 33, z: 27 }, "pier/default/three": { x: 60, z: 27 } });
    const laid = tiles(l);
    const tilesOf = (on: (p: Tile) => boolean) => laid.filter((p) => !p.sleeper && on(p));
    // The headshunt and the first piece: eighteen tiles along x, from -12 to 6.
    const first = tilesOf((p) => Math.abs(p.z - 12) < 1e-4);
    expect(first.map((p) => p.x).sort((a, b) => a - b).map((x) => Math.round(x * 100) / 100)).toEqual(Array.from({ length: 18 }, (_, i) => -11.5 + i));
    // The straight along z between the turns, six tiles laid down the page.
    const across = tilesOf((p) => Math.abs(p.x - 10.5) < 1e-4);
    expect(across.map((p) => Math.round(p.z * 100) / 100).sort((a, b) => a - b)).toEqual(Array.from({ length: 6 }, (_, i) => 17 + i));
    for (const p of across) expect(p.yaw).toBeCloseTo(-Math.PI / 2, 5);
    // The second piece, the third and the straight join between are one run along x, 51 tiles to the last piece's end.
    const last = tilesOf((p) => Math.abs(p.z - 27) < 1e-4);
    expect(last).toHaveLength(51);
    expect(Math.min(...last.map((p) => p.x))).toBeCloseTo(15.5, 4);
    expect(Math.max(...last.map((p) => p.x))).toBeCloseTo(65.5, 4);
    for (const p of [...first, ...last]) expect(Math.abs(p.yaw)).toBeLessThan(1e-6);
    // Nothing else is straight track, and nothing of it is quiet: no return line, no turnout.
    expect(tilesOf(() => true)).toHaveLength(18 + 6 + 51);
    expect(laid.some((p) => p.mats.includes(paint("quietTrack")) || p.mats.includes(paint("quietRail")))).toBe(false);
    expect(spans(l).some((r) => r.wears === paint("quietRail"))).toBe(false);
    // The turns are swept: two rails for each, along the quarter. Every stretch, a turn or a straight, has a sleeper every SLEEPER_SPACING of it.
    const turns = stretches(l.tracks[0]!.path!).filter((s) => s.turn);
    expect(turns).toHaveLength(2);
    const swept = spans(l).filter((r) => r.wears === paint("slate") && r.max.y < 1 && r.max.x - r.min.x > 2);
    expect(swept).toHaveLength(4);
    for (const r of swept) {
      expect(r.min.x).toBeGreaterThan(6 - 0.31);
      expect(r.max.x).toBeLessThan(15 + 0.31);
    }
    const sleepers = laid.filter((p) => p.sleeper);
    expect(sleepers).toHaveLength(stretches(l.tracks[0]!.path!).reduce((n, s) => n + Math.max(1, Math.round(measure(s.way) / SLEEPER_SPACING)), 0));
    for (const p of sleepers) {
      expect(p.mats).toContain(paint("track"));
      expect(p.sx).toBeCloseTo(1, 6);
      expect(p.sz).toBeCloseTo(1, 6);
    }
    // The buffers stand past the path's two ends, along x.
    expect(buffers(l)).toEqual([
      { x: expect.closeTo(-12.15, 5), z: 12 },
      { x: expect.closeTo(66.15, 5), z: 27 },
    ]);
  });

  test("a placed track with every platform in its slot lays the main line it had, and not its return line", () => {
    const slots = Object.fromEntries(["one", "two", "three"].map((stage, i) => [`pier/default/${stage}`, { x: i * 12, z: layout(pier).tracks[0]!.at.z }]));
    const [was, now] = [layout(pier), placing(slots)];
    const running = (l: ReturnType<typeof layout>) =>
      tiles(l)
        .filter((p) => !p.sleeper && Math.abs(p.z - l.tracks[0]!.at.z) < 1e-4)
        .sort((a, b) => a.x - b.x);
    expect(running(now)).toHaveLength(running(was).length);
    running(now).forEach((p, i) => {
      expect(p.x).toBeCloseTo(running(was)[i]!.x, 5);
      expect(p.sx).toBeCloseTo(running(was)[i]!.sx, 5);
      expect(Math.abs(p.yaw)).toBeLessThan(1e-6);
    });
    expect(buffers(now)).toEqual(buffers(was));
    // Only the return line is no more.
    expect(tiles(was).some((p) => p.mats.includes(paint("quietTrack")))).toBe(true);
    expect(tiles(now).some((p) => p.mats.includes(paint("quietTrack")))).toBe(false);
    // Its sleepers lie along the main line alone: no turnout's curve.
    expect(tiles(now).filter((p) => p.sleeper && Math.abs(p.z - now.tracks[0]!.at.z) > 1e-4)).toHaveLength(0);
  });

  test("a loop's rails are swept a half gauge either side of its path all the way round, and its sleepers lie on it", () => {
    // Stage two is 24 below stage one and 12 to its left: a half circle, a
    // straight, a turn, a straight and a turn, and the third a straight on.
    const l = placing({ "pier/default/one": { x: 0, z: 12 }, "pier/default/two": { x: -6, z: 36 }, "pier/default/three": { x: 24, z: 36 } });
    const turns = stretches(l.tracks[0]!.path!).filter((s) => s.turn);
    expect(turns).toHaveLength(3);
    const near = (p: { x: number; z: number }, of = turns) =>
      Math.min(
        ...of.flatMap(({ way }) =>
          way.slice(1).map((b, i) => {
            const a = way[i]!;
            const t = Math.min(1, Math.max(0, ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / ((b.x - a.x) ** 2 + (b.z - a.z) ** 2)));
            return Math.hypot(p.x - (a.x + (b.x - a.x) * t), p.z - (a.z + (b.z - a.z) * t));
          }),
        ),
      );
    const swept = spans(l).filter((r) => r.wears === paint("slate") && r.max.y < 1 && r.max.x - r.min.x > 2);
    expect(swept).toHaveLength(6);
    // Every corner of every rail's ring is a half gauge (0.3) from the path, give or take the rail's width.
    const corners: { x: number; z: number }[] = [];
    draw(l, kit).root.traverse((part) => {
      if (!(part instanceof THREE.Mesh) || part instanceof THREE.InstancedMesh || part.material !== paint("slate") || part.position.y !== 0) return;
      const at = (part.geometry as THREE.BufferGeometry).getAttribute("position");
      if (at.count < 40) return;
      for (let i = 0; i < at.count; i++) corners.push({ x: at.getX(i), z: at.getZ(i) });
    });
    expect(corners.length).toBeGreaterThan(1000);
    for (const p of corners) {
      expect(near(p)).toBeGreaterThan(0.24);
      expect(near(p)).toBeLessThan(0.36);
    }
    // Its sleepers lie on the path, the straights' as the turns'.
    const path = stretches(l.tracks[0]!.path!);
    for (const sleeper of tiles(l).filter((p) => p.sleeper)) expect(near(sleeper, path)).toBeLessThan(0.01);
  });

  // A placed track with a platform of three bays: stage two works its beads with a group of hands, 48 on from the first, level.
  const crewed = (limit: number): Yard => ({
    ...pier,
    groups: [{ name: "pier-hands", runner: "herdr", limit }],
    flows: [{ depot: "pier", flows: [{ name: "default", stages: [{ stage: "one", next: ["two"] }, { stage: "two", group: "pier-hands", next: ["three"] }, { stage: "three", terminal: true }] }] }],
    routes: [{ stage: "two", depot: "pier", group: "pier-hands", priority: 10 }],
  });
  const row = { "pier/default/one": { x: 0, z: 12 }, "pier/default/two": { x: 48, z: 12 }, "pier/default/three": { x: 96, z: 12 } };

  test("a platform's bays are laid as a siding's points are: a straight of tiles along x, a turnout swept either side of it, and sleepers along all of it", () => {
    const l = layout(crewed(3), {}, undefined, {}, [], row);
    expect(l.tracks[0]!.bays).toHaveLength(2);
    const laid = tiles(l);
    const tilesOf = (on: (p: Tile) => boolean) => laid.filter((p) => !p.sleeper && on(p));
    // Each bay's straight is the piece's length, 12, as tiles at its rail, from 42 to 54: a step of the grid further out for each bay.
    for (const bay of [1, 2]) {
      const z = 12 - 1.5 * bay;
      const straight = tilesOf((p) => Math.abs(p.z - z) < 1e-4);
      expect(straight.map((p) => Math.round(p.x * 100) / 100).sort((a, b) => a - b), `bay ${bay}`).toEqual(Array.from({ length: 12 }, (_, i) => 42.5 + i));
      for (const p of straight) expect(Math.abs(p.yaw)).toBeLessThan(1e-6);
    }
    // The rail the platform stands on is the track's: one straight, as it was, from the headshunt to the last piece.
    expect(tilesOf((p) => Math.abs(p.z - 12) < 1e-4)).toHaveLength(102 - -12);
    expect(tilesOf(() => true)).toHaveLength(102 - -12 + 2 * 12);
    // Two turnouts to each bay, two rails to each, swept along the S: all of them within the bay's own reach of the rail.
    const swept = spans(l).filter((r) => r.wears === paint("slate") && r.max.y < 1 && r.max.x - r.min.x > 2);
    expect(swept).toHaveLength(8);
    for (const r of swept) {
      expect(r.min.x).toBeGreaterThan(36 - 0.31);
      expect(r.max.x).toBeLessThan(60 + 0.31);
      // A half gauge to either side of the S, and the rail's own width past that.
      expect(r.max.z).toBeLessThan(12 + 0.36);
      expect(r.min.z).toBeGreaterThan(12 - 3 - 0.36);
    }
    // Sleepers along every stretch of every bay, as along the rail, and no quiet rail: a placed track has no return line.
    const every = [...stretches(l.tracks[0]!.path!), ...l.tracks[0]!.bays!.flatMap((bay) => stretches(bay))];
    expect(laid.filter((p) => p.sleeper)).toHaveLength(every.reduce((n, s) => n + Math.max(1, Math.round(measure(s.way) / SLEEPER_SPACING)), 0));
    expect(laid.some((p) => p.mats.includes(paint("quietTrack")) || p.mats.includes(paint("quietRail")))).toBe(false);
    expect(spans(l).some((r) => r.wears === paint("quietRail"))).toBe(false);
  });

  test("a platform of one bay, and a stage that nobody works, have none to lay: the track is as it was", () => {
    const one = layout(crewed(1), {}, undefined, {}, [], row);
    const plain = layout({ ...crewed(3), groups: [] }, {}, undefined, {}, [], row);
    for (const l of [one, plain]) {
      expect(l.tracks[0]!.bays).toBeUndefined();
      expect(tiles(l).filter((p) => !p.sleeper && Math.abs(p.z - 12) > 1e-4)).toEqual([]);
      expect(spans(l).filter((r) => r.wears === paint("slate") && r.max.y < 1 && r.max.x - r.min.x > 2)).toHaveLength(0);
    }
  });
});

describe("a curve's swept rails and sleepers", () => {
  // A siding's points and the headshunt's turnout, as motion.ts lays them:
  // one mesh per rail swept along the bezier, single sleepers along it by
  // arc length, SLEEPER_SPACING apart.
  const siding = { from: { x: 19.3 + SIDING_Z, z: 10 }, to: { x: 19.3, z: 10 + SIDING_Z } };
  const bends = [siding, turnout(-12, 10)];

  // A curve on its own: its rails and its sleepers' instances.
  const built = (from: { x: number; z: number }, to: { x: number; z: number }, quiet = false) => {
    const rails = new Rails();
    rails.curve(from, to, quiet);
    const swept: THREE.Mesh[] = [];
    const sleepers: THREE.Matrix4[] = [];
    rails.build(kit.make("rail")).traverse((part) => {
      if (part instanceof THREE.InstancedMesh) {
        const m = new THREE.Matrix4();
        for (let i = 0; i < part.count; i++) sleepers.push(part.getMatrixAt(i, m).clone());
      } else if (part instanceof THREE.Mesh) swept.push(part);
    });
    return { swept, sleepers };
  };

  test("each rail spans from the first to the last sample, a half gauge to either side", () => {
    for (const { from, to } of bends) {
      const { swept } = built(from, to);
      expect(swept.map((rail) => rail.material)).toEqual([paint("slate"), paint("slate")]);
      // The rails' ends stand where the curve does, a half gauge (0.3) to
      // either side of it: the tangents run along x at both ends, so the
      // offset is across it, in z. A rail's end corners stand 0.05 across
      // from its middle.
      for (const end of [from, to]) {
        for (const side of [0.3, -0.3]) {
          const near = swept.some((rail) => {
            const at = (rail.geometry as THREE.BufferGeometry).getAttribute("position");
            for (let i = 0; i < at.count; i++) {
              if (Math.hypot(at.getX(i) - end.x, at.getZ(i) - (end.z + side)) < 0.06) return true;
            }
            return false;
          });
          expect(near, `${end.x},${end.z} ${side}`).toBe(true);
        }
      }
    }
  });

  test("sleepers lie along the curve by arc length, SLEEPER_SPACING apart and unscaled", () => {
    for (const { from, to } of bends) {
      const way = curve(from, to);
      const { sleepers } = built(from, to);
      expect(sleepers.length).toBe(Math.round(measure(way) / SLEEPER_SPACING));
      const at = sleepers.map((m) => new THREE.Vector3().setFromMatrixPosition(m));
      // Evenly spaced, about SLEEPER_SPACING apart.
      const gaps = at.slice(1).map((p, i) => Math.hypot(p.x - at[i]!.x, p.z - at[i]!.z));
      for (const gap of gaps) expect(gap).toBeCloseTo(measure(way) / sleepers.length, 1);
      expect(measure(way) / sleepers.length).toBeCloseTo(SLEEPER_SPACING, 1);
      // Each turned to the tangent: joining the straights at both ends,
      // steepest halfway over. And not scaled.
      const yaw = sleepers.map((m) => {
        const p = new THREE.Vector3();
        const turn = new THREE.Quaternion();
        const scale = new THREE.Vector3();
        m.decompose(p, turn, scale);
        expect(scale.x).toBeCloseTo(1, 6);
        expect(scale.y).toBeCloseTo(1, 6);
        expect(scale.z).toBeCloseTo(1, 6);
        return new THREE.Euler().setFromQuaternion(turn).y;
      });
      expect(Math.abs(yaw[0]!)).toBeLessThan(0.3);
      expect(Math.abs(yaw.at(-1)!)).toBeLessThan(0.3);
      expect(Math.max(...yaw.map(Math.abs))).toBeGreaterThan(0.5);
      // On the curve: each within a sleeper's thickness of the waypoints' line.
      for (const p of at) {
        const near = way.slice(0, -1).some((a, i) => {
          const b = way[i + 1]!;
          const t = Math.min(1, Math.max(0, ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / ((b.x - a.x) ** 2 + (b.z - a.z) ** 2)));
          return Math.hypot(p.x - (a.x + (b.x - a.x) * t), p.z - (a.z + (b.z - a.z) * t)) < 0.1;
        });
        expect(near, `${p.x},${p.z}`).toBe(true);
      }
    }
  });

  test("a quiet curve wears the return line's colours", () => {
    const rails = new Rails();
    rails.curve(turnout(-12, 10).from, turnout(-12, 10).to, true);
    const worn = new Set<THREE.Material>();
    rails.build(kit.make("rail")).traverse((part) => {
      if (part instanceof THREE.Mesh) [part.material].flat().forEach((m) => worn.add(m as THREE.Material));
    });
    expect(worn).toEqual(new Set([paint("quietRail"), paint("quietTrack")]));
  });
});

describe("the figures of the stock", () => {
  const idle = yard.beads.filter((b) => b.group !== "wharf-builders");
  const work: Bead = { id: "sextant-w", title: "w", type: "task", stage: "new", depot: "sextant", group: "wharf-builders", working: true, priority: 2, created_at: "2000-01-01T00:00:00Z" };
  const quiet = layout({ ...yard, beads: [...idle, { ...work, working: false }] });
  const busy = layout({ ...yard, beads: [...idle, work] });
  // The wagon's board has a hut of its own: the figure comes from there.
  const place = people(quiet).find((p) => p.key.startsWith("sextant/default/new/wharf-builders#"))!;
  const post = busy.work.find((w) => w.key === work.id)!;
  // The figure of the first place of the builders' hut.
  const first = (stock: Stock) => {
    const crew = stock.root.children.filter((o) => o.userData.crew === true);
    expect(crew.length).toBe(people(quiet).length);
    return crew.find((o) => o.position.x === place.at.x && o.position.z === place.at.z) ?? crew.find((o) => o.userData.bead?.id === work.id)!;
  };

  const home = (figure: THREE.Object3D) => {
    expect(figure.position.x).toBeCloseTo(place.at.x);
    expect(figure.position.y).toBe(0);
    expect(figure.position.z).toBeCloseTo(place.at.z);
  };

  test("a session start walks one out of its place to the wagon, the end back", () => {
    const stock = new Stock(quiet, kit);
    const figure = first(stock);
    home(figure);
    expect(stock.beads).not.toContain(figure);

    stock.show(busy, { tween: true });
    // Not there at once: it has a way to go, and is on it.
    expect(figure.position).toMatchObject({ x: place.at.x, z: place.at.z });
    expect(stock.tick(WALK_MAX / 4)).toBe(true);
    const under = { x: figure.position.x, z: figure.position.z };
    expect(under).not.toEqual(place.at);
    expect(under).not.toEqual(post.at);
    // On the ground until the platform.
    expect(figure.position.y).toBe(0);
    stock.tick(WALK_MAX);
    expect(figure.position.x).toBeCloseTo(post.at.x);
    expect(figure.position.z).toBeCloseTo(post.at.z);
    // Up on the platform, turned to its wagon, and the bead's under the pointer.
    expect(figure.position.y).toBeGreaterThan(0.4);
    stock.tick(1);
    expect(figure.rotation.y).toBeCloseTo(Math.PI / 2);
    expect(stock.beads).toContain(figure);
    expect(tip(figure.userData.bead as Bead, figure.userData.crew === true)).toContain("sextant-w — session of wharf-builders");
    // A box figure at work moves nothing more.
    expect(stock.tick(0.1)).toBe(false);

    stock.show(quiet, { tween: true });
    stock.tick(WALK_MAX / 4);
    expect(figure.position.x).not.toBeCloseTo(post.at.x);
    stock.tick(WALK_MAX);
    home(figure);
    expect(stock.beads).not.toContain(figure);
  });

  test("an end during the walk turns the figure home from where it is", () => {
    const stock = new Stock(quiet, kit);
    const figure = first(stock);
    stock.show(busy, { tween: true });
    stock.tick(WALK_MAX / 4);
    const interrupted = { x: figure.position.x, z: figure.position.z };
    expect(interrupted).not.toEqual(place.at);
    stock.show(quiet, { tween: true });
    // It heads home from its current point instead of visiting the wagon.
    stock.tick(WALK_MAX / 4);
    expect(figure.position.x).toBeLessThan(interrupted.x);
    expect(figure.position.x).not.toBeCloseTo(post.at.x);
    stock.tick(WALK_MAX);
    home(figure);
  });

  test("the replay's speed is the walk's: at 10x it is there in a move's least, at 1x not yet", () => {
    for (const [speed, there] of [[1, false], [10, true]] as const) {
      const stock = new Stock(quiet, kit);
      const figure = first(stock);
      stock.show(busy, { tween: true, speed });
      stock.tick(TWEEN_MIN);
      expect(figure.position.x === post.at.x && figure.position.z === post.at.z, `${speed}x`).toBe(there);
    }
  });

  test("a building's door is to its platform, and no one of its crew stands behind it", () => {
    const sheds = draw(quiet, kit).sheds;
    for (const object of sheds) {
      const s = object.userData.shed as (typeof quiet.sheds)[number];
      // The kit's door looks to -z: up the page, where a main line's platform is.
      expect(object.rotation.y, s.key).toBe(s.away > 0 ? 0 : Math.PI);
      const wall = new THREE.Box3().setFromObject(object).max.x;
      for (const p of s.places) expect(p.at.x, p.key).toBeGreaterThan(wall);
    }
    expect(sheds.some((o) => (o.userData.shed as (typeof quiet.sheds)[number]).places.length > 0)).toBe(true);
  });

  test("a scrub snaps: at the wagon at once, and at home at once", () => {
    const stock = new Stock(quiet, kit);
    const figure = first(stock);
    stock.show(busy, { tween: false });
    expect(figure.position.x).toBeCloseTo(post.at.x);
    expect(figure.position.z).toBeCloseTo(post.at.z);
    expect(figure.rotation.y).toBeCloseTo(Math.PI / 2);
    expect(stock.tick(0.1)).toBe(false);
    // In the middle of a walk too.
    stock.show(quiet, { tween: true });
    stock.tick(WALK_MAX / 4);
    stock.show(busy, { tween: false });
    expect(figure.position.x).toBeCloseTo(post.at.x);
    stock.show(quiet, { tween: false });
    home(figure);
    expect(figure.rotation.y).toBeCloseTo(-Math.PI / 2);
  });

  test("a session that ends badly seats its figure where it worked, back to the wagon; the next one stands it up", () => {
    const at = "2000-01-01T14:02:00Z";
    const stalled = layout({ ...yard, beads: [...idle, { ...work, working: false, fault: { kind: "stalled", at } }] });
    const crew = (stock: Stock) => stock.root.children.filter((o) => o.userData.crew === true);
    const stock = new Stock(quiet, kit);
    const figure = first(stock);
    stock.show(busy, { tween: true });
    stock.tick(WALK_MAX);
    stock.tick(1);
    expect(figure.rotation.y).toBeCloseTo(Math.PI / 2);

    stock.show(stalled, { tween: true });
    // No walk: it is where it was, and turns its back.
    expect(figure.position).toMatchObject({ x: post.at.x, z: post.at.z });
    stock.tick(1);
    expect(figure.position).toMatchObject({ x: post.at.x, z: post.at.z });
    expect(figure.position.y).toBeGreaterThan(0.4);
    expect(figure.rotation.y).toBeCloseTo(-Math.PI / 2);
    expect(stock.tick(0.1)).toBe(false);
    // The bead's under the pointer still, and the tip says what is wrong.
    expect(stock.beads).toContain(figure);
    expect(tip(figure.userData.bead as Bead, true)).toContain(`session stalled ${clock(at)}`);
    // Not out: its place at the hut has a figure again.
    expect(crew(stock).length).toBe(people(quiet).length + 1);
    const fresh = crew(stock).find((o) => o.position.x === place.at.x && o.position.z === place.at.z)!;
    expect(fresh).not.toBe(figure);

    // The next session on the bead: the one that sat, not the one at home.
    stock.show(busy, { tween: true });
    expect(crew(stock).length).toBe(people(busy).length);
    expect(crew(stock)).toContain(figure);
    expect(crew(stock)).not.toContain(fresh);
    stock.tick(1);
    expect(figure.position).toMatchObject({ x: post.at.x, z: post.at.z });
    expect(figure.rotation.y).toBeCloseTo(Math.PI / 2);

    // The bead moves on without it: the figure that sat is gone, where it sat.
    stock.show(stalled, { tween: true });
    stock.show(quiet, { tween: true });
    expect(figure.position).toMatchObject({ x: post.at.x, z: post.at.z });
    expect(stock.tick(TWEEN_MIN / 2)).toBe(true);
    expect(figure.scale.x).toBeLessThan(1);
    stock.tick(TWEEN_MIN);
    expect(crew(stock)).not.toContain(figure);
    expect(crew(stock).length).toBe(people(quiet).length);
    expect(stock.tick(0.1)).toBe(false);

    // A scrub to the fault: sat at the wagon at once.
    stock.show(stalled, { tween: false });
    const sat = crew(stock).find((o) => o.userData.bead?.id === work.id)!;
    expect(sat.position).toMatchObject({ x: post.at.x, z: post.at.z });
    expect(sat.rotation.y).toBeCloseTo(-Math.PI / 2);
    expect(crew(stock).length).toBe(people(quiet).length + 1);
  });

  test("the first place is out from the door; a sign counts who is out; a building says whose it is", () => {
    const hut = quiet.sheds.find((s) => s.group === "wharf-builders")!;
    expect(place.at.x).toBeCloseTo(hut.at.x + SHED_WIDTH / 2 + PLACE_X);
    expect(sign(hut)).toBe("wharf-builders · 0 of 3 out");
    expect(sign(hut, 2)).toBe("wharf-builders · 2 of 3 out");
    expect(house(hut)).toBe("wharf-builders\nherdr · limit 3");
    const station = quiet.sheds.find((s) => s.kind === "station")!;
    expect(sign(station)).toBe(station.group);
    expect(house(station)).toBe(`${station.group}\nmanual · limit 50`);
    const works = quiet.sheds.find((s) => s.key === "sextant/default/approved/sextant-assembly")!;
    expect(sign(works)).toBe("sextant-assembly · 1");
  });
});

describe("the snowflake theme", () => {
  const l = layout(yard);
  const flakes = (stock: Stock) => {
    const found: THREE.Points[] = [];
    stock.root.traverse((part) => {
      if (part instanceof THREE.Points) found.push(part);
    });
    return found;
  };
  const heights = (stock: Stock) => {
    const at = flakes(stock)[0]!.geometry.getAttribute("position") as THREE.BufferAttribute;
    return [...at.array].filter((_, i) => i % 3 === 1);
  };

  test("snow falls over the bounds it was given, and wraps from the ground to the top", () => {
    expect(flakes(new Stock(l, kit))).toEqual([]);
    const stock = new Stock(l, kit, [], draw(l, kit).bounds);
    expect(flakes(stock).length).toBe(1);
    const before = heights(stock);
    expect(before.length).toBeGreaterThan(100);
    expect(stock.tick(0.1)).toBe(true);
    const after = heights(stock);
    for (const [i, y] of after.entries()) {
      // Lower, or wrapped back to the top.
      expect(y! < before[i]! || y! > before[i]! + 10).toBe(true);
      expect(y!).toBeGreaterThanOrEqual(0);
    }
    expect(after.some((y, i) => y! < before[i]!)).toBe(true);
    // A long step wraps every flake back over the yard.
    stock.tick(60);
    for (const y of heights(stock)) {
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(20);
    }
  });

  test("snow hangs where it is when the picture does not move", () => {
    const stock = new Stock(l, kit, [], draw(l, kit).bounds);
    const before = heights(stock);
    stock.still = true;
    stock.tick(1);
    expect(heights(stock)).toEqual(before);
    stock.still = false;
    stock.tick(0.1);
    expect(heights(stock)).not.toEqual(before);
  });

  test("the signal boxes' roofs wear snow under the theme and their accent without it", () => {
    expect(l.boxes.length).toBeGreaterThan(0);
    const roofs = (theme?: "snowflake") => {
      const seen = new Set<THREE.Material>();
      draw(l, kit, theme).root.traverse((part) => {
        if (part instanceof THREE.Mesh) [part.material].flat().forEach((m) => seen.add(m as THREE.Material));
      });
      return seen;
    };
    expect(roofs().has(paint(building.box[1]))).toBe(true);
    expect(roofs().has(paint(SNOW))).toBe(false);
    expect(roofs("snowflake").has(paint(SNOW))).toBe(true);
    expect(roofs("snowflake").has(paint(building.box[1]))).toBe(false);
  });

  const boards = (root: THREE.Object3D) => {
    const found: THREE.Object3D[] = [];
    root.traverse((part) => {
      if (part.userData.billboard === true) found.push(part);
    });
    return found;
  };

  test("a billboard stands under the theme where the layout stands it, and none without it", () => {
    expect(boards(draw(l, kit).root)).toEqual([]);
    const themed = draw(l, kit, "snowflake");
    const found = boards(themed.root);
    expect(found.length).toBe(1);
    const board = found[0]!;
    // Where the layout stands it, facing the reader as the peers' boards do.
    expect(board.position.x).toBe(l.billboard.x);
    expect(board.position.z).toBe(l.billboard.z);
    expect(board.rotation.y).toBe(0);
    // Two posts and a frame in slate, the panel snow white.
    const wears = new Map<THREE.Material, number>();
    board.traverse((part) => {
      if (part instanceof THREE.Mesh) [part.material].flat().forEach((m) => wears.set(m as THREE.Material, (wears.get(m as THREE.Material) ?? 0) + 1));
    });
    expect(wears.get(paint("slate"))).toBe(3);
    expect(wears.get(paint(SNOW))).toBe(1);
    // The first view holds it; without the theme the bounds are as they were.
    const top = new THREE.Box3().setFromObject(board).max.y;
    expect(themed.bounds.max.y).toBeCloseTo(top, 5);
    expect(draw(l, kit).bounds.max.y).toBeLessThan(top);
  });

  test("the billboard shows the logo it was given, and is blank without it", () => {
    const logo = new THREE.DataTexture(new Uint8Array([41, 181, 232, 255]), 1, 1);
    const [board] = boards(draw(l, kit, "snowflake", logo).root);
    const faces: THREE.Mesh[] = [];
    board!.traverse((part) => {
      if (part instanceof THREE.Mesh && (part.material as THREE.MeshLambertMaterial).map === logo) faces.push(part);
    });
    expect(faces.length).toBe(1);
    expect((faces[0]!.material as THREE.MeshLambertMaterial).transparent).toBe(true);
    // Without the logo the white panel still stands, with no face on it.
    const [blank] = boards(draw(l, kit, "snowflake").root);
    let maps = 0;
    let panels = 0;
    blank!.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      for (const m of [part.material].flat() as THREE.MeshLambertMaterial[]) {
        if (m.map) maps++;
        if (m === paint(SNOW)) panels++;
      }
    });
    expect(maps).toBe(0);
    expect(panels).toBe(1);
  });
});

// A fault's time of day as the tip has it: the reader's own.
const clock = (at: string) => new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(Date.parse(at));

describe("the faults of the stock", () => {
  const bead = (id: string, over: Partial<Bead> = {}): Bead => ({ id, title: id, type: "task", stage: "new", depot: "sextant", priority: 2, created_at: "2000-01-01T00:00:00Z", ...over });
  const at = (...beads: Bead[]) => layout({ ...yard, beads });
  const wagon = (stock: Stock, id: string) => stock.root.children.find((o) => (o.userData.bead as Bead | undefined)?.id === id && o.userData.crew !== true)!;
  const when = "2000-01-01T06:27:00Z";
  // The colours of a thing's parts, and of the lamps' own.
  const colours = (o: THREE.Object3D) => {
    const seen: number[] = [];
    o.traverse((part) => {
      if (part instanceof THREE.Mesh) seen.push((part.material as THREE.MeshBasicMaterial).color.getHex());
    });
    return seen;
  };
  const run = (stock: Stock) => {
    for (let n = 0; stock.tick(0.02); n++) if (n > 5000) throw new Error("the stock never came to a stand");
  };

  test("a held wagon has chocks at its wheels and a red flag, until it is let go", () => {
    const well = at(bead("sextant-a"));
    const stock = new Stock(well, kit);
    const a = wagon(stock, "sextant-a");
    expect(meshes(a)).toBe(1);
    stock.show(at(bead("sextant-a", { hold: true })), { tween: true });
    expect(colours(a).filter((c) => c === tint.chock).length).toBe(2);
    expect(colours(a)).toContain(lamp.stop);
    // No chocks under it while the shunter takes it into the siding: they lie where it stands.
    const chocks = () => {
      const shown: boolean[] = [];
      a.traverse((part) => {
        if (part instanceof THREE.Mesh && (part.material as THREE.MeshBasicMaterial).color.getHex() === tint.chock) shown.push(part.parent!.visible);
      });
      return shown;
    };
    stock.tick(0.02);
    expect(chocks()).toEqual([false, false]);
    run(stock);
    expect(chocks()).toEqual([true, true]);
    // Nothing flashes for a hold: the picture comes to a stand.
    expect(stock.tick(0.1)).toBe(false);
    expect(tip(a.userData.bead as Bead, false)).toContain("· held");

    stock.show(well, { tween: true });
    expect(meshes(a)).toBe(1);
  });

  test("a refused move is a lamp on the wagon, flashing red until the bead moves", () => {
    const refused = at(bead("sextant-a", { fault: { kind: "move_refused", at: when } }));
    const stock = new Stock(at(bead("sextant-a")), kit);
    const a = wagon(stock, "sextant-a");
    expect(stock.tick(0.1)).toBe(false);
    stock.show(refused, { tween: true });
    expect(meshes(a)).toBe(3);
    // Lit, dark, lit: and the picture never comes to a stand.
    const lit: boolean[] = [];
    for (let n = 0; n < 40; n++) {
      expect(stock.tick(0.05)).toBe(true);
      const seen = colours(a);
      expect(seen.includes(lamp.stop) || seen.includes(tint.dark)).toBe(true);
      lit.push(seen.includes(lamp.stop));
    }
    expect(lit).toContain(true);
    expect(lit).toContain(false);
    expect(tip(a.userData.bead as Bead, false)).toContain(`· move refused ${clock(when)}`);
    // A reader who asked for less motion sees it lit, and still.
    stock.still = true;
    expect(stock.tick(0.1)).toBe(false);
    expect(colours(a)).toContain(lamp.stop);
    stock.still = false;

    stock.show(at(bead("sextant-a", { stage: "review" })), { tween: true });
    expect(meshes(a)).toBe(1);
    run(stock);
    expect(stock.tick(0.1)).toBe(false);
  });

  test("a bead with no route lights its platform's lamp, not its wagon's", () => {
    const lost = at(bead("sextant-a", { fault: { kind: "unrouted", at: when } }));
    const stock = new Stock(lost, kit);
    expect(meshes(wagon(stock, "sextant-a"))).toBe(1);
    const post = lost.lamps[0]!;
    const bulbs = () => {
      const found: THREE.Mesh[] = [];
      stock.root.traverse((o) => {
        // The works have lamps too, and none of them is lit.
        const lit = o instanceof THREE.Mesh && ([lamp.stop, tint.dark] as number[]).includes((o.material as THREE.MeshBasicMaterial).color.getHex());
        if (lit && o.geometry instanceof THREE.SphereGeometry) found.push(o);
      });
      return found;
    };
    expect(bulbs().map((b) => [b.position.x, b.position.z])).toEqual([[post.at.x, post.at.z]]);
    expect(stock.tick(0.1)).toBe(true);
    stock.show(at(bead("sextant-a")), { tween: true });
    expect(bulbs()).toEqual([]);
    expect(stock.tick(1)).toBe(false);
  });

  test("the tip names what is wrong in words", () => {
    expect(wrong(bead("sextant-a"))).toBeUndefined();
    expect(wrong(bead("sextant-a", { hold: true }))).toBe("held");
    expect(wrong(bead("sextant-a", { fault: { kind: "gave_up", at: when } }))).toBe(`session gave up ${clock(when)}`);
    expect(wrong(bead("sextant-a", { fault: { kind: "harness_error", at: when } }))).toBe(`session harness error ${clock(when)}`);
    expect(wrong(bead("sextant-a", { fault: { kind: "ended_question", at: when } }))).toBe(`session ended with question ${clock(when)}`);
    expect(wrong(bead("sextant-a", { fault: { kind: "stranded", at: when } }))).toBe(`stranded ${clock(when)}`);
    expect(wrong(bead("sextant-a", { fault: { kind: "unrouted", at: when } }))).toBe(`unrouted ${clock(when)}`);
    expect(wrong(bead("sextant-a", { hold: true, fault: { kind: "move_refused", at: "" } }))).toBe("held · move refused");
    expect(tip(bead("sextant-a", { fault: { kind: "move_refused", at: when } }), false)).toBe(`sextant-a\nsextant-a\nsextant · task · new · move refused ${clock(when)}`);
    // No title (--hide title): id and where alone, no empty line, worked or not.
    const nameless = bead("sextant-a", { title: undefined });
    expect(tip(nameless, false)).toBe("sextant-a\nsextant · task · new");
    expect(tip(nameless, true)).toBe("sextant-a — session of ?\nsextant · task · new");
  });
});

describe("the weather of the stock", () => {
  const now = Date.parse("2099-01-20T00:00:00Z");
  const day = 24 * 60 * 60 * 1000;
  const bead = (id: string, days: number, over: Partial<Bead> = {}): Bead => ({
    id,
    title: id,
    type: "task",
    stage: "backlog",
    depot: "sextant",
    priority: 2,
    created_at: new Date(now - days * day).toISOString(),
    ...over,
  });
  // The yard a time later: every wagon that much older.
  const at = (beads: Bead[], later = 0) => layout({ ...yard, beads }, {}, now + later * day);
  const wagon = (stock: Stock, id: string) => stock.root.children.find((o) => (o.userData.bead as Bead | undefined)?.id === id)!;
  const paint = (o: THREE.Object3D) => {
    const seen: THREE.MeshStandardMaterial[] = [];
    o.traverse((part) => {
      if (part instanceof THREE.Mesh) seen.push(part.material as THREE.MeshStandardMaterial);
    });
    return seen;
  };

  test("the paint dulls, rusts, and moss grows on top; a wagon that moves on is fresh again", () => {
    const beads = [bead("sextant-a", 0), bead("sextant-b", 0)];
    const stock = new Stock(at(beads), kit);
    const a = wagon(stock, "sextant-a");
    const [fresh] = paint(a);
    const tinted = (colour: number) => fresh!.color.clone().multiply(new THREE.Color(colour)).getHex();

    stock.show(at(beads, 3), { tween: true });
    expect(paint(a).map((m) => m.color.getHex())).toEqual([tinted(weathering.dull)]);
    stock.show(at(beads, 7), { tween: true });
    expect(paint(a).map((m) => m.color.getHex())).toEqual([tinted(weathering.rusted)]);
    expect(fresh!.color.getHex()).not.toBe(tinted(weathering.rusted));

    // Moss lies on the rust, on the wagon's top.
    stock.show(at(beads, 14), { tween: true });
    const mossy = paint(a);
    expect(mossy[0]!.color.getHex()).toBe(tinted(weathering.rusted));
    const moss = mossy.filter((m) => m.color.getHex() === weathering.moss);
    expect(moss.length).toBe(mossy.length - 1);
    expect(moss.length).toBeGreaterThan(0);
    const top = new THREE.Box3().setFromObject(a).max.y;
    expect(top).toBeGreaterThan(1.3);
    expect(top).toBeLessThan(1.4);
    expect((a.userData.age as number)).toBe(14);

    // Built now: it waits on the yard, and its own paint is back.
    stock.show(at(beads.map((b) => ({ ...b, stage: "new" })), 14), { tween: true });
    expect(paint(a)).toEqual([fresh]);
    expect(a.userData.age).toBeUndefined();
  });

  test("a step's paint is one material, whatever wears it", () => {
    // Two copies of one model have one material, as the kit's files do.
    const shared = new THREE.MeshStandardMaterial({ color: 0x808080 });
    const twins: Kit = {
      ...kit,
      make: (part, pick) => (part === "wagon" ? new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.3, 1.2), shared)) : kit.make(part, pick)),
    };
    const stock = new Stock(at([bead("sextant-a", 8), bead("sextant-b", 9), bead("sextant-c", 4)]), twins);
    const [a, b, c] = ["sextant-a", "sextant-b", "sextant-c"].map((id) => paint(wagon(stock, id))[0]!);
    expect(a).toBe(b);
    expect(a).not.toBe(shared);
    expect(c).not.toBe(a);
    // The kit's own is as it was.
    expect(shared.color.getHex()).toBe(0x808080);
  });

  test("the tip says how long it has waited, in days", () => {
    expect(waited("backlog", 9.7)).toBe("in backlog 9 days");
    expect(waited("decide", 1.2)).toBe("in decide 1 day");
    expect(waited("decide", 0.04)).toBe("in decide under a day");
    const old = bead("sextant-a", 9);
    expect(tip(old, false, 9.2)).toBe("sextant-a\nsextant-a\nsextant · task · backlog\nin backlog 9 days");
    expect(tip(old, false)).toBe("sextant-a\nsextant-a\nsextant · task · backlog");
  });
});

describe("the colours of the stock", () => {
  const bead = (id: string, type: string, over: Partial<Bead> = {}): Bead => ({ id, title: id, type, stage: "backlog", depot: "sextant", priority: 2, created_at: "2099-01-01T00:00:00Z", ...over });
  // The paint of a thing's body: its own parts, and not what is put on it.
  const body = (o: THREE.Object3D) => {
    const seen: THREE.Material[] = [];
    o.traverse((part) => {
      if (part instanceof THREE.Mesh) seen.push(...([part.material].flat() as THREE.Material[]));
    });
    return seen;
  };
  // A train stands at its platform with its wagons alone: the others are
  // at their own.
  const beads = [bead("sextant-a", "task", { stage: "new" }), bead("wharf-b", "task", { depot: "wharf" }), bead("sextant-t", "train"), bead("sextant-w", "wagon", { train: "sextant-t" }), bead("gauge-s", "spike", { depot: "gauge" })];

  test("a wagon says nothing of its bead's type by its paint: a box is the kit's blue for every type, a locomotive's the livery's navy", () => {
    const stock = new Stock(layout({ ...yard, beads }), kit);
    const of = (id: string) => body(stock.root.children.find((o) => (o.userData.bead as Bead | undefined)?.id === id)!);
    for (const id of ["sextant-a", "wharf-b", "sextant-w", "gauge-s"]) expect(of(id), id).toEqual([paint(stand.wagon)]);
    expect(of("sextant-t")).toEqual([paint(stand.locomotive)]);
    // Nothing that rolls is left for the scene to paint, a shunter neither.
    stock.root.traverse((part) => {
      if (part instanceof THREE.Mesh) for (const m of [part.material].flat()) expect((m as THREE.Material).name).not.toBe(TINT);
    });
  });

  test("night leaves a wagon's colour as it is, under the weather too: the kit's is the same by day and by night", () => {
    const now = Date.parse("2099-01-09T00:00:00Z");
    const stock = new Stock(layout({ ...yard, beads: [bead("sextant-a", "task"), bead("sextant-b", "task", { created_at: "2099-01-08T23:00:00Z" })] }, {}, now), kit);
    const of = (id: string) => (body(stock.root.children.find((o) => (o.userData.bead as Bead | undefined)?.id === id)!)[0] as THREE.MeshLambertMaterial).color.getHex();
    const rusted = new THREE.Color(stand.wagon).multiply(new THREE.Color(weathering.rusted)).getHex();
    expect([of("sextant-b"), of("sextant-a")]).toEqual([stand.wagon, rusted]);
    dress(true);
    expect([of("sextant-b"), of("sextant-a")]).toEqual([stand.wagon, rusted]);
    dress(false);
  });

  test("a building of the scene's own is its kind's accents: a signal box, the telegraph's poles, a peer's board", () => {
    const worn = new Set<THREE.Material>();
    draw(layout(yard), kit).root.traverse((part) => {
      if (part instanceof THREE.Mesh) for (const m of [part.material].flat()) worn.add(m as THREE.Material);
    });
    for (const kind of ["box", "post", "board"] as const) {
      for (const accent of building[kind]) expect(worn.has(paint(accent)), `${kind} ${accent}`).toBe(true);
    }
    // The kit's are their boxes here: all walls.
    for (const kind of ["station", "hut", "works"] as const) expect(worn.has(paint(building[kind][0])), kind).toBe(true);
    // Nothing that stands is a fault's red.
    expect(worn.has(paint("red")) || worn.has(paint("maroon")) || worn.has(paint(lamp.stop))).toBe(false);
  });
});

describe("the shunters of the stock", () => {
  // sextant's track, with nothing on it but what a test puts there.
  const TRACK = "sextant/default";
  const bead = (id: string, stage: string): Bead => ({ id, title: id, type: "task", stage, depot: "sextant", priority: 2, created_at: "2000-01-01T00:00:00Z" });
  const at = (...beads: Bead[]) => layout({ ...yard, beads });
  const empty = at();
  const track = empty.tracks.find((t) => t.key === TRACK)!;
  const shunter = (stock: Stock, key = TRACK) => stock.root.children.find((o) => o.userData.shunter === key)!;
  const wagon = (stock: Stock, id: string) => stock.root.children.find((o) => (o.userData.bead as Bead | undefined)?.id === id && o.userData.crew !== true);
  const stands = (l: ReturnType<typeof layout>, id: string) => l.vehicles.find((v) => v.key === id)!.at;
  const wears = (o: THREE.Object3D) => {
    const seen: THREE.Material[] = [];
    o.traverse((part) => {
      if (part instanceof THREE.Mesh) seen.push(part.material as THREE.Material);
    });
    return seen;
  };
  // On until nothing moves: what was seen each time comes back.
  const run = <T>(stock: Stock, see: () => T): T[] => {
    const seen: T[] = [];
    for (let n = 0; stock.tick(0.02); n++) {
      seen.push(see());
      if (n > 5000) throw new Error("the stock never came to a stand");
    }
    return seen;
  };

  test("one for every track, parked on its headshunt; a peer's line has its own, and the peer's is out of sight", () => {
    const stock = new Stock(empty, kit);
    for (const t of empty.tracks) {
      expect(t.park, t.key).toEqual({ x: t.at.x - HEADSHUNT + 2, z: t.at.z });
      expect(shunter(stock, t.key).position, t.key).toMatchObject({ x: t.park!.x, y: 0, z: t.park!.z });
    }
    expect(stock.root.children.filter((o) => o.userData.shunter !== undefined).length).toBe(empty.tracks.length + 2 * empty.peers.length);
    const [line] = empty.peers;
    expect(shunter(stock, `${line!.key}/out`)).toMatchObject({ visible: true, position: { x: GOODS_END + COUPLING } });
    expect(shunter(stock, `${line!.key}/in`).visible).toBe(false);
    // No bead's: the pointer asks a wagon, not its engine.
    expect(stock.beads.some((o) => o.userData.shunter !== undefined)).toBe(false);
    expect(stock.tick(0.1)).toBe(false);
  });

  test("a depot's track has the kit's shunter, and a peer's line its locomotive, both ways", () => {
    // What the kit was asked for, by the model it gave.
    const parts = new Map<THREE.Object3D, Part>();
    const asked: Kit = {
      ...kit,
      make(part, pick) {
        const made = kit.make(part, pick);
        parts.set(made, part);
        return made;
      },
    };
    const stock = new Stock(empty, asked);
    const part = (key: string) => parts.get(shunter(stock, key));
    expect(empty.tracks.length).toBeGreaterThan(0);
    for (const t of empty.tracks) expect(part(t.key), t.key).toBe("shunter");
    expect(empty.peers.length).toBeGreaterThan(0);
    for (const p of empty.peers) {
      expect(part(`${p.key}/out`), p.key).toBe("locomotive");
      expect(part(`${p.key}/in`), p.key).toBe("locomotive");
    }
    // The missing model's stand-in: both locomotives on the peer's line match.
    const [line] = empty.peers;
    expect(wears(shunter(stock, `${line!.key}/out`))).toEqual([paint(stand.locomotive)]);
    expect(wears(shunter(stock, `${line!.key}/in`))).toEqual(wears(shunter(stock, `${line!.key}/out`)));
    // A train keeps its locomotive, and no engine of a track is one.
    expect(wears(shunter(stock))).toEqual([paint("slate")]);
  });

  test("the locomotive fits a peer's line at the yard's end: clear of the goods there, and on the rail", () => {
    // The kit's locomotive is 2.6 long and a van 2.7 (train-locomotive-a,
    // train-carriage-box): longer than the diesel's 2.4.
    const [LOCOMOTIVE, VAN] = [2.6, 2.7];
    const [line] = empty.peers;
    const stock = new Stock(empty, kit);
    // Its own, parked: behind it the goods it will take on.
    const out = shunter(stock, `${line!.key}/out`).position.x;
    expect(out - LOCOMOTIVE / 2).toBeGreaterThan(line!.at.x + GOODS_END + VAN / 2);
    // The peer's, come in: before the goods it brought, where the line begins.
    const engine = shunter(stock, `${line!.key}/in`);
    stock.goods(line!.name, "in", "mail", 1);
    stock.tick(goodsSeconds(1));
    expect(engine.visible).toBe(true);
    expect(engine.position.x).toBeCloseTo(line!.at.x + GOODS_END - COUPLING);
    expect(engine.position.x + LOCOMOTIVE / 2).toBeLessThan(line!.at.x + GOODS_END - VAN / 2);
    expect(engine.position.x - LOCOMOTIVE / 2).toBeGreaterThan(line!.at.x);
  });

  test("an advance is the shunter coming for the wagon and taking it to the next platform", () => {
    const [from, to] = [at(bead("w", "new")), at(bead("w", "review"))];
    const stock = new Stock(from, kit);
    const [engine, w] = [shunter(stock), wagon(stock, "w")!];
    stock.show(to, { tween: true });
    // Not by itself: it stands until it is fetched.
    expect(w.position).toMatchObject(stands(from, "w"));
    stock.tick(0.2);
    expect(w.position).toMatchObject(stands(from, "w"));
    expect(engine.position.x).toBeGreaterThan(track.park!.x);
    const seen = run(stock, () => ({ wagon: w.position.x, engine: engine.position.x }));
    const moving = seen.filter((s) => s.wagon > stands(from, "w").x && s.wagon < stands(to, "w").x);
    expect(moving.length).toBeGreaterThan(10);
    for (const s of moving) expect(s.engine - s.wagon).toBeCloseTo(COUPLING);
    expect(w.position).toMatchObject(stands(to, "w"));
    expect(w.rotation.y).toBe(0);
    expect(engine.position).toMatchObject(track.park!);
  });

  test("a scrub puts the wagon at its place and the shunter at its own, at once", () => {
    const [from, to] = [at(bead("w", "new")), at(bead("w", "review"))];
    const stock = new Stock(from, kit);
    stock.show(to, { tween: true });
    stock.tick(0.6);
    expect(shunter(stock).position.x).not.toBe(track.park!.x);
    stock.show(from, { tween: false });
    expect(wagon(stock, "w")!.position).toMatchObject(stands(from, "w"));
    expect(shunter(stock).position).toMatchObject(track.park!);
    expect(stock.tick(0.1)).toBe(false);
  });

  test("a shunter's job is two couplings for the page to sound: the order taken, and its wagons let go; a scrub is none", () => {
    const [from, to] = [at(bead("w", "new")), at(bead("w", "review"))];
    const stock = new Stock(from, kit);
    expect(stock.coupled).toBe(0);
    stock.show(to, { tween: true });
    expect(stock.coupled).toBe(1);
    run(stock, () => undefined);
    expect(stock.coupled).toBe(2);
    stock.coupled = 0;
    // Back by a scrub, and on again by one: nothing was seen to move.
    stock.show(from, { tween: false });
    stock.show(to, { tween: false });
    // Given up half way: the wagons were never let go of.
    stock.show(from, { tween: true });
    stock.tick(0.6);
    stock.show(to, { tween: false });
    run(stock, () => undefined);
    expect(stock.coupled).toBe(1);
  });

  test("more moves than a shunter keeps up with are not transported: the picture is the state", () => {
    const stages = ["backlog", "new", "review", "approved", "decide"];
    const ids = ["a", "b", "c", "d"];
    const from = at(...ids.map((id, i) => bead(id, stages[i]!)));
    const to = at(...ids.map((id, i) => bead(id, stages[i + 1]!)));
    expect(ids.length).toBeGreaterThan(BACKLOG);
    const stock = new Stock(from, kit);
    stock.show(to, { tween: true });
    for (const id of ids) expect(wagon(stock, id)!.position, id).toMatchObject(stands(to, id));
    expect(shunter(stock).position).toMatchObject(track.park!);
    expect(stock.tick(0.1)).toBe(false);
    // As many as it keeps up with are taken, one after another.
    const few = new Stock(from, kit);
    few.show(at(...ids.map((id, i) => bead(id, stages[i < BACKLOG ? i + 1 : i]!))), { tween: true });
    for (const id of ids.slice(0, BACKLOG)) expect(wagon(few, id)!.position, id).toMatchObject(stands(from, id));
    run(few, () => 0);
    for (const id of ids.slice(0, BACKLOG)) expect(wagon(few, id)!.position, id).toMatchObject(stands(to, id));
  });

  test("the wagons behind close up when the one before them has been pulled away, not before", () => {
    const from = at(bead("a", "new"), { ...bead("b", "new"), created_at: "2000-01-02T00:00:00Z" });
    const to = at(bead("a", "review"), { ...bead("b", "new"), created_at: "2000-01-02T00:00:00Z" });
    const stock = new Stock(from, kit);
    const [a, b] = [wagon(stock, "a")!, wagon(stock, "b")!];
    stock.show(to, { tween: true });
    const seen = run(stock, () => ({ a: a.position.x, b: b.position.x }));
    // While the first stood, the second did too.
    for (const s of seen.filter((s) => s.a === stands(from, "a").x)) expect(s.b).toBe(stands(from, "b").x);
    expect(b.position).toMatchObject(stands(to, "b"));
    expect(stands(to, "b")).toEqual(stands(from, "a"));
  });

  test("a wagon in the way of one coming in makes room at once", () => {
    // The older bead stands first at a platform: the one there moves back.
    const young = { ...bead("b", "review"), created_at: "2000-01-02T00:00:00Z" };
    const [from, to] = [at(bead("a", "new"), young), at(bead("a", "review"), young)];
    expect(stands(to, "a")).toEqual(stands(from, "b"));
    const stock = new Stock(from, kit);
    const [a, b] = [wagon(stock, "a")!, wagon(stock, "b")!];
    stock.show(to, { tween: true });
    stock.tick(TWEEN_MIN);
    stock.tick(0.01);
    expect(b.position).toMatchObject(stands(to, "b"));
    expect(a.position).toMatchObject(stands(from, "a"));
    run(stock, () => 0);
    expect(a.position).toMatchObject(stands(to, "a"));
  });

  test("a bead that left goes out past the buffer behind the shunter, and is gone", () => {
    const stock = new Stock(at(bead("w", "approved")), kit);
    const [engine, w] = [shunter(stock), wagon(stock, "w")!];
    stock.show(empty, { tween: true, left: new Set(["w"]) });
    expect(stock.beads).not.toContain(w);
    expect(stock.root.children).toContain(w);
    const seen = run(stock, () => ({ wagon: w.position.x, engine: engine.position.x }));
    expect(Math.max(...seen.map((s) => s.wagon))).toBeCloseTo(track.at.x + track.length + RUN_OUT, 0);
    expect(Math.max(...seen.map((s) => s.engine))).toBeGreaterThan(track.at.x + track.length + RUN_OUT);
    expect(stock.root.children).not.toContain(w);
    expect(engine.position).toMatchObject(track.park!);
  });

  test("a peer's goods wait out of sight for their engine, run behind it, and are gone", () => {
    const [line] = empty.peers;
    for (const way of ["out", "in"] as const) {
      const stock = new Stock(empty, kit);
      const engine = shunter(stock, `${line!.key}/${way}`);
      const before = new Set(stock.root.children);
      stock.goods(line!.name, way, "mail", 1);
      const goods = stock.root.children.find((o) => !before.has(o))!;
      expect(goods.visible).toBe(false);
      stock.tick(goodsSeconds(1) / 2);
      expect(goods.visible && engine.visible).toBe(true);
      // The engine first, the way they go.
      expect((engine.position.x - goods.position.x) * (way === "out" ? 1 : -1)).toBeCloseTo(COUPLING);
      run(stock, () => 0);
      expect(stock.root.children).not.toContain(goods);
      expect(engine.visible).toBe(way === "out");
    }
  });

  test("a peer's mail with two images is the engine, its van and two wagons in a row, and all of it goes", () => {
    const [line] = empty.peers;
    for (const way of ["out", "in"] as const) {
      const stock = new Stock(empty, kit);
      const engine = shunter(stock, `${line!.key}/${way}`);
      const before = new Set(stock.root.children);
      stock.goods(line!.name, way, "mail", 1, 2);
      const train = stock.root.children.filter((o) => !before.has(o));
      expect(train).toHaveLength(3);
      // The van says what the train is; the wagons behind it are alike.
      expect(train.map((o) => o.children.filter((c) => "element" in c).length)).toEqual([1, 0, 0]);
      stock.tick(goodsSeconds(1) / 2 + (way === "out" ? TWEEN_MIN : 0));
      expect(train.every((o) => o.visible) && engine.visible).toBe(true);
      const row = [engine, ...train].map((o) => o.position.x * (way === "out" ? 1 : -1));
      for (let i = 1; i < row.length; i++) expect(row[i - 1]! - row[i]!).toBeCloseTo(COUPLING);
      for (const o of train) expect(o.position.z).toBe(engine.position.z);
      run(stock, () => 0);
      for (const o of train) expect(stock.root.children).not.toContain(o);
    }
  });

  test("a source's call is goods out and back on its station's line, saying only the call and the source", () => {
    const l = layout({ ...yard, beads: [] }, {}, undefined, {}, ["snowflake"]);
    const line = l.peers.find((p) => p.name === "snowflake")!;
    for (const way of ["out", "in"] as const) {
      const stock = new Stock(l, kit);
      const engine = shunter(stock, `${line.key}/${way}`);
      const before = new Set(stock.root.children);
      stock.goods(line.name, way, "query", 1);
      const goods = stock.root.children.find((o) => !before.has(o))!;
      expect(goods.visible).toBe(false);
      stock.tick(goodsSeconds(1) / 2);
      expect(goods.visible && engine.visible).toBe(true);
      expect((engine.position.x - goods.position.x) * (way === "out" ? 1 : -1)).toBeCloseTo(COUPLING);
      const labels = goods.children.filter((c) => "element" in c);
      expect(labels).toHaveLength(1);
      expect((labels[0] as unknown as { element: { textContent: string } }).element.textContent).toBe("query · snowflake");
      run(stock, () => 0);
      expect(stock.root.children).not.toContain(goods);
    }
    // None for a source the page shows no station for.
    const stock = new Stock(l, kit);
    const before = new Set(stock.root.children);
    stock.goods("linear", "out", "issues", 1);
    expect(stock.root.children.filter((o) => !before.has(o))).toEqual([]);
  });

  test("a source's station sign reads the source's name, a peer's the way to it", () => {
    const picture = draw(layout({ ...yard, beads: [] }, {}, undefined, {}, ["snowflake"]), kit);
    const signs: string[] = [];
    picture.root.traverse((o) => {
      const el = (o as unknown as { element?: { textContent: string; className: string } }).element;
      if (el?.className === "label peer") signs.push(el.textContent);
    });
    expect(signs).toEqual(["to quay →", "Snowflake"]);
  });

  test("a source station's sign stands along its line past its neighbour's", () => {
    const picture = draw(layout({ ...yard, beads: [] }, {}, undefined, {}, ["snowflake", "linear"]), kit);
    const signs = new Map<string, number>();
    picture.root.traverse((o) => {
      const at = o as unknown as { element?: { textContent: string; className: string }; position: { x: number } };
      if (at.element?.className === "label peer") signs.set(at.element.textContent, at.position.x);
    });
    // A peer's sign is where it was; each station's is a step past the last.
    expect(signs.get("to quay →")).toBe(2);
    expect(signs.get("Snowflake")).toBeGreaterThan(signs.get("to quay →")!);
    expect(signs.get("Linear")).toBeGreaterThan(signs.get("Snowflake")!);
  });
});

describe("the stock of a placed track", () => {
  // One flow of three stages, none of them a person's, the platforms put where
  // the page likes: stage two 24 below stage one's rail and 12 to its left, so
  // the track between them is a loop (src/pieces.ts), and stage three a straight on.
  const pier = { ...yard, depots: [{ name: "pier", kind: "git", base: "main" }], flows: [{ depot: "pier", flows: [{ name: "default", stages: [{ stage: "one", next: ["two"] }, { stage: "two", next: ["three"] }, { stage: "three", terminal: true }] }] }], groups: [], routes: [], crew: [], peers: [], beads: [], edges: [] } satisfies Yard;
  const spots = { "pier/default/one": { x: 0, z: 12 }, "pier/default/two": { x: -6, z: 36 }, "pier/default/three": { x: 24, z: 36 } };
  const bead = (id: string, stage: string): Bead => ({ id, title: id, type: "task", stage, depot: "pier", priority: 2, created_at: "2000-01-01T00:00:00Z" });
  // A layout is laid anew every time, as the page does it: its path is a new array.
  const at = (put: Record<string, { x: number; z: number }>, ...beads: Bead[]) => layout({ ...pier, beads }, {}, undefined, {}, [], put);
  const stands = (l: ReturnType<typeof layout>, id: string) => l.vehicles.find((v) => v.key === id)!.at;
  const shunter = (stock: Stock) => stock.root.children.find((o) => o.userData.shunter === "pier/default")!;
  const wagon = (stock: Stock, id: string) => stock.root.children.find((o) => (o.userData.bead as Bead | undefined)?.id === id && o.userData.crew !== true)!;
  const run = <T>(stock: Stock, see: () => T): T[] => {
    const seen: T[] = [];
    for (let n = 0; stock.tick(0.02); n++) {
      seen.push(see());
      if (n > 5000) throw new Error("the stock never came to a stand");
    }
    return seen;
  };
  // How far a point is from a line of points.
  const off = (p: { x: number; z: number }, of: { x: number; z: number }[]) =>
    Math.min(
      ...of.slice(1).map((b, i) => {
        const a = of[i]!;
        const t = Math.min(1, Math.max(0, ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / ((b.x - a.x) ** 2 + (b.z - a.z) ** 2)));
        return Math.hypot(p.x - (a.x + (b.x - a.x) * t), p.z - (a.z + (b.z - a.z) * t));
      }),
    );
  const pose = (o: THREE.Object3D) => ({ x: o.position.x, z: o.position.z, turn: o.rotation.y });

  test("a bead that moved on is taken round the loop on the rails: wagon and shunter keep to the path, turned with it, a coupling apart", () => {
    const [from, to] = [at(spots, bead("w", "one")), at(spots, bead("w", "two"))];
    const path = from.tracks[0]!.path!;
    // The same track laid again has a path of its own: the stock must hold the one.
    expect(to.tracks[0]!.path).not.toBe(path);
    expect(to.tracks[0]!.path).toEqual(path);
    const stock = new Stock(from, kit);
    const [engine, w] = [shunter(stock), wagon(stock, "w")];
    stock.show(to, { tween: true });
    const seen = run(stock, () => ({ wagon: pose(w), engine: pose(engine) }));
    expect(seen.length).toBeGreaterThan(50);
    for (const s of seen) {
      expect(off(s.wagon, path), `wagon at ${JSON.stringify(s.wagon)}`).toBeLessThan(0.01);
      expect(off(s.engine, path), `shunter at ${JSON.stringify(s.engine)}`).toBeLessThan(0.01);
    }
    // Out to the loop's far side, 10.5 right of stage one's exit, and faced back along x on its leftward stretch, the shunter too.
    expect(seen.some((s) => s.wagon.x > 10 && s.wagon.z > 14 && s.wagon.z < 19)).toBe(true);
    for (const of of ["wagon", "engine"] as const) {
      expect(Math.min(...seen.map((s) => s[of].turn)), of).toBeLessThan(-3);
      // Never a half circle in a tick: the move is over in a second, so at its fastest a tick of the loop is about half a radian.
      seen.slice(1).forEach((s, i) => expect(Math.abs(s[of].turn - seen[i]![of].turn), of).toBeLessThan(Math.PI / 2));
    }
    // While it is pulled, the shunter is a coupling ahead of it along the rail.
    const [start, finish] = [station(path, stands(from, "w")), station(path, stands(to, "w"))];
    const pulled = seen.filter((s) => station(path, s.wagon) > start + 0.01 && station(path, s.wagon) < finish - 0.01);
    expect(pulled.length).toBeGreaterThan(30);
    for (const s of pulled) expect(Math.abs(station(path, s.engine) - station(path, s.wagon) - COUPLING)).toBeLessThan(0.01);
    // And it ends where the state has it, straight, with the shunter home.
    expect(w.position).toMatchObject(stands(to, "w"));
    expect(w.rotation.y).toBe(0);
    expect(engine.position).toMatchObject(from.tracks[0]!.park!);
  });

  test("a bead that left runs out past the buffer along the path with the shunter before it, and is gone", () => {
    const from = at(spots, bead("w", "one"));
    const path = from.tracks[0]!.path!;
    const end = path.at(-1)!;
    const stock = new Stock(from, kit);
    const [engine, w] = [shunter(stock), wagon(stock, "w")];
    stock.show(at(spots), { tween: true, left: new Set(["w"]) });
    // The rail runs on past its end, along its last segment.
    const rail = [...path, { x: end.x + RUN_OUT + COUPLING + 1, z: end.z }];
    const seen = run(stock, () => ({ wagon: pose(w), engine: pose(engine) }));
    for (const s of seen) {
      expect(off(s.wagon, rail)).toBeLessThan(0.01);
      expect(off(s.engine, rail)).toBeLessThan(0.01);
    }
    expect(Math.max(...seen.map((s) => s.wagon.x))).toBeCloseTo(end.x + RUN_OUT, 0);
    expect(Math.max(...seen.map((s) => s.engine.x))).toBeGreaterThan(end.x + RUN_OUT);
    expect(stock.root.children).not.toContain(w);
    expect(engine.position).toMatchObject(from.tracks[0]!.park!);
  });

  describe("with bays", () => {
    // Stage two works its beads with a group of hands, three at once: bay 0 is the rail, and the beads that come stand at the fronts of the bays in the order of their ages.
    const crew = (limit: number): Yard => ({
      ...pier,
      groups: [{ name: "pier-hands", runner: "herdr", limit }],
      flows: [{ depot: "pier", flows: [{ name: "default", stages: [{ stage: "one", next: ["two"] }, { stage: "two", group: "pier-hands", next: ["three"] }, { stage: "three", terminal: true }] }] }],
      routes: [{ stage: "two", depot: "pier", group: "pier-hands", priority: 10 }],
    });
    const row = { "pier/default/one": { x: 0, z: 12 }, "pier/default/two": { x: 48, z: 12 }, "pier/default/three": { x: 96, z: 12 } };
    const [first, second] = [bead("a", "two"), bead("b", "two")];
    const there = (limit: number, ...beads: Bead[]) => layout({ ...crew(limit), beads }, {}, undefined, {}, [], row);
    const label = (stock: Stock) => {
      const found: string[] = [];
      stock.root.traverse((o) => {
        const el = (o as unknown as { element?: { textContent: string; className: string } }).element;
        if (el?.className === "label count") found.push(el.textContent);
      });
      return found;
    };

    test("a bead that comes to the platform runs from the rail over a bay's turnout to its front, on the track's path with that bay in place of the piece, and stands where the layout has it", () => {
      const [was, now] = [there(3, first, bead("b", "one")), there(3, first, second)];
      const stand = stands(now, "b");
      expect(stand).toEqual({ x: 48 + 2.95, z: 12 - 1.5 });
      // The bay's path, and the rail's: the wagon takes the one from the platform before to the front, the shunter, if it goes home, the other.
      const bay = bayed(now.tracks[0]!.path!, now.platforms.find((p) => p.stage === "two")!.piece!, bays({ x: 48, z: 12 }, 3)[0]!);
      const stock = new Stock(was, kit);
      stock.show(now, { tween: true });
      const seen = run(stock, () => ({ wagon: pose(wagon(stock, "b")), engine: pose(shunter(stock)), still: pose(wagon(stock, "a")) }));
      expect(seen.length).toBeGreaterThan(30);
      for (const s of seen) {
        expect(off(s.wagon, bay), `wagon at ${JSON.stringify(s.wagon)}`).toBeLessThan(0.01);
        expect(Math.min(off(s.engine, bay), off(s.engine, now.tracks[0]!.path!)), `shunter at ${JSON.stringify(s.engine)}`).toBeLessThan(0.01);
        // The wagon that stood at the rail's front stays where it stands.
        expect(s.still).toMatchObject({ x: 48 + 2.95, z: 12 });
      }
      // It left the rail for the bay: on the bay at its end, not at its start, and its way took it off the rail.
      expect(Math.max(...seen.map((s) => 12 - s.wagon.z))).toBeCloseTo(1.5, 1);
      expect(wagon(stock, "b").position).toMatchObject(stand);
      expect(wagon(stock, "b").rotation.y).toBe(0);
      expect(shunter(stock).position).toMatchObject(now.tracks[0]!.park!);
    });

    test("a bead of a bay that moves on goes out over the turnout that rejoins the rail, and the bays of the platform stay laid as they were", () => {
      const [was, now] = [there(3, first, second), there(3, first, bead("b", "three"))];
      const bay = bayed(was.tracks[0]!.path!, was.platforms.find((p) => p.stage === "two")!.piece!, bays({ x: 48, z: 12 }, 3)[0]!);
      const stock = new Stock(was, kit);
      stock.show(now, { tween: true });
      const seen = run(stock, () => pose(wagon(stock, "b")));
      expect(seen.length).toBeGreaterThan(30);
      for (const s of seen) expect(off(s, bay), JSON.stringify(s)).toBeLessThan(0.01);
      // It ended on the rail again, at the next platform's front.
      expect(wagon(stock, "b").position).toMatchObject(stands(now, "b"));
      expect(Math.max(...seen.map((s) => 12 - s.z))).toBeCloseTo(1.5, 1);
    });

    test("a figure at its wagon in a bay is turned to it, left along the track, where the one on the rail looks up the page; one that sat there has its back to it", () => {
      const worked = (b: Bead): Bead => ({ ...b, group: "pier-hands", working: true });
      const turned = (stock: Stock, id: string) => stock.root.children.find((o) => o.userData.crew === true && (o.userData.bead as Bead | undefined)?.id === id)!.rotation.y;
      // a is at the rail's own front, b in bay 1, at its wagon's right end. A half turn is -PI here, as heading gives it.
      const busy = new Stock(there(3, worked(first), worked(second)), kit);
      expect(turned(busy, "a")).toBeCloseTo(Math.PI / 2);
      expect(Math.abs(turned(busy, "b"))).toBeCloseTo(Math.PI);
      // b's session ended badly: it sits there with its back to the wagon, looking right along the track.
      const sat = new Stock(there(3, worked(first), { ...worked(second), working: false, fault: { kind: "stalled", at: "2000-01-01T14:02:00Z" } }), kit);
      expect(turned(sat, "b")).toBeCloseTo(0);
    });

    test("a stage that could work more bays than are drawn says so: +2 bays for six at once", () => {
      for (const [limit, said] of [[6, ["+2 bays"]], [5, ["+1 bays"]], [4, []], [2, []]] as const) {
        const stock = new Stock(there(limit, first, second), kit);
        expect(label(stock).filter((text) => text.endsWith("bays")), `limit ${limit}`).toEqual(said);
      }
    });
  });

  test("a track laid another way starts again: its shunter is at its new park, and a bead stands where the new layout has it", () => {
    const [was, now] = [at(spots, bead("w", "two")), at({ ...spots, "pier/default/two": { x: -12, z: 42 } }, bead("w", "two"))];
    const stock = new Stock(was, kit);
    stock.show(now, { tween: false });
    expect(wagon(stock, "w").position).toMatchObject(stands(now, "w"));
    expect(shunter(stock).position).toMatchObject(now.tracks[0]!.park!);
    expect(stock.tick(0.1)).toBe(false);
    // Taken round the new loop: still on its rails.
    const path = now.tracks[0]!.path!;
    stock.show(at({ ...spots, "pier/default/two": { x: -12, z: 42 } }, bead("w", "three")), { tween: true });
    for (const s of run(stock, () => pose(wagon(stock, "w")))) expect(off(s, path)).toBeLessThan(0.01);
  });
});

describe("the lamps of the wagons that wait", () => {
  const bead = (id: string, over: Partial<Bead> = {}): Bead => ({ id, title: id, type: "task", stage: "backlog", depot: "sextant", priority: 2, created_at: "2000-01-01T00:00:00Z", ...over });
  const at = (beads: Bead[], edges: Edge[]) => layout({ ...yard, beads, edges });
  const wagon = (stock: Stock, id: string) => stock.root.children.find((o) => (o.userData.bead as Bead | undefined)?.id === id && o.userData.crew !== true)!;
  const amber = (o: THREE.Object3D) => {
    let n = 0;
    o.traverse((part) => {
      if (part instanceof THREE.Mesh && (part.material as THREE.MeshBasicMaterial).color.getHex() === lamp.wait) n++;
    });
    return n;
  };
  // What the stock draws that is no wagon's own: a line between two wagons
  // would be one more of these.
  const loose = (stock: Stock) => {
    let n = 0;
    stock.root.traverse((o) => {
      if (o instanceof THREE.Mesh) n++;
    });
    return n - stock.root.children.filter((o) => o.userData.bead !== undefined).reduce((sum, o) => sum + meshes(o), 0);
  };
  const meshes = (o: THREE.Object3D) => {
    let n = 0;
    o.traverse((part) => {
      if (part instanceof THREE.Mesh) n++;
    });
    return n;
  };
  const a = bead("sextant-a", { stage: "new" });
  const b = bead("sextant-b");
  const waits = [{ from: "sextant-a", to: "sextant-b" }];

  test("across platforms of one board: an amber lamp on the wagon that waits, and no line between the two", () => {
    const stock = new Stock(at([a, b], waits), kit);
    const [waiting, blocker] = [wagon(stock, "sextant-b"), wagon(stock, "sextant-a")];
    expect(amber(waiting)).toBe(1);
    expect(amber(blocker)).toBe(0);
    // The edge adds the lamp to its wagon and nothing else to the yard.
    expect(loose(stock)).toBe(loose(new Stock(at([a, b], []), kit)));
    expect(tip(waiting.userData.bead as Bead, false, undefined, waiting.userData.waits as string[])).toContain("\nwaits for sextant-a (sextant · new)");
    expect(tip(blocker.userData.bead as Bead, false, undefined, blocker.userData.waits as string[])).not.toContain("waits for");
    // The lamp is lit and still: the picture comes to a stand.
    expect(stock.tick(0.1)).toBe(false);
  });

  test("at one platform: the same lamp, and no line", () => {
    const beside = { ...a, stage: "backlog" };
    const stock = new Stock(at([beside, b], waits), kit);
    expect(amber(wagon(stock, "sextant-b"))).toBe(1);
    expect(amber(wagon(stock, "sextant-a"))).toBe(0);
    expect(loose(stock)).toBe(loose(new Stock(at([beside, b], []), kit)));
    expect(wagon(stock, "sextant-b").userData.waits).toEqual(["waits for sextant-a (sextant · backlog)"]);
  });

  test("the lamp stays lit and its tip follows the blocker when a shunter moves it", () => {
    const stock = new Stock(at([a, b], waits), kit);
    const waiting = wagon(stock, "sextant-b");
    stock.show(at([{ ...a, stage: "review" }, b], waits), { tween: true });
    expect(amber(waiting)).toBe(1);
    expect(waiting.userData.waits).toEqual(["waits for sextant-a (sextant · review)"]);
  });

  test("a wagon that waits for one on another board has the same lamp, and its tip names the bead, the board and the stage", () => {
    const far = bead("wharf-x", { depot: "wharf" });
    const edges = [{ from: "wharf-x", to: "sextant-b" }];
    const l = at([far, b], edges);
    const stock = new Stock(l, kit);
    const waiting = wagon(stock, "sextant-b");
    expect(amber(waiting)).toBe(1);
    expect(amber(wagon(stock, "wharf-x"))).toBe(0);
    expect(awaits({ on: "wharf-x", depot: "wharf", stage: "backlog" })).toBe("waits for wharf-x (wharf · backlog)");
    expect(tip(waiting.userData.bead as Bead, false, 9, waiting.userData.waits as string[])).toBe("sextant-b\nsextant-b\nsextant · task · backlog\nin backlog 9 days\nwaits for wharf-x (wharf · backlog)");
    expect(stock.tick(0.1)).toBe(false);
  });

  test("a wagon that waits for two has one lamp, and a line of its tip for each", () => {
    const far = bead("wharf-x", { depot: "wharf" });
    const stock = new Stock(at([a, far, b], [...waits, { from: "wharf-x", to: "sextant-b" }]), kit);
    const waiting = wagon(stock, "sextant-b");
    expect(amber(waiting)).toBe(1);
    expect(waiting.userData.waits).toEqual(["waits for sextant-a (sextant · new)", "waits for wharf-x (wharf · backlog)"]);
  });

  test("closing the blocker puts the lamp out, and the tip says no more of it", () => {
    const stock = new Stock(at([a, b], waits), kit);
    const waiting = wagon(stock, "sextant-b");
    stock.show(at([b], waits), { tween: true });
    expect(amber(waiting)).toBe(0);
    expect(waiting.userData.waits).toEqual([]);
  });
});

describe("the works of the stock", () => {
  const key = "sextant/default/approved/sextant-assembly";
  const bare: Yard = { ...yard, beads: [] };
  const at = (gate?: Gate) => layout(bare, {}, undefined, gate ? { [key]: gate } : {});
  const running: Gate = { runs: [{ bead: "sextant-a", since: "2000-01-01T06:27:00Z" }] };
  const landed: Gate = { runs: [], last: "landed" };
  const failed: Gate = { runs: [], last: "failed" };
  // The puffs in the air, and the lit lamps of the works: no wagon is there
  // to have one.
  const puffs = (stock: Stock) => {
    const seen: THREE.Mesh[] = [];
    stock.root.traverseVisible((o) => {
      if (o instanceof THREE.Mesh && (o.material as THREE.MeshBasicMaterial).color.getHex() === smoke) seen.push(o);
    });
    return seen;
  };
  const lamps = (stock: Stock) => {
    const seen: number[] = [];
    stock.root.traverseVisible((o) => {
      if (o instanceof THREE.Mesh && o.geometry instanceof THREE.SphereGeometry && o.material instanceof THREE.MeshBasicMaterial) seen.push(o.material.color.getHex());
    });
    return seen.filter((c) => c === lamp.clear || c === lamp.stop);
  };
  const works = at().sheds.filter((s) => s.kind === "works").length;

  test("a works with no run has a lamp that is out, and no smoke", () => {
    const stock = new Stock(at(), kit);
    expect(works).toBeGreaterThan(1);
    expect(puffs(stock)).toEqual([]);
    expect(lamps(stock)).toEqual([]);
    expect(stock.tick(0.02)).toBe(false);
    expect([gateLamp(undefined), gateLamp(running), gateLamp({ runs: [] })]).toEqual([lamp.out, lamp.out, lamp.out]);
    expect([gateLamp(landed), gateLamp(failed)]).toEqual([lamp.clear, lamp.stop]);
    // A run open puts out what the one before it left.
    expect(gateLamp({ ...running, last: "failed" })).toBe(lamp.out);
  });

  test("a run that starts is smoke from the chimney's mouth, a puff at a time; its end lights the lamp and the smoke rises away", () => {
    const picture = draw(at(), kit);
    const stock = new Stock(at(), kit, picture.sheds);
    stock.show(at(running), { tween: true });
    expect(puffs(stock)).toHaveLength(1);
    // Over the stub of its box: a quarter of its length right of its middle.
    const shed = at().sheds.find((s) => s.key === key)!;
    const mouth = puffs(stock)[0]!.getWorldPosition(new THREE.Vector3());
    expect(mouth.x).toBeCloseTo(shed.at.x + 0.5);
    expect(mouth.z).toBeCloseTo(shed.at.z);
    expect(mouth.y).toBeCloseTo(new THREE.Box3().setFromObject(picture.sheds.find((o) => (o.userData.shed as Shed).key === key)!).max.y);
    expect(stock.tick(PUFF_SECONDS / 2)).toBe(true);
    expect(puffs(stock).length).toBeGreaterThan(1);
    expect(puffs(stock).length).toBeLessThan(PUFFS);
    for (let t = 0; t < 2 * PUFF_SECONDS; t += 0.1) stock.tick(0.1);
    expect(puffs(stock)).toHaveLength(PUFFS);
    expect(puffs(stock).every((p) => p.getWorldPosition(new THREE.Vector3()).y >= mouth.y)).toBe(true);
    expect(lamps(stock)).toEqual([]);
    // The pointer is told of the run.
    const told = picture.sheds.find((o) => (o.userData.shed as Shed).key === key)!.userData.shed as Shed;
    expect(house(told)).toBe(`sextant-assembly\nexec · limit 1\nruns the gate on sextant-a since ${clock(running.runs[0]!.since!)}`);

    stock.show(at(landed), { tween: true });
    expect(lamps(stock)).toEqual([lamp.clear]);
    expect(puffs(stock)).toHaveLength(PUFFS);
    stock.tick(PUFF_SECONDS / 2);
    expect(puffs(stock).length).toBeLessThan(PUFFS);
    expect(stock.tick(PUFF_SECONDS / 2)).toBe(false);
    expect(puffs(stock)).toEqual([]);
    // It stays green until the next run starts.
    stock.show(at(landed), { tween: true });
    expect(lamps(stock)).toEqual([lamp.clear]);
    stock.show(at(running), { tween: true });
    expect(lamps(stock)).toEqual([]);
    stock.show(at(failed), { tween: true });
    expect(lamps(stock)).toEqual([lamp.stop]);
  });

  test("a scrub snaps: the whole plume of a run that is open, and none of one that is over", () => {
    const stock = new Stock(at(), kit);
    stock.show(at(running), { tween: false });
    expect(puffs(stock)).toHaveLength(PUFFS);
    stock.show(at(failed), { tween: false });
    expect(puffs(stock)).toEqual([]);
    expect(lamps(stock)).toEqual([lamp.stop]);
    expect(stock.tick(0.02)).toBe(false);
    stock.show(at(), { tween: false });
    expect(lamps(stock)).toEqual([]);
  });

  test("a picture that does not move has the plume standing, and the tip says how the last run ended", () => {
    const stock = new Stock(at(), kit);
    stock.still = true;
    stock.show(at(running), { tween: true });
    expect(puffs(stock)).toHaveLength(PUFFS);
    expect(stock.tick(0.02)).toBe(false);
    stock.show(at(landed), { tween: true });
    expect(puffs(stock)).toEqual([]);
    const shed = (gate: Gate) => at(gate).sheds.find((s) => s.key === key)!;
    expect(house(shed(landed))).toBe("sextant-assembly\nexec · limit 1\nlast run landed");
    expect(house(shed(failed))).toBe("sextant-assembly\nexec · limit 1\nlast gate failed");
    expect(house(shed({ runs: [{ bead: "sextant-a" }] }))).toBe("sextant-assembly\nexec · limit 1\nruns the gate on sextant-a");
  });
});

describe("the telegraph wire of the stock", () => {
  test("a hook lights the whole wire of the layout shown, as the yard grows and shrinks", () => {
    // The demo's yard at the end of its day, and again with a stage added to
    // its widest track, as a visitor to the sandbox adds one: the boards
    // grow, and the wire over them with them.
    const yardOf = (description: Description) => {
      const played = play(description, pageAlias);
      return layout(played.yard, played.layout);
    };
    const first = yardOf(DESCRIPTION);
    const next = yardOf(addStage(DESCRIPTION, { depot: "wharf", flow: "wharf.train", after: "open", before: "review", kind: "script", name: "scan" }));
    expect(next.wire.length).toBeGreaterThan(first.wire.length);

    const stock = new Stock(first, kit);
    // What a hook shows: the one thing in the stock that is hidden until a
    // flash brings it out.
    const hidden = new Set(stock.root.children.filter((o) => !o.visible));
    stock.flash();
    const lit = stock.root.children.find((o) => hidden.has(o) && o.visible)!;
    // The stock is shown a layout, a hook comes in, and the lit wire lies as
    // long as the layout's wire, from its first pole.
    const lights = (l: Layout) => {
      stock.show(l, { tween: false });
      stock.flash();
      const box = new THREE.Box3().setFromObject(lit);
      expect(box.max.x - box.min.x).toBeCloseTo(l.wire.length, 6);
      expect((box.min.x + box.max.x) / 2).toBeCloseTo(l.wire.at.x + l.wire.length / 2, 6);
      expect((box.min.z + box.max.z) / 2).toBeCloseTo(l.wire.at.z, 6);
    };
    lights(first);
    lights(next);
    // A smaller yard has a shorter wire again.
    lights(first);
  });
});

describe("the providers' silos", () => {
  const next = "2099-01-05T13:00:00Z";
  // The day and the time of it where the tests run.
  const at = (iso: string) => {
    const parts = new Map(new Intl.DateTimeFormat(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(Date.parse(iso)).map((p) => [p.type, p.value]));
    return `${parts.get("weekday")} ${parts.get("hour")}:${parts.get("minute")}`;
  };
  const provider = (key: string, weekly?: number, short?: number): Provider => ({
    key,
    name: key.toUpperCase(),
    ...(weekly !== undefined ? { weekly: { used_percent: weekly, resets_at: next } } : {}),
    ...(short !== undefined ? { short: { used_percent: short, resets_at: next } } : {}),
  });
  const quota = (...providers: Provider[]): Quota => ({ taken_at: "2099-01-01T00:00:00Z", providers });
  // The fixture's crew are kimi and claude: a silo each.
  const towers = () => draw(layout(yard), kit).towers;
  const parts = (o: THREE.Object3D) => o.userData.silo as { week: THREE.Mesh; short: THREE.Mesh; name: { element: { textContent: string } }; plan: { element: { textContent: string } }; sign: { element: { textContent: string; className: string; dataset: { provider?: string }; children: { className: string; textContent: string }[] } } };
  const colour = (m: THREE.Mesh) => (m.material as THREE.MeshStandardMaterial).color.getHex();
  const of = (all: THREE.Object3D[], key: string) => all.find((o) => o.userData.tower.provider === key)!;

  test("one for every provider in use, at its place, and until it is filled it stands empty and says unknown", () => {
    const l = layout(yard);
    const all = draw(l, kit).towers;
    expect(all.map((o) => [o.userData.tower.key, o.position.x, o.position.z])).toEqual(l.towers.map((t) => [t.key, t.at.x, t.at.z]));
    for (const o of all) {
      expect(parts(o).week.visible).toBe(false);
      expect(parts(o).short.visible).toBe(false);
      expect(parts(o).sign.element.textContent).toBe("unknown");
    }
  });

  test("the first indicator is as full as the week has left, the second as the five hours, the sign says the next delivery", () => {
    const all = towers();
    refuel(all, quota({ ...provider("claude", 55, 8), plan: "max" }, provider("kimi", 25)));
    const claude = parts(of(all, "claude"));
    expect(claude.week.visible).toBe(true);
    // Of the whole of each indicator, as high as it is at 100.
    refuel([of(all, "kimi")], quota(provider("kimi", 0, 0)));
    const full = parts(of(all, "kimi"));
    expect(claude.week.scale.y / full.week.scale.y).toBeCloseTo(0.45);
    expect(claude.short.scale.y / full.short.scale.y).toBeCloseTo(0.92);
    expect(full.short.scale.y).toBeLessThan(full.week.scale.y);
    expect(colour(claude.week)).toBe(iron);
    expect(claude.name.element.textContent).toBe("CLAUDE");
    expect(claude.plan.element.textContent).toBe("max");
    expect(claude.sign.element.textContent).toBe(`resets ${at(next)}`);
    // The sign's class says what it holds, and it carries the provider's name for a narrow window's far rule (style.css).
    expect(claude.sign.element.className).toBe("label fuel plain");
    expect(claude.sign.element.dataset.provider).toBe("CLAUDE");
    expect(full.name.element.textContent).toBe("KIMI");
    expect(full.sign.element.dataset.provider).toBe("KIMI");
    expect(full.plan.element.textContent).toBe("");
    // Both outside the silo, to its right, the five hours' beyond the week's.
    const kimi = of(all, "kimi");
    kimi.updateMatrixWorld(true);
    const tank = new THREE.Box3().setFromObject(kimi.children.find((c) => !(c instanceof THREE.Mesh) && c.children.some((m) => m instanceof THREE.Mesh))!);
    const week = new THREE.Box3().setFromObject(full.week);
    const short = new THREE.Box3().setFromObject(full.short);
    expect(week.min.x).toBeGreaterThan(tank.max.x);
    expect(short.min.x).toBeGreaterThan(week.max.x);
    expect(week.min.y).toBeGreaterThan(0);
  });

  test("its band is its provider's colour, and overlay for one the table does not have", () => {
    const y = { ...yard, crew: [...yard.crew, { ...yard.crew[0]!, name: "c", kind: "codex" }, { ...yard.crew[0]!, name: "g", kind: "grok" }] };
    const band = (o: THREE.Object3D) => {
      const found: number[] = [];
      o.traverse((part) => {
        if (part instanceof THREE.Mesh && part.material instanceof THREE.MeshLambertMaterial && part.material.name !== TINT) found.push(part.material.color.getHex());
      });
      return found;
    };
    const all = draw(layout(y), kit).towers;
    expect(all.map((o) => o.userData.tower.provider).sort()).toEqual(["claude", "codex", "grok", "kimi"]);
    for (const o of all) {
      const provider = o.userData.tower.provider as string;
      expect(band(o), provider).toContain(shade(liveried(provider)));
      // No part is left in the kit's own tint.
      o.traverse((part) => {
        if (part instanceof THREE.Mesh) for (const m of [part.material].flat()) expect((m as THREE.Material).name).not.toBe(TINT);
      });
    }
    expect(liveried("claude")).toBe(livery.claude);
    expect(liveried("grok")).toBe("overlay");
    expect(liveried("toString")).toBe("overlay");
    expect(new Set(["claude", "codex", "kimi", "grok"].map(liveried)).size).toBe(4);
    // A refuel leaves the band as it is.
    refuel(all, quota(provider("claude", 99, 99)));
    expect(band(of(all, "claude"))).toContain(shade("peach"));
  });

  test("under 20 percent left the fill is amber, under 5 red, and at none there is no coal and the sign says out", () => {
    const all = towers();
    const kimi = parts(of(all, "kimi"));
    const filled = (weekly: number, short?: number) => refuel(all, quota(provider("kimi", weekly, short)));
    filled(80);
    expect(colour(kimi.week)).toBe(iron);
    filled(81, 96);
    expect(colour(kimi.week)).toBe(lamp.wait);
    expect(colour(kimi.short)).toBe(lamp.stop);
    filled(95.5, 85);
    expect(colour(kimi.week)).toBe(lamp.stop);
    expect(colour(kimi.short)).toBe(lamp.wait);
    expect(kimi.sign.element.textContent).toBe(`resets ${at(next)}`);
    expect(kimi.sign.element.className).toBe("label fuel plain");
    expect(kimi.sign.element.children, "a sign with nothing after a first part has no span").toEqual([]);
    filled(100, 100);
    expect(kimi.week.visible).toBe(false);
    expect(kimi.short.visible).toBe(false);
    expect(kimi.sign.element.textContent).toBe(`out · resets ${at(next)}`);
    // What follows "out" stands in a span of its own, which a narrow window's far rule hides (style.css): the sign's words are whole either way.
    expect(kimi.sign.element.children.map((c) => [c.className, c.textContent])).toEqual([["when", ` · resets ${at(next)}`]]);
    // Read from far out too, where a sign that only says when is hidden, and a narrow window says whose.
    expect(kimi.sign.element.className).toBe("label fuel out");
    expect(kimi.sign.element.dataset.provider).toBe("KIMI");
    // The next delivery fills it again.
    filled(0);
    expect(kimi.week.visible).toBe(true);
    expect(colour(kimi.week)).toBe(iron);
    expect(kimi.sign.element.className, "a sign that was out is not out once it is filled").toBe("label fuel plain");
    expect(kimi.sign.element.children, "and the span of its out is gone").toEqual([]);
    // Out with no time to say has nothing after "out" to put in a span.
    refuel(all, quota({ ...provider("kimi"), weekly: { used_percent: 100 } }));
    expect(kimi.sign.element.textContent).toBe("out");
    expect(kimi.sign.element.className).toBe("label fuel out");
    expect(kimi.sign.element.children).toEqual([]);
  });

  test("a provider the quota does not have, and no quota at all, is a silo with empty indicators that says unknown", () => {
    const all = towers();
    refuel(all, quota(provider("claude", 10, 10)));
    expect(parts(of(all, "kimi")).sign.element.textContent).toBe("unknown");
    // A sign that says unknown is classed so, which a narrow window's far rule hides (style.css).
    expect(parts(of(all, "kimi")).sign.element.className).toBe("label fuel unknown");
    expect(parts(of(all, "kimi")).name.element.textContent).toBe("kimi");
    // Without the provider's name the sign has its key, as the name over the roof does.
    expect(parts(of(all, "kimi")).sign.element.dataset.provider).toBe("kimi");
    expect(parts(of(all, "kimi")).week.visible).toBe(false);
    expect(parts(of(all, "claude")).week.visible).toBe(true);
    refuel(all, undefined);
    for (const o of all) {
      expect(parts(o).week.visible).toBe(false);
      expect(parts(o).short.visible).toBe(false);
      expect(parts(o).sign.element.textContent).toBe("unknown");
      expect(parts(o).sign.element.className).toBe("label fuel unknown");
      expect(parts(o).sign.element.dataset.provider).toBe(parts(o).name.element.textContent);
    }
    // Five hours alone say nothing of the week: their indicator is filled, the sign is not.
    refuel(all, quota(provider("kimi", undefined, 50)));
    expect(parts(of(all, "kimi")).short.visible).toBe(true);
    expect(parts(of(all, "kimi")).sign.element.textContent).toBe("unknown");
    expect(parts(of(all, "kimi")).sign.element.className).toBe("label fuel unknown");
    expect(parts(of(all, "kimi")).sign.element.dataset.provider).toBe("KIMI");
  });

  test("the sign and the tip in words", () => {
    expect(resets({ used_percent: 1, resets_at: next })).toBe(`resets ${at(next)}`);
    expect(resets({ used_percent: 1 })).toBeUndefined();
    expect(resets({ used_percent: 1, resets_at: "soon" })).toBeUndefined();
    expect(delivery(undefined)).toBe("unknown");
    expect(delivery({ key: "k", name: "K", weekly: { used_percent: 100 } })).toBe("out");
    expect(delivery({ key: "k", name: "K", weekly: { used_percent: 40 } })).toBe("");
    expect(titled("kimi", undefined)).toBe("kimi");
    expect(fuelled("kimi", undefined)).toBe("kimi\nunknown");
    expect(fuelled("claude", { ...provider("claude", 55.4, 8), plan: "max" })).toBe(`CLAUDE · max\n45% of the week left, resets ${at(next)}\n92% of the 5 hours left, resets ${at(next)}`);
    expect(fuelled("grok", provider("grok", 15))).toBe(`GROK\n85% of the week left, resets ${at(next)}`);
  });

  test("the first view holds them: they stand left of the board's edge", () => {
    const l = layout(yard);
    const { bounds, towers } = draw(l, kit);
    expect(bounds.min.x).toBeLessThan(Math.min(...l.towers.map((t) => t.at.x)));
    // Each whole, the silo and its indicators, which stand higher than it.
    // The signals of the boards are higher still, and the bounds leave them
    // to what lies behind them.
    for (const o of towers) {
      const whole = new THREE.Box3().setFromObject(o);
      expect(whole.max.y).toBeGreaterThan(SILO_HEIGHT);
      expect(bounds.clone().expandByScalar(1e-6).containsBox(whole), o.userData.tower.key).toBe(true);
    }
  });
});

describe("a picture taken out of the scene", () => {
  // A geometry says when it is given back: it is told so, and tells.
  const watched = (geometry: THREE.BufferGeometry) => {
    const freed = vi.fn();
    geometry.addEventListener("dispose", freed);
    return { geometry, freed };
  };
  const material = new THREE.MeshBasicMaterial();

  // The old picture has a box of its own, two geometries that others have too (the new picture's, the stock's),
  // and the sleepers of a track, an instanced mesh, with a geometry of its own.
  function pictures() {
    const own = watched(new THREE.BoxGeometry());
    const shared = watched(new THREE.BoxGeometry());
    const stocked = watched(new THREE.BoxGeometry());
    const rails = watched(new THREE.BoxGeometry());
    const sleepers = new THREE.InstancedMesh(rails.geometry, material, 3);
    const sleepersFreed = vi.fn();
    sleepers.addEventListener("dispose", sleepersFreed);
    const old = new THREE.Group().add(new THREE.Group().add(new THREE.Mesh(own.geometry, material)), new THREE.Mesh(shared.geometry, material), new THREE.Mesh(stocked.geometry, material), sleepers);
    const next = new THREE.Group().add(new THREE.Mesh(shared.geometry, material));
    const stock = new THREE.Group().add(new THREE.Mesh(stocked.geometry, material));
    return { own, shared, stocked, rails, sleepersFreed, old, next, stock };
  }

  test("gives back what is its own, the instanced meshes with it, and leaves what the pictures that stay have", () => {
    const { own, shared, stocked, rails, sleepersFreed, old, next, stock } = pictures();
    release(old, next, stock);
    expect(own.freed).toHaveBeenCalledTimes(1);
    expect(rails.freed).toHaveBeenCalledTimes(1);
    expect(sleepersFreed).toHaveBeenCalledTimes(1);
    expect(shared.freed).not.toHaveBeenCalled();
    expect(stocked.freed).not.toHaveBeenCalled();
    // What is left alone is still there to be drawn.
    expect(shared.geometry.getAttribute("position").count).toBeGreaterThan(0);
  });

  test("with nothing that stays it gives back all, and what is no mesh is no matter", () => {
    const { own, shared, stocked, rails, old } = pictures();
    old.add(new THREE.Object3D(), new THREE.Group());
    release(old);
    for (const { freed } of [own, shared, stocked, rails]) expect(freed).toHaveBeenCalledTimes(1);
  });
});

describe("the grid on the depots' ground", () => {
  // A board on the grid's own steps: 1.5 apart, so every number here is one a
  // float32 holds exactly. The lines run from edge to edge of it.
  const board = (x: number, z: number, width: number, depth: number): Board => ({ key: `${x}/${z}`, depot: "d", at: { x, z }, width, depth });
  // The segments of the lines, two points each: [x, y, z, x, y, z].
  const lines = (grid: Grid) => {
    const at = grid.root.geometry.getAttribute("position");
    return Array.from({ length: at.count / 2 }, (_, i) => [at.getX(2 * i), at.getY(2 * i), at.getZ(2 * i), at.getX(2 * i + 1), at.getY(2 * i + 1), at.getZ(2 * i + 1)]);
  };
  const y = Math.fround(GRID_Y);

  test("a line along z and along x at every step of the grid over a board, edge to edge, a hair over its bed", () => {
    const grid = new Grid();
    grid.lay([board(0.5, 0.5, 4, 3)]);
    expect(lines(grid)).toEqual([
      [1.5, y, 0.5, 1.5, y, 3.5],
      [3, y, 0.5, 3, y, 3.5],
      [4.5, y, 0.5, 4.5, y, 3.5],
      [0.5, y, 1.5, 4.5, y, 1.5],
      [0.5, y, 3, 4.5, y, 3],
    ]);
    // Over the bed's top, which is the ground's y of 0, and under the rails and the platforms.
    expect(GRID_Y).toBeGreaterThan(0);
    expect(GRID_Y).toBeLessThan(0.05);
  });

  test("every board has its own, and the ground between depots has none", () => {
    const grid = new Grid();
    grid.lay([board(0.5, 0.5, 4, 3), board(0.5, 10.5, 3, 3)]);
    // Five lines over the first board, from z 0.5 to 3.5, and five over the
    // second, from 10.5 to 13.5: none runs from one board to the other.
    const rows = lines(grid);
    expect(rows).toHaveLength(10);
    expect(rows.slice(0, 5).every(([, , from, , , to]) => from! >= 0.5 && to! <= 3.5)).toBe(true);
    expect(rows.slice(5).every(([, , from, , , to]) => from! >= 10.5 && to! <= 13.5)).toBe(true);
  });

  test("a board whose edges are off the grid, as the yard's are: the lines start at the first step inside it and end at the last", () => {
    const grid = new Grid();
    // The demo yard's first board: from x -16 to 72 and z 0 to 41.5.
    grid.lay([board(-16, 0, 88, 41.5)]);
    const rows = lines(grid);
    // 59 lines along z, from x -15 (the first step inside) to 72; 28 along x, from z 0 to 40.5.
    expect(rows).toHaveLength(59 + 28);
    expect(rows[0]).toEqual([-15, y, 0, -15, y, 41.5]);
    expect(rows[58]).toEqual([72, y, 0, 72, y, 41.5]);
    expect(rows[59]).toEqual([-16, y, 0, 72, y, 0]);
    expect(rows[86]).toEqual([-16, y, 40.5, 72, y, 40.5]);
  });

  test("it is laid again where a board's size changed, and the lines it had are given back; where none did it stays", () => {
    const grid = new Grid();
    const small = [board(0.5, 0.5, 4, 3)];
    grid.lay(small);
    const first = grid.root.geometry;
    const given = vi.fn();
    first.addEventListener("dispose", given);
    // The same sizes, another board's key and depot: nothing is made again.
    grid.lay([{ ...small[0]!, key: "other", depot: "other" }]);
    expect(grid.root.geometry).toBe(first);
    expect(given).not.toHaveBeenCalled();
    // A board a step wider: new lines, and the old ones are given back.
    grid.lay([board(0.5, 0.5, 5.5, 3)]);
    expect(grid.root.geometry).not.toBe(first);
    expect(given).toHaveBeenCalledTimes(1);
    // Four lines along z, at 1.5, 3, 4.5 and 6, and the two along x as before, now to 6.
    expect(lines(grid)).toHaveLength(4 + 2);
    expect(lines(grid).at(4)).toEqual([0.5, y, 1.5, 6, y, 1.5]);
  });

  test("the lines are the drawings' grid tone, given again when the hour turns: white by night and black by day, hardly there", () => {
    // test/dusk.test.ts holds the numbers to chrome.css's --grid.
    const grid = new Grid();
    const { material } = grid.root;
    expect(material.transparent).toBe(true);
    for (const [dark, colour] of [[true, 0xffffff], [false, 0x000000], [true, 0xffffff]] as const) {
      grid.dress(dark);
      expect(material.color.getHex()).toBe(colour);
      expect(material.opacity).toBeGreaterThan(0);
      expect(material.opacity).toBeLessThan(0.1);
    }
  });

  test("it is no part of a picture: draw puts no line in its root, and release would not give one back", () => {
    let found = 0;
    draw(layout(yard), kit).root.traverse((o) => {
      if (o instanceof THREE.Line) found++;
    });
    expect(found).toBe(0);
  });
});

describe("the mark on a slab", () => {
  afterAll(() => dress(false));

  // What the mark covers, as the world has it: where its corners are.
  const covered = (mark: SlabMark) => new THREE.Box3().setFromObject(mark.root);
  // The frame's area: the triangles of its mesh, which a hole in it takes out.
  const area = (geometry: THREE.BufferGeometry) => {
    const at = geometry.getAttribute("position");
    const index = geometry.getIndex()!;
    const corner = (i: number) => new THREE.Vector3().fromBufferAttribute(at, index.getX(i));
    let sum = 0;
    for (let i = 0; i < index.count; i += 3) sum += new THREE.Triangle(corner(i), corner(i + 1), corner(i + 2)).getArea();
    return sum;
  };

  test("it is one mesh, hidden until it is shown, and not lit: the sun and the shade do not change its colour", () => {
    const mark = new SlabMark();
    expect(mark.root).toBeInstanceOf(THREE.Mesh);
    expect(mark.root.visible).toBe(false);
    expect(mark.root.material).toBeInstanceOf(THREE.MeshBasicMaterial);
  });

  test("shown at a slab's middle it is centred there, on the slab's top, a hair over it; shown at none it is hidden", () => {
    const mark = new SlabMark();
    mark.show({ x: 10, z: 3 });
    expect(mark.root.visible).toBe(true);
    expect(mark.root.position.toArray()).toEqual([10, PLATFORM_HEIGHT + GRID_Y, 3]);
    const middle = covered(mark).getCenter(new THREE.Vector3());
    expect(middle.x).toBeCloseTo(10, 5);
    expect(middle.y).toBeCloseTo(PLATFORM_HEIGHT + GRID_Y, 5);
    expect(middle.z).toBeCloseTo(3, 5);
    // Over the slab's top and not in it, which is PLATFORM_HEIGHT.
    expect(PLATFORM_HEIGHT + GRID_Y).toBeGreaterThan(PLATFORM_HEIGHT);
    // Another middle moves it; none hides it, and a middle shows it again.
    mark.show({ x: -4.5, z: 12 });
    expect(mark.root.position.toArray()).toEqual([-4.5, PLATFORM_HEIGHT + GRID_Y, 12]);
    mark.show();
    expect(mark.root.visible).toBe(false);
    mark.show({ x: 1, z: 2 });
    expect(mark.root.visible).toBe(true);
  });

  test("its frame is a slab's length by its width outside, and 0.15 wide, flat and facing up", () => {
    const { geometry } = new SlabMark().root;
    geometry.computeBoundingBox();
    const size = geometry.boundingBox!.getSize(new THREE.Vector3());
    expect(size.x).toBeCloseTo(PLATFORM_LENGTH, 5);
    expect(size.y).toBeCloseTo(0, 5);
    expect(size.z).toBeCloseTo(PLATFORM_WIDTH, 5);
    // The slab's rectangle less the one 0.15 in from each edge: the hole is a hole.
    expect(area(geometry)).toBeCloseTo(PLATFORM_LENGTH * PLATFORM_WIDTH - (PLATFORM_LENGTH - 0.3) * (PLATFORM_WIDTH - 0.3), 4);
    const up = geometry.getAttribute("normal");
    for (let i = 0; i < up.count; i++) expect(up.getY(i)).toBeCloseTo(1, 5);
  });

  test("it is the accent blue of the hour, given again when the hour turns: Mocha's by night and Latte's by day, whatever the palette wears", () => {
    const mark = new SlabMark();
    const { material } = mark.root;
    // The palette is in its day dress for the first, and the mark is told night.
    dress(false);
    for (const [dark, blue] of [[true, 0x89b4fa], [false, 0x1e66f5], [true, 0x89b4fa]] as const) {
      mark.dress(dark);
      expect(material.color.getHex()).toBe(blue);
    }
    // Once the palette is dressed as the page dresses it, they are one blue.
    for (const dark of [true, false]) {
      dress(dark);
      mark.dress(dark);
      expect(material.color.getHex()).toBe(accents.blue);
    }
  });

  test("a refused show is the chocks' orange, wherever it is and at either hour, and the next plain show is the blue of the hour again", () => {
    const mark = new SlabMark();
    const { material } = mark.root;
    for (const [dark, blue] of [[true, 0x89b4fa], [false, 0x1e66f5]] as const) {
      mark.dress(dark);
      expect(material.color.getHex()).toBe(blue);
      mark.show({ x: 4.5, z: 13.4 }, true);
      expect(material.color.getHex()).toBe(tint.chock);
      expect(mark.root.visible).toBe(true);
      expect(mark.root.position.toArray()).toEqual([4.5, PLATFORM_HEIGHT + GRID_Y, 13.4]);
      // A plain show, on the same slab or another, is blue; so is one that hides it.
      mark.show({ x: 4.5, z: 13.4 });
      expect(material.color.getHex()).toBe(blue);
      mark.show({ x: 7.5, z: 13.4 }, true);
      mark.show();
      expect(mark.root.visible).toBe(false);
      expect(material.color.getHex()).toBe(blue);
    }
  });

  test("the hour turning changes the blue and leaves a refusal as it was", () => {
    const mark = new SlabMark();
    const { material } = mark.root;
    mark.dress(false);
    mark.show({ x: 0, z: 1.4 }, true);
    mark.dress(true);
    expect(material.color.getHex()).toBe(tint.chock);
    // The blue it gives back is the new hour's.
    mark.show({ x: 0, z: 1.4 });
    expect(material.color.getHex()).toBe(0x89b4fa);
  });
});
