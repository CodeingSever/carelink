package com.carelink.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.carelink.app.data.AppViewModel

@Composable
fun ProfileScreen(vm: AppViewModel) {
    val user by vm.user.collectAsState()
    val profile by vm.profile.collectAsState()
    var showServerDialog by remember { mutableStateOf(false) }

    Column(Modifier.fillMaxSize().padding(16.dp)) {
        Text("โปรไฟล์ของฉัน", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
        Spacer2(16)
        ElevatedCard(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(16.dp)) {
                Text(user?.name ?: "", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                Text(user?.roleLabel ?: "", color = MaterialTheme.colorScheme.primary)
                Spacer2(8)
                user?.phone?.let { Text("เบอร์โทรศัพท์: $it") }
                user?.address?.takeIf { it.isNotBlank() }?.let { Text("ที่อยู่: $it") }
                profile?.let {
                    Spacer2(8)
                    Text("สถานะยืนยันตัวตน: ${statusLabel(it.verificationStatus)}")
                    Text("ค่าบริการ: ฿${it.hourlyRate.toInt()} / ชม.")
                }
            }
        }
        Spacer2(16)
        OutlinedButton(onClick = { showServerDialog = true }, modifier = Modifier.fillMaxWidth()) {
            Text("⚙ ตั้งค่าที่อยู่เซิร์ฟเวอร์")
        }
        Spacer2(8)
        Button(onClick = { vm.logout() }, modifier = Modifier.fillMaxWidth()) {
            Text("ออกจากระบบ")
        }
    }

    if (showServerDialog) {
        ServerSettingsDialog(vm, onDismiss = { showServerDialog = false })
    }
}

private fun statusLabel(s: String) = when (s) {
    "approved" -> "ผ่านการยืนยันแล้ว"
    "rejected" -> "ถูกปฏิเสธ"
    else -> "รอตรวจสอบ"
}
