import { useEffect, useState } from 'react';
import { api } from '../lib/api';

export default function Rules() {
  const [rules, setRules] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/rules')
      .then((data) => setRules(data.rules))
      .catch(() => setRules([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="container rules-page">
      <h1>กฎการใช้งาน CareLink</h1>
      <p className="dashboard-subtitle">
        เพื่อความปลอดภัยของผู้สูงอายุและความไว้วางใจของทุกฝ่ายในชุมชน สมาชิกทุกคนต้องปฏิบัติตามกฎด้านล่างนี้อย่างเคร่งครัด
        บัญชีที่ฝ่าฝืนอาจถูกระงับการใช้งานชั่วคราวหรือถาวรโดยทีมงาน
      </p>

      {loading ? (
        <div className="page-loading">กำลังโหลด...</div>
      ) : (
        <ol className="rules-list">
          {rules.map((r) => (
            <li key={r.id} className="rules-item">
              <h3>{r.title}</h3>
              <p>{r.detail}</p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
