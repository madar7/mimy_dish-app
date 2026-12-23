import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import '../config/api_config.dart';
import '../models/models.dart';

class ApiService {
  static const _accessTokenKey = 'foodfuse_access_token';
  static const _refreshTokenKey = 'foodfuse_refresh_token';

  final FlutterSecureStorage _storage = const FlutterSecureStorage();
  late final Dio _dio;

  ApiService() {
    _dio = Dio(
      BaseOptions(
        baseUrl: ApiConfig.baseUrl,
        connectTimeout: const Duration(seconds: 10),
        receiveTimeout: const Duration(seconds: 10),
        headers: {'Content-Type': 'application/json'},
      ),
    );

    _dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          final token = await _storage.read(key: _accessTokenKey);
          if (token != null && token.isNotEmpty) {
            options.headers['Authorization'] = 'Bearer $token';
          }
          handler.next(options);
        },
        onError: (err, handler) async {
          if (err.response?.statusCode == 401 &&
              !err.requestOptions.path.contains('/api/auth/')) {
            final refreshed = await _tryRefreshToken();
            if (refreshed) {
              final token = await _storage.read(key: _accessTokenKey);
              err.requestOptions.headers['Authorization'] = 'Bearer $token';
              final retry = await _dio.fetch(err.requestOptions);
              return handler.resolve(retry);
            }
          }
          handler.next(err);
        },
      ),
    );
  }

  Future<String?> getAccessToken() => _storage.read(key: _accessTokenKey);

  Future<void> _saveTokens(String accessToken, String refreshToken) async {
    await _storage.write(key: _accessTokenKey, value: accessToken);
    await _storage.write(key: _refreshTokenKey, value: refreshToken);
  }

  Future<void> clearTokens() async {
    await _storage.delete(key: _accessTokenKey);
    await _storage.delete(key: _refreshTokenKey);
  }

  Future<bool> _tryRefreshToken() async {
    final refreshToken = await _storage.read(key: _refreshTokenKey);
    if (refreshToken == null || refreshToken.isEmpty) return false;
    try {
      final res = await Dio(BaseOptions(baseUrl: ApiConfig.baseUrl)).post(
        '/api/auth/refresh-token',
        data: {'refreshToken': refreshToken},
      );
      final data = res.data as Map<String, dynamic>;
      await _saveTokens(data['accessToken'] as String, data['refreshToken'] as String);
      return true;
    } catch (_) {
      await clearTokens();
      return false;
    }
  }

  // Auth
  Future<AppUser> login({required String email, required String password}) async {
    final res = await _dio.post('/api/auth/login', data: {'email': email, 'password': password});
    final data = res.data as Map<String, dynamic>;
    await _saveTokens(data['accessToken'] as String, data['refreshToken'] as String);
    return AppUser.fromJson(data['user'] as Map<String, dynamic>);
  }

  Future<AppUser> register({
    required String name,
    required String email,
    required String phone,
    required String password,
    String role = 'customer',
  }) async {
    final res = await _dio.post(
      '/api/auth/register',
      data: {
        'name': name,
        'email': email,
        'phone': phone,
        'password': password,
        'role': role,
      },
    );
    final data = res.data as Map<String, dynamic>;
    await _saveTokens(data['accessToken'] as String, data['refreshToken'] as String);
    return AppUser.fromJson(data['user'] as Map<String, dynamic>);
  }

  Future<AppUser?> fetchMe() async {
    final token = await getAccessToken();
    if (token == null || token.isEmpty) return null;
    try {
      final res = await _dio.get('/api/auth/me');
      return AppUser.fromJson((res.data as Map<String, dynamic>)['user'] as Map<String, dynamic>);
    } catch (_) {
      return null;
    }
  }

  Future<void> logout() async {
    try {
      await _dio.post('/api/auth/logout');
    } catch (_) {}
    await clearTokens();
  }

  // Catalog
  Future<List<FoodCategory>> fetchCategories() async {
    final res = await _dio.get('/api/categories');
    final list = (res.data as Map<String, dynamic>)['categories'] as List<dynamic>? ?? [];
    return list.map((e) => FoodCategory.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<List<Restaurant>> fetchRestaurants({String? search}) async {
    final res = await _dio.get('/api/restaurants', queryParameters: {
      if (search != null && search.trim().isNotEmpty) 'search': search.trim(),
    });
    final list = (res.data as Map<String, dynamic>)['restaurants'] as List<dynamic>? ?? [];
    return list.map((e) => Restaurant.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<List<Product>> fetchProducts({String? categoryId, String? search}) async {
    final res = await _dio.get('/api/products', queryParameters: {
      if (categoryId != null && categoryId.isNotEmpty) 'categoryId': categoryId,
      if (search != null && search.trim().isNotEmpty) 'search': search.trim(),
    });
    final list = (res.data as Map<String, dynamic>)['products'] as List<dynamic>? ?? [];
    return list.map((e) => Product.fromJson(e as Map<String, dynamic>)).toList();
  }

  // Orders
  Future<List<FoodOrder>> fetchOrders() async {
    final res = await _dio.get('/api/users/orders');
    final list = (res.data as Map<String, dynamic>)['orders'] as List<dynamic>? ?? [];
    return list.map((e) => FoodOrder.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<FoodOrder> placeOrder({
    required String restaurantId,
    required List<CartItem> items,
    required String paymentMethod,
    String? paymentPhone,
    required DeliveryAddress address,
    String? couponCode,
  }) async {
    final res = await _dio.post('/api/orders', data: {
      'restaurantId': restaurantId,
      'items': items
          .map((item) => {'productId': item.product.id, 'quantity': item.quantity})
          .toList(),
      'paymentMethod': paymentMethod,
      if (paymentPhone != null && paymentPhone.trim().isNotEmpty) 'paymentPhone': paymentPhone.trim(),
      'couponCode': (couponCode != null && couponCode.trim().isNotEmpty)
          ? couponCode.trim().toUpperCase()
          : null,
      'deliveryAddress': address.toOrderPayload(),
    });
    return FoodOrder.fromJson((res.data as Map<String, dynamic>)['order'] as Map<String, dynamic>);
  }

  Future<FoodOrder> cancelOrder(String orderId, {String? reason}) async {
    final res = await _dio.post('/api/orders/$orderId/cancel', data: {'reason': reason});
    return FoodOrder.fromJson((res.data as Map<String, dynamic>)['order'] as Map<String, dynamic>);
  }

  // Addresses & Favorites & Notifications
  Future<List<DeliveryAddress>> fetchAddresses() async {
    final res = await _dio.get('/api/users/addresses');
    final list = (res.data as Map<String, dynamic>)['addresses'] as List<dynamic>? ?? [];
    return list.map((e) => DeliveryAddress.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<DeliveryAddress> addAddress({
    required String label,
    required String city,
    required String neighborhood,
    required String nearbyPlace,
    required String landmark,
  }) async {
    final res = await _dio.post('/api/users/addresses', data: {
      'label': label,
      'city': city,
      'neighborhood': neighborhood,
      'nearbyPlace': nearbyPlace,
      'landmark': landmark,
      'isDefault': true,
    });
    return DeliveryAddress.fromJson((res.data as Map<String, dynamic>)['address'] as Map<String, dynamic>);
  }

  Future<List<String>> toggleFavorite(String restaurantId) async {
    final res = await _dio.post('/api/users/favorites/$restaurantId');
    final list = (res.data as Map<String, dynamic>)['favoriteRestaurantIds'] as List<dynamic>? ?? [];
    return list.map((e) => e.toString()).toList();
  }

  Future<List<AppNotification>> fetchNotifications() async {
    final res = await _dio.get('/api/users/notifications');
    final list = (res.data as Map<String, dynamic>)['notifications'] as List<dynamic>? ?? [];
    return list.map((e) => AppNotification.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<void> markAllNotificationsRead() async {
    await _dio.post('/api/users/notifications/read-all');
  }

  // Reviews & Support
  Future<void> submitReview({
    required String orderId,
    required int restaurantRating,
    int? driverRating,
    required String comment,
  }) async {
    await _dio.post('/api/reviews', data: {
      'orderId': orderId,
      'restaurantRating': restaurantRating,
      if (driverRating != null) 'driverRating': driverRating,
      'comment': comment,
    });
  }

  Future<void> submitSupportTicket({
    required String subject,
    required String message,
    String? orderId,
  }) async {
    await _dio.post('/api/support', data: {
      'subject': subject,
      'message': message,
      if (orderId != null) 'orderId': orderId,
    });
  }

  // Restaurant Owner Console
  Future<Map<String, dynamic>> fetchRestaurantDashboard() async {
    final res = await _dio.get('/api/restaurant/dashboard');
    return res.data as Map<String, dynamic>;
  }

  Future<void> updateOrderStatus(String orderId, String status) async {
    await _dio.put('/api/orders/$orderId/status', data: {'status': status});
  }

  Future<void> updateRestaurantAvailability(String restaurantId, bool isOpen) async {
    await _dio.put('/api/restaurants/$restaurantId', data: {'isOpen': isOpen});
  }

  Future<void> toggleProductAvailability(String productId, bool isAvailable) async {
    await _dio.put('/api/products/$productId', data: {'isAvailable': isAvailable});
  }

  Future<void> createProduct({
    required String restaurantId,
    required String categoryId,
    required String name,
    required String description,
    required double price,
  }) async {
    await _dio.post('/api/products', data: {
      'restaurantId': restaurantId,
      'categoryId': categoryId,
      'name': name,
      'description': description,
      'price': price,
      'isAvailable': true,
    });
  }

  // Driver Console
  Future<Map<String, dynamic>> fetchDriverDashboard() async {
    final res = await _dio.get('/api/drivers/me');
    return res.data as Map<String, dynamic>;
  }

  Future<List<FoodOrder>> fetchAvailableDeliveries() async {
    final res = await _dio.get('/api/drivers/available');
    final list = (res.data as Map<String, dynamic>)['orders'] as List<dynamic>? ?? [];
    return list.map((e) => FoodOrder.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<void> setDriverAvailability(bool isOnline) async {
    await _dio.post('/api/drivers/availability', data: {'isOnline': isOnline});
  }

  Future<void> acceptDelivery(String orderId) async {
    await _dio.post('/api/deliveries/$orderId/accept');
  }

  Future<void> updateDeliveryStatus(String orderId, String status) async {
    await _dio.put('/api/deliveries/$orderId/status', data: {'status': status});
  }

  // Admin Console
  Future<Map<String, dynamic>> fetchAdminDashboard() async {
    final res = await _dio.get('/api/admin/dashboard');
    return (res.data as Map<String, dynamic>)['stats'] as Map<String, dynamic>;
  }

  Future<List<dynamic>> fetchAdminRestaurants() async {
    final res = await _dio.get('/api/admin/restaurants');
    return (res.data as Map<String, dynamic>)['restaurants'] as List<dynamic>? ?? [];
  }

  Future<void> updateRestaurantApproval(String restaurantId, String approvalStatus) async {
    await _dio.put('/api/admin/restaurants/$restaurantId/status', data: {'approvalStatus': approvalStatus});
  }

  Future<List<dynamic>> fetchAdminDrivers() async {
    final res = await _dio.get('/api/admin/drivers');
    return (res.data as Map<String, dynamic>)['drivers'] as List<dynamic>? ?? [];
  }

  Future<void> setDriverVerified(String driverId, bool isVerified) async {
    await _dio.put('/api/admin/drivers/$driverId', data: {'isVerified': isVerified});
  }

  Future<List<dynamic>> fetchAdminCoupons() async {
    final res = await _dio.get('/api/admin/coupons');
    return (res.data as Map<String, dynamic>)['coupons'] as List<dynamic>? ?? [];
  }

  Future<void> toggleCoupon(String couponId, bool active) async {
    await _dio.patch('/api/admin/coupons/$couponId', data: {'active': active});
  }
}

