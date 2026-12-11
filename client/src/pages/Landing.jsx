import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Landing() {
  const { user } = useAuth();

  return (
    <div className="landing">
      <section className="hero">
        {/* สไลด์ภาพพื้นหลัง — ตกแต่งล้วน ไม่มีข้อมูลหรือฟังก์ชัน จึงซ่อนจาก screen reader */}
        <div className="hero-slideshow" aria-hidden="true">
          <span className="hero-slide hero-slide-1" />
          <span className="hero-slide hero-slide-2" />
          <span className="hero-slide hero-slide-3" />
        </div>
        <div className="hero-content">
          <span className="hero-eyebrow">ดูแลผู้สูงอายุแบบไมโครชิฟต์ รายชั่วโมง</span>
          <h1>ผู้ดูแลที่ไว้ใจได้ ใกล้บ้านคุณ จองได้แม้แค่ 2 ชั่วโมง</h1>
          <p>
            CareLink จับคู่ครอบครัวกับผู้ดูแลผู้สูงอายุพาร์ทไทม์ที่ผ่านการตรวจสอบประวัติแล้วในระดับชุมชน
            จองเป็นช่วงเวลาสั้น ๆ 2–4 ชั่วโมง แทนการจ้างผู้ดูแลเต็มเวลาที่มีค่าใช้จ่ายสูง
          </p>
          <div className="hero-actions">
            {!user && (
              <>
                <Link to="/register" className="btn btn-primary btn-lg">เริ่มต้นใช้งานฟรี</Link>
                <Link to="/search" className="btn btn-outline btn-lg">ค้นหาผู้ดูแลตอนนี้</Link>
              </>
            )}
            {user && (
              <Link
                to={user.role === 'family' ? '/family' : '/caregiver'}
                className="btn btn-primary btn-lg"
              >
                ไปที่แดชบอร์ดของฉัน
              </Link>
            )}
          </div>
        </div>
      </section>

      <section className="stats-strip">
        <div className="stat-item">
          <strong>2–4 ชม.</strong>
          <span>ไมโครชิฟต์ต่อการจอง</span>
        </div>
        <div className="stat-item">
          <strong>100%</strong>
          <span>ผู้ดูแลผ่านการตรวจสอบก่อนรับงาน</span>
        </div>
        <div className="stat-item">
          <strong>ใกล้บ้าน</strong>
          <span>จับคู่ด้วยระยะทางจริงในชุมชน</span>
        </div>
      </section>

      <section className="how-it-works">
        <h2>ใช้งานง่ายใน 3 ขั้นตอน</h2>
        <div className="how-grid">
          <div className="how-card">
            <div className="how-num">1</div>
            <h3>ค้นหาและเปรียบเทียบ</h3>
            <p>ค้นหาผู้ดูแลตามทักษะ งบประมาณ และระยะทางจริงจากบ้านคุณ ด้วยตำแหน่ง GPS</p>
          </div>
          <div className="how-card">
            <div className="how-num">2</div>
            <h3>จองไมโครชิฟต์</h3>
            <p>เลือกวันเวลา จำนวนชั่วโมง (2–4 ชม.) ระบบคำนวณค่าบริการให้อัตโนมัติ</p>
          </div>
          <div className="how-card">
            <div className="how-num">3</div>
            <h3>รับบริการและรีวิว</h3>
            <p>ชำระเงินเมื่อบริการเสร็จสิ้น แล้วให้คะแนนเพื่อช่วยครอบครัวอื่นในชุมชน</p>
          </div>
        </div>
      </section>

      <section className="sdg-section">
        <h2>สร้างขึ้นภายใต้แนวคิดความยั่งยืน</h2>
        <div className="sdg-grid">
          <div className="sdg-card">
            <h3>👨‍👩‍👧 People</h3>
            <p>ผู้สูงอายุได้รับการดูแลใกล้บ้าน ผู้ดูแลมีรายได้เสริมที่ยืดหยุ่น</p>
          </div>
          <div className="sdg-card">
            <h3>🌍 Planet</h3>
            <p>จับคู่ผู้ดูแลที่อยู่ใกล้ที่สุดในชุมชน ลดระยะทางและการเดินทาง</p>
          </div>
          <div className="sdg-card">
            <h3>💰 Profit</h3>
            <p>รายได้แพลตฟอร์มจากค่าคอมมิชชั่นต่อการจองและค่าสมาชิก verified badge</p>
          </div>
        </div>
        <p className="sdg-tags">SDG 3 สุขภาพและความเป็นอยู่ที่ดี · SDG 8 งานที่มีคุณค่าและการเติบโตทางเศรษฐกิจ · SDG 10 ลดความเหลื่อมล้ำ</p>
      </section>
    </div>
  );
}
