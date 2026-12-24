import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import * as W from '../shared/world.js';
const N = +process.argv[2] || 768; const out = process.argv[3] || '/tmp/map.png';
const x0 = +process.argv[4] || -W.HALF, z0 = +process.argv[5] || -W.HALF, span = +process.argv[6] || W.HALF*2;
const px = Buffer.alloc(N*N*3);
const col = { cbd:[150,165,180], old:[220,150,90], market:[230,120,80], res:[225,215,190], docks:[130,130,140], industrial:[150,135,120], village:[200,190,120], park:[90,170,80], hills:[110,150,90], beachfront:[235,215,160], sea:[40,90,140] };
const t0=Date.now();
for (let j=0;j<N;j++) for (let i=0;i<N;i++){
  const x = x0 + (i+0.5)*span/N, z = z0 + (j+0.5)*span/N;
  const h = W.terrainHeight(x,z);
  let c;
  if (h < 0) c=[30,80+Math.max(-60,h*6),130];
  else { const info = W.chunkInfo(W.chunkOf(x),W.chunkOf(z)); c = col[info.type]||[255,0,255]; if (h>8) c=c.map(v=>Math.min(255,v*(0.7+h/150)));
    const dc = x - W.coastX(z); if (dc<80) c=[230,210,150];
    const r = W.roadAt(x,z); if (r) c = r.kind==='rail'?[90,60,60]: r.kind==='walk'?[180,180,175]:[60,60,65];
  }
  px.set(c.map(v=>Math.max(0,Math.min(255,v|0))), (j*N+i)*3);
}
for (const s of W.STATIONS){ const i=Math.floor((s.x-x0)/span*N), j=Math.floor((s.z-z0)/span*N); for(let a=-3;a<=3;a++)for(let b=-3;b<=3;b++){const k=((j+b)*N+i+a)*3; if(k>=0&&k<px.length) px.set([255,255,0],k);} }
function png(w,h,rgb){const raw=Buffer.alloc((w*3+1)*h);for(let y=0;y<h;y++){raw[y*(w*3+1)]=0;rgb.copy(raw,y*(w*3+1)+1,y*w*3,(y+1)*w*3);}
const crc=(b)=>{let c,t=[];for(let n=0;n<256;n++){c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0;}let r=0xffffffff;for(const x of b)r=t[(r^x)&255]^(r>>>8);return (r^0xffffffff)>>>0;};
const chunk=(type,data)=>{const len=Buffer.alloc(4);len.writeUInt32BE(data.length);const td=Buffer.concat([Buffer.from(type),data]);const c=Buffer.alloc(4);c.writeUInt32BE(crc(td));return Buffer.concat([len,td,c]);};
const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(w,0);ihdr.writeUInt32BE(h,4);ihdr[8]=8;ihdr[9]=2;
return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);}
writeFileSync(out,png(N,N,px)); console.log('ms',Date.now()-t0, 'rail', W.RAIL_LENGTH|0, 'lap s', W.TRAIN_LAP|0, 'stations', W.STATIONS.length, W.SPAWN, W.LANDMARKS);
let nb=0,t1=Date.now(); for(let a=0;a<W.NCH;a++)for(let b=0;b<W.NCH;b++) nb+=W.genChunk(a,b).buildings.length; console.log('buildings',nb,'genms',Date.now()-t1);
