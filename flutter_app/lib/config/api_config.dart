/// Runtime configuration supplied via `--dart-define=API_BASE_URL=...`.
/// Defaults to Android emulator localhost forwarding (`10.0.2.2:3000`).
class ApiConfig {
  static const String baseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://10.0.2.2:3000',
  );

  static String resolveMediaUrl(String? rawUrl) {
    if (rawUrl == null || rawUrl.isEmpty) return '';
    if (rawUrl.startsWith('http://') || rawUrl.startsWith('https://')) {
      return rawUrl;
    }
    return '$baseUrl$rawUrl';
  }
}
