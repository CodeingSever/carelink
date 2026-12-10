package com.carelink.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.Person
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import com.carelink.app.data.AppViewModel
import com.carelink.app.ui.screens.CaregiverDashboardScreen
import com.carelink.app.ui.screens.CaregiverDetailScreen
import com.carelink.app.ui.screens.FamilyDashboardScreen
import com.carelink.app.ui.screens.LoginScreen
import com.carelink.app.ui.screens.ProfileScreen
import com.carelink.app.ui.screens.RegisterScreen
import com.carelink.app.ui.screens.SearchScreen
import com.carelink.app.ui.theme.CareLinkTheme

class MainActivity : ComponentActivity() {
    private val viewModel: AppViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            CareLinkTheme {
                CareLinkApp(viewModel)
            }
        }
    }
}

@Composable
fun CareLinkApp(vm: AppViewModel) {
    val user by vm.user.collectAsState()
    val loading by vm.loading.collectAsState()
    val navController = rememberNavController()

    Box(Modifier.fillMaxSize()) {
        when {
            loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator()
            }
            user == null -> AuthNavHost(vm)
            else -> MainScaffold(vm, navController)
        }
    }
}

@Composable
private fun AuthNavHost(vm: AppViewModel) {
    val nav = rememberNavController()
    NavHost(navController = nav, startDestination = "login") {
        composable("login") { LoginScreen(vm, onGoRegister = { nav.navigate("register") }) }
        composable("register") { RegisterScreen(vm, onBack = { nav.popBackStack() }) }
    }
}

private data class Tab(val route: String, val label: String, val icon: androidx.compose.ui.graphics.vector.ImageVector)

@Composable
private fun MainScaffold(vm: AppViewModel, navController: NavHostController) {
    val user by vm.user.collectAsState()
    val isFamily = user?.role == "family"

    val tabs = if (isFamily) {
        listOf(
            Tab("search", "ค้นหาผู้ดูแล", Icons.Filled.Search),
            Tab("familyDashboard", "การจองของฉัน", Icons.Filled.DateRange),
            Tab("profile", "โปรไฟล์", Icons.Filled.Person),
        )
    } else {
        listOf(
            Tab("caregiverDashboard", "แดชบอร์ด", Icons.Filled.DateRange),
            Tab("profile", "โปรไฟล์", Icons.Filled.Person),
        )
    }

    val backStackEntry by navController.currentBackStackEntryAsState()
    val currentRoute = backStackEntry?.destination?.route

    Scaffold(
        bottomBar = {
            NavigationBar {
                tabs.forEach { tab ->
                    NavigationBarItem(
                        selected = currentRoute == tab.route,
                        onClick = {
                            navController.navigate(tab.route) {
                                popUpTo(navController.graph.startDestinationId) { saveState = true }
                                launchSingleTop = true
                                restoreState = true
                            }
                        },
                        icon = { Icon(tab.icon, contentDescription = tab.label) },
                        label = { Text(tab.label) },
                    )
                }
            }
        }
    ) { padding ->
        NavHost(
            navController = navController,
            startDestination = if (isFamily) "search" else "caregiverDashboard",
            modifier = Modifier.padding(padding).fillMaxSize(),
        ) {
            composable("search") {
                SearchScreen(vm, onOpenCaregiver = { id -> navController.navigate("detail/$id") })
            }
            composable("familyDashboard") { FamilyDashboardScreen(vm) }
            composable("caregiverDashboard") { CaregiverDashboardScreen(vm) }
            composable("profile") { ProfileScreen(vm) }
            composable("detail/{id}") { backStack ->
                val id = backStack.arguments?.getString("id") ?: return@composable
                CaregiverDetailScreen(vm, caregiverId = id, onBack = { navController.popBackStack() })
            }
        }
    }
}
