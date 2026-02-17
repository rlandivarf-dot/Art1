const app = {
  manifest: null,
  vectors: [],
  started: false,
  stream: null,
  p5Instance: null,
  currentAudio: null,
  stableHit: { id: null, count: 0 },
  detectedIds: new Set(),
};

const startBtn = document.getElementById('startBtn');
const manifestInput = document.getElementById('manifestInput');
const statusEl = document.getElementById('status');
const detectedList = document.getElementById('detectedList');
const matchInfo = document.getElementById('matchInfo');

startBtn.addEventListener('click', startCameraAndAudio);
manifestInput.addEventListener('change', loadManifest);

function setStatus(msg) {
  statusEl.textContent = msg;
}

async function startCameraAndAudio() {
  try {
    if (!app.started) {
      app.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      initP5(app.stream);
      app.started = true;
    }

    const unlock = new Audio();
    unlock.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAACJWAAACABAAZGF0YQAAAAA=';
    await unlock.play().catch(() => {});

    setStatus('Cámara activa. Esperando detección...');
  } catch (err) {
    setStatus(`Error al activar cámara: ${err.message}`);
  }
}

async function loadManifest() {
  const file = manifestInput.files?.[0];
  if (!file) return;

  try {
    const json = JSON.parse(await file.text());
    app.manifest = json;
    app.vectors = json.items.map((item) => ({
      id: item.id,
      name: item.name,
      vector: DescriptorUtils.descriptorVector(item.descriptor),
      audioDataUrl: item.audioDataUrl,
    }));
    setStatus(`Manifest cargado (${app.vectors.length} ilustraciones).`);
  } catch (err) {
    setStatus(`Manifest inválido: ${err.message}`);
  }
}

function initP5(stream) {
  app.p5Instance = new p5((p) => {
    let video;
    const W = 960;
    const H = 720;

    p.setup = () => {
      const c = p.createCanvas(W, H);
      c.parent('canvasHost');
      video = document.createElement('video');
      video.srcObject = stream;
      video.autoplay = true;
      video.playsInline = true;
      video.muted = true;
      video.play();
      p.frameRate(12);
    };

    p.draw = () => {
      if (!video || video.readyState < 2) {
        p.background(0);
        return;
      }

      p.image(video, 0, 0, W, H);

      const cropSize = Math.floor(Math.min(W, H) * 0.75);
      const cx = (W - cropSize) / 2;
      const cy = (H - cropSize) / 2;
      p.noFill();
      p.stroke(0, 255, 150);
      p.strokeWeight(2);
      p.rect(cx, cy, cropSize, cropSize);

      if (!app.vectors.length) return;

      const frame = p.drawingContext.getImageData(cx, cy, cropSize, cropSize);
      const descriptor = DescriptorUtils.extractDescriptorFromImageData(frame);
      const frameVec = DescriptorUtils.descriptorVector(descriptor);

      let best = null;
      for (const candidate of app.vectors) {
        const score = DescriptorUtils.cosineSimilarity(frameVec, candidate.vector);
        if (!best || score > best.score) {
          best = { ...candidate, score };
        }
      }

      if (!best) return;
      matchInfo.textContent = `${best.name} · score ${best.score.toFixed(3)}`;

      if (best.score > 0.9) {
        if (app.stableHit.id === best.id) {
          app.stableHit.count += 1;
        } else {
          app.stableHit = { id: best.id, count: 1 };
        }

        if (app.stableHit.count >= 4) {
          playMatch(best);
          app.stableHit.count = 0;
        }
      } else {
        app.stableHit = { id: null, count: 0 };
      }
    };
  });
}

function playMatch(best) {
  if (app.currentAudio && !app.currentAudio.paused) {
    app.currentAudio.pause();
  }

  app.currentAudio = new Audio(best.audioDataUrl);
  app.currentAudio.play().catch(() => {
    setStatus('No se pudo reproducir audio automáticamente. Pulsa iniciar de nuevo.');
  });

  if (!app.detectedIds.has(best.id)) {
    app.detectedIds.add(best.id);
    const li = document.createElement('li');
    li.textContent = best.name;
    detectedList.appendChild(li);
  }

  setStatus(`Reproduciendo: ${best.name}`);
}
