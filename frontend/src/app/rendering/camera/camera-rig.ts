import { Box3, MathUtils, PerspectiveCamera, Sphere, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Coordinates } from '../geometry/transforms';
import { boundingSphere, fitBoxDistance, fitDistance, updateClipping } from './framing';

const DEFAULT_VERTICAL_FOV = 45;
const MIN_DISTANCE = 0.03;
/** Movement per frame, as a part of the viewing distance, that nobody can see any more. */
const SETTLED = 2e-5;
const TRANSITION_MS = 450;
const DEFAULT_DIRECTION = new Vector3(1, 0.7, 1).normalize();

interface Transition {
  readonly startedAt: number;
  readonly fromPosition: Vector3;
  readonly fromTarget: Vector3;
  readonly toPosition: Vector3;
  readonly toTarget: Vector3;
}

export interface RecommendedView {
  readonly position: Coordinates;
  readonly target: Coordinates;
  readonly verticalFovDegrees: number;
}

export interface FrameOptions {
  /** Direction from the target to the camera. Defaults to the current viewing direction. */
  readonly direction?: Vector3;
  readonly animate?: boolean;
  /** Fits the corners of an elongated region instead of a sphere around it. */
  readonly tight?: boolean;
  /** Part of the view's height, from the bottom, that other content covers. */
  readonly covered?: number;
}

/** Perspective camera with orbit, pan and zoom, framing and focus transitions. */
export class CameraRig {
  readonly camera = new PerspectiveCamera(DEFAULT_VERTICAL_FOV, 1, 0.1, 1000);
  readonly controls: OrbitControls;

  private scene = new Sphere(new Vector3(), 1);
  private overview = new Box3(new Vector3(-1, -1, -1), new Vector3(1, 1, 1));
  private recommended: RecommendedView | null = null;
  private viewportHeight = 1;
  private refit: ((aspect: number, height: number) => RecommendedView) | null = null;
  private referenceAspect = 1;
  private atOverview = false;
  private transition: Transition | null = null;

  /** @param onChange called whenever a new frame is needed */
  constructor(
    private readonly element: HTMLElement,
    private readonly onChange: () => void,
    private readonly now: () => number = () => performance.now(),
  ) {
    this.camera.position.copy(DEFAULT_DIRECTION).multiplyScalar(5);
    this.controls = new OrbitControls(this.camera, element);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.zoomToCursor = true;
    this.controls.minDistance = MIN_DISTANCE;
    this.controls.addEventListener('change', onChange);
    this.controls.addEventListener('start', this.cancelTransition);
  }

  /** Sets the region that overview() shows and that the clipping planes must cover. */
  setSceneBounds(bounds: Box3): void {
    if (bounds.isEmpty()) return;
    this.overview = bounds.clone();
    this.scene = boundingSphere(bounds);
    this.updateMaxDistance();
    this.onChange();
  }

  resize(width: number, height: number): void {
    this.viewportHeight = height;
    this.camera.aspect = width / height;
    if (this.refit) {
      this.recommended = this.refit(this.camera.aspect, height);
      this.camera.fov = this.recommended.verticalFovDegrees;
    }
    this.camera.updateProjectionMatrix();
    this.updateMaxDistance();
    // Keep a panorama framed as panels open, without undoing a user's focus, pan or orbit.
    if (this.atOverview && (this.refit || this.referenceAspect > 1)) this.showOverview(false);
  }

  /** The reference aspect is the narrowest view that fits the recommendation without backing up. */
  setRecommendedView(
    view: RecommendedView | ((aspect: number, height: number) => RecommendedView),
    referenceAspect = 1,
  ): void {
    this.refit = typeof view === 'function' ? view : null;
    this.recommended =
      typeof view === 'function' ? view(this.camera.aspect, this.viewportHeight) : view;
    // The callback already fits the current aspect, including portrait views.
    this.referenceAspect = this.refit ? 0 : referenceAspect;
    this.camera.fov = this.recommended.verticalFovDegrees;
    this.camera.updateProjectionMatrix();
    this.updateMaxDistance();
  }

  /** Only the combined panorama uses a view fitted to the current aspect. */
  get atPanorama(): boolean {
    return this.atOverview && this.refit !== null;
  }

