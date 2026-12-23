
import { t } from '../lib/i18n';/** Reduce una imagen subida a 64×64 (PNG) para usarla como ficha. */
export function imageToToken(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) return reject(new Error(t('El archivo no es una imagen')));
    const url = URL.createObjectURL(file); const im = new Image();
    im.onload = () => {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d')!; const s = Math.min(im.width, im.height);
      g.drawImage(im, (im.width - s) / 2, (im.height - s) / 2, s, s, 0, 0, 64, 64);
      URL.revokeObjectURL(url); resolve(c.toDataURL('image/png'));
    };
    im.onerror = () => reject(new Error(t('No se pudo leer la imagen')));
    im.src = url;
  });
}
