// Photo mode: grab the frame just drawn, add a postcard strip with the
// place, time and your name, then share it or save it.
import { placeName } from '../../shared/world.js';
import { clockText } from '../../shared/weather.js';

export function capturePhoto(game) {
  const src = game.renderer.domElement;
  const scale = Math.min(1, 1600 / src.width);
  const w = Math.round(src.width * scale), h = Math.round(src.height * scale);
  const strip = Math.round(Math.max(54, h * 0.1));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h + strip;
  const g = c.getContext('2d');
  g.drawImage(src, 0, 0, w, h);
  // postcard strip: coal with a taxi checker edge
  g.fillStyle = '#12141c';
  g.fillRect(0, h, w, strip);
  const sq = Math.max(6, Math.round(strip / 8));
  for (let x = 0, i = 0; x < w; x += sq, i++) {
    g.fillStyle = i % 2 ? '#12141c' : '#ffc928';
    g.fillRect(x, h, sq, sq);
    g.fillStyle = i % 2 ? '#ffc928' : '#12141c';
    g.fillRect(x, h + sq, sq, sq);
  }
  const mid = h + sq * 2 + (strip - sq * 2) / 2;
  const big = Math.round((strip - sq * 2) * 0.5);
  g.textBaseline = 'middle';
  g.fillStyle = '#ffc928';
  g.font = `${big}px Bungee, Impact, sans-serif`;
  g.fillText('MONSOON CITY', Math.round(big * 0.6), mid);
  const f = game.focus;
  const right = `${placeName(f.x, f.z)} · ${clockText(game.now())} · ${game.save.name}`;
  g.fillStyle = '#f6efe1';
  g.font = `600 ${Math.round(big * 0.62)}px Inter, system-ui, sans-serif`;
  g.textAlign = 'right';
  g.fillText(right, w - Math.round(big * 0.6), mid);
  c.toBlob((blob) => blob && showPhoto(game, blob), 'image/jpeg', 0.9);
}

function showPhoto(game, blob) {
  const box = document.getElementById('photo');
  const img = document.getElementById('photo-img');
  if (img.dataset.url) URL.revokeObjectURL(img.dataset.url);
  const url = URL.createObjectURL(blob);
  img.src = url;
  img.dataset.url = url;
  box.classList.remove('hidden');
  game.releasePointer && game.releasePointer();
  game.sound.play('checkpoint');
  const file = new File([blob], `monsoon-city-${Date.now()}.jpg`, { type: 'image/jpeg' });
  const share = document.getElementById('photo-share');
  const canShare = navigator.canShare && navigator.canShare({ files: [file] });
  share.textContent = canShare ? 'Share' : 'Save';
  share.onclick = async () => {
    if (canShare) {
      try {
        await navigator.share({ files: [file], title: 'Monsoon City' });
      } catch {
        /* closed the share sheet */
      }
    } else {
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      a.click();
    }
  };
  document.getElementById('photo-close').onclick = () => box.classList.add('hidden');
}
