// Badges: little milestones that pay out once. Checked every couple of
// seconds from what the save already records.
import { saveGame } from './save.js';

const maxJump = (s) => Math.max(0, ...Object.values(s.jumps || {}));

export const BADGES = [
  { id: 'deliver1', name: 'First drop', desc: 'Finish a delivery', test: (s) => s.stats.deliveries >= 1 },
  { id: 'deliver10', name: 'Courier', desc: 'Finish 10 deliveries', test: (s) => s.stats.deliveries >= 10 },
  { id: 'fare1', name: 'Meter down', desc: 'Drop off a fare', test: (s) => s.stats.fares >= 1 },
  { id: 'fare15', name: 'Auto ace', desc: 'Drop off 15 fares', test: (s) => s.stats.fares >= 15 },
  { id: 'race1', name: 'Street racer', desc: 'Finish a street race', test: (s) => s.stats.races >= 1 },
  { id: 'roof1', name: 'Rooftop runner', desc: 'Finish a rooftop run', test: (s) => s.stats.runs >= 1 },
  { id: 'train5', name: 'Daily commuter', desc: 'Ride the train 5 times', test: (s) => s.stats.trainRides >= 5 },
  { id: 'shell10', name: 'Shell seeker', desc: 'Find 10 golden shells', test: (s) => s.finds.length >= 10 },
  { id: 'shell50', name: 'Shell hoarder', desc: 'Find 50 golden shells', test: (s) => s.finds.length >= 50 },
  { id: 'views4', name: 'Lookout', desc: 'Reach 4 viewpoints', test: (s) => s.views.length >= 4 },
  { id: 'explore', name: 'Every corner', desc: 'Explore half the island', test: (s, g) => g.exploredCount() >= g.landChunks / 2 },
  { id: 'falls', name: 'Chasing waterfalls', desc: 'Find Dhundh Falls in the hills', test: (s) => !!s.fallsSeen },
  { id: 'jump40', name: 'Flight time', desc: 'Jump 40 m off a stunt ramp', test: (s) => maxJump(s) >= 40 },
  { id: 'story1', name: 'Good neighbour', desc: 'Finish a city story', test: (s) => !!(s.stories && s.stories.done.length >= 1) },
  { id: 'story4', name: 'Everyone knows you', desc: 'Finish four city stories', test: (s) => !!(s.stories && s.stories.done.length >= 4) },
  { id: 'story6', name: 'Talk of the town', desc: 'Finish all six city stories', test: (s) => !!(s.stories && s.stories.done.length >= 6) },
  { id: 'garage5', name: 'Full garage', desc: 'Own 5 vehicles', test: (s) => s.owned.length >= 5 },
  { id: 'rich', name: 'Lakhpati', desc: 'Have ₹1,00,000 at once', test: (s) => s.money >= 100000 },
  { id: 'friendly', name: 'Friendly face', desc: 'Greet 5 players back', test: (s) => (s.stats.greets || 0) >= 5 },
  { id: 'streak7', name: 'Regular visitor', desc: 'Visit 7 days in a row', test: (s) => !!(s.visit && s.visit.best >= 7) },
  { id: 'biz1', name: 'Seth ji', desc: 'Own a business', test: (s) => !!(s.biz && Object.keys(s.biz).length) },
  { id: 'foodie', name: 'Foodie', desc: 'Try 10 different street foods and shop specials', test: (s) => (s.tastes || []).length >= 10 },
  { id: 'getaway', name: 'Getaway', desc: 'Shake off a police jeep', test: (s) => (s.stats.escapes || 0) >= 1 },
  { id: 'kite5', name: 'Patang master', desc: 'Cut 5 kites from a rooftop', test: (s) => (s.stats.kitesCut || 0) >= 5 },
  { id: 'rounds10', name: 'Regular', desc: 'Play 10 live rounds', test: (s) => (s.stats.rounds || 0) >= 10 },
  { id: 'km50', name: 'Long haul', desc: 'Drive 50 km in total', test: (s) => s.stats.distance >= 50000 },
];

export class Badges {
  constructor(game) {
    this.game = game;
    game.save.badges = game.save.badges || [];
    this.t = 0;
  }

  update(dt) {
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 2;
    const g = this.game;
    const s = g.save;
    for (const b of BADGES) {
      if (s.badges.includes(b.id)) continue;
      let ok = false;
      try {
        ok = b.test(s, g);
      } catch {
        ok = false;
      }
      if (!ok) continue;
      s.badges.push(b.id);
      g.ui.toast(`Badge: ${b.name}!`, 'good', 4500);
      g.sound.play('win');
      g.activities.xp(100, 'Badge');
      g.addMoney(300, 'badge');
      saveGame(s);
      break; // one at a time
    }
  }
}
