import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../config/api_config.dart';
import '../models/models.dart';
import '../providers/app_provider.dart';

class HomeScreen extends StatefulWidget {
  final VoidCallback onOpenOrders;
  final VoidCallback onOpenProfile;

  const HomeScreen({
    super.key,
    required this.onOpenOrders,
    required this.onOpenProfile,
  });

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  final TextEditingController _searchController = TextEditingController();
  bool _showFilters = false;

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  void _showNotifications(BuildContext context, AppProvider provider) {
    showModalBottomSheet(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (_) => Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                const Text('Notifications', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                TextButton(
                  onPressed: () {
                    provider.markAllRead();
                    Navigator.pop(context);
                  },
                  child: const Text('Mark all read', style: TextStyle(color: Color(0xFFFF6A00))),
                ),
              ],
            ),
            const SizedBox(height: 8),
            if (provider.notifications.isEmpty)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 24),
                child: Center(child: Text('No notifications yet.')),
              )
            else
              ...provider.notifications.take(6).map(
                    (n) => ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: Icon(
                        Icons.notifications_active_rounded,
                        color: n.read ? Colors.grey : const Color(0xFFFF6A00),
                      ),
                      title: Text(n.title, style: const TextStyle(fontWeight: FontWeight.w700)),
                      subtitle: Text(n.message),
                    ),
                  ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<AppProvider>();
    final categoriesToShow = provider.showAllCategories
        ? provider.categories
        : provider.categories.take(4).toList();
    final displayedProducts = provider.filteredProducts;

    return RefreshIndicator(
      color: const Color(0xFFFF6A00),
      onRefresh: provider.bootstrap,
      child: CustomScrollView(
        slivers: [
          SliverToBoxAdapter(
            child: Stack(
              clipBehavior: Clip.none,
              children: [
                // Orange curved hero matching screenshot
                Container(
                  height: 215,
                  width: double.infinity,
                  decoration: const BoxDecoration(
                    gradient: LinearGradient(
                      colors: [Color(0xFFFF7A00), Color(0xFFFF5500)],
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                    ),
                    borderRadius: BorderRadius.vertical(bottom: Radius.circular(32)),
                  ),
                  child: Stack(
                    children: [
                      // Soft blended burger background image on the right
                      Positioned(
                        right: -12,
                        bottom: 0,
                        top: 12,
                        width: 210,
                        child: ShaderMask(
                          shaderCallback: (bounds) => const LinearGradient(
                            begin: Alignment.centerLeft,
                            end: Alignment.centerRight,
                            colors: [Colors.transparent, Colors.white, Colors.white],
                            stops: [0.0, 0.32, 1.0],
                          ).createShader(bounds),
                          blendMode: BlendMode.dstIn,
                          child: Opacity(
                            opacity: 0.92,
                            child: ClipRRect(
                              borderRadius: const BorderRadius.only(bottomRight: Radius.circular(32)),
                              child: Image.network(
                                ApiConfig.resolveMediaUrl('/assets/images/food_smash_burger_1797967620149.jpg'),
                                fit: BoxFit.cover,
                                errorBuilder: (_, __, ___) => const Icon(
                                  Icons.lunch_dining_rounded,
                                  size: 110,
                                  color: Colors.white24,
                                ),
                              ),
                            ),
                          ),
                        ),
                      ),
                      SafeArea(
                        bottom: false,
                        child: Padding(
                          padding: const EdgeInsets.fromLTRB(20, 14, 20, 0),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  Row(
                                    children: [
                                      ClipOval(
                                        child: Container(
                                          color: Colors.white,
                                          padding: const EdgeInsets.all(2),
                                          child: Image.network(
                                            ApiConfig.resolveMediaUrl('/assets/images/mimy_dish_md_logo_1797997047671.jpg'),
                                            width: 34,
                                            height: 34,
                                            fit: BoxFit.cover,
                                            errorBuilder: (_, __, ___) => const Icon(
                                              Icons.restaurant_menu_rounded,
                                              color: Color(0xFFFF6A00),
                                              size: 26,
                                            ),
                                          ),
                                        ),
                                      ),
                                      const SizedBox(width: 8),
                                      const Text(
                                        'Mimy Dish',
                                        style: TextStyle(
                                          color: Colors.white,
                                          fontSize: 16,
                                          fontWeight: FontWeight.w800,
                                          letterSpacing: -0.2,
                                        ),
                                      ),
                                    ],
                                  ),
                                  Row(
                                    children: [
                                      Material(
                                        color: Colors.white.withOpacity(0.95),
                                        shape: const StadiumBorder(),
                                        elevation: 2,
                                        child: InkWell(
                                          customBorder: const StadiumBorder(),
                                          onTap: provider.toggleLanguage,
                                          child: Padding(
                                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
                                            child: Text(
                                              provider.language == 'en' ? 'SO' : 'EN',
                                              style: const TextStyle(
                                                color: Color(0xFF1A1D26),
                                                fontSize: 11.5,
                                                fontWeight: FontWeight.w800,
                                              ),
                                            ),
                                          ),
                                        ),
                                      ),
                                      const SizedBox(width: 8),
                                      Stack(
                                        clipBehavior: Clip.none,
                                        children: [
                                          Material(
                                            color: Colors.white,
                                            shape: const CircleBorder(),
                                            elevation: 3,
                                            child: InkWell(
                                              customBorder: const CircleBorder(),
                                              onTap: () => provider.user == null
                                                  ? widget.onOpenProfile()
                                                  : _showNotifications(context, provider),
                                              child: const Padding(
                                                padding: EdgeInsets.all(10),
                                                child: Icon(Icons.notifications_rounded, color: Color(0xFF1A1D26), size: 22),
                                              ),
                                            ),
                                          ),
                                          if (provider.unreadNotificationCount > 0)
                                            Positioned(
                                              right: -2,
                                              top: -2,
                                              child: Container(
                                                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                                decoration: const BoxDecoration(
                                                  color: Color(0xFFE53935),
                                                  shape: BoxShape.circle,
                                                ),
                                                child: Text(
                                                  '${provider.unreadNotificationCount}',
                                                  style: const TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.bold),
                                                ),
                                              ),
                                            ),
                                        ],
                                      ),
                                    ],
                                  ),
                                ],
                              ),
                              const SizedBox(height: 16),
                              Text(
                                '${provider.tr('Good afternoon', 'Galab wanaagsan')} 👋',
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 25,
                                  fontWeight: FontWeight.w800,
                                  letterSpacing: -0.4,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                provider.tr(
                                  "Craving something delicious?\nWe've got you covered!",
                                  'Ma rabtaa cunto macaan?\nWaan kuu haynaa!',
                                ),
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 13.5,
                                  height: 1.35,
                                  fontWeight: FontWeight.w500,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                ),

                // Overlapping Search Bar
                Positioned(
                  left: 16,
                  right: 16,
                  bottom: -26,
                  child: Material(
                    elevation: 6,
                    shadowColor: Colors.black12,
                    borderRadius: BorderRadius.circular(18),
                    color: Theme.of(context).cardColor,
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
                      child: Row(
                        children: [
                          const Icon(Icons.search_rounded, color: Colors.grey, size: 22),
                          const SizedBox(width: 8),
                          Expanded(
                            child: TextField(
                              controller: _searchController,
                              onChanged: provider.setSearchQuery,
                              decoration: InputDecoration(
                                hintText: provider.tr('Search food...', 'Raadi cunto...'),
                                border: InputBorder.none,
                              ),
                            ),
                          ),
                          IconButton(
                            onPressed: () => setState(() => _showFilters = !_showFilters),
                            icon: Icon(
                              Icons.tune_rounded,
                              color: _showFilters ? const Color(0xFFFF6A00) : const Color(0xFF1A1D26),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),

          const SliverToBoxAdapter(child: SizedBox(height: 40)),

          if (_showFilters)
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
                child: Wrap(
                  spacing: 8,
                  children: [
                    ActionChip(
                      label: const Text('Clear Filters'),
                      onPressed: () {
                        _searchController.clear();
                        provider.clearFilters();
                      },
                    ),
                    if (provider.selectedCategoryId != null)
                      const Chip(label: Text('Filtered by category')),
                  ],
                ),
              ),
            ),

          if (provider.errorMessage != null)
            SliverToBoxAdapter(
              child: Container(
                margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: const Color(0xFFFFF3E0),
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: const Color(0xFFFFB74D)),
                ),
                child: Text(
                  provider.errorMessage!,
                  style: const TextStyle(color: Color(0xFFBF360C), fontSize: 13),
                ),
              ),
            ),

          // Categories Header
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(18, 8, 14, 12),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    provider.tr('Categories', 'Qaybaha'),
                    style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
                  ),
                  TextButton(
                    onPressed: provider.toggleSeeAllCategories,
                    child: Text(
                      provider.showAllCategories
                          ? provider.tr('Show Less', 'Yaree')
                          : '${provider.tr('See All', 'Arag Dhammaan')} →',
                      style: const TextStyle(color: Color(0xFFFF6A00), fontWeight: FontWeight.w700),
                    ),
                  ),
                ],
              ),
            ),
          ),

          // Categories 4-tile grid matching screenshot
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: GridView.builder(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                itemCount: categoriesToShow.length,
                gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                  crossAxisCount: 4,
                  crossAxisSpacing: 10,
                  mainAxisSpacing: 10,
                  childAspectRatio: 0.88,
                ),
                itemBuilder: (context, index) {
                  final cat = categoriesToShow[index];
                  final isSelected = provider.selectedCategoryId == cat.id;
                  return _CategoryTile(
                    category: cat,
                    selected: isSelected,
                    onTap: () => provider.selectCategory(cat.id),
                  );
                },
              ),
            ),
          ),

          // Popular Header
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(18, 22, 14, 12),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    '${provider.tr('Popular', 'Ugu Caansan')} 🔥',
                    style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
                  ),
                  TextButton(
                    onPressed: () {
                      _searchController.clear();
                      provider.clearFilters();
                    },
                    child: Text(
                      '${provider.tr('See All', 'Arag Dhammaan')} →',
                      style: const TextStyle(color: Color(0xFFFF6A00), fontWeight: FontWeight.w700),
                    ),
                  ),
                ],
              ),
            ),
          ),

          if (provider.loading)
            const SliverToBoxAdapter(
              child: Padding(
                padding: EdgeInsets.all(32),
                child: Center(child: CircularProgressIndicator(color: Color(0xFFFF6A00))),
              ),
            )
          else if (displayedProducts.isEmpty)
            const SliverToBoxAdapter(
              child: Padding(
                padding: EdgeInsets.all(32),
                child: Center(child: Text('No dishes match your filter.')),
              ),
            )
          else
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 110),
              sliver: SliverList.separated(
                itemCount: displayedProducts.length,
                separatorBuilder: (_, __) => const SizedBox(height: 14),
                itemBuilder: (context, index) {
                  final product = displayedProducts[index];
                  final restaurant = provider.restaurantById(product.restaurantId);
                  return _DishCard(
                    product: product,
                    restaurant: restaurant,
                    onAdd: () {
                      provider.addToCart(product);
                      ScaffoldMessenger.of(context).showSnackBar(
                        SnackBar(
                          content: Text('${product.name} added to basket'),
                          duration: const Duration(milliseconds: 900),
                          behavior: SnackBarBehavior.floating,
                        ),
                      );
                    },
                  );
                },
              ),
            ),
        ],
      ),
    );
  }
}

