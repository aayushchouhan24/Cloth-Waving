import "./styles.css"
import * as THREE from "three"
import { GUI } from "lil-gui"

const config = {
  xSegs: 48,
  ySegs: 27,
  restDistance: 66,
  perspective: 800,
  gravity: 981 * 1.4,
  qtimestep: 18 / 1000,
  dampening: 0.01,
  mass: 0.1,
  timestep: 18 / 1000,
  presimulate: 0,
  windStrengthFactor: 10,
  windStrengthMultiplier: 12,
  windStrengthBase: 34,
  windForceXFactor: 20,
  windForceYFactor: 25,
  windForceZFactor: 20,
  mouseOffset: 300
}

config.drag = 1 - config.dampening

var params = {
  p1: togglePins,
  p2: togglePins2,
  p3: togglePins3,
  slider: config.xSegs,
  semiSlider: 0,
}

var timestep_sequence = Math.pow(config.timestep, 2)
var gravity = new THREE.Vector3(0, -config.gravity, 0).multiplyScalar(config.mass)
var pins = Array.from({ length: config.xSegs + 1 }, (_, i) => i)

var clothFunction = (u, v, target) => target.set((u - 0.5) * config.restDistance * config.xSegs * 1.1, (v + 0.5) * config.restDistance * config.ySegs * 1.1, 0)

var cloth = new Cloth(config.xSegs, config.ySegs)

function Particle(x, y, mass) {
  this.position = new THREE.Vector3()
  this.previous = new THREE.Vector3()
  this.original = new THREE.Vector3()
  this.a = new THREE.Vector3(0, 0, 0)
  this.mass = mass
  this.invMass = 1 / mass
  this.tmp = new THREE.Vector3()
  this.tmp2 = new THREE.Vector3()
  clothFunction(x, y, this.position)
  clothFunction(x, y, this.previous)
  clothFunction(x, y, this.original)
}

Particle.prototype.addForce = function (force) {
  this.a.add(this.tmp2.copy(force).multiplyScalar(this.invMass))
}

Particle.prototype.integrate = function (timesq) {
  var newPos = this.tmp.subVectors(this.position, this.previous)
  newPos.multiplyScalar(config.drag).add(this.position)
  newPos.add(this.a.multiplyScalar(timesq))

  this.tmp = this.previous
  this.previous = this.position
  this.position = newPos

  this.a.set(0, 0, 0)
}

function Cloth(w, h) {
  w = w || 16
  h = h || 9
  this.w = w
  this.h = h

  var particles = []
  var constraints = []

  var x, y

  for (y = 0; y <= h; y++)
    for (x = 0; x <= w; x++)
      particles.push(new Particle(x / w, y / h, config.mass))

  for (y = 0; y < h; y++) {
    for (x = 0; x < w; x++) {
      constraints.push([
        particles[index(x, y)],
        particles[index(x, y + 1)],
        config.restDistance,
      ])

      constraints.push([
        particles[index(x, y)],
        particles[index(x + 1, y)],
        config.restDistance,
      ])
    }
  }

  for (x = w, y = 0; y < h; y++) {
    constraints.push([
      particles[index(x, y)],
      particles[index(x, y + 1)],
      config.restDistance,
    ])
  }

  for (y = h, x = 0; x < w; x++) {
    constraints.push([
      particles[index(x, y)],
      particles[index(x + 1, y)],
      config.restDistance,
    ])
  }

  this.particles = particles
  this.constraints = constraints

  function index(u, v) {
    return u + v * (w + 1)
  }

  this.index = index
}

function satisfyConstraints(p1, p2, distance) {
  var diff = new THREE.Vector3().subVectors(p2.position, p1.position)
  var currentDist = diff.length()
  if (currentDist === 0) return
  var correction = diff.multiplyScalar(1 - distance / currentDist)
  var correctionHalf = correction.multiplyScalar(0.5)
  p1.position.add(correctionHalf)
  p2.position.sub(correctionHalf)
}

function simulate(now) {
  const windStrength =
    Math.cos(now / (config.windStrengthFactor * 1000)) *
    config.windStrengthMultiplier +
    config.windStrengthBase
  const windForce = new THREE.Vector3(
    Math.sin(now / (config.windForceXFactor * 100)),
    Math.cos(now / (config.windForceYFactor * 100)),
    -Math.abs(Math.sin(now / (config.windForceZFactor * 100))) // blow away from the camera
  )
    .normalize()
    .multiplyScalar(windStrength)

  const particles = cloth.particles
  const indices = clothGeometry.index
  const normals = clothGeometry.attributes.normal

  for (let i = 0; i < indices.count; i += 3) {
    for (let j = 0; j < 3; j++) {
      const indx = indices.getX(i + j)
      const normal = new THREE.Vector3().fromBufferAttribute(normals, indx)
      const tmpForce = normal
        .clone()
        .normalize()
        .multiplyScalar(normal.dot(windForce))
      particles[indx].addForce(tmpForce)
    }
  }

  particles.forEach((particle) => {
    particle.addForce(gravity)
    particle.integrate(timestep_sequence)
  })

  cloth.constraints.forEach((constraint) => {
    satisfyConstraints(constraint[0], constraint[1], constraint[2])
  })

  pins.forEach((xy) => {
    const p = particles[cloth.h * (cloth.w + 1) + xy] // pins are columns of the top row (v = 1 is the top)
    p.position.copy(p.original)
    p.previous.copy(p.original)
  })
}

