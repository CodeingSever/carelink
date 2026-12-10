package com.carelink.app.data

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import org.json.JSONObject

class AppViewModel(app: Application) : AndroidViewModel(app) {
    val api = ApiClient(app.applicationContext)

    private val _user = MutableStateFlow<User?>(null)
    val user: StateFlow<User?> = _user.asStateFlow()

    private val _profile = MutableStateFlow<CaregiverProfile?>(null)
    val profile: StateFlow<CaregiverProfile?> = _profile.asStateFlow()

    private val _loading = MutableStateFlow(true)
    val loading: StateFlow<Boolean> = _loading.asStateFlow()

    val isCaregiverApproved: Boolean get() = _profile.value?.verificationStatus == "approved"

    init {
        restoreSession()
    }

    private fun restoreSession() {
        if (api.token == null) {
            _loading.value = false
            return
        }
        viewModelScope.launch {
            try {
                val (u, p) = api.me()
                if (u.role == "admin") {
                    api.logout()
                    _user.value = null
                } else {
                    _user.value = u
                    _profile.value = p
                }
            } catch (e: Exception) {
                api.logout()
                _user.value = null
            } finally {
                _loading.value = false
            }
        }
    }

    suspend fun login(phone: String, password: String) {
        val (_, u) = api.login(phone, password)
        if (u.role == "admin") {
            api.logout()
            throw ApiException("บัญชีผู้ดูแลระบบใช้งานผ่านเว็บแอดมินเท่านั้น")
        }
        _user.value = u
        if (u.role == "caregiver") {
            try { _profile.value = api.me().second } catch (e: Exception) {}
        }
    }

    suspend fun register(payload: JSONObject) {
        val (_, u) = api.register(payload)
        _user.value = u
        if (u.role == "caregiver") {
            try { _profile.value = api.me().second } catch (e: Exception) {}
        }
    }

    suspend fun refreshProfile() {
        if (_user.value?.role != "caregiver") return
        try { _profile.value = api.me().second } catch (e: Exception) {}
    }

    fun logout() {
        api.logout()
        _user.value = null
        _profile.value = null
    }
}
