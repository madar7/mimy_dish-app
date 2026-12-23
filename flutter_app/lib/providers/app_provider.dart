import 'package:flutter/material.dart';
import 'package:socket_io_client/socket_io_client.dart' as IO;
import '../config/api_config.dart';
import '../models/models.dart';
import '../services/api_service.dart';

class AppProvider extends ChangeNotifier {
  final ApiService _api = ApiService();
  ApiService get api => _api;
  IO.Socket? _socket;

  AppUser? user;
  bool loading = false;
  String? errorMessage;
  bool darkMode = false;
  String language = 'en'; // 'en' or 'so'

  String tr(String en, String so) => language == 'so' ? so : en;

  void toggleLanguage() {
    language = language == 'en' ? 'so' : 'en';
    notifyListeners();
  }

  void setLanguage(String code) {
    if (code != 'en' && code != 'so') return;
    language = code;
    notifyListeners();
  }

  List<FoodCategory> categories = [];
  List<Restaurant> restaurants = [];
  List<Product> products = [];
  List<FoodOrder> orders = [];
  List<DeliveryAddress> addresses = [];
  List<AppNotification> notifications = [];

  String? selectedCategoryId;
  String searchQuery = '';
  bool showAllCategories = false;
  final Map<String, CartItem> _cart = {};

  List<CartItem> get cartItems => _cart.values.toList();
  int get cartCount => _cart.values.fold(0, (sum, item) => sum + item.quantity);
  double get cartSubtotal => _cart.values.fold(0.0, (sum, item) => sum + item.lineTotal);
  int get unreadNotificationCount => notifications.where((n) => !n.read).length;

  List<Product> get filteredProducts {
    return products.where((product) {
      final matchesCat = selectedCategoryId == null || product.categoryId == selectedCategoryId;
      final q = searchQuery.trim().toLowerCase();
      final matchesSearch = q.isEmpty ||
          product.name.toLowerCase().contains(q) ||
          product.description.toLowerCase().contains(q);
      return matchesCat && matchesSearch;
    }).toList();
  }

  List<Restaurant> get favoriteRestaurants {
    final favIds = user?.favoriteRestaurantIds.toSet() ?? {};
    return restaurants.where((r) => favIds.contains(r.id)).toList();
  }

  Restaurant? restaurantById(String id) {
    try {
      return restaurants.firstWhere((r) => r.id == id);
    } catch (_) {
      return null;
    }
  }

  Future<void> bootstrap() async {
    loading = true;
    errorMessage = null;
    notifyListeners();
    try {
      final results = await Future.wait([
        _api.fetchCategories(),
        _api.fetchRestaurants(),
        _api.fetchProducts(),
        _api.fetchMe(),
      ]);
      categories = results[0] as List<FoodCategory>;
      restaurants = results[1] as List<Restaurant>;
      products = results[2] as List<Product>;
      user = results[3] as AppUser?;
      if (categories.isNotEmpty) {
        selectedCategoryId = categories.first.id;
      }
      if (user != null) {
        await refreshPrivateData();
        await _connectSocket();
      }
    } catch (e) {
      errorMessage = 'Could not connect to FoodFuse backend at ${ApiConfig.baseUrl}.';
    } finally {
      loading = false;
      notifyListeners();
    }
  }

  Future<void> refreshPrivateData() async {
    if (user == null) return;
    try {
      final results = await Future.wait([
        _api.fetchOrders(),
        _api.fetchAddresses(),
        _api.fetchNotifications(),
      ]);
      orders = results[0] as List<FoodOrder>;
      addresses = results[1] as List<DeliveryAddress>;
      notifications = results[2] as List<AppNotification>;
      notifyListeners();
    } catch (_) {}
  }

  Future<void> _connectSocket() async {
    _socket?.dispose();
    final token = await _api.getAccessToken();
    _socket = IO.io(
      ApiConfig.baseUrl,
      IO.OptionBuilder()
          .setTransports(['websocket'])
          .setAuth({'token': token ?? ''})
          .enableReconnection()
          .build(),
    );
    _socket?.on('order:created', (_) => refreshPrivateData());
    _socket?.on('order:updated', (_) => refreshPrivateData());
  }

  void toggleDarkMode() {
    darkMode = !darkMode;
    notifyListeners();
  }

