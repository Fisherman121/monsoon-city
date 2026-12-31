// Keyboard + mouse, touch (thumbstick, swipe to look, buttons) and gamepad,
// all folded into one small state object the game reads each frame.

export class Input {
  constructor(canvas, touchRoot) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set(); // keys/actions pressed this frame
    this.move = { x: 0, y: 0 }; // -1..1, y forward
    this.look = { dx: 0, dy: 0 }; // accumulated look delta in pixels
    this.touch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    this.locked = false;
    this.lastLookTime = 0;
    this.typing = false;
    this.stick = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
    this.lookTouch = { id: null, x: 0, y: 0 };
    this.held = new Set(); // touch buttons held
    this.gp = null;

    window.addEventListener('keydown', (e) => {
      if (this.typing) return;
      if (e.repeat) return;
      const k = e.code;
      this.keys.add(k);
      this.pressed.add(k);
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(k)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('mousedown', (e) => {
      if (this.touch && e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents) return;
      if (!this.locked && this.wantLock && !this.typing) {
        canvas.requestPointerLock?.();
      } else if (this.locked && e.button === 0) this.pressed.add('attack');
      this.mouseDown = true;
      this.pressed.add('Mouse' + e.button);
    });
    window.addEventListener('mouseup', () => (this.mouseDown = false));
    window.addEventListener('mousemove', (e) => {
      if (this.locked || (this.mouseDown && !this.touch)) {
        this.look.dx += e.movementX;
        this.look.dy += e.movementY;
        this.lastLookTime = performance.now();
      }
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
    });
    canvas.addEventListener('wheel', (e) => {
      this.zoom = (this.zoom || 0) + Math.sign(e.deltaY);
    }, { passive: true });

    if (touchRoot) this.setupTouch(touchRoot);
    window.addEventListener('gamepadconnected', (e) => (this.gp = e.gamepad.index));
  }

  setupTouch(root) {
    const stickEl = root.querySelector('#stick');
    const knob = root.querySelector('#stick-knob');
    const lookZone = root.querySelector('#look-zone');
    const R = 56;
    const start = (e) => {
      for (const t of e.changedTouches) {
        if (this.stick.id === null) {
          this.stick.id = t.identifier;
          this.stick.ox = t.clientX;
          this.stick.oy = t.clientY;
          stickEl.style.left = t.clientX - 70 + 'px';
          stickEl.style.top = t.clientY - 70 + 'px';
          stickEl.classList.add('active');
        }
      }
      e.preventDefault();
    };
    const moveH = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.stick.id) {
          let dx = t.clientX - this.stick.ox;
          let dy = t.clientY - this.stick.oy;
          const l = Math.hypot(dx, dy);
          if (l > R) {
            dx = (dx / l) * R;
            dy = (dy / l) * R;
          }
          this.stick.x = dx / R;
          this.stick.y = -dy / R;
          knob.style.transform = `translate(${dx}px, ${dy}px)`;
        }
      }
      e.preventDefault();
    };
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.stick.id) {
          this.stick.id = null;
          this.stick.x = this.stick.y = 0;
          knob.style.transform = '';
          stickEl.classList.remove('active');
        }
      }
    };
    const stickZone = root.querySelector('#stick-zone');
    stickZone.addEventListener('touchstart', start, { passive: false });
    stickZone.addEventListener('touchmove', moveH, { passive: false });
    stickZone.addEventListener('touchend', end);
    stickZone.addEventListener('touchcancel', end);

    lookZone.addEventListener('touchstart', (e) => {
      for (const t of e.changedTouches) {
        if (this.lookTouch.id === null) {
          this.lookTouch = { id: t.identifier, x: t.clientX, y: t.clientY };
        }
      }
      e.preventDefault();
    }, { passive: false });
    lookZone.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.lookTouch.id) {
          this.look.dx += (t.clientX - this.lookTouch.x) * 1.6;
          this.look.dy += (t.clientY - this.lookTouch.y) * 1.6;
          this.lookTouch.x = t.clientX;
          this.lookTouch.y = t.clientY;
          this.lastLookTime = performance.now();
        }
      }
      e.preventDefault();
    }, { passive: false });
    const lookEnd = (e) => {
      for (const t of e.changedTouches) if (t.identifier === this.lookTouch.id) this.lookTouch.id = null;
    };
    lookZone.addEventListener('touchend', lookEnd);
    lookZone.addEventListener('touchcancel', lookEnd);

    for (const btn of root.querySelectorAll('[data-act]')) {
      const act = btn.dataset.act;
      btn.addEventListener('touchstart', (e) => {
        if (act === 'sprint' && this.sprintToggles) {
          // on foot, Run is a switch: tap once to run, tap again to walk
          this.runOn = !this.runOn;
          btn.classList.toggle('on', this.runOn);
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        this.held.add(act);
        this.pressed.add(act);
        btn.classList.add('down');
        e.preventDefault();
        e.stopPropagation();
      }, { passive: false });
      const up = (e) => {
        this.held.delete(act);
        btn.classList.remove('down');
        e.preventDefault();
      };
      btn.addEventListener('touchend', up, { passive: false });
      btn.addEventListener('touchcancel', up, { passive: false });
      // let mouse clicks work too (for testing on a laptop with touch UI)
      btn.addEventListener('mousedown', (e) => {
        if (act === 'sprint' && this.sprintToggles) {
          this.runOn = !this.runOn;
          btn.classList.toggle('on', this.runOn);
          e.stopPropagation();
          return;
        }
        this.held.add(act);
        this.pressed.add(act);
        e.stopPropagation();
      });
      btn.addEventListener('mouseup', () => this.held.delete(act));
    }
  }

  // Map raw state into game actions for this frame.
  poll() {
    const k = this.keys;
    let x = 0, y = 0;
    if (!this.typing) {
      if (k.has('KeyW') || k.has('ArrowUp')) y += 1;
      if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
      if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    }
    if (this.stick.id !== null) {
      x = this.stick.x;
      y = this.stick.y;
    }
    let gpBtn = {};
    if (this.gp !== null) {
      const g = navigator.getGamepads?.()[this.gp];
      if (g) {
        const dz = (v) => (Math.abs(v) < 0.15 ? 0 : v);
        if (dz(g.axes[0]) || dz(g.axes[1])) {
          x = dz(g.axes[0]);
          y = -dz(g.axes[1]);
        }
        this.look.dx += dz(g.axes[2] || 0) * 14;
        this.look.dy += dz(g.axes[3] || 0) * 10;
        if (dz(g.axes[2] || 0) || dz(g.axes[3] || 0)) this.lastLookTime = performance.now();
        const b = (i) => g.buttons[i] && g.buttons[i].pressed;
        gpBtn = { jump: b(0), enter: b(3), sprint: b(1) || b(10), gas: g.buttons[7]?.value || 0, brake: g.buttons[6]?.value || 0, horn: b(11), map: b(8), phone: b(9) };
        const prev = this.prevGp || {};
        for (const [n, v] of Object.entries(gpBtn)) if (v && !prev[n]) this.pressed.add('gp_' + n);
        this.prevGp = gpBtn;
      }
    }
    this.move.x = x;
    this.move.y = y;
    const h = this.held;
    const t = this.typing;
    this.sprint = !t && (k.has('ShiftLeft') || k.has('ShiftRight') || h.has('sprint') || (this.sprintToggles && this.runOn) || !!gpBtn.sprint || (this.stick.id !== null && Math.hypot(this.stick.x, this.stick.y) > 0.92));
    this.jumpHeld = !t && (k.has('Space') || h.has('jump') || !!gpBtn.jump);
    this.gas = gpBtn.gas || 0;
    this.brake = gpBtn.brake || 0;
    const p = this.pressed;
    this.act = {
      jump: !t && (p.has('Space') || p.has('jump') || p.has('gp_jump')),
      enter: !t && (p.has('KeyE') || p.has('KeyF') || p.has('enter') || p.has('gp_enter')),
      horn: !t && (p.has('KeyH') || p.has('KeyQ') || p.has('horn') || p.has('gp_horn')),
      map: !t && (p.has('KeyM') || p.has('map') || p.has('gp_map')),
      phone: !t && (p.has('KeyP') || p.has('Tab') || p.has('phone') || p.has('gp_phone')),
      chat: !t && (p.has('KeyT') || p.has('Enter') || p.has('chat')),
      cam: !t && (p.has('KeyC') || p.has('cam')),
      reset: !t && (p.has('KeyR') || p.has('reset')),
      job: !t && (p.has('KeyJ') || p.has('job')),
      emote: !t && (p.has('KeyG') || p.has('emote')),
      attack: !t && (p.has('KeyX') || p.has('attack')),
      pick: t ? null : p.has('Digit1') ? 'wave' : p.has('Digit2') ? 'namaste' : p.has('Digit3') ? 'dance' : p.has('Digit4') ? 'sitg' : null,
      escape: p.has('Escape'),
    };
    p.clear();
    const look = { dx: this.look.dx, dy: this.look.dy };
    this.look.dx = this.look.dy = 0;
    const zoom = this.zoom || 0;
    this.zoom = 0;
    return { look, zoom };
  }
}
