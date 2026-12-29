/**
 * 在浏览器内把图片压缩成 JPEG：
 * - 最长边按 maxWidth 等比缩小（不放大）
 * - 透明区域铺白底（转 JPEG 时不会变黑）
 * - createImageBitmap 默认按 EXIF 方向摆正，手机竖拍照片不会躺倒
 */
export async function compressImage(file: File, maxWidth = 1600, quality = 0.82): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('无法读取这张图片，换一张试试');
  }
  const scale = Math.min(1, maxWidth / bitmap.width);
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('浏览器不支持图片压缩');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => (result ? resolve(result) : reject(new Error('图片压缩失败'))),
      'image/jpeg',
      quality,
    );
  });
  return blob;
}
