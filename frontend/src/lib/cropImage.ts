import type { Area } from 'react-easy-crop';

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.addEventListener('load', () => resolve(image));
    image.addEventListener('error', () => reject(new Error('Invalid image')));
    image.src = src;
  });
}

/** Recorta a área selecionada; formato redondo exporta PNG com transparência. */
export async function getCroppedImageDataUrl(
  imageSrc: string,
  pixelCrop: Area,
  maxSize = 512,
  quality = 0.85,
  shape: 'round' | 'rect' = 'rect'
): Promise<string> {
  const image = await loadImage(imageSrc);
  const canvas = document.createElement('canvas');
  const outputSize = Math.min(maxSize, Math.max(pixelCrop.width, pixelCrop.height, 1));
  canvas.width = outputSize;
  canvas.height = outputSize;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas not supported');

  if (shape === 'round') {
    ctx.beginPath();
    ctx.arc(outputSize / 2, outputSize / 2, outputSize / 2, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
  }

  ctx.drawImage(
    image,
    pixelCrop.x,
    pixelCrop.y,
    pixelCrop.width,
    pixelCrop.height,
    0,
    0,
    outputSize,
    outputSize
  );

  if (shape === 'round') {
    return canvas.toDataURL('image/png');
  }

  return canvas.toDataURL('image/jpeg', quality);
}
