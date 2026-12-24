// Small businesses you can buy with your earnings. Each one makes money by
// the hour, even while you're away, up to a full day's takings (8 hours),
// and you collect it from the phone.
import { el } from './ui.js';
import { saveGame } from './save.js';

export const BUSINESSES = [
  { id: 'chai', name: 'Chai tapri', price: 8000, rate: 600, desc: 'A corner tea stall. Steady trade from dawn till late.' },
  { id: 'vada', name: 'Vada pav cart', price: 18000, rate: 1200, desc: 'Fast food for the station crowd.' },
  { id: 'autos', name: 'Auto fleet', price: 45000, rate: 2600, desc: 'Three autos on daily rent to drivers.' },
  { id: 'kirana', name: 'Kirana store', price: 90000, rate: 4800, desc: 'The neighbourhood grocery. Everyone needs something.' },
  { id: 'cinema', name: 'Single-screen cinema', price: 200000, rate: 10000, desc: 'Three shows a day and a full house on Fridays.' },
];

const CAP_H = 8;

export class Business {
  constructor(game) {
    this.game = game;
    game.save.biz = game.save.biz || {};
  }

  owned() {
    return BUSINESSES.filter((b) => this.game.save.biz[b.id]);
  }

  // money waiting at one business
  pending(b, now = Date.now()) {
    const st = this.game.save.biz[b.id];
    if (!st) return 0;
    const h = Math.min(CAP_H, Math.max(0, (now - st.last) / 3600e3));
    return Math.floor(b.rate * h);
  }

  total() {
    return this.owned().reduce((a, b) => a + this.pending(b), 0);
  }

  // on coming back: tell them what's waiting
  greet() {
    const t = this.total();
    if (t >= 100) this.game.ui.toast(`Your businesses took ₹${t.toLocaleString('en-IN')} while you were away. Collect it from the phone, Garage tab.`, 'money', 6000);
  }

  collect() {
    const g = this.game;
    const now = Date.now();
    let sum = 0;
    for (const b of this.owned()) {
      sum += this.pending(b, now);
      g.save.biz[b.id].last = now;
    }
    if (sum > 0) {
      g.addMoney(sum, 'from your businesses');
      g.activities.xp(Math.min(200, Math.round(sum / 50)), 'Business');
    }
    saveGame(g.save, true);
    g.ui.refreshPhone();
  }

  buy(b) {
    const g = this.game;
    if (g.save.money < b.price || g.save.biz[b.id]) return;
    g.addMoney(-b.price);
    g.save.biz[b.id] = { last: Date.now(), since: Date.now() };
    saveGame(g.save, true);
    g.sound.play('cash');
    g.ui.toast(`You bought the ${b.name}. It makes ₹${b.rate.toLocaleString('en-IN')} an hour, even while you're away.`, 'good', 5000);
    g.activities.xp(100, 'New business');
    g.ui.refreshPhone();
  }

  page(body) {
    const g = this.game;
    const s = g.save;
    const card = el('div', { class: 'card' });
    const t = this.total();
    const head = el('div', { class: 'row' }, el('h3', {}, 'Businesses'));
    if (this.owned().length) head.append(el('button', { class: 'btn', disabled: t < 1, onclick: () => this.collect() }, t >= 1 ? `Collect ₹${t.toLocaleString('en-IN')}` : 'Nothing yet'));
    card.append(head, el('p', { class: 'small' }, `Each one earns by the hour, even when you're offline, and holds up to ${CAP_H} hours of takings until you collect.`));
    for (const b of BUSINESSES) {
      const own = !!s.biz[b.id];
      const row = el('div', { class: 'row', style: 'margin-top:8px' },
        el('span', {}, `${b.name} · ₹${b.rate.toLocaleString('en-IN')}/h`),
        own
          ? el('span', { class: 'small' }, `₹${this.pending(b).toLocaleString('en-IN')} waiting`)
          : el('button', { class: 'btn alt', disabled: s.money < b.price, onclick: () => this.buy(b) }, `Buy ₹${b.price.toLocaleString('en-IN')}`));
      card.append(row, el('p', { class: 'small', style: 'margin:2px 0 0' }, b.desc));
    }
    body.append(card);
  }
}
