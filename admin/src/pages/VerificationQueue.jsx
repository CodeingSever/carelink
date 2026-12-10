import { useCallback, useEffect, useState } from 'react';
import { api, getToken } from '../lib/api';
import Banner from '@shared/components/Banner';
import EmptyState from '@shared/components/EmptyState';
import StatusBadge from '@shared/components/StatusBadge';

const KIND_LABELS = {
  id_card: 'ภาพบัตรประชาชน (ด้านหน้า)',
  selfie: 'ภาพถ่ายใบหน้า (เซลฟี่)',
  education_cert: 'ภาพใบจบการศึกษา / วุฒิการศึกษา',
  // เก็บป้ายเดิมไว้เผื่อคำขอเก่าที่ถ่ายคู่บัตรในภาพเดียว
  selfie_with_id: 'ภาพถ่ายตนเองคู่กับบัตรประชาชน (คำขอรูปแบบเดิม)',
};

// ดึงภาพเอกสารผ่าน endpoint ที่ต้องยืนยันสิทธิ์ แล้วแปลงเป็น object URL
// (ใช้ <img src> ตรง ๆ ไม่ได้ เพราะเบราว์เซอร์ไม่แนบ Authorization header ให้)
function SecureImage({ fileId, alt }) {
  const [url, setUrl] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let revoked = false;
    let objectUrl = null;
    fetch(`/api/verification/admin/files/${fileId}`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    })
      .then((res) => {
        if (!res.ok) throw new Error('load failed');
        return res.blob();
      })
      .then((blob) => {
        if (revoked) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => setFailed(true));

    return () => {
      revoked = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [fileId]);

  if (failed) return <div className="secure-image secure-image-failed">โหลดภาพไม่สำเร็จ</div>;
  if (!url) return <div className="secure-image secure-image-loading">กำลังโหลด...</div>;
  return (
    <a href={url} target="_blank" rel="noreferrer" className="secure-image-link" title="คลิกเพื่อดูขนาดเต็ม">
      <img src={url} alt={alt} className="secure-image" />
    </a>
  );
}

/// แผงแสดงผลการตรวจของ AI
function AIPanel({ sub }) {
  const [open, setOpen] = useState(false);
  if (!sub.aiVerdict) return null;

  const meta = {
    approved: { label: 'AI อนุมัติอัตโนมัติ', icon: '🤖✅', cls: 'ai-approved' },
    rejected: { label: 'AI ปฏิเสธอัตโนมัติ', icon: '🤖❌', cls: 'ai-rejected' },
    review: { label: 'AI ส่งต่อให้แอดมินตรวจ', icon: '🤖👀', cls: 'ai-review' },
    skipped: { label: 'ไม่ได้ใช้ AI ตรวจ', icon: '🤖⏭', cls: 'ai-review' },
  }[sub.aiVerdict] || { label: sub.aiVerdict, icon: '🤖', cls: 'ai-review' };

  const pct = sub.aiScore != null ? Math.round(sub.aiScore * 100) : null;

  return (
    <div className={`ai-panel ${meta.cls}`}>
      <button type="button" className="ai-panel-head" onClick={() => setOpen((v) => !v)}>
        <span className="ai-icon" aria-hidden="true">{meta.icon}</span>
        <span className="ai-label">{meta.label}</span>
        {pct !== null && <span className="ai-score">คะแนน {pct}%</span>}
        <span className="ai-toggle">{open ? '▲' : '▼'}</span>
      </button>

      {open && (
        <div className="ai-panel-body">
          {pct !== null && (
            <div className="ai-bar"><span className="ai-bar-fill" style={{ width: `${pct}%` }} /></div>
          )}
          <ul className="ai-reasons">
            {(sub.aiReasons || []).map((r, i) => <li key={i}>{r}</li>)}
          </ul>
          <p className="ai-meta">
            โมเดล: <code>{sub.aiModel || '-'}</code>
            {sub.aiCheckedAt && ` · ตรวจเมื่อ ${new Date(sub.aiCheckedAt).toLocaleString('th-TH')}`}
          </p>
        </div>
      )}
    </div>
  );
}

