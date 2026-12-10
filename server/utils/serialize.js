function publicUser(user) {
  if (!user) return null;
  // googleSub / facebookId เป็นรหัสภายในที่ใช้ผูกบัญชี ไม่ควรส่งออกไปนอกเซิร์ฟเวอร์
  const { passwordHash, googleSub, facebookId, ...rest } = user;
  return {
    ...rest,
    // บอกหน้าเว็บว่าบัญชีนี้เข้าสู่ระบบด้วยวิธีไหนได้บ้าง
    hasPassword: !!passwordHash,
    hasGoogle: !!googleSub,
    hasFacebook: !!facebookId,
  };
}

function publicCaregiver(user, profile, extra = {}) {
  if (!user || !profile) return null;
  return {
    id: user.id,
    name: user.name,
    address: user.address,
    lat: user.lat,
    lng: user.lng,
    skills: profile.skills,
    hourlyRate: profile.hourlyRate,
    bio: profile.bio,
    yearsExperience: profile.yearsExperience,
    verified: profile.verified,
    verificationStatus: profile.verificationStatus,
    ratingAvg: profile.ratingAvg,
    ratingCount: profile.ratingCount,
    level: profile.level,
    createdAt: user.createdAt,
    ...extra,
  };
}

module.exports = { publicUser, publicCaregiver };
