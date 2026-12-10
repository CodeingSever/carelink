package com.carelink.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.carelink.app.data.AppViewModel
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

@OptIn(ExperimentalLayoutApi::class, ExperimentalMaterial3Api::class)
@Composable
fun RegisterScreen(vm: AppViewModel, onBack: () -> Unit) {
    var role by remember { mutableStateOf("family") }
    var name by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var address by remember { mutableStateOf("") }
    var hourlyRate by remember { mutableStateOf("") }
    var yearsExperience by remember { mutableStateOf("") }
    var bio by remember { mutableStateOf("") }
    var skillOptions by remember { mutableStateOf(listOf<String>()) }
    val selectedSkills = remember { mutableStateListOf<String>() }
    var error by remember { mutableStateOf("") }
    var submitting by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    LaunchedEffect(Unit) {
        try { skillOptions = vm.api.skills() } catch (e: Exception) {}
    }

    Scaffold(topBar = {
        TopAppBar(title = { Text("สมัครสมาชิก CareLink") }, navigationIcon = {
            TextButton(onClick = onBack) { Text("← กลับ") }
        })
    }) { padding ->
        Column(
            Modifier
                .padding(padding)
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(20.dp),
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(selected = role == "family", onClick = { role = "family" }, label = { Text("👨‍👩‍👧 ครอบครัว") })
                FilterChip(selected = role == "caregiver", onClick = { role = "caregiver" }, label = { Text("🧑‍⚕️ ผู้ดูแล") })
            }
            Spacer2(16)

            if (error.isNotEmpty()) { ErrorBanner(error) { error = "" }; Spacer2(8) }

            OutlinedTextField(name, { name = it }, label = { Text("ชื่อ-นามสกุล") }, modifier = Modifier.fillMaxWidth())
            Spacer2(10)
            OutlinedTextField(
                phone, { phone = it }, label = { Text("เบอร์โทรศัพท์") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer2(10)
            OutlinedTextField(
                password, { password = it }, label = { Text("รหัสผ่าน (อย่างน้อย 6 ตัวอักษร)") },
                visualTransformation = PasswordVisualTransformation(),
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer2(10)
            OutlinedTextField(address, { address = it }, label = { Text("ที่อยู่ (ไม่บังคับ)") }, modifier = Modifier.fillMaxWidth())

            if (role == "caregiver") {
                Spacer2(16)
                Text("ทักษะการดูแล (เลือกได้หลายข้อ)", style = MaterialTheme.typography.labelLarge)
                Spacer2(6)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    skillOptions.forEach { skill ->
                        FilterChip(
                            selected = selectedSkills.contains(skill),
                            onClick = {
                                if (selectedSkills.contains(skill)) selectedSkills.remove(skill) else selectedSkills.add(skill)
                            },
                            label = { Text(skill) },
                        )
                    }
                }
                Spacer2(10)
                OutlinedTextField(
                    hourlyRate, { hourlyRate = it }, label = { Text("ค่าบริการต่อชั่วโมง (บาท)") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer2(10)
                OutlinedTextField(
                    yearsExperience, { yearsExperience = it }, label = { Text("ประสบการณ์ (ปี)") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier.fillMaxWidth(),
                )
                Spacer2(10)
                OutlinedTextField(bio, { bio = it }, label = { Text("ประวัติ/ประสบการณ์โดยย่อ") }, modifier = Modifier.fillMaxWidth())
                Spacer2(8)
                Text(
                    "หลังสมัครสมาชิก บัญชีของคุณจะอยู่ในสถานะ \"รอตรวจสอบ\" และต้องได้รับการอนุมัติจากแอดมินก่อนจึงจะรับงานได้",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.tertiary,
                )
            }

            Spacer2(20)
            Button(
                onClick = {
                    if (role == "caregiver" && selectedSkills.isEmpty()) { error = "กรุณาเลือกทักษะอย่างน้อย 1 ข้อ"; return@Button }
                    if (role == "caregiver" && (hourlyRate.toDoubleOrNull() ?: 0.0) <= 0) { error = "กรุณากรอกค่าบริการต่อชั่วโมงให้ถูกต้อง"; return@Button }
                    error = ""; submitting = true
                    scope.launch {
                        try {
                            val payload = JSONObject()
                                .put("role", role)
                                .put("name", name.trim())
                                .put("phone", phone.trim())
                                .put("password", password)
                                .put("address", address.trim())
                            if (role == "caregiver") {
                                payload.put("skills", JSONArray(selectedSkills.toList()))
                                payload.put("hourlyRate", hourlyRate.toDoubleOrNull() ?: 0.0)
                                payload.put("bio", bio.trim())
                                yearsExperience.toIntOrNull()?.let { payload.put("yearsExperience", it) }
                            }
                            vm.register(payload)
                        } catch (e: Exception) {
                            error = e.message ?: "สมัครสมาชิกไม่สำเร็จ"
                        } finally {
                            submitting = false
                        }
                    }
                },
                enabled = !submitting && name.isNotBlank() && phone.isNotBlank() && password.length >= 6,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(if (submitting) "กำลังสมัครสมาชิก..." else "สมัครสมาชิก")
            }
            Spacer2(24)
        }
    }
}
