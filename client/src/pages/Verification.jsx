import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { readImageAsDataUrl } from '../lib/imageUpload';
import CameraCapture from '../components/CameraCapture';
import LicenseSection from '../components/LicenseSection';
import Banner from '@shared/components/Banner';
import StatusBadge from '@shared/components/StatusBadge';
import { useAuth } from '../context/AuthContext';

const DOC_LABELS = {
  id_card: 'ภาพบัตรประชาชน (ด้านหน้า)',
  selfie: 'ภาพถ่ายใบหน้าตนเอง (เซลฟี่)',
  education_cert: 'ภาพใบจบการศึกษา / วุฒิการศึกษา',
};

function ImagePicker({ label, hint, value, onChange, onError, cameraFacing = 'user' }) {
  const inputRef = useRef(null);
  const [camOpen, setCamOpen] = useState(false);

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readImageAsDataUrl(file);
      onChange(dataUrl);
    } catch (err) {
      onError(err.message);
      onChange(null);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className="doc-picker">
      <div className="doc-picker-head">
        <span className="doc-picker-label">{label}</span>
        {value && <span className="doc-picker-ok">✔ เลือกแล้ว</span>}
      </div>
      {hint && <p className="doc-picker-hint">{hint}</p>}

      {value ? (
        <div className="doc-preview">
          <img src={value} alt={label} />
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => {
              onChange(null);
              if (inputRef.current) inputRef.current.value = '';
            }}
          >
            เลือกภาพใหม่
          </button>
        </div>
      ) : (
        <div className="doc-capture-options">
          <button type="button" className="doc-dropzone doc-camera-btn" onClick={() => setCamOpen(true)}>
            <span className="doc-dropzone-icon" aria-hidden="true">📷</span>
            <span>เปิดกล้องถ่ายภาพ</span>
            <span className="doc-dropzone-sub">ถ่ายสดจากกล้องของอุปกรณ์นี้</span>
          </button>

          <label className="doc-dropzone doc-file-btn">
            <span className="doc-dropzone-icon" aria-hidden="true">🖼️</span>
            <span>เลือกไฟล์ภาพที่มีอยู่</span>
            <span className="doc-dropzone-sub">JPG, PNG หรือ WebP ไม่เกิน 4 MB</span>
            <input
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFile}
              hidden
            />
          </label>
        </div>
      )}

      {camOpen && (
        <CameraCapture
          defaultFacing={cameraFacing}
          onCapture={(dataUrl) => {
            setCamOpen(false);
            onChange(dataUrl);
          }}
          onCancel={() => setCamOpen(false)}
        />
      )}
    </div>
  );
}

