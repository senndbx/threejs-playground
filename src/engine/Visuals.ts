import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { Sky } from "three/addons/objects/Sky.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

export const TONE_MAPPINGS = {
  None: THREE.NoToneMapping,
  Linear: THREE.LinearToneMapping,
  Reinhard: THREE.ReinhardToneMapping,
  Cineon: THREE.CineonToneMapping,
  ACESFilmic: THREE.ACESFilmicToneMapping,
  AgX: THREE.AgXToneMapping,
  Neutral: THREE.NeutralToneMapping,
} as const;

export type EnvironmentKind = "sky" | "room" | "none";

/**
 * The Sky shader outputs roughly real-world brightness, about 5× what the rest of the scene
 * treats as "white" (1.0). Unscaled, the whole sky sits above the bloom threshold and glows.
 * Scaling it here (instead of lowering exposure) matters because bloom runs *before* exposure.
 */
const SKY_SCALE = 0.2;

/**
 * Everything about how the frame *looks*, separate from what is in it:
 *
 * - Environment lighting (IBL): a picture of the surroundings lights every surface and shows
 *   up in reflections. Here it's generated (a physical sky, or a studio room), no HDR files.
 * - Tone mapping: lighting is computed in unbounded "HDR" values; tone mapping squeezes them
 *   into what a screen can show, like a camera's exposure + film curve.
 * - Post-processing: extra full-screen passes after rendering (bloom glow, ambient occlusion).
 */
export class Visuals {
  settings = {
    toneMapping: "AgX" as keyof typeof TONE_MAPPINGS,
    exposure: 1,
    environment: "sky" as EnvironmentKind,
    environmentIntensity: 1,
    skyBackground: true,
    sunElevation: 35, // degrees above the horizon; below 0 = night
    sunAzimuth: 140, // degrees around the horizon
    postProcessing: true,
    bloom: true,
    bloomStrength: 0.5,
    bloomRadius: 0.4,
    /** Only pixels brighter than this glow. HDR: 1.0 = "white", emissive lights go well above. */
    bloomThreshold: 1.5,
    ambientOcclusion: false,
  };

  readonly composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private aoPass: GTAOPass;
  private pmrem: THREE.PMREMGenerator;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private sky = new Sky();
  private skyScene = new THREE.Scene();
  private room = new RoomEnvironment();
  private fallbackBackground = new THREE.Color(0x1a1d23);

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
    private sun: THREE.DirectionalLight,
    private hemi: THREE.HemisphereLight,
  ) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.sky.scale.setScalar(1000);
    this.skyScene.add(this.sky);

    // Render into a half-float (HDR) target with 4× MSAA; the browser's own antialiasing
    // only applies when drawing straight to the screen.
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, target);
    this.composer.addPass(new RenderPass(scene, camera));
    this.aoPass = new GTAOPass(scene, camera, size.x, size.y);
    this.composer.addPass(this.aoPass);
    this.bloomPass = new UnrealBloomPass(size.clone(), 0.5, 0.4, 1);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass()); // tone mapping + sRGB conversion happen here

    this.applyEnvironment();
    this.applyRenderSettings();
  }

  /** Cheap settings: safe to call every time a slider moves. */
  applyRenderSettings() {
    const s = this.settings;
    this.renderer.toneMapping = TONE_MAPPINGS[s.toneMapping];
    this.renderer.toneMappingExposure = s.exposure;
    const skyScale = s.environment === "sky" ? SKY_SCALE : 1;
    this.scene.environmentIntensity = s.environmentIntensity * skyScale;
    this.scene.backgroundIntensity = skyScale;
    this.bloomPass.enabled = s.bloom;
    this.bloomPass.strength = s.bloomStrength;
    this.bloomPass.radius = s.bloomRadius;
    this.bloomPass.threshold = s.bloomThreshold;
    this.aoPass.enabled = s.ambientOcclusion;
  }

  /** Expensive: re-renders the environment into a prefiltered cube map (PMREM). Call on change only. */
  applyEnvironment() {
    const s = this.settings;
    const sunDir = new THREE.Vector3().setFromSphericalCoords(
      1,
      THREE.MathUtils.degToRad(90 - s.sunElevation),
      THREE.MathUtils.degToRad(s.sunAzimuth),
    );

    // The directional light follows the sky's sun; it fades out and warms up near the horizon.
    const daylight = THREE.MathUtils.smoothstep(s.sunElevation, -2, 12);
    this.sun.position.copy(sunDir).multiplyScalar(30);
    this.sun.intensity = 2.5 * daylight;
    this.sun.color.setHSL(0.09, 0.8 * (1 - daylight) + 0.1, 0.55 + 0.4 * daylight);
    this.sun.visible = daylight > 0;

    this.envTarget?.dispose();
    this.envTarget = null;
    if (s.environment === "sky") {
      const u = this.sky.material.uniforms;
      u.sunPosition.value.copy(sunDir);
      u.turbidity.value = 8;
      u.rayleigh.value = 2;
      u.mieCoefficient.value = 0.005;
      u.mieDirectionalG.value = 0.8;
      // The sun disc is thousands of times brighter than the sky. Baked into the environment it
      // floods everything with light (and bloom), so leave it out: the directional light is our sun.
      u.showSunDisc.value = 0;
      this.envTarget = this.pmrem.fromScene(this.skyScene, 0, 0.1, 2000);
    } else if (s.environment === "room") {
      this.envTarget = this.pmrem.fromScene(this.room, 0.04);
    }

    this.scene.environment = this.envTarget?.texture ?? null;
    this.scene.background = s.skyBackground && s.environment === "sky" ? this.envTarget!.texture : this.fallbackBackground;
    // The hemisphere light was a cheap stand-in for environment light; drop it when we have the real thing.
    this.hemi.visible = s.environment === "none";
    this.applyRenderSettings(); // intensities depend on the environment kind
  }

  get backgroundColor() {
    return this.fallbackBackground;
  }

  setSize(width: number, height: number) {
    const pixelRatio = this.renderer.getPixelRatio();
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
  }

  render() {
    if (this.settings.postProcessing) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }
}