function SubmissionCard({ sub, onReviewed, onError }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const act = async (fn) => {
    setBusy(true);
    try {
      await fn();
      await onReviewed();
    } catch (err) {
      onError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const approve = () =>
    act(() => api.patch(`/verification/admin/submissions/${sub.id}/approve`));

  const reject = () => {
    if (reason.trim().length < 3) {
      onError('กรุณาระบุเหตุผลที่ปฏิเสธ');
      return;
    }
    act(() => api.patch(`/verification/admin/submissions/${sub.id}/reject`, { reason }));
  };

  return (
    <div className="card verif-card">
      <div className="verif-card-head">
        <div>
          <h3>{sub.accountName}</h3>
          <p className="booking-meta">
            {sub.accountPhone} · ส่งเมื่อ {new Date(sub.submittedAt).toLocaleString('th-TH')}
          </p>
        </div>
        <div className="verif-head-right">
          <StatusBadge status={sub.status} variant="verification" />
          {sub.reviewedByAI && <span className="by-ai-chip">ตัดสินโดย AI</span>}
        </div>
      </div>

      <ul className="verif-detail-list">
        <li><span>เลขบัตรประชาชน</span><strong className="mono">{sub.idNumber}</strong></li>
        <li>
          <span>ชื่อบนบัตร</span>
          <strong>
            {sub.fullNameOnCard}{' '}
            {sub.nameMatchesAccount ? (
              <span className="match-ok">✔ ตรงกับชื่อบัญชี</span>
            ) : (
              <span className="match-warn">⚠ ไม่ตรงกับชื่อบัญชี</span>
            )}
          </strong>
        </li>
        {sub.birthDate && (
          <li><span>วันเกิด</span><strong>{new Date(sub.birthDate).toLocaleDateString('th-TH')}</strong></li>
        )}
        <li><span>ค่าบริการ</span><strong>฿{sub.hourlyRate?.toLocaleString() ?? '-'} / ชม.</strong></li>
      </ul>

      <AIPanel sub={sub} />

      <div className={sub.files.length > 1 ? "verif-images" : "verif-images verif-images-single"}>
        {sub.files.map((f) => (
          <figure key={f.id}>
            <SecureImage fileId={f.id} alt={KIND_LABELS[f.kind] || f.kind} />
            <figcaption>{KIND_LABELS[f.kind] || f.kind}</figcaption>
          </figure>
        ))}
      </div>

      {sub.status === 'rejected' && sub.rejectReason && (
        <Banner type="warning">เหตุผลที่ปฏิเสธ: {sub.rejectReason}</Banner>
      )}

      {sub.status === 'pending' && (
        <>
          {!rejecting ? (
            <div className="booking-actions">
              <button className="btn btn-primary btn-sm" onClick={approve} disabled={busy}>
                ✔ อนุมัติการยืนยันตัวตน
              </button>
              <button className="btn btn-outline btn-sm" onClick={() => setRejecting(true)} disabled={busy}>
                ✕ ปฏิเสธ
              </button>
            </div>
          ) : (
            <div className="inline-review-form">
              <label className="form-field">
                <span>เหตุผลที่ปฏิเสธ (ผู้ดูแลจะเห็นข้อความนี้)</span>
                <textarea
                  rows={2}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="เช่น ภาพบัตรไม่ชัดเจน กรุณาถ่ายใหม่ให้เห็นข้อความครบถ้วน"
                />
              </label>
              <div className="booking-actions">
                <button className="btn btn-primary btn-sm" onClick={reject} disabled={busy}>
                  ยืนยันการปฏิเสธ
                </button>
                <button className="btn btn-outline btn-sm" onClick={() => setRejecting(false)} disabled={busy}>
                  ยกเลิก
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ดึงภาพใบรับรองผ่าน endpoint ที่ต้องยืนยันสิทธิ์ (โครงเดียวกับ SecureImage แต่คนละ endpoint)
function SecureLicenseImage({ subId, alt }) {
  const [url, setUrl] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let revoked = false;
    let objectUrl = null;
    fetch(`/api/license/admin/files/${subId}`, { headers: { Authorization: `Bearer ${getToken()}` } })
      .then((res) => {
        if (!res.ok) throw new Error('load failed');
        return res.blob();
      })
      .then((blob) => {
        if (revoked) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => setFailed(true));
    return () => {
      revoked = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [subId]);

  if (failed) return null;
  if (!url) return <div className="secure-image secure-image-loading">กำลังโหลด...</div>;
  return (
    <a href={url} target="_blank" rel="noreferrer" className="secure-image-link" title="คลิกเพื่อดูขนาดเต็ม">
      <img src={url} alt={alt} className="secure-image" />
    </a>
  );
}

function LicenseCard({ sub, onReviewed, onError }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const act = async (fn) => {
    setBusy(true);
    try {
      await fn();
      await onReviewed();
    } catch (err) {
      onError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const approve = () => act(() => api.patch(`/license/admin/${sub.id}/approve`));
  const reject = () => {
    if (reason.trim().length < 3) return onError('กรุณาระบุเหตุผลที่ปฏิเสธ');
    act(() => api.patch(`/license/admin/${sub.id}/reject`, { reason }));
  };

  return (
    <div className="card verif-card">
      <div className="verif-card-head">
        <div>
          <h3>{sub.userName}</h3>
          <p className="booking-meta">
            {sub.userPhone} · ส่งเมื่อ {new Date(sub.submittedAt).toLocaleString('th-TH')}
          </p>
        </div>
        <StatusBadge status={sub.status} variant="license" />
      </div>

      <ul className="verif-detail-list">
        <li><span>เลขที่ใบรับรอง</span><strong className="mono">{sub.licenseNumber}</strong></li>
        {sub.issuer && <li><span>หน่วยงานที่ออก</span><strong>{sub.issuer}</strong></li>}
        {sub.issuedDate && <li><span>วันที่ออก</span><strong>{new Date(sub.issuedDate).toLocaleDateString('th-TH')}</strong></li>}
      </ul>

      {sub.fileId && (
        <div className="verif-images verif-images-single">
          <figure><SecureLicenseImage subId={sub.fileId} alt="ใบรับรอง" /><figcaption>ภาพใบรับรอง</figcaption></figure>
        </div>
      )}

      {sub.status === 'rejected' && sub.rejectReason && (
        <Banner type="warning">เหตุผลที่ปฏิเสธ: {sub.rejectReason}</Banner>
      )}

      {sub.status === 'pending' && (
        !rejecting ? (
          <div className="booking-actions">
            <button className="btn btn-primary btn-sm" onClick={approve} disabled={busy}>✔ อนุมัติ</button>
            <button className="btn btn-outline btn-sm" onClick={() => setRejecting(true)} disabled={busy}>✕ ปฏิเสธ</button>
          </div>
        ) : (
          <div className="inline-review-form">
            <label className="form-field">
              <span>เหตุผลที่ปฏิเสธ</span>
              <textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="เช่น ภาพไม่ชัดเจน หมดอายุแล้ว" />
            </label>
            <div className="booking-actions">
              <button className="btn btn-primary btn-sm" onClick={reject} disabled={busy}>ยืนยันการปฏิเสธ</button>
              <button className="btn btn-outline btn-sm" onClick={() => setRejecting(false)} disabled={busy}>ยกเลิก</button>
            </div>
          </div>
        )
      )}
    </div>
  );
}

function LicenseQueue() {
  const [subs, setSubs] = useState([]);
  const [filter, setFilter] = useState('pending');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const q = filter === 'all' ? '' : `?status=${filter}`;
      const res = await api.get(`/license/admin/submissions${q}`);
      setSubs(res.submissions);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => { load(); }, [load]);

  return (
    <div style={{ marginTop: 32 }}>
      <h2>🎓 คำขอใบรับรองผู้ดูแลผู้สูงอายุ</h2>
      <p className="dashboard-subtitle">ไม่บังคับ — ผ่านการอนุมัติแล้วจะช่วยดันเลเวลของผู้ดูแล</p>

      <Banner type="error" onClose={() => setError('')}>{error}</Banner>
      <Banner type="success" onClose={() => setSuccess('')}>{success}</Banner>

      <div className="verif-filter">
        {[
          { key: 'pending', label: 'รอตรวจสอบ' },
          { key: 'approved', label: 'อนุมัติแล้ว' },
          { key: 'rejected', label: 'ปฏิเสธ' },
          { key: 'all', label: 'ทั้งหมด' },
        ].map((f) => (
          <button key={f.key} className={filter === f.key ? 'chip-filter active' : 'chip-filter'} onClick={() => setFilter(f.key)}>
            {f.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="page-loading">กำลังโหลด...</div>
      ) : subs.length === 0 ? (
        <EmptyState icon="🎓" title={filter === 'pending' ? 'ไม่มีคำขอที่รอตรวจสอบ' : 'ไม่มีคำขอในหมวดนี้'} />
      ) : (
        <div className="booking-list">
          {subs.map((s) => (
            <LicenseCard
              key={s.id}
              sub={s}
              onReviewed={async () => { setSuccess('บันทึกผลแล้ว'); await load(); }}
              onError={setError}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function VerificationQueue() {
  const [aiStatus, setAiStatus] = useState(null);
  const [submissions, setSubmissions] = useState([]);
  const [filter, setFilter] = useState('pending');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const q = filter === 'all' ? '' : `?status=${filter}`;
      const res = await api.get(`/verification/admin/submissions${q}`);
      setSubmissions(res.submissions);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    api.get('/verification/admin/ai-status').then(setAiStatus).catch(() => {});
  }, []);

  const handleReviewed = async () => {
    setSuccess('บันทึกผลการตรวจสอบเรียบร้อยแล้ว');
    await load();
  };

  return (
    <div>
      <h1>คำขอยืนยันตัวตน</h1>
      <p className="dashboard-subtitle">ตรวจสอบเอกสารบัตรประชาชนของผู้ดูแลก่อนอนุมัติให้รับงาน</p>

      <Banner type="error" onClose={() => setError('')}>{error}</Banner>
      <Banner type="success" onClose={() => setSuccess('')}>{success}</Banner>

      {aiStatus && (
        <div className={`ai-status-bar ${aiStatus.visionAvailable ? 'ok' : 'limited'}`}>
          <strong>🤖 ระบบ AI ตรวจสอบ:</strong>{' '}
          {!aiStatus.enabled ? (
            <>ปิดใช้งานอยู่ — คำขอทั้งหมดต้องให้แอดมินตรวจเอง</>
          ) : aiStatus.visionAvailable ? (
            <>
              เปิดใช้งานเต็มรูปแบบ (โมเดล <code>{aiStatus.model}</code>)
              {aiStatus.autoApprove && ` · อนุมัติอัตโนมัติเมื่อคะแนน ≥ ${Math.round(aiStatus.approveThreshold * 100)}%`}
              {aiStatus.autoReject && ' · ปฏิเสธอัตโนมัติเมื่อผิดชัดเจน'}
            </>
          ) : (
            <>
              โหมดตรวจด้วยกฎเท่านั้น (ยังไม่ได้ตั้งค่า <code>GEMINI_API_KEY</code>) —
              AI ปฏิเสธคำขอที่ผิดชัดเจนได้ แต่<strong>อนุมัติเองไม่ได้</strong> เพราะยังมองภาพไม่ได้
            </>
          )}
        </div>
      )}

      <div className="verif-filter">
        {[
          { key: 'pending', label: 'รอตรวจสอบ' },
          { key: 'approved', label: 'อนุมัติแล้ว' },
          { key: 'rejected', label: 'ปฏิเสธ' },
          { key: 'all', label: 'ทั้งหมด' },
        ].map((f) => (
          <button
            key={f.key}
            className={filter === f.key ? 'chip-filter active' : 'chip-filter'}
            onClick={() => setFilter(f.key)}
          >
            {f.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="page-loading">กำลังโหลดคำขอ...</div>
      ) : submissions.length === 0 ? (
        <EmptyState
          icon="🪪"
          title={filter === 'pending' ? 'ไม่มีคำขอที่รอตรวจสอบ' : 'ไม่มีคำขอในหมวดนี้'}
          description={filter === 'pending' ? 'คำขอยืนยันตัวตนใหม่จะแสดงที่นี่' : undefined}
        />
      ) : (
        <div className="booking-list">
          {submissions.map((sub) => (
            <SubmissionCard key={sub.id} sub={sub} onReviewed={handleReviewed} onError={setError} />
          ))}
        </div>
      )}

      <LicenseQueue />
    </div>
  );
}