function preSimulateCloth(presimulate = config.presimulate) {
  for (let i = 0; i < presimulate; i++) {
    simulate(0)
  }
}

function setupGUI() {
  const gui = new GUI()
  gui.close()
  const configFolder = gui.addFolder("Config")

  const physicsFolder = configFolder.addFolder("Physics").close()
  physicsFolder.add(config, "restDistance").name("Rest Distance").min(10).max(200).step(1).onChange((value) => {
    config.restDistance = value
    clothFunction = plane(
      config.restDistance * config.xSegs,
      config.restDistance * config.ySegs
    )
    cloth = new Cloth(config.xSegs, config.ySegs)
    clothGeometry = new THREE.PlaneGeometry(1, 1, config.xSegs, config.ySegs)
    clothMesh.geometry = clothGeometry
    fit()
  })
  physicsFolder.add(config, "perspective").name("Perspective").min(100).max(2000).step(1).onChange((value) => {
    config.perspective = value
    fit()
  })
  physicsFolder.add(config, "gravity").name("Gravity").min(0).max(2000).step(1).onChange((value) => {
    config.gravity = value
    gravity = new THREE.Vector3(0, -config.gravity, 0).multiplyScalar(
      config.mass
    )
  })
  physicsFolder.add(config, "dampening").name("Dampening").min(0).max(1).step(0.01).onChange((value) => {
    config.dampening = value
    config.drag = 1 - config.dampening
  })
  physicsFolder.add(config, "mass").name("Mass").min(0.01).max(1).step(0.01).onChange((value) => {
    config.mass = value
    gravity = new THREE.Vector3(0, -config.gravity, 0).multiplyScalar(
      config.mass
    )
  })
  physicsFolder.add(config, "timestep").name("Timestep").min(0.001).max(0.1).step(0.001).onChange((value) => {
    config.timestep = value
    timestep_sequence = Math.pow(config.timestep, 2)
  })

  const windFolder = configFolder.addFolder("Wind").close()
  windFolder.add(config, "windStrengthFactor").name("Wind Strength Factor").min(0).max(100).step(1)
  windFolder.add(config, "windStrengthMultiplier").name("Wind Strength Multiplier").min(0).max(100).step(1)
  windFolder.add(config, "windStrengthBase").name("Wind Strength Base").min(0).max(50).step(1)
  windFolder.add(config, "windForceXFactor").name("Wind Force X Factor").min(1).max(50).step(1)
  windFolder.add(config, "windForceYFactor").name("Wind Force Y Factor").min(1).max(50).step(1)
  windFolder.add(config, "windForceZFactor").name("Wind Force Z Factor").min(1).max(100).step(1)

  configFolder.open()

  const pinsFolder = gui.addFolder("Pins").close()
  pinsFolder.add(params, "slider").name("Pins").min(0).max(config.xSegs).step(1).onChange((value) => {
    pins = Array.from({ length: value + 1 }, (_, i) => i)
  })
  pinsFolder.add(params, "semiSlider").name("Mid Pins").min(0).max(config.xSegs / 2).step(1).onChange((value) => {
    const center = Math.floor(config.xSegs / 2)
    pins = Array.from({ length: config.xSegs + 1 }, (_, i) => i).filter(
      (num) => num < center - value || num > center + value
    )
  })
  pinsFolder.add(params, "p1").name("Start & End Connected")
  pinsFolder.add(params, "p2").name("None Connected")
  pinsFolder.add(params, "p3").name("All Connected").onChange((value) => {
    preSimulateCloth(150)
  })

  const mouseFolder = gui.addFolder("Mouse").close()
  mouseFolder.add(config, "mouseOffset").name("Mouse Offset").min(0).max(100).step(1)
}

function togglePins() {
  pins = [0, config.xSegs]
}

function togglePins2() {
  pins = []
}

function togglePins3() {
  pins = Array.from({ length: config.xSegs + 1 }, (_, i) => i)
}

var camera, scene, renderer
var clothGeometry, clothMesh


