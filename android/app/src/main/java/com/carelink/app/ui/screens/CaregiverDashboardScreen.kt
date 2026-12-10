package com.carelink.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.carelink.app.data.AppViewModel
import com.carelink.app.data.Booking
import kotlinx.coroutines.launch

@Composable
fun CaregiverDashboardScreen(vm: AppViewModel) {
    var bookings by remember { mutableStateOf(listOf<Booking>()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }
    var success by remember { mutableStateOf("") }
    val profile by vm.profile.collectAsState()
    val scope = rememberCoroutineScope()

    suspend fun load() {
        loading = true
        try {
            bookings = vm.api.myBookings()
        } catch (e: Exception) {
            error = e.message ?: "โหลดรายการจองไม่สำเร็จ"
        } finally {
            loading = false
        }
    }

    LaunchedEffect(Unit) {
        load()
        vm.refreshProfile()
    }

    val pending = bookings.filter { it.status == "pending" }
    val confirmed = bookings.filter { it.status in setOf("accepted", "completed") }
    val history = bookings.filter { it.status in setOf("paid", "declined", "cancelled") }
    val totalEarnings = bookings.filter { it.status == "paid" }.sumOf { it.caregiverPayout }
    val isApproved = profile?.verificationStatus == "approved"

    Column(Modifier.fillMaxSize().padding(16.dp)) {
        Text("แดชบอร์ดผู้ดูแล", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
        Spacer2(4)
        Text("จัดการคำขอจอง งานที่ยืนยันแล้ว และดูรายได้สะสมของคุณ", color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer2(10)

        if (!isApproved) {
            Surface(color = MaterialTheme.colorScheme.tertiaryContainer, shape = MaterialTheme.shapes.small, modifier = Modifier.fillMaxWidth()) {
                Text(
                    "บัญชีของคุณยังไม่ผ่านการยืนยันตัวตน คุณจะยังไม่สามารถรับงานได้จนกว่าจะได้รับการอนุมัติ",
                    Modifier.padding(12.dp),
                    style = MaterialTheme.typography.bodySmall,
                )
            }
            Spacer2(10)
        }

        if (error.isNotEmpty()) { ErrorBanner(error) { error = "" }; Spacer2(8) }
        if (success.isNotEmpty()) { Text(success, color = MaterialTheme.colorScheme.primary); Spacer2(8) }

        ElevatedCard(Modifier.fillMaxWidth()) {
            Row(Modifier.padding(16.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                Column { Text("รายได้สะสม", style = MaterialTheme.typography.labelSmall); Text("฿${totalEarnings.toInt()}", fontWeight = FontWeight.Bold) }
                Column { Text("ค่าบริการ/ชม.", style = MaterialTheme.typography.labelSmall); Text("฿${profile?.hourlyRate?.toInt() ?: 0}", fontWeight = FontWeight.Bold) }
            }
        }
        Spacer2(12)

        if (loading) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
        } else {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                item { Text("คำขอจองใหม่ที่รอตอบรับ", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold) }
                if (pending.isEmpty()) item { Text("ยังไม่มีคำขอจองใหม่", color = MaterialTheme.colorScheme.onSurfaceVariant) }
                items(pending) { b ->
                    BookingCard(b, subtitle = b.familyName) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(
                                onClick = {
                                    scope.launch {
                                        try { vm.api.bookingAction(b.id, "accept"); success = "รับงานสำเร็จ"; load() }
                                        catch (e: Exception) { error = e.message ?: "รับงานไม่สำเร็จ" }
                                    }
                                },
                                enabled = isApproved,
                            ) { Text("รับงาน") }
                            OutlinedButton(onClick = {
                                scope.launch {
                                    try { vm.api.bookingAction(b.id, "decline"); success = "ปฏิเสธงานแล้ว"; load() }
                                    catch (e: Exception) { error = e.message ?: "ดำเนินการไม่สำเร็จ" }
                                }
                            }) { Text("ปฏิเสธ") }
                        }
                    }
                }

                item { Spacer2(8); Text("งานที่ยืนยันแล้ว", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold) }
                if (confirmed.isEmpty()) item { Text("ยังไม่มีงานที่ยืนยัน", color = MaterialTheme.colorScheme.onSurfaceVariant) }
                items(confirmed) { b ->
                    BookingCard(b, subtitle = b.familyName) {
                        if (b.status == "accepted") {
                            Button(onClick = {
                                scope.launch {
                                    try { vm.api.bookingAction(b.id, "complete"); success = "ทำเครื่องหมายว่าเสร็จสิ้นแล้ว"; load() }
                                    catch (e: Exception) { error = e.message ?: "ดำเนินการไม่สำเร็จ" }
                                }
                            }) { Text("✔ ทำเครื่องหมายว่าเสร็จแล้ว") }
                        } else {
                            Text("รอครอบครัวชำระเงิน", style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }

                item { Spacer2(8); Text("ประวัติงาน", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold) }
                items(history) { b -> BookingCard(b, subtitle = b.familyName) {} }
                item { Spacer2(24) }
            }
        }
    }
}
