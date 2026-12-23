import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../models/models.dart';
import '../providers/app_provider.dart';

class DriverConsoleScreen extends StatefulWidget {
  const DriverConsoleScreen({super.key});

  @override
  State<DriverConsoleScreen> createState() => _DriverConsoleScreenState();
}

class _DriverConsoleScreenState extends State<DriverConsoleScreen> {
  bool _loading = true;
  Map<String, dynamic>? _driver;
  Map<String, dynamic>? _activeOrder;
  List<dynamic> _history = [];
  List<FoodOrder> _available = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final api = context.read<AppProvider>().api;
      final results = await Future.wait([
        api.fetchDriverDashboard(),
        api.fetchAvailableDeliveries(),
      ]);
      final dash = results[0] as Map<String, dynamic>;
      if (!mounted) return;
      setState(() {
        _driver = dash['driver'] as Map<String, dynamic>?;
        _activeOrder = dash['activeOrder'] as Map<String, dynamic>?;
        _history = dash['history'] as List<dynamic>? ?? [];
        _available = results[1] as List<FoodOrder>;
      });
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final api = context.read<AppProvider>().api;
    final isOnline = _driver?['isOnline'] == true;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Driver Console', style: TextStyle(fontWeight: FontWeight.w800)),
        actions: [IconButton(onPressed: _load, icon: const Icon(Icons.refresh_rounded))],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator(color: Color(0xFFFF6A00)))
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  Card(
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
                    child: SwitchListTile(
                      title: Text(isOnline ? 'Online & Receiving Jobs' : 'Offline', style: const TextStyle(fontWeight: FontWeight.w800)),
                      subtitle: Text(
                        'Trips: ${_driver?['completedDeliveries'] ?? 0} • Earnings: \$${((_driver?['totalEarnings'] as num?)?.toDouble() ?? 0).toStringAsFixed(2)}',
                      ),
                      value: isOnline,
                      activeColor: const Color(0xFF174D38),
                      onChanged: _driver == null
                          ? null
                          : (val) async {
                              await api.setDriverAvailability(val);
                              await _load();
                            },
                    ),
                  ),
                  const SizedBox(height: 16),
                  if (_activeOrder != null) ...[
                    const Text('Active Delivery', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                    const SizedBox(height: 8),
                    Card(
                      color: const Color(0xFFFFF3E0),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              '${_activeOrder!['orderNumber']} — \$${((_activeOrder!['total'] as num?)?.toDouble() ?? 0).toStringAsFixed(2)}',
                              style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16),
                            ),
                            const SizedBox(height: 6),
                            Text('Status: ${(_activeOrder!['status'] ?? '').toString().replaceAll('_', ' ').toUpperCase()}'),
                            const SizedBox(height: 12),
                            Wrap(
                              spacing: 8,
                              children: [
                                ElevatedButton(
                                  onPressed: () async {
                                    await api.updateDeliveryStatus(_activeOrder!['_id'].toString(), 'picked_up');
                                    await _load();
                                  },
                                  child: const Text('Picked Up'),
                                ),
                                ElevatedButton(
                                  onPressed: () async {
                                    await api.updateDeliveryStatus(_activeOrder!['_id'].toString(), 'out_for_delivery');
                                    await _load();
                                  },
                                  child: const Text('On the Way'),
                                ),
                                ElevatedButton(
                                  style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF174D38), foregroundColor: Colors.white),
                                  onPressed: () async {
                                    await api.updateDeliveryStatus(_activeOrder!['_id'].toString(), 'delivered');
                                    await _load();
                                  },
                                  child: const Text('Delivered'),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 20),
                  ],
                  const Text('Available Pickups', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 8),
                  if (_available.isEmpty)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 16),
                      child: Text('No unassigned deliveries right now.'),
                    )
                  else
                    ..._available.map(
                      (order) => Card(
                        child: ListTile(
                          title: Text('${order.orderNumber} — \$${order.total.toStringAsFixed(2)}', style: const TextStyle(fontWeight: FontWeight.w700)),
                          subtitle: Text('Status: ${order.status.toUpperCase()}'),
                          trailing: ElevatedButton(
                            onPressed: (!isOnline || _activeOrder != null)
                                ? null
                                : () async {
                                    await api.acceptDelivery(order.id);
                                    await _load();
                                  },
                            style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFFFF6A00), foregroundColor: Colors.white),
                            child: const Text('Accept'),
                          ),
                        ),
                      ),
                    ),
                  const SizedBox(height: 20),
                  Text('Completed History (${_history.length})', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 8),
                  ..._history.take(10).map((raw) {
                    final h = raw as Map<String, dynamic>;
                    return ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: const Icon(Icons.check_circle_rounded, color: Color(0xFF174D38)),
                      title: Text(h['orderNumber'].toString()),
                      trailing: Text('\$${((h['driverPayout'] as num?)?.toDouble() ?? 4.5).toStringAsFixed(2)}'),
                    );
                  }),
                ],
              ),
            ),
    );
  }
}