  void selectCategory(String? categoryId) {
    selectedCategoryId = selectedCategoryId == categoryId ? null : categoryId;
    notifyListeners();
  }

  void toggleSeeAllCategories() {
    showAllCategories = !showAllCategories;
    notifyListeners();
  }

  void setSearchQuery(String query) {
    searchQuery = query;
    notifyListeners();
  }

  void clearFilters() {
    selectedCategoryId = null;
    searchQuery = '';
    notifyListeners();
  }

  // Cart
  void addToCart(Product product) {
    final existing = _cart[product.id];
    if (existing != null) {
      existing.quantity += 1;
    } else {
      _cart[product.id] = CartItem(product: product, quantity: 1);
    }
    notifyListeners();
  }

  void updateQuantity(String productId, int delta) {
    final existing = _cart[productId];
    if (existing == null) return;
    existing.quantity += delta;
    if (existing.quantity <= 0) {
      _cart.remove(productId);
    }
    notifyListeners();
  }

  void clearCart() {
    _cart.clear();
    notifyListeners();
  }

  // Auth
  Future<bool> login(String email, String password) async {
    loading = true;
    errorMessage = null;
    notifyListeners();
    try {
      user = await _api.login(email: email, password: password);
      await refreshPrivateData();
      await _connectSocket();
      return true;
    } catch (_) {
      errorMessage = 'Invalid email or password.';
      return false;
    } finally {
      loading = false;
      notifyListeners();
    }
  }

  Future<bool> register({
    required String name,
    required String email,
    required String phone,
    required String password,
    String role = 'customer',
  }) async {
    loading = true;
    errorMessage = null;
    notifyListeners();
    try {
      user = await _api.register(
        name: name,
        email: email,
        phone: phone,
        password: password,
        role: role,
      );
      await refreshPrivateData();
      await _connectSocket();
      return true;
    } catch (_) {
      errorMessage = 'Registration failed. Email may already be in use.';
      return false;
    } finally {
      loading = false;
      notifyListeners();
    }
  }

  Future<void> logout() async {
    await _api.logout();
    _socket?.dispose();
    _socket = null;
    user = null;
    orders = [];
    addresses = [];
    notifications = [];
    notifyListeners();
  }

  Future<void> toggleFavorite(String restaurantId) async {
    if (user == null) return;
    final ids = await _api.toggleFavorite(restaurantId);
    user = AppUser(
      id: user!.id,
      name: user!.name,
      email: user!.email,
      phone: user!.phone,
      role: user!.role,
      favoriteRestaurantIds: ids,
    );
    notifyListeners();
  }

  Future<void> markAllRead() async {
    if (user == null) return;
    await _api.markAllNotificationsRead();
    await refreshPrivateData();
  }

  Future<void> addAddress({
    required String label,
    required String city,
    required String neighborhood,
    required String nearbyPlace,
    required String landmark,
  }) async {
    final addr = await _api.addAddress(
      label: label,
      city: city,
      neighborhood: neighborhood,
      nearbyPlace: nearbyPlace,
      landmark: landmark,
    );
    addresses.insert(0, addr);
    notifyListeners();
  }

  Future<FoodOrder> checkout({
    required String paymentMethod,
    String? paymentPhone,
    required DeliveryAddress address,
    String? couponCode,
  }) async {
    if (_cart.isEmpty) throw StateError('Cart is empty');
    final restaurantId = _cart.values.first.product.restaurantId;
    final order = await _api.placeOrder(
      restaurantId: restaurantId,
      items: cartItems,
      paymentMethod: paymentMethod,
      paymentPhone: paymentPhone,
      address: address,
      couponCode: couponCode,
    );
    final existingIdx = orders.indexWhere((o) => o.id == order.id);
    if (existingIdx >= 0) {
      orders[existingIdx] = order;
    } else {
      orders.insert(0, order);
    }
    _cart.clear();
    notifyListeners();
    return order;
  }

  Future<void> cancelOrder(String orderId) async {
    final updated = await _api.cancelOrder(orderId);
    final idx = orders.indexWhere((o) => o.id == orderId);
    if (idx >= 0) orders[idx] = updated;
    notifyListeners();
  }

  @override
  void dispose() {
    _socket?.dispose();
    super.dispose();
  }
}
