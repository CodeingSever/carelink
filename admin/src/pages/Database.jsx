import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { connectStream } from '../lib/liveStream';
import Banner from '@shared/components/Banner';
import EmptyState from '@shared/components/EmptyState';

function formatCell(value, column) {
  if (value === null || value === undefined) return <span className="cell-null">NULL</span>;
  if (column.hidden) return <span className="cell-hidden">{value}</span>;
  if (column.masked) return <span className="cell-masked mono">{value}</span>;

  const str = String(value);

  // แปลงเวลา ISO ให้อ่านง่าย
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(str)) {
    return <span title={str}>{new Date(str).toLocaleString('th-TH')}</span>;
  }
  // แสดง JSON array (เช่น skills) เป็น chip
  if (str.startsWith('[') && str.endsWith(']')) {
    try {
      const arr = JSON.parse(str);
      if (Array.isArray(arr)) {
        return arr.length === 0 ? (
          <span className="cell-null">[]</span>
        ) : (
          <span className="cell-chips">
            {arr.map((item, i) => (
              <span key={i} className="skill-chip">{String(item)}</span>
            ))}
          </span>
        );
      }
    } catch {
      /* ไม่ใช่ JSON ก็แสดงเป็นข้อความปกติ */
    }
  }
  if (str.length > 90) {
    return <span title={str}>{str.slice(0, 90)}…</span>;
  }
  return str;
}

