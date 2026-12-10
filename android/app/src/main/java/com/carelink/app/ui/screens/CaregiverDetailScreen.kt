package com.carelink.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.carelink.app.data.AppViewModel
import com.carelink.app.data.Caregiver
import com.carelink.app.data.Review
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CaregiverDetailScreen(vm: AppViewModel, caregiverId: String, onBack: () -> Unit) {
    var caregiver by remember { mutableStateOf<Caregiver?>(null) }
    var reviews by remember { mutableStateOf(listOf<Review>()) }
    var loading by remember { mutableStateOf(true) }
    var loadError by remember { mutableStateOf("") }

    var date by remember { mutableStateOf("") }
    var startTime by remember { mutableStateOf("09:00") }
    var hours by remember { mutableStateOf(2) }
    var notes by remember { mutableStateOf("") }
    var bookingError by remember { mutableStateOf("") }
    var bookingSuccess by remember { mutableStateOf("") }
    var submitting by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val user by vm.user.collectAsState()

    LaunchedEffect(caregiverId) {
        try {
            val (c, r) = vm.api.caregiverDetail(caregiverId)
            caregiver = c
            reviews = r
        } catch (e: Exception) {
            loadError = e.message ?: "โหลดข้อมูลไม่สำเร็จ"
        } finally {
            loading = false
        }
    }

    Scaffold(topBar = {
        TopAppBar(title = { Text(caregiver?.name ?: "โปรไฟล์ผู้ดูแล") }, navigationIcon = {
            TextButton(onClick = onBack) { Text("←") }
        })
    }) { padding ->
        if (loading) {
            Box(Modifier.padding(padding).fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
            return@Scaffold
        }
        val c = caregiver
        if (c == null) {
            Box(Modifier.padding(padding).fillMaxSize(), contentAlignment = Alignment.Center) {
                Text(loadError.ifEmpty { "ไม่พบผู้ดูแลรายนี้" })
            }
            return@Scaffold
        }

        Column(
            Modifier
                .padding(padding)
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
        ) {
            Text("⭐ ${c.ratingAvg} (${c.ratingCount} รีวิว)", style = MaterialTheme.typography.bodyMedium)
            c.yearsExperience?.let { Text("🎓 ประสบการณ์ดูแลผู้สูงอายุ $it ปี", style = MaterialTheme.typography.bodyMedium) }
            Spacer2(8)
            Text(c.bio?.ifBlank { "ผู้ดูแลรายนี้ยังไม่ได้เพิ่มประวัติโดยย่อ" } ?: "ผู้ดูแลรายนี้ยังไม่ได้เพิ่มประวัติโดยย่อ")
            Spacer2(12)
            Text("ทักษะ", fontWeight = FontWeight.Bold)
            Text(c.skills.joinToString(" · "))
            Spacer2(12)
            Text("฿${c.hourlyRate.toInt()} / ชั่วโมง", style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.primary)
            Spacer2(16)
            HorizontalDivider()
            Spacer2(16)

            if (user?.role == "family") {
                Text("จองไมโครชิฟต์", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                Spacer2(10)
                if (bookingError.isNotEmpty()) { ErrorBanner(bookingError) { bookingError = "" }; Spacer2(8) }
                if (bookingSuccess.isNotEmpty()) { Text(bookingSuccess, color = MaterialTheme.colorScheme.primary); Spacer2(8) }

                OutlinedTextField(
                    date, { date = it }, label = { Text("วันที่ (YYYY-MM-DD)") },
                    placeholder = { Text("2026-09-15") },
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer2(10)
                OutlinedTextField(
                    startTime, { startTime = it }, label = { Text("เวลาเริ่ม (HH:MM)") },
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer2(10)
                Text("จำนวนชั่วโมง (ไมโครชิฟต์ 2-4 ชม.)")
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(2, 3, 4).forEach { h ->
                        FilterChip(selected = hours == h, onClick = { hours = h }, label = { Text("$h ชม.") })
                    }
                }
                Spacer2(10)
                OutlinedTextField(
                    notes, { notes = it }, label = { Text("หมายเหตุ (ไม่บังคับ)") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Text),
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer2(10)
                Text("ยอดชำระโดยประมาณ: ฿${(hours * c.hourlyRate).toInt()}", fontWeight = FontWeight.Bold)
                Spacer2(12)
                Button(
                    onClick = {
                        if (date.isBlank() || startTime.isBlank()) { bookingError = "กรุณากรอกวันที่และเวลาให้ครบ"; return@Button }
                        bookingError = ""; bookingSuccess = ""; submitting = true
                        scope.launch {
                            try {
                                vm.api.createBooking(c.id, date.trim(), startTime.trim(), hours, notes.trim())
                                bookingSuccess = "จองสำเร็จ! ตรวจสอบสถานะได้ที่แท็บ \"การจองของฉัน\""
                                notes = ""
                            } catch (e: Exception) {
                                bookingError = e.message ?: "จองไม่สำเร็จ"
                            } finally {
                                submitting = false
                            }
                        }
                    },
                    enabled = !submitting,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(if (submitting) "กำลังส่งคำขอจอง..." else "ยืนยันการจอง")
                }
            } else {
                Text("เฉพาะบัญชีครอบครัวเท่านั้นที่สามารถจองบริการได้", color = MaterialTheme.colorScheme.onSurfaceVariant)
            }

            Spacer2(20)
            Text("รีวิวจากครอบครัว (${reviews.size})", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            Spacer2(8)
            if (reviews.isEmpty()) {
                Text("ยังไม่มีรีวิว", color = MaterialTheme.colorScheme.onSurfaceVariant)
            } else {
                reviews.forEach { r ->
                    Column(Modifier.padding(vertical = 6.dp)) {
                        Text("⭐".repeat(r.rating) + " ${r.familyName}", fontWeight = FontWeight.Bold, style = MaterialTheme.typography.bodySmall)
                        Text(r.comment, style = MaterialTheme.typography.bodyMedium)
                    }
                    HorizontalDivider()
                }
            }
            Spacer2(24)
        }
    }
}
