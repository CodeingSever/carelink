package com.carelink.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.carelink.app.data.AppViewModel
import com.carelink.app.data.Booking
import kotlinx.coroutines.launch

@Composable
fun FamilyDashboardScreen(vm: AppViewModel) {
    var bookings by remember { mutableStateOf(listOf<Booking>()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }
    var success by remember { mutableStateOf("") }
    var payTarget by remember { mutableStateOf<Booking?>(null) }
    var reviewTarget by remember { mutableStateOf<Booking?>(null) }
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

    LaunchedEffect(Unit) { load() }

    val active = bookings.filter { it.status in setOf("pending", "accepted", "completed") }
    val history = bookings.filter { it.status in setOf("paid", "declined", "cancelled") }

    Column(Modifier.fillMaxSize().padding(16.dp)) {
        Text("แดชบอร์ดครอบครัว", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
        Spacer2(4)
        Text("ติดตามสถานะการจอง ชำระเงิน และรีวิวผู้ดูแลของคุณ", color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer2(12)
        if (error.isNotEmpty()) { ErrorBanner(error) { error = "" }; Spacer2(8) }
        if (success.isNotEmpty()) { Text(success, color = MaterialTheme.colorScheme.primary); Spacer2(8) }

        if (loading) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
        } else if (bookings.isEmpty()) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text("คุณยังไม่มีการจอง") }
        } else {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                item { Text("กำลังดำเนินการ", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold) }
                items(active) { b ->
                    BookingCard(b, subtitle = b.caregiverName) {
                        Column {
                            if (b.status == "pending" || b.status == "accepted") {
                                OutlinedButton(onClick = {
                                    scope.launch {
                                        try { vm.api.bookingAction(b.id, "cancel"); success = "ยกเลิกการจองแล้ว"; load() }
                                        catch (e: Exception) { error = e.message ?: "ยกเลิกไม่สำเร็จ" }
                                    }
                                }) { Text("ยกเลิกการจอง") }
                            }
                            if (b.status == "completed") {
                                Button(onClick = { payTarget = b }) { Text("💳 ชำระเงิน") }
                            }
                        }
                    }
                }
                item { Spacer2(8); Text("ประวัติการจอง", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold) }
                items(history) { b ->
                    BookingCard(b, subtitle = b.caregiverName) {
                        if (b.status == "paid" && !b.alreadyReviewed) {
                            OutlinedButton(onClick = { reviewTarget = b }) { Text("⭐ ให้คะแนนบริการ") }
                        }
                        if (b.status == "paid" && b.alreadyReviewed) {
                            Text("คุณได้รีวิวการจองนี้แล้ว", style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
                item { Spacer2(24) }
            }
        }
    }

    payTarget?.let { b ->
        PayDialog(
            booking = b,
            onDismiss = { payTarget = null },
            onPay = { number, expiry, cvv, holder ->
                scope.launch {
                    try {
                        vm.api.payWithCard(b.id, number, expiry, cvv, holder)
                        success = "ชำระเงินสำเร็จ ขอบคุณที่ใช้บริการ CareLink"
                        payTarget = null
                        load()
                    } catch (e: Exception) {
                        error = e.message ?: "ชำระเงินไม่สำเร็จ"
                        payTarget = null
                    }
                }
            },
        )
    }

    reviewTarget?.let { b ->
        ReviewDialog(
            onDismiss = { reviewTarget = null },
            onSubmit = { rating, comment ->
                scope.launch {
                    try {
                        vm.api.submitReview(b.id, rating, comment)
                        success = "ขอบคุณสำหรับรีวิว!"
                        reviewTarget = null
                        load()
                    } catch (e: Exception) {
                        error = e.message ?: "ส่งรีวิวไม่สำเร็จ"
                        reviewTarget = null
                    }
                }
            },
        )
    }
}

@Composable
fun BookingCard(b: Booking, subtitle: String, actions: @Composable ColumnScope.() -> Unit) {
    ElevatedCard(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(subtitle, fontWeight = FontWeight.Bold)
                    Text("${b.date} เวลา ${b.startTime} น. · ${b.hours} ชม.", style = MaterialTheme.typography.bodySmall)
                }
                AssistChip(onClick = {}, enabled = false, label = { Text(b.statusLabel) })
            }
            if (b.autoAccepted) {
                Spacer2(4)
                AssistChip(onClick = {}, enabled = false, label = { Text("🤖 AI ตอบรับให้อัตโนมัติ") })
            }
            if (!b.notes.isNullOrBlank()) {
                Spacer2(4)
                Text("หมายเหตุ: ${b.notes}", style = MaterialTheme.typography.bodySmall)
            }
            Spacer2(6)
            Text("ยอดรวม ฿${b.amount.toInt()}", fontWeight = FontWeight.Bold)
            Spacer2(8)
            Column(content = actions)
        }
    }
}

@Composable
fun PayDialog(booking: Booking, onDismiss: () -> Unit, onPay: (String, String, String, String) -> Unit) {
    var number by remember { mutableStateOf("4242 4242 4242 4242") }
    var expiry by remember { mutableStateOf("12/29") }
    var cvv by remember { mutableStateOf("123") }
    var holder by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("ชำระเงิน ฿${booking.amount.toInt()}") },
        text = {
            Column {
                Text("ระบบจำลองการชำระเงิน — ไม่มีการตัดเงินจริง", style = MaterialTheme.typography.bodySmall)
                Spacer2(8)
                OutlinedTextField(holder, { holder = it }, label = { Text("ชื่อผู้ถือบัตร") }, modifier = Modifier.fillMaxWidth())
                Spacer2(8)
                OutlinedTextField(number, { number = it }, label = { Text("หมายเลขบัตร") }, modifier = Modifier.fillMaxWidth())
                Spacer2(8)
                Row {
                    OutlinedTextField(expiry, { expiry = it }, label = { Text("MM/YY") }, modifier = Modifier.weight(1f))
                    Spacer(Modifier.width(8.dp))
                    OutlinedTextField(
                        cvv, { cvv = it }, label = { Text("CVV") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        },
        confirmButton = {
            TextButton(onClick = { onPay(number, expiry, cvv, holder.ifBlank { "CareLink User" }) }) { Text("ชำระเงิน") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("ยกเลิก") } },
    )
}

@Composable
fun ReviewDialog(onDismiss: () -> Unit, onSubmit: (Int, String) -> Unit) {
    var rating by remember { mutableStateOf(5) }
    var comment by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("ให้คะแนนบริการ") },
        text = {
            Column {
                Row {
                    (1..5).forEach { i ->
                        TextButton(onClick = { rating = i }) { Text(if (i <= rating) "⭐" else "☆") }
                    }
                }
                OutlinedTextField(comment, { comment = it }, label = { Text("ความคิดเห็น") }, modifier = Modifier.fillMaxWidth())
            }
        },
        confirmButton = {
            TextButton(onClick = { if (comment.trim().length >= 2) onSubmit(rating, comment.trim()) }) { Text("ส่งรีวิว") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("ยกเลิก") } },
    )
}