export default function Verification() {
  const { refreshMe } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const [idNumber, setIdNumber] = useState('');
  const [fullNameOnCard, setFullNameOnCard] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [idCardImage, setIdCardImage] = useState(null);
  const [selfieImage, setSelfieImage] = useState(null);
  const [educationCertImage, setEducationCertImage] = useState(null);
  const [consent, setConsent] = useState(false);

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/verification/me');
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!idCardImage) return setError('กรุณาแนบภาพบัตรประชาชน');
    if (!selfieImage) return setError('กรุณาแนบภาพถ่ายใบหน้า (เซลฟี่)');
    if (!educationCertImage) return setError('กรุณาแนบภาพใบจบการศึกษา / วุฒิการศึกษา');
    if (!consent) return setError('กรุณายอมรับเงื่อนไขการเก็บและใช้ข้อมูลก่อนส่งเอกสาร');

    setSubmitting(true);
    try {
      await api.post('/verification/submit', {
        idNumber,
        fullNameOnCard,
        birthDate: birthDate || undefined,
        idCardImage,
        selfieImage,
        educationCertImage,
      });
      setSuccess('ส่งเอกสารเรียบร้อยแล้ว ทีมงานจะตรวจสอบและแจ้งผลภายใน 1-2 วันทำการ');
      setIdNumber('');
      setFullNameOnCard('');
      setBirthDate('');
      setIdCardImage(null);
      setSelfieImage(null);
      setEducationCertImage(null);
      setConsent(false);
      await load();
      await refreshMe();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <div className="page-loading">กำลังโหลดข้อมูลการยืนยันตัวตน...</div>;

  const sub = data?.submission;
  const canSubmit = data?.canSubmit;

  return (
    <div className="container profile-edit-page">
      <h1>ยืนยันตัวตนด้วยบัตรประชาชน</h1>
      <p className="dashboard-subtitle">
        ผู้ดูแลต้องผ่านการยืนยันตัวตนก่อนจึงจะรับงานและแสดงในผลค้นหาได้
      </p>

      <Banner type="error" onClose={() => setError('')}>{error}</Banner>
      <Banner type="success" onClose={() => setSuccess('')}>{success}</Banner>

      {/* สถานะปัจจุบัน */}
      <div className="card verif-status-card">
        <div className="verif-status-head">
          <span>สถานะปัจจุบัน</span>
          <StatusBadge status={data.verificationStatus} variant="verification" />
        </div>

        {!sub && (
          <p>คุณยังไม่ได้ส่งเอกสารยืนยันตัวตน กรุณากรอกข้อมูลและแนบเอกสารด้านล่าง</p>
        )}

        {sub && (
          <ul className="verif-detail-list">
            <li><span>เลขบัตรที่ส่งไว้</span><strong>{sub.idNumberMasked}</strong></li>
            <li><span>ชื่อบนบัตร</span><strong>{sub.fullNameOnCard}</strong></li>
            <li><span>วันที่ส่ง</span><strong>{new Date(sub.submittedAt).toLocaleString('th-TH')}</strong></li>
            <li><span>เอกสารแนบ</span><strong>{sub.files.length} ภาพ</strong></li>
            {sub.reviewedAt && (
              <li><span>วันที่ตรวจสอบ</span><strong>{new Date(sub.reviewedAt).toLocaleString('th-TH')}</strong></li>
            )}
          </ul>
        )}

        {sub?.status === 'pending' && (
          <Banner type="info">
            เอกสารของคุณอยู่ระหว่างการตรวจสอบ ทีมงานจะแจ้งผลภายใน 1-2 วันทำการ
          </Banner>
        )}
        {sub?.status === 'approved' && (
          <Banner type="success">
            ยืนยันตัวตนสำเร็จแล้ว บัญชีของคุณมีเครื่องหมาย "ยืนยันตัวตน" และรับงานได้ตามปกติ
          </Banner>
        )}
        {sub?.status === 'rejected' && (
          <Banner type="warning">
            <strong>เอกสารไม่ผ่านการตรวจสอบ</strong>
            <br />
            เหตุผล: {sub.rejectReason}
            <br />
            กรุณาแก้ไขตามคำแนะนำแล้วส่งเอกสารใหม่ด้านล่าง
          </Banner>
        )}
      </div>

      {/* ฟอร์มส่งเอกสาร */}
      {canSubmit && (
        <div className="card profile-section">
          <h2>{sub?.status === 'rejected' ? 'ส่งเอกสารใหม่' : 'ส่งเอกสารยืนยันตัวตน'}</h2>

          <form onSubmit={handleSubmit} className="form">
            <label className="form-field">
              <span>เลขประจำตัวประชาชน 13 หลัก</span>
              <input
                value={idNumber}
                onChange={(e) => setIdNumber(e.target.value.replace(/\D/g, '').slice(0, 13))}
                placeholder="X-XXXX-XXXXX-XX-X"
                inputMode="numeric"
                pattern="\d*"
                maxLength={13}
                required
              />
            </label>

            <label className="form-field">
              <span>ชื่อ-นามสกุล ตามที่ปรากฏบนบัตร</span>
              <input
                value={fullNameOnCard}
                onChange={(e) => setFullNameOnCard(e.target.value)}
                placeholder="กรอกให้ตรงกับบัตรทุกตัวอักษร"
                required
                minLength={2}
              />
            </label>

            <label className="form-field">
              <span>วันเกิด (ไม่บังคับ)</span>
              <input type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} />
            </label>

            <ImagePicker
              label={DOC_LABELS.id_card}
              hint="ถ่ายบัตรประชาชนตรง ๆ ให้เห็นข้อความ (ชื่อ-นามสกุล เลขบัตร) และรูปถ่ายบนบัตรชัดเจน ไม่มีแสงสะท้อนบัง"
              value={idCardImage}
              onChange={setIdCardImage}
              onError={setError}
              cameraFacing="environment"
            />

            <ImagePicker
              label={DOC_LABELS.selfie}
              hint="ถ่ายเห็นใบหน้าตรง ๆ ชัดเจน แสงพอดี ไม่สวมแว่นดำ/หมวก/หน้ากาก — AI จะเทียบกับรูปบนบัตร"
              value={selfieImage}
              onChange={setSelfieImage}
              onError={setError}
            />

            <ImagePicker
              label={DOC_LABELS.education_cert}
              hint="ถ่ายหรือแนบภาพใบจบการศึกษา/วุฒิการศึกษาให้เห็นข้อความชัดเจน ไม่มีแสงสะท้อนบัง"
              value={educationCertImage}
              onChange={setEducationCertImage}
              onError={setError}
              cameraFacing="environment"
            />

            <label className="checkbox-field consent-box">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              <span>
                ข้าพเจ้ายืนยันว่าเอกสารเป็นของข้าพเจ้าจริง และยินยอมให้ CareLink เก็บและใช้ข้อมูลนี้
                เพื่อการตรวจสอบตัวตนเท่านั้น โดยจะเปิดเผยเฉพาะเจ้าหน้าที่ผู้ตรวจสอบ
              </span>
            </label>

            <Banner type="info">
              เพื่อความปลอดภัย เอกสารของคุณจะถูกเก็บแยกจากหน้าเว็บสาธารณะ
              และเลขบัตรจะไม่ถูกแสดงบนโปรไฟล์ที่ผู้ใช้ทั่วไปมองเห็น
            </Banner>

            <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
              {submitting ? 'กำลังส่งเอกสาร...' : 'ส่งเอกสารเพื่อยืนยันตัวตน'}
            </button>
          </form>
        </div>
      )}

      <LicenseSection />
    </div>
  );
}
