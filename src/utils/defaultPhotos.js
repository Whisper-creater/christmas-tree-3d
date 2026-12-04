import * as THREE from 'three';
import { createRNG } from './easing.js';

const CURATED_MEMORIES = [
  { title: '星夜松谷 · Starlit Valley', palette: ['#06131f', '#0d3b2e', '#ecc97e'], motif: 'pines' },
  { title: '炉火流金 · Hearthside Glow', palette: ['#180b08', '#5e1d16', '#f7cf86'], motif: 'hearth' },
  { title: '水晶雪球 · Crystal Snowglobe', palette: ['#071220', '#16384c', '#fae3ac'], motif: 'globe' },
  { title: '极光冬舞 · Emerald Aurora', palette: ['#040b14', '#126348', '#e8cb88'], motif: 'aurora' },
  { title: '午夜钟声 · Midnight Chime', palette: ['#090d1a', '#242e49', '#f3d48e'], motif: 'clock' },
  { title: '金色华尔兹 · Golden Waltz', palette: ['#120d08', '#3c2b14', '#ffe7ad'], motif: 'ribbons' },
  { title: '初雪信笺 · First Snowfall', palette: ['#08131a', '#1d443c', '#f5e6c8'], motif: 'constellation' },
  { title: '星穹祈愿 · Celestial Wish', palette: ['#05070f', '#0f3d2d', '#ffdca2'], motif: 'star' }
];

/**
 * Draws an archival museum Polaroid / Luxury Gallery card onto a high-DPI canvas
 * from either procedural winter art OR a user-uploaded HTMLImageElement / ImageBitmap.
 */
