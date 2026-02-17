const state = {
  files: [],
  items: [],
  p5Instance: null,
  printSheetUrl: null,
};

const audioInput = document.getElementById('audioInput');
const processBtn = document.getElementById('processBtn');
const exportManifestBtn = document.getElementById('exportManifestBtn');
const exportSheetBtn = document.getElementById('exportSheetBtn');
const statusEl = document.getElementById('status');
const galleryEl = document.getElementById('gallery');

audioInput.addEventListener('change', () => {
  state.files = Array.from(audioInput.files || []);
  status(`Audios seleccionados: ${state.files.length}`);
});

processBtn.addEventListener('click', processAll);
exportManifestBtn.addEventListener('click', downloadManifest);
exportSheetBtn.addEventListener('click', downloadPrintSheet);

function status(msg) {
  statusEl.textContent = msg;
}

function mulberry32(seed) {
  return function () {
    let t = seed += 0x6D2B79F5;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function fileHashSeed(file) {
  const buff = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buff);
  const view = new DataView(digest);
  return view.getUint32(0, true);
}

function arrayBufferToAudioDataUrl(arrayBuffer, mime = 'audio/mpeg') {
  const bytes = new Uint8Array(arrayBuffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

async function analyzeAudio(arrayBuffer, audioContext) {
  const audioBuffer = await audioContext.decodeAudioData(arrayBuffer.slice(0));
  const channel = audioBuffer.getChannelData(0);
  const frameSize = 2048;
  const hop = 1024;
  const sampleRate = audioBuffer.sampleRate;

  const rms = [];
  const centroids = [];
  const onsets = [];

  for (let i = 0; i + frameSize < channel.length; i += hop) {
    let energy = 0;
    let zc = 0;
    for (let j = 0; j < frameSize; j++) {
      const s = channel[i + j];
      energy += s * s;
      if (j > 0) {
        const prev = channel[i + j - 1];
        if ((s >= 0 && prev < 0) || (s < 0 && prev >= 0)) zc++;
      }
    }
    const frameRms = Math.sqrt(energy / frameSize);
    rms.push(frameRms);
    centroids.push((zc / frameSize) * (sampleRate / 2));

    if (rms.length > 1) {
      onsets.push(Math.max(0, frameRms - rms[rms.length - 2]));
    }
  }

  const avgRms = rms.reduce((a, b) => a + b, 0) / Math.max(1, rms.length);
  const avgCentroid = centroids.reduce((a, b) => a + b, 0) / Math.max(1, centroids.length);

  const envelope = rms.map((v) => v / (avgRms + 1e-6));
  const onsetEnv = onsets.length ? onsets : [0];
  const tempoBpm = estimateTempo(onsetEnv, sampleRate / hop);

  const low = centroids.filter((c) => c < 800).length;
  const mid = centroids.filter((c) => c >= 800 && c < 2500).length;
  const high = centroids.filter((c) => c >= 2500).length;

  return {
    duration: audioBuffer.duration,
    avgRms,
    avgCentroid,
    tempoBpm,
    envelope,
    onsetEnv,
    bands: { low, mid, high },
  };
}

function estimateTempo(onsetEnv, fps) {
  let bestLag = 0;
  let bestCorr = -Infinity;
  const minLag = Math.floor((60 / 180) * fps);
  const maxLag = Math.floor((60 / 60) * fps);

  for (let lag = minLag; lag <= maxLag; lag++) {
    let c = 0;
    for (let i = 0; i < onsetEnv.length - lag; i++) {
      c += onsetEnv[i] * onsetEnv[i + lag];
    }
    if (c > bestCorr) {
      bestCorr = c;
      bestLag = lag;
    }
  }

  if (bestLag <= 0) return 100;
  return Math.max(60, Math.min(180, (60 * fps) / bestLag));
}

function buildP5() {
  if (state.p5Instance) return state.p5Instance;
  state.p5Instance = new p5((p) => {
    p.setup = () => {
      const c = p.createCanvas(900, 900);
      c.parent('sketchHost');
      p.noLoop();
      p.colorMode(p.HSB, 360, 100, 100, 1);
      p.background(0, 0, 5);
    };
  });
  return state.p5Instance;
}

function renderIllustration(p, features, seed, title) {
  const rand = mulberry32(seed);
  p.push();
  p.clear();
  p.background((seed % 360), 35, 10);
  p.translate(p.width / 2, p.height / 2);

  const total = Math.max(40, Math.floor((features.bands.low * 0.2) + (features.bands.mid * 0.45) + (features.bands.high * 0.8)));
  const bpm = features.tempoBpm;
  const radiusBase = p.map(features.avgRms, 0, 0.4, 70, 280, true);

  for (let i = 0; i < total; i++) {
    const env = features.envelope[i % features.envelope.length] || 1;
    const onset = features.onsetEnv[i % features.onsetEnv.length] || 0;

    const size = p.map(env, 0.3, 2.5, 8, 160, true);
    const angle = (i / total) * p.TWO_PI * (bpm / 90) + onset * 6 + rand() * 0.5;
    const rhythmOffset = Math.sin((i / total) * p.TWO_PI * (bpm / 30)) * 90;
    const r = radiusBase + rhythmOffset + rand() * 220;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;

    const hue = (seed % 360 + i * 3 + features.avgCentroid * 0.01) % 360;
    const sat = p.map(features.avgCentroid, 300, 5000, 45, 95, true);
    const bri = p.map(onset, 0, 0.2, 55, 100, true);

    p.noStroke();
    p.fill(hue, sat, bri, 0.45);
    p.ellipse(x, y, size, size * (0.4 + rand() * 1.6));
  }

  p.resetMatrix();
  p.fill(0, 0, 100, 0.9);
  p.noStroke();
  p.textSize(22);
  p.textAlign(p.LEFT, p.BOTTOM);
  p.text(title, 24, p.height - 18);
  p.pop();
}

async function processAll() {
  if (!state.files.length) {
    status('Selecciona audios primero.');
    return;
  }

  galleryEl.innerHTML = '';
  state.items = [];

  const audioContext = new (window.AudioContext || window.webkitAudioContext)();
  const p = buildP5();

  for (let i = 0; i < state.files.length; i++) {
    const file = state.files[i];
    status(`Procesando ${i + 1}/${state.files.length}: ${file.name}`);

    const seed = await fileHashSeed(file);
    const arrayBuffer = await file.arrayBuffer();
    const features = await analyzeAudio(arrayBuffer, audioContext);

    renderIllustration(p, features, seed, file.name);
    p.redraw();

    const canvas = p.canvas;
    const imgUrl = canvas.toDataURL('image/png');
    const imageData = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    const descriptor = DescriptorUtils.extractDescriptorFromImageData(imageData);

    const audioDataUrl = arrayBufferToAudioDataUrl(arrayBuffer, file.type || 'audio/mpeg');

    const item = {
      id: `${seed.toString(16)}-${i}`,
      name: file.name,
      mimeType: file.type || 'audio/mpeg',
      seed,
      features,
      descriptor,
      imageDataUrl: imgUrl,
      audioDataUrl,
    };

    state.items.push(item);
    appendCard(item, i);
  }

  await audioContext.close();
  await buildPrintSheet();

  exportManifestBtn.disabled = false;
  exportSheetBtn.disabled = false;
  status('Listo: ilustraciones y resúmenes preparados.');
}

function appendCard(item, idx) {
  const card = document.createElement('article');
  card.className = 'card';

  const img = document.createElement('img');
  img.src = item.imageDataUrl;
  img.alt = `Ilustración ${item.name}`;

  const title = document.createElement('h3');
  title.textContent = `${idx + 1}. ${item.name}`;

  const info = document.createElement('p');
  info.textContent = `BPM ~ ${item.features.tempoBpm.toFixed(1)} · Energía ${item.features.avgRms.toFixed(3)}`;

  const row = document.createElement('div');
  row.className = 'row';

  const btnImg = document.createElement('button');
  btnImg.textContent = 'Descargar PNG';
  btnImg.addEventListener('click', () => {
    downloadBlobUrl(item.imageDataUrl, `${safeName(item.name)}.png`);
  });

  const btnAudio = document.createElement('button');
  btnAudio.textContent = 'Escuchar';
  btnAudio.addEventListener('click', () => {
    const a = new Audio(item.audioDataUrl);
    a.play();
  });

  row.append(btnImg, btnAudio);
  card.append(img, title, info, row);
  galleryEl.append(card);
}

function safeName(name) {
  return name.replace(/\.[^/.]+$/, '').replace(/[^a-z0-9-_]+/gi, '_').toLowerCase();
}

function downloadBlobUrl(url, filename) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
}

function downloadManifest() {
  const manifest = {
    version: 1,
    createdAt: new Date().toISOString(),
    items: state.items.map((item) => ({
      id: item.id,
      name: item.name,
      mimeType: item.mimeType,
      descriptor: item.descriptor,
      imageDataUrl: item.imageDataUrl,
      audioDataUrl: item.audioDataUrl,
      features: {
        tempoBpm: item.features.tempoBpm,
        avgRms: item.features.avgRms,
        avgCentroid: item.features.avgCentroid,
      },
    })),
  };

  const blob = new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  downloadBlobUrl(url, 'manifest.json');
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

async function buildPrintSheet() {
  const cols = 2;
  const cellW = 900;
  const cellH = 1020;
  const rows = Math.ceil(state.items.length / cols);

  const canvas = document.createElement('canvas');
  canvas.width = cols * cellW;
  canvas.height = rows * cellH;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let i = 0; i < state.items.length; i++) {
    const item = state.items[i];
    const img = await loadImage(item.imageDataUrl);
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = col * cellW;
    const y = row * cellH;

    ctx.drawImage(img, x, y, 900, 900);
    ctx.fillStyle = '#111';
    ctx.font = '28px sans-serif';
    ctx.fillText(`${i + 1}. ${item.name}`, x + 20, y + 945);
    ctx.font = '20px sans-serif';
    ctx.fillText(`ID: ${item.id}`, x + 20, y + 980);
  }

  state.printSheetUrl = canvas.toDataURL('image/png');
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function downloadPrintSheet() {
  if (!state.printSheetUrl) return;
  downloadBlobUrl(state.printSheetUrl, 'print-sheet.png');
}
