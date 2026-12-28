import {
  Box3,
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
  FrontSide,
  HemisphereLight,
  type Intersection,
  Group,
  type Material,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Plane,
  Raycaster,
  SRGBColorSpace,
  Scene,
  Sphere,
  Sprite,
  SpriteMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh';
import { type Atlas, isSeeThrough, layerOf } from './atlas';
import { AROUND, DAMAGED, SELECTED, structureColor } from './colors';
import { type Route, type Surface, weld } from './routeGeometry';
import type { Axis, MeshAppearance, Slice } from './viewState';

export type ViewName = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';

/** Which way the body faces at each edge of the screen. */
export interface EdgeLabels {
  top: string;
  bottom: string;
  left: string;
  right: string;
}

export interface ViewerEvents {
  onClick(mesh: string | null): void;
  onHover(mesh: string | null, x: number, y: number): void;
  onEdges(edges: EdgeLabels): void;
  onProgress(fraction: number): void;
  onPackError(pack: string): void;
}

// Model space: x = the person's right, y = up, z = back.
const VIEW_DIRECTIONS: Record<ViewName, Vector3> = {
  front: new Vector3(0, 0, -1),
  back: new Vector3(0, 0, 1),
  left: new Vector3(-1, 0, 0),
  right: new Vector3(1, 0, 0),
  // Looking straight along "up" would leave the screen's rotation undefined.
  top: new Vector3(0, 1, 0.001),
  bottom: new Vector3(0, -1, 0.001),
};

/** Unflipped slices: look from above, from the front, and from the person's right. */
const SLICE_VIEWS: Record<Axis, [ViewName, ViewName]> = {
  axial: ['top', 'bottom'],
  coronal: ['front', 'back'],
  sagittal: ['right', 'left'],
};

const LINE_COLOR = '#ffd23f';
const LINE_DIM = '#b9a2c4';

const START_DIRECTION = new Vector3(-0.85, 0.3, -0.75);
const GHOST_OPACITY = 0.07;
const CLICK_MOVE_LIMIT = 5;
/** Nerves and vessels are thin, so a near miss of this many pixels still counts. */
const NEAR_MISS = 5;

export function slicePlane({ axis, position, flipped }: Slice): Plane {
  const [view, flippedView] = SLICE_VIEWS[axis];
  const facing = VIEW_DIRECTIONS[flipped ? flippedView : view];
  // Keep what lies behind the cut, seen from the facing side.
  const normal = new Vector3(Math.round(facing.x), Math.round(facing.y), Math.round(facing.z)).negate();
  const component = axis === 'axial' ? normal.y : axis === 'coronal' ? normal.z : normal.x;
  return new Plane(normal, -position * component);
}

async function downloadModel(url: string, onBytes: (count: number) => void): Promise<ArrayBuffer> {
  if (!__MODELS_AS_JSON__) return (await download(url, onBytes)).arrayBuffer();
  const { glb } = JSON.parse(await (await download(`${url}.json`, onBytes)).text()) as { glb: string };
  return Uint8Array.from(atob(glb), (char) => char.charCodeAt(0)).buffer;
}

async function download(url: string, onBytes: (count: number) => void): Promise<Blob> {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`${url}: ${response.status}`);
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    onBytes(value.length);
  }
  return new Blob(chunks);
}