var loader = new THREE.TextureLoader()
var clothTexture = loader.load(require("./textures/kodr.png"), init)
clothTexture.colorSpace = THREE.SRGBColorSpace
clothTexture.flipY = false
clothTexture.anisotropy = 8

const raycaster = new THREE.Raycaster()
const pointer = new THREE.Vector2()

document.addEventListener("mousemove", onPointerMove)
function onPointerMove(event) {
  pointer.x = (event.clientX / window.innerWidth) * 2 - 1
  pointer.y = (event.clientY / window.innerHeight)


  raycaster.setFromCamera(pointer, camera)
  const intersects = raycaster.intersectObjects([clothMesh])

  if (intersects.length > 0) {
    const intersect = intersects[0]
    const uv = intersect.uv
    const x = Math.floor(uv.x * config.xSegs)
    const y = Math.floor(uv.y * config.ySegs)
    const particle = cloth.particles[y * (config.xSegs + 1) + x]

    const force = intersect.face.normal.clone().multiplyScalar(config.mouseOffset * 10)
    particle.addForce(force)
    particle.previous.copy(particle.position)
  }
}

function init() {
  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 1, 10000)

  scene.add(new THREE.AmbientLight(0xffffff, 1.3))

  // low grazing key light so the folds read as shading
  var light = new THREE.DirectionalLight(0xffffff, 3.2)
  light.position.set(-400, 500, 160)
  scene.add(light)

  var pointLight1 = new THREE.PointLight(0xffffff, 1, 1000)
  pointLight1.position.set(0, 200, 200)
  scene.add(pointLight1)

  var pointLight2 = new THREE.PointLight(0xffffff, 0.5, 1000)
  pointLight2.position.set(200, 100, 200)
  scene.add(pointLight2)

  var pointLight3 = new THREE.PointLight(0xffffff, 0.5, 1000)
  pointLight3.position.set(-200, 100, 200)
  scene.add(pointLight3)

  var weave = loader.load(require("./textures/normal.png"))
  weave.wrapS = weave.wrapT = THREE.RepeatWrapping
  weave.repeat.set(10, 6)
  var clothMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 0,
    roughness: 0.62,
    sheen: 1,
    sheenColor: new THREE.Color(0xffffff),
    sheenRoughness: 0.45,
    map: clothTexture,
    normalMap: weave,
    normalScale: new THREE.Vector2(0.25, 0.25),
    side: THREE.DoubleSide,
    dithering: true,
    alphaTest: 0.5,
    emissive: 0x000000,
  })

  clothGeometry = new THREE.PlaneGeometry(1, 1, config.xSegs, config.ySegs)
  clothMesh = new THREE.Mesh(clothGeometry, clothMaterial)
  clothMesh.frustumCulled = false

  scene.add(clothMesh)


  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setClearColor(0x0b0b0b, 1)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.setPixelRatio(window.devicePixelRatio)
  renderer.setSize(window.innerWidth, window.innerHeight)

  document.body.appendChild(renderer.domElement)

  window.addEventListener("resize", fit, false)

  setupGUI()
  preSimulateCloth()
  animate(0)
  fit()
}

function fit() {
  const width = window.innerWidth
  const height = window.innerHeight
  renderer.setSize(width, height)
  camera.aspect = width / height
  camera.fov = (180 * (2 * Math.atan(height / 2 / config.perspective))) / Math.PI
  camera.position.set(0, 0, config.perspective)
  camera.updateProjectionMatrix()

  const aspectRatio = window.innerWidth / window.innerHeight;
  

  clothMesh.material.map.repeat.set(1, 1); 
  clothMesh.material.map.offset.set(0, 0);
  clothMesh.material.map.center.set(0.5, 0.5);
  clothMesh.material.map.rotation = 0;
  clothMesh.material.map.needsUpdate = true; 
  clothMesh.material.map.needsUpdate = true
  // leave a margin so the waving edges stay in view
  const k = 0.78
  const sy = k * height / (config.ySegs * config.restDistance)
  clothMesh.scale.set(k * width / (config.xSegs * config.restDistance), sy, sy) // z too, so wind swing stays in front of the camera
  clothMesh.position.y = -0.83 * height
}

function animate(now) {
  requestAnimationFrame(animate)
  simulate(now)
  render()
}

function render() {
  raycaster.setFromCamera(pointer, camera)

  var p = cloth.particles
  for (var i = 0, il = p.length; i < il; i++) {
    var v = p[i].position
    clothGeometry.attributes.position.setXYZ(i, v.x, v.y, v.z)
  }
  clothGeometry.attributes.position.needsUpdate = true
  clothGeometry.computeVertexNormals()
  clothGeometry.computeBoundingBox() // Update bounding box
  clothGeometry.computeBoundingSphere() // Update bounding sphere

  renderer.render(scene, camera)
}


