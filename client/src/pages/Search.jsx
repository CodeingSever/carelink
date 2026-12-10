import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { getCurrentPosition } from '../lib/geo';
import CaregiverCard from '../components/CaregiverCard';
import EmptyState from '@shared/components/EmptyState';
import Banner from '@shared/components/Banner';

export default function Search() {
  const [q, setQ] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [verifiedOnly, setVerifiedOnly] = useState(true);
  const [coords, setCoords] = useState(null);
  const [sortBy, setSortBy] = useState('rating');
  const [locError, setLocError] = useState('');
  const [locLoading, setLocLoading] = useState(false);

  const [caregivers, setCaregivers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchCaregivers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (maxPrice) params.set('maxPrice', maxPrice);
      params.set('verifiedOnly', String(verifiedOnly));
      params.set('sortBy', sortBy);
      if (coords) {
        params.set('lat', coords.lat);
        params.set('lng', coords.lng);
      }
      const data = await api.get(`/caregivers?${params.toString()}`);
      setCaregivers(data.caregivers);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [q, maxPrice, verifiedOnly, sortBy, coords]);

  useEffect(() => {
    const timeout = setTimeout(fetchCaregivers, 250);
    return () => clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, maxPrice, verifiedOnly, sortBy, coords]);

  const handleNearMe = async () => {
    setLocError('');
    setLocLoading(true);
    try {
      const pos = await getCurrentPosition();
      setCoords(pos);
      setSortBy('distance');
    } catch (err) {
      setLocError(err.message);
    } finally {
      setLocLoading(false);
    }
  };

  return (
    <div className="search-page container">
      <div className="search-header">
        <h1>ค้นหาผู้ดูแลผู้สูงอายุใกล้บ้านคุณ</h1>
        <p>เลือกผู้ดูแลตามทักษะ งบประมาณ และระยะทางจริงในชุมชนของคุณ</p>
      </div>

      <div className="search-filters">
        <input
          className="search-input"
          type="text"
          placeholder="ค้นหาชื่อหรือทักษะ เช่น ผู้ป่วยติดเตียง, พาไปหาหมอ"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <input
          className="search-input search-input-narrow"
          type="number"
          min={0}
          placeholder="ราคาสูงสุด/ชม."
          value={maxPrice}
          onChange={(e) => setMaxPrice(e.target.value)}
        />
        <label className="checkbox-field">
          <input type="checkbox" checked={verifiedOnly} onChange={(e) => setVerifiedOnly(e.target.checked)} />
          <span>เฉพาะยืนยันตัวตนแล้ว</span>
        </label>
        <button type="button" className="btn btn-outline btn-sm" onClick={handleNearMe} disabled={locLoading}>
          {locLoading ? 'กำลังค้นหาตำแหน่ง...' : '📍 ใกล้ฉันก่อน'}
        </button>
        <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="sort-select">
          <option value="rating">คะแนนสูงสุด</option>
          <option value="price">ราคาต่ำสุด</option>
          <option value="distance" disabled={!coords}>ใกล้ที่สุด</option>
        </select>
      </div>

      {locError && <Banner type="error" onClose={() => setLocError('')}>{locError}</Banner>}
      {error && <Banner type="error" onClose={() => setError('')}>{error}</Banner>}


      {loading ? (
        <div className="page-loading">กำลังค้นหาผู้ดูแล...</div>
      ) : caregivers.length === 0 ? (
        <EmptyState
          icon="🔍"
          title="ไม่พบผู้ดูแลที่ตรงกับเงื่อนไข"
          description="ลองปรับคำค้นหา ราคา หรือเงื่อนไขการยืนยันตัวตน แล้วค้นหาอีกครั้ง"
        />
      ) : (
        <div className="caregiver-grid">
          {caregivers.map((c) => (
            <CaregiverCard key={c.id} caregiver={c} />
          ))}
        </div>
      )}
    </div>
  );
}
