package com.carelink.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.carelink.app.data.AppViewModel
import com.carelink.app.data.Caregiver
import kotlinx.coroutines.delay

@Composable
fun SearchScreen(vm: AppViewModel, onOpenCaregiver: (String) -> Unit) {
    var query by remember { mutableStateOf("") }
    var caregivers by remember { mutableStateOf(listOf<Caregiver>()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }

    LaunchedEffect(query) {
        delay(250)
        loading = true
        error = ""
        try {
            caregivers = vm.api.searchCaregivers(q = query)
        } catch (e: Exception) {
            error = e.message ?: "ค้นหาไม่สำเร็จ"
        } finally {
            loading = false
        }
    }

    Column(Modifier.fillMaxSize().padding(16.dp)) {
        Text("ค้นหาผู้ดูแลผู้สูงอายุใกล้บ้านคุณ", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
        Spacer2(4)
        Text("เลือกผู้ดูแลตามทักษะ งบประมาณ และความไว้ใจในชุมชนของคุณ", color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer2(12)
        OutlinedTextField(
            value = query, onValueChange = { query = it },
            label = { Text("ค้นหาชื่อหรือทักษะ") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
        Spacer2(12)

        if (error.isNotEmpty()) { ErrorBanner(error) { error = "" } }

        if (loading) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
        } else if (caregivers.isEmpty()) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text("ไม่พบผู้ดูแลที่ตรงกับเงื่อนไข") }
        } else {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items(caregivers) { c -> CaregiverCard(c) { onOpenCaregiver(c.id) } }
                item { Spacer2(20) }
            }
        }
    }
}

@Composable
fun CaregiverCard(c: Caregiver, onClick: () -> Unit) {
    ElevatedCard(onClick = onClick, modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(c.name, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                if (c.verified) {
                    AssistChip(onClick = {}, label = { Text("✔ ยืนยันตัวตน") }, enabled = false)
                }
            }
            Spacer2(4)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Filled.Star, contentDescription = null, tint = Color(0xFFF59E0B), modifier = Modifier.size(16.dp))
                Text(" ${c.ratingAvg} (${c.ratingCount} รีวิว)", style = MaterialTheme.typography.bodySmall)
                c.distanceKm?.let {
                    Spacer(Modifier.width(8.dp))
                    Icon(Icons.Filled.LocationOn, contentDescription = null, modifier = Modifier.size(14.dp))
                    Text(" ${it} กม.", style = MaterialTheme.typography.bodySmall)
                }
            }
            Spacer2(6)
            Text(c.skills.joinToString(" · "), style = MaterialTheme.typography.bodySmall, maxLines = 2)
            Spacer2(8)
            Text("฿${c.hourlyRate.toInt()} / ชม.", fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
        }
    }
}
