// @vitest-environment node
// How a yard is looked at (src/view.ts): where the camera stands from what it
// looks at, however a visitor has zoomed and dragged the picture.
import * as THREE from "three";
import { MapControls } from "three/addons/controls/MapControls.js";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { DESCRIPTION, pageAlias, play } from "../src/demo";
import { loadKit } from "../src/kit";
import { layout } from "../src/layout";
import { draw } from "../src/scene";
import { DISTANCE, steady, View } from "../src/view";

// The page's element, as three's controls and the view ask it for: a size, a
// place on the page and somewhere to listen. wheel turns the wheel of a mouse at
// a place of the page, as the element would hear it.
class Host {
  clientWidth = 1280;
  clientHeight = 800;
  style = {};
  ownerDocument = { removeEventListener() {} };
  private heard = new Map<string, (event: unknown) => void>();
  addEventListener(type: string, listener: (event: unknown) => void) {
    this.heard.set(type, listener);
  }
  removeEventListener() {}
  getRootNode() {
    return { addEventListener() {}, removeEventListener() {} };
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight };
  }
  wheel(clientX: number, clientY: number, deltaY: number) {
    this.heard.get("wheel")!({ clientX, clientY, deltaY, deltaMode: 0, ctrlKey: false, preventDefault() {} });
  }
}
const asElement = (host: Host) => host as unknown as HTMLElement;

