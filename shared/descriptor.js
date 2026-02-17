(function (global) {
  function toGrayscale(r, g, b) {
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function extractDescriptorFromImageData(imageData, gridSize = 12) {
    const { data, width, height } = imageData;
    const pixelCount = width * height;
    const histogram = new Array(16).fill(0);
    const grid = new Array(gridSize * gridSize).fill(0);
    let totalLuma = 0;
    let edgeAccum = 0;

    function lumaAt(x, y) {
      const i = (y * width + x) * 4;
      return toGrayscale(data[i], data[i + 1], data[i + 2]);
    }

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        const l = toGrayscale(data[idx], data[idx + 1], data[idx + 2]);
        totalLuma += l;

        const bin = Math.min(15, Math.floor((l / 256) * 16));
        histogram[bin] += 1;

        const gx = Math.min(gridSize - 1, Math.floor((x / width) * gridSize));
        const gy = Math.min(gridSize - 1, Math.floor((y / height) * gridSize));
        grid[gy * gridSize + gx] += l;

        if (x > 0 && y > 0) {
          const left = lumaAt(x - 1, y);
          const up = lumaAt(x, y - 1);
          edgeAccum += Math.abs(l - left) + Math.abs(l - up);
        }
      }
    }

    const meanLuma = totalLuma / pixelCount;

    let cx = 0;
    let cy = 0;
    let mass = 0;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const l = lumaAt(x, y);
        mass += l;
        cx += x * l;
        cy += y * l;
      }
    }

    cx = mass > 0 ? cx / mass : width / 2;
    cy = mass > 0 ? cy / mass : height / 2;

    let mu20 = 0;
    let mu02 = 0;
    let mu11 = 0;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const l = lumaAt(x, y);
        const dx = x - cx;
        const dy = y - cy;
        mu20 += dx * dx * l;
        mu02 += dy * dy * l;
        mu11 += dx * dy * l;
      }
    }

    const normGrid = grid.map((v) => v / (255 * (pixelCount / (gridSize * gridSize))));
    const normHist = histogram.map((v) => v / pixelCount);
    const edgeDensity = edgeAccum / (pixelCount * 255 * 2);

    return {
      width,
      height,
      meanLuma: meanLuma / 255,
      edgeDensity,
      centroid: [cx / width, cy / height],
      moments: [mu20 / (mass + 1), mu02 / (mass + 1), mu11 / (mass + 1)],
      histogram: normHist,
      grid: normGrid,
    };
  }

  function descriptorVector(descriptor) {
    return [
      descriptor.meanLuma,
      descriptor.edgeDensity,
      descriptor.centroid[0],
      descriptor.centroid[1],
      ...descriptor.moments.map((m) => Math.log(1 + Math.abs(m))),
      ...descriptor.histogram,
      ...descriptor.grid,
    ];
  }

  function cosineSimilarity(a, b) {
    let dot = 0;
    let na = 0;
    let nb = 0;
    const len = Math.min(a.length, b.length);
    for (let i = 0; i < len; i++) {
      dot += a[i] * b[i];
      na += a[i] * a[i];
      nb += b[i] * b[i];
    }
    return dot / ((Math.sqrt(na) * Math.sqrt(nb)) + 1e-9);
  }

  global.DescriptorUtils = {
    extractDescriptorFromImageData,
    descriptorVector,
    cosineSimilarity,
  };
})(window);
