// The loop-line trains. Their positions come from the shared clock, so every
// player sees the same train at the same platform.
import * as THREE from 'three';
import { TRAIN, trainState, railPoint, STATIONS, groundHeight } from '../../shared/world.js';
import { makeTrainCar } from './models.js';

export class Trains {
  constructor(game) {
    this.game = game;
    this.trains = [];
    for (let i = 0; i < TRAIN.count; i++) {
      const cars = [];
      for (let c = 0; c < TRAIN.cars; c++) {
        const m = makeTrainCar(c === 0, c === TRAIN.cars - 1);
        m.visible = false;
        game.scene.add(m);
        cars.push({ mesh: m, x: 0, y: 0, z: 0, yaw: 0 });
      }
      this.trains.push({ index: i, cars, state: null });
    }
    game.trainDots = [];
  }

  update(t, dt) {
    const f = this.game.focus;
    const dots = [];
    for (const tr of this.trains) {
      const st = trainState(tr.index, t);
      tr.state = st;
      let near = false;
      for (let c = 0; c < tr.cars.length; c++) {
        const car = tr.cars[c];
        const s = st.s - c * (TRAIN.carLen + 0.6) - TRAIN.carLen / 2;
        const a = railPoint(s + 3), b = railPoint(s - 3);
        const p = railPoint(s);
        car.x = p.x;
        car.z = p.z;
        car.y = groundHeight(p.x, p.z) + 0.15;
        car.yaw = Math.atan2(a.x - b.x, a.z - b.z);
        const d = Math.hypot(p.x - f.x, p.z - f.z);
        if (d < 1100) near = true;
        car.mesh.position.set(car.x, car.y, car.z);
        car.mesh.rotation.y = car.yaw;
      }
      for (const car of tr.cars) car.mesh.visible = near;
      dots.push({ x: tr.cars[0].x, z: tr.cars[0].z });
      // knock people off the track
      if (!this.game.driving && !this.game.riding && Math.abs(st.v) > 1) {
        for (const car of tr.cars) {
          const w = this.game.walker.pos;
          const dx = w.x - car.x, dz = w.z - car.z;
          const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
          const along = dx * fx + dz * fz;
          const side = dx * fz - dz * fx;
          if (Math.abs(along) < TRAIN.carLen / 2 + 0.5 && Math.abs(side) < 2.1 && Math.abs(w.y - car.y) < 3) {
            const push = Math.sign(side) || 1;
            this.game.walker.vel.x = fz * push * 9 + fx * st.v * 0.5;
            this.game.walker.vel.z = -fx * push * 9 + fz * st.v * 0.5;
            this.game.walker.vel.y = 6;
            this.game.walker.stumble = 1;
            this.game.sound.play('crash', 0.6);
            this.game.ui.toast('Mind the train!', 'warn');
          }
        }
      }
    }
    this.game.trainDots = dots;
    if (this.rider) this.rider.tick(dt);
  }

  obstacles() {
    const out = [];
    for (const tr of this.trains) {
      if (!tr.cars[0].mesh.visible) continue;
      for (const car of tr.cars) {
        const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
        for (const k of [-6.5, 0, 6.5]) out.push({ x: car.x + fx * k, z: car.z + fz * k, y: car.y, r: 2.4, solid: true });
      }
    }
    return out;
  }

  // a train waiting at a platform close to the player?
  boardable(pos) {
    for (const tr of this.trains) {
      if (!tr.state || tr.state.station < 0 || tr.state.dwellLeft < 1.5) continue;
      for (const car of tr.cars) {
        if (Math.hypot(car.x - pos.x, car.z - pos.z) < 9 && Math.abs(car.y - pos.y) < 3) return tr;
      }
    }
    return null;
  }

  interaction(pos) {
    const tr = this.boardable(pos);
    if (!tr) return null;
    const next = STATIONS[(tr.state.station + 1) % STATIONS.length];
    return { label: `Board train to ${next.name}`, use: () => this.board(tr) };
  }

  board(tr) {
    const game = this.game;
    game.person.visible = false;
    game.shadow.visible = false;
    const self = this;
    const carIdx = 1;
    const rider = {
      vehicleLike: true,
      camDist: 16,
      yaw: 0,
      speed: 0,
      pos: { x: 0, y: 0, z: 0 },
      startStation: tr.state.station,
      tick() {},
      update(dt, inp) {
        const car = tr.cars[carIdx];
        this.pos.x = car.x;
        this.pos.y = car.y + 2;
        this.pos.z = car.z;
        this.yaw = car.yaw;
        this.speed = tr.state.v;
        game.focus = this.pos;
        game.playerFacing = car.yaw;
        const atStation = tr.state.station >= 0;
        if (atStation && tr.state.station !== this.startStation) {
          game.ui.prompt(`Get off at ${STATIONS[tr.state.station].name}`);
        } else if (!atStation) {
          // find next station by distance along the loop
          game.ui.prompt('');
          const next = self.nextStation(tr);
          game.ui.objective({ title: 'On the train', text: `Next stop: ${next.name}`, extra: 'Press E at a station to get off' });
        } else game.ui.prompt('');
        if (inp.act && inp.act.enter) {
          if (atStation && tr.state.dwellLeft > 0.5) this.leave();
          else game.ui.toast('Wait for the next station to get off.', '', 1800);
        }
      },
      leave() {
        const car = tr.cars[carIdx];
        const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
        // step out to the platform side
        const w = game.walker;
        w.pos.x = car.x + fz * 3.4;
        w.pos.z = car.z - fx * 3.4;
        w.pos.y = car.y + 1.2;
        w.vel = { x: 0, y: 0, z: 0 };
        game.focus = w.pos;
        game.person.visible = true;
        game.riding = null;
        self.rider = null;
        game.ui.objective(null);
        game.ui.prompt('');
        if (tr.state.station !== this.startStation) {
          game.save.stats.trainRides++;
          game.activities.onTrainRide();
        }
      },
    };
    game.riding = rider;
    this.rider = rider;
    game.sound.play('door');
    game.ui.toast('All aboard! Get off at any station with E.', 'good');
  }

  nextStation(tr) {
    let best = null, bd = Infinity;
    for (const st of STATIONS) {
      let d = st.s - tr.state.s;
      if (d < 0) d += 1e9;
      if (d < bd) {
        bd = d;
        best = st;
      }
    }
    if (!best || bd > 1e8) {
      for (const st of STATIONS) if (!best || st.s < best.s) best = st;
    }
    return best;
  }
}

export { THREE };
