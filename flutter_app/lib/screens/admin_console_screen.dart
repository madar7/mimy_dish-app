import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../providers/app_provider.dart';

class AdminConsoleScreen extends StatefulWidget {
  const AdminConsoleScreen({super.key});

  @override
  State<AdminConsoleScreen> createState() => _AdminConsoleScreenState();
}

class _AdminConsoleScreenState extends State<AdminConsoleScreen> {
  bool _loading = true;
  Map<String, dynamic> _stats = {};
  List<dynamic> _restaurants = [];
  List<dynamic> _drivers = [];
  List<dynamic> _coupons = [];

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
        api.fetchAdminDashboard(),
        api.fetchAdminRestaurants(),
        api.fetchAdminDrivers(),
        api.fetchAdminCoupons(),
      ]);
      if (!mounted) return;
      setState(() {
        _stats = results[0] as Map<String, dynamic>;
        _restaurants = results[1] as List<dynamic>;
        _drivers = results[2] as List<dynamic>;
        _coupons = results[3] as List<dynamic>;
      });
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final api = context.read<AppProvider>().api;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Admin Console', style: TextStyle(fontWeight: FontWeight.w800)),
        actions: [IconButton(onPressed: _load, icon: const Icon(Icons.refresh_rounded))],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator(color: Color(0xFFFF6A00)))
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  GridView.count(
                    crossAxisCount: 2,
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    crossAxisSpacing: 10,
                    mainAxisSpacing: 10,
                    childAspectRatio: 1.9,
                    children: [
                      _MetricCard('Revenue', '\$${((_stats['totalRevenue'] as num?)?.toDouble() ?? 0).toStringAsFixed(2)}'),
                      _MetricCard('Orders', '${_stats['totalOrders'] ?? 0}'),
                      _MetricCard('Customers', '${_stats['totalCustomers'] ?? 0}'),
                      _MetricCard('Pending Approvals', '${_stats['pendingRestaurants'] ?? 0}'),
                    ],
                  ),
                  const SizedBox(height: 20),
                  Text('Restaurants (${_restaurants.length})', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 8),
                  ..._restaurants.map((raw) {
                    final r = raw as Map<String, dynamic>;
                    final status = (r['approvalStatus'] ?? 'pending').toString();
                    return Card(
                      child: ListTile(
                        title: Text(r['name'].toString(), style: const TextStyle(fontWeight: FontWeight.w700)),
                        subtitle: Text('Status: ${status.toUpperCase()}'),
                        trailing: Wrap(
                          spacing: 4,
                          children: [
                            if (status != 'approved')
                              TextButton(
                                onPressed: () async {
                                  await api.updateRestaurantApproval(r['_id'].toString(), 'approved');
                                  await _load();
                                },
                                child: const Text('Approve', style: TextStyle(color: Color(0xFF174D38))),
                              ),
                            if (status != 'rejected')
                              TextButton(
                                onPressed: () async {
                                  await api.updateRestaurantApproval(r['_id'].toString(), 'rejected');
                                  await _load();
                                },
                                child: const Text('Reject', style: TextStyle(color: Colors.redAccent)),
                              ),
                          ],
                        ),
                      ),
                    );
                  }),
                  const SizedBox(height: 20),
                  Text('Drivers (${_drivers.length})', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 8),
                  ..._drivers.map((raw) {
                    final d = raw as Map<String, dynamic>;
                    return Card(
                      child: SwitchListTile(
                        title: Text(d['name'].toString(), style: const TextStyle(fontWeight: FontWeight.w700)),
                        subtitle: Text(d['isOnline'] == true ? 'Online' : 'Offline'),
                        value: d['isVerified'] == true,
                        activeColor: const Color(0xFF174D38),
                        onChanged: (val) async {
                          await api.setDriverVerified(d['_id'].toString(), val);
                          await _load();
                        },
                      ),
                    );
                  }),
                  const SizedBox(height: 20),
                  Text('Coupons (${_coupons.length})', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 8),
                  ..._coupons.map((raw) {
                    final c = raw as Map<String, dynamic>;
                    return Card(
                      child: SwitchListTile(
                        title: Text(c['code'].toString(), style: const TextStyle(fontWeight: FontWeight.w800)),
                        subtitle: Text(c['title']?.toString() ?? ''),
                        value: c['active'] == true,
                        activeColor: const Color(0xFFFF6A00),
                        onChanged: (val) async {
                          await api.toggleCoupon(c['_id'].toString(), val);
                          await _load();
                        },
                      ),
                    );
                  }),
                ],
              ),
            ),
    );
  }
}

class _MetricCard extends StatelessWidget {
  final String label;
  final String value;

  const _MetricCard(this.label, this.value);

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
        mainAxisAlignment: MainAxisAlignment.center,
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