// The demo's yard as the main page draws it. No file of the kit is there, so
// every model is its box, and no page, so a label is an element of which the
// scene needs little.
let bounds: THREE.Box3;
beforeAll(async () => {
  vi.stubGlobal("fetch", async () => new Response("", { status: 404 }));
  class Element {
    style = {};
    ownerDocument = { defaultView: { Element } };
    parentNode = null;
    setAttribute() {}
    remove() {}
  }
  vi.stubGlobal("document", { createElement: () => new Element() });
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const { yard, layout: slots } = play(DESCRIPTION, pageAlias);
  bounds = draw(layout(yard, slots), await loadKit("/")).bounds;
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// The first view of that yard at 1280x800, and the element it is seen through.
// The camera cares for the bounds only, so what stands in the scene is nothing.
function fitted() {
  const host = new Host();
  const view = new View(asElement(host), bounds, new THREE.Group());
  const { w, h } = view.resize();
  view.fit(bounds, w, h, []);
  return { host, view };
}

// The eight corners of the yard's bounds.
const corners = () => [bounds.min.x, bounds.max.x].flatMap((x) => [bounds.min.y, bounds.max.y].flatMap((y) => [bounds.min.z, bounds.max.z].map((z) => new THREE.Vector3(x, y, z))));

// How far along the camera's view the yard's nearest and its farthest corner
// are. Between near and far is drawn, and nothing else is.
function depths(camera: THREE.OrthographicCamera) {
  camera.updateMatrixWorld();
  const along = corners().map((corner) => -corner.applyMatrix4(camera.matrixWorldInverse).z);
  return { nearest: Math.min(...along), farthest: Math.max(...along) };
}

// What a visitor may do over and over: zoom in toward the lower right of the
// page, out again toward its top, and drag the yard back to the middle. The
// first three wheels are a pointer at (903, 651) turning the wheel by -700.
const IN = [903, 651, -700] as const;
const OUT = [640, 10, 700] as const;
const ROUNDS = 10;
function round(zoom: (x: number, y: number, delta: number) => void, controls: MapControls, middle: THREE.Vector3) {
  for (const [x, y, delta] of [IN, IN, IN, OUT, OUT, OUT]) zoom(x, y, delta);
  // A drag moves the target and the camera together, as three's own does.
  const by = middle.clone().sub(controls.target);
  controls.object.position.add(by);
  controls.target.add(by);
  controls.update();
}

describe("the camera over the yard", () => {
  test("stays DISTANCE from its target, and the yard stays between near and far, however often the visitor zooms in low on the page and out high on it", () => {
    const { host, view } = fitted();
    const { camera, controls } = view;
    const middle = controls.target.clone();
    // What a page that draws on every change is shown. Its listener comes after
    // the view's, so it sees the camera where steady stands it.
    const drawn: { distance: number; matrix: number }[] = [];
    controls.addEventListener("change", () => {
      const where = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
      drawn.push({ distance: camera.position.distanceTo(controls.target), matrix: where.distanceTo(camera.position) });
    });
    const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const zoom = (x: number, y: number, delta: number) => {
      // The zoom is still to the cursor: the ground under the pointer stays there.
      const under = view.aim({ clientX: x, clientY: y }).ray.intersectPlane(floor, new THREE.Vector3())!;
      host.wheel(x, y, delta);
      const now = view.spot(under);
      expect(now.clientX).toBeCloseTo(x, 3);
      expect(now.clientY).toBeCloseTo(y, 3);
    };
    for (let n = 1; n <= ROUNDS; n++) {
      round(zoom, controls, middle);
      const { nearest, farthest } = depths(camera);
      expect(nearest, `round ${n}`).toBeGreaterThan(camera.near);
      expect(farthest, `round ${n}`).toBeLessThan(camera.far);
    }
    // Every wheel made a change, so the page's listener saw each of them.
    expect(drawn.length).toBeGreaterThanOrEqual(6 * ROUNDS);
    for (const seen of drawn) {
      expect(seen.distance).toBeCloseTo(DISTANCE, 6);
      expect(seen.matrix).toBeLessThan(1e-9);
    }
  });

  // The cause, in three's own controls. A zoom to the cursor on a tilted
  // orthographic camera, with screen space panning off as MapControls has it,
  // leaves the camera at another distance from its target. When a later three
  // stops doing that, this test fails and steady can go.
  test("is left at another distance by three's own controls, and the yard's nearest corner is nearer than near after a few rounds", () => {
    const { view } = fitted();
    // MapControls as the view sets it, on a camera of its own, and nothing
    // listening to its change.
    const host = new Host();
    const camera = view.camera.clone();
    const controls = new MapControls(camera, asElement(host));
    controls.target.copy(view.controls.target);
    controls.update();
    controls.zoomToCursor = true;
    const middle = controls.target.clone();
    const past: boolean[] = [];
    let first = 0;
    for (let n = 1; n <= ROUNDS; n++) {
      round((x, y, delta) => host.wheel(x, y, delta), controls, middle);
      if (n === 1) first = camera.position.distanceTo(controls.target);
      past.push(depths(camera).nearest < camera.near);
    }
    expect(first).toBeLessThan(DISTANCE - 1);
    expect(past).toContain(true);
  });
});

describe("steady", () => {
  test("stands the camera away from its target along its own view, so the picture is the same", () => {
    const { view } = fitted();
    const { camera, controls } = view;
    const away = camera.position.clone().sub(controls.target);
    expect(away.length()).toBeCloseTo(DISTANCE, 6);
    // As a zoom to the cursor leaves the camera: shifted in its view plane,
    // low and to the right, and the target cut on the ground again.
    camera.updateMatrixWorld();
    camera.position.addScaledVector(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), 30);
    camera.position.addScaledVector(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1), -50);
    camera.updateMatrixWorld();
    const forward = camera.getWorldDirection(new THREE.Vector3());
    const target = camera.position.clone().addScaledVector(forward, -camera.position.y / forward.y);
    expect(camera.position.distanceTo(target)).toBeLessThan(DISTANCE - 1);

    const before = corners().map((corner) => corner.clone().project(camera));
    steady(camera, target, away);
    expect(camera.position.distanceTo(target)).toBeCloseTo(DISTANCE, 6);
    corners().forEach((corner, i) => {
      const now = corner.project(camera);
      expect(now.x).toBeCloseTo(before[i]!.x, 9);
      expect(now.y).toBeCloseTo(before[i]!.y, 9);
    });
    // The matrix is the camera's place, for whoever asks before the next frame.
    expect(new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld).distanceTo(camera.position)).toBeLessThan(1e-9);
  });
});