/** A dark pill with the step's number or sign. */
function markerTexture(label: string): CanvasTexture {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d')!;
  const font = '700 40px system-ui, sans-serif';
  const height = 64;
  canvas.height = height;
  // Resizing a canvas clears its font.
  context.font = font;
  canvas.width = Math.max(height, Math.ceil(context.measureText(label).width) + 32);
  context.font = font;
  context.fillStyle = '#1f1924';
  context.strokeStyle = LINE_COLOR;
  context.lineWidth = 5;
  context.beginPath();
  context.roundRect(3, 3, canvas.width - 6, height - 6, height / 2);
  context.fill();
  context.stroke();
  context.fillStyle = '#ffffff';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(label, canvas.width / 2, height / 2 + 2);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export class Viewer {
  readonly meshes = new Map<string, Mesh<Mesh['geometry'], MeshStandardMaterial>>();
  readonly camera = new PerspectiveCamera(32, 1, 0.002, 6);

  private readonly scene = new Scene();
  private readonly renderer: WebGLRenderer;
  private readonly controls: OrbitControls;
  private readonly raycaster = new Raycaster();
  private readonly sliced = { value: false };
  private readonly baseColors = new Map<string, Color>();
  private readonly resizeObserver: ResizeObserver;
  private readonly abort = new AbortController();
  private looks = new Map<string, MeshAppearance>();
  private plane: Plane | null = null;
  private flight: {
    from: Vector3;
    to: Vector3;
    fromTarget: Vector3;
    toTarget: Vector3;
    start: number;
  } | null = null;
  private route: {
    lines: { step: number; line: Line2 }[];
    markers: { steps: number[]; sprite: Sprite }[];
  } | null = null;
  private readonly routeGroup = new Group();
  private frame = 0;
  private pressed: { x: number; y: number } | null = null;
  private hoverAt: { x: number; y: number } | null = null;
  private hovered: string | null = null;
  private edges = '';
  private disposed = false;

  constructor(
    private readonly container: HTMLElement,
    private readonly atlas: Atlas,
    private readonly events: ViewerEvents,
  ) {
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.append(this.renderer.domElement);

    this.scene.add(new HemisphereLight('#ffffff', '#6d5f78', 1.7), this.camera, this.routeGroup);
    const lamp = new DirectionalLight('#ffffff', 2.1);
    lamp.position.set(-0.4, 0.6, 1);
    this.camera.add(lamp);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.minDistance = 0.015;
    this.controls.maxDistance = 2.5;
    this.controls.zoomToCursor = true;
    this.controls.addEventListener('change', () => this.requestRender());
    this.controls.addEventListener('start', () => {
      this.flight = null;
    });
    this.controls.target.set(0, 0, 0.018);
    this.camera.position
      .copy(this.controls.target)
      .addScaledVector(START_DIRECTION.clone().normalize(), 0.42);
    this.controls.update();

    const { signal } = this.abort;
    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', (e) => (this.pressed = { x: e.clientX, y: e.clientY }), {
      signal,
    });
    canvas.addEventListener('pointerup', (e) => this.handleRelease(e), { signal });
    canvas.addEventListener('pointermove', (e) => this.handleMove(e), { signal });
    canvas.addEventListener('pointerleave', () => this.setHover(null), { signal });

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
  }

  /** Loads every model file. One that fails is reported and the rest still load. */
  async load(baseUrl: string, totalBytes: number): Promise<void> {
    let received = 0;
    const loader = new GLTFLoader();
    await Promise.all(
      Object.entries(this.atlas.models.packs).map(async ([pack, { file }]) => {
        try {
          const data = await downloadModel(`${baseUrl}${file}`, (count) => {
            received += count;
            if (!this.disposed) this.events.onProgress(Math.min(received / totalBytes, 1));
          });
          const { scene } = await loader.parseAsync(data, '');
          if (!this.disposed) this.addPack(scene.children);
        } catch (error) {
          console.error(error);
          if (!this.disposed) this.events.onPackError(pack);
        }
      }),
    );
  }

  private addPack(nodes: Scene['children']) {
    for (const node of [...nodes]) {
      // The loader renames a node that shares its name with the file's scene,
      // and keeps the original name in userData.
      const name: string = node.userData.name ?? node.name;
      if (!(node instanceof Mesh) || !this.atlas.meshes[name]) continue;
      const mesh = node as Mesh<Mesh['geometry'], MeshStandardMaterial>;
      mesh.name = name;
      const color = structureColor(this.atlas.meshes[mesh.name].id, layerOf(this.atlas, mesh.name));
      this.baseColors.set(mesh.name, color);
      mesh.material = this.createMaterial(color);
      // Twins of equal shape can share one index in the file. The click search reorders
      // it, so each mesh needs its own copy or the first twin can no longer be clicked.
      mesh.geometry.setIndex(mesh.geometry.index!.clone());
      mesh.geometry.boundsTree = new MeshBVH(mesh.geometry);
      mesh.raycast = acceleratedRaycast;
      this.meshes.set(mesh.name, mesh);
      this.scene.add(mesh);
      mesh.updateMatrixWorld(true);
    }
    this.applyLooks();
  }

  private createMaterial(color: Color): MeshStandardMaterial {
    const material = new MeshStandardMaterial({ color, roughness: 0.72, side: DoubleSide });
    // While slicing, inner walls are painted one flat color. That makes a cut
    // hollow model read as a filled cross-section.
    material.onBeforeCompile = (shader) => {
      shader.uniforms.sliced = this.sliced;
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', 'uniform bool sliced;\nvoid main() {')
        .replace(
          '#include <opaque_fragment>',
          '#include <opaque_fragment>\nif (sliced && !gl_FrontFacing) gl_FragColor = vec4(diffuse * 0.8 + totalEmissiveRadiance, opacity);',
        );
    };
    return material;
  }

  setAppearance(looks: Map<string, MeshAppearance>) {
    this.looks = looks;
    this.applyLooks();
  }

  private applyLooks() {
    for (const [name, mesh] of this.meshes) {
      const { look, selected, lesion }: MeshAppearance = this.looks.get(name) ?? {
        look: 'none',
        selected: false,
      };
      const highlight = lesion === 'damaged' ? DAMAGED : lesion ? AROUND : SELECTED;
      const { material } = mesh;
      const ghost = look === 'ghost';
      mesh.visible = look !== 'none';
      if (material.transparent !== ghost) {
        material.transparent = ghost;
        material.depthWrite = !ghost;
        material.side = ghost ? FrontSide : DoubleSide;
        material.needsUpdate = true;
      }
      material.opacity = ghost ? (selected ? 0.35 : GHOST_OPACITY) : 1;
      material.color.copy(selected ? highlight : this.baseColors.get(name)!);
      material.emissive.copy(highlight).multiplyScalar(selected ? 0.16 : 0);
      // Where two atlases overlap, the selected piece wins.
      material.polygonOffset = selected;
      material.polygonOffsetFactor = -2;
      material.polygonOffsetUnits = -2;
    }
    this.requestRender();
  }

  setSlice(slice: Slice | null) {
    if (slice?.axis === 'axial' && !this.flight) {
      // Follow the cut up and down, so it stays in view along the whole cord.
      const shift = slice.position - this.controls.target.y;
      this.controls.target.y += shift;
      this.camera.position.y += shift;
      this.controls.update();
    }
    this.plane = slice && slicePlane(slice);
    this.sliced.value = slice !== null;
    this.renderer.clippingPlanes = this.plane ? [this.plane] : [];
    this.requestRender();
  }

  faceSlice({ axis, position, flipped }: Slice) {
    const view = SLICE_VIEWS[axis][flipped ? 1 : 0];
    if (axis !== 'axial') {
      this.look(view);
      return;
    }
    const target = this.controls.target.clone().setY(position);
    this.flyTo(target, VIEW_DIRECTIONS[view], this.camera.position.distanceTo(this.controls.target));
  }

  /** Looks at an axial cut from above, close enough to fill the screen with a part this wide. */
  frameCut(center: Vector3, width: number) {
    this.flyTo(center, VIEW_DIRECTIONS.top, width * 2.6);
  }

  /** True if any of these pieces reaches this height. */
  reaches(names: string[], height: number): boolean {
    return names.some((name) => {
      const mesh = this.meshes.get(name);
      if (!mesh) return false;
      const { min, max } = new Box3().setFromObject(mesh);
      return min.y < height && max.y > height;
    });
  }

  centerOf(name: string): Vector3 | null {
    const mesh = this.meshes.get(name);
    return mesh ? new Box3().setFromObject(mesh).getCenter(new Vector3()) : null;
  }

  /** Turns the camera to a standard view, keeping the zoom and what it is centred on. */
  look(view: ViewName) {
    const distance = this.camera.position.distanceTo(this.controls.target);
    this.flyTo(this.controls.target.clone(), VIEW_DIRECTIONS[view], distance);
  }

  resetCamera() {
    this.flyTo(new Vector3(0, 0, 0.018), START_DIRECTION, 0.42);
  }

  /** Centres the camera on these meshes and zooms so that they fit. */
  frameMeshes(names: string[]) {
    const box = new Box3();
    for (const name of names) {
      const mesh = this.meshes.get(name);
      if (mesh) box.expandByObject(mesh);
    }
    if (box.isEmpty()) return;
    // Tiny nuclei keep some surroundings in view.
    this.frameBox(box, this.camera.position.clone().sub(this.controls.target), 0.14);
  }

  private frameBox(box: Box3, direction: Vector3, closest: number) {
    const sphere = box.getBoundingSphere(new Sphere());
    const halfAngle = (this.camera.fov * Math.PI) / 360;
    const fit = (sphere.radius / Math.sin(halfAngle)) * Math.max(1, 1 / this.camera.aspect);
    const distance = Math.min(Math.max(fit * 1.5, closest), 2.2);
    this.flyTo(sphere.center, direction, distance);
  }

  /** The outside of a piece as connected points, for laying a pathway along it. */
  surfaceOf(name: string): Surface | null {
    const mesh = this.meshes.get(name);
    const index = mesh?.geometry.index;
    if (!mesh || !index) return null;
    const { position } = mesh.geometry.attributes;
    const points = Array.from({ length: position.count }, (_, i) =>
      new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld),
    );
    return weld(points, index.array);
  }

  /** Draws a pathway over everything else, with one numbered marker per step. */
  setRoute(route: Route | null, marks: string[] = []) {
    this.clearRoute();
    if (route) {
      const lines = route.lines.map(({ step, points }) => {
        const geometry = new LineGeometry().setPositions(points.flatMap((p) => p.toArray()));
        const material = new LineMaterial({ transparent: true, depthTest: false });
        const line = new Line2(geometry, material);
        this.routeGroup.add(line);
        return { step, line };
      });
      const markers = route.markers.map(({ steps, point }) => {
        const map = markerTexture(steps.map((step) => marks[step]).join(' '));
        const sprite = new Sprite(new SpriteMaterial({ map, depthTest: false, sizeAttenuation: false }));
        sprite.position.copy(point);
        this.routeGroup.add(sprite);
        return { steps, sprite };
      });
      this.route = { lines, markers };
    }
    this.setRouteStep(-1);
  }

  /** Brightens one step of the pathway, or all of it for -1. */
  setRouteStep(current: number) {
    for (const { step, line } of this.route?.lines ?? []) {
      const active = current === -1 || step === current;
      line.material.color.set(active ? LINE_COLOR : LINE_DIM);
      line.material.linewidth = active ? 5 : 2.5;
      line.material.opacity = active ? 1 : 0.6;
      line.renderOrder = active ? 11 : 10;
    }
    for (const { steps, sprite } of this.route?.markers ?? []) {
      const active = current === -1 || steps.includes(current);
      const image = sprite.material.map!.image as HTMLCanvasElement;
      const height = active ? 0.022 : 0.015;
      sprite.scale.set((height * image.width) / image.height, height, 1);
      sprite.material.opacity = active ? 1 : 0.55;
      sprite.renderOrder = active ? 13 : 12;
    }
    this.requestRender();
  }

  private clearRoute() {
    for (const { line } of this.route?.lines ?? []) {
      line.geometry.dispose();
      line.material.dispose();
    }
    for (const { sprite } of this.route?.markers ?? []) {
      sprite.material.map?.dispose();
      sprite.material.dispose();
    }
    this.routeGroup.clear();
    this.route = null;
  }

  /** Centres the camera on part of a pathway. A view turns the camera too. */
  framePoints(points: Vector3[], view?: ViewName) {
    if (!points.length) return;
    const direction = view ? VIEW_DIRECTIONS[view] : this.camera.position.clone().sub(this.controls.target);
    this.frameBox(new Box3().setFromPoints(points), direction, 0.09);
  }

  /** Pieces that wrap around the target and would block the view of it. */
  wrappersOf(target: string[], among: string[]): string[] {
    const boxes = target.flatMap((name) => {
      const mesh = this.meshes.get(name);
      return mesh ? [new Box3().setFromObject(mesh)] : [];
    });
    return among.filter((name) => {
      const mesh = this.meshes.get(name);
      if (!mesh || target.includes(name)) return false;
      const outer = new Box3().setFromObject(mesh);
      return boxes.some((box) => outer.containsBox(box));
    });
  }

  private flyTo(target: Vector3, direction: Vector3, distance: number) {
    const to = target.clone().addScaledVector(direction.clone().normalize(), distance);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.camera.position.copy(to);
      this.controls.target.copy(target);
      this.controls.update();
    } else {
      this.flight = {
        from: this.camera.position.clone(),
        to,
        fromTarget: this.controls.target.clone(),
        toTarget: target,
        start: performance.now(),
      };
    }
    this.requestRender();
  }

  private advanceFlight() {
    if (!this.flight) return;
    const { from, to, fromTarget, toTarget, start } = this.flight;
    const t = Math.min((performance.now() - start) / 450, 1);
    const ease = t * t * (3 - 2 * t);
    this.controls.target.lerpVectors(fromTarget, toTarget, ease);
    // Swing around the target rather than cutting through the model.
    const a = from.clone().sub(fromTarget);
    const b = to.clone().sub(toTarget);
    const length = a.length() + (b.length() - a.length()) * ease;
    const direction = a.normalize().lerp(b.normalize(), ease);
    if (direction.lengthSq() < 0.01) direction.set(-0.3, 0.1, -0.3);
    this.camera.position.copy(this.controls.target).addScaledVector(direction.normalize(), length);
    if (t === 1) {
      this.camera.position.copy(to);
      this.flight = null;
    } else {
      this.requestRender();
    }
    this.controls.update();
  }

  private requestRender() {
    if (this.frame || this.disposed) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.advanceFlight();
      if (this.hoverAt) {
        const { x, y } = this.hoverAt;
        this.hoverAt = null;
        this.setHover(this.pick(x, y), x, y);
      }
      this.renderer.render(this.scene, this.camera);
      this.reportEdges();
    });
  }

  private resize() {
    const { clientWidth: width, clientHeight: height } = this.container;
    if (!width || !height) return;
    this.renderer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.requestRender();
  }

  private handleRelease(event: PointerEvent) {
    const start = this.pressed;
    this.pressed = null;
    if (!start || event.button !== 0) return;
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > CLICK_MOVE_LIMIT) return;
    this.events.onClick(this.pick(event.clientX, event.clientY));
  }

  private handleMove(event: PointerEvent) {
    if (event.pointerType !== 'mouse' || event.buttons) {
      this.setHover(null);
      return;
    }
    this.hoverAt = { x: event.clientX, y: event.clientY };
    this.requestRender();
  }

  private setHover(name: string | null, x = 0, y = 0) {
    if (!name && !this.hovered) return;
    this.hovered = name;
    this.renderer.domElement.style.cursor = name ? 'pointer' : '';
    const { left, top } = this.container.getBoundingClientRect();
    this.events.onHover(name, x - left, y - top);
  }

  /** The mesh under a point on the page. Solid pieces win over see-through ones. */
  pick(clientX: number, clientY: number): string | null {
    const solid: Mesh[] = [];
    const ghosts: Mesh[] = [];
    for (const [name, mesh] of this.meshes) {
      const look = this.looks.get(name)?.look;
      // A membrane around everything would catch every click meant for what lies inside.
      if (isSeeThrough(this.atlas, name)) continue;
      if (look === 'solid') solid.push(mesh);
      else if (look === 'ghost') ghosts.push(mesh);
    }
    const direct = this.cast(clientX, clientY, solid);
    if (direct) return direct;
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 4;
      const near = this.cast(
        clientX + Math.cos(angle) * NEAR_MISS,
        clientY + Math.sin(angle) * NEAR_MISS,
        solid,
      );
      if (near) return near;
    }
    return this.cast(clientX, clientY, ghosts);
  }

  private cast(clientX: number, clientY: number, targets: Mesh[]): string | null {
    const { left, top, width, height } = this.renderer.domElement.getBoundingClientRect();
    const { raycaster } = this;
    raycaster.setFromCamera(
      new Vector2(((clientX - left) / width) * 2 - 1, 1 - ((clientY - top) / height) * 2),
      this.camera,
    );
    raycaster.near = 0;
    raycaster.far = Infinity;
    raycaster.firstHitOnly = true;
    if (this.plane) {
      // Only the kept side of the cut can be clicked.
      const { origin, direction } = raycaster.ray;
      const depth = this.plane.distanceToPoint(origin);
      const slope = this.plane.normal.dot(direction);
      const crossing = -depth / slope;
      if (depth < 0) {
        if (slope <= 0) return null;
        raycaster.near = crossing;
      } else if (slope < 0) {
        raycaster.far = crossing;
      }
    }
    const hits: Intersection[] = raycaster.intersectObjects(targets, false);
    return hits[0]?.object.name ?? null;
  }

  private reportEdges() {
    const name = (direction: Vector3) => {
      const { x, y, z } = direction;
      const size = Math.max(Math.abs(x), Math.abs(y), Math.abs(z));
      if (size === Math.abs(x)) return x > 0 ? 'Right' : 'Left';
      if (size === Math.abs(y)) return y > 0 ? 'Superior' : 'Inferior';
      return z > 0 ? 'Posterior' : 'Anterior';
    };
    const right = new Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
    const up = new Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
    const edges = {
      right: name(right),
      left: name(right.negate()),
      top: name(up),
      bottom: name(up.negate()),
    };
    const key = Object.values(edges).join();
    if (key === this.edges) return;
    this.edges = key;
    this.events.onEdges(edges);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.abort.abort();
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.clearRoute();
    for (const mesh of this.meshes.values()) {
      mesh.geometry.dispose();
      (mesh.material as Material).dispose();
    }
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