export default function Database() {
  const [tables, setTables] = useState([]);
  const [active, setActive] = useState(null);
  const [data, setData] = useState(null);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('');
  const [dir, setDir] = useState('desc');
  const [showSchema, setShowSchema] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [live, setLive] = useState('connecting');
  const [paused, setPaused] = useState(false);
  const [feed, setFeed] = useState([]);
  const [flash, setFlash] = useState({});
  const [confirmDelete, setConfirmDelete] = useState(null); // แถวผู้ใช้ที่กำลังจะลบ
  const [selected, setSelected] = useState([]);            // id ที่ติ๊กเลือกไว้
  const [bulkMode, setBulkMode] = useState(null);          // 'selected' | 'all'
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [success, setSuccess] = useState('');
  const loadRef = useRef(null);
  const pausedRef = useRef(false);
  const activeRef = useRef(null);

  // โหลดรายชื่อตารางครั้งเดียว
  useEffect(() => {
    api
      .get('/admin/db/tables')
      .then((res) => {
        setTables(res.tables);
        setActive((cur) => cur || res.tables[0]?.name || null);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  // หน่วงการค้นหาเพื่อไม่ยิง API ทุกตัวอักษร
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(q);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const loadTable = useCallback(async () => {
    if (!active) return;
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(page), limit: '25' });
      if (search) params.set('q', search);
      if (sort) {
        params.set('sort', sort);
        params.set('dir', dir);
      }
      const res = await api.get(`/admin/db/tables/${active}?${params}`);
      setData(res);
      if (!sort) setSort(res.sort);
    } catch (err) {
      setError(err.message);
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [active, page, search, sort, dir]);

  useEffect(() => {
    loadTable();
  }, [loadTable]);

  // เปลี่ยนตาราง/หน้า/คำค้น แล้วล้างรายการที่เลือกไว้ กันลบผิดคน
  useEffect(() => { setSelected([]); }, [active, page, search]);

  // เก็บค่าล่าสุดไว้ใน ref เพื่อให้ stream ที่เชื่อมครั้งเดียวเรียกใช้ค่าปัจจุบันได้
  useEffect(() => { loadRef.current = loadTable; }, [loadTable]);
  useEffect(() => { pausedRef.current = paused; }, [paused]);
  useEffect(() => { activeRef.current = active; }, [active]);

  // ---------- เชื่อมต่อสตรีมแบบ real-time (ครั้งเดียวตลอดอายุหน้า) ----------
  useEffect(() => {
    const applyCounts = (counts) => {
      if (!counts) return;
      setTables((prev) =>
        prev.map((t) => (counts[t.name] !== undefined ? { ...t, rowCount: counts[t.name] } : t))
      );
    };

    const stop = connectStream(
      '/admin/db/stream',
      (event, data) => {
        if (pausedRef.current) return;

        if (event === 'snapshot') {
          applyCounts(data.counts);
          return;
        }
        if (event !== 'change') return;

        applyCounts(data.counts);

        // ไฮไลต์ตารางที่เพิ่งเปลี่ยนสั้น ๆ
        if (data.table && data.table !== '*') {
          setFlash((f) => ({ ...f, [data.table]: Date.now() }));
          setTimeout(() => setFlash((f) => {
            const next = { ...f };
            delete next[data.table];
            return next;
          }), 1500);
        }

        setFeed((f) => [{ ...data, key: `${data.at}-${Math.random()}` }, ...f].slice(0, 12));

        // ถ้าตารางที่กำลังดูอยู่มีการเปลี่ยนแปลง ให้โหลดข้อมูลใหม่
        if (data.table === activeRef.current || data.table === '*') {
          loadRef.current?.();
        }
      },
      setLive
    );
    return stop;
  }, []);

  const selectTable = (name) => {
    setActive(name);
    setPage(1);
    setQ('');
    setSearch('');
    setSort('');
    setDir('desc');
    setShowSchema(false);
  };

  const toggleSort = (col) => {
    if (sort === col) {
      setDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSort(col);
      setDir('asc');
    }
    setPage(1);
  };

  // ลบผู้ใช้ 1 คน พร้อมข้อมูลที่ผูกอยู่ (การจอง/รีวิว/คำขอยืนยันตัวตน)
  const toggleRow = (id) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const toggleAllOnPage = () => {
    const ids = (data?.rows || []).map((r) => r.id);
    setSelected((prev) => (ids.every((i) => prev.includes(i)) ? prev.filter((i) => !ids.includes(i)) : [...new Set([...prev, ...ids])]));
  };

  // ลบหลายคนพร้อมกัน — 'selected' = เฉพาะที่ติ๊ก, 'all' = ทุกคนในระบบ
  const handleBulkDelete = async () => {
    setDeleting(true);
    setError('');
    setSuccess('');
    try {
      const body = bulkMode === 'all' ? { all: true } : { ids: selected };
      const res = await api.post('/admin/db/users/bulk-delete', body);
      const t = res.totals;
      let msg = `ลบผู้ใช้ ${t.users} บัญชีแล้ว (การจอง ${t.bookings}, คำขอยืนยันตัวตน ${t.verificationSubmissions}, ไฟล์ ${t.files})`;
      if (res.skipped?.length) {
        msg += ` — ข้าม ${res.skipped.length} บัญชี: ` + res.skipped.map((x) => `${x.name || x.id} (${x.reason})`).join(', ');
      }
      setSuccess(msg);
      setBulkMode(null);
      setConfirmText('');
      setSelected([]);
      await loadTable();
    } catch (err) {
      setError(err.message);
    } finally {
      setDeleting(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    setError('');
    setSuccess('');
    try {
      const res = await api.del(`/admin/db/users/${confirmDelete.id}`);
      const a = res.alsoRemoved || {};
      setSuccess(
        `ลบ "${res.deleted.name}" แล้ว` +
          (a.bookings || a.verificationSubmissions
            ? ` (ลบการจอง ${a.bookings} รายการ, คำขอยืนยันตัวตน ${a.verificationSubmissions} รายการด้วย)`
            : '')
      );
      setConfirmDelete(null);
      await loadTable();
    } catch (err) {
      setError(err.message);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <h1>ฐานข้อมูล</h1>
      <p className="dashboard-subtitle">
        เปิดดูข้อมูลดิบในทุกตาราง (อ่านอย่างเดียว — แก้ไขข้อมูลจากหน้านี้ไม่ได้)
      </p>

      <Banner type="error" onClose={() => setError('')}>{error}</Banner>
      <Banner type="success" onClose={() => setSuccess('')}>{success}</Banner>

      <div className="live-bar">
        <span className={`live-dot live-${live}`} aria-hidden="true" />
        <span className="live-text">
          {live === 'live' && !paused && 'อัปเดตสด — ข้อมูลเปลี่ยนเมื่อไรหน้านี้อัปเดตทันที'}
          {live === 'live' && paused && 'หยุดรับข้อมูลสดชั่วคราว'}
          {live === 'connecting' && 'กำลังเชื่อมต่อสตรีม...'}
          {live === 'error' && 'สตรีมหลุด กำลังเชื่อมต่อใหม่อัตโนมัติ...'}
        </span>
        <button className="btn btn-outline btn-sm" onClick={() => setPaused((p) => !p)}>
          {paused ? '▶︎ เล่นต่อ' : '⏸ หยุดชั่วคราว'}
        </button>
        <button className="btn btn-outline btn-sm" onClick={() => loadTable()}>
          ↻ รีเฟรช
        </button>
      </div>

      {feed.length > 0 && (
        <details className="live-feed" open>
          <summary>กิจกรรมล่าสุด ({feed.length})</summary>
          <ul>
            {feed.map((f) => (
              <li key={f.key}>
                <span className="feed-time">{new Date(f.at).toLocaleTimeString('th-TH')}</span>
                <span className={`feed-action feed-${f.action}`}>
                  {f.action === 'insert' ? 'เพิ่ม' : f.action === 'update' ? 'แก้ไข'
                    : f.action === 'external' ? 'แก้จากนอกแอป' : f.action}
                </span>
                <code>{f.table === '*' ? 'ฐานข้อมูล' : f.table}</code>
                <span className="feed-detail">
                  {Object.entries(f.detail || {}).map(([k, v]) => `${k}=${v}`).join(' · ')}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {/* เลือกตาราง */}
      <div className="db-table-picker">
        {tables.map((t) => (
          <button
            key={t.name}
            className={`db-table-btn ${active === t.name ? 'active' : ''} ${flash[t.name] ? 'flash' : ''}`}
            onClick={() => selectTable(t.name)}
            title={t.desc}
          >
            <span className="db-table-icon" aria-hidden="true">{t.icon}</span>
            <span className="db-table-name">{t.label}</span>
            <span className="db-table-count">{t.rowCount}</span>
          </button>
        ))}
      </div>

      {data && (
        <>
          <div className="db-toolbar">
            <div className="db-toolbar-info">
              <strong className="mono">{data.table}</strong>
              <span>{data.meta.desc}</span>
            </div>
            <input
              className="search-input db-search"
              placeholder="ค้นหาในตารางนี้..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <button className="btn btn-outline btn-sm" onClick={() => setShowSchema((v) => !v)}>
              {showSchema ? 'ซ่อนโครงสร้าง' : '🗂 ดูโครงสร้าง'}
            </button>
          </div>

          {showSchema && (
            <div className="table-wrap db-schema">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>คอลัมน์</th>
                    <th>ชนิดข้อมูล</th>
                    <th>ห้ามว่าง</th>
                    <th>Primary Key</th>
                    <th>หมายเหตุ</th>
                  </tr>
                </thead>
                <tbody>
                  {data.columns.map((c) => (
                    <tr key={c.name}>
                      <td className="mono">{c.name}</td>
                      <td className="mono">{c.type}</td>
                      <td>{c.notnull ? '✔' : ''}</td>
                      <td>{c.pk ? '🔑' : ''}</td>
                      <td>
                        {c.hidden && <span className="match-warn">ซ่อนค่าจริง</span>}
                        {c.masked && <span className="match-warn">ปิดบังบางส่วน</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {loading ? (
            <div className="page-loading">กำลังโหลดข้อมูล...</div>
          ) : data.rows.length === 0 ? (
            <EmptyState
              icon="🔍"
              title={search ? 'ไม่พบข้อมูลที่ตรงกับคำค้นหา' : 'ตารางนี้ยังไม่มีข้อมูล'}
              description={search ? `ไม่พบ "${search}" ในตาราง ${data.table}` : undefined}
            />
          ) : (
            <>
              {data.table === 'users' && (
                <div className="db-bulk-bar">
                  <span className="db-bulk-count">
                    {selected.length > 0 ? `เลือกไว้ ${selected.length} บัญชี` : 'ติ๊กเลือกเพื่อลบหลายคนพร้อมกัน'}
                  </span>
                  <div className="db-bulk-actions">
                    <button
                      className="btn-danger-sm"
                      disabled={selected.length === 0}
                      onClick={() => setBulkMode('selected')}
                    >
                      🗑 ลบที่เลือก ({selected.length})
                    </button>
                    <button className="btn-danger-outline" onClick={() => setBulkMode('all')}>
                      ⚠️ ลบผู้ใช้ทั้งหมด ({data.total})
                    </button>
                  </div>
                </div>
              )}

              <div className="table-wrap">
                <table className="data-table db-data-table">
                  <thead>
                    <tr>
                      {data.table === 'users' && (
                        <th className="db-th-check">
                          <input
                            type="checkbox"
                            aria-label="เลือกทั้งหน้า"
                            checked={data.rows.length > 0 && data.rows.every((r) => selected.includes(r.id))}
                            onChange={toggleAllOnPage}
                          />
                        </th>
                      )}
                      {data.columns.map((c) => (
                        <th
                          key={c.name}
                          className="db-th"
                          onClick={() => toggleSort(c.name)}
                          title={`${c.type} — คลิกเพื่อเรียงลำดับ`}
                        >
                          {c.pk && <span aria-hidden="true">🔑 </span>}
                          {c.name}
                          {data.sort === c.name && (
                            <span className="db-sort-arrow">{data.dir === 'asc' ? '▲' : '▼'}</span>
                          )}
                        </th>
                      ))}
                      {data.table === 'users' && <th className="db-th-action">จัดการ</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((row, i) => (
                      <tr key={i} className={selected.includes(row.id) ? 'db-row-selected' : ''}>
                        {data.table === 'users' && (
                          <td className="db-td-check">
                            <input
                              type="checkbox"
                              aria-label={`เลือก ${row.name}`}
                              checked={selected.includes(row.id)}
                              onChange={() => toggleRow(row.id)}
                            />
                          </td>
                        )}
                        {data.columns.map((c) => (
                          <td key={c.name}>{formatCell(row[c.name], c)}</td>
                        ))}
                        {data.table === 'users' && (
                          <td className="db-td-action">
                            <button
                              className="btn-danger-sm"
                              onClick={() => setConfirmDelete(row)}
                              title={`ลบ ${row.name}`}
                            >
                              🗑 ลบ
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="db-pagination">
                <span className="db-page-info">
                  แสดง {(data.page - 1) * data.limit + 1}–
                  {Math.min(data.page * data.limit, data.total)} จาก {data.total} แถว
                </span>
                <div className="db-page-buttons">
                  <button
                    className="btn btn-outline btn-sm"
                    disabled={data.page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                  >
                    ← ก่อนหน้า
                  </button>
                  <span className="db-page-current">
                    หน้า {data.page} / {data.totalPages}
                  </span>
                  <button
                    className="btn btn-outline btn-sm"
                    disabled={data.page >= data.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    ถัดไป →
                  </button>
                </div>
              </div>
            </>
          )}
        </>
      )}

      {loading && !data && <div className="page-loading">กำลังโหลด...</div>}

      {confirmDelete && (
        <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && !deleting && setConfirmDelete(null)}>
          <div className="modal db-delete-modal">
            <h2 className="modal-title">⚠️ ยืนยันการลบผู้ใช้</h2>
            <p className="modal-sub">
              กำลังจะลบ <strong>{confirmDelete.name}</strong> ({confirmDelete.role}) — เบอร์ {confirmDelete.phone || '—'}
            </p>
            <div className="db-delete-warning">
              ข้อมูลที่ผูกกับผู้ใช้รายนี้จะถูกลบไปด้วยทั้งหมด ได้แก่ การจอง รีวิว การชำระเงิน
              คำขอยืนยันตัวตน และไฟล์ภาพเอกสาร <strong>การลบนี้กู้คืนไม่ได้</strong>
            </div>
            <div className="payment-form-actions">
              <button className="btn btn-outline btn-sm" disabled={deleting} onClick={() => setConfirmDelete(null)}>
                ยกเลิก
              </button>
              <button className="btn-danger-sm" disabled={deleting} onClick={handleDelete}>
                {deleting ? 'กำลังลบ...' : 'ลบถาวร'}
              </button>
            </div>
          </div>
        </div>
      )}

      {bulkMode && (
        <div className="modal-overlay" onClick={(e) => e.target === e.currentTarget && !deleting && (setBulkMode(null), setConfirmText(''))}>
          <div className="modal db-delete-modal">
            <h2 className="modal-title">
              {bulkMode === 'all' ? '🚨 ลบผู้ใช้ทั้งหมด' : `⚠️ ลบผู้ใช้ ${selected.length} บัญชี`}
            </h2>
            <p className="modal-sub">
              {bulkMode === 'all'
                ? `กำลังจะลบผู้ใช้ทุกบัญชีในระบบ (${data?.total ?? 0} คน)`
                : `กำลังจะลบผู้ใช้ที่เลือกไว้ ${selected.length} บัญชี`}
            </p>
            <div className="db-delete-warning">
              ข้อมูลที่ผูกกับบัญชีเหล่านี้จะถูกลบทั้งหมด — การจอง รีวิว การชำระเงิน คำขอยืนยันตัวตน
              และไฟล์ภาพบัตรประชาชนบนดิสก์ <strong>การลบนี้กู้คืนไม่ได้</strong>
              <br />
              <span className="db-delete-note">
                ระบบจะข้ามบัญชีของคุณเอง และคงผู้ดูแลระบบไว้อย่างน้อย 1 บัญชีเสมอ
              </span>
            </div>

            {bulkMode === 'all' && (
              <label className="form-field db-confirm-field">
                <span>พิมพ์คำว่า <strong>ลบทั้งหมด</strong> เพื่อยืนยัน</span>
                <input
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder="ลบทั้งหมด"
                  autoFocus
                />
              </label>
            )}

            <div className="payment-form-actions">
              <button
                className="btn btn-outline btn-sm"
                disabled={deleting}
                onClick={() => { setBulkMode(null); setConfirmText(''); }}
              >
                ยกเลิก
              </button>
              <button
                className="btn-danger-sm"
                disabled={deleting || (bulkMode === 'all' && confirmText.trim() !== 'ลบทั้งหมด')}
                onClick={handleBulkDelete}
              >
                {deleting ? 'กำลังลบ...' : 'ลบถาวร'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
