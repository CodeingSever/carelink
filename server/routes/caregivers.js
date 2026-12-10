const express = require('express');
const repo = require('../repo');
const { haversineDistanceKm } = require('../utils/haversine');
const { publicCaregiver } = require('../utils/serialize');

const router = express.Router();

// GET /api/caregivers?q=&maxPrice=&verifiedOnly=&lat=&lng=&sortBy=distance|rating|price
router.get('/', async (req, res) => {
  const { q, maxPrice, verifiedOnly, lat, lng, sortBy } = req.query;

  const userLat = lat !== undefined ? parseFloat(lat) : null;
  const userLng = lng !== undefined ? parseFloat(lng) : null;
  const hasUserLocation = Number.isFinite(userLat) && Number.isFinite(userLng);

  // ค่าเริ่มต้น: แสดงเฉพาะผู้ดูแลที่ผ่านการอนุมัติแล้วเท่านั้น
  // (verifiedOnly=false ใช้เพื่อดูรายชื่อทั้งหมดในหน้าแอดมินเท่านั้น ไม่ใช้ในหน้าค้นหาของครอบครัว)
  const onlyVerified = verifiedOnly !== 'false';

  const profiles = await repo.listCaregiverProfiles({ approvedOnly: onlyVerified });
  let results = [];
  for (const profile of profiles) {
    const user = await repo.getUserById(profile.userId);
    if (!user) continue;
    const distanceKm = hasUserLocation ? haversineDistanceKm(userLat, userLng, user.lat, user.lng) : null;
    results.push({ user, profile, distanceKm });
  }

  if (q && q.trim()) {
    const term = q.trim().toLowerCase();
    results = results.filter(
      ({ user, profile }) =>
        user.name.toLowerCase().includes(term) ||
        profile.skills.some((s) => s.toLowerCase().includes(term))
    );
  }

  if (maxPrice !== undefined && maxPrice !== '') {
    const max = parseFloat(maxPrice);
    if (Number.isFinite(max)) {
      results = results.filter(({ profile }) => profile.hourlyRate <= max);
    }
  }

  if (sortBy === 'distance' && hasUserLocation) {
    results.sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity));
  } else if (sortBy === 'price') {
    results.sort((a, b) => a.profile.hourlyRate - b.profile.hourlyRate);
  } else {
    results.sort((a, b) => b.profile.ratingAvg - a.profile.ratingAvg);
  }

  res.json({
    caregivers: results.map(({ user, profile, distanceKm }) =>
      publicCaregiver(user, profile, {
        distanceKm: distanceKm !== null && distanceKm !== undefined ? Math.round(distanceKm * 10) / 10 : null,
      })
    ),
  });
});

router.get('/:id', async (req, res) => {
  const user = await repo.getUserById(req.params.id);
  const profile = await repo.getCaregiverProfile(req.params.id);
  if (!user || user.role !== 'caregiver' || !profile) {
    return res.status(404).json({ error: 'ไม่พบผู้ดูแลรายนี้' });
  }
  const { lat, lng } = req.query;
  const userLat = lat !== undefined ? parseFloat(lat) : null;
  const userLng = lng !== undefined ? parseFloat(lng) : null;
  const distanceKm =
    Number.isFinite(userLat) && Number.isFinite(userLng)
      ? haversineDistanceKm(userLat, userLng, user.lat, user.lng)
      : null;

  const reviewRows = await repo.listReviewsByCaregiver(user.id);
  const reviews = [];
  for (const r of reviewRows) {
    const family = await repo.getUserById(r.familyId);
    reviews.push({
      id: r.id,
      rating: r.rating,
      comment: r.comment,
      createdAt: r.createdAt,
      familyName: family ? family.name : 'ผู้ใช้งาน',
    });
  }

  res.json({
    caregiver: publicCaregiver(user, profile, {
      distanceKm: distanceKm !== null && distanceKm !== undefined ? Math.round(distanceKm * 10) / 10 : null,
    }),
    reviews,
  });
});

module.exports = router;