  showOverview(animate = true): void {
    if (!this.recommended) {
      this.frame(this.overview, { direction: DEFAULT_DIRECTION, animate });
      return;
    }
    const target = toVector(this.recommended.target);
    this.atOverview = true;
    this.moveTo(target.clone().add(this.recommendedOffset(this.recommended)), target, animate);
  }

  frame(
    bounds: Box3,
    { direction, animate = true, tight = false, covered = 0 }: FrameOptions = {},
  ): void {
    if (bounds.isEmpty()) return;
    this.atOverview = false;
    const sphere = boundingSphere(bounds);
    const viewDirection = (
      direction?.clone() ?? this.camera.position.clone().sub(this.controls.target)
    ).normalize();
    const distance = Math.max(
      tight
        ? fitBoxDistance(bounds, viewDirection, this.camera.fov, this.camera.aspect, covered)
        : fitDistance(sphere.radius, this.camera.fov, this.camera.aspect),
      MIN_DISTANCE,
    );
    const toTarget = sphere.center.clone();
    if (covered > 0) {
      const right = new Vector3(0, 1, 0).cross(viewDirection).normalize();
      const down = right.cross(viewDirection);
      const halfHeight = distance * Math.tan(MathUtils.degToRad(this.camera.fov) / 2);
      toTarget.addScaledVector(down, halfHeight * covered);
    }
    this.moveTo(toTarget.clone().addScaledVector(viewDirection, distance), toTarget, animate);
  }

  /** Advances transitions and damping. Call once per rendered frame. */
  update(): void {
    const { transition } = this;
    if (transition) {
      const progress = Math.min((this.now() - transition.startedAt) / TRANSITION_MS, 1);
      const eased = progress * progress * (3 - 2 * progress);
      this.camera.position.lerpVectors(transition.fromPosition, transition.toPosition, eased);
      this.controls.target.lerpVectors(transition.fromTarget, transition.toTarget, eased);
      if (progress === 1) this.transition = null;
      this.onChange();
    }
    const before = this.camera.position.clone();
    this.controls.update();
    // The controls report only steps above 1 mm, which is several pixels close to a bolt. Without this,
    // a movement would stop early and jump to its end with the next frame.
    const step = this.camera.position.distanceTo(before);
    if (step > SETTLED * this.controls.getDistance()) this.onChange();
    updateClipping(this.camera, this.controls.target, this.scene);
  }

  /** Ends every movement, also one that the user is still making. */
  stop(): void {
    const { controls } = this;
    this.transition = null;
    controls.disconnect(); // Forgets pressed buttons.
    controls.connect(this.element);
    // Without damping, one update uses up the rest of the movement.
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = true;
  }

  dispose(): void {
    this.controls.removeEventListener('change', this.onChange);
    this.controls.removeEventListener('start', this.cancelTransition);
    this.controls.dispose();
  }

  /** A narrow view needs more distance, so this depends on the aspect ratio. */
  private updateMaxDistance(): void {
    this.controls.maxDistance = Math.max(
      fitDistance(this.scene.radius, this.camera.fov, this.camera.aspect) * 3,
      this.recommended ? this.recommendedOffset(this.recommended).length() : 0,
      MIN_DISTANCE * 2,
    );
  }

  /** The recommendation assumes a landscape view, so move back when the view is narrower. */
  private recommendedOffset({ position, target }: RecommendedView): Vector3 {
    const scale = Math.max(1, this.referenceAspect / this.camera.aspect);
    return toVector(position).sub(toVector(target)).multiplyScalar(scale);
  }

  private moveTo(toPosition: Vector3, toTarget: Vector3, animate: boolean): void {
    if (animate) {
      this.transition = {
        startedAt: this.now(),
        fromPosition: this.camera.position.clone(),
        fromTarget: this.controls.target.clone(),
        toPosition,
        toTarget,
      };
    } else {
      this.transition = null;
      this.camera.position.copy(toPosition);
      this.controls.target.copy(toTarget);
      this.camera.lookAt(toTarget);
    }
    this.onChange();
  }

  private readonly cancelTransition = (): void => {
    this.atOverview = false;
    this.transition = null;
  };
}

function toVector({ x, y, z }: Coordinates): Vector3 {
  return new Vector3(x, y, z);
}
