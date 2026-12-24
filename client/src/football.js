// The shared football on Lal Maidan. The server owns the ball; we predict it
// locally so kicks feel instant, and simulate it ourselves when playing solo.
import * as THREE from 'three';
import { FIELD } from '../../shared/world.js';
import { BALL_R, newBall, stepBall, kickBall } from '../../shared/ball.js';
import { Builder } from './geom.js';

export class Football {
  constructor(game) {
    this.game = game;
    this.ball = newBall();
    this.score = [0, 0];
    this.cool = 0;
    this.lastServer = 0;
    // a low-poly ball in two colours
    const b = new Builder(false);
    b.blob(0, 0, 0, BALL_R, BALL_R, BALL_R, '#f4f1ea', 3, 0);
    const geo = b.build();
    const cols = geo.attributes.color;
    for (let i = 0; i < cols.count; i += 3) {
      if ((i / 3) % 3 === 0) for (let k = 0; k < 3; k++) cols.setXYZ(i + k, 0.96, 0.55, 0.2);
    }
    this.mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    this.mesh.visible = false;
    game.scene.add(this.mesh);
    game.net.on('goal', (m) => this.onGoal(m));
  }

  onServer(arr, score) {
    const [x, y, z, vx, vy, vz] = arr.map((v) => v / 100);
    const b = this.ball;
    // snap if far off, otherwise blend toward the server's ball
    const d = Math.hypot(x - b.x, y - b.y, z - b.z);
    const k = d > 6 ? 1 : 0.35;
    b.x += (x - b.x) * k;
    b.y += (y - b.y) * k;
    b.z += (z - b.z) * k;
    if (performance.now() > this.cool + 250) {
      b.vx = vx;
      b.vy = vy;
      b.vz = vz;
    }
    this.score = score || this.score;
    this.lastServer = performance.now();
  }

  onGoal(m) {
    const g = this.game;
    const team = m.team === 0 ? 'Teal' : 'Marigold';
    g.ui.center('GOAL!', 2000);
    g.ui.toast(`${m.by ? m.by + ' scores' : 'Goal'} for ${team}! Teal ${m.score[0]} : ${m.score[1]} Marigold`, 'good', 5000);
    g.sound.play('win');
    this.score = m.score;
  }

  update(dt) {
    const g = this.game;
    const f = g.focus;
    const near = Math.abs(f.x - FIELD.x) < 450 && Math.abs(f.z - FIELD.z) < 450;
    this.mesh.visible = near;
    if (!near) return;
    const online = g.net.connected && performance.now() - this.lastServer < 1500;
    const b = this.ball;
    const r = stepBall(b, dt);
    if (!online && r) {
      if (r === 'left' || r === 'right') {
        const team = r === 'left' ? 1 : 0;
        this.score[team]++;
        this.onGoal({ team, score: this.score, by: g.save.name });
        g.addMoney(100, 'goal');
        g.activities.bump('goal');
      }
      Object.assign(b, newBall());
    }
    // kick it: on foot or by driving into it
    this.cool -= dt;
    const me = g.driving ? g.driving.veh : null;
    const px = me ? me.pos.x : g.walker.pos.x;
    const py = me ? me.pos.y : g.walker.pos.y;
    const pz = me ? me.pos.z : g.walker.pos.z;
    const reach = me ? Math.max(1.2, me.spec.wid / 2 + 0.6) + BALL_R : 0.6 + BALL_R;
    const dx = b.x - px, dz = b.z - pz;
    const d = Math.hypot(dx, dz);
    if (d < reach && Math.abs(b.y - py - BALL_R) < 2 && this.cool <= 0 && !g.riding) {
      const nx = dx / (d || 1), nz = dz / (d || 1);
      let vx, vy, vz;
      if (me) {
        const sp = Math.max(4, Math.hypot(me.vx, me.vz));
        vx = me.vx * 1.15 + nx * sp * 0.6;
        vz = me.vz * 1.15 + nz * sp * 0.6;
        vy = 3 + sp * 0.25;
      } else {
        const w = g.walker;
        const sp = Math.hypot(w.vel.x, w.vel.z);
        const power = g.input.jumpHeld ? 1.6 : 1;
        vx = (nx * (sp + 7)) * power;
        vz = (nz * (sp + 7)) * power;
        vy = (3 + sp * 0.4) * power;
      }
      kickBall(b, vx, vy, vz);
      g.net.send({ t: 'kick', vx, vy, vz });
      g.sound.play('bump');
      this.cool = 0.35;
    }
    this.mesh.position.set(b.x, b.y, b.z);
    this.mesh.rotation.x += (b.vz * dt) / BALL_R;
    this.mesh.rotation.z -= (b.vx * dt) / BALL_R;
  }
}
