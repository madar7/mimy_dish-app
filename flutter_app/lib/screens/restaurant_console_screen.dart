import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/app_provider.dart';

class RestaurantConsoleScreen extends StatefulWidget {
  const RestaurantConsoleScreen({super.key});

  @override
  State<RestaurantConsoleScreen> createState() => _RestaurantConsoleScreenState();
}

class _RestaurantConsoleScreenState extends State<RestaurantConsoleScreen> {
  bool _loading = true;
  String? _error;
  Map<String, dynamic>? _restaurant;
  List<dynamic> _products = [];
  List<dynamic> _orders = [];
  Map<String, dynamic> _stats = {};

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final data = await context.read<AppProvider>().api.fetchRestaurantDashboard();
      if (!mounted) return;
      setState(() {
        _restaurant = data['restaurant'] as Map<String, dynamic>?;
        _products = data['products'] as List<dynamic>? ?? [];
        _orders = data['orders'] as List<dynamic>? ?? [];
        _stats = data['stats'] as Map<String, dynamic>? ?? {};
      });
    } catch (_) {
      if (mounted) setState(() => _error = 'Could not load restaurant dashboard.');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _advanceOrder(String orderId, String nextStatus) async {
    await context.read<AppProvider>().api.updateOrderStatus(orderId, nextStatus);
    await _load();
  }

  Future<void> _showAddDishDialog() async {
    final provider = context.read<AppProvider>();
    if (_restaurant == null || provider.categories.isEmpty) return;

    final nameCtrl = TextEditingController();
    final descCtrl = TextEditingController();
    final priceCtrl = TextEditingController();
    String categoryId = provider.categories.first.id;

    final created = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Add Menu Dish'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Dish name')),
                TextField(controller: descCtrl, decoration: const InputDecoration(labelText: 'Description')),
                TextField(
                  controller: priceCtrl,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  decoration: const InputDecoration(labelText: 'Price (USD)'),
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  value: categoryId,
                  decoration: const InputDecoration(labelText: 'Category'),
                  items: provider.categories
                      .map((c) => DropdownMenuItem(value: c.id, child: Text(c.name)))
                      .toList(),
                  onChanged: (v) => setDialogState(() => categoryId = v ?? categoryId),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
            ElevatedButton(
              onPressed: () async {
                final price = double.tryParse(priceCtrl.text.trim()) ?? 0;
                if (nameCtrl.text.trim().isEmpty || price <= 0) return;
                await provider.api.createProduct(
                  restaurantId: _restaurant!['_id'].toString(),
                  categoryId: categoryId,
                  name: nameCtrl.text.trim(),
                  description: descCtrl.text.trim(),
                  price: price,
                );
                if (ctx.mounted) Navigator.pop(ctx, true);
              },
              style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFFFF6A00), foregroundColor: Colors.white),
              child: const Text('Save'),
            ),
          ],
        ),
      ),
    );
    nameCtrl.dispose();
    descCtrl.dispose();
    priceCtrl.dispose();
    if (created == true) await _load();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Restaurant Console', style: TextStyle(fontWeight: FontWeight.w800)),
        actions: [IconButton(onPressed: _load, icon: const Icon(Icons.refresh_rounded))],
      ),
      floatingActionButton: _restaurant == null
          ? null
          : FloatingActionButton.extended(
              onPressed: _showAddDishDialog,
              backgroundColor: const Color(0xFFFF6A00),
              foregroundColor: Colors.white,
              icon: const Icon(Icons.add_rounded),
              label: const Text('Add Dish'),
            ),
      body: _loading
          ? const Center(child: CircularProgressIndicator(color: Color(0xFFFF6A00)))
          : _error != null
              ? Center(child: Text(_error!))
              : _restaurant == null
                  ? const Center(child: Text('No restaurant linked to this account yet.'))
                  : RefreshIndicator(
                      onRefresh: _load,
                      child: ListView(
                        padding: const EdgeInsets.all(16),
                        children: [
                          Card(
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
                            child: SwitchListTile(
                              title: Text(_restaurant!['name'].toString(), style: const TextStyle(fontWeight: FontWeight.w800)),
                              subtitle: Text('Approval: ${_restaurant!['approvalStatus']} • Orders: ${_stats['orderCount'] ?? 0}'),
                              value: _restaurant!['isOpen'] == true,
                              activeColor: const Color(0xFF174D38),
                              onChanged: (val) async {
                                await context
                                    .read<AppProvider>()
                                    .api
                                    .updateRestaurantAvailability(_restaurant!['_id'].toString(), val);
                                await _load();
                              },
                            ),
                          ),
                          const SizedBox(height: 12),
                          Row(
                            children: [
                              Expanded(
                                child: _StatTile(
                                  label: 'Earnings',
                                  value: '\$${((_stats['revenue'] as num?)?.toDouble() ?? 0).toStringAsFixed(2)}',
                                ),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: _StatTile(
                                  label: 'Active Queue',
                                  value: '${_stats['pendingCount'] ?? 0}',
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 20),
                          const Text('Order Queue', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                          const SizedBox(height: 8),
                          if (_orders.isEmpty)
                            const Padding(
                              padding: EdgeInsets.symmetric(vertical: 16),
                              child: Text('No incoming orders yet.'),
                            )
                          else
                            ..._orders.take(15).map((raw) {
                              final o = raw as Map<String, dynamic>;
                              final status = (o['status'] ?? '').toString();
                              final id = o['_id'].toString();
                              return Card(
                                child: ListTile(
                                  title: Text('${o['orderNumber']} — \$${((o['total'] as num?)?.toDouble() ?? 0).toStringAsFixed(2)}',
                                      style: const TextStyle(fontWeight: FontWeight.w700)),
                                  subtitle: Text('Status: ${status.replaceAll('_', ' ').toUpperCase()}'),
                                  trailing: _nextKitchenAction(status, id),
                                ),
                              );
                            }),
                          const SizedBox(height: 20),
                          Text('Menu (${_products.length})', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                          const SizedBox(height: 8),
                          ..._products.map((raw) {
                            final p = raw as Map<String, dynamic>;
                            return Card(
                              child: SwitchListTile(
                                title: Text(p['name'].toString(), style: const TextStyle(fontWeight: FontWeight.w700)),
                                subtitle: Text('\$${((p['price'] as num?)?.toDouble() ?? 0).toStringAsFixed(2)}'),
                                value: p['isAvailable'] != false,
                                activeColor: const Color(0xFFFF6A00),
                                onChanged: (val) async {
                                  await context.read<AppProvider>().api.toggleProductAvailability(p['_id'].toString(), val);
                                  await _load();
                                },
                              ),
                            );
                          }),
                          const SizedBox(height: 70),
                        ],
                      ),
                    ),
    );
  }

  Widget? _nextKitchenAction(String status, String id) {
    if (status == 'pending') {
      return TextButton(
        onPressed: () => _advanceOrder(id, 'confirmed'),
        child: const Text('Accept', style: TextStyle(color: Color(0xFF174D38), fontWeight: FontWeight.w800)),
      );
    }
    if (status == 'confirmed') {
      return TextButton(
        onPressed: () => _advanceOrder(id, 'preparing'),
        child: const Text('Cook', style: TextStyle(color: Color(0xFFFF6A00), fontWeight: FontWeight.w800)),
      );
    }
    if (status == 'preparing') {
      return TextButton(
        onPressed: () => _advanceOrder(id, 'ready'),
        child: const Text('Ready', style: TextStyle(color: Color(0xFF174D38), fontWeight: FontWeight.w800)),
      );
    }
    return null;
  }
}

class _StatTile extends StatelessWidget {
  final String label;
  final String value;

  const _StatTile({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Theme.of(context).cardColor,
        borderRadius: BorderRadius.circular(16),
        boxShadow: const [BoxShadow(color: Color(0x0E000000), blurRadius: 8, offset: Offset(0, 3))],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: TextStyle(color: Colors.grey.shade600, fontSize: 12)),
          const SizedBox(height: 4),
          Text(value, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w900, color: Color(0xFFFF6A00))),
        ],
      ),
    );
  }
}
