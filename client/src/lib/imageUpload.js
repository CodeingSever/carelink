const MAX_DIMENSION = 1600;
const MAX_BYTES = 4 * 1024 * 1024;
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];

// อ่านไฟล์ภาพจาก input แล้วย่อขนาดก่อนส่งขึ้นเซิร์ฟเวอร์
// ช่วยให้ภาพจากกล้องมือถือ (มักใหญ่ 5-12 MB) ไม่เกินขีดจำกัด และอัปโหลดเร็วขึ้น
export async function readImageAsDataUrl(file) {
  if (!file) throw new Error('ยังไม่ได้เลือกไฟล์');
  if (!ALLOWED.includes(file.type)) {
    throw new Error('รองรับเฉพาะไฟล์ภาพ JPG, PNG หรือ WebP เท่านั้น');
  }

  const originalDataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ภาพได้'));
    reader.readAsDataURL(file);
  });

  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('ไฟล์ภาพเสียหาย'));
      image.src = originalDataUrl;
    });

    const scale = Math.min(1, MAX_DIMENSION / Math.max(img.width, img.height));
    if (scale === 1 && file.size <= MAX_BYTES) {
      return originalDataUrl;
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    let quality = 0.85;
    let out = canvas.toDataURL('image/jpeg', quality);
    while (out.length * 0.75 > MAX_BYTES && quality > 0.4) {
      quality -= 0.15;
      out = canvas.toDataURL('image/jpeg', quality);
    }
    if (out.length * 0.75 > MAX_BYTES) {
      throw new Error('ไฟล์ภาพใหญ่เกินไป กรุณาเลือกภาพที่มีขนาดเล็กลง');
    }
    return out;
  } catch (err) {
    if (file.size > MAX_BYTES) {
      throw new Error('ไฟล์ภาพต้องมีขนาดไม่เกิน 4 MB');
    }
    if (err.message.includes('ใหญ่เกินไป')) throw err;
    return originalDataUrl;
  }
}
