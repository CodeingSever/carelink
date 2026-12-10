package com.carelink.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.carelink.app.data.AppViewModel
import kotlinx.coroutines.launch

@Composable
fun LoginScreen(vm: AppViewModel, onGoRegister: () -> Unit) {
    var phone by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var error by remember { mutableStateOf("") }
    var submitting by remember { mutableStateOf(false) }
    var showServerDialog by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Spacer2(32)
        Text("🌿", fontSize = 48.sp)
        Text("CareLink", fontSize = 32.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
        Text("ผู้ดูแลที่ไว้ใจได้ ใกล้บ้านคุณ", color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer2(24)

        if (error.isNotEmpty()) {
            ErrorBanner(error) { error = "" }
            Spacer2(8)
        }

        OutlinedTextField(
            value = phone, onValueChange = { phone = it },
            label = { Text("เบอร์โทรศัพท์") },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
            modifier = Modifier.fillMaxWidth(),
        )
        Spacer2(10)
        OutlinedTextField(
            value = password, onValueChange = { password = it },
            label = { Text("รหัสผ่าน") },
            visualTransformation = PasswordVisualTransformation(),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
            modifier = Modifier.fillMaxWidth(),
        )
        Spacer2(16)

        Button(
            onClick = {
                error = ""; submitting = true
                scope.launch {
                    try {
                        vm.login(phone.trim(), password)
                    } catch (e: Exception) {
                        error = e.message ?: "เข้าสู่ระบบไม่สำเร็จ"
                    } finally {
                        submitting = false
                    }
                }
            },
            enabled = !submitting && phone.isNotBlank() && password.isNotBlank(),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(if (submitting) "กำลังเข้าสู่ระบบ..." else "เข้าสู่ระบบ")
        }

        Spacer2(20)
        Text("ทดลองใช้อย่างรวดเร็ว", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer2(8)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            DemoChip("ครอบครัว") { phone = "0811111111"; password = "family123" }
            DemoChip("ผู้ดูแล") { phone = "0822222222"; password = "care123" }
        }

        Spacer2(20)
        TextButton(onClick = onGoRegister) { Text("ยังไม่มีบัญชี? สมัครสมาชิก") }
        TextButton(onClick = { showServerDialog = true }) {
            Icon(Icons.Filled.Settings, contentDescription = null, modifier = Modifier.padding(end = 4.dp))
            Text("ตั้งค่าที่อยู่เซิร์ฟเวอร์", fontSize = 12.sp)
        }
    }

    if (showServerDialog) {
        ServerSettingsDialog(vm, onDismiss = { showServerDialog = false })
    }
}

@Composable
fun ServerSettingsDialog(vm: AppViewModel, onDismiss: () -> Unit) {
    var draft by remember { mutableStateOf(vm.api.baseUrl) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("ตั้งค่าที่อยู่เซิร์ฟเวอร์") },
        text = {
            Column {
                Text(
                    "ค่าเริ่มต้น http://10.0.2.2:4000 ใช้กับ Android Emulator เพื่อเข้าถึง localhost ของเครื่อง Mac\n" +
                        "ถ้ารันบนมือถือจริง ให้ใส่ IP ของเครื่อง Mac เช่น http://192.168.1.20:4000 (ต้องอยู่ Wi-Fi วงเดียวกัน)",
                    style = MaterialTheme.typography.bodySmall,
                )
                Spacer2(8)
                OutlinedTextField(value = draft, onValueChange = { draft = it }, modifier = Modifier.fillMaxWidth())
            }
        },
        confirmButton = {
            TextButton(onClick = { if (draft.isNotBlank()) vm.api.baseUrl = draft.trim(); onDismiss() }) { Text("บันทึก") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("ยกเลิก") } },
    )
}

@Composable
fun DemoChip(label: String, onClick: () -> Unit) {
    AssistChip(onClick = onClick, label = { Text(label) })
}

@Composable
fun ErrorBanner(text: String, onClose: () -> Unit) {
    Surface(
        color = MaterialTheme.colorScheme.errorContainer,
        shape = MaterialTheme.shapes.small,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            Modifier.padding(12.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(text, color = MaterialTheme.colorScheme.onErrorContainer, modifier = Modifier.weight(1f))
            TextButton(onClick = onClose) { Text("✕") }
        }
    }
}

@Composable
fun Spacer2(dp: Int) = Spacer(androidx.compose.ui.Modifier.height(dp.dp))
