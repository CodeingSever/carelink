export function getCurrentPosition() {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('เบราว์เซอร์นี้ไม่รองรับการระบุตำแหน่ง'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      },
      (err) => {
        let message = 'ไม่สามารถระบุตำแหน่งได้';
        if (err.code === err.PERMISSION_DENIED) {
          message = 'คุณไม่ได้อนุญาตให้เข้าถึงตำแหน่ง กรุณาอนุญาตแล้วลองใหม่';
        } else if (err.code === err.TIMEOUT) {
          message = 'ค้นหาตำแหน่งใช้เวลานานเกินไป กรุณาลองใหม่';
        }
        reject(new Error(message));
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });
}
