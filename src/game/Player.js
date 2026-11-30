import * as THREE from 'three';
import { WORLD } from './World.js';

export const Mode = {
  ROLL: 'Rolling',
  SAIL: 'Sailing',
  FLIGHT: 'Flight Mode',
  HOVER: 'Hoverbike',
};

export class Player {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.mode = Mode.ROLL;

    this.position = new THREE.Vector3(12, 8, 28);
    this.velocity = new THREE.Vector3();
    // Opposite of previous sunset-facing yaw
    this.yaw = -0.95 + Math.PI;
    this.pitch = 0.12;
    this.onGround = false;
    this.onWater = false;

    this.mesh = this._buildAndroid();
    scene.add(this.mesh);

    this._camPos = new THREE.Vector3();
    this._lookAt = new THREE.Vector3();
    this._forward = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._tmp = new THREE.Vector3();
    this._wheelSpin = 0;

    this.snapToGround();
  }

  _buildAndroid() {
    const g = new THREE.Group();

    const metal = new THREE.MeshStandardMaterial({
      color: '#d8dee6',
      metalness: 0.75,
      roughness: 0.28,
    });
    const darkMetal = new THREE.MeshStandardMaterial({
      color: '#3a4450',
      metalness: 0.7,
      roughness: 0.35,
    });
    const accent = new THREE.MeshStandardMaterial({
      color: '#2ec4b6',
      metalness: 0.55,
      roughness: 0.3,
      emissive: '#0a5a52',
      emissiveIntensity: 0.35,
    });
    const glow = new THREE.MeshStandardMaterial({
      color: '#7ef9ff',
      emissive: '#3de8ff',
      emissiveIntensity: 1.2,
      metalness: 0.2,
      roughness: 0.25,
    });
    const rubber = new THREE.MeshStandardMaterial({
      color: '#1a1e24',
      roughness: 0.9,
      metalness: 0.1,
    });

    // Wheel base / chassis
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.16, 0.85), darkMetal);
    chassis.position.y = 0.22;
    chassis.castShadow = true;
    g.add(chassis);

    const underGlow = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.34, 0.05, 16),
      new THREE.MeshStandardMaterial({
        color: '#2ec4b6',
        emissive: '#1ad4c8',
        emissiveIntensity: 0.9,
        transparent: true,
        opacity: 0.85,
      })
    );
    underGlow.position.y = 0.1;
    underGlow.visible = false;
    g.add(underGlow);
    this._sailGlow = underGlow;

    // Tiny wheels
    const wheelGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.08, 14);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheels = [];
    const wheelSpots = [
      [-0.34, 0.11, 0.28],
      [0.34, 0.11, 0.28],
      [-0.34, 0.11, -0.28],
      [0.34, 0.11, -0.28],
    ];
    for (const [x, y, z] of wheelSpots) {
      const wheel = new THREE.Mesh(wheelGeo, rubber);
      wheel.position.set(x, y, z);
      wheel.castShadow = true;
      // hub cap
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.09, 10), accent);
      hub.rotation.z = Math.PI / 2;
      wheel.add(hub);
      g.add(wheel);
      wheels.push(wheel);
    }
    this._wheels = wheels;

    // Hip joint / turntable
    const hip = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.12, 16), metal);
    hip.position.y = 0.38;
    g.add(hip);

    // Torso
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.7, 0.4), metal);
    torso.position.y = 0.82;
    torso.castShadow = true;
    g.add(torso);

    // Chest screen
    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.06), glow);
    chest.position.set(0, 0.86, 0.22);
    g.add(chest);

    // Accent shoulders
    const shoulderGeo = new THREE.SphereGeometry(0.12, 12, 10);
    const lShoulder = new THREE.Mesh(shoulderGeo, accent);
    lShoulder.position.set(-0.36, 1.08, 0);
    g.add(lShoulder);
    const rShoulder = new THREE.Mesh(shoulderGeo, accent);
    rShoulder.position.set(0.36, 1.08, 0);
    g.add(rShoulder);

    // Arms
    const armGeo = new THREE.CapsuleGeometry(0.07, 0.32, 4, 8);
    const leftArm = new THREE.Mesh(armGeo, metal);
    leftArm.position.set(-0.42, 0.78, 0);
    leftArm.castShadow = true;
    g.add(leftArm);
    const rightArm = new THREE.Mesh(armGeo, metal);
    rightArm.position.set(0.42, 0.78, 0);
    rightArm.castShadow = true;
    g.add(rightArm);

    // Hands / claws
    const handGeo = new THREE.BoxGeometry(0.12, 0.1, 0.12);
    const lHand = new THREE.Mesh(handGeo, darkMetal);
    lHand.position.set(-0.42, 0.52, 0);
    g.add(lHand);
    const rHand = new THREE.Mesh(handGeo, darkMetal);
    rHand.position.set(0.42, 0.52, 0);
    g.add(rHand);

    // Neck
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.12, 12), darkMetal);
    neck.position.y = 1.24;
    g.add(neck);

    // Head dome
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 18, 14), metal);
    head.position.y = 1.48;
    head.castShadow = true;
    g.add(head);

    // Visor
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.08), glow);
    visor.position.set(0, 1.5, 0.2);
    g.add(visor);

    // Antenna
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.28, 6), darkMetal);
    antenna.position.y = 1.82;
    g.add(antenna);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), glow);
    tip.position.y = 1.98;
    g.add(tip);

    // Side vents
    const ventMat = new THREE.MeshStandardMaterial({ color: '#5a6570', metalness: 0.6, roughness: 0.4 });
    for (const sx of [-1, 1]) {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.22, 0.18), ventMat);
      vent.position.set(sx * 0.31, 0.82, 0);
      g.add(vent);
    }

    this._arms = { leftArm, rightArm };
    this._antennaTip = tip;
    return g;
  }

  snapToGround() {
    const gh = this.world.getGroundHeight(this.position.x, this.position.z);
    this.position.y = Math.max(gh, WORLD.waterLevel);
  }

  getModeLabel() {
    return this.mode;
  }

  update(dt, input, camera) {
    const { dx, dy } = input.consumeMouseDelta();
    this.yaw -= dx * 0.0022;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.0022, -0.2, 0.65);

    if (input.consumePress('KeyF')) {
      if (this.mode === Mode.FLIGHT) {
        this.mode = Mode.ROLL;
        this.velocity.y = 0;
      } else if (this.mode === Mode.ROLL || this.mode === Mode.SAIL || this.mode === Mode.HOVER) {
        if (this.mode === Mode.HOVER) {
          this.world.hoverbike.visible = true;
          this.world.hoverbike.position.copy(this.world.hoverPad);
          this.world.hoverbike.position.y += 0.6;
        }
        this.mode = Mode.FLIGHT;
      }
    }

    if (input.consumePress('KeyE')) {
      this._tryMount();
    }

    this._forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this._right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    switch (this.mode) {
      case Mode.ROLL:
      case Mode.SAIL:
        this._updateGroundOrSail(dt, input);
        break;
      case Mode.FLIGHT:
        this._updateFlight(dt, input);
        break;
      case Mode.HOVER:
        this._updateHover(dt, input);
        break;
    }

    this.mesh.position.copy(this.position);
    // Model is authored facing +Z; movement forward is -Z at yaw 0, so flip
    this.mesh.rotation.y = this.yaw + Math.PI;
    this.mesh.rotation.z = this._lean || 0;
    this.mesh.visible = this.mode !== Mode.HOVER;
    this._animateAndroid(dt);

    if (this.mode === Mode.HOVER) {
      this.world.hoverbike.position.copy(this.position);
      this.world.hoverbike.position.y -= 0.15;
      this.world.hoverbike.rotation.y = this.yaw;
      this.world.hoverbike.visible = true;
    }

    this._updateCamera(camera, dt, false);
  }

  _animateAndroid(dt) {
    const speed = Math.hypot(this.velocity.x, this.velocity.z);
    const moving = speed > 0.4;
    this._wheelSpin += moving ? speed * dt * 2.8 : 0;

    if (this._wheels) {
      for (const w of this._wheels) {
        w.rotation.x = this._wheelSpin;
        // Lift wheels slightly while sailing so the chassis skims
        w.position.y = this.mode === Mode.SAIL ? 0.04 : 0.11;
        w.visible = this.mode !== Mode.FLIGHT;
      }
    }

    if (this._sailGlow) {
      this._sailGlow.visible = this.mode === Mode.SAIL;
      if (this.mode === Mode.SAIL) {
        this._sailGlow.rotation.y += dt * 2;
        this._sailGlow.material.emissiveIntensity = 0.7 + Math.sin(performance.now() * 0.008) * 0.35;
      }
    }

    if (this._arms) {
      const sway = moving ? Math.sin(this._wheelSpin * 0.5) * 0.15 : 0;
      this._arms.leftArm.rotation.x = sway;
      this._arms.rightArm.rotation.x = -sway;
    }

    if (this._antennaTip) {
      this._antennaTip.material.emissiveIntensity = 0.9 + Math.sin(performance.now() * 0.006) * 0.4;
    }
  }

  snapCamera(camera) {
    this._updateCamera(camera, 1, true);
  }

  _tryMount() {
    if (this.mode === Mode.HOVER) {
      this.mode = Mode.ROLL;
      this.world.hoverbike.visible = true;
      this.world.hoverbike.position.copy(this.world.hoverPad);
      this.world.hoverbike.position.y += 0.6;
      return;
    }

    if (this.mode !== Mode.ROLL && this.mode !== Mode.SAIL && this.mode !== Mode.FLIGHT) return;

    const toHover = this.position.distanceTo(this.world.hoverPad);
    if (toHover < 4.5) {
      this.mode = Mode.HOVER;
      this.world.hoverbike.visible = true;
      this.position.copy(this.world.hoverPad);
      this.position.y += 1.1;
      this.velocity.set(0, 0, 0);
    }
  }

  _moveWish(input) {
    let mx = 0;
    let mz = 0;
    if (input.isDown('KeyW') || input.isDown('ArrowUp')) mz -= 1;
    if (input.isDown('KeyS') || input.isDown('ArrowDown')) mz += 1;
    if (input.isDown('KeyA') || input.isDown('ArrowLeft')) mx -= 1;
    if (input.isDown('KeyD') || input.isDown('ArrowRight')) mx += 1;
    this._tmp.set(0, 0, 0);
    if (mx !== 0 || mz !== 0) {
      this._tmp
        .copy(this._forward)
        .multiplyScalar(-mz)
        .addScaledVector(this._right, mx)
        .normalize();
    }
    return this._tmp;
  }

  _updateGroundOrSail(dt, input) {
    const gh = this.world.getGroundHeight(this.position.x, this.position.z);
    const deepWater = gh < WORLD.waterLevel - 0.15;
    this.onWater = deepWater;

    if (deepWater) {
      this.mode = Mode.SAIL;
    } else if (this.mode === Mode.SAIL) {
      this.mode = Mode.ROLL;
    }

    const boost = input.isDown('ShiftLeft') || input.isDown('ShiftRight');
    const speed = this.mode === Mode.SAIL ? (boost ? 24 : 15) : boost ? 12 : 9;

    const wish = this._moveWish(input);
    this.velocity.x = wish.x * speed;
    this.velocity.z = wish.z * speed;

    if (!deepWater && this.onGround && input.isDown('Space')) {
      this.velocity.y = 8.5;
      this.onGround = false;
    }

    if (deepWater) {
      this.velocity.y = 0;
      this.position.addScaledVector(this.velocity, dt);
      // Skim the surface with a light bob
      this.position.y = WORLD.waterLevel + 0.05 + Math.sin(performance.now() * 0.007) * 0.04;
      this.onGround = false;
      this._lean = THREE.MathUtils.lerp(this._lean || 0, -wish.x * 0.12, 1 - Math.pow(0.001, dt));
    } else {
      this.velocity.y -= 22 * dt;
      this.position.addScaledVector(this.velocity, dt);
      this._lean = THREE.MathUtils.lerp(this._lean || 0, 0, 1 - Math.pow(0.001, dt));

      if (this.position.y <= gh) {
        this.position.y = gh;
        this.velocity.y = 0;
        this.onGround = true;
      } else {
        this.onGround = false;
      }
    }

    this._clampMap();
  }

  _updateFlight(dt, input) {
    const speed = input.isDown('ShiftLeft') || input.isDown('ShiftRight') ? 28 : 18;
    const wish = this._moveWish(input);

    const flyDir = new THREE.Vector3(
      -Math.sin(this.yaw) * Math.cos(this.pitch * 0.6),
      Math.sin(-this.pitch * 0.5),
      -Math.cos(this.yaw) * Math.cos(this.pitch * 0.6)
    ).normalize();

    if (wish.lengthSq() > 0) {
      this.velocity.copy(wish).multiplyScalar(speed);
      this.velocity.y += flyDir.y * speed * 0.35;
    } else {
      this.velocity.x *= 0.9;
      this.velocity.z *= 0.9;
      this.velocity.y *= 0.9;
    }

    if (input.isDown('Space')) this.velocity.y = speed * 0.7;
    if (input.isDown('ControlLeft') || input.isDown('KeyC')) this.velocity.y = -speed * 0.7;

    this.position.addScaledVector(this.velocity, dt);

    const gh = this.world.getGroundHeight(this.position.x, this.position.z);
    const floor = Math.max(gh, WORLD.waterLevel) + 0.2;
    if (this.position.y < floor) {
      this.position.y = floor;
      this.velocity.y = Math.max(0, this.velocity.y);
    }
    this.position.y = Math.min(this.position.y, 120);
    this._clampMap();
  }

  _updateHover(dt, input) {
    const boost = input.isDown('ShiftLeft') || input.isDown('ShiftRight');
    const speed = boost ? 26 : 16;
    const wish = this._moveWish(input);
    this.velocity.x = wish.x * speed;
    this.velocity.z = wish.z * speed;

    this.position.addScaledVector(this.velocity, dt);

    const gh = this.world.getGroundHeight(this.position.x, this.position.z);
    const targetY = Math.max(gh + 0.9, WORLD.waterLevel + 1.1);
    this.position.y = THREE.MathUtils.lerp(this.position.y, targetY, 1 - Math.pow(0.001, dt));

    if (gh < -1.5) {
      this.position.x *= 0.998;
      this.position.z *= 0.998;
    }
    this._clampMap();
  }

  _clampMap() {
    const lim = 480;
    this.position.x = THREE.MathUtils.clamp(this.position.x, -lim, lim);
    this.position.z = THREE.MathUtils.clamp(this.position.z, -lim, lim);
  }

  _updateCamera(camera, dt, instant = false) {
    const dist = this.mode === Mode.FLIGHT ? 9 : this.mode === Mode.HOVER ? 8 : this.mode === Mode.SAIL ? 7.2 : 6.2;
    const height = this.mode === Mode.FLIGHT ? 2.8 : 2.2;

    const ox = Math.sin(this.yaw) * dist * Math.cos(this.pitch);
    const oy = height + Math.sin(this.pitch) * dist;
    const oz = Math.cos(this.yaw) * dist * Math.cos(this.pitch);

    this._camPos.set(this.position.x + ox, this.position.y + oy, this.position.z + oz);

    const camGround = this.world.getGroundHeight(this._camPos.x, this._camPos.z) + 1.2;
    this._camPos.y = Math.max(this._camPos.y, camGround, WORLD.waterLevel + 1.5);

    if (instant || dt >= 1) {
      camera.position.copy(this._camPos);
    } else {
      camera.position.lerp(this._camPos, 1 - Math.pow(0.0008, dt));
    }
    this._lookAt.set(this.position.x, this.position.y + 1.25, this.position.z);
    camera.lookAt(this._lookAt);
  }
}