export function createGalleryCardTexture({ image = null, title = '冬日珍藏 · Winter Memory', seed = 1, preset = null }) {
  const width = 640;
  const height = 800;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // 1. Luxury obsidian-velvet & brushed champagne-gold museum passe-partout mat
  const matGrad = ctx.createLinearGradient(0, 0, width, height);
  matGrad.addColorStop(0, '#131923');
  matGrad.addColorStop(0.5, '#0c1118');
  matGrad.addColorStop(1, '#080b10');
  ctx.fillStyle = matGrad;
  ctx.fillRect(0, 0, width, height);

  // Double brushed gold hairline border
  ctx.strokeStyle = 'rgba(232, 200, 128, 0.62)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(16, 16, width - 32, height - 32);

  ctx.strokeStyle = 'rgba(232, 200, 128, 0.24)';
  ctx.lineWidth = 1;
  ctx.strokeRect(24, 24, width - 48, height - 48);

  // Photo aperture window
  const padX = 42;
  const padTop = 44;
  const artW = width - padX * 2;
  const artH = 596;

  ctx.save();
  ctx.beginPath();
  ctx.rect(padX, padTop, artW, artH);
  ctx.clip();

  if (image) {
    // Center-crop user's uploaded photo without aspect distortion
    const imgW = image.naturalWidth || image.width || artW;
    const imgH = image.naturalHeight || image.height || artH;
    const scale = Math.max(artW / imgW, artH / imgH);
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    const dx = padX + (artW - drawW) * 0.5;
    const dy = padTop + (artH - drawH) * 0.5;
    ctx.drawImage(image, dx, dy, drawW, drawH);

    // Subtle warm film vignette on photo edges
    const vig = ctx.createRadialGradient(
      padX + artW / 2,
      padTop + artH / 2,
      artW * 0.25,
      padX + artW / 2,
      padTop + artH / 2,
      artH * 0.72
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(8,6,4,0.22)');
    ctx.fillStyle = vig;
    ctx.fillRect(padX, padTop, artW, artH);
  } else {
    drawProceduralWinterArtwork(ctx, padX, padTop, artW, artH, preset || CURATED_MEMORIES[0], seed);
  }
  ctx.restore();

  // Inner aperture bevel line
  ctx.strokeStyle = 'rgba(235, 204, 136, 0.68)';
  ctx.lineWidth = 2.0;
  ctx.strokeRect(padX, padTop, artW, artH);

  // Editorial caption below aperture in warm champagne gold
  ctx.fillStyle = '#f5e4be';
  ctx.font = '500 24px "Cormorant Garamond", "Songti SC", "Microsoft YaHei", serif';
  ctx.textAlign = 'center';
  ctx.fillText(title.slice(0, 28), width / 2, padTop + artH + 64);

  ctx.fillStyle = 'rgba(218, 182, 108, 0.76)';
  ctx.font = '400 12.5px "Cinzel", serif';
  ctx.fillText('✦  NOËL CÉLESTE COLLECTION  ✦', width / 2, padTop + artH + 100);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function drawProceduralWinterArtwork(ctx, x, y, w, h, preset, seed) {
  const rand = createRNG(seed * 977 + 13);
  const [cTop, cMid, cAccent] = preset.palette;

  // Rich atmospheric background gradient
  const bg = ctx.createLinearGradient(x, y, x, y + h);
  bg.addColorStop(0, cTop);
  bg.addColorStop(0.65, cMid);
  bg.addColorStop(1, '#05070c');
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);

  // Soft celestial glow
  const glow = ctx.createRadialGradient(x + w * 0.5, y + h * 0.36, 10, x + w * 0.5, y + h * 0.36, w * 0.62);
  glow.addColorStop(0, 'rgba(255, 232, 175, 0.34)');
  glow.addColorStop(0.5, 'rgba(235, 198, 120, 0.09)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x, y, w, h);

  // Starust & snow bokeh
  for (let i = 0; i < 95; i++) {
    const sx = x + rand() * w;
    const sy = y + rand() * h;
    const sr = 0.8 + Math.pow(rand(), 2.6) * 5.5;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 244, 214, ${0.12 + rand() * 0.55})`;
    ctx.fill();
  }

  // Motif-specific poetic golden illustration
  ctx.save();
  ctx.translate(x + w * 0.5, y + h * 0.52);

  if (preset.motif === 'aurora' || preset.motif === 'ribbons') {
    for (let k = 0; k < 5; k++) {
      ctx.beginPath();
      ctx.moveTo(-w * 0.55, -80 + k * 34);
      ctx.bezierCurveTo(
        -w * 0.18, -190 + k * 42,
        w * 0.18, 40 - k * 25,
        w * 0.55, -90 + k * 30
      );
      ctx.strokeStyle = k % 2 === 0 ? 'rgba(244, 214, 146, 0.42)' : 'rgba(64, 196, 146, 0.32)';
      ctx.lineWidth = 3 + k * 1.6;
      ctx.stroke();
    }
  } else if (preset.motif === 'globe' || preset.motif === 'clock') {
    ctx.strokeStyle = 'rgba(246, 220, 162, 0.65)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, -18, 138, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, -18, 124, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(246, 220, 162, 0.24)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Stylized golden pine silhouette in center
  const layers = 6;
  for (let l = 0; l < layers; l++) {
    const ty = -135 + l * 42;
    const halfW = 26 + l * 25;
    ctx.beginPath();
    ctx.moveTo(0, ty - 38);
    ctx.lineTo(halfW, ty + 24);
    ctx.lineTo(-halfW, ty + 24);
    ctx.closePath();
    ctx.fillStyle = `rgba(14, 62, 45, ${0.55 + l * 0.06})`;
    ctx.fill();
    ctx.strokeStyle = 'rgba(245, 215, 148, 0.48)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  // Radiant 4-point Bethlehem star above silhouette
  ctx.fillStyle = cAccent;
  ctx.beginPath();
  for (let p = 0; p < 8; p++) {
    const a = (p / 8) * Math.PI * 2 - Math.PI / 2;
    const r = p % 2 === 0 ? 28 : 7;
    const px = Math.cos(a) * r;
    const py = -182 + Math.sin(a) * r;
    if (p === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

export function buildDefaultPhotoEntries() {
  return CURATED_MEMORIES.map((preset, idx) => ({
    title: preset.title,
    texture: createGalleryCardTexture({ title: preset.title, seed: idx + 1, preset })
  }));
}
