import { MathUtils, MOUSE, PerspectiveCamera, Spherical, Vector3 } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

const initialDistance = 3.25
const initialPitch = 1.45

export class CameraController {
  readonly camera = new PerspectiveCamera(51, 1, .04, 156)
  private readonly orbitCamera = this.camera.clone()
  private readonly controls: OrbitControls
  private readonly focus = new Vector3()
  private readonly offset = new Vector3()
  private readonly angles = new Spherical()
  private distance = initialDistance
  private tracking = false
  private elevation = 0
  private recenter = false

  // OrbitControls normally interprets Shift+drag as pan. Keep left drag
  // available to steer the camera while Shift is held for running.
  private mapMouse = (event: PointerEvent) => {
    const swapped = event.shiftKey || event.ctrlKey || event.metaKey
    this.controls.mouseButtons.LEFT = swapped ? MOUSE.PAN : MOUSE.ROTATE
    this.controls.mouseButtons.RIGHT = swapped ? MOUSE.ROTATE : MOUSE.PAN
  }

  constructor(private readonly canvas: HTMLCanvasElement, player: Vector3) {
    const orbit = this.controls = new OrbitControls(this.orbitCamera, canvas)
    orbit.enableDamping = true
    orbit.screenSpacePanning = false
    orbit.minDistance = 2
    orbit.maxDistance = 25
    orbit.minPolarAngle = .14
    orbit.maxPolarAngle = Math.PI / 2 + .015
    orbit.rotateSpeed = .68
    canvas.addEventListener('pointerdown', this.mapMouse, true)
    orbit.addEventListener('start', () => { this.recenter = false })
    this.reset(player)
  }

  get yaw() {
    return this.controls.getAzimuthalAngle()
  }

  get pitch() {
    return this.angles.phi - 1.25
  }

  resize(width: number, height: number) {
    this.camera.aspect = width / height
    this.camera.fov = 51 + 19 * Math.max(0, 1.1 - this.camera.aspect)
    this.camera.updateProjectionMatrix()
    this.orbitCamera.aspect = this.camera.aspect
    this.orbitCamera.fov = this.camera.fov
    this.orbitCamera.updateProjectionMatrix()
  }

  reset(player: Vector3) {
    const orbit = this.controls
    this.tracking = false
    this.elevation = 0
    this.distance = initialDistance
    this.focus.copy(player)
    orbit.target.setScalar(0)
    this.orbitCamera.position.setFromSphericalCoords(initialDistance, initialPitch, 0)
    orbit.update()
    this.update(0, player, false)
  }

  update(dt: number, player: Vector3, moving: boolean) {
    const orbit = this.controls
    if (moving) {
      this.tracking = true
      this.recenter = true
    }
    orbit.maxTargetRadius = Math.max(1, 29 - Math.hypot(player.x, player.z))
    orbit.enablePan = !moving
    orbit.dampingFactor = 1 - Math.exp(-14 * dt)
    orbit.update(dt)

    // Panning is an inspection offset. Clear it smoothly when walking resumes.
    this.offset.copy(this.orbitCamera.position).sub(orbit.target)
    if (this.recenter) {
      orbit.target.multiplyScalar(Math.exp(-16 * dt))
      this.orbitCamera.position.copy(orbit.target).add(this.offset)
    }

    // Keep the orbit independent from the cat's yaw. Once moving, ease into
    // a higher vantage point to reveal the path beyond the cat's ears.
    this.distance = MathUtils.damp(this.distance, orbit.getDistance(), 14, dt)
    this.elevation = MathUtils.damp(this.elevation, this.tracking ? 1 : 0, 4, dt)
    // Keep horizontal steering responsive and soften the crest and landing.
    const y = MathUtils.damp(this.focus.y, player.y, 6.5, dt)
    this.focus.lerp(player, 1 - Math.exp(-13 * dt))
    this.focus.y = Math.min(y, player.y + .105 * this.distance)
    const height = Math.min(.94, .283 * this.distance)
    this.angles.set(this.distance * (1 + .11 * this.elevation),
      Math.max(.14, orbit.getPolarAngle() - .21 * this.elevation), this.yaw)
    this.offset.copy(this.focus).add(orbit.target)
    this.offset.y += height
    this.camera.position.setFromSpherical(this.angles).add(this.offset)
    this.camera.lookAt(this.offset)
  }

  dispose() {
    this.canvas.removeEventListener('pointerdown', this.mapMouse, true)
    this.controls.dispose()
  }
}
