import { Box3, PerspectiveCamera, Sphere, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { boundingSphere, fitDistance, updateClipping } from './framing';

const VERTICAL_FOV = 45;
const MIN_DISTANCE = 0.03;
const TRANSITION_MS = 450;
const DEFAULT_DIRECTION = new Vector3(1, 0.7, 1).normalize();

interface Transition {
  readonly startedAt: number;
  readonly fromPosition: Vector3;
  readonly fromTarget: Vector3;
  readonly toPosition: Vector3;
  readonly toTarget: Vector3;
}

export interface FrameOptions {
  /** Direction from the target to the camera. Defaults to the current viewing direction. */
  readonly direction?: Vector3;
  readonly animate?: boolean;
}

/** Perspective camera with orbit, pan and zoom, framing and focus transitions. */
export class CameraRig {
  readonly camera = new PerspectiveCamera(VERTICAL_FOV, 1, 0.1, 1000);
  readonly controls: OrbitControls;

  private scene = new Sphere(new Vector3(), 1);
  private overview = new Box3(new Vector3(-1, -1, -1), new Vector3(1, 1, 1));
  private transition: Transition | null = null;

  /** @param onChange called whenever a new frame is needed */
  constructor(
    element: HTMLElement,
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
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.updateMaxDistance();
  }

  showOverview(animate = true): void {
    this.frame(this.overview, { direction: DEFAULT_DIRECTION, animate });
  }

  frame(bounds: Box3, { direction, animate = true }: FrameOptions = {}): void {
    if (bounds.isEmpty()) return;
    const sphere = boundingSphere(bounds);
    const viewDirection = (
      direction?.clone() ?? this.camera.position.clone().sub(this.controls.target)
    ).normalize();
    const distance = Math.max(
      fitDistance(sphere.radius, VERTICAL_FOV, this.camera.aspect),
      MIN_DISTANCE,
    );
    const toTarget = sphere.center.clone();
    const toPosition = toTarget.clone().addScaledVector(viewDirection, distance);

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
    }
    this.onChange();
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
    this.controls.update();
    updateClipping(this.camera, this.controls.target, this.scene);
  }

  dispose(): void {
    this.controls.removeEventListener('change', this.onChange);
    this.controls.removeEventListener('start', this.cancelTransition);
    this.controls.dispose();
  }

  /** A narrow view needs more distance, so this depends on the aspect ratio. */
  private updateMaxDistance(): void {
    this.controls.maxDistance = Math.max(
      fitDistance(this.scene.radius, VERTICAL_FOV, this.camera.aspect) * 3,
      MIN_DISTANCE * 2,
    );
  }

  private readonly cancelTransition = (): void => {
    this.transition = null;
  };
}