class _CategoryTile extends StatelessWidget {
  final FoodCategory category;
  final bool selected;
  final VoidCallback onTap;

  const _CategoryTile({
    required this.category,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 180),
        padding: const EdgeInsets.all(6),
        decoration: BoxDecoration(
          gradient: selected
              ? const LinearGradient(
                  colors: [Color(0xFFFF7A00), Color(0xFFFF5A00)],
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                )
              : null,
          color: selected ? null : Theme.of(context).cardColor,
          borderRadius: BorderRadius.circular(18),
          boxShadow: [
            BoxShadow(
              color: selected ? const Color(0x33FF6A00) : const Color(0x0D000000),
              blurRadius: 10,
              offset: const Offset(0, 4),
            ),
          ],
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Expanded(
              child: ClipRRect(
                borderRadius: BorderRadius.circular(12),
                child: Image.network(
                  ApiConfig.resolveMediaUrl(category.imageUrl),
                  fit: BoxFit.cover,
                  width: double.infinity,
                  errorBuilder: (_, __, ___) => Icon(
                    Icons.fastfood_rounded,
                    color: selected ? Colors.white : const Color(0xFFFF6A00),
                    size: 28,
                  ),
                ),
              ),
            ),
            const SizedBox(height: 6),
            Text(
              category.name,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w700,
                color: selected ? Colors.white : Theme.of(context).colorScheme.onSurface,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _DishCard extends StatelessWidget {
  final Product product;
  final Restaurant? restaurant;
  final VoidCallback onAdd;

  const _DishCard({
    required this.product,
    required this.restaurant,
    required this.onAdd,
  });

  @override
  Widget build(BuildContext context) {
    final rating = restaurant?.rating ?? 4.8;
    final reviewLabel = restaurant != null && restaurant!.reviewCount > 1000
        ? '${(restaurant!.reviewCount / 1000).toStringAsFixed(1)}k reviews'
        : '${restaurant?.reviewCount ?? 420} reviews';

    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: Theme.of(context).cardColor,
        borderRadius: BorderRadius.circular(20),
        boxShadow: const [
          BoxShadow(color: Color(0x10000000), blurRadius: 14, offset: Offset(0, 5)),
        ],
      ),
      child: Row(
        children: [
          Stack(
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(14),
                child: Image.network(
                  ApiConfig.resolveMediaUrl(product.imageUrl),
                  width: 124,
                  height: 102,
                  fit: BoxFit.cover,
                  errorBuilder: (_, __, ___) => Container(
                    width: 124,
                    height: 102,
                    color: const Color(0xFFFFF3E0),
                    child: const Icon(Icons.local_pizza_rounded, color: Color(0xFFFF6A00), size: 36),
                  ),
                ),
              ),
              if (product.isPopular)
                Positioned(
                  left: 6,
                  top: 6,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
                    decoration: BoxDecoration(
                      color: const Color(0xFFFF5225),
                      borderRadius: BorderRadius.circular(20),
                    ),
                    child: const Text(
                      '🔥 Most Popular',
                      style: TextStyle(color: Colors.white, fontSize: 9.5, fontWeight: FontWeight.w800),
                    ),
                  ),
                ),
            ],
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  product.name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 4),
                Row(
                  children: [
                    const Icon(Icons.star_rounded, color: Color(0xFFFFC107), size: 17),
                    const SizedBox(width: 3),
                    Text(
                      '$rating ',
                      style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 12.5),
                    ),
                    Flexible(
                      child: Text(
                        '($reviewLabel)',
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(color: Colors.grey.shade600, fontSize: 11.5),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      '\$${product.price.toStringAsFixed(2)}',
                      style: const TextStyle(
                        color: Color(0xFFFF6A00),
                        fontSize: 19,
                        fontWeight: FontWeight.w900,
                      ),
                    ),
                    ElevatedButton.icon(
                      onPressed: onAdd,
                      icon: const Icon(Icons.shopping_cart_outlined, size: 16),
                      label: Text(context.watch<AppProvider>().tr('Add', 'Ku dar')),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: const Color(0xFFFF6A00),
                        foregroundColor: Colors.white,
                        elevation: 0,
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        textStyle: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
