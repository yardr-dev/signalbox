// How a yard is looked at: the scene it stands in, the camera over it and the
// controls that pan and zoom it. Both pages look through one (main.ts, the
// yard as it is or as a snapshot has it; sandbox.ts, the demo with a stage
// added): where the camera stands, what the sun does and how the first view is
// fitted are no part of either.
//
// What a page asks of the GPU is two numbers, both below: SHADOW_MAP, the
// side of the sun's shadow map (2048: 16 MB of depth texture, where 4096 was
// 64 MB and its edge no finer on the first view), and PIXEL_RATIO, the most
// pixels drawn to one of the page's (2: a phone at 3 would draw nine where
// four are enough for a flat, antialiased picture). These lower the GPU's
// demand; a browser that still refuses or drops the picture gets the light
// one of canvas.ts, which asks for neither, and a phone starts with it.

import * as THREE from "three";
import { MapControls } from "three/addons/controls/MapControls.js";
import type { CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import { css, dress, palette, SHADE } from "./palette";
import { GROUND_Y } from "./scene";
import { frost, type Theme } from "./theme";

// Where the camera stands from what it looks at: turned a little off the
// tracks and looking down, so a track still reads left to right.
const AZIMUTH = THREE.MathUtils.degToRad(22);
const ELEVATION = THREE.MathUtils.degToRad(40);
export const DISTANCE = 400;
// Where the sun stands: left of the yard and before it, so a shadow falls to
// the right and up the page, clear of what throws it.
const SUN = new THREE.Vector3(-0.55, 1, 0.4).normalize();
// What a page asks of the GPU: see the top of the file.
export const SHADOW_MAP = 2048;
export const PIXEL_RATIO = 2;
// Pixels per unit of ground below which the sheds' names are hidden.
const FAR = 14;
// Pixels between the yard and the edge of the first view. A sign stands over
// its point, so this is more than one is high.
const MARGIN = 28;
// Pixels a pointer may move between down and up and still have clicked.
export const SLOP = 5;

// A place on the page, as a pointer's event gives it.
export type Spot = Pick<PointerEvent, "clientX" | "clientY">;

// The palette's tones as they are now, and the three of them the stylesheet
// draws the page and its labels with.
export function dressPage(dark: boolean, theme: Theme | undefined) {
  dress(dark);
  frost(theme, dark);
  const page = document.documentElement;
  page.dataset.theme = dark ? "dark" : "light";
  for (const tone of ["ground", "ink", "pill"] as const) page.style.setProperty(`--${tone}`, css(tone));
}

// The camera stands DISTANCE from its target, along away, as the first view put
// it. A zoom to the cursor does not leave it there. three moves the camera in
// its own view plane, which is tilted, and cuts the target on the ground again,
// so the camera ends up nearer to the target or farther from it. Zooming in low
// on the page and out high on it, over and over, lowers the camera until the
// yard is nearer than near. The view does not turn, so standing the camera at
// target + away again moves it along its own view ray and nowhere else: the
// picture is the same, and the clipping is where the first view had it.
export function steady(camera: THREE.Camera, target: THREE.Vector3, away: THREE.Vector3) {
  camera.position.copy(target).add(away);
  // The matrix follows the position, as three leaves it after a zoom: aim reads
  // it between frames.
  camera.updateMatrixWorld();
}

export class View {
  readonly scene = new THREE.Scene();
  // A flat ground with nothing behind it: the background is the ground, and
  // all that lies on it is the shadows. Its colour is the palette's, given
  // again when day turns to night.
  readonly ground = new THREE.Color(palette.ground);
  // Orthographic, in pixels: zoom is pixels per unit of the yard.
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 4 * DISTANCE);
  // Pan with a drag or one finger, zoom with the wheel or a pinch. The view
  // does not turn: the yard is a diagram, and its labels read one way.
  readonly controls: MapControls;

  private readonly sun = new THREE.DirectionalLight(0xffffff, (Math.PI * (1 - SHADE)) / SUN.y);
  private readonly shadows = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 1 - SHADE }));
  private readonly away = new THREE.Vector3(Math.sin(AZIMUTH) * Math.cos(ELEVATION), Math.sin(ELEVATION), Math.cos(AZIMUTH) * Math.cos(ELEVATION)).multiplyScalar(DISTANCE);
  private readonly ray = new THREE.Raycaster();
  // How high what lies over the canvas at the bottom is, as fit found it.
  private foot = 0;

  // roots are what stands in the scene: the picture and the stock. bounds are
  // the picture's, which the camera looks at and the sun shines over.
  constructor(
    private readonly host: HTMLElement,
    bounds: THREE.Box3,
    ...roots: THREE.Object3D[]
  ) {
    this.scene.background = this.ground;
    this.scene.add(...roots);
    // One sun and the light of the sky, so that a face that looks up is its
    // paint exactly, and one the sun does not reach is SHADE of it.
    this.scene.add(new THREE.AmbientLight(0xffffff, Math.PI * SHADE));
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
    this.sun.shadow.normalBias = 0.04;
    this.shadows.receiveShadow = true;
    this.scene.add(this.sun, this.sun.target, this.shadows);
    this.shine(bounds);

    const centre = bounds.getCenter(new THREE.Vector3());
    steady(this.camera, centre, this.away);
    this.camera.lookAt(centre);
    this.controls = new MapControls(this.camera, host);
    this.controls.target.copy(centre);
    // The controls aimed the camera at the origin when they were made.
    this.controls.update();
    this.controls.enableRotate = false;
    this.controls.zoomToCursor = true;
    this.controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
    // The first listener of a change, ahead of any a page adds: what a page
    // draws is the camera as steady stands it, whether a wheel, a pinch or a
    // drag made the change.
    this.controls.addEventListener("change", () => steady(this.camera, this.controls.target, this.away));
  }

  // The sun over the yard as it is drawn: its shadows reach all of it.
  shine(bounds: THREE.Box3) {
    const { center, radius } = bounds.getBoundingSphere(new THREE.Sphere());
    this.sun.target.position.copy(center);
    this.sun.position.copy(center).addScaledVector(SUN, 2 * radius);
    const reach = this.sun.shadow.camera;
    reach.left = reach.bottom = -radius;
    reach.right = reach.top = radius;
    reach.far = 4 * radius;
    reach.updateProjectionMatrix();
    this.shadows.position.set(center.x, GROUND_Y, center.z);
    this.shadows.scale.setScalar(4 * radius);
  }

  // The camera sees what the host is wide and high: the size, for the
  // renderers to be given as well.
  resize(): { w: number; h: number } {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    this.camera.left = -w / 2;
    this.camera.right = w / 2;
    this.camera.top = h / 2;
    this.camera.bottom = -h / 2;
    this.camera.updateProjectionMatrix();
    return { w, h };
  }

  // The first view holds the whole yard, the same margin all round, above
  // what lies over the canvas at the bottom: the note, and the player's bar
  // when it is shown. over is those, and their height is the page's own, so
  // it is asked for. w and h are the host's size, from resize.
  fit(bounds: THREE.Box3, w: number, h: number, over: HTMLElement[]) {
    const { camera, controls, away } = this;
    const foot = h - Math.min(h, ...over.filter((e) => !e.hidden).map((e) => e.getBoundingClientRect().top - this.host.getBoundingClientRect().top));
    this.foot = foot;
    camera.updateMatrixWorld();
    const seen = new THREE.Box3();
    const { min, max } = bounds;
    for (const x of [min.x, max.x]) {
      for (const y of [min.y, max.y]) {
        for (const z of [min.z, max.z]) {
          seen.expandByPoint(new THREE.Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse));
        }
      }
    }
    const extent = seen.getSize(new THREE.Vector3());
    const middle = seen.getCenter(new THREE.Vector3());
    // A window too small for the margins still shows the yard, however small.
    camera.zoom = Math.min(Math.max(w - 2 * MARGIN, 1) / extent.x, Math.max(h - foot - 2 * MARGIN, 1) / extent.y);
    controls.minZoom = camera.zoom * 0.5;
    controls.maxZoom = 80;
    // Look at the ground under the middle of what is seen, from half the
    // foot lower: the yard stands in the middle of what is left above it.
    const eye = new THREE.Vector3(middle.x, middle.y - foot / 2 / camera.zoom, 0).applyMatrix4(camera.matrixWorld);
    const forward = camera.getWorldDirection(new THREE.Vector3());
    const ground = eye.addScaledVector(forward, -eye.y / forward.y);
    controls.target.copy(ground);
    steady(camera, controls.target, away);
    camera.updateProjectionMatrix();
    controls.update();
  }

  // Stand over a point of the ground at a zoom, in the middle of what is left
  // above the foot, as fit stands over the middle of the yard. The zoom is kept
  // within the controls' own, which fit set.
  look(at: THREE.Vector3, zoom: number) {
    const { camera, controls, away } = this;
    camera.zoom = THREE.MathUtils.clamp(zoom, controls.minZoom, controls.maxZoom);
    camera.updateMatrixWorld();
    const eye = at.clone().add(new THREE.Vector3(0, -this.foot / 2 / camera.zoom, 0).applyQuaternion(camera.quaternion));
    const forward = camera.getWorldDirection(new THREE.Vector3());
    const ground = eye.addScaledVector(forward, -eye.y / forward.y);
    controls.target.copy(ground);
    steady(camera, controls.target, away);
    camera.updateProjectionMatrix();
    controls.update();
  }

  // The ray from the camera through a place on the page.
  aim(at: Spot): THREE.Raycaster {
    const box = this.host.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((at.clientX - box.left) / box.width) * 2 - 1, -((at.clientY - box.top) / box.height) * 2 + 1), this.camera);
    return this.ray;
  }

  // Where a point of the scene is on the page, in the same px as a pointer's
  // event gives: the way back from a place on the page to its ray (aim).
  spot(at: THREE.Vector3): Spot {
    const box = this.host.getBoundingClientRect();
    // The controls moved the camera since the last frame, maybe.
    this.camera.updateMatrixWorld();
    const flat = at.clone().project(this.camera);
    return { clientX: box.left + ((flat.x + 1) / 2) * box.width, clientY: box.top + ((1 - flat.y) / 2) * box.height };
  }

  // The scene as the camera sees it, on the renderers a page has.
  render(renderer: THREE.WebGLRenderer, labels: CSS2DRenderer) {
    this.host.classList.toggle("far", this.camera.zoom < FAR);
    renderer.render(this.scene, this.camera);
    labels.render(this.scene, this.camera);
  }
}
