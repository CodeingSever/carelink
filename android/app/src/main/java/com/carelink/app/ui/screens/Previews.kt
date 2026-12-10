package com.carelink.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.carelink.app.data.Booking
import com.carelink.app.data.Caregiver
import com.carelink.app.ui.theme.CareLinkTheme

// ----------------------------------------------------------------------------------
// พรีวิวหน้าจอ CareLink — เรนเดอร์ตรงในแถบ "Split"/"Design" ของ Android Studio ได้เลย
// โดยไม่ต้องรันบนอีมูเลเตอร์หรือมือถือจริงเลย (Compose Preview ใช้ layoutlib จำลองในตัว IDE)
// วิธีดู: เปิดไฟล์นี้ใน Android Studio แล้วกดปุ่ม "Split" หรือ "Design" มุมขวาบนของหน้าต่างโค้ด
// ----------------------------------------------------------------------------------

private val sampleCaregivers = listOf(
    Caregiver(
        id = "user_5", name = "มาลี รักงาน", address = "บางนา กรุงเทพฯ",
        skills = listOf("ดูแลผู้สูงอายุติดเตียง", "ทำแผล/พลิกตัว"), hourlyRate = 220.0,
        bio = "มีประสบการณ์ดูแลผู้สูงอายุติดเตียงมากว่า 8 ปี", yearsExperience = 8,
        verified = true, verificationStatus = "approved", ratingAvg = 4.8, ratingCount = 24, distanceKm = 1.3,
    ),
    Caregiver(
        id = "user_6", name = "สมพงษ์ ยิ้มแย้ม", address = "ลาดพร้าว กรุงเทพฯ",
        skills = listOf("พาไปหาหมอ", "ดูแลผู้ป่วยอัลไซเมอร์"), hourlyRate = 180.0,
        bio = "อดีตผู้ช่วยพยาบาล ใจเย็น พูดคุยเป็นเพื่อนได้ดี", yearsExperience = 5,
        verified = true, verificationStatus = "approved", ratingAvg = 4.5, ratingCount = 12, distanceKm = 2.7,
    ),
    Caregiver(
        id = "user_9", name = "กัญญา แสงทอง", address = "บางกะปิ กรุงเทพฯ",
        skills = listOf("ทำอาหารเพื่อสุขภาพ", "ทำความสะอาดบ้าน"), hourlyRate = 150.0,
        bio = null, yearsExperience = 3,
        verified = false, verificationStatus = "pending", ratingAvg = 0.0, ratingCount = 0, distanceKm = 4.1,
    ),
)

private val sampleBooking = Booking(
    id = "booking_1", familyId = "user_2", caregiverId = "user_5",
    date = "2026-09-15", startTime = "10:00", hours = 2.0,
    notes = "ผู้สูงอายุมีอาการเบาหวาน ต้องดูแลเรื่องอาหาร",
    amount = 440.0, commission = 52.8, caregiverPayout = 387.2,
    status = "accepted", familyName = "สมศรี ใจดี", caregiverName = "มาลี รักงาน",
    alreadyReviewed = false, autoAccepted = true,
)

@Preview(showBackground = true, name = "หน้าล็อกอิน (mockup)")
@Composable
fun LoginScreenPreview() {
    CareLinkTheme {
        var phone by remember { mutableStateOf("") }
        var password by remember { mutableStateOf("") }
        Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
            Column(Modifier.padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Spacer2(32)
                Text("🌿", fontSize = 48.sp)
                Text("CareLink", fontSize = 32.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
                Text("ผู้ดูแลที่ไว้ใจได้ ใกล้บ้านคุณ", color = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer2(24)
                OutlinedTextField(phone, { phone = it }, label = { Text("เบอร์โทรศัพท์") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone), modifier = Modifier.fillMaxWidth())
                Spacer2(10)
                OutlinedTextField(password, { password = it }, label = { Text("รหัสผ่าน") }, visualTransformation = PasswordVisualTransformation(), modifier = Modifier.fillMaxWidth())
                Spacer2(16)
                Button(onClick = {}, modifier = Modifier.fillMaxWidth()) { Text("เข้าสู่ระบบ") }
                Spacer2(16)
                TextButton(onClick = {}) { Text("ยังไม่มีบัญชี? สมัครสมาชิก") }
            }
        }
    }
}

@Preview(showBackground = true, name = "รายการค้นหาผู้ดูแล (mockup)")
@Composable
fun SearchScreenPreview() {
    CareLinkTheme {
        Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
            Column(Modifier.padding(16.dp)) {
                Text("ค้นหาผู้ดูแลผู้สูงอายุใกล้บ้านคุณ", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                Spacer2(4)
                Text("เลือกผู้ดูแลตามทักษะ งบประมาณ และความไว้ใจในชุมชนของคุณ", color = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer2(12)
                LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    items(sampleCaregivers) { c -> CaregiverCard(c) {} }
                }
            }
        }
    }
}

@Preview(showBackground = true, name = "การ์ดผู้ดูแล 1 ใบ")
@Composable
fun CaregiverCardPreview() {
    CareLinkTheme { Surface(color = MaterialTheme.colorScheme.background) { CaregiverCard(sampleCaregivers[0]) {} } }
}

@Preview(showBackground = true, name = "การ์ดรายการจอง (AI ตอบรับอัตโนมัติ)")
@Composable
fun BookingCardPreview() {
    CareLinkTheme {
        Surface(color = MaterialTheme.colorScheme.background) {
            BookingCard(sampleBooking, subtitle = sampleBooking.caregiverName) {
                Button(onClick = {}) { Text("✔ ทำเครื่องหมายว่าเสร็จแล้ว") }
            }
        }
    }
}

@Preview(showBackground = true, name = "หน้าชำระเงิน (mockup)")
@Composable
fun PayDialogPreview() {
    CareLinkTheme { PayDialog(booking = sampleBooking, onDismiss = {}, onPay = { _, _, _, _ -> }) }
}
