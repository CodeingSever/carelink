import { getToken } from './api';

/**
 * เชื่อมต่อ SSE พร้อมแนบ Authorization header
 *
 * ใช้ fetch + ReadableStream แทน EventSource เพราะ EventSource
 * แนบ header เองไม่ได้ ทางเลือกอื่นคือส่ง token ผ่าน query string
 * ซึ่งจะไปโผล่ใน log ของ server/proxy จึงเลี่ยง
 *
 * @param {string} path เส้นทาง API (เช่น '/admin/db/stream')
 * @param {(event:string, data:any)=>void} onEvent
 * @param {(state:'connecting'|'live'|'error')=>void} onState
 * @returns {()=>void} ฟังก์ชันปิดการเชื่อมต่อ
 */
export function connectStream(path, onEvent, onState) {
  let stopped = false;
  let controller = null;
  let retryDelay = 1000;
  let retryTimer = null;

  async function run() {
    if (stopped) return;
    onState?.('connecting');
    controller = new AbortController();

    try {
      const res = await fetch(`/api${path}`, {
        headers: { Authorization: `Bearer ${getToken()}` },
        signal: controller.signal,
      });
      if (!res.ok || !res.body) throw new Error(`stream failed: ${res.status}`);

      onState?.('live');
      retryDelay = 1000; // เชื่อมต่อได้แล้ว รีเซ็ตเวลารอ

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (!stopped) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        // ข้อความ SSE แต่ละก้อนคั่นด้วยบรรทัดว่าง
        let sep;
        while ((sep = buffer.indexOf('\n\n')) !== -1) {
          const chunk = buffer.slice(0, sep);
          buffer = buffer.slice(sep + 2);

          let eventName = 'message';
          const dataLines = [];
          for (const line of chunk.split('\n')) {
            if (line.startsWith('event:')) eventName = line.slice(6).trim();
            else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
            // บรรทัดขึ้นต้นด้วย ':' คือ comment (ping) ข้ามไป
          }
          if (dataLines.length) {
            try {
              onEvent(eventName, JSON.parse(dataLines.join('\n')));
            } catch {
              // ข้อมูลไม่ใช่ JSON ที่อ่านได้ ข้ามก้อนนี้ไป
            }
          }
        }
      }
      if (!stopped) throw new Error('stream ended');
    } catch (err) {
      if (stopped || err.name === 'AbortError') return;
      onState?.('error');
      // ต่อใหม่แบบถอยหลังเพิ่มขึ้นเรื่อย ๆ สูงสุด 15 วินาที
      retryTimer = setTimeout(run, retryDelay);
      retryDelay = Math.min(retryDelay * 2, 15000);
    }
  }

  run();

  return () => {
    stopped = true;
    clearTimeout(retryTimer);
    controller?.abort();
  };
}
