import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/app_provider.dart';
import 'cart_sheet.dart';
import 'favorites_screen.dart';
import 'home_screen.dart';
import 'orders_screen.dart';
import 'profile_screen.dart';

class MainShell extends StatefulWidget {
  const MainShell({super.key});

  @override
  State<MainShell> createState() => _MainShellState();
}

class _MainShellState extends State<MainShell> {
  int _tabIndex = 0;

  void _openCart() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (_) => CartSheet(
        onRequireAuth: () => setState(() => _tabIndex = 3),
        onOrderPlaced: () => setState(() => _tabIndex = 1),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<AppProvider>();
    final screens = [
      HomeScreen(
        onOpenOrders: () => setState(() => _tabIndex = 1),
        onOpenProfile: () => setState(() => _tabIndex = 3),
      ),
      OrdersScreen(onSignIn: () => setState(() => _tabIndex = 3)),
      const FavoritesScreen(),
      const ProfileScreen(),
    ];

    return Scaffold(
      body: Stack(
        children: [
          IndexedStack(index: _tabIndex, children: screens),
          if (provider.cartCount > 0 && _tabIndex == 0)
            Positioned(
              left: 16,
              right: 16,
              bottom: 14,
              child: ElevatedButton(
                onPressed: _openCart,
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF174D38),
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
                  elevation: 6,
                ),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      '${provider.cartCount} ${provider.tr('item(s) • View Basket', 'shay • Eeg Dambiisha')}',
                      style: const TextStyle(fontWeight: FontWeight.w800),
                    ),
                    Text('\$${provider.cartSubtotal.toStringAsFixed(2)}', style: const TextStyle(fontWeight: FontWeight.w900)),
                  ],
                ),
              ),
            ),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tabIndex,
        indicatorColor: const Color(0xFFFFEDE0),
        onDestinationSelected: (idx) => setState(() => _tabIndex = idx),
        destinations: [
          NavigationDestination(
            icon: const Icon(Icons.home_outlined),
            selectedIcon: const Icon(Icons.home_rounded, color: Color(0xFFFF6A00)),
            label: provider.tr('Home', 'Hoyga'),
          ),
          NavigationDestination(
            icon: const Icon(Icons.grid_view_outlined),
            selectedIcon: const Icon(Icons.grid_view_rounded, color: Color(0xFFFF6A00)),
            label: provider.tr('Orders', 'Dalabaadka'),
          ),
          NavigationDestination(
            icon: const Icon(Icons.favorite_outline_rounded),
            selectedIcon: const Icon(Icons.favorite_rounded, color: Color(0xFFFF6A00)),
            label: provider.tr('Favorites', 'La Jecel'),
          ),
          NavigationDestination(
            icon: const Icon(Icons.person_outline_rounded),
            selectedIcon: const Icon(Icons.person_rounded, color: Color(0xFFFF6A00)),
            label: provider.tr('Profile', 'Xisaabta'),
          ),
        ],
      ),
    );
  }
}
